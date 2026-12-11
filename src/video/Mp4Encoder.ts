import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  encodeAudioTrack,
  inspectMp4,
  planAudioTrack,
  type AudioTrackStatus,
} from './AacTrackEncoder';

export interface Mp4EncodeParams {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  audioBuffer: AudioBuffer | null;
  onRenderFrame: (frameIdx: number) => void;
  shouldCancel: () => boolean;
  /** 'wasm' forces the AAC WASM fallback (used by the diagnostics/QA path). */
  audioPreference?: 'auto' | 'wasm';
  onPhase?: (phase: 'video' | 'audio' | 'finalizing') => void;
}

export interface Mp4EncodeResult {
  blob: Blob;
  audioStatus: AudioTrackStatus;
  audioTracks: number;
  videoTracks: number;
  durationSeconds: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const AVC_CANDIDATES = [
  'avc1.640028',
  'avc1.4d002a',
  'avc1.4d001f',
  'avc1.42001f',
  'avc1.42E01E',
];

export async function pickSupportedVideoConfig(
  width: number,
  height: number,
  fps: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }

  for (const hw of ['prefer-hardware', 'no-preference'] as const) {
    for (const codec of AVC_CANDIDATES) {
      const cfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate: 8_000_000,
        framerate: fps,
        hardwareAcceleration: hw,
        avc: { format: 'avc' },
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) return res.config ?? cfg;
      } catch {
        // try next candidate
      }
    }
  }
  return null;
}

export async function encodeCanvasToMp4(
  params: Mp4EncodeParams
): Promise<Mp4EncodeResult | null> {
  const {
    canvas,
    width,
    height,
    fps,
    totalFrames,
    audioBuffer,
    onRenderFrame,
    shouldCancel,
    audioPreference = 'auto',
    onPhase,
  } = params;

  const videoConfig = await pickSupportedVideoConfig(width, height, fps);
  if (!videoConfig) {
    throw new Error('Este navegador não consegue gravar o seu filme. Tente o Chrome, Edge ou Safari atualizado.');
  }

  // Decide the audio strategy *before* creating the muxer: once chunks are
  // muxed we cannot switch encoders. This is what guarantees sound on iOS,
  // where WebCodecs exposes H.264 but not AAC encoding.
  const audioPlan = audioBuffer ? await planAudioTrack(audioBuffer, audioPreference) : null;
  const hasAudio = Boolean(audioPlan);

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
      frameRate: fps,
    },
    audio: hasAudio
      ? {
          codec: 'aac',
          numberOfChannels: audioPlan!.channels,
          sampleRate: audioPlan!.sampleRate,
        }
      : undefined,
    // Reserve metadata space instead of holding the whole file in memory.
    // Long 60s exports on iPhone stay well below Safari's tab memory limit.
    fastStart: hasAudio
      ? { expectedVideoChunks: totalFrames, expectedAudioChunks: Math.ceil(totalFrames * 1.6) }
      : { expectedVideoChunks: totalFrames },
    firstTimestampBehavior: 'offset',
  });

  let encodeError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoConfig);

  try {
    onPhase?.('video');
    const frameDurationUs = 1_000_000 / fps;

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      if (shouldCancel() || encodeError) break;

      onRenderFrame(frameIdx);

      const timestampUs = Math.round(frameIdx * frameDurationUs);
      const vFrame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: Math.round(frameDurationUs),
      });
      videoEncoder.encode(vFrame, { keyFrame: frameIdx % 60 === 0 });
      vFrame.close();

      while (videoEncoder.encodeQueueSize > 6 && !shouldCancel() && !encodeError) {
        await sleep(4);
      }

      // Yield to browser event loop so progress bar & Cancel button remain instant
      await sleep(0);
    }

    if (shouldCancel()) {
      return null;
    }
    if (encodeError) {
      throw encodeError;
    }

    // Encode the pre-rendered soundtrack into the same MP4
    if (hasAudio && audioPlan && audioBuffer) {
      onPhase?.('audio');
      await encodeAudioTrack(audioPlan, audioBuffer, muxer, shouldCancel);
    }

    if (shouldCancel()) {
      return null;
    }
    if (encodeError) {
      throw encodeError;
    }

    onPhase?.('finalizing');
    await videoEncoder.flush();
    muxer.finalize();

    const buffer = target.buffer;
    const inspection = inspectMp4(buffer);
    const audioStatus: AudioTrackStatus =
      inspection.audioTracks > 0 ? (hasAudio ? audioPlan!.status : 'unavailable') : 'unavailable';

    return {
      blob: new Blob([buffer], { type: 'video/mp4' }),
      audioStatus,
      audioTracks: inspection.audioTracks,
      videoTracks: inspection.videoTracks,
      durationSeconds: inspection.durationSeconds,
    };
  } finally {
    if (videoEncoder.state !== 'closed') {
      try {
        videoEncoder.close();
      } catch {
        // ignore
      }
    }
  }
}
