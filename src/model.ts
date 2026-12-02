// Editing model: magnetic primary storyline + connected clips (ported from app/src/model.rs)

import type { AppliedLayer, EffectPackage, TransitionConfig } from './types/effects';
import type { ClipLutSpec } from './utils/lutParser';
import { buildDefaultParams, type CurvePoint } from './utils/sampleMedia';

export type Id = number;

export const DEFAULT_TRANSITION_SECONDS = 2.0;
export const MIN_TRANSITION_FRAMES = 3;

export type GenKind = 'Bars' | 'Gradient' | 'Countdown' | 'Grid' | 'Noise';

export const GEN_KINDS: GenKind[] = ['Bars', 'Gradient', 'Countdown', 'Grid', 'Noise'];

export function genKindName(g: GenKind): string {
  switch (g) {
    case 'Bars':
      return 'Barras de color';
    case 'Gradient':
      return 'Degradado';
    case 'Countdown':
      return 'Cuenta atrás';
    case 'Grid':
      return 'Cuadrícula';
    case 'Noise':
      return 'Ruido';
  }
}

export type Align = 'Left' | 'Center' | 'Right';

export type TitlePresetKind =
  | 'basic'
  | 'cinematic'
  | 'lowerThird'
  | 'credits'
  | 'callout'
  | 'typewriter'
  | 'neon'
  | 'glitch'
  | 'socialHandle'
  | 'socialSubscribe';

export type TitleAnimIn =
  | 'none'
  | 'fade'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'scaleZoom'
  | 'trackingExpand'
  | 'typewriter'
  | 'glitchIn'
  | 'popBounce';

export type TitleAnimOut =
  | 'none'
  | 'fade'
  | 'slideUp'
  | 'slideDown'
  | 'slideLeft'
  | 'slideRight'
  | 'scaleOut'
  | 'trackingCollapse'
  | 'glitchOut';

export type TitleSocialPlatform = 'youtube' | 'instagram' | 'tiktok' | 'x';

export interface TitleSpec {
  text: string;
  subtitle?: string;
  templateId?: string;
  presetKind?: TitlePresetKind;
  size: number;
  color: [number, number, number];
  accentColor?: [number, number, number];
  align: Align;
  x?: number;
  y: number;
  shadow: boolean;
  fontFamily?: string;
  fontWeight?: number;
  lineHeight?: number;
  letterSpacing?: number;
  strokeWidth?: number;
  strokeColor?: [number, number, number];
  bgEnabled?: boolean;
  bgColor?: [number, number, number];
  bgOpacity?: number;
  bgRadius?: number;
  bgPaddingX?: number;
  bgPaddingY?: number;
  animIn?: TitleAnimIn;
  animOut?: TitleAnimOut;
  animInDur?: number;
  animOutDur?: number;
  trackingAnim?: number;
  calloutTargetX?: number;
  calloutTargetY?: number;
  socialPlatform?: TitleSocialPlatform;
}

export function defaultTitleSpec(overrides?: Partial<TitleSpec>): TitleSpec {
  return {
    text: 'Título',
    subtitle: '',
    presetKind: 'basic',
    size: 96,
    color: [255, 255, 255],
    accentColor: [61, 139, 240],
    align: 'Center',
    y: 0.5,
    shadow: true,
    fontFamily: '"Segoe UI", system-ui, sans-serif',
    fontWeight: 600,
    lineHeight: 1.24,
    letterSpacing: 0,
    strokeWidth: 0,
    strokeColor: [0, 0, 0],
    bgEnabled: false,
    bgColor: [14, 16, 22],
    bgOpacity: 0.78,
    bgRadius: 12,
    bgPaddingX: 28,
    bgPaddingY: 14,
    animIn: 'fade',
    animOut: 'fade',
    animInDur: 0.5,
    animOutDur: 0.45,
    trackingAnim: 0,
    calloutTargetX: 0.34,
    calloutTargetY: 0.62,
    socialPlatform: 'youtube',
    ...overrides,
  };
}

export interface PlaceholderSpec {
  slotIndex: number;
  label: string;
  hint?: string;
  accentHex?: string;
  templateId?: string;
}

export type SafeZoneGuide = 'none' | 'instagram-reels' | 'tiktok' | 'youtube';

export type SubtitleStylePresetId =
  | 'hormozi'
  | 'tiktok-pill'
  | 'karaoke-neon'
  | 'cine-clean'
  | 'youtube-contrast'
  | 'minimal';

export interface SubtitleCue {
  id: Id;
  start: number;
  dur: number;
  text: string;
}

export interface SubtitleTrackStyle {
  enabled: boolean;
  presetId: SubtitleStylePresetId;
  fontFamily: string;
  fontSize: number;
  y: number;
  uppercase: boolean;
  color: [number, number, number];
  highlightColor: [number, number, number];
  strokeColor: [number, number, number];
  strokeWidth: number;
  bgColor: [number, number, number];
  bgOpacity: number;
  wordHighlight: boolean;
  wordsPerCue: number;
}

export type ClipKind =
  | { type: 'media'; mediaId: Id }
  | { type: 'generator'; gen: GenKind }
  | { type: 'title'; spec: TitleSpec }
  | { type: 'placeholder'; spec: PlaceholderSpec }
  | { type: 'compound'; primary: Clip[]; connected: Clip[]; baseDur: number };

export interface ClipTransform {
  x: number;
  y: number;
  scale: number;
  scaleX?: number;
  scaleY?: number;
  rotation: number;
}

export interface ClipCrop {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ColorWheelVal {
  x: number;
  y: number;
  m: number;
}

export interface ColorCurvesSpec {
  luma?: CurvePoint[];
  red?: CurvePoint[];
  green?: CurvePoint[];
  blue?: CurvePoint[];
}

export interface ClipColor {
  brightness: number; // 100 = normal (%)
  contrast: number;   // 100 = normal (%)
  saturation: number; // 100 = normal (%)
  hue?: number;       // degrees (-180..180)
  exposure?: number;  // EV stops (-2..2)
  temperature?: number; // -100 (cool) .. 100 (warm)
  tint?: number;      // -100 (green) .. 100 (magenta)
  shadows?: ColorWheelVal;
  midtones?: ColorWheelVal;
  highlights?: ColorWheelVal;
  curves?: ColorCurvesSpec;
  lut?: ClipLutSpec;
  autoEnhanced?: boolean;
  preset?: string;
}

export type KeyframeEasing = 'linear' | 'easeInOut' | 'easeIn' | 'easeOut';

export interface Keyframe {
  time: number;
  value: number;
  easing?: KeyframeEasing;
}

export interface ClipKeyframes {
  x?: Keyframe[];
  y?: Keyframe[];
  scale?: Keyframe[];
  scaleX?: Keyframe[];
  scaleY?: Keyframe[];
  rotation?: Keyframe[];
  cropLeft?: Keyframe[];
  cropRight?: Keyframe[];
  cropTop?: Keyframe[];
  cropBottom?: Keyframe[];
  brightness?: Keyframe[];
  contrast?: Keyframe[];
  saturation?: Keyframe[];
  hue?: Keyframe[];
  exposure?: Keyframe[];
  temperature?: Keyframe[];
  tint?: Keyframe[];
  volume?: Keyframe[];
  gpuParams?: Record<string, Keyframe[]>;
}

export interface KenBurnsSpec {
  enabled: boolean;
  startX: number;
  startY: number;
  startScale: number;
  endX: number;
  endY: number;
  endScale: number;
  easing?: 'linear' | 'easeInOut';
}

export interface Clip {
  id: Id;
  kind: ClipKind;
  /** 0 = primary storyline, >0 connected above (video), <0 connected below (audio). */
  lane: number;
  start: number;
  dur: number;
  srcIn: number;
  anchor: Id | null;
  offset: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  enabled: boolean;
  muted: boolean;
  /** Cross dissolve length (seconds) centred on this clip's head cut. */
  transitionIn: number;
  name: string;
  /** Retiming playback multiplier (default 1.0 = 100%). */
  speed?: number;
  /** Reverse playback flag. */
  reversed?: boolean;
  /** True after "Separar audio" has extracted audio into a connected clip. */
  audioDetached?: boolean;
  /** Viewer transform (position, scale, distort X/Y, rotation). */
  transform?: ClipTransform;
  /** Viewer edge crop ratios (0..0.45). */
  crop?: ClipCrop;
  /** Color & enhancement adjustments. */
  color?: ClipColor;
  /** Stacked Concat WebGL2 shader layers (effects & filters). */
  gpuLayers?: AppliedLayer[];
  /** Custom GPU transition configuration (when omitted and transitionIn > 0, classic Cross Dissolve is used). */
  transitionConfig?: Omit<TransitionConfig, 'progress'>;
  /** Per-property animation keyframes (times are clip-local in seconds). */
  keyframes?: ClipKeyframes;
  /** Final Cut Pro / iMovie style Ken Burns pan & zoom across clip duration. */
  kenBurns?: KenBurnsSpec;
  /** Freezes playback at `srcIn` with silent audio (Hold Frame / Fotograma congelado). */
  holdFrame?: boolean;
  /** Retiming frame interpolation quality (defaults to 'optical' GPU Optical Flow when slowed/reversed). */
  retimeQuality?: 'optical' | 'blend' | 'nearest';
}

export interface EventItem {
  id: string;
  name: string;
  mediaIds: Id[];
  projectIds: string[];
}

export interface Library {
  id: string;
  name: string;
  expanded: boolean;
  events: EventItem[];
}

export function todayEventName(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}-${mm}-${yy}`;
}

export interface Project {
  id?: string;
  eventId?: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  eventName?: string;
  startTimecodeSeconds?: number;
  dropFrame?: boolean;
  renderCodec?: string;
  colorSpace?: string;
  audioChannels?: string;
  audioSampleRate?: number;
  autoSettings?: boolean;
  templateId?: string;
  safeZone?: SafeZoneGuide;
  reframeGuides?: boolean;
  subtitles?: SubtitleCue[];
  subtitleStyle?: SubtitleTrackStyle;
  primary: Clip[];
  connected: Clip[];
  markers: number[];
  inPoint: number | null;
  outPoint: number | null;
  nextId: Id;
}

export function createSubtitleTrackStyle(
  presetId: SubtitleStylePresetId = 'hormozi',
): SubtitleTrackStyle {
  switch (presetId) {
    case 'tiktok-pill':
      return {
        enabled: true,
        presetId,
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: 64,
        y: 0.74,
        uppercase: false,
        color: [20, 22, 28],
        highlightColor: [255, 59, 92],
        strokeColor: [255, 255, 255],
        strokeWidth: 0,
        bgColor: [255, 255, 255],
        bgOpacity: 0.94,
        wordHighlight: true,
        wordsPerCue: 4,
      };
    case 'karaoke-neon':
      return {
        enabled: true,
        presetId,
        fontFamily: 'Impact, "Arial Black", sans-serif',
        fontSize: 70,
        y: 0.78,
        uppercase: true,
        color: [236, 248, 255],
        highlightColor: [56, 242, 175],
        strokeColor: [8, 12, 22],
        strokeWidth: 10,
        bgColor: [10, 14, 24],
        bgOpacity: 0.45,
        wordHighlight: true,
        wordsPerCue: 3,
      };
    case 'cine-clean':
      return {
        enabled: true,
        presetId,
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: 54,
        y: 0.87,
        uppercase: false,
        color: [252, 244, 224],
        highlightColor: [255, 214, 102],
        strokeColor: [0, 0, 0],
        strokeWidth: 6,
        bgColor: [0, 0, 0],
        bgOpacity: 0,
        wordHighlight: false,
        wordsPerCue: 7,
      };
    case 'youtube-contrast':
      return {
        enabled: true,
        presetId,
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: 62,
        y: 0.82,
        uppercase: false,
        color: [255, 255, 255],
        highlightColor: [255, 212, 59],
        strokeColor: [0, 0, 0],
        strokeWidth: 7,
        bgColor: [12, 12, 16],
        bgOpacity: 0.78,
        wordHighlight: true,
        wordsPerCue: 5,
      };
    case 'minimal':
      return {
        enabled: true,
        presetId,
        fontFamily: '"Segoe UI", system-ui, sans-serif',
        fontSize: 50,
        y: 0.86,
        uppercase: false,
        color: [245, 245, 248],
        highlightColor: [125, 211, 252],
        strokeColor: [0, 0, 0],
        strokeWidth: 4,
        bgColor: [18, 18, 22],
        bgOpacity: 0.35,
        wordHighlight: false,
        wordsPerCue: 6,
      };
    case 'hormozi':
    default:
      return {
        enabled: true,
        presetId: 'hormozi',
        fontFamily: 'Impact, "Arial Black", "Segoe UI", sans-serif',
        fontSize: 78,
        y: 0.75,
        uppercase: true,
        color: [255, 255, 255],
        highlightColor: [250, 224, 52],
        strokeColor: [0, 0, 0],
        strokeWidth: 12,
        bgColor: [0, 0, 0],
        bgOpacity: 0,
        wordHighlight: true,
        wordsPerCue: 3,
      };
  }
}

export function createEmptyProject(
  name = 'Proyecto sin título',
  overrides?: Partial<Project>,
): Project {
  return {
    name,
    width: 1920,
    height: 1080,
    fps: 30,
    eventName: 'Evento principal',
    startTimecodeSeconds: 0,
    dropFrame: false,
    renderCodec: 'H.264 (AVC)',
    colorSpace: 'sRGB / Rec. 709 (Estándar Windows)',
    audioChannels: 'Estéreo',
    audioSampleRate: 48000,
    autoSettings: false,
    subtitles: [],
    subtitleStyle: createSubtitleTrackStyle('hormozi'),
    primary: [],
    connected: [],
    markers: [],
    inPoint: null,
    outPoint: null,
    nextId: 1,
    ...overrides,
  };
}

export function cloneClipKind(kind: ClipKind): ClipKind {
  if (kind.type === 'title') {
    const s = kind.spec;
    return {
      type: 'title',
      spec: {
        ...s,
        color: [...s.color] as [number, number, number],
        accentColor: s.accentColor ? ([...s.accentColor] as [number, number, number]) : undefined,
        strokeColor: s.strokeColor ? ([...s.strokeColor] as [number, number, number]) : undefined,
        bgColor: s.bgColor ? ([...s.bgColor] as [number, number, number]) : undefined,
      },
    };
  }
  if (kind.type === 'placeholder') {
    return { type: 'placeholder', spec: { ...kind.spec } };
  }
  if (kind.type === 'compound') {
    return {
      type: 'compound',
      primary: kind.primary.map(cloneClip),
      connected: kind.connected.map(cloneClip),
      baseDur: kind.baseDur,
    };
  }
  return { ...kind };
}

function cloneKeyframeList(list: Keyframe[] | undefined): Keyframe[] | undefined {
  return list ? list.map((k) => ({ ...k })) : undefined;
}

export function cloneClipKeyframes(kf: ClipKeyframes | undefined): ClipKeyframes | undefined {
  if (!kf) return undefined;
  const out: ClipKeyframes = {};
  const scalarKeys = [
    'x',
    'y',
    'scale',
    'scaleX',
    'scaleY',
    'rotation',
    'cropLeft',
    'cropRight',
    'cropTop',
    'cropBottom',
    'brightness',
    'contrast',
    'saturation',
    'hue',
    'exposure',
    'temperature',
    'tint',
    'volume',
  ] as const;
  for (const k of scalarKeys) {
    if (kf[k]?.length) out[k] = cloneKeyframeList(kf[k]);
  }
  if (kf.gpuParams) {
    const gp: Record<string, Keyframe[]> = {};
    for (const [gk, arr] of Object.entries(kf.gpuParams)) {
      if (arr.length > 0) gp[gk] = arr.map((item) => ({ ...item }));
    }
    if (Object.keys(gp).length > 0) out.gpuParams = gp;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function cloneClipColor(col: ClipColor | undefined): ClipColor | undefined {
  if (!col) return undefined;
  return {
    ...col,
    shadows: col.shadows ? { ...col.shadows } : undefined,
    midtones: col.midtones ? { ...col.midtones } : undefined,
    highlights: col.highlights ? { ...col.highlights } : undefined,
    curves: col.curves
      ? {
          luma: col.curves.luma ? col.curves.luma.map((pt) => ({ ...pt })) : undefined,
          red: col.curves.red ? col.curves.red.map((pt) => ({ ...pt })) : undefined,
          green: col.curves.green ? col.curves.green.map((pt) => ({ ...pt })) : undefined,
          blue: col.curves.blue ? col.curves.blue.map((pt) => ({ ...pt })) : undefined,
        }
      : undefined,
    lut: col.lut ? { ...col.lut } : undefined,
  };
}

export function cloneClip(c: Clip): Clip {
  return {
    ...c,
    kind: cloneClipKind(c.kind),
    transform: c.transform ? { ...c.transform } : undefined,
    crop: c.crop ? { ...c.crop } : undefined,
    color: cloneClipColor(c.color),
    gpuLayers: c.gpuLayers
      ? c.gpuLayers.map((l) => ({ ...l, params: { ...l.params } }))
      : undefined,
    transitionConfig: c.transitionConfig
      ? { ...c.transitionConfig, params: { ...c.transitionConfig.params } }
      : undefined,
    keyframes: cloneClipKeyframes(c.keyframes),
    kenBurns: c.kenBurns ? { ...c.kenBurns } : undefined,
  };
}

export function cloneProject(p: Project): Project {
  return {
    ...p,
    subtitles: p.subtitles ? p.subtitles.map((s) => ({ ...s })) : [],
    subtitleStyle: p.subtitleStyle
      ? {
          ...p.subtitleStyle,
          color: [...p.subtitleStyle.color] as [number, number, number],
          highlightColor: [...p.subtitleStyle.highlightColor] as [number, number, number],
          strokeColor: [...p.subtitleStyle.strokeColor] as [number, number, number],
          bgColor: [...p.subtitleStyle.bgColor] as [number, number, number],
        }
      : createSubtitleTrackStyle('hormozi'),
    primary: p.primary.map(cloneClip),
    connected: p.connected.map(cloneClip),
    markers: [...p.markers],
  };
}

export function clipEnd(c: Clip): number {
  return c.start + c.dur;
}

export function clipContains(c: Clip, t: number): boolean {
  return t >= c.start - 1e-9 && t < clipEnd(c) - 1e-9;
}

export function primaryDuration(p: Project): number {
  if (p.primary.length === 0) return 0;
  return clipEnd(p.primary[p.primary.length - 1]);
}

export function projectDuration(p: Project): number {
  let maxEnd = primaryDuration(p);
  for (const c of p.connected) {
    maxEnd = Math.max(maxEnd, clipEnd(c));
  }
  if (p.subtitles && p.subtitleStyle?.enabled !== false) {
    for (const cue of p.subtitles) {
      maxEnd = Math.max(maxEnd, cue.start + cue.dur);
    }
  }
  return maxEnd;
}

export function frameDur(p: Project): number {
  return 1.0 / Math.max(p.fps, 1.0);
}

export function allocId(p: Project): Id {
  const id = p.nextId;
  p.nextId += 1;
  return id;
}

/** Magnetic layout: the spine is gapless and connected clips follow their anchor. */
export function relayout(p: Project): void {
  let t = 0;
  for (const c of p.primary) {
    c.start = t;
    t += c.dur;
  }
  const starts = new Map<Id, number>();
  for (const c of p.primary) {
    starts.set(c.id, c.start);
  }
  for (const c of p.connected) {
    if (c.anchor !== null) {
      const s = starts.get(c.anchor);
      if (s !== undefined) {
        c.start = s + c.offset;
      }
    }
  }
}

export function allClips(p: Project): Clip[] {
  return [...p.primary, ...p.connected];
}

export function findClip(p: Project, id: Id): Clip | undefined {
  return p.primary.find((c) => c.id === id) ?? p.connected.find((c) => c.id === id);
}

export function clipAt(p: Project, t: number): Clip | undefined {
  return p.primary.find((c) => clipContains(c, t));
}

export function cutPoints(p: Project): number[] {
  return p.primary
    .slice(1)
    .map((c) => c.start)
    .sort((a, b) => a - b);
}

export function appendClip(
  p: Project,
  kind: ClipKind,
  name: string,
  dur: number,
  volume = 1.0,
  lane = 0,
): Id {
  const id = allocId(p);
  p.primary.push({
    id,
    kind,
    lane,
    start: 0,
    dur,
    srcIn: 0,
    anchor: null,
    offset: 0,
    volume,
    fadeIn: 0,
    fadeOut: 0,
    enabled: true,
    muted: false,
    transitionIn: 0,
    name,
  });
  relayout(p);
  return id;
}

export function splitPrimaryAt(p: Project, t: number): Id | null {
  const f = frameDur(p);
  const qt = Math.round(t / f) * f;
  const idx = p.primary.findIndex(
    (c) => clipContains(c, qt) && qt - c.start >= f - 1e-9 && clipEnd(c) - qt >= f - 1e-9,
  );
  if (idx < 0) return null;

  const orig = p.primary[idx];
  const leftDur = qt - orig.start;
  const rightId = allocId(p);
  const splitKf = sliceClipKeyframesForSplit(orig.keyframes, leftDur, orig.dur - leftDur);
  const right: Clip = {
    ...orig,
    kind: cloneClipKind(orig.kind),
    id: rightId,
    srcIn: orig.srcIn + leftDur * (orig.speed ?? 1),
    dur: orig.dur - leftDur,
    transitionIn: 0,
    transitionConfig: undefined,
    gpuLayers: orig.gpuLayers
      ? orig.gpuLayers.map((l) => ({ ...l, params: { ...l.params } }))
      : undefined,
    keyframes: splitKf.right,
    kenBurns: orig.kenBurns ? { ...orig.kenBurns } : undefined,
  };
  orig.dur = leftDur;
  orig.keyframes = splitKf.left;
  p.primary.splice(idx + 1, 0, right);

  const extra: Clip[] = [];
  for (const c of p.connected) {
    if (clipContains(c, qt) && qt - c.start > f && clipEnd(c) - qt > f) {
      const d = qt - c.start;
      const connKf = sliceClipKeyframesForSplit(c.keyframes, d, c.dur - d);
      extra.push({
        ...c,
        kind: cloneClipKind(c.kind),
        id: allocId(p),
        offset: c.offset + d,
        srcIn: c.srcIn + d * (c.speed ?? 1),
        dur: c.dur - d,
        gpuLayers: c.gpuLayers
          ? c.gpuLayers.map((l) => ({ ...l, params: { ...l.params } }))
          : undefined,
        keyframes: connKf.right,
        kenBurns: c.kenBurns ? { ...c.kenBurns } : undefined,
      });
      c.dur = d;
      c.keyframes = connKf.left;
    }
  }
  p.connected.push(...extra);
  relayout(p);
  return rightId;
}

export function insertAt(p: Project, t: number, kind: ClipKind, name: string, dur: number, volume = 1.0): Id {
  splitPrimaryAt(p, t);
  const id = allocId(p);
  const clip: Clip = {
    id,
    kind,
    lane: 0,
    start: 0,
    dur,
    srcIn: 0,
    anchor: null,
    offset: 0,
    volume,
    fadeIn: 0,
    fadeOut: 0,
    enabled: true,
    muted: false,
    transitionIn: 0,
    name,
  };
  const idx = p.primary.findIndex((c) => c.start >= t - 1e-6);
  if (idx < 0) {
    p.primary.push(clip);
  } else {
    p.primary.splice(idx, 0, clip);
  }
  relayout(p);
  return id;
}

export function overwriteAt(p: Project, t: number, kind: ClipKind, name: string, dur: number, volume = 1.0): Id {
  splitPrimaryAt(p, t);
  splitPrimaryAt(p, t + dur);
  p.primary = p.primary.filter((c) => !(c.start >= t - 1e-6 && clipEnd(c) <= t + dur + 1e-6));
  return insertAt(p, t, kind, name, dur, volume);
}

export function nearestPrimaryClip(p: Project, t: number): Clip | undefined {
  const exact = clipAt(p, t);
  if (exact) return exact;
  if (p.primary.length === 0) return undefined;
  if (t <= p.primary[0].start) return p.primary[0];
  return p.primary[p.primary.length - 1];
}

export function reanchorConnectedClip(p: Project, c: Clip): void {
  const pa = nearestPrimaryClip(p, c.start);
  if (pa) {
    c.anchor = pa.id;
    c.offset = c.start - pa.start;
  } else {
    c.anchor = null;
    c.offset = 0;
  }
}

export function freeLane(
  p: Project,
  t: number,
  dur: number,
  base: number,
  audio: boolean,
  preferredLane?: number,
  ignoreIds?: Set<Id>,
): number {
  const isLaneFree = (lane: number) =>
    !p.connected.some(
      (c) =>
        (!ignoreIds || !ignoreIds.has(c.id)) &&
        c.lane === lane &&
        c.start < t + dur - 1e-6 &&
        clipEnd(c) > t + 1e-6,
    );

  const startLane =
    preferredLane !== undefined &&
    ((!audio && preferredLane >= 1) || (audio && preferredLane <= -1))
      ? preferredLane
      : base;

  for (let step = 0; step < 16; step++) {
    const lane = audio ? startLane - step : startLane + step;
    if (isLaneFree(lane)) return lane;
  }
  if (startLane !== base) {
    for (let step = 0; step < 16; step++) {
      const lane = audio ? base - step : base + step;
      if (isLaneFree(lane)) return lane;
    }
  }
  return startLane;
}

export function connectAt(
  p: Project,
  t: number,
  kind: ClipKind,
  name: string,
  dur: number,
  volume: number,
  audio: boolean,
  preferredLane?: number,
): Id | null {
  const anchorClip = nearestPrimaryClip(p, t);
  if (!anchorClip) return null;
  const safeT = Math.max(0, t);
  const lane = freeLane(p, safeT, dur, audio ? -1 : 1, audio, preferredLane);
  const id = allocId(p);
  p.connected.push({
    id,
    kind,
    lane,
    start: safeT,
    dur,
    srcIn: 0,
    anchor: anchorClip.id,
    offset: safeT - anchorClip.start,
    volume,
    fadeIn: 0,
    fadeOut: 0,
    enabled: true,
    muted: false,
    transitionIn: 0,
    name,
  });
  relayout(p);
  return id;
}

export function liftPrimaryToConnected(
  p: Project,
  clipId: Id,
  targetStart: number,
  preferredLane = 1,
): boolean {
  if (p.primary.length <= 1) return false;
  const idx = p.primary.findIndex((c) => c.id === clipId);
  if (idx < 0) return false;

  const [clip] = p.primary.splice(idx, 1);
  // Reset V1 transition on the lifted clip and any next clip that no longer has a previous cut
  clip.transitionIn = 0;
  clip.transitionConfig = undefined;
  if (p.primary[0]) {
    p.primary[0].transitionIn = 0;
    p.primary[0].transitionConfig = undefined;
  }

  // Re-layout remaining primary clips first so magnetic spine closes the gap
  relayout(p);

  // Re-anchor any connected clips that previously referenced the lifted primary clip
  for (const c of p.connected) {
    if (c.anchor === clip.id) {
      reanchorConnectedClip(p, c);
    }
  }

  const safeStart = Math.max(0, targetStart);
  clip.start = safeStart;
  clip.lane = freeLane(p, safeStart, clip.dur, 1, false, Math.max(1, preferredLane));
  reanchorConnectedClip(p, clip);
  p.connected.push(clip);
  relayout(p);
  return true;
}

export function reorderPrimaryClip(p: Project, clipId: Id, targetTime: number): boolean {
  if (p.primary.length <= 1) return false;
  const idx = p.primary.findIndex((c) => c.id === clipId);
  if (idx < 0) return false;
  const [clip] = p.primary.splice(idx, 1);

  let cursor = 0;
  let insertIdx = p.primary.length;
  for (let i = 0; i < p.primary.length; i++) {
    const mid = cursor + p.primary[i].dur * 0.5;
    if (targetTime < mid) {
      insertIdx = i;
      break;
    }
    cursor += p.primary[i].dur;
  }
  p.primary.splice(insertIdx, 0, clip);
  if (p.primary[0]) {
    p.primary[0].transitionIn = 0;
    p.primary[0].transitionConfig = undefined;
  }
  relayout(p);
  return true;
}

export function deleteClip(p: Project, id: Id): void {
  const inPrimary = p.primary.some((c) => c.id === id);
  if (inPrimary) {
    p.primary = p.primary.filter((c) => c.id !== id);
    p.connected = p.connected.filter((c) => c.anchor !== id);
  } else {
    p.connected = p.connected.filter((c) => c.id !== id);
  }
  relayout(p);
}

export function maxTransitionDuration(p: Project, clipId: Id): number {
  const idx = p.primary.findIndex((c) => c.id === clipId);
  if (idx <= 0) return 0;
  const f = frameDur(p);
  const room = Math.max(2.0 * Math.min(p.primary[idx - 1].dur, p.primary[idx].dur), f);
  return Math.max(0.1, Math.floor(room * 10 + 1e-6) / 10);
}

export function setClipTransitionDuration(p: Project, clipId: Id, seconds: number): number {
  const idx = p.primary.findIndex((c) => c.id === clipId);
  if (idx <= 0) return 0;
  const c = p.primary[idx];
  const f = frameDur(p);
  const rawRoom = Math.max(2.0 * Math.min(p.primary[idx - 1].dur, c.dur), f);
  const minDur = Math.min(0.1, rawRoom);
  const clamped = Math.max(minDur, Math.min(rawRoom, Math.round(seconds * 10) / 10));
  c.transitionIn = clamped;
  if (c.transitionConfig) {
    c.transitionConfig.duration = clamped;
  }
  return clamped;
}

export function addTransitionAt(p: Project, t: number, len = DEFAULT_TRANSITION_SECONDS): Id | null {
  const cuts = cutPoints(p);
  let bestCut: number | null = null;
  let bestDist = 1.0;
  for (const c of cuts) {
    const d = Math.abs(c - t);
    if (d < bestDist) {
      bestDist = d;
      bestCut = c;
    }
  }
  if (bestCut === null) return null;
  const idx = p.primary.findIndex((c) => Math.abs(c.start - bestCut!) < 1e-6);
  if (idx <= 0) return null;

  const prevDur = p.primary[idx - 1].dur;
  const thisDur = p.primary[idx].dur;
  const f = frameDur(p);
  const want = Math.round((len > 0 ? len : DEFAULT_TRANSITION_SECONDS) * 10) / 10;
  const room = Math.max(2.0 * Math.min(prevDur, thisDur), f);
  const floor = Math.min(MIN_TRANSITION_FRAMES * f, room);
  p.primary[idx].transitionIn = Math.max(Math.min(want, room), floor);
  return p.primary[idx].id;
}

export function addClipGpuLayer(p: Project, clipId: Id, pkg: EffectPackage): string | null {
  const c = findClip(p, clipId);
  if (!c) return null;
  if (!c.gpuLayers) c.gpuLayers = [];
  const uid = `${pkg.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  c.gpuLayers.push({
    uid,
    packageId: pkg.id,
    enabled: true,
    intensity: 100,
    params: buildDefaultParams(pkg),
  });
  return uid;
}

export function setClipTransitionAt(
  p: Project,
  t: number,
  pkg?: EffectPackage,
  len = DEFAULT_TRANSITION_SECONDS,
): Id | null {
  const tid = addTransitionAt(p, t, len);
  if (tid === null) return null;
  const c = findClip(p, tid);
  if (c) {
    c.transitionConfig = pkg
      ? {
          packageId: pkg.id,
          duration: c.transitionIn,
          params: buildDefaultParams(pkg),
        }
      : undefined;
  }
  return tid;
}

export function setClipSpeed(p: Project, id: Id, speed: number, mediaMaxDur?: number): void {
  const c = findClip(p, id);
  if (!c) return;
  const safeSpeed = Math.max(0.05, Math.min(20, speed));
  const oldSpeed = c.speed ?? 1;
  const oldDur = c.dur;
  const f = frameDur(p);
  let nextDur = Math.max(f, (c.dur * oldSpeed) / safeSpeed);
  if (mediaMaxDur !== undefined && Number.isFinite(mediaMaxDur) && c.kind.type === 'media') {
    const maxAtSpeed = Math.max(f, (mediaMaxDur - c.srcIn) / safeSpeed);
    nextDur = Math.min(nextDur, maxAtSpeed);
  }
  c.dur = nextDur;
  c.speed = safeSpeed;
  if (oldDur > 1e-4 && Math.abs(nextDur - oldDur) > 1e-4 && c.keyframes) {
    scaleClipKeyframes(c.keyframes, nextDur / oldDur, nextDur);
  }
  relayout(p);
}

export function setClipDuration(p: Project, id: Id, newDur: number, mediaMaxDur?: number): void {
  const c = findClip(p, id);
  if (!c) return;
  const f = frameDur(p);
  const spd = c.speed ?? 1;
  let clamped = Math.max(f, newDur);
  if (mediaMaxDur !== undefined && Number.isFinite(mediaMaxDur) && c.kind.type === 'media') {
    const maxDur = Math.max(f, (mediaMaxDur - c.srcIn) / spd);
    clamped = Math.min(clamped, maxDur);
  }
  c.dur = clamped;
  relayout(p);
}

export function toggleClipReverse(p: Project, id: Id): boolean {
  const c = findClip(p, id);
  if (!c) return false;
  c.reversed = !c.reversed;
  return Boolean(c.reversed);
}

export function detachClipAudio(p: Project, id: Id): Id | null {
  const c = findClip(p, id);
  if (!c || c.kind.type !== 'media' || c.audioDetached) return null;
  const lane = freeLane(p, c.start, c.dur, -1, true);
  const aid = allocId(p);
  p.connected.push({
    id: aid,
    kind: { type: 'media', mediaId: c.kind.mediaId },
    lane,
    start: c.start,
    dur: c.dur,
    srcIn: c.srcIn,
    anchor: c.lane === 0 ? c.id : c.anchor,
    offset: c.lane === 0 ? 0 : c.offset,
    volume: c.volume,
    fadeIn: c.fadeIn,
    fadeOut: c.fadeOut,
    enabled: c.enabled,
    muted: false,
    transitionIn: 0,
    name: `${c.name} (Audio)`,
    speed: c.speed,
    reversed: c.reversed,
    keyframes: c.keyframes?.volume?.length
      ? { volume: c.keyframes.volume.map((k) => ({ ...k })) }
      : undefined,
  });
  c.muted = true;
  c.audioDetached = true;
  relayout(p);
  return aid;
}

export function createCompoundClip(p: Project, ids: Id[], name: string): Id | null {
  const idSet = new Set(ids);
  const selectedPrimary = p.primary.filter((c) => idSet.has(c.id));
  const selectedConnected = p.connected.filter((c) => idSet.has(c.id));
  const all = [...selectedPrimary, ...selectedConnected];
  if (all.length === 0) return null;

  const minStart = all.reduce((acc, c) => Math.min(acc, c.start), Infinity);
  const maxEnd = all.reduce((acc, c) => Math.max(acc, clipEnd(c)), 0);
  const f = frameDur(p);
  const baseDur = Math.max(f, maxEnd - minStart);

  const innerPrimary = selectedPrimary.map((c) => {
    const copy = cloneClip(c);
    copy.start = Math.max(0, c.start - minStart);
    copy.lane = 0;
    copy.anchor = null;
    copy.offset = 0;
    return copy;
  });

  const innerConnected = selectedConnected.map((c) => {
    const copy = cloneClip(c);
    copy.start = Math.max(0, c.start - minStart);
    copy.anchor = null;
    copy.offset = 0;
    return copy;
  });

  const cid = allocId(p);
  const compoundKind: ClipKind = {
    type: 'compound',
    primary: innerPrimary,
    connected: innerConnected,
    baseDur,
  };

  if (selectedPrimary.length > 0) {
    const firstIdx = p.primary.findIndex((c) => idSet.has(c.id));
    const compound: Clip = {
      id: cid,
      kind: compoundKind,
      lane: 0,
      start: minStart,
      dur: baseDur,
      srcIn: 0,
      anchor: null,
      offset: 0,
      volume: 1.0,
      fadeIn: 0,
      fadeOut: 0,
      enabled: true,
      muted: false,
      transitionIn: 0,
      name: name || 'Clip compuesto',
      speed: 1,
    };
    p.primary = p.primary.filter((c) => !idSet.has(c.id));
    p.primary.splice(Math.max(0, firstIdx), 0, compound);
    p.connected = p.connected.filter(
      (c) => !idSet.has(c.id) && (c.anchor === null || !idSet.has(c.anchor)),
    );
  } else {
    const firstConn = selectedConnected[0];
    const compound: Clip = {
      id: cid,
      kind: compoundKind,
      lane: firstConn.lane,
      start: minStart,
      dur: baseDur,
      srcIn: 0,
      anchor: firstConn.anchor,
      offset: firstConn.offset,
      volume: 1.0,
      fadeIn: 0,
      fadeOut: 0,
      enabled: true,
      muted: false,
      transitionIn: 0,
      name: name || 'Clip compuesto',
      speed: 1,
    };
    p.connected = p.connected.filter((c) => !idSet.has(c.id));
    p.connected.push(compound);
  }

  relayout(p);
  return cid;
}

export function breakApartCompoundClip(p: Project, id: Id): Id[] {
  const primIdx = p.primary.findIndex((c) => c.id === id);
  const comp = primIdx >= 0 ? p.primary[primIdx] : p.connected.find((c) => c.id === id);
  if (!comp || comp.kind.type !== 'compound') return [];

  const innerP = comp.kind.primary;
  const innerC = comp.kind.connected;
  const restoredIds: Id[] = [];
  const baseStart = comp.start;

  if (primIdx >= 0) {
    const mappedPrimary: Clip[] = [];
    for (const ic of innerP) {
      const nid = allocId(p);
      restoredIds.push(nid);
      mappedPrimary.push({
        ...cloneClip(ic),
        id: nid,
        lane: 0,
        anchor: null,
        offset: 0,
      });
    }
    p.primary.splice(primIdx, 1, ...mappedPrimary);
    relayout(p);

    const anchorClip = mappedPrimary[0] ?? p.primary[0] ?? null;
    for (const ic of innerC) {
      const nid = allocId(p);
      restoredIds.push(nid);
      const absStart = baseStart + ic.start;
      p.connected.push({
        ...cloneClip(ic),
        id: nid,
        start: absStart,
        anchor: anchorClip ? anchorClip.id : null,
        offset: anchorClip ? absStart - anchorClip.start : 0,
      });
    }
  } else {
    p.connected = p.connected.filter((c) => c.id !== id);
    const allInner = [...innerP, ...innerC];
    for (const ic of allInner) {
      const nid = allocId(p);
      restoredIds.push(nid);
      const absStart = baseStart + ic.start;
      const lane = ic.lane === 0 ? comp.lane : ic.lane;
      p.connected.push({
        ...cloneClip(ic),
        id: nid,
        lane,
        start: absStart,
        anchor: comp.anchor,
        offset: comp.offset + ic.start,
      });
    }
  }

  relayout(p);
  return restoredIds;
}

export function duplicateClipInTimeline(p: Project, id: Id): Id | null {
  const primIdx = p.primary.findIndex((c) => c.id === id);
  if (primIdx >= 0) {
    const orig = p.primary[primIdx];
    const nid = allocId(p);
    const copy: Clip = {
      ...cloneClip(orig),
      id: nid,
      transitionIn: 0,
      transitionConfig: undefined,
      name: `${orig.name} (copia)`,
    };
    p.primary.splice(primIdx + 1, 0, copy);
    relayout(p);
    return nid;
  }
  const conn = p.connected.find((c) => c.id === id);
  if (conn) {
    const nid = allocId(p);
    const lane = freeLane(p, conn.start, conn.dur, conn.lane, conn.lane < 0);
    p.connected.push({
      ...cloneClip(conn),
      id: nid,
      lane,
      name: `${conn.name} (copia)`,
    });
    relayout(p);
    return nid;
  }
  return null;
}

export function markerToggle(p: Project, t: number): void {
  const f = frameDur(p);
  const idx = p.markers.findIndex((m) => Math.abs(m - t) < f);
  if (idx >= 0) {
    p.markers.splice(idx, 1);
  } else {
    p.markers.push(t);
  }
}

export function timecode(
  t: number,
  fps: number,
  offsetSeconds = 0,
  dropFrame = false,
): string {
  const clamped = Math.max(0, t + Math.max(0, offsetSeconds));
  const safeFps = Math.max(1, fps);
  const totalFrames = Math.round(clamped * safeFps);
  const fpsi = Math.round(safeFps);
  const frames = totalFrames % fpsi;
  const totalSecs = Math.floor(totalFrames / fpsi);
  const s = totalSecs % 60;
  const m = Math.floor(totalSecs / 60) % 60;
  const h = Math.floor(totalSecs / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  const sep = dropFrame ? ';' : ':';
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(frames)}`;
}

export function parseTimecode(tc: string, fps: number): number | null {
  const parts = tc.trim().split(/[:;]/).map((s) => parseInt(s, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  const [h, m, s, f] = parts;
  const safeFps = Math.max(1, Math.round(fps));
  return h * 3600 + m * 60 + s + Math.min(f, safeFps - 1) / Math.max(1, fps);
}

export function shortDur(t: number): string {
  if (t >= 3600) {
    const total = Math.floor(t);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  if (t >= 60) {
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s.toFixed(1).padStart(4, '0')}s`;
  }
  return `${t.toFixed(1)}s`;
}

export function replacePlaceholderWithMedia(
  p: Project,
  clipId: Id,
  replacement: { kind: ClipKind; name: string; duration?: number; isStill?: boolean },
): boolean {
  const c = findClip(p, clipId);
  if (!c || c.kind.type !== 'placeholder') return false;
  c.kind = cloneClipKind(replacement.kind);
  c.name = replacement.name;
  c.srcIn = 0;
  if (!replacement.isStill && replacement.duration && replacement.duration > 0.25 && replacement.duration < c.dur) {
    c.dur = Math.max(0.4, replacement.duration);
  }
  relayout(p);
  return true;
}

// ---- Hold Frame (Fotograma congelado), Quick Reframe (16:9 <-> 9:16), and Styled Subtitles ----

export function clipSourceTimeAt(c: Clip, t: number): number {
  if (c.holdFrame) return Math.max(0, c.srcIn);
  const local = Math.max(0, Math.min(c.dur, t - c.start));
  const spd = c.speed ?? 1;
  if (c.reversed) {
    return Math.max(0, c.srcIn + (c.dur - local) * spd);
  }
  return Math.max(0, c.srcIn + local * spd);
}

export function insertHoldFrameAt(
  p: Project,
  t: number,
  freezeDur = 2.0,
  preferredClipId?: Id,
): Id | null {
  const f = frameDur(p);
  const safeFreezeDur = Math.max(f * 3, Math.round(freezeDur * 100) / 100);
  const qt = Math.max(0, Math.round(t / f) * f);

  // Check if user targeted a connected visual clip above V1 (e.g. B-roll)
  const preferredConn =
    preferredClipId !== undefined
      ? p.connected.find((c) => c.id === preferredClipId && c.lane > 0 && clipContains(c, qt))
      : undefined;
  const primIdx = p.primary.findIndex((c) => clipContains(c, qt));

  if (preferredConn || (primIdx < 0 && p.connected.some((c) => c.lane > 0 && clipContains(c, qt)))) {
    const conn =
      preferredConn ??
      [...p.connected]
        .filter((c) => c.lane > 0 && c.enabled && clipContains(c, qt))
        .sort((a, b) => b.lane - a.lane)[0];
    if (conn) {
      const localT = Math.max(0, Math.min(conn.dur, qt - conn.start));
      const frozenSrcT = clipSourceTimeAt(conn, qt);
      const evalTr = evaluateClipTransform(conn, localT);
      const evalCr = evaluateClipCrop(conn, localT);
      const evalCol = evaluateClipColor(conn, localT);
      const evalGpu = evaluateClipGpuLayers(conn, localT);
      const cleanName = conn.name.replace(/\s*\(Congelado\)$/i, '');
      const holdId = allocId(p);
      const anchorClip = nearestPrimaryClip(p, qt);
      const lane = freeLane(p, qt, safeFreezeDur, conn.lane, false, conn.lane + 1);
      p.connected.push({
        id: holdId,
        kind: cloneClipKind(conn.kind),
        lane,
        start: qt,
        dur: safeFreezeDur,
        srcIn: frozenSrcT,
        anchor: anchorClip ? anchorClip.id : conn.anchor,
        offset: anchorClip ? qt - anchorClip.start : conn.offset + localT,
        volume: 0,
        fadeIn: 0,
        fadeOut: 0,
        enabled: true,
        muted: true,
        transitionIn: 0,
        name: `${cleanName} (Congelado)`,
        speed: 1,
        reversed: false,
        holdFrame: true,
        transform: { ...evalTr },
        crop: { ...evalCr },
        color: { ...evalCol, preset: conn.color?.preset, autoEnhanced: conn.color?.autoEnhanced },
        gpuLayers: evalGpu.length > 0 ? evalGpu.map((l) => ({ ...l, params: { ...l.params } })) : undefined,
      });
      relayout(p);
      return holdId;
    }
  }

  if (primIdx < 0) return null;
  const orig = p.primary[primIdx];
  if (orig.kind.type === 'placeholder' || orig.kind.type === 'title') {
    return null;
  }

  const localT = Math.max(0, Math.min(orig.dur, qt - orig.start));
  const frozenSrcT = clipSourceTimeAt(orig, qt);
  const evalTr = evaluateClipTransform(orig, localT);
  const evalCr = evaluateClipCrop(orig, localT);
  const evalCol = evaluateClipColor(orig, localT);
  const evalGpu = evaluateClipGpuLayers(orig, localT);
  const cleanName = orig.name.replace(/\s*\(Congelado\)$/i, '');

  const holdId = allocId(p);
  const holdClip: Clip = {
    id: holdId,
    kind: cloneClipKind(orig.kind),
    lane: 0,
    start: qt,
    dur: safeFreezeDur,
    srcIn: frozenSrcT,
    anchor: null,
    offset: 0,
    volume: 0,
    fadeIn: 0,
    fadeOut: 0,
    enabled: true,
    muted: true,
    transitionIn: 0,
    name: `${cleanName} (Congelado)`,
    speed: 1,
    reversed: false,
    holdFrame: true,
    transform: { ...evalTr },
    crop: { ...evalCr },
    color: orig.color
      ? { ...evalCol, preset: orig.color.preset, autoEnhanced: orig.color.autoEnhanced }
      : undefined,
    gpuLayers:
      evalGpu.length > 0
        ? evalGpu.map((l) => ({ ...l, params: { ...l.params } }))
        : undefined,
  };

  const atLeftEdge = localT < f - 1e-6;
  const atRightEdge = orig.dur - localT < f - 1e-6;

  if (!atLeftEdge && !atRightEdge) {
    const leftDur = localT;
    const rightDur = orig.dur - leftDur;
    const spd = orig.speed ?? 1;
    const rightId = allocId(p);
    const splitKf = sliceClipKeyframesForSplit(orig.keyframes, leftDur, rightDur);

    const origSrcIn = orig.srcIn;
    if (orig.reversed) {
      orig.srcIn = origSrcIn + rightDur * spd;
    }
    const rightSrcIn = orig.reversed ? origSrcIn : origSrcIn + leftDur * spd;

    const right: Clip = {
      ...cloneClip(orig),
      id: rightId,
      srcIn: rightSrcIn,
      dur: rightDur,
      transitionIn: 0,
      transitionConfig: undefined,
      keyframes: splitKf.right,
    };

    orig.dur = leftDur;
    orig.keyframes = splitKf.left;

    for (const cc of p.connected) {
      if (cc.anchor === orig.id && cc.offset >= leftDur - 1e-6) {
        cc.anchor = rightId;
        cc.offset = cc.offset - leftDur;
      }
    }

    p.primary.splice(primIdx + 1, 0, holdClip, right);
  } else if (atLeftEdge) {
    p.primary.splice(primIdx, 0, holdClip);
  } else {
    p.primary.splice(primIdx + 1, 0, holdClip);
  }

  relayout(p);
  return holdId;
}

export function reframeProjectAspect(p: Project): '16:9' | '9:16' {
  const currentlyHorizontal = p.width >= p.height;
  const target: '16:9' | '9:16' = currentlyHorizontal ? '9:16' : '16:9';
  if (target === '9:16') {
    const is4k = p.width >= 3840 || p.height >= 2160;
    p.width = is4k ? 2160 : 1080;
    p.height = is4k ? 3840 : 1920;
    if (!p.safeZone || p.safeZone === 'none' || p.safeZone === 'youtube') {
      p.safeZone = 'instagram-reels';
    }
  } else {
    const is4k = p.height >= 3840 || p.width >= 2160;
    p.width = is4k ? 3840 : 1920;
    p.height = is4k ? 2160 : 1080;
    if (p.safeZone === 'instagram-reels' || p.safeZone === 'tiktok') {
      p.safeZone = 'none';
    }
  }
  p.autoSettings = false;
  p.reframeGuides = true;
  return target;
}

export function computeClipCoverScale(
  clipW: number,
  clipH: number,
  projW: number,
  projH: number,
): number {
  const sw = Math.max(1, clipW);
  const sh = Math.max(1, clipH);
  const pw = Math.max(1, projW);
  const ph = Math.max(1, projH);
  const contain = Math.min(pw / sw, ph / sh);
  const cover = Math.max(pw / sw, ph / sh);
  return Math.max(1, Math.round((cover / Math.max(1e-5, contain)) * 1000) / 1000);
}

export function autoChunkScriptToSubtitles(
  script: string,
  startT: number,
  wordsPerCue = 3,
  wpm = 145,
  allocCueId: () => Id,
): SubtitleCue[] {
  const cleanWords = script
    .replace(/\r?\n+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleanWords.length === 0) return [];

  const chunkSize = Math.max(1, Math.min(12, Math.round(wordsPerCue)));
  const secPerWord = 60 / Math.max(60, Math.min(280, wpm));
  const cues: SubtitleCue[] = [];
  let cursor = Math.max(0, startT);

  for (let i = 0; i < cleanWords.length; i += chunkSize) {
    const slice = cleanWords.slice(i, i + chunkSize);
    const text = slice.join(' ');
    const dur = Math.max(0.75, Math.round(slice.length * secPerWord * 100) / 100);
    cues.push({
      id: allocCueId(),
      start: Math.round(cursor * 1000) / 1000,
      dur,
      text,
    });
    cursor += dur;
  }
  return cues;
}

function parseSrtTimestamp(tc: string): number | null {
  const m = tc.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const sec = parseInt(m[3], 10);
  const ms = parseInt(m[4].padEnd(3, '0'), 10);
  return h * 3600 + min * 60 + sec + ms / 1000;
}

export function parseSrtText(srt: string, allocCueId: () => Id): SubtitleCue[] {
  const blocks = srt.replace(/\r\n/g, '\n').trim().split(/\n\s*\n/);
  const out: SubtitleCue[] = [];
  for (const blk of blocks) {
    const lines = blk
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;
    const tsIdx = lines[0].includes('-->') ? 0 : lines[1]?.includes('-->') ? 1 : -1;
    if (tsIdx < 0) continue;
    const [rawA, rawB] = lines[tsIdx].split('-->');
    const a = parseSrtTimestamp(rawA || '');
    const b = parseSrtTimestamp(rawB || '');
    if (a === null || b === null) continue;
    const text = lines.slice(tsIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (!text) continue;
    out.push({
      id: allocCueId(),
      start: Math.max(0, a),
      dur: Math.max(0.25, b - a),
      text,
    });
  }
  return out.sort((x, y) => x.start - y.start);
}

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms, 3)}`;
}

export function formatSubtitlesToSrt(cues: SubtitleCue[]): string {
  return [...cues]
    .sort((a, b) => a.start - b.start)
    .map(
      (c, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(c.start)} --> ${formatSrtTimestamp(c.start + c.dur)}\n${c.text}`,
    )
    .join('\n\n');
}

// ---- Keyframe & Ken Burns Evaluation & Editing ----

export type ScalarKeyframeField =
  | 'x'
  | 'y'
  | 'scale'
  | 'scaleX'
  | 'scaleY'
  | 'rotation'
  | 'cropLeft'
  | 'cropRight'
  | 'cropTop'
  | 'cropBottom'
  | 'brightness'
  | 'contrast'
  | 'saturation'
  | 'hue'
  | 'exposure'
  | 'temperature'
  | 'tint'
  | 'volume';

export type KeyframeTrackKey = ScalarKeyframeField | `gpu:${string}`;

function applyEasing(t: number, easing: KeyframeEasing = 'easeInOut'): number {
  const u = Math.max(0, Math.min(1, t));
  if (easing === 'linear') return u;
  if (easing === 'easeIn') return u * u;
  if (easing === 'easeOut') return 1 - (1 - u) * (1 - u);
  return u * u * (3 - 2 * u);
}

export function evaluateKeyframes(
  track: Keyframe[] | undefined,
  localT: number,
  fallbackValue: number,
): number {
  if (!track || track.length === 0) return fallbackValue;
  if (track.length === 1) return track[0].value;
  if (localT <= track[0].time) return track[0].value;
  const last = track[track.length - 1];
  if (localT >= last.time) return last.value;

  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i];
    const b = track[i + 1];
    if (localT >= a.time && localT <= b.time) {
      const span = Math.max(1e-6, b.time - a.time);
      const frac = applyEasing((localT - a.time) / span, a.easing ?? 'easeInOut');
      return a.value + (b.value - a.value) * frac;
    }
  }
  return last.value;
}

function sliceTrackForSplit(list: Keyframe[] | undefined, splitT: number, rightDur: number): {
  left?: Keyframe[];
  right?: Keyframe[];
} {
  if (!list || list.length === 0) return {};
  const valAtSplit = evaluateKeyframes(list, splitT, list[0].value);
  const left = list
    .filter((k) => k.time <= splitT + 1e-4)
    .map((k) => ({ ...k, time: Math.min(splitT, k.time) }));
  const right = list
    .filter((k) => k.time >= splitT - 1e-4)
    .map((k) => ({ ...k, time: Math.max(0, Math.min(rightDur, k.time - splitT)) }));
  if (left.length > 0 && Math.abs(left[left.length - 1].time - splitT) > 1e-3 && right.length > 0) {
    left.push({ time: splitT, value: valAtSplit, easing: left[left.length - 1].easing });
  }
  if (right.length > 0 && right[0].time > 1e-3 && left.length > 0) {
    right.unshift({ time: 0, value: valAtSplit, easing: right[0].easing });
  }
  return {
    left: left.length > 0 ? left : undefined,
    right: right.length > 0 ? right : undefined,
  };
}

function scaleClipKeyframes(kf: ClipKeyframes, factor: number, maxDur: number): void {
  const scalarKeys: ScalarKeyframeField[] = [
    'x',
    'y',
    'scale',
    'scaleX',
    'scaleY',
    'rotation',
    'cropLeft',
    'cropRight',
    'cropTop',
    'cropBottom',
    'brightness',
    'contrast',
    'saturation',
    'hue',
    'exposure',
    'temperature',
    'tint',
    'volume',
  ];
  for (const k of scalarKeys) {
    const list = kf[k];
    if (!list) continue;
    for (const item of list) {
      item.time = Math.max(0, Math.min(maxDur, item.time * factor));
    }
  }
  if (kf.gpuParams) {
    for (const arr of Object.values(kf.gpuParams)) {
      for (const item of arr) {
        item.time = Math.max(0, Math.min(maxDur, item.time * factor));
      }
    }
  }
}

function sliceClipKeyframesForSplit(
  kf: ClipKeyframes | undefined,
  splitT: number,
  rightDur: number,
): { left?: ClipKeyframes; right?: ClipKeyframes } {
  if (!kf) return {};
  const left: ClipKeyframes = {};
  const right: ClipKeyframes = {};
  const scalarKeys: ScalarKeyframeField[] = [
    'x',
    'y',
    'scale',
    'scaleX',
    'scaleY',
    'rotation',
    'cropLeft',
    'cropRight',
    'cropTop',
    'cropBottom',
    'brightness',
    'contrast',
    'saturation',
    'hue',
    'exposure',
    'temperature',
    'tint',
    'volume',
  ];
  for (const k of scalarKeys) {
    const sliced = sliceTrackForSplit(kf[k], splitT, rightDur);
    if (sliced.left) left[k] = sliced.left;
    if (sliced.right) right[k] = sliced.right;
  }
  if (kf.gpuParams) {
    const lgp: Record<string, Keyframe[]> = {};
    const rgp: Record<string, Keyframe[]> = {};
    for (const [gk, arr] of Object.entries(kf.gpuParams)) {
      const sliced = sliceTrackForSplit(arr, splitT, rightDur);
      if (sliced.left) lgp[gk] = sliced.left;
      if (sliced.right) rgp[gk] = sliced.right;
    }
    if (Object.keys(lgp).length > 0) left.gpuParams = lgp;
    if (Object.keys(rgp).length > 0) right.gpuParams = rgp;
  }
  return {
    left: Object.keys(left).length > 0 ? left : undefined,
    right: Object.keys(right).length > 0 ? right : undefined,
  };
}

export function evaluateKenBurns(
  kb: KenBurnsSpec | undefined,
  localT: number,
  dur: number,
): { x: number; y: number; scale: number } | null {
  if (!kb || !kb.enabled) return null;
  const raw = Math.max(0, Math.min(1, localT / Math.max(0.01, dur)));
  const u = applyEasing(raw, kb.easing ?? 'easeInOut');
  return {
    x: kb.startX + (kb.endX - kb.startX) * u,
    y: kb.startY + (kb.endY - kb.startY) * u,
    scale: kb.startScale + (kb.endScale - kb.startScale) * u,
  };
}

export function evaluateClipTransform(c: Clip, localT: number): Required<ClipTransform> {
  const base = c.transform;
  const kb = evaluateKenBurns(c.kenBurns, localT, c.dur);
  const kf = c.keyframes;
  const baseX = kb ? kb.x : (base?.x ?? 0);
  const baseY = kb ? kb.y : (base?.y ?? 0);
  const baseScale = kb ? kb.scale : (base?.scale ?? 1);
  return {
    x: evaluateKeyframes(kf?.x, localT, baseX),
    y: evaluateKeyframes(kf?.y, localT, baseY),
    scale: evaluateKeyframes(kf?.scale, localT, baseScale),
    scaleX: evaluateKeyframes(kf?.scaleX, localT, base?.scaleX ?? 1),
    scaleY: evaluateKeyframes(kf?.scaleY, localT, base?.scaleY ?? 1),
    rotation: evaluateKeyframes(kf?.rotation, localT, base?.rotation ?? 0),
  };
}

export function evaluateClipCrop(c: Clip, localT: number): ClipCrop {
  const base = c.crop;
  const kf = c.keyframes;
  return {
    left: Math.max(0, Math.min(0.45, evaluateKeyframes(kf?.cropLeft, localT, base?.left ?? 0))),
    right: Math.max(0, Math.min(0.45, evaluateKeyframes(kf?.cropRight, localT, base?.right ?? 0))),
    top: Math.max(0, Math.min(0.45, evaluateKeyframes(kf?.cropTop, localT, base?.top ?? 0))),
    bottom: Math.max(0, Math.min(0.45, evaluateKeyframes(kf?.cropBottom, localT, base?.bottom ?? 0))),
  };
}

export interface EvaluatedClipColor {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  exposure: number;
  temperature: number;
  tint: number;
  shadows: ColorWheelVal;
  midtones: ColorWheelVal;
  highlights: ColorWheelVal;
  curves: Required<ColorCurvesSpec>;
  lut?: ClipLutSpec;
}

const DEFAULT_CURVE_POINTS: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

export function isCurveDefault(pts: CurvePoint[] | undefined): boolean {
  if (!pts || pts.length <= 1) return true;
  if (pts.length === 2) {
    return (
      Math.abs(pts[0].x) < 1e-4 &&
      Math.abs(pts[0].y) < 1e-4 &&
      Math.abs(pts[1].x - 1) < 1e-4 &&
      Math.abs(pts[1].y - 1) < 1e-4
    );
  }
  return false;
}

export function isWheelNeutral(w: ColorWheelVal | undefined): boolean {
  if (!w) return true;
  return Math.abs(w.x) < 1e-4 && Math.abs(w.y) < 1e-4 && Math.abs(w.m) < 1e-4;
}

export function hasClipColorGrade(col: EvaluatedClipColor): boolean {
  if (
    Math.abs(col.brightness - 100) > 0.4 ||
    Math.abs(col.contrast - 100) > 0.4 ||
    Math.abs(col.saturation - 100) > 0.4 ||
    Math.abs(col.hue) > 0.4 ||
    Math.abs(col.exposure) > 0.01 ||
    Math.abs(col.temperature) > 0.4 ||
    Math.abs(col.tint) > 0.4
  ) {
    return true;
  }
  if (!isWheelNeutral(col.shadows) || !isWheelNeutral(col.midtones) || !isWheelNeutral(col.highlights)) {
    return true;
  }
  if (
    !isCurveDefault(col.curves.luma) ||
    !isCurveDefault(col.curves.red) ||
    !isCurveDefault(col.curves.green) ||
    !isCurveDefault(col.curves.blue)
  ) {
    return true;
  }
  if (col.lut && col.lut.enabled !== false && col.lut.intensity > 0.5) {
    return true;
  }
  return false;
}

export function evaluateClipColor(c: Clip, localT: number): EvaluatedClipColor {
  const base = c.color;
  const kf = c.keyframes;
  return {
    brightness: evaluateKeyframes(kf?.brightness, localT, base?.brightness ?? 100),
    contrast: evaluateKeyframes(kf?.contrast, localT, base?.contrast ?? 100),
    saturation: evaluateKeyframes(kf?.saturation, localT, base?.saturation ?? 100),
    hue: evaluateKeyframes(kf?.hue, localT, base?.hue ?? 0),
    exposure: evaluateKeyframes(kf?.exposure, localT, base?.exposure ?? 0),
    temperature: evaluateKeyframes(kf?.temperature, localT, base?.temperature ?? 0),
    tint: evaluateKeyframes(kf?.tint, localT, base?.tint ?? 0),
    shadows: base?.shadows ? { ...base.shadows } : { x: 0, y: 0, m: 0 },
    midtones: base?.midtones ? { ...base.midtones } : { x: 0, y: 0, m: 0 },
    highlights: base?.highlights ? { ...base.highlights } : { x: 0, y: 0, m: 0 },
    curves: {
      luma: base?.curves?.luma && base.curves.luma.length >= 2 ? base.curves.luma : DEFAULT_CURVE_POINTS,
      red: base?.curves?.red && base.curves.red.length >= 2 ? base.curves.red : DEFAULT_CURVE_POINTS,
      green: base?.curves?.green && base.curves.green.length >= 2 ? base.curves.green : DEFAULT_CURVE_POINTS,
      blue: base?.curves?.blue && base.curves.blue.length >= 2 ? base.curves.blue : DEFAULT_CURVE_POINTS,
    },
    lut: base?.lut,
  };
}

export function evaluateClipVolume(c: Clip, localT: number): number {
  return Math.max(0, evaluateKeyframes(c.keyframes?.volume, localT, c.volume));
}

export function evaluateClipGpuLayers(c: Clip, localT: number): AppliedLayer[] {
  const layers = c.gpuLayers ?? [];
  const gp = c.keyframes?.gpuParams;
  if (!gp || layers.length === 0) return layers;

  return layers.map((layer) => {
    const intTrack = gp[`${layer.uid}:__intensity`];
    const nextIntensity = intTrack
      ? Math.max(0, Math.min(100, evaluateKeyframes(intTrack, localT, layer.intensity)))
      : layer.intensity;

    let changedParams = false;
    const nextParams: Record<string, number> = { ...layer.params };
    for (const pk of Object.keys(layer.params)) {
      const track = gp[`${layer.uid}:${pk}`];
      if (track && track.length > 0) {
        nextParams[pk] = evaluateKeyframes(track, localT, layer.params[pk]);
        changedParams = true;
      }
    }
    if (!intTrack && !changedParams) return layer;
    return {
      ...layer,
      intensity: nextIntensity,
      params: nextParams,
    };
  });
}

export function getKeyframeTrack(c: Clip, key: KeyframeTrackKey): Keyframe[] {
  const kf = c.keyframes;
  if (!kf) return [];
  if (key.startsWith('gpu:')) {
    const gk = key.slice(4);
    return kf.gpuParams?.[gk] ?? [];
  }
  return kf[key as ScalarKeyframeField] ?? [];
}

function setKeyframeTrack(c: Clip, key: KeyframeTrackKey, list: Keyframe[]): void {
  const sorted = [...list].sort((a, b) => a.time - b.time);
  if (!c.keyframes) c.keyframes = {};
  if (key.startsWith('gpu:')) {
    const gk = key.slice(4);
    if (!c.keyframes.gpuParams) c.keyframes.gpuParams = {};
    if (sorted.length === 0) {
      delete c.keyframes.gpuParams[gk];
      if (Object.keys(c.keyframes.gpuParams).length === 0) {
        delete c.keyframes.gpuParams;
      }
    } else {
      c.keyframes.gpuParams[gk] = sorted;
    }
  } else {
    const sk = key as ScalarKeyframeField;
    if (sorted.length === 0) {
      delete c.keyframes[sk];
    } else {
      c.keyframes[sk] = sorted;
    }
  }
  if (
    c.keyframes &&
    !c.keyframes.gpuParams &&
    Object.keys(c.keyframes).length === 0
  ) {
    c.keyframes = undefined;
  }
}

export function hasKeyframeNear(
  track: Keyframe[] | undefined,
  localT: number,
  tol = 0.04,
): boolean {
  if (!track || track.length === 0) return false;
  return track.some((k) => Math.abs(k.time - localT) <= tol);
}

export function upsertKeyframe(
  c: Clip,
  key: KeyframeTrackKey,
  localT: number,
  value: number,
  easing: KeyframeEasing = 'easeInOut',
  tol = 0.04,
): void {
  const t = Math.max(0, Math.min(c.dur, Math.round(localT * 1000) / 1000));
  const track = [...getKeyframeTrack(c, key)];
  const idx = track.findIndex((k) => Math.abs(k.time - t) <= tol);
  if (idx >= 0) {
    track[idx] = { ...track[idx], value };
  } else {
    track.push({ time: t, value, easing });
  }
  setKeyframeTrack(c, key, track);
}

export function removeKeyframeAt(
  c: Clip,
  key: KeyframeTrackKey,
  localT: number,
  tol = 0.04,
): void {
  const track = getKeyframeTrack(c, key).filter((k) => Math.abs(k.time - localT) > tol);
  setKeyframeTrack(c, key, track);
}

export function toggleKeyframeAt(
  c: Clip,
  key: KeyframeTrackKey,
  localT: number,
  currentValue: number,
  tol = 0.04,
): boolean {
  const track = getKeyframeTrack(c, key);
  if (hasKeyframeNear(track, localT, tol)) {
    removeKeyframeAt(c, key, localT, tol);
    return false;
  }
  upsertKeyframe(c, key, localT, currentValue, 'easeInOut', tol);
  return true;
}

export function getAllClipKeyframeTimes(c: Clip): number[] {
  const kf = c.keyframes;
  if (!kf) return [];
  const raw: number[] = [];
  const scalarKeys: ScalarKeyframeField[] = [
    'x',
    'y',
    'scale',
    'scaleX',
    'scaleY',
    'rotation',
    'cropLeft',
    'cropRight',
    'cropTop',
    'cropBottom',
    'brightness',
    'contrast',
    'saturation',
    'hue',
    'exposure',
    'temperature',
    'tint',
    'volume',
  ];
  for (const sk of scalarKeys) {
    for (const k of kf[sk] ?? []) raw.push(k.time);
  }
  if (kf.gpuParams) {
    for (const arr of Object.values(kf.gpuParams)) {
      for (const k of arr) raw.push(k.time);
    }
  }
  raw.sort((a, b) => a - b);
  const uniq: number[] = [];
  for (const t of raw) {
    if (uniq.length === 0 || t - uniq[uniq.length - 1] > 0.015) {
      uniq.push(t);
    }
  }
  return uniq;
}

export function findAdjacentKeyframeTime(
  c: Clip,
  localT: number,
  direction: -1 | 1,
): number | null {
  const times = getAllClipKeyframeTimes(c);
  if (times.length === 0) return null;
  if (direction < 0) {
    for (let i = times.length - 1; i >= 0; i--) {
      if (times[i] < localT - 0.025) return times[i];
    }
    return null;
  }
  for (let i = 0; i < times.length; i++) {
    if (times[i] > localT + 0.025) return times[i];
  }
  return null;
}

// ---- FDPRO 1 Project File Serialization (compatible with Rust app.rs) ----

function kindSpec(kind: ClipKind): string {
  if (kind.type === 'media') return `M${kind.mediaId}`;
  if (kind.type === 'generator') {
    const idx = Math.max(0, GEN_KINDS.indexOf(kind.gen));
    return `G${idx}`;
  }
  if (kind.type === 'placeholder') {
    return `P${kind.spec.slotIndex}`;
  }
  if (kind.type === 'compound') {
    return `G0`;
  }
  const t = kind.spec;
  const align = t.align === 'Left' ? 0 : t.align === 'Right' ? 2 : 1;
  return `T${t.size},${t.color[0]},${t.color[1]},${t.color[2]},${align},${t.y.toFixed(4)},${t.shadow ? 1 : 0},${t.text.replace(/\|/g, '/').replace(/\n/g, '\\n')}`;
}

function parseKind(s: string): ClipKind {
  if (s.startsWith('M')) {
    return { type: 'media', mediaId: parseInt(s.slice(1).trim(), 10) || 1 };
  }
  if (s.startsWith('G')) {
    const idx = Math.min(GEN_KINDS.length - 1, Math.max(0, parseInt(s.slice(1).trim(), 10) || 0));
    return { type: 'generator', gen: GEN_KINDS[idx] };
  }
  if (s.startsWith('P')) {
    const slotIndex = parseInt(s.slice(1).trim(), 10) || 1;
    return {
      type: 'placeholder',
      spec: { slotIndex, label: `Hueco ${slotIndex}`, hint: 'Arrastra un vídeo o foto aquí' },
    };
  }
  if (s.startsWith('T')) {
    const parts = s.slice(1).split(',');
    const size = parseFloat(parts[0]) || 96;
    const r = parseInt(parts[1], 10) || 255;
    const g = parseInt(parts[2], 10) || 255;
    const b = parseInt(parts[3], 10) || 255;
    const alignIdx = parseInt(parts[4], 10);
    const align: Align = alignIdx === 0 ? 'Left' : alignIdx === 2 ? 'Right' : 'Center';
    const y = parseFloat(parts[5]) || 0.5;
    const shadow = parts[6] !== '0';
    const text = parts.slice(7).join(',').replace(/\\n/g, '\n') || 'Title';
    return { type: 'title', spec: { text, size, color: [r, g, b], align, y, shadow } };
  }
  return { type: 'generator', gen: 'Gradient' };
}

export function serializeProject(p: Project): string {
  const lines: string[] = [
    'FDPRO 1',
    `name=${p.name.replace(/\n/g, ' ')}`,
    `size=${p.width}x${p.height}`,
    `fps=${p.fps.toFixed(3)}`,
  ];
  if (p.eventName) lines.push(`event=${p.eventName.replace(/\n/g, ' ')}`);
  if (p.startTimecodeSeconds) lines.push(`startTc=${p.startTimecodeSeconds.toFixed(6)}`);
  if (p.dropFrame) lines.push(`dropFrame=1`);
  if (p.renderCodec) lines.push(`codec=${p.renderCodec}`);
  if (p.colorSpace) lines.push(`colorSpace=${p.colorSpace}`);
  if (p.audioChannels) lines.push(`audioChannels=${p.audioChannels}`);
  if (p.audioSampleRate) lines.push(`audioRate=${p.audioSampleRate}`);
  if (p.templateId) lines.push(`templateId=${p.templateId}`);
  if (p.safeZone && p.safeZone !== 'none') lines.push(`safeZone=${p.safeZone}`);
  if (p.reframeGuides) lines.push(`reframeGuides=1`);
  if (p.subtitleStyle) lines.push(`substyle=${JSON.stringify(p.subtitleStyle)}`);
  for (const cue of p.subtitles ?? []) {
    lines.push(
      `subcue=${cue.id}|${cue.start.toFixed(4)}|${cue.dur.toFixed(4)}|${cue.text.replace(/\|/g, '/').replace(/\n/g, ' ')}`,
    );
  }
  if (p.inPoint !== null) lines.push(`in=${p.inPoint.toFixed(6)}`);
  if (p.outPoint !== null) lines.push(`out=${p.outPoint.toFixed(6)}`);
  for (const m of p.markers) lines.push(`marker=${m.toFixed(6)}`);
  for (const [flag, list] of [
    [1, p.primary] as const,
    [0, p.connected] as const,
  ]) {
    for (const c of list) {
      lines.push(
        `clip=${flag}|${c.lane}|${c.id}|${c.start.toFixed(6)}|${c.dur.toFixed(6)}|${c.srcIn.toFixed(6)}|${c.offset.toFixed(6)}|${c.anchor ?? -1}|${c.volume.toFixed(4)}|${c.fadeIn.toFixed(4)}|${c.fadeOut.toFixed(4)}|${c.enabled ? 1 : 0}|${c.muted ? 1 : 0}|${c.transitionIn.toFixed(4)}|${c.name.replace(/\|/g, '/').replace(/\n/g, ' ')}|${kindSpec(c.kind)}`,
      );
      if (c.kind.type === 'title') {
        lines.push(`cliptitle=${c.id}|${JSON.stringify(c.kind.spec)}`);
      }
      if (c.kind.type === 'placeholder') {
        lines.push(`clipplaceholder=${c.id}|${JSON.stringify(c.kind.spec)}`);
      }
      if (
        (c.gpuLayers && c.gpuLayers.length > 0) ||
        c.transitionConfig ||
        c.transform ||
        c.crop ||
        c.color ||
        c.keyframes ||
        c.kenBurns ||
        c.holdFrame ||
        c.retimeQuality
      ) {
        lines.push(
          `clipgpu=${c.id}|${JSON.stringify({
            gpuLayers: c.gpuLayers,
            transitionConfig: c.transitionConfig,
            transform: c.transform,
            crop: c.crop,
            color: c.color,
            keyframes: c.keyframes,
            kenBurns: c.kenBurns,
            holdFrame: c.holdFrame,
            retimeQuality: c.retimeQuality,
          })}`,
        );
      }
    }
  }
  return lines.join('\n') + '\n';
}

export function parseProject(text: string): Project {
  const p = createEmptyProject();
  let maxId = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('FDPRO')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const k = line.slice(0, eq);
    const v = line.slice(eq + 1);
    if (k === 'name') p.name = v;
    else if (k === 'size') {
      const [w, h] = v.split('x');
      p.width = parseInt(w, 10) || 1920;
      p.height = parseInt(h, 10) || 1080;
    } else if (k === 'fps') p.fps = parseFloat(v) || 30;
    else if (k === 'event') p.eventName = v;
    else if (k === 'startTc') p.startTimecodeSeconds = parseFloat(v) || 0;
    else if (k === 'dropFrame') p.dropFrame = v === '1';
    else if (k === 'codec') p.renderCodec = v;
    else if (k === 'colorSpace') p.colorSpace = v;
    else if (k === 'audioChannels') p.audioChannels = v;
    else if (k === 'audioRate') p.audioSampleRate = parseInt(v, 10) || 48000;
    else if (k === 'templateId') p.templateId = v;
    else if (k === 'safeZone') {
      if (v === 'instagram-reels' || v === 'tiktok' || v === 'youtube' || v === 'none') {
        p.safeZone = v;
      }
    } else if (k === 'reframeGuides') {
      p.reframeGuides = v === '1';
    } else if (k === 'substyle') {
      try {
        const parsed = JSON.parse(v) as Partial<SubtitleTrackStyle>;
        p.subtitleStyle = { ...createSubtitleTrackStyle(parsed.presetId ?? 'hormozi'), ...parsed };
      } catch {
        // ignore malformed subtitle style
      }
    } else if (k === 'subcue') {
      const f = v.split('|');
      if (f.length >= 4) {
        const sid = parseInt(f[0], 10);
        const start = parseFloat(f[1]);
        const dur = parseFloat(f[2]);
        const text = f.slice(3).join('|');
        if (!Number.isNaN(sid) && !Number.isNaN(start) && !Number.isNaN(dur) && text) {
          maxId = Math.max(maxId, sid);
          if (!p.subtitles) p.subtitles = [];
          p.subtitles.push({ id: sid, start: Math.max(0, start), dur: Math.max(0.1, dur), text });
        }
      }
    } else if (k === 'in') {
      const val = parseFloat(v);
      if (!Number.isNaN(val)) p.inPoint = val;
    } else if (k === 'out') {
      const val = parseFloat(v);
      if (!Number.isNaN(val)) p.outPoint = val;
    } else if (k === 'marker') {
      const val = parseFloat(v);
      if (!Number.isNaN(val)) p.markers.push(val);
    } else if (k === 'clip') {
      const f = v.split('|');
      if (f.length >= 16) {
        const id = parseInt(f[2], 10);
        if (!Number.isNaN(id)) {
          maxId = Math.max(maxId, id);
          const anchorRaw = parseInt(f[7], 10);
          const c: Clip = {
            id,
            lane: parseInt(f[1], 10) || 0,
            start: parseFloat(f[3]) || 0,
            dur: Math.max(0.1, parseFloat(f[4]) || 1),
            srcIn: parseFloat(f[5]) || 0,
            offset: parseFloat(f[6]) || 0,
            anchor: !Number.isNaN(anchorRaw) && anchorRaw >= 0 ? anchorRaw : null,
            volume: parseFloat(f[8]) || 1,
            fadeIn: parseFloat(f[9]) || 0,
            fadeOut: parseFloat(f[10]) || 0,
            enabled: f[11] !== '0',
            muted: f[12] === '1',
            transitionIn: parseFloat(f[13]) || 0,
            name: f[14],
            kind: parseKind(f.slice(15).join('|')),
          };
          if (f[0] === '1') p.primary.push(c);
          else p.connected.push(c);
        }
      }
    } else if (k === 'cliptitle') {
      const sep = v.indexOf('|');
      if (sep > 0) {
        const cid = parseInt(v.slice(0, sep), 10);
        const clip = findClip(p, cid);
        if (clip && clip.kind.type === 'title') {
          try {
            const parsedSpec = JSON.parse(v.slice(sep + 1)) as Partial<TitleSpec>;
            clip.kind.spec = defaultTitleSpec({ ...clip.kind.spec, ...parsedSpec });
          } catch {
            // ignore malformed title metadata
          }
        }
      }
    } else if (k === 'clipplaceholder') {
      const sep = v.indexOf('|');
      if (sep > 0) {
        const cid = parseInt(v.slice(0, sep), 10);
        const clip = findClip(p, cid);
        if (clip && clip.kind.type === 'placeholder') {
          try {
            const parsedSpec = JSON.parse(v.slice(sep + 1)) as Partial<PlaceholderSpec>;
            clip.kind.spec = { ...clip.kind.spec, ...parsedSpec };
          } catch {
            // ignore
          }
        }
      }
    } else if (k === 'clipgpu') {
      const sep = v.indexOf('|');
      if (sep > 0) {
        const cid = parseInt(v.slice(0, sep), 10);
        const clip = findClip(p, cid);
        if (clip) {
          try {
            const parsed = JSON.parse(v.slice(sep + 1)) as {
              gpuLayers?: AppliedLayer[];
              transitionConfig?: Omit<TransitionConfig, 'progress'>;
              transform?: ClipTransform;
              crop?: ClipCrop;
              color?: ClipColor;
              keyframes?: ClipKeyframes;
              kenBurns?: KenBurnsSpec;
              holdFrame?: boolean;
              retimeQuality?: 'optical' | 'blend' | 'nearest';
            };
            if (Array.isArray(parsed.gpuLayers)) clip.gpuLayers = parsed.gpuLayers;
            if (parsed.transitionConfig) clip.transitionConfig = parsed.transitionConfig;
            if (parsed.transform) clip.transform = parsed.transform;
            if (parsed.crop) clip.crop = parsed.crop;
            if (parsed.color) clip.color = parsed.color;
            if (parsed.keyframes) clip.keyframes = parsed.keyframes;
            if (parsed.kenBurns) clip.kenBurns = parsed.kenBurns;
            if (parsed.holdFrame) clip.holdFrame = parsed.holdFrame;
            if (parsed.retimeQuality) clip.retimeQuality = parsed.retimeQuality;
          } catch {
            // ignore malformed gpu metadata
          }
        }
      }
    }
  }
  p.nextId = maxId + 1;
  relayout(p);
  return p;
}
