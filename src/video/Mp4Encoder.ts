import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

export interface Mp4EncodeParams {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  audioBuffer: AudioBuffer | null;
  onRenderFrame: (frameIdx: number) => void;
  shouldCancel: () => boolean;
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

async function pickSupportedAudioConfig(
  sampleRate: number,
  numberOfChannels: number
): Promise<AudioEncoderConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const cfg: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    sampleRate,
    numberOfChannels,
    bitrate: 128_000,
  };
  try {
    const res = await AudioEncoder.isConfigSupported(cfg);
    if (res.supported) return res.config ?? cfg;
  } catch {
    // unsupported
  }
  return null;
}

export async function encodeCanvasToMp4(params: Mp4EncodeParams): Promise<Blob | null> {
  const { canvas, width, height, fps, totalFrames, audioBuffer, onRenderFrame, shouldCancel } = params;

  const videoConfig = await pickSupportedVideoConfig(width, height, fps);
  if (!videoConfig) {
    throw new Error('WebCodecs H.264 não disponível neste navegador.');
  }

  const audioConfig = audioBuffer
    ? await pickSupportedAudioConfig(audioBuffer.sampleRate, Math.min(2, audioBuffer.numberOfChannels))
    : null;
  const hasAudio = Boolean(audioBuffer && audioConfig);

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
          numberOfChannels: audioConfig!.numberOfChannels,
          sampleRate: audioConfig!.sampleRate,
        }
      : undefined,
    fastStart: 'in-memory',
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

  let audioEncoder: AudioEncoder | null = null;
  if (hasAudio && audioConfig) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure(audioConfig);
  }

  try {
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

    // Encode pre-rendered stereo soundtrack chunks into MP4
    if (audioEncoder && audioBuffer && audioConfig) {
      const channels = audioConfig.numberOfChannels;
      const sr = audioBuffer.sampleRate;
      const totalSamples = audioBuffer.length;
      const chunkFrames = 8192;
      const ch0 = audioBuffer.getChannelData(0);
      const ch1 = channels > 1 && audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (shouldCancel() || encodeError) break;
        const count = Math.min(chunkFrames, totalSamples - offset);
        const planar = new Float32Array(count * channels);
        planar.set(ch0.subarray(offset, offset + count), 0);
        if (channels > 1) {
          planar.set(ch1.subarray(offset, offset + count), count);
        }

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: sr,
          numberOfChannels: channels,
          numberOfFrames: count,
          timestamp: Math.round((offset / sr) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();

        while (audioEncoder.encodeQueueSize > 12 && !shouldCancel() && !encodeError) {
          await sleep(2);
        }
      }
    }

    if (shouldCancel()) {
      return null;
    }
    if (encodeError) {
      throw encodeError;
    }

    await videoEncoder.flush();
    if (audioEncoder) {
      await audioEncoder.flush();
    }

    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/mp4' });
  } finally {
    if (videoEncoder.state !== 'closed') {
      try {
        videoEncoder.close();
      } catch {
        // ignore
      }
    }
    if (audioEncoder && audioEncoder.state !== 'closed') {
      try {
        audioEncoder.close();
      } catch {
        // ignore
      }
    }
  }
}
