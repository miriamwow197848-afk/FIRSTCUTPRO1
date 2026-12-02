import React, { useEffect, useRef, useState } from 'react';
import { Check, Layers, Plus } from 'lucide-react';
import type { EffectPackage } from '../types/effects';
import { thumbnailGenerator } from '../engine/thumbnailCache';

interface ShaderCardProps {
  pkg: EffectPackage;
  isSelected: boolean;
  isApplied: boolean;
  onSelect: (pkg: EffectPackage) => void;
  onQuickApply: (pkg: EffectPackage) => void;
  onDragStartShader?: (pkg: EffectPackage) => void;
  onDragEndShader?: () => void;
}

export const ShaderCard: React.FC<ShaderCardProps> = ({
  pkg,
  isSelected,
  isApplied,
  onSelect,
  onQuickApply,
  onDragStartShader,
  onDragEndShader,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(() => thumbnailGenerator.getThumbnail(pkg));
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const update = () => {
      const url = thumbnailGenerator.getThumbnail(pkg);
      if (url) setThumbUrl(url);
    };
    update();
    return thumbnailGenerator.subscribe(update);
  }, [visible, pkg]);

  const kindAccent =
    pkg.kind === 'effect'
      ? '#F2674F'
      : pkg.kind === 'filter'
        ? '#6D63E8'
        : '#8FC23A';

  return (
    <div
      ref={cardRef}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-fdpro-shader-id', pkg.id);
        e.dataTransfer.setData('text/plain', pkg.id);
        e.dataTransfer.effectAllowed = 'copy';
        onSelect(pkg);
        onDragStartShader?.(pkg);
      }}
      onDragEnd={() => onDragEndShader?.()}
      onClick={() => onSelect(pkg)}
      onDoubleClick={() => onQuickApply(pkg)}
      title={
        pkg.kind === 'transition'
          ? `${pkg.name} — Arrastra sobre un corte o haz doble clic para aplicar`
          : `${pkg.name} — Arrastra sobre un clip o haz doble clic para aplicar`
      }
      className="group relative flex flex-col rounded-lg border text-left transition-all cursor-grab active:cursor-grabbing overflow-hidden"
      style={{
        backgroundColor: isSelected ? 'var(--t-card-selected)' : 'var(--t-card)',
        borderColor: isSelected || isApplied ? 'var(--t-accent)' : 'var(--t-surface-border)',
        boxShadow: isSelected ? '0 0 0 1px var(--t-accent)' : undefined,
      }}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--t-viewer-bg)]">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={pkg.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            draggable={false}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[var(--t-input)]">
            <span className="h-2 w-2 rounded-full bg-white/25 animate-pulse" />
          </div>
        )}

        <div className="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-1">
          <span
            className="h-2 w-2 rounded-full ring-1 ring-black/60"
            style={{ backgroundColor: kindAccent }}
          />
          {pkg.passes.length > 0 && (
            <span className="flex items-center gap-0.5 rounded bg-black/70 px-1 py-0.5 text-[9px] font-medium text-white/90 tnum">
              <Layers className="h-2.5 w-2.5" />
              {pkg.passes.length + 1}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickApply(pkg);
          }}
          title={pkg.kind === 'transition' ? 'Usar transición' : isApplied ? 'Añadir otra capa' : 'Aplicar'}
          className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md transition-all ${
            isApplied
              ? 'bg-[var(--t-badge-bg)] text-[var(--t-badge-text)] shadow-sm'
              : 'bg-black/65 text-white/95 opacity-0 group-hover:opacity-100 hover:bg-[var(--t-badge-bg)] hover:text-[var(--t-badge-text)]'
          }`}
        >
          {isApplied ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : <Plus className="h-3.5 w-3.5" />}
        </button>
      </div>

      <div className="flex flex-col gap-0.5 px-2 py-1.5">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-[11px] font-semibold text-[var(--t-text)]">
            {pkg.name}
          </span>
          <span className="shrink-0 text-[9.5px] font-medium text-[var(--t-text-faint)]">
            {pkg.category}
          </span>
        </div>
        <p className="line-clamp-1 text-[10px] leading-tight text-[var(--t-text-dim)]">
          {pkg.description}
        </p>
      </div>
    </div>
  );
};
