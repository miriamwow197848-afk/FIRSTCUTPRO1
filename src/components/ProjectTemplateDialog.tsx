import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BuildTemplateOptions,
  PROJECT_TEMPLATES,
  ProjectTemplateId,
  ProjectTemplateMeta,
} from '../data/projectTemplates';
import { SafeZoneGuide } from '../model';
import { THEME } from '../theme';

interface ProjectTemplateDialogProps {
  events: { id: string; name: string }[];
  defaultEventId: string;
  onConfirm: (templateId: ProjectTemplateId, options: BuildTemplateOptions) => void;
  onClose: () => void;
}

const SAFE_ZONE_OPTIONS: { id: SafeZoneGuide; label: string }[] = [
  { id: 'none', label: 'Desactivadas' },
  { id: 'instagram-reels', label: 'Instagram Reels (9:16)' },
  { id: 'tiktok', label: 'TikTok (9:16)' },
  { id: 'youtube', label: 'YouTube (16:9)' },
];

export const ProjectTemplateDialog: React.FC<ProjectTemplateDialogProps> = ({
  events,
  defaultEventId,
  onConfirm,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<ProjectTemplateId>('adventure-travel');
  const selectedMeta: ProjectTemplateMeta = useMemo(
    () => PROJECT_TEMPLATES.find((t) => t.id === selectedId) ?? PROJECT_TEMPLATES[0],
    [selectedId],
  );

  const [projectName, setProjectName] = useState<string>(selectedMeta.name);
  const [nameTouched, setNameTouched] = useState<boolean>(false);
  const [eventId, setEventId] = useState<string>(defaultEventId || events[0]?.id || '');
  const [aspectOverride, setAspectOverride] = useState<'16:9' | '9:16'>(selectedMeta.aspect);
  const [safeZoneOverride, setSafeZoneOverride] = useState<SafeZoneGuide>(
    selectedMeta.defaultSafeZone,
  );
  const [mainTitle, setMainTitle] = useState<string>(selectedMeta.defaultMainTitle);
  const [subtitle, setSubtitle] = useState<string>(selectedMeta.defaultSubtitle);

  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameInputRef.current?.focus();
    nameInputRef.current?.select();
  }, []);

  const handleSelectTemplate = (tpl: ProjectTemplateMeta) => {
    setSelectedId(tpl.id);
    if (!nameTouched) {
      setProjectName(tpl.name);
    }
    setAspectOverride(tpl.aspect);
    setSafeZoneOverride(tpl.defaultSafeZone);
    setMainTitle(tpl.defaultMainTitle);
    setSubtitle(tpl.defaultSubtitle);
  };

  const handleSubmit = () => {
    const chosenEvent = events.find((ev) => ev.id === eventId) ?? events[0];
    onConfirm(selectedId, {
      name: projectName.trim() || selectedMeta.name,
      eventId: chosenEvent?.id || defaultEventId,
      eventName: chosenEvent?.name || 'Evento',
      aspectOverride,
      safeZoneOverride,
      mainTitle,
      subtitle,
    });
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 select-none"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'SELECT') {
          e.preventDefault();
          handleSubmit();
        }
      }}
    >
      <div
        className="w-[900px] max-w-[96vw] max-h-[90vh] rounded-[10px] border shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: THEME.PANEL, borderColor: THEME.MENU_BORDER }}
      >
        {/* Title bar */}
        <div
          className="h-[34px] shrink-0 px-3.5 flex items-center justify-between border-b"
          style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
        >
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-medium" style={{ color: THEME.TEXT }}>
              Crear proyecto desde plantilla
            </span>
            <span className="text-[11px]" style={{ color: THEME.TEXT_FAINT }}>
              Formato, ritmo de cortes, color, transiciones y huecos listos para reemplazar
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] px-1.5 py-0.5 rounded hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: THEME.TEXT_DIM }}
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_320px] overflow-hidden">
          {/* Template Grid */}
          <div className="p-3.5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-r" style={{ borderColor: THEME.BORDER }}>
            {PROJECT_TEMPLATES.map((tpl) => {
              const active = tpl.id === selectedId;
              const totalDur = tpl.slots.reduce((acc, s) => acc + s.dur, 0);
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl)}
                  onDoubleClick={() => {
                    handleSelectTemplate(tpl);
                    onConfirm(tpl.id, {
                      name: nameTouched ? projectName.trim() || tpl.name : tpl.name,
                      eventId: (events.find((ev) => ev.id === eventId) ?? events[0])?.id || defaultEventId,
                      eventName: (events.find((ev) => ev.id === eventId) ?? events[0])?.name || 'Evento',
                      aspectOverride: tpl.aspect,
                      safeZoneOverride: tpl.defaultSafeZone,
                      mainTitle: tpl.defaultMainTitle,
                      subtitle: tpl.defaultSubtitle,
                    });
                  }}
                  className="text-left rounded-[7px] border p-3 transition-colors flex flex-col justify-between gap-2.5 cursor-default"
                  style={{
                    backgroundColor: active ? THEME.CARD_SELECTED : THEME.CARD,
                    borderColor: active ? THEME.ACCENT : THEME.SURFACE_BORDER,
                  }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold truncate" style={{ color: THEME.TEXT }}>
                          {tpl.name}
                        </div>
                        <div className="text-[10.5px] mt-0.5 truncate" style={{ color: tpl.accentHex }}>
                          {tpl.tagline}
                        </div>
                      </div>
                      <span
                        className="shrink-0 px-1.5 py-0.5 rounded-[3px] font-mono text-[10px] border"
                        style={{
                          backgroundColor: THEME.INPUT,
                          borderColor: THEME.SURFACE_BORDER,
                          color: THEME.TEXT,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {tpl.aspect} · {tpl.fps}p
                      </span>
                    </div>

                    <p className="text-[11px] leading-snug mt-2" style={{ color: THEME.TEXT_DIM }}>
                      {tpl.description}
                    </p>
                  </div>

                  {/* Visual cut rhythm strip */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1 h-[14px]">
                      {tpl.slots.slice(0, 5).map((slot, idx) => (
                        <div
                          key={idx}
                          title={`${slot.label} (${slot.dur}s)`}
                          className="h-full rounded-[2px] border border-dashed flex items-center justify-center text-[8.5px] font-mono overflow-hidden"
                          style={{
                            flexGrow: Math.max(1, slot.dur),
                            backgroundColor: `${tpl.accentHex}18`,
                            borderColor: `${tpl.accentHex}88`,
                            color: THEME.TEXT_DIM,
                          }}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </div>
                      ))}
                    </div>
                    <div
                      className="flex items-center justify-between text-[10px]"
                      style={{ color: THEME.TEXT_FAINT, fontVariantNumeric: 'tabular-nums' }}
                    >
                      <span>{tpl.slotCount} huecos de vídeo</span>
                      <span>{totalDur.toFixed(1)} s base</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Configuration Panel */}
          <div className="p-4 overflow-y-auto flex flex-col justify-between gap-4" style={{ backgroundColor: THEME.PANEL_ALT }}>
            <div className="space-y-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider mb-1" style={{ color: THEME.TEXT_FAINT }}>
                  Plantilla seleccionada
                </div>
                <div className="text-[14px] font-semibold" style={{ color: THEME.TEXT }}>
                  {selectedMeta.name}
                </div>
              </div>

              {/* Specs summary */}
              <div
                className="rounded-[6px] border p-2.5 space-y-1.5 text-[11px]"
                style={{ backgroundColor: THEME.CARD, borderColor: THEME.SURFACE_BORDER }}
              >
                <div className="flex justify-between gap-2">
                  <span style={{ color: THEME.TEXT_FAINT }}>Ritmo</span>
                  <span className="text-right" style={{ color: THEME.TEXT }}>
                    {selectedMeta.rhythmSummary}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span style={{ color: THEME.TEXT_FAINT }}>Color / FX</span>
                  <span className="text-right truncate max-w-[190px]" style={{ color: THEME.TEXT }}>
                    {selectedMeta.filtersSummary}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span style={{ color: THEME.TEXT_FAINT }}>Transiciones</span>
                  <span className="text-right truncate max-w-[190px]" style={{ color: THEME.TEXT }}>
                    {selectedMeta.transitionsSummary}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span style={{ color: THEME.TEXT_FAINT }}>Títulos</span>
                  <span className="text-right truncate max-w-[190px]" style={{ color: THEME.TEXT }}>
                    {selectedMeta.titlesSummary}
                  </span>
                </div>
              </div>

              {/* Project Name */}
              <div>
                <label className="block text-[11px] mb-1" style={{ color: THEME.TEXT_DIM }}>
                  Nombre del proyecto
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  value={projectName}
                  onChange={(e) => {
                    setNameTouched(true);
                    setProjectName(e.target.value);
                  }}
                  className="w-full h-[26px] px-2 rounded-[4px] border text-[12px] outline-none focus:border-[var(--t-accent)]"
                  style={{
                    backgroundColor: THEME.INPUT,
                    borderColor: THEME.INPUT_BORDER,
                    color: THEME.TEXT,
                  }}
                />
              </div>

              {/* Target Event */}
              <div>
                <label className="block text-[11px] mb-1" style={{ color: THEME.TEXT_DIM }}>
                  Guardar en evento
                </label>
                <select
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="w-full h-[26px] px-2 rounded-[4px] border text-[11.5px] outline-none"
                  style={{
                    backgroundColor: THEME.SURFACE,
                    borderColor: THEME.SURFACE_BORDER,
                    color: THEME.TEXT,
                  }}
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Aspect Ratio toggle */}
              <div>
                <label className="block text-[11px] mb-1" style={{ color: THEME.TEXT_DIM }}>
                  Formato del lienzo
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['16:9', '16:9 · 1920×1080'],
                      ['9:16', '9:16 · 1080×1920'],
                    ] as const
                  ).map(([asp, label]) => {
                    const active = aspectOverride === asp;
                    return (
                      <button
                        key={asp}
                        type="button"
                        onClick={() => setAspectOverride(asp)}
                        className="h-[26px] px-2 rounded-[4px] border text-[11px] font-mono cursor-default"
                        style={{
                          backgroundColor: active ? THEME.ACCENT_DIM : THEME.CARD,
                          borderColor: active ? THEME.ACCENT : THEME.SURFACE_BORDER,
                          color: active ? '#ffffff' : THEME.TEXT_DIM,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Safe Zone selector */}
              <div>
                <label className="block text-[11px] mb-1" style={{ color: THEME.TEXT_DIM }}>
                  Guías de zona segura en visor
                </label>
                <select
                  value={safeZoneOverride}
                  onChange={(e) => setSafeZoneOverride(e.target.value as SafeZoneGuide)}
                  className="w-full h-[26px] px-2 rounded-[4px] border text-[11.5px] outline-none"
                  style={{
                    backgroundColor: THEME.SURFACE,
                    borderColor: THEME.SURFACE_BORDER,
                    color: THEME.TEXT,
                  }}
                >
                  {SAFE_ZONE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quick customizable titles */}
              <div className="grid grid-cols-1 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] mb-1" style={{ color: THEME.TEXT_DIM }}>
                    Título principal
                  </label>
                  <input
                    type="text"
                    value={mainTitle}
                    onChange={(e) => setMainTitle(e.target.value)}
                    className="w-full h-[25px] px-2 rounded-[4px] border text-[11.5px] outline-none focus:border-[var(--t-accent)]"
                    style={{
                      backgroundColor: THEME.INPUT,
                      borderColor: THEME.INPUT_BORDER,
                      color: THEME.TEXT,
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[11px] mb-1" style={{ color: THEME.TEXT_DIM }}>
                    Subtítulo / Ubicación / @usuario
                  </label>
                  <input
                    type="text"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    className="w-full h-[25px] px-2 rounded-[4px] border text-[11.5px] outline-none focus:border-[var(--t-accent)]"
                    style={{
                      backgroundColor: THEME.INPUT,
                      borderColor: THEME.INPUT_BORDER,
                      color: THEME.TEXT,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t flex items-center justify-end gap-2" style={{ borderColor: THEME.BORDER }}>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-[5px] border text-[12px] cursor-default hover:brightness-110"
                style={{
                  backgroundColor: THEME.SURFACE,
                  borderColor: THEME.SURFACE_BORDER,
                  color: THEME.TEXT,
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                className="px-4 py-1.5 rounded-[5px] text-[12px] text-white font-medium cursor-default hover:brightness-110"
                style={{ backgroundColor: THEME.ACCENT_DIM }}
              >
                Crear proyecto
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
