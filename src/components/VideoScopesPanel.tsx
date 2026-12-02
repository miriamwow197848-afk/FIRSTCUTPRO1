import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { THEME } from '../theme';

export type ScopeMode = 'multi' | 'waveform' | 'parade' | 'vectorscope' | 'histogram';

export interface VideoScopesHandle {
  updateFromCanvas: (sourceCanvas: HTMLCanvasElement | null) => void;
}

interface VideoScopesPanelProps {
  onClose: () => void;
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
}

const SAMPLE_W = 192;
const SAMPLE_H = 108;

function drawWaveformOrParade(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pixels: Uint8ClampedArray,
  mode: 'waveform' | 'parade',
): { minIre: number; maxIre: number } {
  ctx.fillStyle = '#090a0e';
  ctx.fillRect(0, 0, w, h);

  const padTop = 8;
  const padBottom = 8;
  const padLeft = 26;
  const padRight = 6;
  const plotW = Math.max(10, w - padLeft - padRight);
  const plotH = Math.max(10, h - padTop - padBottom);

  // Graticule lines (0, 25, 50, 75, 100 IRE)
  ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (const ire of [0, 25, 50, 75, 100]) {
    const y = padTop + (1 - ire / 100) * plotH;
    ctx.strokeStyle = ire === 0 || ire === 100 ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, Math.round(y) + 0.5);
    ctx.lineTo(w - padRight, Math.round(y) + 0.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(200,205,220,0.6)';
    ctx.fillText(String(ire), padLeft - 4, y);
  }

  let minL = 255;
  let maxL = 0;

  const img = ctx.getImageData(0, 0, w, h);
  const out = img.data;

  const addPoint = (px: number, py: number, rAdd: number, gAdd: number, bAdd: number) => {
    if (px < padLeft || px >= w - padRight || py < padTop || py >= h - padBottom) return;
    const idx = (py * w + px) * 4;
    out[idx] = Math.min(255, out[idx] + rAdd);
    out[idx + 1] = Math.min(255, out[idx + 1] + gAdd);
    out[idx + 2] = Math.min(255, out[idx + 2] + bAdd);
    out[idx + 3] = 255;
  };

  if (mode === 'waveform') {
    for (let sy = 0; sy < SAMPLE_H; sy++) {
      for (let sx = 0; sx < SAMPLE_W; sx++) {
        const si = (sy * SAMPLE_W + sx) * 4;
        const r = pixels[si];
        const g = pixels[si + 1];
        const b = pixels[si + 2];
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum < minL) minL = lum;
        if (lum > maxL) maxL = lum;
        const px = Math.floor(padLeft + (sx / SAMPLE_W) * plotW);
        const py = Math.floor(padTop + (1 - lum / 255) * (plotH - 1));
        addPoint(px, py, 16, 46, 20);
      }
    }
  } else {
    const segW = (plotW - 8) / 3;
    for (let sy = 0; sy < SAMPLE_H; sy++) {
      for (let sx = 0; sx < SAMPLE_W; sx++) {
        const si = (sy * SAMPLE_W + sx) * 4;
        const r = pixels[si];
        const g = pixels[si + 1];
        const b = pixels[si + 2];
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (lum < minL) minL = lum;
        if (lum > maxL) maxL = lum;
        const relX = sx / SAMPLE_W;
        const rx = Math.floor(padLeft + relX * segW);
        const gx = Math.floor(padLeft + segW + 4 + relX * segW);
        const bx = Math.floor(padLeft + (segW + 4) * 2 + relX * segW);
        const ry = Math.floor(padTop + (1 - r / 255) * (plotH - 1));
        const gy = Math.floor(padTop + (1 - g / 255) * (plotH - 1));
        const by = Math.floor(padTop + (1 - b / 255) * (plotH - 1));
        addPoint(rx, ry, 58, 12, 12);
        addPoint(gx, gy, 14, 54, 18);
        addPoint(bx, by, 14, 24, 64);
      }
    }
  }

  ctx.putImageData(img, 0, 0);

  if (mode === 'parade') {
    const segW = (plotW - 8) / 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(Math.round(padLeft + segW + 2) + 0.5, padTop);
    ctx.lineTo(Math.round(padLeft + segW + 2) + 0.5, h - padBottom);
    ctx.moveTo(Math.round(padLeft + (segW + 4) * 2 - 2) + 0.5, padTop);
    ctx.lineTo(Math.round(padLeft + (segW + 4) * 2 - 2) + 0.5, h - padBottom);
    ctx.stroke();
  }

  return {
    minIre: Math.round((minL / 255) * 100),
    maxIre: Math.round((maxL / 255) * 100),
  };
}

function drawVectorscope(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pixels: Uint8ClampedArray,
): void {
  ctx.fillStyle = '#090a0e';
  ctx.fillRect(0, 0, w, h);

  const cx = Math.floor(w * 0.5);
  const cy = Math.floor(h * 0.5);
  const rad = Math.max(24, Math.min(w, h) * 0.43);
  const scale = rad * 1.68;

  // Outer rings & crosshairs
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, rad * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - rad, cy);
  ctx.lineTo(cx + rad, cy);
  ctx.moveTo(cx, cy - rad);
  ctx.lineTo(cx, cy + rad);
  ctx.stroke();

  // Skin tone I-line (~123 deg in Rec.709 Cb/Cr plane)
  const skinAngle = (123 * Math.PI) / 180;
  ctx.strokeStyle = 'rgba(255, 198, 130, 0.52)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(skinAngle) * rad, cy - Math.sin(skinAngle) * rad);
  ctx.stroke();
  ctx.setLineDash([]);

  // Scatter plot in pixel buffer for fast phosphor density
  const img = ctx.getImageData(0, 0, w, h);
  const out = img.data;
  for (let sy = 0; sy < SAMPLE_H; sy++) {
    for (let sx = 0; sx < SAMPLE_W; sx++) {
      const si = (sy * SAMPLE_W + sx) * 4;
      const r = pixels[si] / 255;
      const g = pixels[si + 1] / 255;
      const b = pixels[si + 2] / 255;
      const cb = -0.1146 * r - 0.3854 * g + 0.5 * b;
      const cr = 0.5 * r - 0.4542 * g - 0.0458 * b;
      const px = Math.round(cx + cb * scale);
      const py = Math.round(cy - cr * scale);
      if (px < 0 || px >= w || py < 0 || py >= h) continue;
      const idx = (py * w + px) * 4;
      out[idx] = Math.min(255, out[idx] + Math.round(8 + r * 26));
      out[idx + 1] = Math.min(255, out[idx + 1] + Math.round(14 + g * 26));
      out[idx + 2] = Math.min(255, out[idx + 2] + Math.round(10 + b * 26));
      out[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Rec.709 75% target boxes (R, Yl, G, Cy, B, Mg)
  const targets: Array<{ label: string; rgb: [number, number, number]; color: string }> = [
    { label: 'R', rgb: [0.75, 0, 0], color: '#ff5252' },
    { label: 'Yl', rgb: [0.75, 0.75, 0], color: '#facc15' },
    { label: 'G', rgb: [0, 0.75, 0], color: '#4ade80' },
    { label: 'Cy', rgb: [0, 0.75, 0.75], color: '#22d3ee' },
    { label: 'B', rgb: [0, 0, 0.75], color: '#60a5fa' },
    { label: 'Mg', rgb: [0.75, 0, 0.75], color: '#e879f9' },
  ];
  ctx.font = '8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of targets) {
    const [r, g, b] = t.rgb;
    const cb = -0.1146 * r - 0.3854 * g + 0.5 * b;
    const cr = 0.5 * r - 0.4542 * g - 0.0458 * b;
    const tx = cx + cb * scale;
    const ty = cy - cr * scale;
    ctx.strokeStyle = t.color;
    ctx.lineWidth = 1.1;
    ctx.strokeRect(tx - 4, ty - 4, 8, 8);
    ctx.fillStyle = t.color;
    const lx = cx + cb * scale * 1.16;
    const ly = cy - cr * scale * 1.16;
    ctx.fillText(t.label, lx, ly);
  }
}

function drawHistogram(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pixels: Uint8ClampedArray,
): { clipLowPct: number; clipHighPct: number } {
  ctx.fillStyle = '#090a0e';
  ctx.fillRect(0, 0, w, h);

  const bins = 64;
  const histR = new Uint32Array(bins);
  const histG = new Uint32Array(bins);
  const histB = new Uint32Array(bins);
  const histY = new Uint32Array(bins);

  let clipLow = 0;
  let clipHigh = 0;
  const total = SAMPLE_W * SAMPLE_H;

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    if (y <= 2) clipLow++;
    if (y >= 253) clipHigh++;
    histR[(r >> 2) & 63]++;
    histG[(g >> 2) & 63]++;
    histB[(b >> 2) & 63]++;
    histY[(y >> 2) & 63]++;
  }

  let peak = 1;
  for (let i = 1; i < bins - 1; i++) {
    peak = Math.max(peak, histR[i], histG[i], histB[i], histY[i]);
  }
  peak = Math.max(peak, Math.floor(total * 0.015));

  const padX = 6;
  const padY = 6;
  const plotW = Math.max(10, w - padX * 2);
  const plotH = Math.max(10, h - padY * 2);

  // Subtle vertical quarters
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (const frac of [0.25, 0.5, 0.75]) {
    const x = Math.round(padX + frac * plotW) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, padY);
    ctx.lineTo(x, h - padY);
    ctx.stroke();
  }

  const drawChannel = (arr: Uint32Array, fill: string, stroke: string) => {
    ctx.beginPath();
    ctx.moveTo(padX, h - padY);
    for (let i = 0; i < bins; i++) {
      const x = padX + (i / (bins - 1)) * plotW;
      const norm = Math.min(1, arr[i] / peak);
      const y = padY + (1 - norm) * plotH;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(padX + plotW, h - padY);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  };

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawChannel(histR, 'rgba(239, 68, 68, 0.28)', 'rgba(248, 113, 113, 0.85)');
  drawChannel(histG, 'rgba(34, 197, 94, 0.28)', 'rgba(74, 222, 128, 0.85)');
  drawChannel(histB, 'rgba(59, 130, 246, 0.28)', 'rgba(96, 165, 250, 0.85)');
  ctx.restore();

  drawChannel(histY, 'rgba(255, 255, 255, 0.08)', 'rgba(245, 245, 250, 0.75)');

  return {
    clipLowPct: Math.round((clipLow / total) * 100),
    clipHighPct: Math.round((clipHigh / total) * 100),
  };
}

export const VideoScopesPanel = React.forwardRef<VideoScopesHandle, VideoScopesPanelProps>(
  ({ onClose, sourceCanvasRef }, ref) => {
    const [mode, setMode] = useState<ScopeMode>('multi');
    const [traceType, setTraceType] = useState<'parade' | 'waveform'>('parade');
    const [stats, setStats] = useState({ minIre: 0, maxIre: 100, clipLowPct: 0, clipHighPct: 0 });

    const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const vectorCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const histCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const lastRunRef = useRef(0);

    const drawAllScopes = (sourceCanvas: HTMLCanvasElement | null) => {
      if (!sourceCanvas || sourceCanvas.width < 2 || sourceCanvas.height < 2) return;
      if (!sampleCanvasRef.current) {
        const sc = document.createElement('canvas');
        sc.width = SAMPLE_W;
        sc.height = SAMPLE_H;
        sampleCanvasRef.current = sc;
      }
      const sCanvas = sampleCanvasRef.current;
      const sCtx = sCanvas.getContext('2d', { willReadFrequently: true });
      if (!sCtx) return;

      sCtx.clearRect(0, 0, SAMPLE_W, SAMPLE_H);
      sCtx.drawImage(sourceCanvas, 0, 0, SAMPLE_W, SAMPLE_H);
      const pixels = sCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;

      let nextMin = stats.minIre;
      let nextMax = stats.maxIre;
      let nextLow = stats.clipLowPct;
      let nextHigh = stats.clipHighPct;

      if (mode === 'multi' || mode === 'waveform' || mode === 'parade') {
        const wc = waveCanvasRef.current;
        if (wc) {
          const wctx = wc.getContext('2d', { willReadFrequently: true });
          if (wctx) {
            const subMode = mode === 'waveform' ? 'waveform' : mode === 'parade' ? 'parade' : traceType;
            const res = drawWaveformOrParade(wctx, wc.width, wc.height, pixels, subMode);
            nextMin = res.minIre;
            nextMax = res.maxIre;
          }
        }
      }

      if (mode === 'multi' || mode === 'vectorscope') {
        const vc = vectorCanvasRef.current;
        if (vc) {
          const vctx = vc.getContext('2d', { willReadFrequently: true });
          if (vctx) {
            drawVectorscope(vctx, vc.width, vc.height, pixels);
          }
        }
      }

      if (mode === 'multi' || mode === 'histogram') {
        const hc = histCanvasRef.current;
        if (hc) {
          const hctx = hc.getContext('2d', { willReadFrequently: true });
          if (hctx) {
            const res = drawHistogram(hctx, hc.width, hc.height, pixels);
            nextLow = res.clipLowPct;
            nextHigh = res.clipHighPct;
          }
        }
      }

      const now = performance.now();
      if (now - lastRunRef.current > 180) {
        lastRunRef.current = now;
        setStats((prev) =>
          prev.minIre === nextMin &&
          prev.maxIre === nextMax &&
          prev.clipLowPct === nextLow &&
          prev.clipHighPct === nextHigh
            ? prev
            : { minIre: nextMin, maxIre: nextMax, clipLowPct: nextLow, clipHighPct: nextHigh },
        );
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        updateFromCanvas: (canvas) => drawAllScopes(canvas),
      }),
      [mode, traceType],
    );

    useEffect(() => {
      drawAllScopes(sourceCanvasRef.current);
    }, [mode, traceType, sourceCanvasRef]);

    const modes: Array<{ id: ScopeMode; label: string }> = [
      { id: 'multi', label: 'Todo' },
      { id: 'parade', label: 'Desfile' },
      { id: 'waveform', label: 'Onda' },
      { id: 'vectorscope', label: 'Vector' },
      { id: 'histogram', label: 'Histo' },
    ];

    return (
      <div
        className="w-[292px] shrink-0 h-full flex flex-col border-l select-none overflow-hidden"
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.BORDER }}
      >
        {/* Header */}
        <div
          className="h-[28px] px-2 flex items-center justify-between border-b shrink-0"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <span className="text-[11px] font-semibold whitespace-nowrap" style={{ color: THEME.TEXT }}>
            Ámbitos de vídeo
          </span>
          <button
            type="button"
            onClick={onClose}
            title="Ocultar ámbitos (Ctrl+7)"
            className="w-5 h-5 rounded flex items-center justify-center text-[11px] hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>

        {/* Mode segmented bar */}
        <div
          className="px-1.5 py-1 flex items-center gap-0.5 border-b shrink-0"
          style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
        >
          {modes.map((m) => {
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className="flex-1 h-[20px] rounded-[3px] text-[10px] font-medium transition-colors cursor-default whitespace-nowrap"
                style={{
                  backgroundColor: active ? THEME.ACCENT_DIM : 'transparent',
                  color: active ? '#ffffff' : THEME.TEXT_DIM,
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Scopes Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2">
          {(mode === 'multi' || mode === 'waveform' || mode === 'parade') && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]" style={{ color: THEME.TEXT_DIM }}>
                <span>
                  {mode === 'waveform'
                    ? 'Forma de onda (Luma IRE)'
                    : mode === 'parade'
                    ? 'Desfile RGB'
                    : traceType === 'parade'
                    ? 'Desfile RGB'
                    : 'Forma de onda Luma'}
                </span>
                <div className="flex items-center gap-1.5">
                  {mode === 'multi' && (
                    <button
                      type="button"
                      onClick={() => setTraceType((t) => (t === 'parade' ? 'waveform' : 'parade'))}
                      className="text-[9.5px] underline hover:opacity-100 opacity-80 cursor-default"
                      style={{ color: THEME.ACCENT }}
                    >
                      {traceType === 'parade' ? 'Ver Onda Y' : 'Ver RGB'}
                    </button>
                  )}
                  <span className="font-mono tabular-nums text-[9.5px]" style={{ color: THEME.TEXT_FAINT }}>
                    {stats.minIre}–{stats.maxIre} IRE
                  </span>
                </div>
              </div>
              <canvas
                ref={waveCanvasRef}
                width={276}
                height={mode === 'multi' ? 112 : 220}
                className="w-full rounded border block"
                style={{ borderColor: THEME.SURFACE_BORDER }}
              />
            </div>
          )}

          {(mode === 'multi' || mode === 'vectorscope') && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]" style={{ color: THEME.TEXT_DIM }}>
                <span>Vectorscopio (Cb / Cr)</span>
                <span className="text-[9.5px]" style={{ color: 'rgba(255, 198, 130, 0.88)' }}>
                  Línea de piel
                </span>
              </div>
              <canvas
                ref={vectorCanvasRef}
                width={276}
                height={mode === 'multi' ? 156 : 250}
                className="w-full rounded border block"
                style={{ borderColor: THEME.SURFACE_BORDER }}
              />
            </div>
          )}

          {(mode === 'multi' || mode === 'histogram') && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]" style={{ color: THEME.TEXT_DIM }}>
                <span>Histograma RGB / Luma</span>
                <span className="font-mono tabular-nums text-[9.5px]" style={{ color: THEME.TEXT_FAINT }}>
                  N:{stats.clipLowPct}% · B:{stats.clipHighPct}%
                </span>
              </div>
              <canvas
                ref={histCanvasRef}
                width={276}
                height={mode === 'multi' ? 86 : 190}
                className="w-full rounded border block"
                style={{ borderColor: THEME.SURFACE_BORDER }}
              />
            </div>
          )}
        </div>
      </div>
    );
  },
);
VideoScopesPanel.displayName = 'VideoScopesPanel';
