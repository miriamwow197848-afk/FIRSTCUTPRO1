import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PACKAGES_BY_ID } from '../data/catalog';
import { SOUND_PRESETS_BY_ID, SoundPreset } from '../data/soundCatalog';
import { TITLE_TEMPLATES_BY_ID, TitleTemplate } from '../data/titleCatalog';
import { MediaItem, isAudioOnly } from '../media';
import {
  Clip,
  DEFAULT_TRANSITION_SECONDS,
  GenKind,
  Id,
  Project,
  allClips,
  clipAt,
  clipEnd,
  cloneProject,
  cutPoints,
  evaluateKeyframes,
  findClip,
  frameDur,
  freeLane,
  getAllClipKeyframeTimes,
  liftPrimaryToConnected,
  primaryDuration,
  projectDuration,
  reanchorConnectedClip,
  relayout,
  reorderPrimaryClip,
  setClipTransitionDuration,
  shortDur,
  splitPrimaryAt,
  timecode,
} from '../model';
import { genFrameToCanvas } from '../render';
import { AppSkin, THEME } from '../theme';
import { TOOLS, Tool } from '../types';
import type { EffectPackage } from '../types/effects';

export const RULER_H = 22;
export const SUB_H = 26;
export const ABOVE_H = 44;
export const PRIMARY_H = 64;
export const AUDIO_H = 46;
export const GAP = 4;
const SNAP_POINTS = 10.0;

type DragMode =
  | 'Scrub'
  | 'RangeDrag'
  | 'MarqueeSelect'
  | 'MoveConnected'
  | 'MovePrimary'
  | 'TrimLeft'
  | 'TrimRight'
  | 'ResizeTransition'
  | 'FadeIn'
  | 'FadeOut'
  | 'VolumeBar'
  | 'Slip'
  | 'HandPan'
  | 'MoveSubtitle'
  | 'TrimSubtitleLeft'
  | 'TrimSubtitleRight';

interface DragState {
  mode: DragMode;
  clipId: Id | null;
  subtitleId?: Id | null;
  hasSubLane?: boolean;
  originT: number;
  originX: number;
  originY: number;
  originScroll: number;
  startDur: number;
  startSrc: number;
  originStart: number;
  originLane: number;
  originVol?: number;
  volTop?: number;
  volBottom?: number;
  maxAbove: number;
  maxBelow: number;
  originEdge?: -1 | 1;
  originTransDur?: number;
  initialSelection: Id[];
  additive: boolean;
  moved: boolean;
  changed?: boolean;
  blockedLift?: boolean;
  prev: Project;
}

function formatVolumeDb(vol: number): string {
  if (vol <= 0.005) return '-∞ dB (0%)';
  const db = 20 * Math.log10(vol);
  const sign = db > 0.05 ? '+' : '';
  return `${sign}${db.toFixed(1)} dB (${Math.round(vol * 100)}%)`;
}

interface DropPreview {
  t: number;
  lane: number;
  dur: number;
  label: string;
  isReplaceTarget?: boolean;
}

interface MarqueeRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface TimelinePanelProps {
  skin?: AppSkin;
  height: number;
  project: Project;
  mediaMap: Map<Id, MediaItem>;
  selection: Id[];
  selectedSubtitleId?: Id | null;
  onSelectSubtitle?: (id: Id | null) => void;
  tool: Tool;
  playhead: number;
  livePlayheadRef?: React.RefObject<number>;
  subscribePlayhead?: (fn: (t: number) => void) => () => void;
  zoom: number;
  scroll: number;
  snapping: boolean;
  skimming: boolean;
  draggingMedia?: MediaItem | null;
  draggingShader?: EffectPackage | null;
  draggingTitle?: TitleTemplate | null;
  draggingSound?: SoundPreset | null;
  onSelectTool: (tool: Tool) => void;
  onToggleSnapping: () => void;
  onToggleSkimming: () => void;
  onSetZoom: (zoom: number) => void;
  onSetScroll: (scroll: number) => void;
  onFitTimeline: (widthPx: number) => void;
  onSetPlayhead: (t: number) => void;
  onSetSelection: (ids: Id[]) => void;
  onReplaceProject: (p: Project, recordUndo?: boolean, prevSnapshot?: Project) => void;
  onDropMediaAt?: (mediaId: Id, t: number, laneHint: number) => void;
  onDropShaderAt?: (packageId: string, t: number, clipId: Id | null) => void;
  onDropTitleAt?: (templateId: string, t: number, laneHint: number) => void;
  onDropSoundAt?: (presetId: string, t: number, laneHint: number) => void;
  onDropExternalFiles?: (files: File[], t: number, laneHint: number) => void;
  onReplacePlaceholderWithMedia?: (placeholderClipId: Id, mediaId: Id) => void;
  onReplacePlaceholderWithFiles?: (placeholderClipId: Id, files: File[]) => void;
  onClearDragMedia?: () => void;
  onClearDragShader?: () => void;
  onClearDragTitle?: () => void;
  onClearDragSound?: () => void;
  onContextMenuClip?: (info: { x: number; y: number; time: number; clipId: Id | null }) => void;
  onToast: (msg: string) => void;
}

function computeLaneBounds(p: Project): { maxAbove: number; maxBelow: number; hasSubLane: boolean } {
  let highestAbove = 0;
  let lowestBelow = 0;
  for (const c of p.connected) {
    if (c.lane > highestAbove) highestAbove = c.lane;
    if (c.lane < lowestBelow) lowestBelow = c.lane;
  }
  const maxAbove = Math.max(2, highestAbove >= 2 ? highestAbove + 1 : highestAbove);
  const maxBelow = Math.max(2, lowestBelow <= -2 ? -lowestBelow + 1 : -lowestBelow);
  const hasSubLane = Boolean(p.subtitles && p.subtitles.length > 0);
  return { maxAbove, maxBelow, hasSubLane };
}

function subLaneRect(width: number): { top: number; height: number; width: number } {
  return { top: RULER_H + GAP, height: SUB_H, width };
}

function laneRect(
  width: number,
  lane: number,
  maxAbove = 2,
  hasSubLane = false,
): { top: number; height: number; width: number } {
  const tracksTop = RULER_H + GAP + (hasSubLane ? SUB_H + GAP : 0);
  const primaryTop = tracksTop + maxAbove * (ABOVE_H + GAP);
  if (lane > 0) {
    return {
      top: primaryTop - lane * (ABOVE_H + GAP),
      height: ABOVE_H,
      width,
    };
  }
  if (lane === 0) {
    return { top: primaryTop, height: PRIMARY_H, width };
  }
  const n = -lane;
  return {
    top: primaryTop + PRIMARY_H + GAP + (n - 1) * (AUDIO_H + GAP),
    height: AUDIO_H,
    width,
  };
}

function laneAtY(y: number, maxAbove = 2, maxBelow = 2, hasSubLane = false): number {
  for (let lane = maxAbove; lane >= -maxBelow; lane--) {
    const lr = laneRect(100, lane, maxAbove, hasSubLane);
    if (y >= lr.top - GAP * 0.5 && y <= lr.top + lr.height + GAP * 0.5) {
      return lane;
    }
  }
  const topLr = laneRect(100, maxAbove, maxAbove, hasSubLane);
  if (y < topLr.top) return maxAbove;
  return -maxBelow;
}

function resolveTitleDropTarget(
  project: Project,
  rawT: number,
  rawLane: number,
  snapFn: (t: number) => number,
): { t: number; lane: number } {
  const t = Math.max(0, snapFn(rawT));
  const pDur = primaryDuration(project);
  if (project.primary.length === 0) {
    return { t: 0, lane: 0 };
  }
  if (rawLane > 0) {
    return { t, lane: rawLane };
  }
  if (t < pDur - 0.05) {
    return { t, lane: 1 };
  }
  return { t: pDur, lane: 0 };
}

function resolveMediaDropTarget(
  project: Project,
  rawT: number,
  rawLane: number,
  isAudio: boolean,
  snapFn: (t: number) => number,
): { t: number; lane: number } {
  const t = Math.max(0, snapFn(rawT));
  const pDur = primaryDuration(project);
  if (isAudio) {
    if (project.primary.length === 0) return { t: 0, lane: 0 };
    return { t, lane: rawLane < 0 ? rawLane : -1 };
  }
  if (project.primary.length === 0) {
    return { t: 0, lane: 0 };
  }
  if (rawLane > 0) {
    return { t, lane: rawLane };
  }
  return { t: t > pDur ? pDur : t, lane: 0 };
}

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  skin = 'dark',
  height,
  project,
  mediaMap,
  selection,
  selectedSubtitleId = null,
  onSelectSubtitle,
  tool,
  playhead,
  livePlayheadRef,
  subscribePlayhead,
  zoom,
  scroll,
  snapping,
  skimming,
  draggingMedia,
  draggingShader,
  draggingTitle,
  draggingSound,
  onSelectTool,
  onToggleSnapping,
  onToggleSkimming,
  onSetZoom,
  onSetScroll,
  onFitTimeline,
  onSetPlayhead,
  onSetSelection,
  onReplaceProject,
  onDropMediaAt,
  onDropShaderAt,
  onDropTitleAt,
  onDropSoundAt,
  onDropExternalFiles,
  onReplacePlaceholderWithMedia,
  onReplacePlaceholderWithFiles,
  onClearDragMedia,
  onClearDragShader,
  onClearDragTitle,
  onClearDragSound,
  onContextMenuClip,
  onToast,
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [cursorStyle, setCursorStyle] = useState<string>('default');
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null);
  const [resizeTooltip, setResizeTooltip] = useState<{ x: number; y: number; text: string } | null>(null);
  const [hoverVolumeId, setHoverVolumeId] = useState<Id | null>(null);
  const [thumbTick, setThumbTick] = useState(0);
  const dragRef = useRef<DragState | null>(null);
  const thumbImgCache = useRef<Map<string, HTMLImageElement>>(new Map());
  const genThumbCache = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const thumbRafRef = useRef<number | null>(null);

  const scheduleThumbRedraw = useCallback(() => {
    if (thumbRafRef.current !== null) return;
    thumbRafRef.current = requestAnimationFrame(() => {
      thumbRafRef.current = null;
      setThumbTick((v) => v + 1);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (thumbRafRef.current !== null) {
        cancelAnimationFrame(thumbRafRef.current);
      }
    };
  }, []);

  const getCachedThumbImg = useCallback(
    (srcUrl: string): HTMLImageElement => {
      let img = thumbImgCache.current.get(srcUrl);
      if (!img) {
        img = new Image();
        img.onload = scheduleThumbRedraw;
        img.src = srcUrl;
        thumbImgCache.current.set(srcUrl, img);
      }
      return img;
    },
    [scheduleThumbRedraw],
  );

  const getCachedGenCanvas = useCallback((gen: GenKind, slot: number): HTMLCanvasElement => {
    const key = `${gen}:${slot}`;
    let c = genThumbCache.current.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = 112;
      c.height = 63;
      const gctx = c.getContext('2d');
      if (gctx) {
        genFrameToCanvas(gctx, gen, (slot / 6) * 5.0 + 0.3, c.width, c.height);
      }
      genThumbCache.current.set(key, c);
    }
    return c;
  }, []);

  const xOf = useCallback((t: number) => (t - scroll) * zoom, [scroll, zoom]);
  const tOf = useCallback((x: number) => scroll + x / zoom, [scroll, zoom]);

  const quantise = useCallback(
    (t: number) => {
      const f = frameDur(project);
      return Math.round(t / f) * f;
    },
    [project],
  );

  const snapT = useCallback(
    (t: number) => {
      if (!snapping) return quantise(Math.max(0, t));
      const tol = SNAP_POINTS / Math.max(1, zoom);
      const curPh = livePlayheadRef?.current ?? playhead;
      const cands = [0, projectDuration(project), curPh, ...cutPoints(project), ...project.markers];
      if (project.inPoint !== null) cands.push(project.inPoint);
      if (project.outPoint !== null) cands.push(project.outPoint);
      let best = Math.max(0, t);
      let bd = tol;
      for (const c of cands) {
        const d = Math.abs(c - t);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      return quantise(Math.max(0, best));
    },
    [snapping, zoom, project, playhead, livePlayheadRef, quantise],
  );

  const hitTest = useCallback(
    (
      x: number,
      y: number,
      width: number,
    ): {
      id: Id;
      lane: number;
      edge: -1 | 0 | 1;
      isTransition?: boolean;
      isFadeIn?: boolean;
      isFadeOut?: boolean;
      isVolumeBar?: boolean;
      volTop?: number;
      volBottom?: number;
      isSubtitle?: boolean;
    } | null => {
      const { maxAbove, hasSubLane } = dragRef.current
        ? { maxAbove: dragRef.current.maxAbove, hasSubLane: Boolean(dragRef.current.hasSubLane) }
        : computeLaneBounds(project);

      if (hasSubLane && project.subtitles) {
        const sr = subLaneRect(width);
        if (y >= sr.top && y <= sr.top + sr.height) {
          for (const cue of project.subtitles) {
            const x0 = xOf(cue.start);
            const x1 = xOf(cue.start + cue.dur);
            if (x < x0 - 1 || x > x1 + 1) continue;
            let edge: -1 | 0 | 1 = 0;
            if (Math.abs(x - x0) <= 5) edge = -1;
            else if (Math.abs(x - x1) <= 5) edge = 1;
            return { id: cue.id, lane: 999, edge, isSubtitle: true };
          }
          return null;
        }
      }

      // Check transition badges on primary lane first so edges can be resized like Final Cut Pro
      const lrPrimary = laneRect(width, 0, maxAbove, hasSubLane);
      const byPrimary = lrPrimary.top + 1;
      const bhPrimary = lrPrimary.height - 2;
      if (bhPrimary > 40) {
        const ry = byPrimary + 4;
        const rh = 16;
        if (y >= ry && y <= ry + rh) {
          for (let i = 1; i < project.primary.length; i++) {
            const c = project.primary[i];
            if (c.transitionIn <= 0) continue;
            const x0 = xOf(c.start);
            const tw = Math.max(8, c.transitionIn * zoom);
            const rx = x0 - tw * 0.5;
            if (x >= rx - 4 && x <= rx + tw + 4) {
              let edge: -1 | 0 | 1 = 0;
              if (Math.abs(x - rx) <= 5) edge = -1;
              else if (Math.abs(x - (rx + tw)) <= 5) edge = 1;
              return { id: c.id, lane: 0, edge, isTransition: true };
            }
          }
        }
      }

      let best: {
        id: Id;
        lane: number;
        edge: -1 | 0 | 1;
        isTransition?: boolean;
        isFadeIn?: boolean;
        isFadeOut?: boolean;
        isVolumeBar?: boolean;
        volTop?: number;
        volBottom?: number;
        isSubtitle?: boolean;
      } | null = null;
      for (const c of allClips(project)) {
        const lr = laneRect(width, c.lane, maxAbove, hasSubLane);
        if (y < lr.top || y > lr.top + lr.height) continue;
        const x0 = xOf(c.start);
        const x1 = xOf(clipEnd(c));
        const bw = x1 - x0;
        if (x < x0 - 1 || x > x1 + 1) continue;

        let edge: -1 | 0 | 1 = 0;
        if (Math.abs(x - x0) <= 5) edge = -1;
        else if (Math.abs(x - x1) <= 5) edge = 1;

        // Audio fade handles & horizontal volume rubberband bar
        if (bw > 18 && !c.muted && c.kind.type === 'media') {
          const item = mediaMap.get(c.kind.mediaId);
          if (item && item.peaks.length > 0) {
            const isPureAudio = Boolean(c.lane < 0 || isAudioOnly(item));
            const by = lr.top + 1;
            const bh = lr.height - 2;
            const hasRetime = Math.abs((c.speed ?? 1) - 1) > 1e-3 || Boolean(c.reversed);
            const contentTop = by + (hasRetime && bw > 22 ? 6 : 3);
            const contentH = Math.max(8, by + bh - contentTop);
            const showAudioBand = !isPureAudio && bh >= 34;
            if (isPureAudio || showAudioBand) {
              const hasVisualStrip = Boolean(
                !isPureAudio &&
                  ((item.filmstrip && item.filmstrip.length > 0) || item.thumbDataUrl),
              );
              const filmH =
                hasVisualStrip && showAudioBand ? Math.max(18, Math.round(contentH * 0.67)) : contentH;
              const waveTop = isPureAudio ? contentTop : contentTop + filmH;
              const fadeTop = isPureAudio ? contentTop + 2 : waveTop + 2;

              if (bw > 28 && Math.abs(y - (fadeTop + 3)) <= 8) {
                const fadeInX = x0 + Math.min(bw * 0.48, Math.max(4, c.fadeIn * zoom));
                const fadeOutX = x1 - Math.min(bw * 0.48, Math.max(4, c.fadeOut * zoom));
                if (Math.abs(x - fadeInX) <= 7) {
                  return { id: c.id, lane: c.lane, edge: 0, isFadeIn: true };
                }
                if (Math.abs(x - fadeOutX) <= 7) {
                  return { id: c.id, lane: c.lane, edge: 0, isFadeOut: true };
                }
              }

              if (edge === 0 && x >= x0 + 6 && x <= x1 - 6) {
                const volTop = waveTop + (isPureAudio ? 5 : 3);
                const volBottom = by + bh - 3;
                const volSpan = Math.max(4, volBottom - volTop);
                const localT = Math.max(0, Math.min(c.dur, tOf(x) - c.start));
                const curVol =
                  c.keyframes?.volume && c.keyframes.volume.length > 0
                    ? evaluateKeyframes(c.keyframes.volume, localT, c.volume)
                    : c.volume;
                const lineY = volBottom - Math.max(0, Math.min(1, curVol / 2)) * volSpan;
                if (y >= waveTop - 2 && y <= by + bh && Math.abs(y - lineY) <= 5) {
                  return {
                    id: c.id,
                    lane: c.lane,
                    edge: 0,
                    isVolumeBar: true,
                    volTop,
                    volBottom,
                  };
                }
              }
            }
          }
        }

        best = { id: c.id, lane: c.lane, edge };
        if (edge !== 0) return best;
      }
      return best;
    },
    [project, mediaMap, xOf, tOf, zoom],
  );

  const applyTrim = useCallback(
    (prev: Project, id: Id, left: boolean, delta: number) => {
      const f = frameDur(prev);
      const orig = findClip(prev, id);
      if (!orig) return;
      let maxSrc = 1e6;
      if (orig.kind.type === 'media') {
        maxSrc = mediaMap.get(orig.kind.mediaId)?.duration ?? 1e6;
      }
      let dur = orig.dur;
      let src = orig.srcIn;
      if (left) {
        const minStartShift = orig.lane !== 0 ? -orig.start : -1e6;
        const lo = Math.max(minStartShift, -src, -dur + f);
        const hi = Math.max(lo, dur - f);
        const d = Math.max(lo, Math.min(hi, delta));
        dur = Math.max(f, dur - d);
        src = Math.max(0, src + d);
      } else {
        const hi = Math.max(f, maxSrc - src);
        dur = Math.max(f, Math.min(hi, dur + delta));
      }

      const next = cloneProject(prev);
      if (orig.lane === 0) {
        const c = next.primary.find((cl) => cl.id === id);
        if (c) {
          c.dur = dur;
          c.srcIn = src;
        }
        relayout(next);
      } else {
        const c = next.connected.find((cl) => cl.id === id);
        if (c) {
          c.dur = dur;
          c.srcIn = src;
          if (left) {
            c.start = Math.max(0, orig.start + (orig.dur - dur));
            reanchorConnectedClip(next, c);
          }
        }
      }
      onReplaceProject(next, false);
    },
    [mediaMap, onReplaceProject],
  );

  // Paint timeline canvas
  const paintTimeline = useCallback(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const rect = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = skin === 'light' ? '#eef1f6' : skin === 'windows' ? '#042a6b' : '#121215';
    ctx.fillRect(0, 0, w, h);

    // Ruler
    ctx.fillStyle = THEME.RULER;
    ctx.fillRect(0, 0, w, RULER_H);
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
    const step = steps.find((s) => s * zoom >= 84) ?? 3600;
    const t0 = Math.max(0, Math.floor(scroll / step) * step);
    const tEnd = scroll + w / zoom;
    ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (let t = t0; t <= tEnd + step; t += step) {
      const x = xOf(t);
      if (x >= -1) {
        ctx.strokeStyle = THEME.HAIRLINE;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, RULER_H - 6);
        ctx.lineTo(x, RULER_H);
        ctx.stroke();
        ctx.fillStyle = THEME.TEXT_FAINT;
        ctx.fillText(
          timecode(t, project.fps, project.startTimecodeSeconds ?? 0, Boolean(project.dropFrame)),
          x + 4,
          8,
        );
      }
    }
    ctx.strokeStyle = THEME.BORDER;
    ctx.beginPath();
    ctx.moveTo(0, RULER_H);
    ctx.lineTo(w, RULER_H);
    ctx.stroke();

    const { maxAbove, maxBelow, hasSubLane } = dragRef.current
      ? {
          maxAbove: dragRef.current.maxAbove,
          maxBelow: dragRef.current.maxBelow,
          hasSubLane: Boolean(dragRef.current.hasSubLane),
        }
      : computeLaneBounds(project);

    // Optional styled subtitles lane (SUB) above connected lanes
    if (hasSubLane && project.subtitles) {
      const sr = subLaneRect(w);
      ctx.fillStyle = skin === 'light' ? '#f0ecf9' : skin === 'windows' ? '#0b3d96' : '#181422';
      ctx.fillRect(0, sr.top, w, sr.height);
      ctx.strokeStyle = skin === 'light' ? '#d4dbe7' : skin === 'windows' ? '#1e66cf' : '#0f0f12';
      ctx.beginPath();
      ctx.moveTo(0, sr.top + sr.height);
      ctx.lineTo(w, sr.top + sr.height);
      ctx.stroke();

      ctx.font = '8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = skin === 'light' ? '#6d28d9' : skin === 'windows' ? '#c4b5fd' : '#9f7aea';
      ctx.fillText('SUB', 6, sr.top + 9);

      const subEnabled = project.subtitleStyle?.enabled !== false;
      for (const cue of project.subtitles) {
        const cx0 = xOf(cue.start);
        const cx1 = xOf(cue.start + cue.dur);
        if (cx1 < -4 || cx0 > w + 4) continue;
        const cbw = Math.max(4, cx1 - cx0);
        const cby = sr.top + 2;
        const cbh = sr.height - 4;
        const isSelSub = selectedSubtitleId === cue.id;

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(cx0, cby, cbw, cbh, 4);
        ctx.fillStyle = !subEnabled ? '#24222c' : isSelSub ? '#5b349e' : '#3e276b';
        ctx.fill();
        ctx.clip();

        ctx.fillStyle = !subEnabled ? '#4d4a5c' : isSelSub ? '#e879f9' : '#a855f7';
        ctx.fillRect(cx0, cby, cbw, 2.5);

        if (cbw > 22) {
          ctx.font = '500 9.5px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = subEnabled ? '#f7f3ff' : THEME.TEXT_FAINT;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(`💬 ${cue.text}`, cx0 + 5, cby + cbh * 0.56, cbw - 8);
        }
        ctx.restore();

        ctx.beginPath();
        ctx.roundRect(cx0, cby, cbw, cbh, 4);
        ctx.strokeStyle = isSelSub ? '#ffffff' : '#130e1c';
        ctx.lineWidth = isSelSub ? 1.8 : 1;
        ctx.stroke();
      }
    }

    // Lanes
    for (let lane = maxAbove; lane >= -maxBelow; lane--) {
      const lr = laneRect(w, lane, maxAbove, hasSubLane);
      if (lr.top > h || lr.top + lr.height < RULER_H) continue;
      if (skin === 'light') {
        ctx.fillStyle = lane === 0 ? '#ffffff' : lane < 0 ? '#f3f5fa' : '#f6f8fc';
      } else if (skin === 'windows') {
        ctx.fillStyle = lane === 0 ? '#063d94' : lane < 0 ? '#042f78' : '#053687';
      } else {
        ctx.fillStyle = lane === 0 ? '#18181c' : lane < 0 ? '#141417' : '#151519';
      }
      ctx.fillRect(0, lr.top, w, lr.height);
      ctx.strokeStyle = skin === 'light' ? '#d4dbe7' : skin === 'windows' ? '#1e66cf' : '#0f0f12';
      ctx.beginPath();
      ctx.moveTo(0, lr.top + lr.height);
      ctx.lineTo(w, lr.top + lr.height);
      ctx.stroke();
    }

    // Lane captions
    ctx.font = '8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = skin === 'light' ? '#7b8496' : skin === 'windows' ? '#85beff' : '#4a4a54';
    for (let lane = maxAbove; lane >= -maxBelow; lane--) {
      const lr = laneRect(w, lane, maxAbove, hasSubLane);
      if (lr.top > h || lr.top + lr.height < RULER_H) continue;
      const label = lane >= 0 ? `V${lane + 1}` : `A${-lane}`;
      ctx.fillText(label, 6, lr.top + 9);
    }

    // In / Out shading
    if (project.inPoint !== null && project.outPoint !== null) {
      const a = Math.min(project.inPoint, project.outPoint);
      const b = Math.max(project.inPoint, project.outPoint);
      const x0 = xOf(a);
      const x1 = xOf(b);
      ctx.fillStyle = 'rgba(180,180,200,0.09)';
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), h);
      ctx.strokeStyle = THEME.MARK;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0, h);
      ctx.moveTo(x1, 0);
      ctx.lineTo(x1, h);
      ctx.stroke();
    }

    // FCP connection stems from connected clips to V1 storyline
    const lrPrimary = laneRect(w, 0, maxAbove, hasSubLane);
    for (const c of project.connected) {
      const lr = laneRect(w, c.lane, maxAbove, hasSubLane);
      const x0 = xOf(c.start);
      const x1 = xOf(clipEnd(c));
      if (x1 < -4 || x0 > w + 4) continue;
      const stemX = Math.max(x0 + 3, Math.min(x1 - 3, x0 + 8));
      const isSelected = selection.includes(c.id);
      ctx.strokeStyle = isSelected ? 'rgba(130, 195, 255, 0.8)' : 'rgba(115, 125, 145, 0.45)';
      ctx.lineWidth = isSelected ? 1.5 : 1;
      ctx.beginPath();
      if (c.lane > 0) {
        ctx.moveTo(stemX, lr.top + lr.height - 1);
        ctx.lineTo(stemX, lrPrimary.top + 2);
      } else {
        ctx.moveTo(stemX, lr.top + 1);
        ctx.lineTo(stemX, lrPrimary.top + lrPrimary.height - 2);
      }
      ctx.stroke();
    }

    const paintClip = (c: Clip) => {
      const lr = laneRect(w, c.lane, maxAbove, hasSubLane);
      const x0 = xOf(c.start);
      const x1 = xOf(clipEnd(c));
      if (x1 < -4 || x0 > w + 4) return;
      const bw = Math.max(2, x1 - x0);
      const by = lr.top + 1;
      const bh = lr.height - 2;

      let fill: string = THEME.CLIP_VIDEO;
      let bar: string = THEME.CLIP_VIDEO_BAR;
      if (c.kind.type === 'title') {
        fill = THEME.CLIP_TITLE;
        bar = THEME.CLIP_TITLE_BAR;
      } else if (c.kind.type === 'placeholder') {
        fill = '#1e232e';
        bar = c.kind.spec.accentHex || '#4da3ff';
      } else if (c.kind.type === 'compound') {
        fill = '#2c2942';
        bar = '#7b6fe8';
      } else if (c.kind.type === 'media') {
        const item = mediaMap.get(c.kind.mediaId);
        if (item && (isAudioOnly(item) || c.lane < 0)) {
          fill = THEME.CLIP_AUDIO;
          bar = THEME.CLIP_AUDIO_BAR;
        }
      }
      if (c.holdFrame) {
        fill = '#18374a';
        bar = '#38bdf8';
      }
      if (!c.enabled) {
        fill = '#242428';
        bar = '#3a3a40';
      }

      // Rounded rect body
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x0, by, bw, bh, 4);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.clip();

      // Top bar
      ctx.fillStyle = bar;
      ctx.fillRect(x0, by, bw, 3);

      // Retime / speed / reverse header strip (Final Cut Pro style)
      const spd = c.speed ?? 1;
      const hasRetime = Math.abs(spd - 1) > 1e-3 || Boolean(c.reversed);
      if (hasRetime && bw > 22) {
        ctx.fillStyle = spd > 1 ? '#3074d6' : spd < 1 ? '#d9822b' : '#9c6ade';
        ctx.fillRect(x0, by + 3, bw, 3);
      }

      const contentTop = by + (hasRetime && bw > 22 ? 6 : 3);
      const contentH = Math.max(8, by + bh - contentTop);

      // Resolve visual source (direct media, generator, or first visual clip inside compound)
      let visualMedia: MediaItem | undefined;
      let visualGen: GenKind | undefined;
      if (c.kind.type === 'media') {
        const it = mediaMap.get(c.kind.mediaId);
        if (it && !isAudioOnly(it)) {
          if (it.kind === 'Gen' && it.genKind) visualGen = it.genKind;
          else visualMedia = it;
        }
      } else if (c.kind.type === 'generator') {
        visualGen = c.kind.gen;
      } else if (c.kind.type === 'compound') {
        const innerVisual = [...c.kind.primary, ...c.kind.connected].find((ic) => {
          if (ic.kind.type === 'generator') return true;
          if (ic.kind.type === 'media') {
            const it = mediaMap.get(ic.kind.mediaId);
            return Boolean(it && !isAudioOnly(it));
          }
          return false;
        });
        if (innerVisual?.kind.type === 'generator') {
          visualGen = innerVisual.kind.gen;
        } else if (innerVisual?.kind.type === 'media') {
          const it = mediaMap.get(innerVisual.kind.mediaId);
          if (it && it.kind === 'Gen' && it.genKind) visualGen = it.genKind;
          else if (it && !isAudioOnly(it)) visualMedia = it;
        }
      }

      const audioItem = c.kind.type === 'media' ? mediaMap.get(c.kind.mediaId) : undefined;
      const hasWaveform = Boolean(audioItem && audioItem.peaks.length > 0);
      const isPureAudio = Boolean(c.lane < 0 || (audioItem && isAudioOnly(audioItem)));
      const hasVisualStrip = Boolean(
        !isPureAudio &&
          ((visualMedia &&
            ((visualMedia.filmstrip && visualMedia.filmstrip.length > 0) ||
              visualMedia.thumbDataUrl)) ||
            visualGen),
      );

      // FCP-style layout: continuous filmstrip in upper ~67%, crisp audio waveform band in lower ~33%
      const showAudioBand = hasWaveform && !isPureAudio && bh >= 34;
      const filmH =
        hasVisualStrip && showAudioBand ? Math.max(18, Math.round(contentH * 0.67)) : contentH;
      const waveTop = isPureAudio ? contentTop : contentTop + filmH;
      const waveH = isPureAudio ? contentH : showAudioBand ? Math.max(6, by + bh - waveTop) : 0;

      // Continuous Final Cut Pro-style frame filmstrip across full clip width
      let drewFilmstrip = false;
      if (hasVisualStrip && bw >= 8 && filmH >= 10) {
        const rawAspect =
          visualMedia && visualMedia.width > 0 && visualMedia.height > 0
            ? visualMedia.width / visualMedia.height
            : project.width / Math.max(1, project.height);
        const clampedAspect = Math.max(0.48, Math.min(2.35, rawAspect));
        const tileW = Math.max(24, Math.round(filmH * clampedAspect));
        const visStart = Math.max(0, x0);
        const visEnd = Math.min(w, x1);
        const firstK = Math.max(0, Math.floor((visStart - x0) / tileW));
        const lastK = Math.max(firstK, Math.floor((visEnd - x0 - 0.5) / tileW));

        const frames =
          visualMedia && visualMedia.filmstrip && visualMedia.filmstrip.length > 0
            ? visualMedia.filmstrip
            : visualMedia?.thumbDataUrl
              ? [visualMedia.thumbDataUrl]
              : [];
        const srcDur = Math.max(0.1, visualMedia?.duration ?? c.dur);

        for (let k = firstK; k <= lastK; k++) {
          const tx = x0 + k * tileW;
          if (tx >= x1) break;
          const localT = ((k + 0.5) * tileW) / Math.max(0.01, zoom);
          const srcT = c.holdFrame
            ? c.srcIn
            : c.reversed
              ? c.srcIn + Math.max(0, c.dur - localT) * spd
              : c.srcIn + localT * spd;

          if (frames.length > 0 && visualMedia) {
            const frac =
              visualMedia.kind === 'Image'
                ? 0
                : Math.max(0, Math.min(0.999, srcT / srcDur));
            const frameIdx = Math.min(frames.length - 1, Math.floor(frac * frames.length));
            const img = getCachedThumbImg(frames[frameIdx]);
            if (img.complete && img.naturalWidth > 0) {
              ctx.drawImage(img, tx, contentTop, tileW, filmH);
              drewFilmstrip = true;
            }
          } else if (visualGen) {
            const slot = Math.abs(Math.floor(((srcT % 6) / 6) * 6)) % 6;
            const gCanvas = getCachedGenCanvas(visualGen, slot);
            ctx.drawImage(gCanvas, tx, contentTop, tileW, filmH);
            drewFilmstrip = true;
          }

          if (drewFilmstrip && k > 0 && tx > x0 + 1) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
            ctx.fillRect(tx, contentTop, 1, filmH);
          }
        }
      }

      // Dashed inner drop-zone cue for placeholder clips
      if (c.kind.type === 'placeholder' && bw > 14) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = `${bar}88`;
        ctx.lineWidth = 1;
        ctx.strokeRect(x0 + 3.5, by + 5.5, Math.max(2, bw - 7), Math.max(2, bh - 9));
        ctx.restore();
      }

      // Audio waveform (bottom band for video+audio, full height for audio-only)
      if (audioItem && audioItem.peaks.length > 0 && bw > 8 && (isPureAudio || waveH > 0)) {
        if (!isPureAudio && drewFilmstrip) {
          ctx.fillStyle = 'rgba(12, 22, 18, 0.94)';
          ctx.fillRect(x0, waveTop, bw, waveH);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
          ctx.fillRect(x0, waveTop, bw, 1);
        }
        const waveX = x0 + 3;
        const waveW = bw - 6;
        const padY = isPureAudio ? 6 : 2;
        const innerWaveH = Math.max(4, waveH - padY * 2);
        const mid = waveTop + padY + innerWaveH / 2;
        const maxH = innerWaveH * 0.48;
        const gainVisual = c.muted ? 0.12 : Math.max(0.06, Math.min(1.85, c.volume));
        ctx.save();
        ctx.beginPath();
        ctx.rect(x0 + 1, waveTop, Math.max(1, bw - 2), waveH);
        ctx.clip();
        ctx.strokeStyle = c.muted ? 'rgba(148, 163, 184, 0.35)' : THEME.WAVE;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let wx = waveX; wx < waveX + waveW; wx += 1.5) {
          const idx = Math.min(
            audioItem.peaks.length - 1,
            Math.floor(((wx - waveX) / Math.max(1, waveW)) * audioItem.peaks.length),
          );
          const hh = Math.max(0.5, audioItem.peaks[idx] * maxH * gainVisual);
          ctx.moveTo(wx, mid - hh);
          ctx.lineTo(wx, mid + hh);
        }
        ctx.stroke();
        ctx.restore();

          // Horizontal Volume Rubberband Bar (FCP style — centered at 0 dB / 1.0, drag up/down)
          if (!c.muted && bw > 14) {
            const volTop = waveTop + (isPureAudio ? 5 : 3);
            const volBottom = by + bh - 3;
            const volSpan = Math.max(4, volBottom - volTop);
            const yForVol = (v: number) =>
              volBottom - Math.max(0, Math.min(1, v / 2)) * volSpan;
            const isVolActive =
              hoverVolumeId === c.id ||
              (dragRef.current?.mode === 'VolumeBar' && dragRef.current.clipId === c.id);

            // Subtle 0 dB center guide when adjusted away from unity
            if (Math.abs(c.volume - 1.0) > 0.03 || isVolActive) {
              const zeroY = Math.round(yForVol(1.0)) + 0.5;
              ctx.save();
              ctx.setLineDash([3, 3]);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(x0 + 2, zeroY);
              ctx.lineTo(x1 - 2, zeroY);
              ctx.stroke();
              ctx.restore();
            }

            const volKfs = c.keyframes?.volume;
            ctx.save();
            // Dark halo so volume bar stays legible over bright waveform peaks
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
            ctx.lineWidth = isVolActive ? 4 : 3;
            ctx.beginPath();
            if (volKfs && volKfs.length > 0 && bw > 24) {
              const steps = Math.max(8, Math.min(64, Math.floor(bw / 6)));
              for (let s = 0; s <= steps; s++) {
                const frac = s / steps;
                const px = x0 + 2 + frac * (bw - 4);
                const py = yForVol(evaluateKeyframes(volKfs, frac * c.dur, c.volume));
                if (s === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
            } else {
              const barY = yForVol(c.volume);
              ctx.moveTo(x0 + 2, barY);
              ctx.lineTo(x1 - 2, barY);
            }
            ctx.stroke();

            // Crisp foreground bar
            ctx.strokeStyle = isVolActive
              ? '#fde047'
              : c.volume > 1.02
                ? '#fca5a5'
                : 'rgba(255, 255, 255, 0.84)';
            ctx.lineWidth = isVolActive ? 2.1 : 1.35;
            ctx.stroke();

            if (volKfs && volKfs.length > 0 && bw > 24) {
              ctx.fillStyle = '#fde047';
              ctx.strokeStyle = '#111115';
              ctx.lineWidth = 1;
              for (const kf of volKfs) {
                const kx = x0 + Math.max(3, Math.min(bw - 3, (kf.time / Math.max(0.01, c.dur)) * bw));
                const ky = yForVol(kf.value);
                ctx.beginPath();
                ctx.arc(kx, ky, 2.8, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
              }
            }
            ctx.restore();
          }

          // Fade In / Fade Out curves & corner handles (FCP style)
          if (!c.muted) {
            const fadeTop = isPureAudio ? contentTop + 2 : waveTop + 2;
            const fadeBottom = by + bh - 1;
            const maxFadePx = bw * 0.48;
            const fadeInW = Math.min(maxFadePx, Math.max(0, c.fadeIn * zoom));
            const fadeOutW = Math.min(maxFadePx, Math.max(0, c.fadeOut * zoom));

            if (fadeInW > 2) {
              ctx.save();
              ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
              ctx.beginPath();
              ctx.moveTo(x0, fadeTop);
              ctx.lineTo(x0 + fadeInW, fadeTop);
              ctx.lineTo(x0, fadeBottom);
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = '#9ee7c8';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(x0, fadeBottom);
              ctx.quadraticCurveTo(x0 + fadeInW * 0.42, fadeTop + (fadeBottom - fadeTop) * 0.25, x0 + fadeInW, fadeTop);
              ctx.stroke();
              ctx.restore();
            }

            if (fadeOutW > 2) {
              ctx.save();
              ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
              ctx.beginPath();
              ctx.moveTo(x1, fadeTop);
              ctx.lineTo(x1 - fadeOutW, fadeTop);
              ctx.lineTo(x1, fadeBottom);
              ctx.closePath();
              ctx.fill();
              ctx.strokeStyle = '#9ee7c8';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(x1 - fadeOutW, fadeTop);
              ctx.quadraticCurveTo(x1 - fadeOutW * 0.42, fadeTop + (fadeBottom - fadeTop) * 0.25, x1, fadeBottom);
              ctx.stroke();
              ctx.restore();
            }

            const isSelClip = selection.includes(c.id);
            if (bw > 28 && (isSelClip || isPureAudio || c.fadeIn > 0 || c.fadeOut > 0)) {
              const handleY = fadeTop + 3;
              const inHX = x0 + Math.min(maxFadePx, Math.max(4, c.fadeIn * zoom));
              const outHX = x1 - Math.min(maxFadePx, Math.max(4, c.fadeOut * zoom));
              ctx.fillStyle = c.fadeIn > 0 ? '#6ee7b7' : '#e4e4eb';
              ctx.strokeStyle = '#121216';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(inHX, handleY, 3.2, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();

              ctx.fillStyle = c.fadeOut > 0 ? '#6ee7b7' : '#e4e4eb';
              ctx.beginPath();
              ctx.arc(outHX, handleY, 3.2, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
          }
        }

        // Top dark gradient scrim over filmstrip so clip title stays razor-sharp like FCP
        if (drewFilmstrip && bw > 20) {
          const scrimH = Math.min(filmH, 20);
          const grad = ctx.createLinearGradient(0, contentTop, 0, contentTop + scrimH);
          grad.addColorStop(0, 'rgba(6, 7, 10, 0.80)');
          grad.addColorStop(0.65, 'rgba(6, 7, 10, 0.42)');
          grad.addColorStop(1, 'rgba(6, 7, 10, 0.0)');
          ctx.fillStyle = grad;
          ctx.fillRect(x0, contentTop, bw, scrimH);
        }

        // Clip title, badges & duration
        const labelX = x0 + 6;
        if (bw > 26) {
          const baseLabel =
            c.kind.type === 'title'
              ? `T  ${c.kind.spec.text.replace(/\n/g, ' ')}`
              : c.kind.type === 'placeholder'
                ? `⬚  ${c.name}`
                : c.kind.type === 'compound'
                  ? `⧉  ${c.name}`
                  : c.name;
          const mutePrefix = c.muted || c.audioDetached ? '🔇 ' : '';
          ctx.font = '500 10px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          if (drewFilmstrip) {
            ctx.fillStyle = 'rgba(0,0,0,0.75)';
            ctx.fillText(`${mutePrefix}${baseLabel}`, labelX + 0.5, contentTop + 9.5);
          }
          ctx.fillStyle = c.enabled ? '#ffffff' : THEME.TEXT_FAINT;
          ctx.fillText(`${mutePrefix}${baseLabel}`, labelX, contentTop + 9);

          if (hasRetime && bw > 64) {
            const badge = `${c.reversed ? '◀ ' : ''}${Math.round(spd * 100)}%`;
            ctx.font = '8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
            const badgeW = Math.min(bw - 8, ctx.measureText(badge).width + 8);
            const bx = x0 + bw - badgeW - 4;
            const bby = by + bh - 14;
            ctx.fillStyle = spd > 1 ? 'rgba(48,116,214,0.88)' : spd < 1 ? 'rgba(217,130,43,0.88)' : 'rgba(156,106,222,0.88)';
            ctx.beginPath();
            ctx.roundRect(bx, bby, badgeW, 11, 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.fillText(badge, bx + badgeW / 2, bby + 5.8);
            ctx.textAlign = 'left';
          }

          if (bw > 120) {
            const durText = shortDur(c.dur);
            ctx.font = '8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
            if (drewFilmstrip && !showAudioBand) {
              const dw = ctx.measureText(durText).width + 6;
              ctx.fillStyle = 'rgba(8, 9, 12, 0.72)';
              ctx.beginPath();
              ctx.roundRect(x0 + 4, by + bh - 13, dw, 10, 2);
              ctx.fill();
            }
            ctx.fillStyle = drewFilmstrip ? 'rgba(255,255,255,0.82)' : 'rgba(255,255,255,0.59)';
            ctx.fillText(durText, x0 + 7, by + bh - 8);
          }

          const activeFxCount = (c.gpuLayers ?? []).filter((l) => l.enabled).length;
          const retimeOffset = hasRetime && bw > 64 ? 42 : 0;
          let badgeCursorRight = x0 + bw - 4 - retimeOffset;

          if (activeFxCount > 0 && bw > 36) {
            const fxLabel = activeFxCount > 1 ? `FX×${activeFxCount}` : 'FX';
            ctx.font = 'bold 8px ui-monospace, SFMono-Regular, Menlo, monospace';
            const fxW = ctx.measureText(fxLabel).width + 7;
            const fxx = badgeCursorRight - fxW;
            const fxy = by + bh - 14;
            if (fxx > x0 + 2) {
              ctx.fillStyle = 'rgba(203, 245, 63, 0.92)';
              ctx.beginPath();
              ctx.roundRect(fxx, fxy, fxW, 11, 2);
              ctx.fill();
              ctx.fillStyle = '#15220a';
              ctx.textAlign = 'center';
              ctx.fillText(fxLabel, fxx + fxW / 2, fxy + 5.8);
              ctx.textAlign = 'left';
              badgeCursorRight = fxx - 3;
            }
          }

          if (c.holdFrame && bw > 36) {
            const hfLabel = bw > 95 ? '❄ CONGELADO' : '❄';
            ctx.font = 'bold 8px ui-monospace, SFMono-Regular, Menlo, monospace';
            const hfW = ctx.measureText(hfLabel).width + 7;
            const hfx = badgeCursorRight - hfW;
            const hfy = by + bh - 14;
            if (hfx > x0 + 2) {
              ctx.fillStyle = 'rgba(56, 189, 248, 0.94)';
              ctx.beginPath();
              ctx.roundRect(hfx, hfy, hfW, 11, 2);
              ctx.fill();
              ctx.fillStyle = '#071b29';
              ctx.textAlign = 'center';
              ctx.fillText(hfLabel, hfx + hfW / 2, hfy + 5.8);
              ctx.textAlign = 'left';
              badgeCursorRight = hfx - 3;
            }
          } else if (c.kenBurns?.enabled && bw > 44) {
            const kbLabel = 'KB';
            ctx.font = 'bold 8px ui-monospace, SFMono-Regular, Menlo, monospace';
            const kbW = ctx.measureText(kbLabel).width + 7;
            const kbx = badgeCursorRight - kbW;
            const kby = by + bh - 14;
            if (kbx > x0 + 2) {
              ctx.fillStyle = 'rgba(56, 189, 248, 0.92)';
              ctx.beginPath();
              ctx.roundRect(kbx, kby, kbW, 11, 2);
              ctx.fill();
              ctx.fillStyle = '#071b29';
              ctx.textAlign = 'center';
              ctx.fillText(kbLabel, kbx + kbW / 2, kby + 5.8);
              ctx.textAlign = 'left';
            }
          }
        }

        // Keyframe diamond markers along clip bottom edge
        if (bw > 20) {
          const kfTimes = getAllClipKeyframeTimes(c);
          if (kfTimes.length > 0) {
            const ky = by + bh - 5;
            for (const kfT of kfTimes) {
              const kx = x0 + Math.max(4, Math.min(bw - 4, kfT * zoom));
              ctx.save();
              ctx.fillStyle = '#f5b82e';
              ctx.strokeStyle = '#121216';
              ctx.lineWidth = 0.9;
              ctx.beginPath();
              ctx.moveTo(kx, ky - 3.6);
              ctx.lineTo(kx + 3.6, ky);
              ctx.lineTo(kx, ky + 3.6);
              ctx.lineTo(kx - 3.6, ky);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          }
        }
        ctx.restore();

      // Border / selection outline
      const isSelected = selection.includes(c.id);
      ctx.beginPath();
      ctx.roundRect(x0, by, bw, bh, 4);
      ctx.strokeStyle = isSelected ? '#ffffff' : '#08080a';
      ctx.lineWidth = isSelected ? 2 : 1;
      ctx.stroke();

      // Transition badge at head cut
      if (c.transitionIn > 0 && bh > 40) {
        const tw = Math.max(8, c.transitionIn * zoom);
        const rx = x0 - tw * 0.5;
        const ry = by + 4;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(rx, ry, tw, 16, 2);
        ctx.fillStyle = c.transitionConfig ? '#557d22' : THEME.TRANSITION;
        ctx.fill();
        ctx.strokeStyle = isSelected ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.clip();
        if (tw > 34) {
          const tName = c.transitionConfig
            ? PACKAGES_BY_ID.get(c.transitionConfig.packageId)?.name
            : undefined;
          const durText = `${c.transitionIn.toFixed(1).replace('.', ',')}s`;
          const baseText = tName ? `◧ ${tName}` : '◧ cruz.';
          const label = tw > 82 ? `${baseText} (${durText})` : baseText;
          ctx.font = '8.5px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, rx + tw * 0.5, ry + 8, tw - 6);
        }
        ctx.restore();
      }
    };

    // Connected lanes first, primary on top
    for (const c of project.connected) paintClip(c);
    for (const c of project.primary) paintClip(c);

    // Markers
    for (const m of project.markers) {
      const x = xOf(m);
      if (x < -4 || x > w + 4) continue;
      const y = RULER_H - 1;
      ctx.fillStyle = THEME.MARK;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 7);
      ctx.lineTo(x + 4, y - 7);
      ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fill();
    }

    // Skimmer
    if (skimming && hoverPos && hoverPos.y > RULER_H) {
      const x = hoverPos.x;
      ctx.strokeStyle = THEME.SKIMMER;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, RULER_H);
      ctx.lineTo(x, h);
      ctx.stroke();

      const tc = timecode(
        Math.max(0, tOf(x)),
        project.fps,
        project.startTimecodeSeconds ?? 0,
        Boolean(project.dropFrame),
      );
      ctx.fillStyle = 'rgba(20,20,24,0.86)';
      ctx.beginPath();
      ctx.roundRect(x + 3, RULER_H + 2, 64, 14, 2);
      ctx.fill();
      ctx.font = '8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = THEME.TEXT_DIM;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tc, x + 3 + 32, RULER_H + 9);
    }

    // Drop preview ghost when dragging a clip from browser or OS
    if (dropPreview) {
      const lr = laneRect(w, dropPreview.lane, maxAbove, hasSubLane);
      const dx0 = xOf(dropPreview.t);
      const dw = Math.max(24, dropPreview.dur * zoom);
      const dy = lr.top + 2;
      const dh = lr.height - 4;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(dx0, dy, dw, dh, 4);
      ctx.fillStyle = dropPreview.isReplaceTarget
        ? 'rgba(45, 212, 191, 0.28)'
        : 'rgba(61, 139, 240, 0.25)';
      ctx.fill();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = dropPreview.isReplaceTarget ? '#2dd4bf' : '#6db3ff';
      ctx.lineWidth = dropPreview.isReplaceTarget ? 2 : 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '10px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(dropPreview.label, dx0 + 6, dy + dh / 2);

      if (!dropPreview.isReplaceTarget) {
        // Vertical insertion guide
        ctx.strokeStyle = '#6db3ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(dx0, RULER_H);
        ctx.lineTo(dx0, h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Marquee selection rectangle (Final Cut Pro rubber-band)
    if (marqueeRect) {
      const mw = Math.max(1, marqueeRect.x1 - marqueeRect.x0);
      const mh = Math.max(1, marqueeRect.y1 - marqueeRect.y0);
      ctx.save();
      ctx.fillStyle = 'rgba(61, 139, 240, 0.18)';
      ctx.fillRect(marqueeRect.x0, marqueeRect.y0, mw, mh);
      ctx.strokeStyle = 'rgba(110, 178, 255, 0.92)';
      ctx.lineWidth = 1;
      ctx.strokeRect(marqueeRect.x0 + 0.5, marqueeRect.y0 + 0.5, mw, mh);
      ctx.restore();
    }

    // Playhead
    const activePlayhead = livePlayheadRef?.current ?? playhead;
    const px = xOf(activePlayhead);
    if (px >= -8 && px <= w + 8) {
      ctx.strokeStyle = THEME.PLAYHEAD;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 2);
      ctx.lineTo(px, h);
      ctx.stroke();

      ctx.fillStyle = THEME.PLAYHEAD;
      ctx.beginPath();
      ctx.roundRect(px - 5.5, 0.5, 11, 11, 2);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(px, 11);
      ctx.lineTo(px - 5, 17);
      ctx.moveTo(px, 11);
      ctx.lineTo(px + 5, 17);
      ctx.stroke();
    }

    ctx.restore();
  }, [
    project,
    mediaMap,
    selection,
    selectedSubtitleId,
    playhead,
    livePlayheadRef,
    zoom,
    scroll,
    skimming,
    hoverPos,
    hoverVolumeId,
    marqueeRect,
    dropPreview,
    height,
    xOf,
    tOf,
    thumbTick,
    getCachedThumbImg,
    getCachedGenCanvas,
    skin,
  ]);

  useEffect(() => {
    paintTimeline();
  }, [paintTimeline]);

  const paintRafRef = useRef<number>(0);
  useEffect(() => {
    if (!subscribePlayhead) return;
    return subscribePlayhead(() => {
      if (paintRafRef.current) return;
      paintRafRef.current = requestAnimationFrame(() => {
        paintRafRef.current = 0;
        paintTimeline();
      });
    });
  }, [subscribePlayhead, paintTimeline]);

  useEffect(() => {
    return () => {
      if (paintRafRef.current) cancelAnimationFrame(paintRafRef.current);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rawT = tOf(x);
    const inRuler = y < RULER_H;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;

    const { maxAbove, maxBelow, hasSubLane } = computeLaneBounds(project);

    if (tool === 'Hand') {
      dragRef.current = {
        mode: 'HandPan',
        clipId: null,
        originT: rawT,
        originX: x,
        originY: y,
        originScroll: scroll,
        startDur: 0,
        startSrc: 0,
        originStart: 0,
        originLane: 0,
        maxAbove,
        maxBelow,
        initialSelection: [...selection],
        additive: false,
        moved: false,
        prev: cloneProject(project),
      };
      return;
    }

    if (inRuler) {
      if (tool === 'Range') {
        const next = cloneProject(project);
        next.inPoint = Math.max(0, rawT);
        next.outPoint = Math.max(0, rawT);
        onReplaceProject(next, false);
        dragRef.current = {
          mode: 'RangeDrag',
          clipId: null,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: 0,
          startSrc: 0,
          originStart: 0,
          originLane: 0,
          maxAbove,
          maxBelow,
          initialSelection: [...selection],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
      } else {
        onSetPlayhead(Math.max(0, Math.min(projectDuration(project), snapT(rawT))));
        dragRef.current = {
          mode: 'Scrub',
          clipId: null,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: 0,
          startSrc: 0,
          originStart: 0,
          originLane: 0,
          maxAbove,
          maxBelow,
          initialSelection: [...selection],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
      }
      return;
    }

    const hit = hitTest(x, y, rect.width);
    if (hit) {
      if (tool === 'Blade') {
        const next = cloneProject(project);
        const newId = splitPrimaryAt(next, rawT);
        if (newId !== null) {
          onReplaceProject(next, true, project);
          onSetSelection([newId]);
          onToast('Cortado en el punto de clic');
        }
        return;
      }
      if (tool === 'Range') {
        const next = cloneProject(project);
        next.inPoint = Math.max(0, rawT);
        next.outPoint = Math.max(0, rawT);
        onReplaceProject(next, false);
        dragRef.current = {
          mode: 'RangeDrag',
          clipId: null,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: 0,
          startSrc: 0,
          originStart: 0,
          originLane: 0,
          maxAbove,
          maxBelow,
          initialSelection: [...selection],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
        return;
      }

      if (hit.isSubtitle) {
        const cue = project.subtitles?.find((s) => s.id === hit.id);
        if (!cue) return;
        onSelectSubtitle?.(cue.id);
        onSetSelection([]);
        const mode: DragMode =
          hit.edge < 0
            ? 'TrimSubtitleLeft'
            : hit.edge > 0
              ? 'TrimSubtitleRight'
              : 'MoveSubtitle';
        dragRef.current = {
          mode,
          clipId: null,
          subtitleId: cue.id,
          hasSubLane,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: cue.dur,
          startSrc: 0,
          originStart: cue.start,
          originLane: 0,
          maxAbove,
          maxBelow,
          initialSelection: [...selection],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
        return;
      }

      const clip = findClip(project, hit.id);
      if (!clip) return;
      onSelectSubtitle?.(null);

      if (hit.isTransition) {
        onSetSelection([hit.id]);
        if (hit.edge !== 0) {
          dragRef.current = {
            mode: 'ResizeTransition',
            clipId: hit.id,
            originT: rawT,
            originX: x,
            originY: y,
            originScroll: scroll,
            startDur: clip.dur,
            startSrc: clip.srcIn,
            originStart: clip.start,
            originLane: clip.lane,
            maxAbove,
            maxBelow,
            originEdge: hit.edge < 0 ? -1 : 1,
            originTransDur: clip.transitionIn,
            initialSelection: [hit.id],
            additive: false,
            moved: false,
            prev: cloneProject(project),
          };
          setResizeTooltip({
            x,
            y: Math.max(RULER_H + 6, y - 24),
            text: `${clip.transitionIn.toFixed(1).replace('.', ',')} s`,
          });
          return;
        }
        onSetPlayhead(Math.max(0, Math.min(projectDuration(project), clip.start)));
        return;
      }

      if (hit.isFadeIn || hit.isFadeOut) {
        onSetSelection([hit.id]);
        const isIn = Boolean(hit.isFadeIn);
        dragRef.current = {
          mode: isIn ? 'FadeIn' : 'FadeOut',
          clipId: hit.id,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: clip.dur,
          startSrc: clip.srcIn,
          originStart: clip.start,
          originLane: clip.lane,
          maxAbove,
          maxBelow,
          initialSelection: [hit.id],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
        setResizeTooltip({
          x,
          y: Math.max(RULER_H + 6, y - 24),
          text: `${isIn ? 'Fade In' : 'Fade Out'}: ${(isIn ? clip.fadeIn : clip.fadeOut).toFixed(2)} s`,
        });
        return;
      }

      if (hit.isVolumeBar) {
        onSetSelection([hit.id]);
        if (e.altKey) {
          const prevSnap = cloneProject(project);
          const next = cloneProject(project);
          const c = findClip(next, hit.id);
          if (c) {
            c.volume = 1.0;
            if (c.keyframes?.volume?.length) {
              delete c.keyframes.volume;
            }
          }
          onReplaceProject(next, true, prevSnap);
          onToast('Volumen restablecido a 0.0 dB (100%)');
          return;
        }
        dragRef.current = {
          mode: 'VolumeBar',
          clipId: hit.id,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: clip.dur,
          startSrc: clip.srcIn,
          originStart: clip.start,
          originLane: clip.lane,
          originVol: clip.volume,
          volTop: hit.volTop ?? y - 16,
          volBottom: hit.volBottom ?? y + 16,
          maxAbove,
          maxBelow,
          initialSelection: [hit.id],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
        setResizeTooltip({
          x,
          y: Math.max(RULER_H + 6, y - 24),
          text: `Volumen: ${formatVolumeDb(clip.volume)}`,
        });
        return;
      }

      if (tool === 'Trim' && hit.edge === 0) {
        onSetSelection([hit.id]);
        dragRef.current = {
          mode: 'Slip',
          clipId: hit.id,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: clip.dur,
          startSrc: clip.srcIn,
          originStart: clip.start,
          originLane: clip.lane,
          maxAbove,
          maxBelow,
          initialSelection: [hit.id],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
        return;
      }

      if (hit.edge !== 0) {
        onSetSelection([hit.id]);
        dragRef.current = {
          mode: hit.edge < 0 ? 'TrimLeft' : 'TrimRight',
          clipId: hit.id,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: clip.dur,
          startSrc: clip.srcIn,
          originStart: clip.start,
          originLane: clip.lane,
          maxAbove,
          maxBelow,
          initialSelection: [hit.id],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
        return;
      }

      let nextSel: Id[];
      if (additive) {
        nextSel = selection.includes(hit.id)
          ? selection.filter((id) => id !== hit.id)
          : [...selection, hit.id];
      } else if (hit.lane !== 0 && selection.includes(hit.id) && selection.length > 1) {
        nextSel = selection;
      } else {
        nextSel = [hit.id];
      }
      onSetSelection(nextSel);

      if (hit.lane !== 0 && nextSel.includes(hit.id)) {
        dragRef.current = {
          mode: 'MoveConnected',
          clipId: hit.id,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: clip.dur,
          startSrc: clip.srcIn,
          originStart: clip.start,
          originLane: clip.lane,
          maxAbove,
          maxBelow,
          initialSelection: nextSel,
          additive,
          moved: false,
          changed: false,
          prev: cloneProject(project),
        };
        return;
      }

      if (hit.lane === 0 && !additive) {
        dragRef.current = {
          mode: 'MovePrimary',
          clipId: hit.id,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: clip.dur,
          startSrc: clip.srcIn,
          originStart: clip.start,
          originLane: 0,
          maxAbove,
          maxBelow,
          initialSelection: nextSel,
          additive: false,
          moved: false,
          changed: false,
          blockedLift: false,
          prev: cloneProject(project),
        };
        return;
      }
    } else {
      if (tool === 'Range') {
        const next = cloneProject(project);
        next.inPoint = Math.max(0, rawT);
        next.outPoint = Math.max(0, rawT);
        onReplaceProject(next, false);
        dragRef.current = {
          mode: 'RangeDrag',
          clipId: null,
          originT: rawT,
          originX: x,
          originY: y,
          originScroll: scroll,
          startDur: 0,
          startSrc: 0,
          originStart: 0,
          originLane: 0,
          maxAbove,
          maxBelow,
          initialSelection: [...selection],
          additive: false,
          moved: false,
          prev: cloneProject(project),
        };
        return;
      }
      // Empty space below ruler: start rubber-band marquee rectangle selection
      dragRef.current = {
        mode: 'MarqueeSelect',
        clipId: null,
        originT: rawT,
        originX: x,
        originY: y,
        originScroll: scroll,
        startDur: 0,
        startSrc: 0,
        originStart: 0,
        originLane: 0,
        maxAbove,
        maxBelow,
        initialSelection: [...selection],
        additive,
        moved: false,
        prev: cloneProject(project),
      };
    }
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (x >= 0 && x <= rect.width && y >= 0 && y <= rect.height) {
        setHoverPos({ x, y });
        if (!dragRef.current) {
          if (tool === 'Hand') {
            setCursorStyle('grab');
            if (hoverVolumeId !== null) setHoverVolumeId(null);
          } else if (tool === 'Blade') {
            setCursorStyle('crosshair');
            if (hoverVolumeId !== null) setHoverVolumeId(null);
          } else {
            const hit = y >= RULER_H ? hitTest(x, y, rect.width) : null;
            if (hit && hit.isVolumeBar) {
              setCursorStyle('ns-resize');
              if (hoverVolumeId !== hit.id) setHoverVolumeId(hit.id);
            } else {
              if (hoverVolumeId !== null) setHoverVolumeId(null);
              if (hit && (hit.edge !== 0 || hit.isFadeIn || hit.isFadeOut)) {
                setCursorStyle('ew-resize');
              } else {
                setCursorStyle('default');
              }
            }
          }
        }
      } else {
        setHoverPos(null);
        if (!dragRef.current && hoverVolumeId !== null) setHoverVolumeId(null);
      }

      const d = dragRef.current;
      if (!d) return;
      const t = tOf(x);

      if (d.mode === 'MarqueeSelect') {
        const clampedX = Math.max(0, Math.min(rect.width, x));
        const clampedY = Math.max(RULER_H, Math.min(rect.height, y));
        if (!d.moved && Math.hypot(x - d.originX, y - d.originY) < 4) {
          return;
        }
        d.moved = true;
        const rx0 = Math.min(d.originX, clampedX);
        const rx1 = Math.max(d.originX, clampedX);
        const ry0 = Math.min(d.originY, clampedY);
        const ry1 = Math.max(d.originY, clampedY);
        setMarqueeRect({ x0: rx0, y0: ry0, x1: rx1, y1: ry1 });

        const hits: Id[] = [];
        for (const c of allClips(d.prev)) {
          const lr = laneRect(rect.width, c.lane, d.maxAbove, Boolean(d.hasSubLane));
          const cx0 = xOf(c.start);
          const cx1 = xOf(clipEnd(c));
          const cy0 = lr.top + 1;
          const cy1 = lr.top + lr.height - 1;
          if (cx1 >= rx0 && cx0 <= rx1 && cy1 >= ry0 && cy0 <= ry1) {
            hits.push(c.id);
          }
        }
        const nextSel = d.additive
          ? Array.from(new Set([...d.initialSelection, ...hits]))
          : hits;
        onSetSelection(nextSel);
      } else if (d.mode === 'HandPan') {
        const dx = x - d.originX;
        onSetScroll(Math.max(0, d.originScroll - dx / zoom));
      } else if (d.mode === 'Scrub') {
        onSetPlayhead(Math.max(0, Math.min(projectDuration(project), snapT(t))));
      } else if (d.mode === 'RangeDrag') {
        const next = cloneProject(project);
        next.outPoint = Math.max(0, t);
        onReplaceProject(next, false);
      } else if (
        (d.mode === 'MoveSubtitle' || d.mode === 'TrimSubtitleLeft' || d.mode === 'TrimSubtitleRight') &&
        d.subtitleId != null
      ) {
        if (!d.moved && Math.hypot(x - d.originX, y - d.originY) < 3) {
          return;
        }
        d.moved = true;
        const next = cloneProject(d.prev);
        const cue = (next.subtitles ?? []).find((s) => s.id === d.subtitleId);
        if (cue) {
          const snapped = snapT(t);
          if (d.mode === 'MoveSubtitle') {
            const dt = snapped - snapT(d.originT);
            cue.start = Math.max(0, d.originStart + dt);
          } else if (d.mode === 'TrimSubtitleLeft') {
            const origEnd = d.originStart + d.startDur;
            const nextStart = Math.max(0, Math.min(origEnd - 0.25, snapped));
            cue.start = nextStart;
            cue.dur = Math.max(0.25, origEnd - nextStart);
          } else {
            const nextEnd = Math.max(d.originStart + 0.25, snapped);
            cue.dur = Math.max(0.25, nextEnd - d.originStart);
          }
          d.changed = true;
          onReplaceProject(next, false);
        }
      } else if (d.mode === 'MoveConnected' && d.clipId !== null) {
        if (!d.moved && Math.hypot(x - d.originX, y - d.originY) < 4) {
          return;
        }
        const dt = t - d.originT;
        const desiredPrimary = snapT(d.originStart + dt);
        const snappedDt = desiredPrimary - d.originStart;
        const rawLane = laneAtY(y, d.maxAbove, d.maxBelow, Boolean(d.hasSubLane));
        const isUpper = d.originLane > 0;
        const targetMainLane = isUpper ? Math.max(1, rawLane) : Math.min(-1, rawLane);
        const laneDelta = targetMainLane - d.originLane;

        if (Math.abs(snappedDt) > 1e-6 || laneDelta !== 0) {
          d.moved = true;
          d.changed = true;
        }

        const next = cloneProject(d.prev);
        const moveIds = new Set(
          d.initialSelection.length > 0 ? d.initialSelection : [d.clipId],
        );
        for (const c of next.connected) {
          if (!moveIds.has(c.id)) continue;
          const origC = d.prev.connected.find((oc) => oc.id === c.id);
          if (!origC) continue;
          c.start = Math.max(0, origC.start + snappedDt);
          const sameSide = (origC.lane > 0 && isUpper) || (origC.lane < 0 && !isUpper);
          if (sameSide) {
            const wantedLane =
              origC.lane > 0
                ? Math.max(1, origC.lane + laneDelta)
                : Math.min(-1, origC.lane + laneDelta);
            c.lane = freeLane(
              next,
              c.start,
              c.dur,
              origC.lane > 0 ? 1 : -1,
              origC.lane < 0,
              wantedLane,
              moveIds,
            );
          }
          reanchorConnectedClip(next, c);
        }
        relayout(next);
        onReplaceProject(next, false);
      } else if (d.mode === 'MovePrimary' && d.clipId !== null) {
        if (!d.moved && Math.hypot(x - d.originX, y - d.originY) < 5) {
          return;
        }
        d.moved = true;
        const rawLane = laneAtY(y, d.maxAbove, d.maxBelow, Boolean(d.hasSubLane));
        const next = cloneProject(d.prev);
        if (rawLane >= 1) {
          if (next.primary.length > 1) {
            const targetStart = Math.max(0, snapT(d.originStart + (t - d.originT)));
            const lifted = liftPrimaryToConnected(next, d.clipId, targetStart, rawLane);
            d.blockedLift = !lifted;
            d.changed = lifted;
            if (lifted) onReplaceProject(next, false);
          } else {
            d.blockedLift = true;
            d.changed = false;
            onReplaceProject(next, false);
          }
        } else {
          d.blockedLift = false;
          if (next.primary.length > 1) {
            reorderPrimaryClip(next, d.clipId, Math.max(0, t));
            d.changed = true;
            onReplaceProject(next, false);
          }
        }
      } else if (d.mode === 'ResizeTransition' && d.clipId !== null) {
        d.moved = true;
        const edgeSign = d.originEdge ?? 1;
        const delta = (t - d.originT) * 2 * edgeSign;
        const want = (d.originTransDur ?? 1.0) + delta;
        const next = cloneProject(d.prev);
        const applied = setClipTransitionDuration(next, d.clipId, want);
        onReplaceProject(next, false);
        setResizeTooltip({
          x: Math.max(16, Math.min(rect.width - 54, x)),
          y: Math.max(RULER_H + 6, y - 24),
          text: `${applied.toFixed(1).replace('.', ',')} s`,
        });
      } else if ((d.mode === 'TrimLeft' || d.mode === 'TrimRight') && d.clipId !== null) {
        d.moved = true;
        const snapped = snapT(t);
        const orig = findClip(d.prev, d.clipId);
        const edge0 = orig ? orig.start : d.originStart;
        const nextEdge = orig ? clipEnd(orig) : d.originStart;
        const left = d.mode === 'TrimLeft';
        const delta = left ? snapped - edge0 : snapped - nextEdge;
        applyTrim(d.prev, d.clipId, left, delta);
      } else if ((d.mode === 'FadeIn' || d.mode === 'FadeOut') && d.clipId !== null) {
        d.moved = true;
        const orig = findClip(d.prev, d.clipId);
        if (orig) {
          const maxFade = Math.max(0.05, orig.dur * 0.48);
          const rawFade =
            d.mode === 'FadeIn' ? t - orig.start : clipEnd(orig) - t;
          const nextFade = rawFade < 0.04 ? 0 : Math.min(maxFade, rawFade);
          const next = cloneProject(d.prev);
          const c = findClip(next, d.clipId);
          if (c) {
            if (d.mode === 'FadeIn') c.fadeIn = nextFade;
            else c.fadeOut = nextFade;
          }
          onReplaceProject(next, false);
          setResizeTooltip({
            x: Math.max(16, Math.min(rect.width - 70, x)),
            y: Math.max(RULER_H + 6, y - 24),
            text: `${d.mode === 'FadeIn' ? 'Fade In' : 'Fade Out'}: ${nextFade.toFixed(2)} s`,
          });
        }
      } else if (d.mode === 'VolumeBar' && d.clipId !== null) {
        d.moved = true;
        const origVol = d.originVol ?? 1.0;
        const vTop = d.volTop ?? d.originY - 16;
        const vBot = d.volBottom ?? d.originY + 16;
        const vSpan = Math.max(6, vBot - vTop);
        let rawVol: number;
        if (e.shiftKey) {
          const dy = d.originY - y;
          rawVol = origVol + (dy / vSpan) * 0.5;
        } else {
          const frac = (vBot - y) / vSpan;
          rawVol = frac * 2.0;
        }
        rawVol = Math.max(0, Math.min(2, rawVol));
        const nextVol = !e.shiftKey && Math.abs(rawVol - 1.0) < 0.035 ? 1.0 : Number(rawVol.toFixed(3));
        const next = cloneProject(d.prev);
        const c = findClip(next, d.clipId);
        if (c) {
          c.volume = nextVol;
          if (c.keyframes?.volume?.length) {
            const dv = nextVol - origVol;
            for (const kf of c.keyframes.volume) {
              kf.value = Math.max(0, Math.min(2, Number((kf.value + dv).toFixed(3))));
            }
          }
        }
        onReplaceProject(next, false);
        setResizeTooltip({
          x: Math.max(16, Math.min(rect.width - 115, x)),
          y: Math.max(RULER_H + 6, y - 24),
          text: `Volumen: ${formatVolumeDb(nextVol)}`,
        });
      } else if (d.mode === 'Slip' && d.clipId !== null) {
        d.moved = true;
        const dt = t - d.originT;
        const next = cloneProject(d.prev);
        const c = findClip(next, d.clipId);
        if (c) {
          c.srcIn = Math.max(0, d.startSrc + dt);
        }
        onReplaceProject(next, false);
      }
    };

    const onUp = () => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      setResizeTooltip(null);
      if (d.mode === 'MarqueeSelect') {
        setMarqueeRect(null);
        if (!d.moved) {
          if (!d.additive) onSetSelection([]);
          onSetPlayhead(Math.max(0, Math.min(projectDuration(project), snapT(d.originT))));
        }
        return;
      }
      if (d.mode === 'MovePrimary') {
        if (!d.moved) {
          onSetPlayhead(Math.max(0, Math.min(projectDuration(project), snapT(d.originT))));
          return;
        }
        if (d.blockedLift) {
          onToast('Añade primero un vídeo u otro clip en V1 para superponer encima');
          return;
        }
        if (d.changed) {
          onReplaceProject(project, true, d.prev);
        }
        return;
      }
      if (
        d.moved &&
        ((d.mode === 'MoveConnected' && d.changed) ||
          (d.mode === 'MoveSubtitle' && d.changed) ||
          (d.mode === 'TrimSubtitleLeft' && d.changed) ||
          (d.mode === 'TrimSubtitleRight' && d.changed) ||
          d.mode === 'TrimLeft' ||
          d.mode === 'TrimRight' ||
          d.mode === 'ResizeTransition' ||
          d.mode === 'FadeIn' ||
          d.mode === 'FadeOut' ||
          d.mode === 'VolumeBar' ||
          d.mode === 'Slip')
      ) {
        onReplaceProject(project, true, d.prev);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [
    tool,
    hitTest,
    tOf,
    xOf,
    zoom,
    project,
    hoverVolumeId,
    snapT,
    applyTrim,
    onSetScroll,
    onSetPlayhead,
    onSetSelection,
    onReplaceProject,
  ]);

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const anchor = tOf(x);
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nz = Math.max(0.05, Math.min(400, zoom * factor));
      onSetZoom(nz);
      onSetScroll(Math.max(0, anchor - x / nz));
    } else {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      onSetScroll(Math.max(0, scroll + delta / zoom));
    }
  };

  return (
    <div
      className="w-full shrink-0 flex flex-col border-t select-none"
      style={{ height, backgroundColor: THEME.PANEL, borderColor: THEME.BORDER }}
    >
      {/* Timeline header */}
      <div
        className="h-[28px] shrink-0 flex items-center justify-between px-2 border-b"
        style={{ backgroundColor: THEME.TOOLBAR, borderColor: THEME.BORDER }}
      >
        <div className="flex items-center gap-1">
          {TOOLS.map((t) => {
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                title={t.name}
                onClick={() => onSelectTool(t.id)}
                className="w-[24px] h-[20px] rounded-[4px] flex items-center justify-center text-[12px] cursor-default"
                style={{
                  backgroundColor: active ? THEME.ACCENT_DIM : 'transparent',
                  color: active ? '#ffffff' : THEME.TEXT_DIM,
                }}
              >
                {t.glyph}
              </button>
            );
          })}
          <div className="w-px h-[16px] mx-1" style={{ backgroundColor: THEME.HAIRLINE }} />
          <button
            type="button"
            title="Ajuste magnético (N)"
            onClick={onToggleSnapping}
            className="w-[22px] h-[20px] rounded-[4px] flex items-center justify-center text-[11px] cursor-default"
            style={{
              backgroundColor: snapping ? THEME.ACCENT_DIM : 'transparent',
              color: snapping ? '#ffffff' : THEME.TEXT_FAINT,
            }}
          >
            N
          </button>
          <button
            type="button"
            title="Exploración / Skimming (S)"
            onClick={onToggleSkimming}
            className="w-[22px] h-[20px] rounded-[4px] flex items-center justify-center text-[11px] cursor-default"
            style={{
              backgroundColor: skimming ? THEME.ACCENT_DIM : 'transparent',
              color: skimming ? '#ffffff' : THEME.TEXT_FAINT,
            }}
          >
            S
          </button>
          <div className="w-px h-[16px] mx-1" style={{ backgroundColor: THEME.HAIRLINE }} />
          <span className="text-[10px]" style={{ color: THEME.TEXT_FAINT }}>
            {allClips(project).length} clips · {project.markers.length} marcadores
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={
              Math.round(
                (Math.log(Math.max(0.05, Math.min(240, zoom)) / 0.05) / Math.log(240 / 0.05)) * 200,
              ) / 2
            }
            onChange={(e) => {
              const frac = parseFloat(e.target.value) / 100;
              onSetZoom(0.05 * Math.pow(240 / 0.05, frac));
            }}
            className="w-28"
          />
          <button
            type="button"
            onClick={() => onSetZoom(Math.max(0.05, zoom / 1.25))}
            className="w-5 h-5 rounded-[3px] border text-[11px] flex items-center justify-center cursor-default hover:brightness-110"
            style={{
              backgroundColor: THEME.SURFACE,
              borderColor: THEME.SURFACE_BORDER,
              color: THEME.TEXT,
            }}
          >
            −
          </button>
          <button
            type="button"
            onClick={() => onSetZoom(Math.min(400, zoom * 1.25))}
            className="w-5 h-5 rounded-[3px] border text-[11px] flex items-center justify-center cursor-default hover:brightness-110"
            style={{
              backgroundColor: THEME.SURFACE,
              borderColor: THEME.SURFACE_BORDER,
              color: THEME.TEXT,
            }}
          >
            +
          </button>
          <button
            type="button"
            title="Ajustar línea de tiempo (Shift+Z)"
            onClick={() => onFitTimeline(wrapRef.current?.clientWidth || 1000)}
            className="px-2 h-5 rounded-[3px] border text-[11px] flex items-center justify-center cursor-default hover:brightness-110"
            style={{
              backgroundColor: THEME.SURFACE,
              borderColor: THEME.SURFACE_BORDER,
              color: THEME.TEXT,
            }}
          >
            Ajustar
          </button>
        </div>
      </div>

      {/* Timeline canvas body (with drag-and-drop target) */}
      <div
        ref={wrapRef}
        onDragOver={(e) => {
          const isShader =
            Boolean(draggingShader) ||
            e.dataTransfer.types.includes('application/x-fdpro-shader-id');
          const isTitle =
            Boolean(draggingTitle) ||
            e.dataTransfer.types.includes('application/x-fdpro-title-id');
          const isSound =
            Boolean(draggingSound) ||
            e.dataTransfer.types.includes('application/x-fdpro-sound-id');
          const hasMedia =
            Boolean(draggingMedia) ||
            e.dataTransfer.types.includes('application/x-fdpro-media-id') ||
            e.dataTransfer.types.includes('Files');
          if (!isShader && !isTitle && !isSound && !hasMedia) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          const rect = wrapRef.current?.getBoundingClientRect();
          if (!rect) return;
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const rawT = Math.max(0, tOf(x));

          const { maxAbove, maxBelow, hasSubLane } = computeLaneBounds(project);
          const rawLane = laneAtY(y, maxAbove, maxBelow, hasSubLane);

          if (isTitle) {
            const { t: previewT, lane } = resolveTitleDropTarget(project, rawT, rawLane, snapT);
            setDropPreview({
              t: previewT,
              lane,
              dur: draggingTitle?.defaultDuration ?? 4.5,
              label: `T  ${draggingTitle?.name ?? 'Título'}`,
            });
            return;
          }

          if (isSound) {
            const { t: previewT, lane } = resolveMediaDropTarget(
              project,
              rawT,
              rawLane < 0 ? rawLane : -1,
              true,
              snapT,
            );
            setDropPreview({
              t: previewT,
              lane,
              dur: draggingSound?.duration ?? 4,
              label: `♪ ${draggingSound?.name ?? 'Audio'}`,
            });
            return;
          }

          if (isShader) {
            if (draggingShader?.kind === 'transition') {
              const cuts = cutPoints(project);
              let bestCut = cuts[0] ?? Math.max(0, projectDuration(project) * 0.5);
              let bd = Infinity;
              for (const cut of cuts) {
                const d = Math.abs(cut - rawT);
                if (d < bd) {
                  bd = d;
                  bestCut = cut;
                }
              }
              setDropPreview({
                t: Math.max(0, bestCut - DEFAULT_TRANSITION_SECONDS * 0.5),
                lane: 0,
                dur: DEFAULT_TRANSITION_SECONDS,
                label: `◧ ${draggingShader.name}`,
              });
            } else {
              const hit = y >= RULER_H ? hitTest(x, y, rect.width) : null;
              const target =
                (hit ? findClip(project, hit.id) : undefined) ?? clipAt(project, rawT);
              if (target) {
                setDropPreview({
                  t: target.start,
                  lane: target.lane,
                  dur: target.dur,
                  label: `+ ${draggingShader?.name ?? 'Efecto GPU'}`,
                });
              } else {
                setDropPreview(null);
              }
            }
            return;
          }

          const isAudio = draggingMedia ? isAudioOnly(draggingMedia) : false;
          const hit = y >= RULER_H ? hitTest(x, y, rect.width) : null;
          const hitClip = hit ? findClip(project, hit.id) : undefined;
          if (!isAudio && hitClip && hitClip.kind.type === 'placeholder') {
            setDropPreview({
              t: hitClip.start,
              lane: hitClip.lane,
              dur: hitClip.dur,
              label: `⬚ Reemplazar: ${draggingMedia?.name ?? 'archivo'}`,
              isReplaceTarget: true,
            });
            return;
          }

          const dur = draggingMedia ? draggingMedia.duration : 5;
          const { t: previewT, lane } = resolveMediaDropTarget(
            project,
            rawT,
            rawLane,
            isAudio,
            snapT,
          );
          setDropPreview({
            t: previewT,
            lane,
            dur,
            label: draggingMedia?.name || 'Soltar en línea de tiempo',
          });
        }}
        onDragLeave={(e) => {
          const rel = e.relatedTarget as Node | null;
          if (!rel || !wrapRef.current?.contains(rel)) {
            setDropPreview(null);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          const rect = wrapRef.current?.getBoundingClientRect();
          const x = rect ? e.clientX - rect.left : 0;
          const y = rect ? e.clientY - rect.top : 0;
          const rawT = Math.max(0, tOf(x));
          const { maxAbove, maxBelow, hasSubLane } = computeLaneBounds(project);
          const rawLane = laneAtY(y, maxAbove, maxBelow, hasSubLane);
          const titleId =
            e.dataTransfer.getData('application/x-fdpro-title-id') ||
            (e.dataTransfer.files.length === 0 ? draggingTitle?.id ?? '' : '');
          const soundId =
            e.dataTransfer.getData('application/x-fdpro-sound-id') ||
            (e.dataTransfer.files.length === 0 ? draggingSound?.id ?? '' : '');
          const shaderId =
            e.dataTransfer.getData('application/x-fdpro-shader-id') ||
            (e.dataTransfer.files.length === 0 ? draggingShader?.id ?? '' : '');
          setDropPreview(null);
          onClearDragMedia?.();
          onClearDragShader?.();
          onClearDragTitle?.();
          onClearDragSound?.();

          if (titleId && TITLE_TEMPLATES_BY_ID.has(titleId)) {
            const { t, lane } = resolveTitleDropTarget(project, rawT, rawLane, snapT);
            onDropTitleAt?.(titleId, t, lane);
            return;
          }

          if (soundId && SOUND_PRESETS_BY_ID.has(soundId)) {
            const { t, lane } = resolveMediaDropTarget(
              project,
              rawT,
              rawLane < 0 ? rawLane : -1,
              true,
              snapT,
            );
            onDropSoundAt?.(soundId, t, lane);
            return;
          }

          if (shaderId && PACKAGES_BY_ID.has(shaderId)) {
            const hit = rect && y >= RULER_H ? hitTest(x, y, rect.width) : null;
            onDropShaderAt?.(shaderId, rawT, hit?.id ?? null);
            return;
          }

          const hit = rect && y >= RULER_H ? hitTest(x, y, rect.width) : null;
          const hitClip = hit ? findClip(project, hit.id) : undefined;

          const rawId =
            e.dataTransfer.getData('application/x-fdpro-media-id') ||
            e.dataTransfer.getData('text/plain');
          const parsedId = rawId ? Number(rawId) : NaN;
          if (Number.isFinite(parsedId) && parsedId > 0) {
            const draggedItem = mediaMap.get(parsedId) ?? draggingMedia ?? undefined;
            const isAudio = draggedItem ? isAudioOnly(draggedItem) : false;
            if (!isAudio && hitClip && hitClip.kind.type === 'placeholder' && onReplacePlaceholderWithMedia) {
              onReplacePlaceholderWithMedia(hitClip.id, parsedId);
              return;
            }
            const { t, lane } = resolveMediaDropTarget(project, rawT, rawLane, isAudio, snapT);
            onDropMediaAt?.(parsedId, t, lane);
            return;
          }
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            const files = Array.from(e.dataTransfer.files);
            const firstAudio = files.length > 0 && files[0].type.startsWith('audio/');
            if (!firstAudio && hitClip && hitClip.kind.type === 'placeholder' && onReplacePlaceholderWithFiles) {
              onReplacePlaceholderWithFiles(hitClip.id, files);
              return;
            }
            const { t, lane } = resolveMediaDropTarget(project, rawT, rawLane, firstAudio, snapT);
            onDropExternalFiles?.(files, t, lane);
          }
        }}
        className="flex-1 min-h-0 relative overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onContextMenu={(e) => {
            e.preventDefault();
            const canvas = canvasRef.current;
            if (!canvas) return;
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const t = Math.max(0, tOf(x));
            const hit = y >= RULER_H ? hitTest(x, y, rect.width) : null;
            if (hit && !selection.includes(hit.id)) {
              onSetSelection([hit.id]);
            }
            onContextMenuClip?.({
              x: e.clientX,
              y: e.clientY,
              time: t,
              clipId: hit?.id ?? null,
            });
          }}
          onMouseLeave={() => {
            setHoverPos(null);
            setHoverVolumeId(null);
          }}
          onWheel={handleWheel}
          style={{ cursor: cursorStyle }}
          className="w-full h-full block"
        />
        {resizeTooltip && (
          <div
            className="pointer-events-none absolute z-20 px-1.5 py-0.5 rounded-[3px] border text-[10px] font-mono shadow-md"
            style={{
              left: resizeTooltip.x,
              top: resizeTooltip.y,
              backgroundColor: 'rgba(18,18,22,0.92)',
              borderColor: THEME.ACCENT,
              color: '#ffffff',
            }}
          >
            {resizeTooltip.text}
          </div>
        )}
      </div>
    </div>
  );
};
