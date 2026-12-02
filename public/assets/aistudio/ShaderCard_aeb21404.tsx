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
}

export const ShaderCard: React.FC<ShaderCardProps> = ({
  pkg,
  isSelected,
  isApplied,
  onSelect,
  onQuickApply,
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
      onClick={() => onSelect(pkg)}
      className={`group relative flex flex-col rounded-lg border text-left transition-all cursor-pointer overflow-hidden ${
        isSelected
          ? 'border-[#CBF53F] bg-[#26262B] shadow-[0_0_0_1px_rgba(203,245,63,0.4)]'
          : isApplied
            ? 'border-[#CBF53F]/50 bg-[#1E1E22] hover:border-[#CBF53F]/80'
            : 'border-white/8 bg-[#19191B] hover:border-white/20 hover:bg-[#212123]'
      }`}
    >
      {/* Thumbnail preview */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#0E0E10]">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={pkg.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            draggable={false}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#141418]">
            <span className="h-2 w-2 rounded-full bg-white/20 animate-pulse" />
          </div>
        )}

        {/* Top-left subtle kind dot & multi-pass count */}
        <div className="pointer-events-none absolute left-1.5 top-1.5 flex items-center gap-1">
          <span
            className="h-2 w-2 rounded-full ring-1 ring-black/60"
            style={{ backgroundColor: kindAccent }}
          />
          {pkg.passes.length > 0 && (
            <span className="flex items-center gap-0.5 rounded bg-black/70 px-1 py-0.5 text-[9px] font-medium text-white/85 backdrop-blur-xs tnum">
              <Layers className="h-2.5 w-2.5" />
              {pkg.passes.length + 1}
            </span>
          )}
        </div>

        {/* Quick add / active button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickApply(pkg);
          }}
          title={pkg.kind === 'transition' ? 'Usar transición' : isApplied ? 'Añadir otra capa' : 'Aplicar'}
          className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md transition-all ${
            isApplied
              ? 'bg-[#CBF53F] text-[#15220A] shadow-sm'
              : 'bg-black/65 text-white/90 opacity-0 group-hover:opacity-100 hover:bg-[#CBF53F] hover:text-[#15220A]'
          }`}
        >
          {isApplied ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : <Plus className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Info footer */}
      <div className="flex flex-col gap-0.5 px-2.5 py-2">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-[12px] font-semibold text-[#F5F5F7]">
            {pkg.name}
          </span>
          <span className="shrink-0 text-[10px] font-medium text-[#6E6E73]">
            {pkg.category}
          </span>
        </div>
        <p className="line-clamp-1 text-[10.5px] leading-tight text-[#A1A1A6]">
          {pkg.description}
        </p>
      </div>
    </div>
  );
};
