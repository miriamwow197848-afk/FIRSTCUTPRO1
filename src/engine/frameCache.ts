// Background forward pre-decoder & LRU ImageBitmap cache for smooth reverse playback and slow-motion frame blending.
import type { MediaItem } from '../media';
import type { Id } from '../model';
import { isNativeDesktop } from '../nativeBridge';

export const CACHE_FPS = 30;
const MAX_TOTAL_CACHED_FRAMES = isNativeDesktop() ? 3600 : 720;
const MAX_CONCURRENT_JOBS = isNativeDesktop() ? 3 : 2;
const CHUNK_SECONDS = 2.0;

export interface CachedFramePair {
  bmp0: ImageBitmap;
  bmp1: ImageBitmap | null;
  alpha: number;
  exact: boolean;
}

interface CacheBucket {
  frames: Map<number, ImageBitmap>;
  accessSeq: Map<number, number>;
}

interface DecodeJob {
  mediaId: Id;
  srcUrl: string;
  duration: number;
  width: number;
  height: number;
  rangeStart: number;
  rangeEnd: number;
  focusSrcT: number;
  preferReverse: boolean;
  onUpdate?: () => void;
  running: boolean;
  cancelled: boolean;
  video: HTMLVideoElement | null;
}

const buckets = new Map<Id, CacheBucket>();
const jobs = new Map<Id, DecodeJob>();
let globalSeq = 1;
let totalFramesCount = 0;

function getBucket(mediaId: Id): CacheBucket {
  let b = buckets.get(mediaId);
  if (!b) {
    b = { frames: new Map(), accessSeq: new Map() };
    buckets.set(mediaId, b);
  }
  return b;
}

function evictOldestIfNeeded(): void {
  while (totalFramesCount >= MAX_TOTAL_CACHED_FRAMES) {
    let oldestMediaId: Id | null = null;
    let oldestIdx = -1;
    let oldestSeq = Infinity;

    for (const [mid, bucket] of buckets.entries()) {
      for (const [idx, seq] of bucket.accessSeq.entries()) {
        if (seq < oldestSeq) {
          oldestSeq = seq;
          oldestMediaId = mid;
          oldestIdx = idx;
        }
      }
    }

    if (oldestMediaId === null || oldestIdx < 0) break;
    const target = buckets.get(oldestMediaId);
    if (!target) break;
    const bmp = target.frames.get(oldestIdx);
    if (bmp) {
      try {
        bmp.close();
      } catch {
        // ignore
      }
    }
    target.frames.delete(oldestIdx);
    target.accessSeq.delete(oldestIdx);
    totalFramesCount = Math.max(0, totalFramesCount - 1);
  }
}

function storeFrame(mediaId: Id, idx: number, bmp: ImageBitmap): void {
  const b = getBucket(mediaId);
  const prev = b.frames.get(idx);
  if (prev) {
    try {
      prev.close();
    } catch {
      // ignore
    }
    totalFramesCount = Math.max(0, totalFramesCount - 1);
  }
  evictOldestIfNeeded();
  b.frames.set(idx, bmp);
  b.accessSeq.set(idx, globalSeq++);
  totalFramesCount += 1;
}

function touchFrame(bucket: CacheBucket, idx: number): ImageBitmap | undefined {
  const bmp = bucket.frames.get(idx);
  if (bmp) {
    bucket.accessSeq.set(idx, globalSeq++);
  }
  return bmp;
}

export function getCachedFramePair(mediaId: Id, srcT: number): CachedFramePair | null {
  const bucket = buckets.get(mediaId);
  if (!bucket || bucket.frames.size === 0) return null;

  const exactPos = Math.max(0, srcT * CACHE_FPS);
  const i0 = Math.floor(exactPos);
  const i1 = i0 + 1;
  const alpha = Math.max(0, Math.min(1, exactPos - i0));

  const bmp0 = touchFrame(bucket, i0);
  if (bmp0) {
    const bmp1 = touchFrame(bucket, i1) ?? null;
    return { bmp0, bmp1, alpha, exact: true };
  }

  // Fallback to closest frame within ~0.3s while adjacent chunks finish decoding
  for (let delta = 1; delta <= 9; delta++) {
    const nearUp = touchFrame(bucket, i0 + delta);
    if (nearUp) return { bmp0: nearUp, bmp1: null, alpha: 0, exact: false };
    if (i0 - delta >= 0) {
      const nearDown = touchFrame(bucket, i0 - delta);
      if (nearDown) return { bmp0: nearDown, bmp1: null, alpha: 0, exact: false };
    }
  }

  return null;
}

function computeScaledDimensions(w: number, h: number): { rw: number; rh: number } {
  const sw = Math.max(2, w || 1280);
  const sh = Math.max(2, h || 720);
  const maxDim = 1280;
  if (sw <= maxDim && sh <= maxDim) return { rw: sw, rh: sh };
  const scale = maxDim / Math.max(sw, sh);
  return {
    rw: Math.max(2, Math.round(sw * scale)),
    rh: Math.max(2, Math.round(sh * scale)),
  };
}

function buildPrioritizedChunks(
  rangeStart: number,
  rangeEnd: number,
  focusSrcT: number,
  preferReverse: boolean,
  duration: number,
): Array<{ start: number; end: number }> {
  const safeStart = Math.max(0, Math.min(duration, rangeStart));
  const safeEnd = Math.max(safeStart + 0.05, Math.min(duration, rangeEnd));
  const clampedFocus = Math.max(safeStart, Math.min(safeEnd, focusSrcT));

  const chunks: Array<{ start: number; end: number }> = [];
  for (let t = safeStart; t < safeEnd - 1e-4; t += CHUNK_SECONDS) {
    chunks.push({ start: t, end: Math.min(safeEnd, t + CHUNK_SECONDS) });
  }

  chunks.sort((a, b) => {
    const aContains = clampedFocus >= a.start && clampedFocus <= a.end;
    const bContains = clampedFocus >= b.start && clampedFocus <= b.end;
    if (aContains !== bContains) return aContains ? -1 : 1;

    const aMid = (a.start + a.end) * 0.5;
    const bMid = (b.start + b.end) * 0.5;
    const aAhead = preferReverse ? aMid <= clampedFocus : aMid >= clampedFocus;
    const bAhead = preferReverse ? bMid <= clampedFocus : bMid >= clampedFocus;
    if (aAhead !== bAhead) return aAhead ? -1 : 1;

    return Math.abs(aMid - clampedFocus) - Math.abs(bMid - clampedFocus);
  });

  return chunks;
}

function waitVideoMetadata(video: HTMLVideoElement, timeoutMs = 6000): Promise<boolean> {
  if (video.readyState >= 1) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      video.removeEventListener('loadedmetadata', onReady);
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onErr);
      window.clearTimeout(timer);
      resolve(ok);
    };
    const onReady = () => finish(true);
    const onErr = () => finish(false);
    const timer = window.setTimeout(() => finish(video.readyState >= 1), timeoutMs);
    video.addEventListener('loadedmetadata', onReady);
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('error', onErr);
  });
}

function seekVideoFrame(video: HTMLVideoElement, targetT: number, timeoutMs = 500): Promise<void> {
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetT + 1;
  const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.002), targetT));
  if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - clamped) < 0.006) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('seeked', onSeeked);
      window.clearTimeout(timer);
      resolve();
    };
    const onSeeked = () => finish();
    const timer = window.setTimeout(finish, timeoutMs);
    video.addEventListener('seeked', onSeeked);
    video.currentTime = clamped;
  });
}

async function runDecodeJob(job: DecodeJob): Promise<void> {
  job.running = true;
  const video = document.createElement('video');
  video.src = job.srcUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  job.video = video;

  try {
    const ok = await waitVideoMetadata(video);
    if (!ok || job.cancelled) return;

    const realDur =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : job.duration;
    const bucket = getBucket(job.mediaId);
    const { rw, rh } = computeScaledDimensions(
      video.videoWidth || job.width,
      video.videoHeight || job.height,
    );

    const visitedChunks = new Set<number>();
    let capturedSinceNotify = 0;

    while (!job.cancelled) {
      const chunks = buildPrioritizedChunks(
        job.rangeStart,
        job.rangeEnd,
        job.focusSrcT,
        job.preferReverse,
        realDur,
      );

      let nextChunk: { start: number; end: number } | null = null;
      for (const ch of chunks) {
        const key = Math.round(ch.start * 10);
        if (visitedChunks.has(key)) continue;

        const firstIdx = Math.floor(ch.start * CACHE_FPS);
        const lastIdx = Math.min(
          Math.floor(Math.max(0, realDur - 0.005) * CACHE_FPS),
          Math.ceil(ch.end * CACHE_FPS),
        );
        let allCached = true;
        for (let idx = firstIdx; idx <= lastIdx; idx++) {
          if (!bucket.frames.has(idx)) {
            allCached = false;
            break;
          }
        }
        if (allCached) {
          visitedChunks.add(key);
          continue;
        }
        nextChunk = ch;
        visitedChunks.add(key);
        break;
      }

      if (!nextChunk) break;

      const firstIdx = Math.floor(nextChunk.start * CACHE_FPS);
      const lastIdx = Math.min(
        Math.floor(Math.max(0, realDur - 0.005) * CACHE_FPS),
        Math.ceil(nextChunk.end * CACHE_FPS),
      );

      // Decode forward inside the 2s chunk so hardware decoder avoids backward GOP thrashing
      for (let idx = firstIdx; idx <= lastIdx; idx++) {
        if (job.cancelled) break;
        if (bucket.frames.has(idx)) continue;

        const t = idx / CACHE_FPS;
        await seekVideoFrame(video, t);
        if (job.cancelled) break;

        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          try {
            const bmp = await createImageBitmap(video, {
              resizeWidth: rw,
              resizeHeight: rh,
              resizeQuality: 'medium',
            });
            if (job.cancelled) {
              bmp.close();
              break;
            }
            storeFrame(job.mediaId, idx, bmp);
            capturedSinceNotify += 1;
            if (capturedSinceNotify >= 6) {
              capturedSinceNotify = 0;
              job.onUpdate?.();
            }
          } catch {
            // Skip frame on transient decode failure
          }
        }

        // Yield occasionally so UI & playback stay responsive
        if (idx % 4 === 0) {
          await new Promise((r) => window.setTimeout(r, 0));
        }
      }

      if (capturedSinceNotify > 0) {
        capturedSinceNotify = 0;
        job.onUpdate?.();
      }
    }
  } finally {
    job.running = false;
    if (job.video) {
      job.video.pause();
      job.video.removeAttribute('src');
      job.video.load();
      job.video = null;
    }
    if (jobs.get(job.mediaId) === job) {
      jobs.delete(job.mediaId);
      schedulePendingJobs();
    }
  }
}

function schedulePendingJobs(): void {
  let active = 0;
  for (const job of jobs.values()) {
    if (job.running && !job.cancelled) active += 1;
  }
  if (active >= MAX_CONCURRENT_JOBS) return;
  for (const job of jobs.values()) {
    if (active >= MAX_CONCURRENT_JOBS) break;
    if (!job.running && !job.cancelled) {
      active += 1;
      void runDecodeJob(job);
    }
  }
}

export function requestClipFrameCache(
  item: MediaItem,
  rangeStart: number,
  rangeEnd: number,
  focusSrcT: number,
  preferReverse: boolean,
  onUpdate?: () => void,
): void {
  if (item.kind !== 'Video') return;
  const srcUrl = item.objectUrl || item.videoEl?.currentSrc || item.videoEl?.src;
  if (!srcUrl) return;

  const existing = jobs.get(item.id);
  if (existing && !existing.cancelled) {
    existing.rangeStart = Math.min(existing.rangeStart, Math.max(0, rangeStart));
    existing.rangeEnd = Math.max(existing.rangeEnd, Math.min(item.duration, rangeEnd));
    existing.focusSrcT = focusSrcT;
    existing.preferReverse = preferReverse;
    if (onUpdate) existing.onUpdate = onUpdate;
    return;
  }

  // Cap requested preload window around focus so huge multi-hour clips only cache active working ranges
  const maxSpan = 20;
  const safeStart = Math.max(0, Math.min(rangeStart, focusSrcT - maxSpan * 0.5));
  const safeEnd = Math.min(item.duration, Math.max(rangeEnd, focusSrcT + maxSpan * 0.5));

  const job: DecodeJob = {
    mediaId: item.id,
    srcUrl,
    duration: item.duration,
    width: item.width,
    height: item.height,
    rangeStart: safeStart,
    rangeEnd: Math.min(safeEnd, safeStart + maxSpan),
    focusSrcT,
    preferReverse,
    onUpdate,
    running: false,
    cancelled: false,
    video: null,
  };
  jobs.set(item.id, job);
  schedulePendingJobs();
}

export function clearMediaFrameCache(mediaId?: Id): void {
  if (mediaId !== undefined) {
    const job = jobs.get(mediaId);
    if (job) {
      job.cancelled = true;
      jobs.delete(mediaId);
    }
    const b = buckets.get(mediaId);
    if (b) {
      for (const bmp of b.frames.values()) {
        try {
          bmp.close();
        } catch {
          // ignore
        }
      }
      totalFramesCount = Math.max(0, totalFramesCount - b.frames.size);
      buckets.delete(mediaId);
    }
    return;
  }

  for (const job of jobs.values()) {
    job.cancelled = true;
  }
  jobs.clear();
  for (const b of buckets.values()) {
    for (const bmp of b.frames.values()) {
      try {
        bmp.close();
      } catch {
        // ignore
      }
    }
  }
  buckets.clear();
  totalFramesCount = 0;
}
