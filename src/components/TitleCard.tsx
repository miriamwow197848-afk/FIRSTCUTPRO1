import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import type { TitleTemplate } from '../data/titleCatalog';
import { drawAdvancedTitleToCanvas } from '../titleRender';

interface TitleCardProps {
  template: TitleTemplate;
  isSelected: boolean;
  onSelect: (tpl: TitleTemplate) => void;
  onApply: (tpl: TitleTemplate) => void;
  onDragStartTitle?: (tpl: TitleTemplate) => void;
  onDragEndTitle?: () => void;
}

const PREVIEW_W = 320;
const PREVIEW_H = 180;

function paintStudioBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, accentHex: string): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#101218');
  grad.addColorStop(0.55, '#171a24');
  grad.addColorStop(1, '#0c0d12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle radial accent glow in background
  const rad = ctx.createRadialGradient(w * 0.5, h * 0.45, 4, w * 0.5, h * 0.45, w * 0.6);
  rad.addColorStop(0, `${accentHex}22`);
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Subtle video-safe rule lines for FCP reference
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  ctx.strokeRect(w * 0.05, h * 0.06, w * 0.9, h * 0.88);
}

export const TitleCard: React.FC<TitleCardProps> = ({
  template,
  isSelected,
  onSelect,
  onApply,
  onDragStartTitle,
  onDragEndTitle,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        setVisible(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: '80px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const previewDur = 3.6;
    const drawAt = (t: number) => {
      paintStudioBackdrop(ctx, PREVIEW_W, PREVIEW_H, template.accentHex);
      drawAdvancedTitleToCanvas(ctx, template.spec, t, previewDur, PREVIEW_W, PREVIEW_H);
    };

    if (!visible) {
      drawAt(1.65);
      return;
    }

    let raf = 0;
    let lastDraw = 0;
    const startMs = performance.now();
    const intervalMs = hovered ? 32 : 48; // ~30fps on hover, ~20fps idle loop

    const tick = (now: number) => {
      if (now - lastDraw >= intervalMs) {
        lastDraw = now;
        const elapsed = ((now - startMs) / 1000) % previewDur;
        drawAt(elapsed);
      }
      raf = requestAnimationFrame(tick);
    };
    drawAt(1.65);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible, hovered, template]);

  return (
    <div
      ref={cardRef}
      draggable
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-fdpro-title-id', template.id);
        e.dataTransfer.setData('text/plain', template.id);
        e.dataTransfer.effectAllowed = 'copy';
        onSelect(template);
        onDragStartTitle?.(template);
      }}
      onDragEnd={() => onDragEndTitle?.()}
      onClick={() => onSelect(template)}
      onDoubleClick={() => onApply(template)}
      title={`${template.name} — Arrastra a la línea de tiempo o haz doble clic para añadir`}
      className="group relative flex flex-col rounded-lg border text-left transition-all cursor-grab active:cursor-grabbing overflow-hidden"
      style={{
        backgroundColor: isSelected ? 'var(--t-card-selected)' : 'var(--t-card)',
        borderColor: isSelected ? 'var(--t-accent)' : 'var(--t-surface-border)',
        boxShadow: isSelected ? '0 0 0 1px var(--t-accent)' : undefined,
      }}
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[var(--t-viewer-bg)]">
        <canvas
          ref={canvasRef}
          width={PREVIEW_W}
          height={PREVIEW_H}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />

        <div className="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-1">
          <span
            className="h-2 w-2 rounded-full ring-1 ring-black/60"
            style={{ backgroundColor: template.accentHex }}
          />
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onApply(template);
          }}
          title="Añadir título a la línea de tiempo"
          className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/65 text-white/95 opacity-0 group-hover:opacity-100 hover:bg-[var(--t-badge-bg)] hover:text-[var(--t-badge-text)] transition-all cursor-default"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-col gap-0.5 px-2 py-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-[11px] font-semibold text-[var(--t-text)]">
            {template.name}
          </span>
          <span className="shrink-0 text-[9.5px] font-medium text-[var(--t-text-faint)]">
            {template.category}
          </span>
        </div>
        <p className="line-clamp-1 text-[10px] leading-tight text-[var(--t-text-dim)]">
          {template.description}
        </p>
      </div>
    </div>
  );
};
