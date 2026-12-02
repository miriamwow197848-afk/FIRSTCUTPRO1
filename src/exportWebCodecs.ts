import { ArrayBufferTarget as Mp4ArrayBufferTarget, Muxer as Mp4Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmArrayBufferTarget, Muxer as WebmMuxer } from 'webm-muxer';
import { MediaItem, SAMPLE_RATE } from './media';
import { Id, Project } from './model';
import { prepareFrameMedia, renderFrameToCanvas } from './render';

export interface WebCodecsExportResult {
  blob: Blob;
  ext: 'mp4' | 'webm';
  mime: string;
  usedCodec: string;
  hardwareMode: boolean;
}

interface CodecCandidate {
  container: 'mp4' | 'webm';
  muxerCodec: 'avc' | 'hevc' | 'av1' | 'V_VP9' | 'V_VP8' | 'V_AV1';
  webCodecsStrings: string[];
  usedCodec: string;
}

function resolveCandidatesForCodec(codecId: string): CodecCandidate | null {
  const norm = codecId === 'MP4 (H.264)' ? 'H.264 (AVC)' : codecId;
  switch (norm) {
    case 'H.264 (AVC)':
      return {
        container: 'mp4',
        muxerCodec: 'avc',
        webCodecsStrings: ['avc1.64002a', 'avc1.4d002a', 'avc1.42E01E', 'avc1.42001f'],
        usedCodec: 'H.264 (AVC)',
      };
    case 'H.265 (HEVC)':
      return {
        container: 'mp4',
        muxerCodec: 'hevc',
        webCodecsStrings: ['hvc1.1.6.L123.B0', 'hev1.1.6.L123.B0', 'hvc1.1.6.L93.B0', 'hev1.1.6.L93.B0'],
        usedCodec: 'H.265 (HEVC)',
      };
    case 'WebM (VP9)':
      return {
        container: 'webm',
        muxerCodec: 'V_VP9',
        webCodecsStrings: ['vp09.00.41.08', 'vp09.00.31.08', 'vp09.00.10.08'],
        usedCodec: 'WebM (VP9)',
      };
    case 'WebM (VP8)':
      return {
        container: 'webm',
        muxerCodec: 'V_VP8',
        webCodecsStrings: ['vp8'],
        usedCodec: 'WebM (VP8)',
      };
    case 'WebM (AV1)':
      return {
        container: 'webm',
        muxerCodec: 'V_AV1',
        webCodecsStrings: ['av01.0.08M.08', 'av01.0.04M.08'],
        usedCodec: 'WebM (AV1)',
      };
    default:
      return null;
  }
}

export function isWebCodecsAvailable(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof EncodedVideoChunk !== 'undefined'
  );
}

export async function probeWebCodecsSupport(
  codecId: string,
  width: number,
  height: number,
  fps: number,
  preferHardware = true,
): Promise<{ supported: boolean; codecString?: string; hardware: boolean }> {
  if (!isWebCodecsAvailable()) return { supported: false, hardware: false };
  const candidate = resolveCandidatesForCodec(codecId);
  if (!candidate) return { supported: false, hardware: false };

  const evenW = Math.max(2, width & ~1);
  const evenH = Math.max(2, height & ~1);
  const pixels = evenW * evenH;
  const bitrate = pixels >= 3840 * 2160 ? 36_000_000 : pixels >= 1920 * 1080 ? 20_000_000 : 12_000_000;

  const modes: HardwareAcceleration[] = preferHardware
    ? ['prefer-hardware', 'no-preference']
    : ['no-preference'];

  for (const hwMode of modes) {
    for (const cStr of candidate.webCodecsStrings) {
      try {
        const res = await VideoEncoder.isConfigSupported({
          codec: cStr,
          width: evenW,
          height: evenH,
          bitrate,
          framerate: Math.max(1, fps),
          hardwareAcceleration: hwMode,
        });
        if (res.supported) {
          return {
            supported: true,
            codecString: cStr,
            hardware: hwMode === 'prefer-hardware',
          };
        }
      } catch {
        // try next codec string
      }
    }
  }

  return { supported: false, hardware: false };
}

async function resolveAudioEncoderConfig(
  container: 'mp4' | 'webm',
  channels: number,
  sampleRate: number,
): Promise<{ codec: string; muxerCodec: 'aac' | 'opus' | 'A_OPUS'; bitrate: number } | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return null;

  const candidates: { codec: string; muxerCodec: 'aac' | 'opus' | 'A_OPUS'; bitrate: number }[] =
    container === 'mp4'
      ? [
          { codec: 'mp4a.40.2', muxerCodec: 'aac', bitrate: 192_000 },
          { codec: 'opus', muxerCodec: 'opus', bitrate: 192_000 },
        ]
      : [{ codec: 'opus', muxerCodec: 'A_OPUS', bitrate: 192_000 }];

  for (const cand of candidates) {
    try {
      const sup = await AudioEncoder.isConfigSupported({
        codec: cand.codec,
        numberOfChannels: channels,
        sampleRate,
        bitrate: cand.bitrate,
      });
      if (sup.supported) return cand;
    } catch {
      // try next audio codec
    }
  }
  return null;
}

export async function exportTimelineWithWebCodecs(args: {
  project: Project;
  mediaMap: Map<Id, MediaItem>;
  width: number;
  height: number;
  fps: number;
  codecId: string;
  mixedAudio: Float32Array | null;
  audioChannels: 1 | 2;
  preferHardware: boolean;
  isCancelled: () => boolean;
  onProgress: (frame: number, total: number, statusText: string) => void;
}): Promise<WebCodecsExportResult> {
  const {
    project,
    mediaMap,
    width,
    height,
    fps,
    codecId,
    mixedAudio,
    audioChannels,
    preferHardware,
    isCancelled,
    onProgress,
  } = args;

  const candidate = resolveCandidatesForCodec(codecId);
  if (!candidate) {
    throw new Error(`Códec no compatible con WebCodecs: ${codecId}`);
  }

  // H.264 / H.265 / VP9 require even frame dimensions
  const encW = Math.max(2, width & ~1);
  const encH = Math.max(2, height & ~1);
  const probe = await probeWebCodecsSupport(codecId, encW, encH, fps, preferHardware);
  if (!probe.supported || !probe.codecString) {
    throw new Error(`WebCodecs no compatible en este navegador para ${codecId}`);
  }

  const totalFrames = Math.max(1, Math.round(Math.max(0.05, args.project ? getSafeDuration(project) : 1) * fps));
  const pixels = encW * encH;
  const videoBitrate = pixels >= 3840 * 2160 ? 36_000_000 : pixels >= 1920 * 1080 ? 20_000_000 : 12_000_000;

  const hasAudioInput = Boolean(mixedAudio && mixedAudio.length >= 2);
  const audioCfg = hasAudioInput
    ? await resolveAudioEncoderConfig(candidate.container, audioChannels, SAMPLE_RATE)
    : null;

  let encoderError: Error | null = null;

  const workCanvas = document.createElement('canvas');
  workCanvas.width = encW;
  workCanvas.height = encH;
  const workCtx = workCanvas.getContext('2d');
  if (!workCtx) {
    throw new Error('No se pudo inicializar el lienzo de renderizado');
  }

  if (candidate.container === 'mp4') {
    const target = new Mp4ArrayBufferTarget();
    const muxer = new Mp4Muxer({
      target,
      video: {
        codec: candidate.muxerCodec as 'avc' | 'hevc' | 'av1',
        width: encW,
        height: encH,
        frameRate: fps,
      },
      audio: audioCfg
        ? {
            codec: audioCfg.muxerCodec as 'aac' | 'opus',
            numberOfChannels: audioChannels,
            sampleRate: SAMPLE_RATE,
          }
        : undefined,
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    videoEncoder.configure({
      codec: probe.codecString,
      width: encW,
      height: encH,
      bitrate: videoBitrate,
      framerate: fps,
      hardwareAcceleration: probe.hardware ? 'prefer-hardware' : 'no-preference',
    });

    let audioEncoder: AudioEncoder | null = null;
    if (audioCfg && mixedAudio) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (err) => {
          encoderError = err instanceof Error ? err : new Error(String(err));
        },
      });
      audioEncoder.configure({
        codec: audioCfg.codec,
        numberOfChannels: audioChannels,
        sampleRate: SAMPLE_RATE,
        bitrate: audioCfg.bitrate,
      });
      await encodePcmAudio(audioEncoder, mixedAudio, audioChannels, SAMPLE_RATE);
    }

    const tStart = performance.now();
    const keyEvery = Math.max(1, Math.round(fps * 2));
    for (let f = 0; f < totalFrames; f++) {
      if (isCancelled() || encoderError) break;
      const t = (f + 0.5) / fps;
      await prepareFrameMedia(project, mediaMap, t);
      if (isCancelled() || encoderError) break;
      renderFrameToCanvas(workCtx, project, mediaMap, t, encW, encH, { exportMode: true });

      while (videoEncoder.encodeQueueSize > 8 && !isCancelled() && !encoderError) {
        await new Promise((r) => setTimeout(r, 4));
      }
      if (isCancelled() || encoderError) break;

      const timestamp = Math.round((f / fps) * 1_000_000);
      const duration = Math.round(1_000_000 / fps);
      const vf = new VideoFrame(workCanvas, { timestamp, duration });
      videoEncoder.encode(vf, { keyFrame: f % keyEvery === 0 });
      vf.close();

      if (f % 3 === 0 || f === totalFrames - 1) {
        const elapsedSec = Math.max(0.1, (performance.now() - tStart) / 1000);
        const speedFps = ((f + 1) / elapsedSec).toFixed(1);
        const tag = probe.hardware ? 'GPU WebCodecs' : 'WebCodecs';
        onProgress(
          f + 1,
          totalFrames,
          `Renderizando ${tag} (${candidate.usedCodec})… ${f + 1}/${totalFrames} (${speedFps} fps)`,
        );
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (isCancelled()) {
      try {
        videoEncoder.close();
        audioEncoder?.close();
      } catch {
        // ignore
      }
      throw new Error('Exportación cancelada');
    }

    await videoEncoder.flush();
    videoEncoder.close();
    if (audioEncoder) {
      await audioEncoder.flush();
      audioEncoder.close();
    }
    if (encoderError) throw encoderError;

    muxer.finalize();
    return {
      blob: new Blob([target.buffer], { type: 'video/mp4' }),
      ext: 'mp4',
      mime: 'video/mp4',
      usedCodec: candidate.usedCodec,
      hardwareMode: probe.hardware,
    };
  }

  // WebM muxer path (VP9 / VP8 / AV1)
  const target = new WebmArrayBufferTarget();
  const muxer = new WebmMuxer({
    target,
    video: {
      codec: candidate.muxerCodec,
      width: encW,
      height: encH,
      frameRate: fps,
    },
    audio: audioCfg
      ? {
          codec: 'A_OPUS',
          numberOfChannels: audioChannels,
          sampleRate: SAMPLE_RATE,
        }
      : undefined,
    firstTimestampBehavior: 'offset',
  });

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: probe.codecString,
    width: encW,
    height: encH,
    bitrate: videoBitrate,
    framerate: fps,
    hardwareAcceleration: probe.hardware ? 'prefer-hardware' : 'no-preference',
  });

  let audioEncoder: AudioEncoder | null = null;
  if (audioCfg && mixedAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure({
      codec: audioCfg.codec,
      numberOfChannels: audioChannels,
      sampleRate: SAMPLE_RATE,
      bitrate: audioCfg.bitrate,
    });
    await encodePcmAudio(audioEncoder, mixedAudio, audioChannels, SAMPLE_RATE);
  }

  const tStart = performance.now();
  const keyEvery = Math.max(1, Math.round(fps * 2));
  for (let f = 0; f < totalFrames; f++) {
    if (isCancelled() || encoderError) break;
    const t = (f + 0.5) / fps;
    await prepareFrameMedia(project, mediaMap, t);
    if (isCancelled() || encoderError) break;
    renderFrameToCanvas(workCtx, project, mediaMap, t, encW, encH, { exportMode: true });

    while (videoEncoder.encodeQueueSize > 8 && !isCancelled() && !encoderError) {
      await new Promise((r) => setTimeout(r, 4));
    }
    if (isCancelled() || encoderError) break;

    const timestamp = Math.round((f / fps) * 1_000_000);
    const duration = Math.round(1_000_000 / fps);
    const vf = new VideoFrame(workCanvas, { timestamp, duration });
    videoEncoder.encode(vf, { keyFrame: f % keyEvery === 0 });
    vf.close();

    if (f % 3 === 0 || f === totalFrames - 1) {
      const elapsedSec = Math.max(0.1, (performance.now() - tStart) / 1000);
      const speedFps = ((f + 1) / elapsedSec).toFixed(1);
      const tag = probe.hardware ? 'GPU WebCodecs' : 'WebCodecs';
      onProgress(
        f + 1,
        totalFrames,
        `Renderizando ${tag} (${candidate.usedCodec})… ${f + 1}/${totalFrames} (${speedFps} fps)`,
      );
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (isCancelled()) {
    try {
      videoEncoder.close();
      audioEncoder?.close();
    } catch {
      // ignore
    }
    throw new Error('Exportación cancelada');
  }

  await videoEncoder.flush();
  videoEncoder.close();
  if (audioEncoder) {
    await audioEncoder.flush();
    audioEncoder.close();
  }
  if (encoderError) throw encoderError;

  muxer.finalize();
  return {
    blob: new Blob([target.buffer], { type: 'video/webm' }),
    ext: 'webm',
    mime: 'video/webm',
    usedCodec: candidate.usedCodec,
    hardwareMode: probe.hardware,
  };
}

function getSafeDuration(p: Project): number {
  let maxEnd = 0;
  for (const c of p.primary) maxEnd = Math.max(maxEnd, c.start + c.dur);
  for (const c of p.connected) maxEnd = Math.max(maxEnd, c.start + c.dur);
  if (p.subtitles && p.subtitleStyle?.enabled !== false) {
    for (const cue of p.subtitles) {
      maxEnd = Math.max(maxEnd, cue.start + cue.dur);
    }
  }
  return maxEnd;
}

async function encodePcmAudio(
  encoder: AudioEncoder,
  interleavedStereo: Float32Array,
  channels: 1 | 2,
  sampleRate: number,
): Promise<void> {
  const totalFrames = Math.floor(interleavedStereo.length / 2);
  const chunkSize = 2048;

  for (let offset = 0; offset < totalFrames; offset += chunkSize) {
    const count = Math.min(chunkSize, totalFrames - offset);
    const planar = new Float32Array(count * channels);
    if (channels === 1) {
      for (let i = 0; i < count; i++) {
        const si = (offset + i) * 2;
        planar[i] = (interleavedStereo[si] + interleavedStereo[si + 1]) * 0.5;
      }
    } else {
      for (let i = 0; i < count; i++) {
        const si = (offset + i) * 2;
        planar[i] = interleavedStereo[si];
        planar[count + i] = interleavedStereo[si + 1];
      }
    }

    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate,
      numberOfFrames: count,
      numberOfChannels: channels,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: planar,
    });
    encoder.encode(audioData);
    audioData.close();

    if (encoder.encodeQueueSize > 16) {
      await new Promise((r) => setTimeout(r, 2));
    }
  }
}
