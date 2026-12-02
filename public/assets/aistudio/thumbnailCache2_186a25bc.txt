import type { EffectPackage } from '../types/effects';
import { ConcatShaderEngine } from './shaderEngine';
import { buildDefaultParams, renderProceduralCanvas } from '../utils/sampleMedia';

class ThumbnailGenerator {
  private engine: ConcatShaderEngine | null = null;
  private cache = new Map<string, string>();
  private cardImage: HTMLImageElement | null = null;
  private sunsetCanvas: HTMLCanvasElement | null = null;
  private greenCanvas: HTMLCanvasElement | null = null;
  private darkCanvas: HTMLCanvasElement | null = null;
  private loaded = false;
  private listeners = new Set<() => void>();

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  public init(): void {
    if (this.engine) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 100;
      this.engine = new ConcatShaderEngine(canvas);

      this.sunsetCanvas = renderProceduralCanvas('sunset', 320, 200);
      this.greenCanvas = renderProceduralCanvas('greenscreen', 320, 200);
      const dark = document.createElement('canvas');
      dark.width = 320;
      dark.height = 200;
      const dctx = dark.getContext('2d')!;
      dctx.fillStyle = '#000000';
      dctx.fillRect(0, 0, 320, 200);
      dctx.fillStyle = '#ffffff';
      dctx.beginPath();
      dctx.arc(160, 100, 48, 0, Math.PI * 2);
      dctx.fill();
      this.darkCanvas = dark;

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.cardImage = img;
        this.loaded = true;
        this.cache.clear();
        this.notify();
      };
      img.onerror = () => {
        this.cardImage = null;
        this.loaded = true;
        this.cache.clear();
        this.notify();
      };
      img.src = '/samples/card-still.jpg';
    } catch {
      this.engine = null;
    }
  }

  public getThumbnail(pkg: EffectPackage): string | null {
    const existing = this.cache.get(pkg.id);
    if (existing) return existing;
    if (!this.engine || !this.loaded) {
      this.init();
      return null;
    }

    const baseSource =
      pkg.card?.screen === '#00b140'
        ? this.greenCanvas!
        : pkg.card?.screen === '#000000'
          ? this.darkCanvas!
          : (this.cardImage ?? this.sunsetCanvas!);

    this.engine.uploadSource('a', baseSource);
    this.engine.uploadSource('b', this.sunsetCanvas!);

    const params = {
      ...buildDefaultParams(pkg),
      ...(pkg.card?.params ?? {}),
    };

    const packagesById = new Map<string, EffectPackage>([[pkg.id, pkg]]);
    const time = pkg.card?.moment ?? 1.25;
    const progress = pkg.card?.progress ?? 0.5;

    if (pkg.kind === 'transition') {
      this.engine.renderFrame({
        width: 160,
        height: 100,
        time,
        mode: 'transition',
        layers: [],
        transition: { packageId: pkg.id, progress, duration: 1.0, params },
        packagesById,
        compareSplit: 0.5,
        compareEnabled: false,
      });
    } else {
      this.engine.renderFrame({
        width: 160,
        height: 100,
        time,
        mode: 'stack',
        layers: [
          {
            uid: 'thumb',
            packageId: pkg.id,
            enabled: true,
            intensity: 100,
            params,
          },
        ],
        transition: null,
        packagesById,
        compareSplit: 0.5,
        compareEnabled: false,
      });
    }

    const canvas = (this.engine as unknown as { canvas: HTMLCanvasElement }).canvas;
    const url = canvas.toDataURL('image/webp', 0.84);
    this.cache.set(pkg.id, url);
    return url;
  }
}

export const thumbnailGenerator = new ThumbnailGenerator();
