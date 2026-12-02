import React, { useEffect, useRef, useState } from 'react';
import { AppSkin, SKIN_OPTIONS, THEME } from '../theme';

interface MenuItem {
  label?: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  separator?: boolean;
  onClick?: () => void;
}

interface MenuBarProps {
  libraryName: string;
  eventName: string;
  projectName: string;
  skin: AppSkin;
  canCloseLibrary: boolean;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  showInspector: boolean;
  showBrowser: boolean;
  snapping: boolean;
  skimming: boolean;
  onChangeSkin: (skin: AppSkin) => void;
  onNewProject: () => void;
  onNewProjectFromTemplate?: () => void;
  onNewEvent: () => void;
  onNewLibrary: () => void;
  onCloseLibrary: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onImportMedia: () => void;
  onExportVideo: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDelete: () => void;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onClearInOut: () => void;
  onAppend: () => void;
  onInsert: () => void;
  onOverwrite: () => void;
  onConnect: () => void;
  onBlade: () => void;
  onTransition: () => void;
  onAddTitle: (lowerThird: boolean) => void;
  onToggleEnabled: () => void;
  onToggleMarker: () => void;
  onSetIn: () => void;
  onSetOut: () => void;
  onGotoEdit: (forward: boolean) => void;
  onToggleInspector: () => void;
  onToggleBrowser: () => void;
  onToggleSnapping: () => void;
  onToggleSkimming: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitTimeline: () => void;
  onHoldFrame?: () => void;
  onToggleAspectRatio?: () => void;
  onShowHelp: () => void;
  onShowAbout: () => void;
  onShowSplash?: () => void;
}

export const MenuBar: React.FC<MenuBarProps> = (props) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  const menus: { title: string; items: MenuItem[] }[] = [
    {
      title: 'Archivo',
      items: [
        { label: 'Nuevo proyecto…', shortcut: 'Ctrl+N', onClick: props.onNewProject },
        ...(props.onNewProjectFromTemplate
          ? [
              {
                label: 'Nuevo proyecto desde plantilla…',
                shortcut: 'Ctrl+Shift+N',
                onClick: props.onNewProjectFromTemplate,
              },
            ]
          : []),
        { label: 'Nuevo evento…', shortcut: 'Alt+N', onClick: props.onNewEvent },
        { label: 'Nueva biblioteca…', onClick: props.onNewLibrary },
        { separator: true },
        { label: 'Abrir proyecto (.fdpro)…', shortcut: 'Ctrl+O', onClick: props.onOpenProject },
        { label: 'Guardar proyecto (.fdpro)…', shortcut: 'Ctrl+S', onClick: props.onSaveProject },
        { label: 'Cerrar biblioteca', disabled: !props.canCloseLibrary, onClick: props.onCloseLibrary },
        { separator: true },
        { label: 'Importar multimedia…', shortcut: 'Ctrl+I', onClick: props.onImportMedia },
        { label: 'Exportar vídeo…', shortcut: 'Ctrl+E', onClick: props.onExportVideo },
      ],
    },
    {
      title: 'Edición',
      items: [
        { label: 'Deshacer', shortcut: 'Ctrl+Z', disabled: !props.canUndo, onClick: props.onUndo },
        { label: 'Rehacer', shortcut: 'Ctrl+Shift+Z', disabled: !props.canRedo, onClick: props.onRedo },
        { separator: true },
        { label: 'Eliminar', shortcut: 'Supr', disabled: !props.hasSelection, onClick: props.onDelete },
        { label: 'Seleccionar todos los clips', onClick: props.onSelectAll },
        { label: 'Deseleccionar todo', onClick: props.onDeselectAll },
        { separator: true },
        { label: 'Borrar entrada/salida', onClick: props.onClearInOut },
      ],
    },
    {
      title: 'Clip',
      items: [
        { label: 'Añadir al final', shortcut: 'E', onClick: props.onAppend },
        { label: 'Insertar', shortcut: 'W', onClick: props.onInsert },
        { label: 'Sobrescribir', shortcut: 'D', onClick: props.onOverwrite },
        { label: 'Conectar a la línea principal', shortcut: 'Q', onClick: props.onConnect },
        { separator: true },
        { label: 'Cortar en el cabezal', shortcut: 'Ctrl+B', onClick: props.onBlade },
        ...(props.onHoldFrame
          ? [{ label: 'Congelar fotograma', shortcut: 'Shift+H', onClick: props.onHoldFrame }]
          : []),
        { label: 'Disolución cruzada en punto de corte', shortcut: 'Ctrl+T', onClick: props.onTransition },
        { label: 'Añadir título', shortcut: 'Ctrl+Shift+T', onClick: () => props.onAddTitle(false) },
        { label: 'Añadir tercio inferior', onClick: () => props.onAddTitle(true) },
        ...(props.onToggleAspectRatio
          ? [{ label: 'Reencuadre rápido (16:9 ↔ 9:16)', shortcut: 'Alt+R', onClick: props.onToggleAspectRatio }]
          : []),
        { separator: true },
        {
          label: 'Activar / Desactivar',
          shortcut: 'V',
          disabled: !props.hasSelection,
          onClick: props.onToggleEnabled,
        },
      ],
    },
    {
      title: 'Marca',
      items: [
        { label: 'Añadir marcador', shortcut: 'M', onClick: props.onToggleMarker },
        { label: 'Marcar entrada', shortcut: 'I', onClick: props.onSetIn },
        { label: 'Marcar salida', shortcut: 'O', onClick: props.onSetOut },
        { label: 'Borrar entrada/salida', onClick: props.onClearInOut },
        { separator: true },
        { label: 'Siguiente corte', shortcut: 'Ctrl+→', onClick: () => props.onGotoEdit(true) },
        { label: 'Corte anterior', shortcut: 'Ctrl+←', onClick: () => props.onGotoEdit(false) },
      ],
    },
    {
      title: 'Visualización',
      items: [
        {
          label: 'Mostrar inspector',
          shortcut: 'Ctrl+4',
          checked: props.showInspector,
          onClick: props.onToggleInspector,
        },
        {
          label: 'Mostrar explorador',
          shortcut: 'Ctrl+3',
          checked: props.showBrowser,
          onClick: props.onToggleBrowser,
        },
        { separator: true },
        { label: 'Ajuste magnético', shortcut: 'N', checked: props.snapping, onClick: props.onToggleSnapping },
        { label: 'Exploración (Skimming)', shortcut: 'S', checked: props.skimming, onClick: props.onToggleSkimming },
        { separator: true },
        ...SKIN_OPTIONS.map((opt) => ({
          label: `Tema: ${opt.label}`,
          checked: props.skin === opt.id,
          onClick: () => props.onChangeSkin(opt.id),
        })),
        { separator: true },
        { label: 'Acercar', shortcut: 'Ctrl++', onClick: props.onZoomIn },
        { label: 'Alejar', shortcut: 'Ctrl+-', onClick: props.onZoomOut },
        { label: 'Ajustar línea de tiempo', shortcut: 'Shift+Z', onClick: props.onFitTimeline },
      ],
    },
    {
      title: 'Ayuda',
      items: [
        { label: 'Atajos de teclado', onClick: props.onShowHelp },
        ...(props.onShowSplash
          ? [{ label: 'Pantalla de inicio', onClick: props.onShowSplash }]
          : []),
        { label: 'Acerca de First Cut Pro', onClick: props.onShowAbout },
      ],
    },
  ];

  return (
    <div
      ref={barRef}
      className="fcp-menubar h-[28px] shrink-0 flex items-center justify-between px-2 border-b select-none z-30"
      style={{ backgroundColor: THEME.MENUBAR, borderColor: THEME.BORDER }}
    >
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={props.onShowAbout}
          title="First Cut Pro — Versión 2026"
          className="flex items-center gap-1.5 mr-1.5 px-1.5 py-0.5 rounded-[4px] hover:bg-[var(--t-surface-hover)] cursor-default"
        >
          <img
            src="/first-cut-pro-icon.png"
            alt="First Cut Pro"
            className="w-[17px] h-[17px] object-contain shrink-0 drop-shadow-sm"
            draggable={false}
          />
          <span className="text-[11.5px] font-semibold tracking-tight" style={{ color: THEME.TEXT }}>
            First Cut Pro
          </span>
        </button>

        <div className="w-px h-[14px] mr-1" style={{ backgroundColor: THEME.HAIRLINE }} />

        {menus.map((menu) => {
          const active = openMenu === menu.title;
          return (
            <div key={menu.title} className="relative">
              <button
                type="button"
                className="px-2 py-0.5 text-[12px] rounded-[4px] transition-colors cursor-default"
                style={{
                  backgroundColor: active ? THEME.MENUBAR_ACTIVE : 'transparent',
                  color: active ? THEME.MENUBAR_ACTIVE_TEXT : THEME.TEXT,
                }}
                onMouseEnter={() => {
                  if (openMenu !== null) setOpenMenu(menu.title);
                }}
                onClick={() => setOpenMenu(active ? null : menu.title)}
              >
                {menu.title}
              </button>
              {active && (
                <div
                  className="absolute left-0 top-[25px] min-w-[238px] py-1.5 px-1 rounded-[6px] border shadow-xl z-50"
                  style={{ backgroundColor: THEME.MENU_BG, borderColor: THEME.MENU_BORDER }}
                >
                  {menu.items.map((item, idx) =>
                    item.separator ? (
                      <div
                        key={idx}
                        className="my-1 mx-1.5 h-px"
                        style={{ backgroundColor: THEME.HAIRLINE }}
                      />
                    ) : (
                      <button
                        key={idx}
                        type="button"
                        disabled={item.disabled}
                        className="w-full flex items-center justify-between px-2.5 py-1 rounded-[4px] text-[12px] text-left cursor-default disabled:opacity-40 transition-colors"
                        style={{ color: THEME.TEXT }}
                        onMouseOver={(e) => {
                          if (!item.disabled) {
                            e.currentTarget.style.backgroundColor = THEME.ACCENT_DIM;
                            e.currentTarget.style.color = '#ffffff';
                          }
                        }}
                        onMouseOut={(e) => {
                          e.currentTarget.style.backgroundColor = 'transparent';
                          e.currentTarget.style.color = THEME.TEXT;
                        }}
                        onClick={() => {
                          setOpenMenu(null);
                          item.onClick?.();
                        }}
                      >
                        <span className="flex items-center gap-1.5">
                          <span className="w-3 inline-block text-center text-[10px]">
                            {item.checked ? '✓' : ''}
                          </span>
                          <span>{item.label}</span>
                        </span>
                        {item.shortcut && (
                          <span className="ml-6 text-[10.5px] opacity-65 font-mono">
                            {item.shortcut}
                          </span>
                        )}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="text-[11px] pr-1 truncate max-w-[340px]" style={{ color: THEME.TEXT_FAINT }}>
        {props.libraryName} › {props.eventName} › {props.dirty ? `${props.projectName} •` : props.projectName}
      </div>
    </div>
  );
};
