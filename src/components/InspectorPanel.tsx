import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { PACKAGES_BY_ID, TRANSITION_PACKAGES } from '../data/catalog';
import {
  TITLE_ANIM_IN_OPTIONS,
  TITLE_ANIM_OUT_OPTIONS,
  TITLE_FONT_OPTIONS,
  TITLE_SOCIAL_PLATFORMS,
  TITLE_TEMPLATES,
  TITLE_TEMPLATES_BY_ID,
  TITLE_WEIGHT_OPTIONS,
} from '../data/titleCatalog';
import { MediaItem, mediaKindLabel } from '../media';
import {
  Align,
  Clip,
  Id,
  KenBurnsSpec,
  KeyframeTrackKey,
  Project,
  TitleAnimIn,
  TitleAnimOut,
  TitleSocialPlatform,
  TitleSpec,
  allClips,
  defaultTitleSpec,
  evaluateClipColor,
  evaluateClipCrop,
  evaluateClipGpuLayers,
  evaluateClipTransform,
  evaluateClipVolume,
  findAdjacentKeyframeTime,
  findClip,
  getAllClipKeyframeTimes,
  getKeyframeTrack,
  hasKeyframeNear,
  maxTransitionDuration,
  projectDuration,
  timecode,
  toggleKeyframeAt,
  upsertKeyframe,
} from '../model';
import { THEME } from '../theme';
import { WINDOWS_CODECS } from '../types';
import { buildDefaultParams } from '../utils/sampleMedia';
import { ParameterInspector } from './ParameterInspector';

interface InspectorPanelProps {
  project: Project;
  mediaMap: Map<Id, MediaItem>;
  mediaCount: number;
  importingCount: number;
  selection: Id[];
  playhead: number;
  onClose: () => void;
  onUpdateClip: (id: Id, mutator: (c: Clip) => void, snapshot?: boolean) => void;
  onUpdateProject: (mutator: (p: Project) => void) => void;
  onBladeAtPlayhead: () => void;
  onDeleteSelection: () => void;
  onImport: () => void;
  onExport: () => void;
  onOpenShaderTab?: (tab: 'Effects' | 'Filters' | 'Transitions') => void;
  mediaItems?: MediaItem[];
  onReplacePlaceholderWithMedia?: (placeholderClipId: Id, mediaId: Id) => void;
  onSeekPlayhead?: (t: number) => void;
}

const Section: React.FC<{ title: string }> = ({ title }) => (
  <div
    className="mt-2 mb-1.5 h-[20px] px-2 rounded-[3px] flex items-center text-[11px]"
    style={{ backgroundColor: THEME.HEADER, color: THEME.TEXT_DIM }}
  >
    {title}
  </div>
);

const KfDiamond: React.FC<{
  atPlayhead: boolean;
  hasAny: boolean;
  onClick: () => void;
  title?: string;
}> = ({ atPlayhead, hasAny, onClick, title }) => (
  <button
    type="button"
    onClick={onClick}
    title={
      title ??
      (atPlayhead ? 'Quitar fotograma clave en el cabezal' : 'Añadir fotograma clave en el cabezal')
    }
    className="w-4 h-4 flex items-center justify-center rounded hover:bg-[var(--t-surface-hover)] transition-colors shrink-0 cursor-default"
    style={{
      color: atPlayhead ? '#f5b82e' : hasAny ? 'rgba(245, 184, 46, 0.72)' : THEME.TEXT_FAINT,
    }}
  >
    <svg width="10" height="10" viewBox="0 0 10 10">
      <polygon
        points="5,1 9,5 5,9 1,5"
        fill={atPlayhead ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.3"
      />
    </svg>
  </button>
);

const Row: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-center justify-between py-0.5 text-[10.5px]">
    <span style={{ color: THEME.TEXT_FAINT }}>{label}</span>
    <span className="font-mono" style={{ color: THEME.TEXT }}>
      {value}
    </span>
  </div>
);

function rgbToHex(c: [number, number, number]): string {
  const h = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${h(c[0])}${h(c[1])}${h(c[2])}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 255;
  const g = parseInt(clean.slice(2, 4), 16) || 255;
  const b = parseInt(clean.slice(4, 6), 16) || 255;
  return [r, g, b];
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  mediaMap,
  mediaCount,
  importingCount,
  selection,
  playhead,
  onClose,
  onUpdateClip,
  onUpdateProject,
  onBladeAtPlayhead,
  onDeleteSelection,
  onImport,
  onExport,
  onOpenShaderTab,
  mediaItems = [],
  onReplacePlaceholderWithMedia,
  onSeekPlayhead,
}) => {
  const selectedClip = selection.length > 0 ? findClip(project, selection[0]) : undefined;
  const [selectedLayerUid, setSelectedLayerUid] = useState<string | null>(null);

  const isPlayheadInClip = Boolean(
    selectedClip &&
      playhead >= selectedClip.start - 1e-6 &&
      playhead <= selectedClip.start + selectedClip.dur + 1e-6,
  );
  const clipLocalTime = selectedClip
    ? Math.max(0, Math.min(selectedClip.dur, playhead - selectedClip.start))
    : 0;
  const clipKfTimes = React.useMemo(
    () => (selectedClip ? getAllClipKeyframeTimes(selectedClip) : []),
    [selectedClip],
  );
  const prevKfLocal = selectedClip ? findAdjacentKeyframeTime(selectedClip, clipLocalTime, -1) : null;
  const nextKfLocal = selectedClip ? findAdjacentKeyframeTime(selectedClip, clipLocalTime, 1) : null;

  const evalVolume = selectedClip ? evaluateClipVolume(selectedClip, clipLocalTime) : 1;
  const evalTransform = selectedClip
    ? evaluateClipTransform(selectedClip, clipLocalTime)
    : { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0 };
  const evalCrop = selectedClip
    ? evaluateClipCrop(selectedClip, clipLocalTime)
    : { left: 0, right: 0, top: 0, bottom: 0 };
  const evalColor = selectedClip
    ? evaluateClipColor(selectedClip, clipLocalTime)
    : { brightness: 100, contrast: 100, saturation: 100, hue: 0 };
  const evalGpuLayers = React.useMemo(
    () => (selectedClip ? evaluateClipGpuLayers(selectedClip, clipLocalTime) : []),
    [selectedClip, clipLocalTime],
  );

  const kfState = (key: KeyframeTrackKey) => {
    if (!selectedClip) return { atPlayhead: false, hasAny: false };
    const track = getKeyframeTrack(selectedClip, key);
    return {
      atPlayhead: hasKeyframeNear(track, clipLocalTime),
      hasAny: track.length > 0,
    };
  };

  const toggleKf = (key: KeyframeTrackKey, currentVal: number) => {
    if (!selectedClip) return;
    onUpdateClip(
      selectedClip.id,
      (c) => {
        toggleKeyframeAt(c, key, clipLocalTime, currentVal);
      },
      true,
    );
  };

  const gpuLayers = React.useMemo(() => selectedClip?.gpuLayers ?? [], [selectedClip?.gpuLayers]);
  useEffect(() => {
    if (!selectedClip || gpuLayers.length === 0) {
      setSelectedLayerUid(null);
      return;
    }
    if (!selectedLayerUid || !gpuLayers.some((l) => l.uid === selectedLayerUid)) {
      setSelectedLayerUid(gpuLayers[0].uid);
    }
  }, [selectedClip, gpuLayers, selectedLayerUid]);

  const activeLayer = gpuLayers.find((l) => l.uid === selectedLayerUid) ?? gpuLayers[0] ?? null;
  const activeEvalLayer =
    evalGpuLayers.find((l) => l.uid === (activeLayer?.uid ?? '')) ?? activeLayer;
  const activeLayerPkg = activeLayer ? PACKAGES_BY_ID.get(activeLayer.packageId) : undefined;

  const { transitionClip, transitionIsOutgoing } = React.useMemo(() => {
    if (!selectedClip || selectedClip.lane !== 0) {
      return { transitionClip: undefined, transitionIsOutgoing: false };
    }
    if (selectedClip.transitionIn > 0) {
      return { transitionClip: selectedClip, transitionIsOutgoing: false };
    }
    const idx = project.primary.findIndex((c) => c.id === selectedClip.id);
    if (idx >= 0 && idx + 1 < project.primary.length && project.primary[idx + 1].transitionIn > 0) {
      return { transitionClip: project.primary[idx + 1], transitionIsOutgoing: true };
    }
    return { transitionClip: undefined, transitionIsOutgoing: false };
  }, [project.primary, selectedClip]);

  const activeTransitionPkg = transitionClip?.transitionConfig
    ? PACKAGES_BY_ID.get(transitionClip.transitionConfig.packageId)
    : undefined;

  const [transDurDraft, setTransDurDraft] = useState<string>('');
  useEffect(() => {
    if (transitionClip) {
      setTransDurDraft(transitionClip.transitionIn.toFixed(1));
    }
  }, [transitionClip?.id, transitionClip?.transitionIn]);

  return (
    <div
      className="w-[348px] min-w-[270px] max-w-[500px] h-full shrink-0 flex flex-col border-l select-none"
      style={{ backgroundColor: THEME.PANEL, borderColor: THEME.BORDER }}
    >
      {/* Header */}
      <div
        className="h-[26px] shrink-0 flex items-center justify-between px-2.5 border-b"
        style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
      >
        <span className="text-[11.5px]" style={{ color: THEME.TEXT_DIM }}>
          Inspector
        </span>
        <button
          type="button"
          onClick={onClose}
          className="px-1.5 py-0.5 text-[11px] rounded-[3px] hover:bg-[var(--t-surface-hover)] cursor-default"
          style={{ color: THEME.TEXT_DIM }}
        >
          ✕
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-1.5">
        {selectedClip ? (
          <>
            <div className="text-[13px] font-medium pb-1" style={{ color: THEME.TEXT }}>
              {selectedClip.name}
            </div>
            <Row
              label="Tipo"
              value={
                selectedClip.kind.type === 'media'
                  ? mediaKindLabel(mediaMap.get(selectedClip.kind.mediaId)?.kind ?? 'Video')
                  : selectedClip.kind.type === 'generator'
                    ? 'Generador'
                    : selectedClip.kind.type === 'placeholder'
                      ? 'Hueco de plantilla'
                      : selectedClip.kind.type === 'compound'
                        ? 'Clip compuesto'
                        : 'Título'
              }
            />
            <Row label="Inicio" value={timecode(selectedClip.start, project.fps)} />
            <Row label="Duración" value={timecode(selectedClip.dur, project.fps)} />
            <Row label="Entrada origen" value={timecode(selectedClip.srcIn, project.fps)} />
            <Row label="Pista" value={String(selectedClip.lane)} />
            <Row
              label="Velocidad"
              value={`${Math.round((selectedClip.speed ?? 1) * 100)}%${selectedClip.reversed ? ' (Invertido)' : ''}`}
            />
            {selectedClip.kind.type === 'media' &&
              mediaMap.get(selectedClip.kind.mediaId)?.kind === 'Video' && (
                <div className="flex items-center justify-between py-0.5 text-[10.5px] gap-2">
                  <span style={{ color: THEME.TEXT_FAINT }}>Calidad retiempo</span>
                  <select
                    value={selectedClip.retimeQuality ?? 'optical'}
                    onChange={(e) => {
                      const val = e.target.value as 'optical' | 'blend' | 'nearest';
                      onUpdateClip(
                        selectedClip.id,
                        (c) => {
                          c.retimeQuality = val;
                        },
                        true,
                      );
                    }}
                    className="h-[20px] px-1.5 rounded-[3px] border text-[10.5px] outline-none cursor-default"
                    style={{
                      backgroundColor: THEME.SURFACE,
                      borderColor: THEME.SURFACE_BORDER,
                      color: THEME.TEXT,
                    }}
                  >
                    <option value="optical">Flujo óptico (GPU)</option>
                    <option value="blend">Mezcla de cuadros</option>
                    <option value="nearest">Normal (Sin interpolar)</option>
                  </select>
                </div>
              )}

            {/* Keyframe Timeline Navigation Bar */}
            <div
              className="mt-1 px-2 py-1.5 rounded-[4px] border flex items-center justify-between gap-1.5 text-[10.5px]"
              style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span style={{ color: clipKfTimes.length > 0 ? '#f5b82e' : THEME.TEXT_FAINT }}>◆</span>
                <span className="truncate" style={{ color: THEME.TEXT_DIM }}>
                  {clipKfTimes.length > 0
                    ? `${clipKfTimes.length} ${clipKfTimes.length === 1 ? 'fotograma clave' : 'fotogramas clave'}`
                    : 'Sin fotogramas clave'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!isPlayheadInClip && onSeekPlayhead && (
                  <button
                    type="button"
                    onClick={() => onSeekPlayhead(selectedClip.start)}
                    title="Mover cabezal al inicio del clip"
                    className="px-1.5 py-0.5 rounded-[3px] border text-[9.5px] cursor-default hover:brightness-110"
                    style={{ backgroundColor: THEME.ACCENT_SOFT, borderColor: THEME.ACCENT, color: THEME.TEXT }}
                  >
                    Ir al clip
                  </button>
                )}
                <button
                  type="button"
                  disabled={prevKfLocal === null || !onSeekPlayhead}
                  onClick={() =>
                    prevKfLocal !== null && onSeekPlayhead?.(selectedClip.start + prevKfLocal)
                  }
                  title="Fotograma clave anterior"
                  className="px-1.5 py-0.5 rounded-[3px] border text-[9.5px] disabled:opacity-30 cursor-default hover:enabled:brightness-110"
                  style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
                >
                  ◀
                </button>
                <button
                  type="button"
                  disabled={nextKfLocal === null || !onSeekPlayhead}
                  onClick={() =>
                    nextKfLocal !== null && onSeekPlayhead?.(selectedClip.start + nextKfLocal)
                  }
                  title="Fotograma clave siguiente"
                  className="px-1.5 py-0.5 rounded-[3px] border text-[9.5px] disabled:opacity-30 cursor-default hover:enabled:brightness-110"
                  style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
                >
                  ▶
                </button>
                {clipKfTimes.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(
                        selectedClip.id,
                        (c) => {
                          c.keyframes = undefined;
                        },
                        true,
                      )
                    }
                    title="Borrar todos los fotogramas clave de este clip"
                    className="px-1.5 py-0.5 rounded-[3px] border text-[9.5px] cursor-default hover:bg-red-500/20"
                    style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT_DIM }}
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>

            <Section title="Audio" />
            <div className="flex items-center justify-between gap-1.5 text-[10.5px]">
              <input
                type="range"
                min={0}
                max={2}
                step={0.01}
                value={evalVolume}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  onUpdateClip(selectedClip.id, (c) => {
                    if (getKeyframeTrack(c, 'volume').length > 0) {
                      upsertKeyframe(c, 'volume', clipLocalTime, v);
                    } else {
                      c.volume = v;
                    }
                  });
                }}
                className="flex-1"
              />
              <span className="w-10 text-right font-mono">{evalVolume.toFixed(2)}</span>
              <span className="w-16 truncate" style={{ color: THEME.TEXT_DIM }}>
                Volumen
              </span>
              <KfDiamond
                {...kfState('volume')}
                onClick={() => toggleKf('volume', evalVolume)}
              />
            </div>

            <label className="flex items-center gap-2 text-[11px] pt-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedClip.muted}
                onChange={(e) =>
                  onUpdateClip(
                    selectedClip.id,
                    (c) => {
                      c.muted = e.target.checked;
                    },
                    true,
                  )
                }
              />
              <span>Silenciar</span>
            </label>

            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <input
                type="range"
                min={0}
                max={5}
                step={0.05}
                value={selectedClip.fadeIn}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  onUpdateClip(selectedClip.id, (c) => {
                    c.fadeIn = v;
                  });
                }}
                className="flex-1"
              />
              <span className="w-10 text-right font-mono">{selectedClip.fadeIn.toFixed(2)}</span>
              <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                Fund. entrada (s)
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10.5px]">
              <input
                type="range"
                min={0}
                max={5}
                step={0.05}
                value={selectedClip.fadeOut}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  onUpdateClip(selectedClip.id, (c) => {
                    c.fadeOut = v;
                  });
                }}
                className="flex-1"
              />
              <span className="w-10 text-right font-mono">{selectedClip.fadeOut.toFixed(2)}</span>
              <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                Fund. salida (s)
              </span>
            </div>

            <label className="flex items-center gap-2 text-[11px] pt-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedClip.enabled}
                onChange={(e) =>
                  onUpdateClip(
                    selectedClip.id,
                    (c) => {
                      c.enabled = e.target.checked;
                    },
                    true,
                  )
                }
              />
              <span>Activado</span>
            </label>

            {selectedClip.kind.type === 'placeholder' && (
              <>
                <Section title="Hueco de plantilla" />
                <div
                  className="p-2 rounded-[5px] border space-y-2 text-[11px]"
                  style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
                >
                  <div>
                    <div className="font-medium" style={{ color: THEME.TEXT }}>
                      Hueco {String(selectedClip.kind.spec.slotIndex).padStart(2, '0')} · {selectedClip.kind.spec.label}
                    </div>
                    {selectedClip.kind.spec.hint && (
                      <div className="text-[10.5px] mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                        {selectedClip.kind.spec.hint}
                      </div>
                    )}
                  </div>
                  <div className="text-[10px]" style={{ color: THEME.TEXT_FAINT }}>
                    Arrastra un vídeo o foto desde el explorador encima del hueco (en la línea de tiempo o el visor) o elige uno aquí:
                  </div>
                  {onReplacePlaceholderWithMedia && (
                    <div className="max-h-[136px] overflow-y-auto space-y-1 pr-0.5">
                      {mediaItems
                        .filter((m) => m.kind === 'Video' || m.kind === 'Image')
                        .map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => onReplacePlaceholderWithMedia(selectedClip.id, m.id)}
                            className="w-full px-2 py-1 rounded-[4px] border flex items-center justify-between gap-2 text-left hover:brightness-110 cursor-default"
                            style={{
                              backgroundColor: THEME.SURFACE,
                              borderColor: THEME.SURFACE_BORDER,
                              color: THEME.TEXT,
                            }}
                          >
                            <span className="truncate text-[10.5px]">{m.name}</span>
                            <span className="text-[9.5px] shrink-0" style={{ color: THEME.ACCENT }}>
                              Usar
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={onImport}
                    className="w-full py-1 rounded-[4px] border text-[10.5px] cursor-default hover:brightness-110"
                    style={{
                      backgroundColor: THEME.SURFACE,
                      borderColor: THEME.SURFACE_BORDER,
                      color: THEME.TEXT,
                    }}
                  >
                    Importar vídeo / foto…
                  </button>
                </div>
              </>
            )}

            {selectedClip.kind.type === 'title' && (() => {
              const spec = defaultTitleSpec(selectedClip.kind.spec);
              const updateTitle = (mutator: (s: TitleSpec) => void, snapshot = false) => {
                onUpdateClip(
                  selectedClip.id,
                  (c) => {
                    if (c.kind.type === 'title') {
                      const nextSpec = defaultTitleSpec(c.kind.spec);
                      mutator(nextSpec);
                      c.kind.spec = nextSpec;
                    }
                  },
                  snapshot,
                );
              };
              const isCallout = spec.presetKind === 'callout';
              const isSocial =
                spec.presetKind === 'socialHandle' || spec.presetKind === 'socialSubscribe';
              const showTrackingAnim =
                spec.animIn === 'trackingExpand' ||
                spec.animOut === 'trackingCollapse' ||
                spec.presetKind === 'cinematic';

              return (
                <>
                  <Section title="Título y Gráficos" />

                  {/* Template switcher */}
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="w-16 shrink-0" style={{ color: THEME.TEXT_DIM }}>
                      Plantilla
                    </span>
                    <select
                      value={spec.templateId ?? ''}
                      onChange={(e) => {
                        const tpl = TITLE_TEMPLATES_BY_ID.get(e.target.value);
                        if (!tpl) return;
                        onUpdateClip(
                          selectedClip.id,
                          (c) => {
                            if (c.kind.type === 'title') {
                              const prevText = c.kind.spec.text;
                              const prevSub = c.kind.spec.subtitle;
                              c.kind.spec = defaultTitleSpec({
                                ...tpl.spec,
                                text: prevText && prevText !== 'Título' ? prevText : tpl.spec.text,
                                subtitle: prevSub || tpl.spec.subtitle,
                              });
                              c.name = tpl.name;
                            }
                          },
                          true,
                        );
                      }}
                      className="flex-1 h-[22px] px-1.5 rounded-[4px] border text-[10.5px] outline-none"
                      style={{
                        backgroundColor: THEME.INPUT,
                        borderColor: THEME.INPUT_BORDER,
                        color: THEME.TEXT,
                      }}
                    >
                      <option value="">Personalizado</option>
                      {TITLE_TEMPLATES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.category} · {t.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Main text & subtitle */}
                  <textarea
                    rows={spec.presetKind === 'credits' ? 4 : 2}
                    value={spec.text}
                    placeholder="Texto principal…"
                    onChange={(e) => {
                      const txt = e.target.value;
                      updateTitle((s) => {
                        s.text = txt;
                      });
                    }}
                    className="w-full p-1.5 rounded-[4px] border text-[11.5px] outline-none resize-y"
                    style={{
                      backgroundColor: THEME.INPUT,
                      borderColor: THEME.INPUT_BORDER,
                      color: THEME.TEXT,
                    }}
                  />
                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    <span className="w-16 shrink-0" style={{ color: THEME.TEXT_DIM }}>
                      {isSocial ? '@ / Sub' : 'Subtítulo'}
                    </span>
                    <input
                      type="text"
                      value={spec.subtitle ?? ''}
                      placeholder="Cargo, subtítulo o @usuario…"
                      onChange={(e) => {
                        const sub = e.target.value;
                        updateTitle((s) => {
                          s.subtitle = sub;
                        });
                      }}
                      className="flex-1 h-[22px] px-2 rounded-[4px] border text-[10.5px] outline-none"
                      style={{
                        backgroundColor: THEME.INPUT,
                        borderColor: THEME.INPUT_BORDER,
                        color: THEME.TEXT,
                      }}
                    />
                  </div>

                  {/* Typography */}
                  <div className="pt-1 text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                    Tipografía
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    <span className="w-14 shrink-0" style={{ color: THEME.TEXT_DIM }}>
                      Fuente
                    </span>
                    <select
                      value={spec.fontFamily ?? TITLE_FONT_OPTIONS[0].value}
                      onChange={(e) => {
                        const ff = e.target.value;
                        updateTitle((s) => {
                          s.fontFamily = ff;
                        }, true);
                      }}
                      className="flex-1 h-[22px] px-1.5 rounded-[4px] border text-[10.5px] outline-none"
                      style={{
                        backgroundColor: THEME.INPUT,
                        borderColor: THEME.INPUT_BORDER,
                        color: THEME.TEXT,
                        fontFamily: spec.fontFamily,
                      }}
                    >
                      {TITLE_FONT_OPTIONS.map((f) => (
                        <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    <span className="w-14 shrink-0" style={{ color: THEME.TEXT_DIM }}>
                      Peso
                    </span>
                    <select
                      value={spec.fontWeight ?? 600}
                      onChange={(e) => {
                        const fw = parseInt(e.target.value, 10) || 600;
                        updateTitle((s) => {
                          s.fontWeight = fw;
                        }, true);
                      }}
                      className="flex-1 h-[22px] px-1.5 rounded-[4px] border text-[10.5px] outline-none"
                      style={{
                        backgroundColor: THEME.INPUT,
                        borderColor: THEME.INPUT_BORDER,
                        color: THEME.TEXT,
                      }}
                    >
                      {TITLE_WEIGHT_OPTIONS.map((wOpt) => (
                        <option key={wOpt.value} value={wOpt.value}>
                          {wOpt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <input
                      type="range"
                      min={14}
                      max={260}
                      step={1}
                      value={spec.size}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updateTitle((s) => {
                          s.size = val;
                        });
                      }}
                      className="flex-1"
                    />
                    <span className="w-10 text-right font-mono">{Math.round(spec.size)}</span>
                    <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                      Tamaño
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <input
                      type="range"
                      min={0.85}
                      max={2.4}
                      step={0.05}
                      value={spec.lineHeight ?? 1.24}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updateTitle((s) => {
                          s.lineHeight = val;
                        });
                      }}
                      className="flex-1"
                    />
                    <span className="w-10 text-right font-mono">
                      {(spec.lineHeight ?? 1.24).toFixed(2)}
                    </span>
                    <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                      Interlineado
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <input
                      type="range"
                      min={-6}
                      max={45}
                      step={0.5}
                      value={spec.letterSpacing ?? 0}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updateTitle((s) => {
                          s.letterSpacing = val;
                        });
                      }}
                      className="flex-1"
                    />
                    <span className="w-10 text-right font-mono">
                      {(spec.letterSpacing ?? 0).toFixed(1)}
                    </span>
                    <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                      Espaciado
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <input
                      type="range"
                      min={0.05}
                      max={0.95}
                      step={0.01}
                      value={spec.x ?? (spec.align === 'Left' ? 0.06 : spec.align === 'Right' ? 0.94 : 0.5)}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updateTitle((s) => {
                          s.x = val;
                        });
                      }}
                      className="flex-1"
                    />
                    <span className="w-10 text-right font-mono">
                      {(spec.x ?? (spec.align === 'Left' ? 0.06 : spec.align === 'Right' ? 0.94 : 0.5)).toFixed(2)}
                    </span>
                    <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                      Posición X
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <input
                      type="range"
                      min={0.05}
                      max={0.95}
                      step={0.01}
                      value={spec.y}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updateTitle((s) => {
                          s.y = val;
                        });
                      }}
                      className="flex-1"
                    />
                    <span className="w-10 text-right font-mono">{spec.y.toFixed(2)}</span>
                    <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                      Posición Y
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[10.5px]">
                    <span style={{ color: THEME.TEXT_DIM }}>Alineación</span>
                    <div className="flex gap-1">
                      {(
                        [
                          ['Left', 'Izq.'],
                          ['Center', 'Centro'],
                          ['Right', 'Der.'],
                        ] as [Align, string][]
                      ).map(([a, label]) => {
                        const active = spec.align === a;
                        return (
                          <button
                            key={a}
                            type="button"
                            onClick={() =>
                              updateTitle((s) => {
                                s.align = a;
                                s.x = a === 'Left' ? 0.06 : a === 'Right' ? 0.94 : 0.5;
                              }, true)
                            }
                            className="px-2 py-0.5 rounded-[3px] border text-[10.5px] cursor-default"
                            style={{
                              backgroundColor: active ? THEME.ACCENT_DIM : THEME.SURFACE,
                              borderColor: active ? THEME.ACCENT : THEME.SURFACE_BORDER,
                              color: active ? '#ffffff' : THEME.TEXT,
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Color, Outline & Background Pill/Box */}
                  <div className="pt-1 text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                    Estilo, trazo y fondo
                  </div>
                  <div className="flex items-center justify-between text-[10.5px]">
                    <div className="flex items-center gap-2">
                      <span style={{ color: THEME.TEXT_DIM }}>Texto</span>
                      <input
                        type="color"
                        value={rgbToHex(spec.color)}
                        onChange={(e) => {
                          const rgb = hexToRgb(e.target.value);
                          updateTitle((s) => {
                            s.color = rgb;
                          });
                        }}
                        className="w-7 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span style={{ color: THEME.TEXT_DIM }}>Acento</span>
                      <input
                        type="color"
                        value={rgbToHex(spec.accentColor ?? [61, 139, 240])}
                        onChange={(e) => {
                          const rgb = hexToRgb(e.target.value);
                          updateTitle((s) => {
                            s.accentColor = rgb;
                          });
                        }}
                        className="w-7 h-5 bg-transparent border-0 cursor-pointer"
                      />
                    </div>
                    <label className="flex items-center gap-1.5 text-[10.5px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={spec.shadow}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateTitle((s) => {
                            s.shadow = checked;
                          }, true);
                        }}
                      />
                      <span>Sombra</span>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <input
                      type="range"
                      min={0}
                      max={18}
                      step={0.5}
                      value={spec.strokeWidth ?? 0}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updateTitle((s) => {
                          s.strokeWidth = val;
                        });
                      }}
                      className="flex-1"
                    />
                    <span className="w-8 text-right font-mono">{(spec.strokeWidth ?? 0).toFixed(1)}</span>
                    <input
                      type="color"
                      title="Color del contorno / trazo"
                      value={rgbToHex(spec.strokeColor ?? [0, 0, 0])}
                      onChange={(e) => {
                        const rgb = hexToRgb(e.target.value);
                        updateTitle((s) => {
                          s.strokeColor = rgb;
                        });
                      }}
                      className="w-6 h-4 bg-transparent border-0 cursor-pointer"
                    />
                    <span className="w-12" style={{ color: THEME.TEXT_DIM }}>
                      Trazo
                    </span>
                  </div>

                  {/* Background box / pill */}
                  <div
                    className="p-1.5 rounded-[4px] border space-y-1.5"
                    style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
                  >
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-[10.5px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(spec.bgEnabled)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateTitle((s) => {
                              s.bgEnabled = checked;
                            }, true);
                          }}
                        />
                        <span>Caja / Pastilla de fondo</span>
                      </label>
                      {spec.bgEnabled && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateTitle((s) => {
                                s.bgRadius = 6;
                              }, true)
                            }
                            className="px-1.5 py-0.5 rounded-[3px] border text-[9.5px] cursor-default"
                            style={{
                              backgroundColor: THEME.SURFACE,
                              borderColor: THEME.SURFACE_BORDER,
                              color: THEME.TEXT_DIM,
                            }}
                          >
                            Caja
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateTitle((s) => {
                                s.bgRadius = 48;
                              }, true)
                            }
                            className="px-1.5 py-0.5 rounded-[3px] border text-[9.5px] cursor-default"
                            style={{
                              backgroundColor: THEME.SURFACE,
                              borderColor: THEME.SURFACE_BORDER,
                              color: THEME.TEXT_DIM,
                            }}
                          >
                            Pastilla
                          </button>
                          <input
                            type="color"
                            value={rgbToHex(spec.bgColor ?? [14, 16, 22])}
                            onChange={(e) => {
                              const rgb = hexToRgb(e.target.value);
                              updateTitle((s) => {
                                s.bgColor = rgb;
                              });
                            }}
                            className="w-6 h-4 bg-transparent border-0 cursor-pointer"
                          />
                        </div>
                      )}
                    </div>
                    {spec.bgEnabled && (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[10.5px]">
                          <input
                            type="range"
                            min={0.05}
                            max={1}
                            step={0.02}
                            value={spec.bgOpacity ?? 0.78}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              updateTitle((s) => {
                                s.bgOpacity = val;
                              });
                            }}
                            className="flex-1"
                          />
                          <span className="w-10 text-right font-mono">
                            {Math.round((spec.bgOpacity ?? 0.78) * 100)}%
                          </span>
                          <span className="w-16" style={{ color: THEME.TEXT_DIM }}>
                            Opacidad
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10.5px]">
                          <input
                            type="range"
                            min={0}
                            max={60}
                            step={1}
                            value={spec.bgRadius ?? 12}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              updateTitle((s) => {
                                s.bgRadius = val;
                              });
                            }}
                            className="flex-1"
                          />
                          <span className="w-10 text-right font-mono">
                            {Math.round(spec.bgRadius ?? 12)}px
                          </span>
                          <span className="w-16" style={{ color: THEME.TEXT_DIM }}>
                            Esquinas
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Intro & Outro Animations */}
                  <div className="pt-1 text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                    Animación de entrada y salida
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    <span className="w-14 shrink-0" style={{ color: THEME.TEXT_DIM }}>
                      Entrada
                    </span>
                    <select
                      value={spec.animIn ?? 'fade'}
                      onChange={(e) => {
                        const val = e.target.value as TitleAnimIn;
                        updateTitle((s) => {
                          s.animIn = val;
                        }, true);
                      }}
                      className="flex-1 h-[22px] px-1.5 rounded-[4px] border text-[10.5px] outline-none"
                      style={{
                        backgroundColor: THEME.INPUT,
                        borderColor: THEME.INPUT_BORDER,
                        color: THEME.TEXT,
                      }}
                    >
                      {TITLE_ANIM_IN_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <input
                      type="range"
                      min={0.1}
                      max={3.0}
                      step={0.05}
                      value={spec.animInDur ?? 0.55}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updateTitle((s) => {
                          s.animInDur = val;
                        });
                      }}
                      className="flex-1"
                    />
                    <span className="w-10 text-right font-mono">
                      {(spec.animInDur ?? 0.55).toFixed(2)}s
                    </span>
                    <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                      Dur. entrada
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-[10.5px]">
                    <span className="w-14 shrink-0" style={{ color: THEME.TEXT_DIM }}>
                      Salida
                    </span>
                    <select
                      value={spec.animOut ?? 'fade'}
                      onChange={(e) => {
                        const val = e.target.value as TitleAnimOut;
                        updateTitle((s) => {
                          s.animOut = val;
                        }, true);
                      }}
                      className="flex-1 h-[22px] px-1.5 rounded-[4px] border text-[10.5px] outline-none"
                      style={{
                        backgroundColor: THEME.INPUT,
                        borderColor: THEME.INPUT_BORDER,
                        color: THEME.TEXT,
                      }}
                    >
                      {TITLE_ANIM_OUT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <input
                      type="range"
                      min={0.1}
                      max={3.0}
                      step={0.05}
                      value={spec.animOutDur ?? 0.45}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        updateTitle((s) => {
                          s.animOutDur = val;
                        });
                      }}
                      className="flex-1"
                    />
                    <span className="w-10 text-right font-mono">
                      {(spec.animOutDur ?? 0.45).toFixed(2)}s
                    </span>
                    <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                      Dur. salida
                    </span>
                  </div>

                  {showTrackingAnim && (
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <input
                        type="range"
                        min={0}
                        max={40}
                        step={1}
                        value={spec.trackingAnim ?? 12}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          updateTitle((s) => {
                            s.trackingAnim = val;
                          });
                        }}
                        className="flex-1"
                      />
                      <span className="w-10 text-right font-mono">
                        {Math.round(spec.trackingAnim ?? 12)}
                      </span>
                      <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                        Tracking anim.
                      </span>
                    </div>
                  )}

                  {isCallout && (
                    <>
                      <div className="pt-1 text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                        Punto objetivo (Llamada)
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <input
                          type="range"
                          min={0.05}
                          max={0.95}
                          step={0.01}
                          value={spec.calloutTargetX ?? 0.34}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            updateTitle((s) => {
                              s.calloutTargetX = val;
                            });
                          }}
                          className="flex-1"
                        />
                        <span className="w-10 text-right font-mono">
                          {(spec.calloutTargetX ?? 0.34).toFixed(2)}
                        </span>
                        <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                          Objetivo X
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <input
                          type="range"
                          min={0.05}
                          max={0.95}
                          step={0.01}
                          value={spec.calloutTargetY ?? 0.62}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            updateTitle((s) => {
                              s.calloutTargetY = val;
                            });
                          }}
                          className="flex-1"
                        />
                        <span className="w-10 text-right font-mono">
                          {(spec.calloutTargetY ?? 0.62).toFixed(2)}
                        </span>
                        <span className="w-20" style={{ color: THEME.TEXT_DIM }}>
                          Objetivo Y
                        </span>
                      </div>
                    </>
                  )}

                  {isSocial && (
                    <div className="flex items-center gap-1.5 text-[10.5px] pt-0.5">
                      <span className="w-16 shrink-0" style={{ color: THEME.TEXT_DIM }}>
                        Red social
                      </span>
                      <select
                        value={spec.socialPlatform ?? 'youtube'}
                        onChange={(e) => {
                          const plat = e.target.value as TitleSocialPlatform;
                          updateTitle((s) => {
                            s.socialPlatform = plat;
                          }, true);
                        }}
                        className="flex-1 h-[22px] px-1.5 rounded-[4px] border text-[10.5px] outline-none"
                        style={{
                          backgroundColor: THEME.INPUT,
                          borderColor: THEME.INPUT_BORDER,
                          color: THEME.TEXT,
                        }}
                      >
                        {TITLE_SOCIAL_PLATFORMS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              );
            })()}

            {transitionClip && transitionClip.transitionIn > 0 && (() => {
              const maxTransDur = maxTransitionDuration(project, transitionClip.id);
              const clampToTenths = (val: number) => {
                const minDur = Math.min(0.1, maxTransDur);
                return Math.max(minDur, Math.min(maxTransDur, Math.round(val * 10) / 10));
              };
              const applyTransitionDur = (nextSeconds: number, snapshot: boolean) => {
                const clamped = clampToTenths(nextSeconds);
                setTransDurDraft(clamped.toFixed(1));
                onUpdateClip(
                  transitionClip.id,
                  (c) => {
                    c.transitionIn = clamped;
                    if (c.transitionConfig) c.transitionConfig.duration = clamped;
                  },
                  snapshot,
                );
              };
              return (
                <>
                  <Section title={transitionIsOutgoing ? 'Transición de salida' : 'Transición de entrada'} />
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <select
                      value={transitionClip.transitionConfig?.packageId ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        onUpdateClip(
                          transitionClip.id,
                          (c) => {
                            if (!val) {
                              c.transitionConfig = undefined;
                            } else {
                              const pkg = PACKAGES_BY_ID.get(val);
                              if (pkg) {
                                c.transitionConfig = {
                                  packageId: pkg.id,
                                  duration: c.transitionIn,
                                  params: buildDefaultParams(pkg),
                                };
                              }
                            }
                          },
                          true,
                        );
                      }}
                      className="flex-1 h-[24px] px-1.5 rounded-[4px] border text-[11px] outline-none"
                      style={{
                        backgroundColor: THEME.INPUT,
                        borderColor: THEME.INPUT_BORDER,
                        color: THEME.TEXT,
                      }}
                    >
                      <option value="">Disolución cruzada (clásica)</option>
                      {TRANSITION_PACKAGES.map((tp) => (
                        <option key={tp.id} value={tp.id}>
                          {tp.name} ({tp.category})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClip(
                          transitionClip.id,
                          (c) => {
                            c.transitionIn = 0;
                            c.transitionConfig = undefined;
                          },
                          true,
                        )
                      }
                      title="Quitar transición"
                      className="px-2 h-[24px] rounded-[4px] border text-[10.5px] hover:bg-red-500/20 cursor-default"
                      style={{
                        backgroundColor: THEME.SURFACE,
                        borderColor: THEME.SURFACE_BORDER,
                        color: THEME.TEXT_DIM,
                      }}
                    >
                      Quitar
                    </button>
                  </div>

                  {/* Final Cut Pro style seconds & tenths controls */}
                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <input
                        type="range"
                        min={0.1}
                        max={Math.max(0.5, Math.min(10, maxTransDur))}
                        step={0.1}
                        value={Math.min(Math.max(0.1, transitionClip.transitionIn), Math.max(0.5, Math.min(10, maxTransDur)))}
                        onChange={(e) => {
                          applyTransitionDur(parseFloat(e.target.value), false);
                        }}
                        className="flex-1"
                      />
                      <span className="w-12 text-right font-mono">
                        {transitionClip.transitionIn.toFixed(1).replace('.', ',')} s
                      </span>
                      <span className="w-16" style={{ color: THEME.TEXT_DIM }}>
                        Duración
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-1 text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => applyTransitionDur(transitionClip.transitionIn - 1.0, true)}
                        title="Restar 1 segundo"
                        className="px-1.5 h-[22px] rounded-[3px] border font-mono hover:brightness-110 cursor-default"
                        style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
                      >
                        −1 s
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTransitionDur(transitionClip.transitionIn - 0.1, true)}
                        title="Restar 1 décima (0,1 s)"
                        className="px-1.5 h-[22px] rounded-[3px] border font-mono hover:brightness-110 cursor-default"
                        style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
                      >
                        −0,1
                      </button>
                      <div
                        className="flex items-center h-[22px] px-1.5 rounded-[3px] border"
                        style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER }}
                      >
                        <input
                          type="number"
                          min={0.1}
                          max={maxTransDur}
                          step={0.1}
                          value={transDurDraft}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setTransDurDraft(raw);
                            const parsed = parseFloat(raw.replace(',', '.'));
                            if (Number.isFinite(parsed) && parsed >= 0.1) {
                              const clamped = clampToTenths(parsed);
                              onUpdateClip(
                                transitionClip.id,
                                (c) => {
                                  c.transitionIn = clamped;
                                  if (c.transitionConfig) c.transitionConfig.duration = clamped;
                                },
                                false,
                              );
                            }
                          }}
                          onBlur={() => {
                            const parsed = parseFloat(transDurDraft.replace(',', '.'));
                            if (Number.isFinite(parsed)) {
                              applyTransitionDur(parsed, true);
                            } else {
                              setTransDurDraft(transitionClip.transitionIn.toFixed(1));
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              (e.currentTarget as HTMLInputElement).blur();
                            }
                          }}
                          className="w-12 bg-transparent text-right font-mono text-[11px] outline-none"
                          style={{ color: THEME.TEXT }}
                        />
                        <span className="ml-1 text-[10px]" style={{ color: THEME.TEXT_FAINT }}>
                          s
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => applyTransitionDur(transitionClip.transitionIn + 0.1, true)}
                        title="Sumar 1 décima (0,1 s)"
                        className="px-1.5 h-[22px] rounded-[3px] border font-mono hover:brightness-110 cursor-default"
                        style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
                      >
                        +0,1
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTransitionDur(transitionClip.transitionIn + 1.0, true)}
                        title="Sumar 1 segundo"
                        className="px-1.5 h-[22px] rounded-[3px] border font-mono hover:brightness-110 cursor-default"
                        style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
                      >
                        +1 s
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[9.5px]" style={{ color: THEME.TEXT_FAINT }}>
                      <span>Ajuste en segundos y décimas (también en los bordes de la línea de tiempo)</span>
                      <span className="font-mono shrink-0 ml-1">máx. {maxTransDur.toFixed(1).replace('.', ',')} s</span>
                    </div>
                  </div>

                  {activeTransitionPkg && transitionClip.transitionConfig && (
                    <div className="pt-1.5">
                      <ParameterInspector
                        pkg={activeTransitionPkg}
                        params={transitionClip.transitionConfig.params}
                        onChangeParams={(nextParams) => {
                          onUpdateClip(transitionClip.id, (c) => {
                            if (c.transitionConfig) {
                              c.transitionConfig = { ...c.transitionConfig, params: nextParams };
                            }
                          });
                        }}
                        onReset={() => {
                          onUpdateClip(
                            transitionClip.id,
                            (c) => {
                              if (c.transitionConfig) {
                                c.transitionConfig = {
                                  ...c.transitionConfig,
                                  params: buildDefaultParams(activeTransitionPkg),
                                };
                              }
                            },
                            true,
                          );
                        }}
                      />
                    </div>
                  )}
                </>
              );
            })()}

            <Section title="Efectos y filtros GPU" />
            <div className="flex items-center justify-between gap-1.5 pb-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpenShaderTab?.('Effects')}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-[4px] border text-[10.5px] hover:brightness-110 cursor-default"
                  style={{
                    backgroundColor: THEME.SURFACE,
                    borderColor: THEME.SURFACE_BORDER,
                    color: THEME.TEXT,
                  }}
                >
                  <Plus className="w-3 h-3" /> Efecto
                </button>
                <button
                  type="button"
                  onClick={() => onOpenShaderTab?.('Filters')}
                  className="flex items-center gap-1 px-2 py-0.5 rounded-[4px] border text-[10.5px] hover:brightness-110 cursor-default"
                  style={{
                    backgroundColor: THEME.SURFACE,
                    borderColor: THEME.SURFACE_BORDER,
                    color: THEME.TEXT,
                  }}
                >
                  <Plus className="w-3 h-3" /> Filtro
                </button>
              </div>
              {gpuLayers.length > 0 && (
                <span className="text-[10px] font-mono" style={{ color: THEME.TEXT_FAINT }}>
                  {gpuLayers.length} {gpuLayers.length === 1 ? 'capa' : 'capas'}
                </span>
              )}
            </div>

            {gpuLayers.length === 0 ? (
              <div
                className="px-2.5 py-2 rounded-[4px] border border-dashed text-[10.5px]"
                style={{ borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT_FAINT }}
              >
                Arrastra o haz doble clic en un efecto o filtro GPU del explorador para aplicarlo a este clip.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="space-y-1">
                  {gpuLayers.map((layer, idx) => {
                    const pkg = PACKAGES_BY_ID.get(layer.packageId);
                    const isActive = activeLayer?.uid === layer.uid;
                    const dotColor = pkg?.kind === 'filter' ? '#6D63E8' : '#F2674F';
                    return (
                      <div
                        key={layer.uid}
                        onClick={() => setSelectedLayerUid(layer.uid)}
                        className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-[4px] border cursor-default"
                        style={{
                          backgroundColor: isActive ? THEME.CARD_SELECTED : THEME.CARD,
                          borderColor: isActive ? THEME.ACCENT : THEME.HAIRLINE,
                        }}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={layer.enabled}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              onUpdateClip(
                                selectedClip.id,
                                (c) => {
                                  const l = c.gpuLayers?.find((x) => x.uid === layer.uid);
                                  if (l) l.enabled = checked;
                                },
                                true,
                              );
                            }}
                          />
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span
                            className="text-[11px] truncate"
                            style={{
                              color: layer.enabled ? THEME.TEXT : THEME.TEXT_FAINT,
                              textDecoration: layer.enabled ? 'none' : 'line-through',
                            }}
                          >
                            {pkg?.name ?? layer.packageId}
                          </span>
                          {pkg?.kind === 'filter' && (
                            <span className="text-[9.5px] font-mono shrink-0" style={{ color: THEME.TEXT_FAINT }}>
                              {Math.round(layer.intensity)}%
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateClip(
                                selectedClip.id,
                                (c) => {
                                  if (!c.gpuLayers || idx <= 0) return;
                                  const tmp = c.gpuLayers[idx - 1];
                                  c.gpuLayers[idx - 1] = c.gpuLayers[idx];
                                  c.gpuLayers[idx] = tmp;
                                },
                                true,
                              );
                            }}
                            title="Subir capa"
                            className="p-0.5 rounded hover:bg-[var(--t-surface-hover)] disabled:opacity-25 cursor-default"
                            style={{ color: THEME.TEXT_DIM }}
                          >
                            <ChevronUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === gpuLayers.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateClip(
                                selectedClip.id,
                                (c) => {
                                  if (!c.gpuLayers || idx >= c.gpuLayers.length - 1) return;
                                  const tmp = c.gpuLayers[idx + 1];
                                  c.gpuLayers[idx + 1] = c.gpuLayers[idx];
                                  c.gpuLayers[idx] = tmp;
                                },
                                true,
                              );
                            }}
                            title="Bajar capa"
                            className="p-0.5 rounded hover:bg-[var(--t-surface-hover)] disabled:opacity-25 cursor-default"
                            style={{ color: THEME.TEXT_DIM }}
                          >
                            <ChevronDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateClip(
                                selectedClip.id,
                                (c) => {
                                  c.gpuLayers = (c.gpuLayers ?? []).filter((x) => x.uid !== layer.uid);
                                },
                                true,
                              );
                            }}
                            title="Eliminar efecto"
                            className="p-0.5 rounded hover:bg-red-500/20 cursor-default"
                            style={{ color: THEME.TEXT_DIM }}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {activeLayer && activeLayerPkg && activeEvalLayer && (
                  <div className="pt-1">
                    <ParameterInspector
                      pkg={activeLayerPkg}
                      params={activeEvalLayer.params}
                      intensity={activeEvalLayer.intensity}
                      keyframeApi={{
                        hasKeyframeAtPlayhead: (paramKey) =>
                          hasKeyframeNear(
                            getKeyframeTrack(
                              selectedClip,
                              `gpu:${activeLayer.uid}:${paramKey}` as KeyframeTrackKey,
                            ),
                            clipLocalTime,
                          ),
                        hasAnyKeyframes: (paramKey) =>
                          getKeyframeTrack(
                            selectedClip,
                            `gpu:${activeLayer.uid}:${paramKey}` as KeyframeTrackKey,
                          ).length > 0,
                        onToggleKeyframe: (paramKey, currentVal) =>
                          toggleKf(
                            `gpu:${activeLayer.uid}:${paramKey}` as KeyframeTrackKey,
                            currentVal,
                          ),
                      }}
                      onChangeParams={(nextParams) => {
                        onUpdateClip(selectedClip.id, (c) => {
                          const l = c.gpuLayers?.find((x) => x.uid === activeLayer.uid);
                          if (!l) return;
                          for (const pk of Object.keys(nextParams)) {
                            const trackKey = `gpu:${activeLayer.uid}:${pk}` as KeyframeTrackKey;
                            if (getKeyframeTrack(c, trackKey).length > 0) {
                              if (Math.abs(nextParams[pk] - (activeEvalLayer.params[pk] ?? 0)) > 1e-6) {
                                upsertKeyframe(c, trackKey, clipLocalTime, nextParams[pk]);
                              }
                            } else {
                              l.params = { ...l.params, [pk]: nextParams[pk] };
                            }
                          }
                        });
                      }}
                      onChangeIntensity={(nextInt) => {
                        onUpdateClip(selectedClip.id, (c) => {
                          const l = c.gpuLayers?.find((x) => x.uid === activeLayer.uid);
                          if (!l) return;
                          const trackKey = `gpu:${activeLayer.uid}:__intensity` as KeyframeTrackKey;
                          if (getKeyframeTrack(c, trackKey).length > 0) {
                            upsertKeyframe(c, trackKey, clipLocalTime, nextInt);
                          } else {
                            l.intensity = nextInt;
                          }
                        });
                      }}
                      onReset={() => {
                        onUpdateClip(
                          selectedClip.id,
                          (c) => {
                            const l = c.gpuLayers?.find((x) => x.uid === activeLayer.uid);
                            if (l) {
                              l.intensity = 100;
                              l.params = buildDefaultParams(activeLayerPkg);
                            }
                          },
                          true,
                        );
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            <Section title="Transformar, Recorte y Ken Burns" />
            {(
              [
                {
                  key: 'x' as KeyframeTrackKey,
                  label: 'Posición X',
                  min: -1,
                  max: 1,
                  step: 0.01,
                  val: evalTransform.x,
                  fmt: `${Math.round(evalTransform.x * 100)}%`,
                  apply: (c: Clip, v: number) => {
                    c.transform = {
                      x: v,
                      y: c.transform?.y ?? 0,
                      scale: c.transform?.scale ?? 1,
                      scaleX: c.transform?.scaleX ?? 1,
                      scaleY: c.transform?.scaleY ?? 1,
                      rotation: c.transform?.rotation ?? 0,
                    };
                  },
                },
                {
                  key: 'y' as KeyframeTrackKey,
                  label: 'Posición Y',
                  min: -1,
                  max: 1,
                  step: 0.01,
                  val: evalTransform.y,
                  fmt: `${Math.round(evalTransform.y * 100)}%`,
                  apply: (c: Clip, v: number) => {
                    c.transform = {
                      x: c.transform?.x ?? 0,
                      y: v,
                      scale: c.transform?.scale ?? 1,
                      scaleX: c.transform?.scaleX ?? 1,
                      scaleY: c.transform?.scaleY ?? 1,
                      rotation: c.transform?.rotation ?? 0,
                    };
                  },
                },
                {
                  key: 'scale' as KeyframeTrackKey,
                  label: 'Escala',
                  min: 0.1,
                  max: 3,
                  step: 0.01,
                  val: evalTransform.scale,
                  fmt: `${Math.round(evalTransform.scale * 100)}%`,
                  apply: (c: Clip, v: number) => {
                    c.transform = {
                      x: c.transform?.x ?? 0,
                      y: c.transform?.y ?? 0,
                      scale: v,
                      scaleX: c.transform?.scaleX ?? 1,
                      scaleY: c.transform?.scaleY ?? 1,
                      rotation: c.transform?.rotation ?? 0,
                    };
                  },
                },
                {
                  key: 'scaleX' as KeyframeTrackKey,
                  label: 'Anchura',
                  min: 0.2,
                  max: 2.5,
                  step: 0.01,
                  val: evalTransform.scaleX,
                  fmt: `${Math.round(evalTransform.scaleX * 100)}%`,
                  apply: (c: Clip, v: number) => {
                    c.transform = {
                      x: c.transform?.x ?? 0,
                      y: c.transform?.y ?? 0,
                      scale: c.transform?.scale ?? 1,
                      scaleX: v,
                      scaleY: c.transform?.scaleY ?? 1,
                      rotation: c.transform?.rotation ?? 0,
                    };
                  },
                },
                {
                  key: 'scaleY' as KeyframeTrackKey,
                  label: 'Altura',
                  min: 0.2,
                  max: 2.5,
                  step: 0.01,
                  val: evalTransform.scaleY,
                  fmt: `${Math.round(evalTransform.scaleY * 100)}%`,
                  apply: (c: Clip, v: number) => {
                    c.transform = {
                      x: c.transform?.x ?? 0,
                      y: c.transform?.y ?? 0,
                      scale: c.transform?.scale ?? 1,
                      scaleX: c.transform?.scaleX ?? 1,
                      scaleY: v,
                      rotation: c.transform?.rotation ?? 0,
                    };
                  },
                },
                {
                  key: 'rotation' as KeyframeTrackKey,
                  label: 'Rotación',
                  min: -180,
                  max: 180,
                  step: 1,
                  val: evalTransform.rotation,
                  fmt: `${Math.round(evalTransform.rotation)}°`,
                  apply: (c: Clip, v: number) => {
                    c.transform = {
                      x: c.transform?.x ?? 0,
                      y: c.transform?.y ?? 0,
                      scale: c.transform?.scale ?? 1,
                      scaleX: c.transform?.scaleX ?? 1,
                      scaleY: c.transform?.scaleY ?? 1,
                      rotation: v,
                    };
                  },
                },
              ]
            ).map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-1.5 text-[10.5px]">
                <input
                  type="range"
                  min={row.min}
                  max={row.max}
                  step={row.step}
                  value={row.val}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    onUpdateClip(selectedClip.id, (c) => {
                      if (getKeyframeTrack(c, row.key).length > 0) {
                        upsertKeyframe(c, row.key, clipLocalTime, v);
                      } else {
                        row.apply(c, v);
                      }
                    });
                  }}
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono">{row.fmt}</span>
                <span className="w-16 truncate" style={{ color: THEME.TEXT_DIM }}>
                  {row.label}
                </span>
                <KfDiamond {...kfState(row.key)} onClick={() => toggleKf(row.key, row.val)} />
              </div>
            ))}

            <div className="pt-1 text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
              Recorte (%)
            </div>
            {(
              [
                { key: 'cropLeft' as KeyframeTrackKey, field: 'left' as const, label: 'Izquierda', val: evalCrop.left },
                { key: 'cropRight' as KeyframeTrackKey, field: 'right' as const, label: 'Derecha', val: evalCrop.right },
                { key: 'cropTop' as KeyframeTrackKey, field: 'top' as const, label: 'Arriba', val: evalCrop.top },
                { key: 'cropBottom' as KeyframeTrackKey, field: 'bottom' as const, label: 'Abajo', val: evalCrop.bottom },
              ]
            ).map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-1.5 text-[10.5px]">
                <input
                  type="range"
                  min={0}
                  max={0.45}
                  step={0.01}
                  value={row.val}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    onUpdateClip(selectedClip.id, (c) => {
                      if (getKeyframeTrack(c, row.key).length > 0) {
                        upsertKeyframe(c, row.key, clipLocalTime, v);
                      } else {
                        c.crop = {
                          left: c.crop?.left ?? 0,
                          right: c.crop?.right ?? 0,
                          top: c.crop?.top ?? 0,
                          bottom: c.crop?.bottom ?? 0,
                          [row.field]: v,
                        };
                      }
                    });
                  }}
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono">{Math.round(row.val * 100)}%</span>
                <span className="w-16 truncate" style={{ color: THEME.TEXT_DIM }}>
                  {row.label}
                </span>
                <KfDiamond {...kfState(row.key)} onClick={() => toggleKf(row.key, row.val)} />
              </div>
            ))}

            {/* Ken Burns progressive zoom / pan block */}
            {selectedClip.kind.type !== 'title' && (() => {
              const kb: KenBurnsSpec = selectedClip.kenBurns ?? {
                enabled: false,
                startX: 0,
                startY: 0,
                startScale: 1.0,
                endX: 0,
                endY: 0,
                endScale: 1.18,
                easing: 'easeInOut',
              };
              const updateKb = (patch: Partial<KenBurnsSpec>, snap = false) => {
                onUpdateClip(
                  selectedClip.id,
                  (c) => {
                    c.kenBurns = { ...kb, ...patch };
                  },
                  snap,
                );
              };
              return (
                <div
                  className="mt-1.5 p-2 rounded-[5px] border space-y-2"
                  style={{
                    backgroundColor: THEME.CARD_ALT,
                    borderColor: kb.enabled ? THEME.ACCENT : THEME.HAIRLINE,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={kb.enabled}
                        onChange={(e) => updateKb({ enabled: e.target.checked }, true)}
                      />
                      <span style={{ color: kb.enabled ? THEME.ACCENT : THEME.TEXT }}>
                        Efecto Ken Burns (zoom / paneo)
                      </span>
                    </label>
                    {kb.enabled && (
                      <span
                        className="px-1.5 py-0.5 rounded-[3px] text-[9px] font-mono"
                        style={{ backgroundColor: THEME.ACCENT_SOFT, color: THEME.ACCENT }}
                      >
                        KB
                      </span>
                    )}
                  </div>

                  {kb.enabled && (
                    <>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            ['Zoom In', { startScale: 1.0, startX: 0, startY: 0, endScale: 1.24, endX: 0, endY: 0 }],
                            ['Zoom Out', { startScale: 1.24, startX: 0, startY: 0, endScale: 1.0, endX: 0, endY: 0 }],
                            ['Paneo →', { startScale: 1.18, startX: -0.07, startY: 0, endScale: 1.18, endX: 0.07, endY: 0 }],
                            ['Paneo ←', { startScale: 1.18, startX: 0.07, startY: 0, endScale: 1.18, endX: -0.07, endY: 0 }],
                          ] as const
                        ).map(([lbl, patch]) => (
                          <button
                            key={lbl}
                            type="button"
                            onClick={() => updateKb(patch, true)}
                            className="py-0.5 rounded-[3px] border text-[9.5px] cursor-default hover:brightness-110"
                            style={{
                              backgroundColor: THEME.SURFACE,
                              borderColor: THEME.SURFACE_BORDER,
                              color: THEME.TEXT,
                            }}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[10px]">
                        <div
                          className="p-1.5 rounded border space-y-1"
                          style={{ backgroundColor: THEME.CARD, borderColor: THEME.HAIRLINE }}
                        >
                          <div
                            className="font-semibold"
                            style={{ color: THEME.BG === '#e7eaef' ? '#15803d' : '#86efac' }}
                          >
                            Inicio
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span>Esc.</span>
                            <input
                              type="range"
                              min={0.8}
                              max={2.4}
                              step={0.02}
                              value={kb.startScale}
                              onChange={(e) => updateKb({ startScale: parseFloat(e.target.value) })}
                              className="w-16"
                            />
                            <span className="font-mono w-8 text-right">{Math.round(kb.startScale * 100)}%</span>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span>X</span>
                            <input
                              type="range"
                              min={-0.45}
                              max={0.45}
                              step={0.01}
                              value={kb.startX}
                              onChange={(e) => updateKb({ startX: parseFloat(e.target.value) })}
                              className="w-16"
                            />
                            <span className="font-mono w-8 text-right">{Math.round(kb.startX * 100)}%</span>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span>Y</span>
                            <input
                              type="range"
                              min={-0.45}
                              max={0.45}
                              step={0.01}
                              value={kb.startY}
                              onChange={(e) => updateKb({ startY: parseFloat(e.target.value) })}
                              className="w-16"
                            />
                            <span className="font-mono w-8 text-right">{Math.round(kb.startY * 100)}%</span>
                          </div>
                        </div>

                        <div
                          className="p-1.5 rounded border space-y-1"
                          style={{ backgroundColor: THEME.CARD, borderColor: THEME.HAIRLINE }}
                        >
                          <div
                            className="font-semibold"
                            style={{ color: THEME.BG === '#e7eaef' ? '#b91c1c' : '#fca5a5' }}
                          >
                            Final
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span>Esc.</span>
                            <input
                              type="range"
                              min={0.8}
                              max={2.4}
                              step={0.02}
                              value={kb.endScale}
                              onChange={(e) => updateKb({ endScale: parseFloat(e.target.value) })}
                              className="w-16"
                            />
                            <span className="font-mono w-8 text-right">{Math.round(kb.endScale * 100)}%</span>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span>X</span>
                            <input
                              type="range"
                              min={-0.45}
                              max={0.45}
                              step={0.01}
                              value={kb.endX}
                              onChange={(e) => updateKb({ endX: parseFloat(e.target.value) })}
                              className="w-16"
                            />
                            <span className="font-mono w-8 text-right">{Math.round(kb.endX * 100)}%</span>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span>Y</span>
                            <input
                              type="range"
                              min={-0.45}
                              max={0.45}
                              step={0.01}
                              value={kb.endY}
                              onChange={(e) => updateKb({ endY: parseFloat(e.target.value) })}
                              className="w-16"
                            />
                            <span className="font-mono w-8 text-right">{Math.round(kb.endY * 100)}%</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 text-[10px]">
                        <select
                          value={kb.easing ?? 'easeInOut'}
                          onChange={(e) =>
                            updateKb({ easing: e.target.value as 'linear' | 'easeInOut' }, true)
                          }
                          className="flex-1 h-[20px] px-1.5 rounded-[3px] border outline-none"
                          style={{
                            backgroundColor: THEME.INPUT,
                            borderColor: THEME.INPUT_BORDER,
                            color: THEME.TEXT,
                          }}
                        >
                          <option value="easeInOut">Suavizado (Ease In/Out)</option>
                          <option value="linear">Velocidad constante (Lineal)</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            updateKb(
                              {
                                startX: kb.endX,
                                startY: kb.endY,
                                startScale: kb.endScale,
                                endX: kb.startX,
                                endY: kb.startY,
                                endScale: kb.startScale,
                              },
                              true,
                            )
                          }
                          className="px-2 h-[20px] rounded-[3px] border cursor-default hover:brightness-110"
                          style={{
                            backgroundColor: THEME.SURFACE,
                            borderColor: THEME.SURFACE_BORDER,
                            color: THEME.TEXT_DIM,
                          }}
                        >
                          Invertir ↔
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            <Section title="Color y mejoras" />
            {(
              [
                {
                  key: 'brightness' as KeyframeTrackKey,
                  field: 'brightness' as const,
                  label: 'Brillo',
                  min: 40,
                  max: 180,
                  val: evalColor.brightness,
                  fmt: `${Math.round(evalColor.brightness)}%`,
                },
                {
                  key: 'contrast' as KeyframeTrackKey,
                  field: 'contrast' as const,
                  label: 'Contraste',
                  min: 40,
                  max: 180,
                  val: evalColor.contrast,
                  fmt: `${Math.round(evalColor.contrast)}%`,
                },
                {
                  key: 'saturation' as KeyframeTrackKey,
                  field: 'saturation' as const,
                  label: 'Saturación',
                  min: 0,
                  max: 200,
                  val: evalColor.saturation,
                  fmt: `${Math.round(evalColor.saturation)}%`,
                },
                {
                  key: 'hue' as KeyframeTrackKey,
                  field: 'hue' as const,
                  label: 'Matiz',
                  min: -180,
                  max: 180,
                  val: evalColor.hue,
                  fmt: `${Math.round(evalColor.hue)}°`,
                },
              ]
            ).map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-1.5 text-[10.5px]">
                <input
                  type="range"
                  min={row.min}
                  max={row.max}
                  step={1}
                  value={row.val}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    onUpdateClip(selectedClip.id, (c) => {
                      if (getKeyframeTrack(c, row.key).length > 0) {
                        upsertKeyframe(c, row.key, clipLocalTime, v);
                      } else {
                        c.color = {
                          brightness: c.color?.brightness ?? 100,
                          contrast: c.color?.contrast ?? 100,
                          saturation: c.color?.saturation ?? 100,
                          hue: c.color?.hue ?? 0,
                          [row.field]: v,
                        };
                      }
                    });
                  }}
                  className="flex-1"
                />
                <span className="w-10 text-right font-mono">{row.fmt}</span>
                <span className="w-16 truncate" style={{ color: THEME.TEXT_DIM }}>
                  {row.label}
                </span>
                <KfDiamond {...kfState(row.key)} onClick={() => toggleKf(row.key, row.val)} />
              </div>
            ))}

            <Section title="Acciones" />
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const inside =
                    playhead >= selectedClip.start - 1e-9 &&
                    playhead < selectedClip.start + selectedClip.dur - 1e-9;
                  if (inside) onBladeAtPlayhead();
                }}
                className="px-2.5 py-1 rounded-[4px] border text-[11.5px] cursor-default hover:brightness-110"
                style={{
                  backgroundColor: THEME.SURFACE,
                  borderColor: THEME.SURFACE_BORDER,
                  color: THEME.TEXT,
                }}
              >
                Cortar en el cabezal
              </button>
              <button
                type="button"
                onClick={onDeleteSelection}
                className="px-2.5 py-1 rounded-[4px] border text-[11.5px] cursor-default hover:brightness-110"
                style={{
                  backgroundColor: THEME.SURFACE,
                  borderColor: THEME.SURFACE_BORDER,
                  color: THEME.TEXT,
                }}
              >
                Eliminar clip
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="text-[13px] pb-1" style={{ color: THEME.TEXT }}>
              Proyecto
            </div>
            <input
              type="text"
              value={project.name}
              onChange={(e) => {
                const name = e.target.value;
                onUpdateProject((p) => {
                  p.name = name;
                });
              }}
              className="w-full px-2 py-1 rounded-[4px] border text-[12px] outline-none"
              style={{
                backgroundColor: THEME.INPUT,
                borderColor: THEME.INPUT_BORDER,
                color: THEME.TEXT,
              }}
            />

            <Section title="Formato" />
            {project.autoSettings && (
              <div className="text-[10.5px] pb-1" style={{ color: THEME.ACCENT }}>
                Ajuste automático según el 1.er clip de vídeo
              </div>
            )}
            <div className="flex gap-2">
              <select
                value={`${project.width}x${project.height}`}
                onChange={(e) => {
                  const [w, h] = e.target.value.split('x').map(Number);
                  onUpdateProject((p) => {
                    p.width = w;
                    p.height = h;
                    p.autoSettings = false;
                  });
                }}
                className="flex-1 h-[24px] px-1.5 rounded-[4px] border text-[11px] outline-none"
                style={{
                  backgroundColor: THEME.INPUT,
                  borderColor: THEME.INPUT_BORDER,
                  color: THEME.TEXT,
                }}
              >
                <option value="1920x1080">1920 × 1080 HD</option>
                <option value="3840x2160">3840 × 2160 4K</option>
                <option value="4096x2160">4096 × 2160 4K DCI</option>
                <option value="1280x720">1280 × 720 HD</option>
                <option value="1080x1920">1080 × 1920 Vertical</option>
                <option value="2160x3840">2160 × 3840 Vertical 4K</option>
                <option value="720x1280">720 × 1280 Vertical</option>
                <option value="1080x1080">1080 × 1080 Cuadrado</option>
                <option value="2160x2160">2160 × 2160 Cuadrado 4K</option>
                {![
                  '1920x1080',
                  '3840x2160',
                  '4096x2160',
                  '1280x720',
                  '1080x1920',
                  '2160x3840',
                  '720x1280',
                  '1080x1080',
                  '2160x2160',
                ].includes(`${project.width}x${project.height}`) && (
                  <option value={`${project.width}x${project.height}`}>
                    {project.width} × {project.height} Personalizado
                  </option>
                )}
              </select>
              <select
                value={project.fps}
                onChange={(e) => {
                  const f = parseFloat(e.target.value);
                  onUpdateProject((p) => {
                    p.fps = f;
                    p.autoSettings = false;
                  });
                }}
                className="w-24 h-[24px] px-1.5 rounded-[4px] border text-[11px] outline-none"
                style={{
                  backgroundColor: THEME.INPUT,
                  borderColor: THEME.INPUT_BORDER,
                  color: THEME.TEXT,
                }}
              >
                {[23.976, 24, 25, 29.97, 30, 50, 59.94, 60].map((f) => (
                  <option key={f} value={f}>
                    {f.toFixed(2)} fps
                  </option>
                ))}
              </select>
            </div>
            <Row label="Evento" value={project.eventName || 'Evento principal'} />
            <Row
              label="Inicio TC"
              value={timecode(0, project.fps, project.startTimecodeSeconds ?? 0, Boolean(project.dropFrame))}
            />
            <Row label="Duración" value={timecode(projectDuration(project), project.fps)} />
            <Row label="Clips" value={String(allClips(project).length)} />
            <Row label="Marcadores" value={String(project.markers.length)} />

            <Section title="Entrada / Salida" />
            <Row
              label="Entrada"
              value={
                project.inPoint !== null
                  ? timecode(
                      project.inPoint,
                      project.fps,
                      project.startTimecodeSeconds ?? 0,
                      Boolean(project.dropFrame),
                    )
                  : '--:--:--:--'
              }
            />
            <Row
              label="Salida"
              value={
                project.outPoint !== null
                  ? timecode(
                      project.outPoint,
                      project.fps,
                      project.startTimecodeSeconds ?? 0,
                      Boolean(project.dropFrame),
                    )
                  : '--:--:--:--'
              }
            />

            <Section title="Renderización y audio (Windows)" />
            <div className="flex items-center justify-between gap-2 py-0.5 text-[10.5px]">
              <span style={{ color: THEME.TEXT_FAINT }}>Códec</span>
              <select
                value={project.renderCodec === 'MP4 (H.264)' ? 'H.264 (AVC)' : project.renderCodec || 'H.264 (AVC)'}
                onChange={(e) => {
                  const v = e.target.value;
                  onUpdateProject((p) => {
                    p.renderCodec = v;
                  });
                }}
                className="h-[22px] max-w-[180px] px-1.5 rounded-[4px] border text-[10.5px] outline-none"
                style={{
                  backgroundColor: THEME.INPUT,
                  borderColor: THEME.INPUT_BORDER,
                  color: THEME.TEXT,
                }}
              >
                {WINDOWS_CODECS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id}
                  </option>
                ))}
              </select>
            </div>
            <Row
              label="Espacio de color"
              value={project.colorSpace || 'sRGB / Rec. 709 (Estándar Windows)'}
            />
            <Row
              label="Audio"
              value={`${project.audioChannels || 'Estéreo'} · ${((project.audioSampleRate || 48000) / 1000).toString().replace('.', ',')} kHz`}
            />
            <Row label="Compositor" value="HTML5 Canvas 2D + GPU WebGL2" />

            <Section title="Biblioteca" />
            <Row label="Elementos" value={String(mediaCount)} />
            <Row label="Importando" value={String(importingCount)} />
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onImport}
                className="px-2.5 py-1 rounded-[4px] border text-[11.5px] cursor-default hover:brightness-110"
                style={{
                  backgroundColor: THEME.SURFACE,
                  borderColor: THEME.SURFACE_BORDER,
                  color: THEME.TEXT,
                }}
              >
                Importar multimedia…
              </button>
              <button
                type="button"
                onClick={onExport}
                className="px-2.5 py-1 rounded-[4px] border text-[11.5px] cursor-default hover:brightness-110"
                style={{
                  backgroundColor: THEME.SURFACE,
                  borderColor: THEME.SURFACE_BORDER,
                  color: THEME.TEXT,
                }}
              >
                Exportar vídeo…
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
