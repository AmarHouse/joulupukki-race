import type { ArrayBufferTarget, Muxer } from 'mp4-muxer';

/**
 * AAC audio track encoder with a WebCodecs-first strategy and a WASM
 * (FFmpeg AAC-LC) fallback.
 *
 * Why this exists: iOS Safari exposes `VideoEncoder` since 16.4 but only
 * exposes `AudioEncoder`/`AudioData` from Safari 26. On older iPhones the
 * previous pipeline silently produced an MP4 with no audio track. This module
 * guarantees an AAC track on every browser that can encode H.264, and it
 * validates the muxed file before handing it back to the UI.
 */

export type AudioTrackStatus = 'native' | 'wasm' | 'unavailable';

/**
 * Safari/WebKit sometimes hands `AudioEncoder` a full MPEG-4 ES_Descriptor
 * instead of the bare 2-byte AudioSpecificConfig expected inside an MP4
 * `esds` box. Chrome hands the bare ASC. This normalizes both.
 */
export function normalizeAudioSpecificConfig(
  description: ArrayBuffer | ArrayBufferView
): Uint8Array {
  const source =
    description instanceof Uint8Array
      ? description
      : new Uint8Array(
          description instanceof ArrayBuffer ? description : description.buffer.slice(
            description.byteOffset,
            description.byteOffset + description.byteLength
          )
        );

  let asc = source;
  if (source.length > 2 && source[0] === 0x03) {
    let offset = 0;
    while (offset < source.length - 1) {
      const tag = source[offset++];
      let length = 0;
      let byte = 0;
      do {
        byte = source[offset++];
        length = (length << 7) | (byte & 0x7f);
      } while (byte & 0x80 && offset < source.length);

      if (tag === 0x03) {
        offset += 3;
      } else if (tag === 0x04) {
        offset += 13;
      } else if (tag === 0x05) {
        asc = source.subarray(offset, offset + length);
        break;
      } else {
        offset += length;
      }
    }
  }

  return new Uint8Array(asc.length > 2 ? asc.subarray(0, 2) : asc);
}

function isAppleSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const appleMobile =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const safari = /^((?!chrome|android|crios|fxios|edgios).)*safari/i.test(ua);
  return appleMobile || safari;
}

export interface Mp4Inspection {
  audioTracks: number;
  videoTracks: number;
  durationSeconds: number;
}

interface AdtsEncoder {
  encode(channels: Float32Array[]): Uint8Array | Promise<Uint8Array>;
  flush(): Uint8Array | Promise<Uint8Array>;
  free(): void;
  priming?: number;
  frameLength?: number;
}

export interface AudioTrackPlan {
  status: Exclude<AudioTrackStatus, 'unavailable'>;
  sampleRate: number;
  channels: number;
  nativeConfig?: AudioEncoderConfig;
  adts?: AdtsEncoder;
}

const AAC_CODEC = 'mp4a.40.2';
const AUDIO_BITRATE = 128_000;
const AAC_FRAME_SAMPLES = 1024;

interface AdtsInfo {
  objectType: number;
  sampleRateIndex: number;
  channelConfig: number;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += String.fromCharCode(view.getUint8(offset + i));
  return out;
}

interface Mp4Box {
  type: string;
  payload: number;
  end: number;
}

function listBoxes(view: DataView, start: number, end: number): Mp4Box[] {
  const boxes: Mp4Box[] = [];
  let p = start;
  while (p + 8 <= end) {
    let size = view.getUint32(p);
    const type = readAscii(view, p + 4, 4);
    let header = 8;
    if (size === 1) {
      if (p + 16 > end) break;
      size = Number(view.getBigUint64(p + 8));
      header = 16;
    } else if (size === 0) {
      size = end - p;
    }
    if (size < header || p + size > end) break;
    boxes.push({ type, payload: p + header, end: p + size });
    p += size;
  }
  return boxes;
}

/** Inspects the muxed MP4 so the UI never claims "ready" for a silent file. */
export function inspectMp4(buffer: ArrayBuffer): Mp4Inspection {
  const view = new DataView(buffer);
  const handlers: string[] = [];
  let durationSeconds = 0;

  const top = listBoxes(view, 0, view.byteLength);
  const moov = top.find((b) => b.type === 'moov');
  if (moov) {
    const moovChildren = listBoxes(view, moov.payload, moov.end);
    const mvhd = moovChildren.find((b) => b.type === 'mvhd');
    if (mvhd) {
      const version = view.getUint8(mvhd.payload);
      if (version === 1) {
        const timescale = view.getUint32(mvhd.payload + 20);
        const duration = Number(view.getBigUint64(mvhd.payload + 24));
        if (timescale > 0) durationSeconds = duration / timescale;
      } else {
        const timescale = view.getUint32(mvhd.payload + 12);
        const duration = view.getUint32(mvhd.payload + 16);
        if (timescale > 0) durationSeconds = duration / timescale;
      }
    }

    for (const trak of moovChildren.filter((b) => b.type === 'trak')) {
      const trakChildren = listBoxes(view, trak.payload, trak.end);
      for (const mdia of trakChildren.filter((b) => b.type === 'mdia')) {
        const mdiaChildren = listBoxes(view, mdia.payload, mdia.end);
        const hdlr = mdiaChildren.find((b) => b.type === 'hdlr');
        if (hdlr && hdlr.payload + 12 <= hdlr.end) {
          // version/flags (4) + pre_defined (4) + handler_type (4)
          handlers.push(readAscii(view, hdlr.payload + 8, 4));
        }
      }
    }
  }

  return {
    audioTracks: handlers.filter((h) => h === 'soun').length,
    videoTracks: handlers.filter((h) => h === 'vide').length,
    durationSeconds,
  };
}

interface ParsedAdts {
  frames: Uint8Array[];
  info: AdtsInfo | null;
}

function parseAdtsStream(bytes: Uint8Array): ParsedAdts {
  const frames: Uint8Array[] = [];
  let info: AdtsInfo | null = null;
  let i = 0;

  while (i + 7 <= bytes.length) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xf6) !== 0xf0) {
      i++;
      continue;
    }

    const protectionAbsent = (bytes[i + 1] & 0x01) === 1;
    const objectType = ((bytes[i + 2] >> 6) & 0x03) + 1;
    const sampleRateIndex = (bytes[i + 2] >> 2) & 0x0f;
    const channelConfig = ((bytes[i + 2] & 0x01) << 2) | ((bytes[i + 3] >> 6) & 0x03);
    const frameLength =
      ((bytes[i + 3] & 0x03) << 11) | (bytes[i + 4] << 3) | ((bytes[i + 5] >> 5) & 0x07);
    const headerLength = protectionAbsent ? 7 : 9;

    if (frameLength < headerLength || i + frameLength > bytes.length) break;

    if (!info) info = { objectType, sampleRateIndex, channelConfig };
    frames.push(bytes.subarray(i + headerLength, i + frameLength));
    i += frameLength;
  }

  return { frames, info };
}

function buildAudioSpecificConfig(info: AdtsInfo): Uint8Array {
  const asc = new Uint8Array(2);
  asc[0] = (info.objectType << 3) | (info.sampleRateIndex >> 1);
  asc[1] = ((info.sampleRateIndex & 0x01) << 7) | (info.channelConfig << 3);
  return asc;
}

/**
 * Some Safari builds report AAC support but fail as soon as `AudioData` is
 * constructed. Encode a tiny silent frame so we only choose the native path
 * when it truly works end to end.
 */
async function probeNativeAudio(
  sampleRate: number,
  channels: number
): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;

  const config: AudioEncoderConfig = {
    codec: AAC_CODEC,
    sampleRate,
    numberOfChannels: channels,
    bitrate: AUDIO_BITRATE,
  };

  try {
    const support = await AudioEncoder.isConfigSupported(config);
    if (!support.supported) return null;
  } catch {
    return null;
  }

  const state: { error: Error | null } = { error: null };
  try {
    const encoder = new AudioEncoder({
      output: () => {},
      error: (err) => {
        state.error = err instanceof Error ? err : new Error(String(err));
      },
    });
    encoder.configure(config);
    const frames = AAC_FRAME_SAMPLES;
    const data = new Float32Array(frames * channels);
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfChannels: channels,
      numberOfFrames: frames,
      timestamp: 0,
      data,
    });
    encoder.encode(audioData);
    audioData.close();
    await encoder.flush();
    if (encoder.state !== 'closed') encoder.close();
    return state.error ? null : config;
  } catch {
    return null;
  }
}

function normalizeAudioChunkMeta(
  meta?: EncodedAudioChunkMetadata
): EncodedAudioChunkMetadata | undefined {
  if (!meta?.decoderConfig?.description) return meta;
  const config = meta.decoderConfig;
  return {
    ...meta,
    decoderConfig: {
      ...config,
      codec: AAC_CODEC,
      description: normalizeAudioSpecificConfig(
        config.description as ArrayBuffer | ArrayBufferView
      ),
    },
  };
}

export async function planAudioTrack(
  audioBuffer: AudioBuffer,
  preference: 'auto' | 'wasm' = 'auto'
): Promise<AudioTrackPlan | null> {
  const channels = Math.min(2, audioBuffer.numberOfChannels);
  const sampleRate = audioBuffer.sampleRate;
  const forceWasm = preference === 'wasm' || isAppleSafari();

  if (!forceWasm) {
    const nativeConfig = await probeNativeAudio(sampleRate, channels);
    if (nativeConfig) {
      return { status: 'native', sampleRate, channels, nativeConfig };
    }
  }

  try {
    const mod = await import('@audio/encode-aac');
    const globals = globalThis as { AudioEncoder?: unknown };
    const previousAudioEncoder = globals.AudioEncoder;
    if (forceWasm) {
      try {
        // @audio/encode-aac picks WebCodecs when AudioEncoder exists. Safari's
        // WebCodecs audio path is the one that produced silent files, so hide
        // the global for the duration of the call to force the FFmpeg WASM.
        globals.AudioEncoder = undefined;
      } catch {
        // fall through: the native metadata normalization still applies
      }
    }

    let adts: AdtsEncoder;
    try {
      adts = await mod.default({
        sampleRate,
        channels,
        bitrate: 128,
        profile: 'lc',
      });
    } finally {
      if (forceWasm) {
        try {
          globals.AudioEncoder = previousAudioEncoder;
        } catch {
          // ignore restore failure
        }
      }
    }

    return { status: 'wasm', sampleRate, channels, adts };
  } catch (err) {
    console.warn('[AacTrackEncoder] WASM AAC encoder unavailable:', err);
    return null;
  }
}

async function encodeNativeTrack(
  plan: AudioTrackPlan,
  audioBuffer: AudioBuffer,
  muxer: Muxer<ArrayBufferTarget>,
  shouldCancel: () => boolean
): Promise<void> {
  if (!plan.nativeConfig) throw new Error('Native AAC config missing.');

  let encodeError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, normalizeAudioChunkMeta(meta)),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });
  encoder.configure(plan.nativeConfig);

  try {
    const channels = plan.channels;
    const sampleRate = audioBuffer.sampleRate;
    const totalSamples = audioBuffer.length;
    const chunkFrames = 8192;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 =
      channels > 1 && audioBuffer.numberOfChannels > 1
        ? audioBuffer.getChannelData(1)
        : ch0;

    for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
      if (shouldCancel() || encodeError) break;
      const count = Math.min(chunkFrames, totalSamples - offset);
      const planar = new Float32Array(count * channels);
      planar.set(ch0.subarray(offset, offset + count), 0);
      if (channels > 1) planar.set(ch1.subarray(offset, offset + count), count);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfChannels: channels,
        numberOfFrames: count,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      encoder.encode(audioData);
      audioData.close();

      while (encoder.encodeQueueSize > 12 && !shouldCancel() && !encodeError) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 2));
      }
    }

    await encoder.flush();
    if (encodeError) throw encodeError;
  } finally {
    if (encoder.state !== 'closed') {
      try {
        encoder.close();
      } catch {
        // ignore
      }
    }
  }
}

async function appendAdtsFrames(
  muxer: Muxer<ArrayBufferTarget>,
  bytes: Uint8Array,
  state: {
    asc: Uint8Array | null;
    wroteConfig: boolean;
    timestampUs: number;
    frameDurationUs: number;
    sampleRate: number;
    channels: number;
  }
): Promise<void> {
  if (bytes.length === 0) return;
  const parsed = parseAdtsStream(bytes);
  if (parsed.frames.length === 0) return;
  if (!state.asc && parsed.info) state.asc = buildAudioSpecificConfig(parsed.info);

  for (const frame of parsed.frames) {
    const meta =
      state.asc && !state.wroteConfig
        ? {
            decoderConfig: {
              codec: AAC_CODEC,
              description: state.asc,
              sampleRate: state.sampleRate,
              numberOfChannels: state.channels,
            },
          }
        : undefined;
    muxer.addAudioChunkRaw(
      frame,
      'key',
      Math.round(state.timestampUs),
      Math.round(state.frameDurationUs),
      meta
    );
    state.timestampUs += state.frameDurationUs;
    state.wroteConfig = true;
  }
}

async function encodeWasmTrack(
  plan: AudioTrackPlan,
  audioBuffer: AudioBuffer,
  muxer: Muxer<ArrayBufferTarget>,
  shouldCancel: () => boolean
): Promise<void> {
  const adts = plan.adts;
  if (!adts) throw new Error('WASM AAC encoder missing.');

  const channels = plan.channels;
  const sampleRate = audioBuffer.sampleRate;
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 =
    channels > 1 && audioBuffer.numberOfChannels > 1
      ? audioBuffer.getChannelData(1)
      : ch0;
  const frameSamples = adts.frameLength ?? AAC_FRAME_SAMPLES;
  const state = {
    asc: null as Uint8Array | null,
    wroteConfig: false,
    timestampUs: 0,
    frameDurationUs: (frameSamples / sampleRate) * 1_000_000,
    sampleRate,
    channels,
  };

  const chunkFrames = 8192;
  try {
    for (let offset = 0; offset < audioBuffer.length; offset += chunkFrames) {
      if (shouldCancel()) return;
      const count = Math.min(chunkFrames, audioBuffer.length - offset);
      const planar: Float32Array[] = [ch0.subarray(offset, offset + count)];
      if (channels > 1) planar.push(ch1.subarray(offset, offset + count));

      const bytes = await adts.encode(planar);
      await appendAdtsFrames(muxer, bytes, state);
    }

    if (shouldCancel()) return;
    const tail = await adts.flush();
    await appendAdtsFrames(muxer, tail, state);
  } finally {
    try {
      adts.free();
    } catch {
      // ignore
    }
  }
}

export async function encodeAudioTrack(
  plan: AudioTrackPlan,
  audioBuffer: AudioBuffer,
  muxer: Muxer<ArrayBufferTarget>,
  shouldCancel: () => boolean
): Promise<void> {
  if (plan.status === 'native') {
    await encodeNativeTrack(plan, audioBuffer, muxer, shouldCancel);
  } else {
    await encodeWasmTrack(plan, audioBuffer, muxer, shouldCancel);
  }
}
