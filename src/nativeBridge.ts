import type { MediaItem } from './media';
import type { Id, Project } from './model';
import { prepareFrameMedia, renderFrameToCanvas } from './render';

export interface NativeCapabilities {
  isDesktop: boolean;
  platform: string;
  arch: string;
  totalMemGB: number;
  cpuCores: number;
  ffmpegAvailable: boolean;
  ffmpegPath: string;
  encoders: string[];
  hasNvenc: { h264: boolean; hevc: boolean; av1: boolean };
  hasProRes: boolean;
  hasDnxhr: boolean;
  cacheDir: string;
  exportsDir: string;
}

interface FirstCutNativeApi {
  isDesktop: boolean;
  getFilePath(file: File): string;
  getCapabilities(): Promise<NativeCapabilities>;
  startExport(options: {
    name: string;
    width: number;
    height: number;
    fps: number;
    codecId: string;
    wavBytes?: Uint8Array | null;
  }): Promise<{
    ok: boolean;
    jobId?: string;
    outPath?: string;
    ext?: string;
    usedCodec?: string;
    hardwareMode?: boolean;
    error?: string;
  }>;
  writeExportFrame(jobId: string, rgbaBytes: Uint8Array): Promise<{ ok: boolean }>;
  finishExport(jobId: string): Promise<{ ok: boolean; outPath?: string; error?: string }>;
  cancelExport(jobId: string): Promise<boolean>;
  revealFile(filePath: string): Promise<boolean>;
  saveFileAs(sourcePath: string, defaultName: string): Promise<{ saved: boolean; path: string | null }>;
  transcodeProxy(inputPath: string): Promise<{ ok: boolean; proxyPath?: string; proxyUrl?: string; error?: string }>;
  clearRenderCache(): Promise<{ removed: number }>;
}

declare global {
  interface Window {
    firstCutNative?: FirstCutNativeApi;
  }
}

let cachedCapsPromise: Promise<NativeCapabilities | null> | null = null;

export function isNativeDesktop(): boolean {
  return Boolean(typeof window !== 'undefined' && window.firstCutNative?.isDesktop);
}

export function getNativeCapabilities(): Promise<NativeCapabilities | null> {
  if (!isNativeDesktop() || !window.firstCutNative) {
    return Promise.resolve(null);
  }
  if (!cachedCapsPromise) {
    cachedCapsPromise = window.firstCutNative.getCapabilities().catch(() => null);
  }
  return cachedCapsPromise;
}

export async function transcodeFileToNativeProxy(
  file: File,
): Promise<{ ok: boolean; proxyUrl?: string; proxyPath?: string }> {
  if (!isNativeDesktop() || !window.firstCutNative) {
    return { ok: false };
  }
  const filePath = window.firstCutNative.getFilePath(file);
  if (!filePath) return { ok: false };
  try {
    const res = await window.firstCutNative.transcodeProxy(filePath);
    if (res.ok && res.proxyUrl) {
      return { ok: true, proxyUrl: res.proxyUrl, proxyPath: res.proxyPath };
    }
  } catch {
    // ignore and let caller fall back
  }
  return { ok: false };
}

export async function revealNativeFile(filePath: string): Promise<boolean> {
  if (!isNativeDesktop() || !window.firstCutNative) return false;
  return window.firstCutNative.revealFile(filePath).catch(() => false);
}

export async function saveNativeFileAs(
  sourcePath: string,
  defaultName: string,
): Promise<{ saved: boolean; path: string | null }> {
  if (!isNativeDesktop() || !window.firstCutNative) return { saved: false, path: null };
  return window.firstCutNative.saveFileAs(sourcePath, defaultName).catch(() => ({ saved: false, path: null }));
}

function getSafeExportDuration(p: Project): number {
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

export async function exportTimelineWithNativeFfmpeg(args: {
  name: string;
  project: Project;
  mediaMap: Map<Id, MediaItem>;
  width: number;
  height: number;
  fps: number;
  codecId: string;
  wavBytes: Uint8Array | null;
  isCancelled: () => boolean;
  onProgress: (frame: number, total: number, statusText: string) => void;
}): Promise<{
  outPath: string;
  ext: string;
  usedCodec: string;
  hardwareMode: boolean;
}> {
  if (!isNativeDesktop() || !window.firstCutNative) {
    throw new Error('Modo escritorio nativo no disponible');
  }
  const native = window.firstCutNative;
  const encW = Math.max(2, args.width & ~1);
  const encH = Math.max(2, args.height & ~1);
  const totalFrames = Math.max(1, Math.round(Math.max(0.05, getSafeExportDuration(args.project)) * args.fps));

  const startRes = await native.startExport({
    name: args.name,
    width: encW,
    height: encH,
    fps: args.fps,
    codecId: args.codecId,
    wavBytes: args.wavBytes,
  });

  if (!startRes.ok || !startRes.jobId) {
    throw new Error(startRes.error || `FFmpeg no soporta ${args.codecId}`);
  }

  const jobId = startRes.jobId;
  const usedCodec = startRes.usedCodec || args.codecId;
  const ext = startRes.ext || 'mp4';
  const hardwareMode = Boolean(startRes.hardwareMode);

  const workCanvas = document.createElement('canvas');
  workCanvas.width = encW;
  workCanvas.height = encH;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) {
    await native.cancelExport(jobId);
    throw new Error('No se pudo inicializar el lienzo RGBA nativo');
  }

  const tStart = performance.now();
  try {
    for (let f = 0; f < totalFrames; f++) {
      if (args.isCancelled()) {
        await native.cancelExport(jobId);
        throw new Error('Exportación cancelada');
      }
      const t = (f + 0.5) / args.fps;
      await prepareFrameMedia(args.project, args.mediaMap, t);
      if (args.isCancelled()) {
        await native.cancelExport(jobId);
        throw new Error('Exportación cancelada');
      }

      renderFrameToCanvas(workCtx, args.project, args.mediaMap, t, encW, encH, { exportMode: true });
      const img = workCtx.getImageData(0, 0, encW, encH);
      const bytes = new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength);
      const wr = await native.writeExportFrame(jobId, bytes);
      if (!wr.ok) {
        throw new Error('Error enviando fotograma al motor FFmpeg');
      }

      if (f % 2 === 0 || f === totalFrames - 1) {
        const elapsedSec = Math.max(0.1, (performance.now() - tStart) / 1000);
        const speedFps = ((f + 1) / elapsedSec).toFixed(1);
        const tag = hardwareMode ? 'FFmpeg GPU NVENC' : 'FFmpeg Pro';
        args.onProgress(
          f + 1,
          totalFrames,
          `Exportando ${tag} (${usedCodec})… ${f + 1}/${totalFrames} (${speedFps} fps)`,
        );
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    const fin = await native.finishExport(jobId);
    if (!fin.ok || !fin.outPath) {
      throw new Error(fin.error || 'Fallo al finalizar el archivo exportado');
    }
    return {
      outPath: fin.outPath,
      ext,
      usedCodec,
      hardwareMode,
    };
  } catch (err) {
    await native.cancelExport(jobId).catch(() => {});
    throw err;
  }
}
