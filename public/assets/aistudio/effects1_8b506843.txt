export type PackageKind = 'effect' | 'filter' | 'transition';

export type ParamType = 'float' | 'int' | 'bool' | 'enum' | 'color' | 'point' | 'wheel' | 'curve';

export interface ParamDef {
  key: string;
  label: string;
  group: string;
  type: ParamType;
  min: number;
  max: number;
  default: number;
  step: number;
  unit: string;
  animate: boolean;
  values: number[];
  labels: string[];
}

export interface PassDef {
  target: string;
  shrink?: [string, string];
}

export interface CardSettings {
  params?: Record<string, number>;
  moment?: number;
  progress?: number;
  screen?: string;
}

export interface EffectPackage {
  id: string;
  name: string;
  kind: PackageKind;
  category: string;
  shelves: string[];
  order: number;
  intensity: string | null;
  description: string;
  space: 'linear' | 'display';
  passes: PassDef[];
  xfade: string | null;
  card: CardSettings | null;
  params: ParamDef[];
  wgsl: string;
}

export interface AppliedLayer {
  uid: string;
  packageId: string;
  enabled: boolean;
  /** 0..100 for filters, 100 for effects unless overridden */
  intensity: number;
  /** Flat parameter values including dotted keys like lift.x, lift.y, lift.m, luma.0.x */
  params: Record<string, number>;
}

export interface TransitionConfig {
  packageId: string;
  progress: number; // 0..1
  duration: number; // seconds
  params: Record<string, number>;
}

export type MediaSourceId = 'card-still' | 'sunset' | 'neon' | 'portrait' | 'custom-a' | 'custom-b';

export interface MediaSource {
  id: string;
  label: string;
  type: 'image' | 'video' | 'procedural';
  url?: string;
}
