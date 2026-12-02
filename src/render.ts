// Frame compositor: primary storyline (with cross dissolves), connected clips above it,
// titles, compound clips, and procedural generators with flicker-free video frame caching.

import { PACKAGES_BY_ID } from './data/catalog';
import { getCachedFramePair, requestClipFrameCache } from './engine/frameCache';
import { ConcatShaderEngine } from './engine/shaderEngine';
import { MediaItem } from './media';
import {
  Clip,
  GenKind,
  Id,
  PlaceholderSpec,
  Project,
  TitleSpec,
  clipAt,
  clipContains,
  clipSourceTimeAt,
  evaluateClipColor,
  evaluateClipCrop,
  evaluateClipGpuLayers,
  evaluateClipTransform,
  evaluateClipVolume,
  hasClipColorGrade,
} from './model';
import { drawSubtitlesToCanvas } from './subtitleRender';
import { drawAdvancedTitleToCanvas } from './titleRender';
import type { TransitionConfig } from './types/effects';

export interface RenderFrameOptions {
  playing?: boolean;
  playRate?: number;
  exportMode?: boolean;
  bypassColor?: boolean;
  onFrameNeedRedraw?: () => void;
  parentMuted?: boolean;
  parentGain?: number;
}

let gradCanvas: HTMLCanvasElement | null = null;
let noiseCanvas: HTMLCanvasElement | null = null;
let gpuEngine: ConcatShaderEngine | null | undefined = undefined;
const workCanvases: HTMLCanvasElement[] = [];
let transPrevCanvas: HTMLCanvasElement | null = null;
let transNextCanvas: HTMLCanvasElement | null = null;
let blendWorkCanvas: HTMLCanvasElement | null = null;

function getGpuEngine(): ConcatShaderEngine | null {
  if (gpuEngine !== undefined) return gpuEngine;
  try {
    const c = document.createElement('canvas');
    gpuEngine = new ConcatShaderEngine(c, { alpha: true });
  } catch {
    gpuEngine = null;
  }
  return gpuEngine;
}

function ensureOffscreenSize(canvas: HTMLCanvasElement | null, w: number, h: number): HTMLCanvasElement {
  const c = canvas ?? document.createElement('canvas');
  const rw = Math.max(2, Math.round(w));
  const rh = Math.max(2, Math.round(h));
  if (c.width !== rw) c.width = rw;
  if (c.height !== rh) c.height = rh;
  return c;
}

function getWorkCanvas(depth: number, w: number, h: number): HTMLCanvasElement {
  const c = ensureOffscreenSize(workCanvases[depth] ?? null, w, h);
  workCanvases[depth] = c;
  return c;
}

const videoFrameCache = new WeakMap<HTMLVideoElement, HTMLCanvasElement>();
const videoSeekRedrawMap = new WeakMap<HTMLVideoElement, () => void>();
const videoSeekHooked = new WeakSet<HTMLVideoElement>();
const pendingInitialSeekMap = new WeakMap<HTMLVideoElement, number>();
const auxVideoByPrimary = new WeakMap<HTMLVideoElement, HTMLVideoElement>();
const audioPoolVideos = new Map<string, { video: HTMLVideoElement; srcUrl: string }>();
const activeAudioKeysThisFrame = new Set<string>();
const loggedShaderErrors = new Set<string>();

interface ClipRenderExtra {
  videoOverride?: HTMLVideoElement;
  holdAtEdge?: boolean;
  forceMuted?: boolean;
}

function logShaderErrors(errors: string[]): void {
  for (const err of errors) {
    if (!loggedShaderErrors.has(err)) {
      loggedShaderErrors.add(err);
      console.warn('[ShaderEngine]', err);
    }
  }
}

function getAuxVideo(item: MediaItem): HTMLVideoElement | null {
  const primary = item.videoEl;
  if (!primary) return null;
  let aux = auxVideoByPrimary.get(primary);
  const srcUrl = primary.currentSrc || primary.src || item.objectUrl;
  if (!aux && srcUrl) {
    aux = document.createElement('video');
    aux.src = srcUrl;
    aux.preload = 'auto';
    aux.muted = true;
    aux.playsInline = true;
    auxVideoByPrimary.set(primary, aux);
  } else if (aux && srcUrl && aux.src !== srcUrl) {
    aux.src = srcUrl;
  }
  return aux ?? null;
}

function getAudioPoolVideo(poolKey: string, srcUrl: string): HTMLVideoElement | null {
  if (!srcUrl) return null;
  const existing = audioPoolVideos.get(poolKey);
  if (existing) {
    if (existing.srcUrl !== srcUrl) {
      existing.video.src = srcUrl;
      existing.srcUrl = srcUrl;
    }
    return existing.video;
  }
  const v = document.createElement('video');
  v.src = srcUrl;
  v.preload = 'auto';
  v.muted = true;
  v.playsInline = true;
  audioPoolVideos.set(poolKey, { video: v, srcUrl });
  return v;
}

function evaluateEffectiveClipAudioVolume(c: Clip, t: number): number {
  const localT = Math.max(0, Math.min(c.dur, t - c.start));
  let vol = evaluateClipVolume(c, localT);
  if (c.fadeIn > 0 && localT < c.fadeIn) {
    vol *= localT / c.fadeIn;
  }
  if (c.fadeOut > 0 && localT > c.dur - c.fadeOut) {
    vol *= Math.max(0, (c.dur - localT) / c.fadeOut);
  }
  return Math.max(0, Math.min(1, vol));
}

function captureVideoFrame(video: HTMLVideoElement): HTMLCanvasElement | null {
  if (video.readyState < 2 || video.seeking || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return videoFrameCache.get(video) ?? null;
  }
  let cache = videoFrameCache.get(video);
  if (!cache) {
    cache = document.createElement('canvas');
    videoFrameCache.set(video, cache);
  }
  if (cache.width !== video.videoWidth) cache.width = video.videoWidth;
  if (cache.height !== video.videoHeight) cache.height = video.videoHeight;
  const cctx = cache.getContext('2d');
  if (cctx) {
    cctx.drawImage(video, 0, 0, cache.width, cache.height);
  }
  return cache;
}

function getBestVideoSource(
  video: HTMLVideoElement,
): { src: HTMLVideoElement | HTMLCanvasElement; sw: number; sh: number } | null {
  if (video.readyState >= 2 && !video.seeking && video.videoWidth > 0 && video.videoHeight > 0) {
    captureVideoFrame(video);
    return { src: video, sw: video.videoWidth, sh: video.videoHeight };
  }
  const cached = videoFrameCache.get(video);
  if (cached && cached.width > 0 && cached.height > 0) {
    return { src: cached, sw: cached.width, sh: cached.height };
  }
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    return { src: video, sw: video.videoWidth, sh: video.videoHeight };
  }
  return null;
}

export function pauseAllProjectVideos(mediaMap: Map<Id, MediaItem>): void {
  for (const item of mediaMap.values()) {
    if (item.videoEl) {
      item.videoEl.muted = true;
      if (!item.videoEl.paused) {
        try {
          item.videoEl.pause();
        } catch {
          // ignore
        }
      }
      const aux = auxVideoByPrimary.get(item.videoEl);
      if (aux) {
        aux.muted = true;
        if (!aux.paused) {
          try {
            aux.pause();
          } catch {
            // ignore
          }
        }
      }
    }
  }
  for (const entry of audioPoolVideos.values()) {
    entry.video.muted = true;
    if (!entry.video.paused) {
      try {
        entry.video.pause();
      } catch {
        // ignore
      }
    }
  }
}

function getOffscreen(ref: 'grad' | 'noise', w: number, h: number): HTMLCanvasElement {
  if (ref === 'grad') {
    if (!gradCanvas) gradCanvas = document.createElement('canvas');
    if (gradCanvas.width !== w) gradCanvas.width = w;
    if (gradCanvas.height !== h) gradCanvas.height = h;
    return gradCanvas;
  }
  if (!noiseCanvas) noiseCanvas = document.createElement('canvas');
  if (noiseCanvas.width !== w) noiseCanvas.width = w;
  if (noiseCanvas.height !== h) noiseCanvas.height = h;
  return noiseCanvas;
}

export function genFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  g: GenKind,
  t: number,
  w: number,
  h: number,
): void {
  if (g === 'Bars') {
    const bars = [
      'rgb(192,192,192)',
      'rgb(192,192,0)',
      'rgb(0,192,192)',
      'rgb(0,192,0)',
      'rgb(192,0,192)',
      'rgb(192,0,0)',
      'rgb(0,0,192)',
    ];
    const bw = w / 7;
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = bars[i];
      ctx.fillRect(i * bw, 0, bw + 1, h * 0.7);
    }
    ctx.fillStyle = 'rgb(8,8,8)';
    ctx.fillRect(0, h * 0.7, w, h * 0.04 + 1);
    const grays = ['rgb(16,16,16)', 'rgb(48,48,48)', 'rgb(96,96,96)', 'rgb(168,168,168)'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = grays[i];
      ctx.fillRect((i * w) / 4, h * 0.74, w / 4 + 1, h * 0.26 + 1);
    }
    return;
  }

  if (g === 'Gradient') {
    const rw = Math.min(w, 320);
    const rh = Math.min(h, 180);
    const oc = getOffscreen('grad', rw, rh);
    const octx = oc.getContext('2d');
    if (octx) {
      const img = octx.createImageData(rw, rh);
      const data = img.data;
      const phase = t * 0.08;
      for (let y = 0; y < rh; y++) {
        const v = y / rh;
        const gVal = (Math.cos(v * 1.9 - phase * 0.8) * 0.5 + 0.5) * 0.55 + 0.14;
        for (let x = 0; x < rw; x++) {
          const u = x / rw;
          const rVal = (Math.sin(u * 1.6 + phase) * 0.5 + 0.5) * 0.5 + 0.16;
          const bVal = (Math.sin((u + v) * 1.3 + phase * 1.3) * 0.5 + 0.5) * 0.5 + 0.28;
          const vig = 1.0 - Math.abs(u - 0.5) * 0.55 - Math.abs(v - 0.5) * 0.55;
          const idx = (y * rw + x) * 4;
          data[idx] = Math.max(0, Math.min(255, rVal * vig * 255));
          data[idx + 1] = Math.max(0, Math.min(255, gVal * vig * 255));
          data[idx + 2] = Math.max(0, Math.min(255, bVal * vig * 255));
          data[idx + 3] = 255;
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(oc, 0, 0, w, h);
    }
    return;
  }

  if (g === 'Countdown') {
    ctx.fillStyle = 'rgb(22,24,28)';
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const fract = t - Math.floor(t);
    const outerR = Math.min(w, h) * 0.42;
    const innerR = Math.min(w, h) * 0.29;

    ctx.fillStyle = 'rgb(42,46,54)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, outerR, -Math.PI / 2, -Math.PI / 2 + fract * Math.PI * 2, false);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgb(186,188,194)';
    ctx.lineWidth = Math.max(1, h * 0.004);
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();

    const secs = Math.floor(Math.max(0, t)) % 10;
    const fontSize = Math.max(10, h * 0.42);
    ctx.fillStyle = 'rgb(240,240,245)';
    ctx.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(secs), cx, cy + fontSize * 0.04);
    return;
  }

  if (g === 'Grid') {
    ctx.fillStyle = 'rgb(14,18,24)';
    ctx.fillRect(0, 0, w, h);
    const step = Math.max(8, w / 24);
    const shift = (t * 20) % step;
    ctx.strokeStyle = 'rgb(58,88,122)';
    ctx.lineWidth = Math.max(1, w / 640);
    ctx.beginPath();
    for (let x = step - shift; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = step - shift; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    return;
  }

  if (g === 'Noise') {
    const rw = Math.min(w, 240);
    const rh = Math.min(h, 135);
    const oc = getOffscreen('noise', rw, rh);
    const octx = oc.getContext('2d');
    if (octx) {
      const img = octx.createImageData(rw, rh);
      const data = img.data;
      const t8 = Math.floor(t * 24) >>> 0;
      for (let y = 0; y < rh; y++) {
        for (let x = 0; x < rw; x++) {
          let s = (x ^ (y << 8) ^ (t8 << 16)) >>> 0;
          s ^= s << 13;
          s ^= s >>> 17;
          s ^= s << 5;
          const v = (s & 0xff) >> 1;
          const idx = (y * rw + x) * 4;
          data[idx] = v;
          data[idx + 1] = v;
          data[idx + 2] = v;
          data[idx + 3] = 255;
        }
      }
      octx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(oc, 0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
    }
  }
}

export function drawTitleToCanvas(
  ctx: CanvasRenderingContext2D,
  spec: TitleSpec,
  w: number,
  h: number,
  clipTime = 1.0,
  clipDur = 5.0,
): void {
  drawAdvancedTitleToCanvas(ctx, spec, clipTime, clipDur, w, h);
}

function drawPlaceholderToCanvas(
  ctx: CanvasRenderingContext2D,
  spec: PlaceholderSpec,
  w: number,
  h: number,
  clearBg = true,
): void {
  const accent = spec.accentHex || '#4da3ff';
  const pad = Math.round(Math.min(w, h) * 0.045);

  ctx.save();
  if (clearBg) {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#13161d');
    bg.addColorStop(0.55, '#191d28');
    bg.addColorStop(1, '#10131a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = 'rgba(18, 22, 31, 0.92)';
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle ambient glow from template accent
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 10, w * 0.5, h * 0.48, Math.max(w, h) * 0.55);
  glow.addColorStop(0, `${accent}24`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // Dashed drop-zone perimeter
  ctx.strokeStyle = `${accent}aa`;
  ctx.lineWidth = Math.max(1.5, Math.min(w, h) * 0.0035);
  ctx.setLineDash([Math.max(8, w * 0.014), Math.max(6, w * 0.01)]);
  ctx.strokeRect(pad, pad, Math.max(4, w - pad * 2), Math.max(4, h - pad * 2));
  ctx.setLineDash([]);

  // Corner viewfinder brackets
  const cornerLen = Math.min(w, h) * 0.065;
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.005);
  const corners = [
    [pad, pad, 1, 1],
    [w - pad, pad, -1, 1],
    [pad, h - pad, 1, -1],
    [w - pad, h - pad, -1, -1],
  ] as const;
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * cornerLen, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * cornerLen);
    ctx.stroke();
  }

  // Center badge + slot label + drop cue
  const unit = Math.min(w, h);
  const badgeSize = Math.max(24, unit * 0.11);
  const cy = h * 0.44;
  ctx.fillStyle = `${accent}28`;
  ctx.strokeStyle = `${accent}cc`;
  ctx.lineWidth = Math.max(1.5, unit * 0.003);
  ctx.beginPath();
  ctx.roundRect(w * 0.5 - badgeSize * 0.72, cy - badgeSize * 0.5, badgeSize * 1.44, badgeSize, badgeSize * 0.24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${Math.round(badgeSize * 0.48)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(spec.slotIndex).padStart(2, '0'), w * 0.5, cy + 1);

  const labelFontSize = Math.max(12, Math.round(unit * 0.044));
  ctx.fillStyle = '#eef1f6';
  ctx.font = `600 ${labelFontSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(spec.label || `Hueco ${spec.slotIndex}`, w * 0.5, cy + badgeSize * 0.85, w - pad * 3);

  const hintFontSize = Math.max(10, Math.round(unit * 0.027));
  ctx.fillStyle = 'rgba(220, 224, 232, 0.7)';
  ctx.font = `400 ${hintFontSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(
    spec.hint || 'Arrastra un vídeo o foto para reemplazar',
    w * 0.5,
    cy + badgeSize * 0.85 + labelFontSize * 1.28,
    w - pad * 3,
  );
  ctx.restore();
}

function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  sw: number,
  sh: number,
  w: number,
  h: number,
  clearBg = true,
): void {
  if (clearBg) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const scale = Math.min(w / Math.max(1, sw), h / Math.max(1, sh));
  const dw = sw * scale;
  const dh = sh * scale;
  const ox = (w - dw) / 2;
  const oy = (h - dh) / 2;
  ctx.drawImage(src, ox, oy, dw, dh);
}

function clipSourceTime(c: Clip, t: number): number {
  return clipSourceTimeAt(c, t);
}

function syncVideoForPreview(
  video: HTMLVideoElement,
  duration: number,
  srcT: number,
  clipSpeed: number,
  reversed: boolean,
  hasDecodedAudio: boolean,
  clipMuted: boolean,
  clipVolume: number,
  options?: RenderFrameOptions,
  holdAtEdge = false,
  forceMuted = false,
): void {
  const safeDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration;
  const targetT = Math.max(0, Math.min(Math.max(0, safeDur - 0.002), srcT));

  if (options?.onFrameNeedRedraw) {
    videoSeekRedrawMap.set(video, options.onFrameNeedRedraw);
  }
  if (!videoSeekHooked.has(video)) {
    videoSeekHooked.add(video);
    video.addEventListener('loadedmetadata', () => {
      const pending = pendingInitialSeekMap.get(video);
      if (pending !== undefined) {
        pendingInitialSeekMap.delete(video);
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : pending + 1;
        const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.002), pending));
        if (Math.abs(video.currentTime - clamped) > 0.04) {
          video.currentTime = clamped;
        }
      }
    });
    video.addEventListener('seeked', () => {
      captureVideoFrame(video);
      videoSeekRedrawMap.get(video)?.();
    });
  }

  const playing = Boolean(options?.playing);
  const playRate = options?.playRate ?? 1;

  if (playing && playRate > 0 && !reversed && !holdAtEdge) {
    if (!forceMuted && !hasDecodedAudio && !clipMuted) {
      video.muted = false;
      video.volume = Math.max(0, Math.min(1, clipVolume));
    } else {
      video.muted = true;
    }
    const effRate = Math.max(0.1, Math.min(8, Math.abs(playRate) * clipSpeed));
    if (video.readyState < 1) {
      pendingInitialSeekMap.set(video, targetT);
    } else {
      pendingInitialSeekMap.delete(video);
    }
    if (video.paused) {
      if (video.readyState >= 1 && Math.abs(video.currentTime - targetT) > 0.06) {
        video.currentTime = targetT;
      }
      video.playbackRate = effRate;
      void video.play().catch(() => {});
    } else {
      const drift = targetT - video.currentTime;
      if (video.readyState >= 1 && !video.seeking && Math.abs(drift) > 0.22) {
        video.currentTime = targetT;
        if (Math.abs(video.playbackRate - effRate) > 0.04) {
          video.playbackRate = effRate;
        }
      } else if (Math.abs(drift) > 0.045 && effRate >= 0.25) {
        // Gentle PLL micro-adjustment avoids jarring seek jumps during playback
        const nudgeRate = Math.max(0.1, Math.min(8, effRate * (drift > 0 ? 1.05 : 0.95)));
        if (Math.abs(video.playbackRate - nudgeRate) > 0.015) {
          video.playbackRate = nudgeRate;
        }
      } else if (Math.abs(video.playbackRate - effRate) > 0.03) {
        video.playbackRate = effRate;
      }
    }
  } else {
    video.muted = true;
    if (!video.paused) {
      try {
        video.pause();
      } catch {
        // ignore
      }
    }
    if (video.readyState < 1) {
      pendingInitialSeekMap.set(video, targetT);
    } else {
      pendingInitialSeekMap.delete(video);
      if (!video.seeking && Math.abs(video.currentTime - targetT) > (holdAtEdge ? 0.02 : 0.028)) {
        video.currentTime = targetT;
      }
    }
  }
}

async function seekVideoExact(video: HTMLVideoElement, targetT: number, timeoutMs = 1200): Promise<void> {
  if (!video.paused) {
    try {
      video.pause();
    } catch {
      // ignore
    }
  }
  const safeDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetT + 1;
  const clamped = Math.max(0, Math.min(Math.max(0, safeDur - 0.002), targetT));

  if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - clamped) <= 0.012) {
    captureVideoFrame(video);
    return;
  }

  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('seeked', onSeeked);
      clearTimeout(timer);
      captureVideoFrame(video);
      resolve();
    };
    const onSeeked = () => finish();
    const timer = window.setTimeout(finish, timeoutMs);
    video.addEventListener('seeked', onSeeked);
    video.currentTime = clamped;
  });
}

function collectActiveVideos(
  p: Project,
  mediaMap: Map<Id, MediaItem>,
  t: number,
  out: { video: HTMLVideoElement; srcT: number }[],
  seenSlots: Set<string>,
): void {
  const visitClip = (c: Clip, useAux = false) => {
    if (!c.enabled) return;
    const srcT = clipSourceTime(c, t);
    if (c.kind.type === 'compound') {
      const subProject: Project = {
        name: c.name,
        width: p.width,
        height: p.height,
        fps: p.fps,
        primary: c.kind.primary,
        connected: c.kind.connected,
        markers: [],
        inPoint: null,
        outPoint: null,
        nextId: 1,
      };
      collectActiveVideos(subProject, mediaMap, srcT, out, seenSlots);
    } else if (c.kind.type === 'media') {
      const item = mediaMap.get(c.kind.mediaId);
      if (item && item.kind === 'Video' && item.videoEl) {
        const video = useAux ? getAuxVideo(item) ?? item.videoEl : item.videoEl;
        const slotKey = `${item.id}:${useAux && video !== item.videoEl ? 'aux' : 'primary'}`;
        if (!seenSlots.has(slotKey)) {
          seenSlots.add(slotKey);
          out.push({ video, srcT });
        }
      }
    }
  };

  const tr = transitionPair(p, t);
  if (tr) {
    const sameMedia =
      tr.prev.kind.type === 'media' &&
      tr.next.kind.type === 'media' &&
      tr.prev.kind.mediaId === tr.next.kind.mediaId;
    visitClip(tr.prev, false);
    visitClip(tr.next, sameMedia);
  } else {
    const c = clipAt(p, t);
    if (c) visitClip(c, false);
  }

  const lanes = Array.from(new Set(p.connected.filter((c) => c.lane > 0).map((c) => c.lane))).sort(
    (a, b) => a - b,
  );
  for (const lane of lanes) {
    for (const c of p.connected) {
      if (c.lane === lane && clipContains(c, t)) {
        visitClip(c, false);
      }
    }
  }
}

export async function prepareFrameMedia(
  p: Project,
  mediaMap: Map<Id, MediaItem>,
  t: number,
): Promise<void> {
  const targets: { video: HTMLVideoElement; srcT: number }[] = [];
  collectActiveVideos(p, mediaMap, t, targets, new Set());
  if (targets.length === 0) return;
  await Promise.all(
    targets.map(({ video, srcT }) => seekVideoExact(video, srcT)),
  );
}

function buildFilterString(col: { brightness: number; contrast: number; saturation: number; hue?: number }): string {
  const parts: string[] = [];
  if (Math.abs(col.brightness - 100) > 0.5) parts.push(`brightness(${col.brightness}%)`);
  if (Math.abs(col.contrast - 100) > 0.5) parts.push(`contrast(${col.contrast}%)`);
  if (Math.abs(col.saturation - 100) > 0.5) parts.push(`saturate(${col.saturation}%)`);
  if (col.hue && Math.abs(col.hue) > 0.5) parts.push(`hue-rotate(${col.hue}deg)`);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

interface ResolvedMediaSource {
  primary: TexImageSource;
  secondary?: TexImageSource | null;
  blendAlpha?: number;
  sw: number;
  sh: number;
  retimeMode: 'optical' | 'blend' | 'nearest';
}

function resolveMediaClipSource(
  c: Clip,
  srcT: number,
  mediaMap: Map<Id, MediaItem>,
  options: RenderFrameOptions | undefined,
  extra?: ClipRenderExtra,
): ResolvedMediaSource | null {
  if (c.kind.type !== 'media') return null;
  const item = mediaMap.get(c.kind.mediaId);
  if (!item) return null;

  const retimeMode = c.retimeQuality ?? 'optical';
  if (item.kind === 'Image' && item.bitmap) {
    return {
      primary: item.bitmap,
      sw: item.width,
      sh: item.height,
      retimeMode,
    };
  }

  if (item.kind === 'Video' && item.videoEl) {
    const activeVideo = extra?.videoOverride ?? item.videoEl;
    const spd = c.speed ?? 1;
    const rev = Boolean(c.reversed);
    const wantsFrameCache =
      !options?.exportMode && !c.holdFrame && retimeMode !== 'nearest' && (rev || spd < 0.99);

    if (!options?.exportMode) {
      const clipElapsed = Math.max(0, Math.min(c.dur, (srcT - c.srcIn) / Math.max(0.05, spd)));
      const effVol =
        evaluateEffectiveClipAudioVolume(c, c.start + clipElapsed) * (options?.parentGain ?? 1);
      syncVideoForPreview(
        activeVideo,
        item.duration,
        srcT,
        spd,
        rev,
        Boolean(item.audio && item.audio.length >= 2),
        Boolean(c.muted || options?.parentMuted),
        effVol,
        options,
        Boolean(extra?.holdAtEdge || c.holdFrame),
        Boolean(extra?.forceMuted || extra?.videoOverride || c.holdFrame || options?.parentMuted),
      );
    }

    if (wantsFrameCache) {
      const rangeStart = Math.max(0, c.srcIn);
      const rangeEnd = Math.min(item.duration, c.srcIn + c.dur * spd);
      requestClipFrameCache(item, rangeStart, rangeEnd, srcT, rev, options?.onFrameNeedRedraw);

      const pair = getCachedFramePair(item.id, srcT);
      if (pair) {
        const hasBlend = Boolean(
          pair.bmp1 && pair.bmp1 !== pair.bmp0 && pair.alpha > 0.02 && pair.alpha < 0.98,
        );
        return {
          primary: pair.bmp0,
          secondary: hasBlend ? pair.bmp1 : null,
          blendAlpha: hasBlend ? pair.alpha : 0,
          sw: pair.bmp0.width,
          sh: pair.bmp0.height,
          retimeMode,
        };
      }
    }

    const source = getBestVideoSource(activeVideo);
    if (source) {
      return {
        primary: source.src,
        sw: source.sw,
        sh: source.sh,
        retimeMode,
      };
    }
  }

  return null;
}

function drawResolvedMediaFallback(
  ctx: CanvasRenderingContext2D,
  resolved: ResolvedMediaSource,
  w: number,
  h: number,
  paintClearBg: boolean,
): void {
  const hasBlend = Boolean(
    resolved.retimeMode !== 'nearest' &&
      resolved.secondary &&
      resolved.blendAlpha !== undefined &&
      resolved.blendAlpha > 0.02 &&
      resolved.blendAlpha < 0.98,
  );
  if (hasBlend && resolved.secondary) {
    const alpha = resolved.blendAlpha ?? 0.5;
    if (paintClearBg && ctx.globalAlpha >= 0.999) {
      drawFittedImage(ctx, resolved.primary as CanvasImageSource, resolved.sw, resolved.sh, w, h, true);
      ctx.save();
      ctx.globalAlpha *= alpha;
      drawFittedImage(ctx, resolved.secondary as CanvasImageSource, resolved.sw, resolved.sh, w, h, false);
      ctx.restore();
    } else {
      blendWorkCanvas = ensureOffscreenSize(blendWorkCanvas, w, h);
      const bctx = blendWorkCanvas.getContext('2d');
      if (bctx) {
        bctx.clearRect(0, 0, blendWorkCanvas.width, blendWorkCanvas.height);
        drawFittedImage(
          bctx,
          resolved.primary as CanvasImageSource,
          resolved.sw,
          resolved.sh,
          blendWorkCanvas.width,
          blendWorkCanvas.height,
          paintClearBg,
        );
        bctx.save();
        bctx.globalAlpha = alpha;
        drawFittedImage(
          bctx,
          resolved.secondary as CanvasImageSource,
          resolved.sw,
          resolved.sh,
          blendWorkCanvas.width,
          blendWorkCanvas.height,
          false,
        );
        bctx.restore();
        ctx.drawImage(blendWorkCanvas, 0, 0, w, h);
      } else {
        drawFittedImage(ctx, resolved.primary as CanvasImageSource, resolved.sw, resolved.sh, w, h, paintClearBg);
      }
    }
    return;
  }

  drawFittedImage(ctx, resolved.primary as CanvasImageSource, resolved.sw, resolved.sh, w, h, paintClearBg);
}

function renderClipContent(
  ctx: CanvasRenderingContext2D,
  c: Clip,
  srcT: number,
  w: number,
  h: number,
  mediaMap: Map<Id, MediaItem>,
  options: RenderFrameOptions | undefined,
  paintClearBg: boolean,
  depth: number,
  extra?: ClipRenderExtra,
): void {
  if (c.kind.type === 'generator') {
    genFrameToCanvas(ctx, c.kind.gen, srcT, w, h);
    return;
  }
  if (c.kind.type === 'title') {
    const spd = c.speed ?? 1;
    const localTime = Math.max(0, (srcT - c.srcIn) / Math.max(0.05, spd));
    drawTitleToCanvas(ctx, c.kind.spec, w, h, localTime, c.dur);
    return;
  }
  if (c.kind.type === 'placeholder') {
    drawPlaceholderToCanvas(ctx, c.kind.spec, w, h, paintClearBg);
    return;
  }
  if (c.kind.type === 'compound') {
    const subProject: Project = {
      name: c.name,
      width: w,
      height: h,
      fps: 30,
      primary: c.kind.primary,
      connected: c.kind.connected,
      markers: [],
      inPoint: null,
      outPoint: null,
      nextId: 1,
    };
    const nextGain =
      (options?.parentGain ?? 1) *
      evaluateEffectiveClipAudioVolume(c, c.start + (srcT - c.srcIn) / Math.max(0.05, c.speed ?? 1));
    const subOptions: RenderFrameOptions | undefined = options
      ? {
          ...options,
          parentMuted: Boolean(options.parentMuted || c.muted || !c.enabled),
          parentGain: nextGain,
        }
      : undefined;
    renderFrameToCanvas(ctx, subProject, mediaMap, srcT, w, h, subOptions, depth + 1);
    return;
  }

  const resolved = resolveMediaClipSource(c, srcT, mediaMap, options, extra);
  if (resolved) {
    drawResolvedMediaFallback(ctx, resolved, w, h, paintClearBg);
  } else if (paintClearBg) {
    ctx.fillStyle = 'rgb(18,18,22)';
    ctx.fillRect(0, 0, w, h);
  }
}

function renderClipToCanvas(
  ctx: CanvasRenderingContext2D,
  c: Clip,
  t: number,
  w: number,
  h: number,
  mediaMap: Map<Id, MediaItem>,
  options?: RenderFrameOptions,
  clearBg = true,
  depth = 0,
  extra?: ClipRenderExtra,
): void {
  const srcT = clipSourceTime(c, t);
  const localT = Math.max(0, Math.min(c.dur, t - c.start));
  const tr = evaluateClipTransform(c, localT);
  const cr = evaluateClipCrop(c, localT);
  const col = evaluateClipColor(c, localT);
  const bypass = Boolean(options?.bypassColor);
  const filterStr = bypass ? 'none' : buildFilterString(col);
  const hasColorGrade = !bypass && hasClipColorGrade(col);
  const gpuColor = bypass
    ? { brightness: 100, contrast: 100, saturation: 100, hue: 0 }
    : {
        brightness: col.brightness,
        contrast: col.contrast,
        saturation: col.saturation,
        hue: col.hue,
        exposure: col.exposure,
        temperature: col.temperature,
        tint: col.tint,
        shadows: col.shadows,
        midtones: col.midtones,
        highlights: col.highlights,
        curves: col.curves,
        lut: col.lut,
      };
  const hasTransform = Boolean(
    Math.abs(tr.x) > 1e-4 ||
      Math.abs(tr.y) > 1e-4 ||
      Math.abs(tr.scale - 1) > 1e-4 ||
      Math.abs(tr.scaleX - 1) > 1e-4 ||
      Math.abs(tr.scaleY - 1) > 1e-4 ||
      Math.abs(tr.rotation) > 1e-3,
  );
  const hasCrop = Boolean(
    cr.left > 1e-4 || cr.right > 1e-4 || cr.top > 1e-4 || cr.bottom > 1e-4,
  );

  const activeGpuLayers = evaluateClipGpuLayers(c, localT).filter(
    (l) => l.enabled && PACKAGES_BY_ID.has(l.packageId),
  );
  const hasChromaKey = activeGpuLayers.some((l) => l.packageId === 'concat.chroma-key');
  const wantsOpaqueWork = clearBg && c.kind.type !== 'title' && !hasChromaKey;

  ctx.save();
  if (clearBg && (hasTransform || hasCrop)) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
  }
  if (hasTransform && tr) {
    const sx = tr.scale * (tr.scaleX ?? 1);
    const sy = tr.scale * (tr.scaleY ?? 1);
    ctx.translate(w * 0.5 + tr.x * w, h * 0.5 + tr.y * h);
    if (Math.abs(tr.rotation) > 1e-3) ctx.rotate((tr.rotation * Math.PI) / 180);
    ctx.scale(sx, sy);
    ctx.translate(-w * 0.5, -h * 0.5);
  }
  if (hasCrop && cr) {
    const cl = Math.max(0, Math.min(0.45, cr.left)) * w;
    const ct = Math.max(0, Math.min(0.45, cr.top)) * h;
    const cw = Math.max(1, (1 - Math.max(0, cr.left) - Math.max(0, cr.right)) * w);
    const ch = Math.max(1, (1 - Math.max(0, cr.top) - Math.max(0, cr.bottom)) * h);
    ctx.beginPath();
    ctx.rect(cl, ct, cw, ch);
    ctx.clip();
  }

  const paintClearBg = clearBg && !hasTransform && !hasCrop;

  if (c.kind.type === 'media') {
    const resolved = resolveMediaClipSource(c, srcT, mediaMap, options, extra);
    if (!resolved) {
      if (paintClearBg) {
        ctx.fillStyle = 'rgb(18,18,22)';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
      return;
    }

    const useOpticalFlow = Boolean(
      resolved.retimeMode === 'optical' &&
        resolved.secondary &&
        resolved.blendAlpha !== undefined &&
        resolved.blendAlpha > 0.02 &&
        resolved.blendAlpha < 0.98,
    );
    const wantsGpuDirect = Boolean(useOpticalFlow || hasColorGrade || activeGpuLayers.length > 0);
    const engine = wantsGpuDirect ? getGpuEngine() : null;

    if (engine && wantsGpuDirect) {
      const gpuRes = engine.renderClipPipeline({
        width: w,
        height: h,
        clearBg: wantsOpaqueWork,
        media: {
          primary: resolved.primary,
          secondary: useOpticalFlow ? resolved.secondary : null,
          blendAlpha: resolved.blendAlpha,
          sw: resolved.sw,
          sh: resolved.sh,
        },
        color: gpuColor,
        layers: activeGpuLayers,
        time: t,
        clipTime: localT,
        packagesById: PACKAGES_BY_ID,
        enableOpticalFlow: useOpticalFlow,
      });
      if (gpuRes.errors.length > 0) {
        logShaderErrors(gpuRes.errors);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(engine.canvas, 0, 0, w, h);
      ctx.restore();
      return;
    }

    if (hasColorGrade && filterStr !== 'none') {
      ctx.filter = filterStr;
    }
    drawResolvedMediaFallback(ctx, resolved, w, h, paintClearBg);
    ctx.restore();
    return;
  }

  const wantsNonMediaGpu = hasColorGrade || activeGpuLayers.length > 0;
  const engine = wantsNonMediaGpu ? getGpuEngine() : null;
  if (engine && wantsNonMediaGpu) {
    const wc = getWorkCanvas(depth, w, h);
    const wctx = wc.getContext('2d');
    if (wctx) {
      wctx.save();
      wctx.clearRect(0, 0, wc.width, wc.height);
      if (wantsOpaqueWork) {
        wctx.fillStyle = '#000000';
        wctx.fillRect(0, 0, wc.width, wc.height);
      }
      renderClipContent(wctx, c, srcT, wc.width, wc.height, mediaMap, options, wantsOpaqueWork, depth, extra);
      wctx.restore();

      const gpuRes = engine.renderClipPipeline({
        width: wc.width,
        height: wc.height,
        clearBg: wantsOpaqueWork,
        media: {
          primary: wc,
          sw: wc.width,
          sh: wc.height,
        },
        color: gpuColor,
        layers: activeGpuLayers,
        time: t,
        clipTime: localT,
        packagesById: PACKAGES_BY_ID,
        enableOpticalFlow: false,
      });
      if (gpuRes.errors.length > 0) {
        logShaderErrors(gpuRes.errors);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(engine.canvas, 0, 0, w, h);
      ctx.restore();
      return;
    }
  }

  if (hasColorGrade && filterStr !== 'none') {
    ctx.filter = filterStr;
  }
  renderClipContent(ctx, c, srcT, w, h, mediaMap, options, paintClearBg, depth, extra);
  ctx.restore();
}

function transitionPair(p: Project, t: number): { prev: Clip; next: Clip; alpha: number } | null {
  for (let i = 1; i < p.primary.length; i++) {
    const clip = p.primary[i];
    if (clip.transitionIn <= 0) continue;
    const d = clip.transitionIn;
    const cut = clip.start;
    if (t >= cut - d / 2 && t < cut + d / 2) {
      const prev = p.primary[i - 1];
      const alpha = Math.max(0, Math.min(1, (t - (cut - d / 2)) / d));
      return { prev, next: clip, alpha };
    }
  }
  return null;
}

function syncProjectNegativeAudioLanes(
  p: Project,
  mediaMap: Map<Id, MediaItem>,
  t: number,
  options: RenderFrameOptions | undefined,
  keyPrefix = '',
): void {
  if (options?.exportMode) return;
  for (const c of p.connected) {
    if (c.lane >= 0 || !c.enabled || c.muted || c.holdFrame || !clipContains(c, t)) continue;
    if (c.kind.type === 'compound') {
      const subSrcT = clipSourceTime(c, t);
      const subVol = evaluateEffectiveClipAudioVolume(c, t) * (options?.parentGain ?? 1);
      const subProject: Project = {
        name: c.name,
        width: p.width,
        height: p.height,
        fps: p.fps,
        primary: c.kind.primary,
        connected: c.kind.connected,
        markers: [],
        inPoint: null,
        outPoint: null,
        nextId: 1,
      };
      syncProjectNegativeAudioLanes(
        subProject,
        mediaMap,
        subSrcT,
        {
          ...options,
          parentMuted: Boolean(options?.parentMuted || c.muted || !c.enabled),
          parentGain: subVol,
        },
        `${keyPrefix}${c.id}/`,
      );
      continue;
    }
    if (c.kind.type !== 'media') continue;
    const item = mediaMap.get(c.kind.mediaId);
    if (!item || item.kind !== 'Video') continue;
    const hasDecodedAudio = Boolean(item.audio && item.audio.length >= 2);
    if (hasDecodedAudio) continue;
    const srcUrl = item.objectUrl || item.videoEl?.currentSrc || item.videoEl?.src;
    if (!srcUrl) continue;

    const poolKey = `${item.id}:${keyPrefix}${c.id}`;
    activeAudioKeysThisFrame.add(poolKey);
    const audioVid = getAudioPoolVideo(poolKey, srcUrl);
    if (audioVid) {
      const srcT = clipSourceTime(c, t);
      const vol = evaluateEffectiveClipAudioVolume(c, t) * (options?.parentGain ?? 1);
      syncVideoForPreview(
        audioVid,
        item.duration,
        srcT,
        c.speed ?? 1,
        Boolean(c.reversed),
        false,
        Boolean(c.muted || options?.parentMuted),
        vol,
        options,
        false,
        Boolean(options?.parentMuted),
      );
    }
  }
}

export function renderFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  p: Project,
  mediaMap: Map<Id, MediaItem>,
  t: number,
  w: number,
  h: number,
  options?: RenderFrameOptions,
  depth = 0,
): void {
  if (depth === 0 && !options?.exportMode) {
    activeAudioKeysThisFrame.clear();
  }

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const tr = transitionPair(p, t);
  if (tr) {
    const cut = tr.next.start;
    const prevHold = t > cut + 1e-4;
    const nextHold = t < cut - 1e-4;
    const sameMedia =
      tr.prev.kind.type === 'media' &&
      tr.next.kind.type === 'media' &&
      tr.prev.kind.mediaId === tr.next.kind.mediaId;
    const nextMedia =
      sameMedia && tr.next.kind.type === 'media' ? mediaMap.get(tr.next.kind.mediaId) : undefined;
    const nextAuxVideo = nextMedia ? getAuxVideo(nextMedia) ?? undefined : undefined;
    const prevExtra: ClipRenderExtra = { holdAtEdge: prevHold };
    const nextExtra: ClipRenderExtra = {
      videoOverride: nextAuxVideo,
      holdAtEdge: nextHold,
      forceMuted: Boolean(nextAuxVideo),
    };

    const tCfg = tr.next.transitionConfig;
    const tPkg = tCfg ? PACKAGES_BY_ID.get(tCfg.packageId) : undefined;
    const engine = tPkg ? getGpuEngine() : null;

    if (engine && tCfg && tPkg) {
      transPrevCanvas = ensureOffscreenSize(transPrevCanvas, w, h);
      transNextCanvas = ensureOffscreenSize(transNextCanvas, w, h);
      const pCtx = transPrevCanvas.getContext('2d');
      const nCtx = transNextCanvas.getContext('2d');

      if (pCtx && nCtx) {
        pCtx.fillStyle = '#000000';
        pCtx.fillRect(0, 0, transPrevCanvas.width, transPrevCanvas.height);
        if (tr.prev.enabled) {
          renderClipToCanvas(
            pCtx,
            tr.prev,
            t,
            transPrevCanvas.width,
            transPrevCanvas.height,
            mediaMap,
            options,
            true,
            depth + 1,
            prevExtra,
          );
        }

        nCtx.fillStyle = '#000000';
        nCtx.fillRect(0, 0, transNextCanvas.width, transNextCanvas.height);
        if (tr.next.enabled) {
          renderClipToCanvas(
            nCtx,
            tr.next,
            t,
            transNextCanvas.width,
            transNextCanvas.height,
            mediaMap,
            options,
            true,
            depth + 1,
            nextExtra,
          );
        }

        engine.uploadSource('a', transPrevCanvas);
        engine.uploadSource('b', transNextCanvas);
        const transitionPayload: TransitionConfig = {
          packageId: tCfg.packageId,
          progress: tr.alpha,
          duration: tr.next.transitionIn,
          params: tCfg.params,
        };
        const trRes = engine.renderFrame({
          width: transPrevCanvas.width,
          height: transPrevCanvas.height,
          time: t,
          clipTime: Math.max(0, t - (tr.next.start - tr.next.transitionIn / 2)),
          mode: 'transition',
          layers: [],
          transition: transitionPayload,
          packagesById: PACKAGES_BY_ID,
          compareSplit: 0.5,
          compareEnabled: false,
        });
        if (trRes.errors.length > 0) {
          logShaderErrors(trRes.errors);
        }
        ctx.drawImage(engine.canvas, 0, 0, w, h);
      }
    } else {
      if (tr.prev.enabled) {
        renderClipToCanvas(ctx, tr.prev, t, w, h, mediaMap, options, true, depth, prevExtra);
      }
      if (tr.next.enabled) {
        ctx.save();
        ctx.globalAlpha = tr.alpha;
        renderClipToCanvas(ctx, tr.next, t, w, h, mediaMap, options, true, depth, nextExtra);
        ctx.restore();
      }
    }
  } else {
    const c = clipAt(p, t);
    if (c && c.enabled) {
      renderClipToCanvas(ctx, c, t, w, h, mediaMap, options, true, depth);
    }
  }

  const lanes = Array.from(new Set(p.connected.filter((c) => c.lane > 0).map((c) => c.lane))).sort(
    (a, b) => a - b,
  );
  for (const lane of lanes) {
    for (const c of p.connected) {
      if (c.lane === lane && clipContains(c, t) && c.enabled) {
        renderClipToCanvas(ctx, c, t, w, h, mediaMap, options, false, depth);
      }
    }
  }

  // Sync audio-only / detached audio lanes (lane < 0) when native video audio fallback is needed
  syncProjectNegativeAudioLanes(p, mediaMap, t, options, depth === 0 ? '' : `d${depth}/`);

  if (depth === 0 && !options?.exportMode) {
    const isPlaying = Boolean(options?.playing) && (options?.playRate ?? 1) > 0;
    for (const [key, entry] of audioPoolVideos.entries()) {
      if (!isPlaying || !activeAudioKeysThisFrame.has(key)) {
        entry.video.muted = true;
        if (!entry.video.paused) {
          try {
            entry.video.pause();
          } catch {
            // ignore
          }
        }
        if (!activeAudioKeysThisFrame.has(key) && audioPoolVideos.size > 24 && entry.video.paused) {
          entry.video.removeAttribute('src');
          entry.video.load();
          audioPoolVideos.delete(key);
        }
      }
    }
  }

  if (depth === 0 && p.subtitles && p.subtitles.length > 0) {
    drawSubtitlesToCanvas(ctx, p.subtitles, p.subtitleStyle, t, w, h);
  }

  ctx.restore();
}
