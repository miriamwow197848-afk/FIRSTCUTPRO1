import React from 'react';
import { AppSkin, SKIN_OPTIONS, THEME } from '../theme';
import { BrowserTab } from '../types';

interface ToolbarProps {
  skin: AppSkin;
  showBrowser: boolean;
  browserTab: BrowserTab;
  showInspector: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  width: number;
  height: number;
  fps: number;
  reframeGuides?: boolean;
  importingCount: number;
  onChangeSkin: (skin: AppSkin) => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onToggleBrowser: () => void;
  onSelectTab: (tab: BrowserTab) => void;
  onImport: () => void;
  onNewProjectFromTemplate?: () => void;
  onToggleAspectRatio?: () => void;
  onToggleReframeGuides?: () => void;
  onToggleInspector: () => void;
  onExport: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  skin,
  showBrowser,
  browserTab,
  showInspector,
  canGoBack,
  canGoForward,
  width,
  height,
  fps,
  reframeGuides = false,
  importingCount,
  onChangeSkin,
  onGoBack,
  onGoForward,
  onToggleBrowser,
  onSelectTab,
  onImport,
  onNewProjectFromTemplate,
  onToggleAspectRatio,
  onToggleReframeGuides,
  onToggleInspector,
  onExport,
}) => {
  const tabs: { id: BrowserTab; label: string }[] = [
    { id: 'Media', label: 'Contenido' },
    { id: 'Audio', label: 'Sonido' },
    { id: 'Effects', label: 'Efectos' },
    { id: 'Filters', label: 'Filtros' },
    { id: 'Transitions', label: 'Transiciones' },
    { id: 'Titles', label: 'Títulos' },
    { id: 'Subtitles', label: 'Subtítulos' },
  ];

  const isHorizontal = width >= height;
  const aspectLabel = isHorizontal ? '16:9 → 9:16' : '9:16 → 16:9';

  const toolBtn = (label: string, active: boolean, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className="h-[22px] min-w-[52px] px-2 rounded-[4px] text-[12px] flex items-center justify-center transition-colors cursor-default hover:bg-[var(--t-surface-hover)]"
      style={{
        backgroundColor: active ? THEME.ACCENT_DIM : 'transparent',
        color: active ? '#ffffff' : THEME.TEXT,
      }}
    >
      {label}
    </button>
  );

  return (
    <div
      className="fcp-toolbar h-[42px] shrink-0 flex items-center justify-between px-2 border-b select-none"
      style={{ backgroundColor: THEME.TOOLBAR, borderColor: THEME.BORDER }}
    >
      <div className="flex items-center gap-0.5 min-w-0">
        <button
          type="button"
          title="Proyecto anterior"
          disabled={!canGoBack}
          onClick={onGoBack}
          className="px-1.5 text-[17px] leading-none opacity-75 hover:enabled:opacity-100 disabled:opacity-25 cursor-default"
          style={{ color: THEME.TEXT }}
        >
          ‹
        </button>
        <button
          type="button"
          title="Proyecto siguiente"
          disabled={!canGoForward}
          onClick={onGoForward}
          className="px-1.5 text-[17px] leading-none opacity-75 hover:enabled:opacity-100 disabled:opacity-25 cursor-default"
          style={{ color: THEME.TEXT }}
        >
          ›
        </button>
        <div className="w-px h-[18px] mx-1" style={{ backgroundColor: THEME.HAIRLINE }} />
        {toolBtn('Bibliotecas', showBrowser, onToggleBrowser)}
        {tabs.map((tab) =>
          toolBtn(tab.label, showBrowser && browserTab === tab.id, () => onSelectTab(tab.id)),
        )}
        <div className="w-px h-[18px] mx-1" style={{ backgroundColor: THEME.HAIRLINE }} />
        {toolBtn('Importar…', false, onImport)}
        {onNewProjectFromTemplate && toolBtn('Plantillas', false, onNewProjectFromTemplate)}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {importingCount > 0 && (
          <span className="text-[10px]" style={{ color: THEME.ACCENT }}>
            Importando {importingCount}…
          </span>
        )}

        {/* Theme / Skin switcher: Oscuro | Claro | Windows */}
        <div
          className="flex items-center rounded-[5px] border p-[2px] gap-0.5"
          style={{
            backgroundColor: THEME.INPUT,
            borderColor: THEME.SURFACE_BORDER,
          }}
          title="Cambiar tema / skin de la interfaz"
        >
          {SKIN_OPTIONS.map((opt) => {
            const active = skin === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeSkin(opt.id)}
                className="h-[18px] px-1.5 rounded-[3px] text-[10.5px] font-medium flex items-center gap-1 transition-colors cursor-default"
                style={{
                  backgroundColor: active ? THEME.ACCENT_DIM : 'transparent',
                  color: active ? '#ffffff' : THEME.TEXT_DIM,
                }}
              >
                <span
                  className="w-2 h-2 rounded-full border shrink-0"
                  style={{
                    backgroundColor: opt.swatch,
                    borderColor: active ? '#ffffff' : THEME.TEXT_FAINT,
                  }}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {onToggleAspectRatio && (
          <button
            type="button"
            onClick={onToggleAspectRatio}
            title="Reencuadre rápido: alternar formato 16:9 ↔ 9:16 (Alt+R)"
            className="h-[22px] px-2 rounded-[4px] border text-[10.5px] font-medium flex items-center gap-1 cursor-default hover:brightness-110"
            style={{
              backgroundColor: THEME.SURFACE,
              borderColor: THEME.SURFACE_BORDER,
              color: THEME.TEXT,
            }}
          >
            <span>{isHorizontal ? '▭' : '▯'}</span>
            <span>{aspectLabel}</span>
          </button>
        )}
        {onToggleReframeGuides && (
          <button
            type="button"
            onClick={onToggleReframeGuides}
            title="Mostrar/ocultar guías de encuadre y regla de tercios en el visor"
            className="h-[22px] px-1.5 rounded-[4px] border text-[10.5px] cursor-default hover:brightness-110"
            style={{
              backgroundColor: reframeGuides ? THEME.ACCENT_DIM : THEME.SURFACE,
              borderColor: reframeGuides ? THEME.ACCENT : THEME.SURFACE_BORDER,
              color: reframeGuides ? '#ffffff' : THEME.TEXT_DIM,
            }}
          >
            Guías
          </button>
        )}
        <span className="text-[10px] hidden xl:inline" style={{ color: THEME.TEXT_FAINT }}>
          {width}×{height} &nbsp;{fps.toFixed(2)} fps
        </span>
        {toolBtn('Inspector', showInspector, onToggleInspector)}
        <button
          type="button"
          onClick={onExport}
          title="Compartir / exportar el proyecto"
          className="h-[22px] min-w-[66px] px-3 rounded-[4px] text-[12px] text-white cursor-default hover:brightness-110"
          style={{ backgroundColor: THEME.ACCENT_DIM }}
        >
          Exportar
        </button>
      </div>
    </div>
  );
};
