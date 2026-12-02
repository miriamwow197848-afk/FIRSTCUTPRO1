import React, { useEffect, useRef, useState } from 'react';
import { Clip } from '../model';
import { THEME } from '../theme';

export interface TimelineContextMenuProps {
  x: number;
  y: number;
  clip: Clip | null;
  selectionCount: number;
  canSeparateAudio: boolean;
  canRevealInBrowser: boolean;
  onNewCompoundClip: () => void;
  onBreakApartCompound: () => void;
  onChangeDuration: () => void;
  onSetSpeed: (speed: number) => void;
  onOpenCustomSpeed: () => void;
  onToggleReverse: () => void;
  onResetSpeed: () => void;
  onDetachAudio: () => void;
  onToggleMute: () => void;
  onToggleEnabled: () => void;
  onBladeAtPlayhead: () => void;
  onHoldFrame?: () => void;
  onAddTransition: () => void;
  onDuplicateClip: () => void;
  onRenameClip: () => void;
  onRevealInBrowser: () => void;
  onDelete: () => void;
  onAddMarker: () => void;
  onGoStart: () => void;
  onGoEnd: () => void;
  onFitTimeline: () => void;
  onClose: () => void;
}

const MenuItem: React.FC<{
  label: string;
  shortcut?: string;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  hasSubmenu?: boolean;
  onMouseEnter?: () => void;
  onClick?: () => void;
}> = ({
  label,
  shortcut,
  checked,
  disabled,
  danger,
  hasSubmenu,
  onMouseEnter,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onMouseEnter={onMouseEnter}
    onClick={() => {
      if (!disabled) onClick?.();
    }}
    className="w-full px-2.5 py-[4px] flex items-center justify-between text-left text-[12px] rounded-[4px] transition-colors cursor-default disabled:opacity-40"
    style={{
      color: danger && !disabled ? '#ff6961' : THEME.TEXT,
    }}
    onMouseOver={(e) => {
      if (!disabled) {
        e.currentTarget.style.backgroundColor = THEME.ACCENT_DIM;
        e.currentTarget.style.color = '#ffffff';
      }
    }}
    onMouseOut={(e) => {
      e.currentTarget.style.backgroundColor = 'transparent';
      e.currentTarget.style.color = danger && !disabled ? '#ff6961' : THEME.TEXT;
    }}
  >
    <span className="flex items-center gap-2 truncate">
      <span className="w-3 text-[11px] inline-flex justify-center">
        {checked ? '✓' : ''}
      </span>
      <span className="truncate">{label}</span>
    </span>
    <span className="ml-4 text-[11px] font-mono opacity-75 shrink-0">
      {hasSubmenu ? '▸' : shortcut ?? ''}
    </span>
  </button>
);

const Separator: React.FC = () => (
  <div className="my-1 mx-1.5 h-px" style={{ backgroundColor: THEME.HAIRLINE }} />
);

export const TimelineContextMenu: React.FC<TimelineContextMenuProps> = ({
  x,
  y,
  clip,
  selectionCount,
  canSeparateAudio,
  canRevealInBrowser,
  onNewCompoundClip,
  onBreakApartCompound,
  onChangeDuration,
  onSetSpeed,
  onOpenCustomSpeed,
  onToggleReverse,
  onResetSpeed,
  onDetachAudio,
  onToggleMute,
  onToggleEnabled,
  onBladeAtPlayhead,
  onHoldFrame,
  onAddTransition,
  onDuplicateClip,
  onRenameClip,
  onRevealInBrowser,
  onDelete,
  onAddMarker,
  onGoStart,
  onGoEnd,
  onFitTimeline,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [speedOpen, setSpeedOpen] = useState(false);

  const menuW = 272;
  const menuH = clip ? 416 : 210;
  const clampedX = Math.max(8, Math.min(x, window.innerWidth - menuW - 8));
  const clampedY = Math.max(8, Math.min(y, window.innerHeight - menuH - 8));
  const flipSubmenuLeft = clampedX + menuW + 220 > window.innerWidth;

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const curSpeed = clip?.speed ?? 1;
  const isReversed = Boolean(clip?.reversed);
  const isCompound = clip?.kind.type === 'compound';
  const speedApprox = (target: number) => Math.abs(curSpeed - target) < 0.01;

  const act = (fn: () => void) => () => {
    onClose();
    fn();
  };

  return (
    <div
      ref={menuRef}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 p-1 rounded-[8px] border shadow-2xl select-none"
      style={{
        left: clampedX,
        top: clampedY,
        width: menuW,
        backgroundColor: THEME.MENU_BG,
        borderColor: THEME.MENU_BORDER,
        boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
      }}
    >
      {clip ? (
        <>
          <MenuItem
            label="Nuevo clip compuesto…"
            shortcut="Alt+G"
            disabled={selectionCount === 0}
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onNewCompoundClip)}
          />
          {isCompound && selectionCount <= 1 && (
            <MenuItem
              label="Desagrupar elementos de clip"
              onMouseEnter={() => setSpeedOpen(false)}
              onClick={act(onBreakApartCompound)}
            />
          )}
          <Separator />

          <MenuItem
            label="Cambiar duración…"
            shortcut="Ctrl+D"
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onChangeDuration)}
          />

          <div
            className="relative"
            onMouseEnter={() => setSpeedOpen(true)}
            onMouseLeave={() => setSpeedOpen(false)}
          >
            <MenuItem
              label="Cambiar velocidad"
              hasSubmenu
              onClick={() => setSpeedOpen((v) => !v)}
            />
            {speedOpen && (
              <div
                className="absolute top-[-4px] w-[212px] p-1 rounded-[8px] border shadow-2xl"
                style={{
                  left: flipSubmenuLeft ? -214 : menuW - 10,
                  backgroundColor: THEME.MENU_BG,
                  borderColor: THEME.MENU_BORDER,
                  boxShadow: '0 14px 32px rgba(0,0,0,0.45)',
                }}
              >
                <MenuItem
                  label="Normal (100%)"
                  checked={speedApprox(1) && !isReversed}
                  onClick={act(() => onSetSpeed(1))}
                />
                <Separator />
                <MenuItem
                  label="Lento (50%)"
                  checked={speedApprox(0.5)}
                  onClick={act(() => onSetSpeed(0.5))}
                />
                <MenuItem
                  label="Lento (25%)"
                  checked={speedApprox(0.25)}
                  onClick={act(() => onSetSpeed(0.25))}
                />
                <MenuItem
                  label="Lento (10%)"
                  checked={speedApprox(0.1)}
                  onClick={act(() => onSetSpeed(0.1))}
                />
                <Separator />
                <MenuItem
                  label="Rápido (2× · 200%)"
                  checked={speedApprox(2)}
                  onClick={act(() => onSetSpeed(2))}
                />
                <MenuItem
                  label="Rápido (4× · 400%)"
                  checked={speedApprox(4)}
                  onClick={act(() => onSetSpeed(4))}
                />
                <MenuItem
                  label="Rápido (8× · 800%)"
                  checked={speedApprox(8)}
                  onClick={act(() => onSetSpeed(8))}
                />
                <Separator />
                <MenuItem
                  label="Personalizada…"
                  onClick={act(onOpenCustomSpeed)}
                />
                <MenuItem
                  label="Invertir clip"
                  checked={isReversed}
                  onClick={act(onToggleReverse)}
                />
                <Separator />
                <MenuItem
                  label="Restablecer velocidad"
                  disabled={speedApprox(1) && !isReversed}
                  onClick={act(onResetSpeed)}
                />
              </div>
            )}
          </div>

          <Separator />
          <MenuItem
            label="Separar audio"
            disabled={!canSeparateAudio}
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onDetachAudio)}
          />
          <MenuItem
            label={clip.muted ? 'Activar audio' : 'Silenciar audio'}
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onToggleMute)}
          />
          <MenuItem
            label={clip.enabled ? 'Desactivar clip' : 'Activar clip'}
            shortcut="V"
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onToggleEnabled)}
          />

          <Separator />
          <MenuItem
            label="Cortar en el cabezal"
            shortcut="Ctrl+B"
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onBladeAtPlayhead)}
          />
          {onHoldFrame && clip.kind.type !== 'placeholder' && clip.kind.type !== 'title' && (
            <MenuItem
              label="Congelar fotograma"
              shortcut="Shift+H"
              onMouseEnter={() => setSpeedOpen(false)}
              onClick={act(onHoldFrame)}
            />
          )}
          <MenuItem
            label="Añadir disolución cruzada"
            shortcut="Ctrl+T"
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onAddTransition)}
          />
          <MenuItem
            label="Duplicar clip"
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onDuplicateClip)}
          />
          <MenuItem
            label="Renombrar clip…"
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onRenameClip)}
          />
          <MenuItem
            label="Mostrar en el explorador"
            disabled={!canRevealInBrowser}
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onRevealInBrowser)}
          />

          <Separator />
          <MenuItem
            label={selectionCount > 1 ? `Eliminar (${selectionCount} clips)` : 'Eliminar'}
            shortcut="Supr"
            danger
            onMouseEnter={() => setSpeedOpen(false)}
            onClick={act(onDelete)}
          />
        </>
      ) : (
        <>
          {selectionCount > 0 && (
            <>
              <MenuItem
                label={`Nuevo clip compuesto (${selectionCount})…`}
                shortcut="Alt+G"
                onClick={act(onNewCompoundClip)}
              />
              <Separator />
            </>
          )}
          <MenuItem label="Añadir marcador en el cabezal" shortcut="M" onClick={act(onAddMarker)} />
          <MenuItem label="Cortar en el cabezal" shortcut="Ctrl+B" onClick={act(onBladeAtPlayhead)} />
          <Separator />
          <MenuItem label="Ir al inicio" shortcut="Inicio" onClick={act(onGoStart)} />
          <MenuItem label="Ir al final" shortcut="Fin" onClick={act(onGoEnd)} />
          <MenuItem label="Ajustar línea de tiempo" shortcut="Shift+Z" onClick={act(onFitTimeline)} />
        </>
      )}
    </div>
  );
};
