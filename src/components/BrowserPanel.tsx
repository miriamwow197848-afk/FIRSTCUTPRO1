import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  EFFECT_PACKAGES,
  FILTER_PACKAGES,
  TRANSITION_PACKAGES,
  getCategoriesForKind,
} from '../data/catalog';
import {
  SOUND_CATEGORIES,
  SOUND_PRESETS,
  SoundPreset,
  SoundPresetKind,
  getSoundPreviewPeaks,
  loadSoundPresetAudio,
} from '../data/soundCatalog';
import {
  TITLE_CATEGORIES,
  TITLE_TEMPLATES,
  TitleTemplate,
} from '../data/titleCatalog';
import { MediaItem, SAMPLE_RATE, isAudioOnly } from '../media';
import {
  GEN_KINDS,
  GenKind,
  Id,
  Library,
  Project,
  SubtitleStylePresetId,
  allocId,
  autoChunkScriptToSubtitles,
  createSubtitleTrackStyle,
  formatSubtitlesToSrt,
  genKindName,
  parseSrtText,
  projectDuration,
  shortDur,
} from '../model';
import { genFrameToCanvas } from '../render';
import { SUBTITLE_PRESET_CARDS } from '../subtitleRender';
import { THEME } from '../theme';
import { BrowserTab } from '../types';
import type { EffectPackage, PackageKind } from '../types/effects';
import { ShaderCard } from './ShaderCard';
import { TitleCard } from './TitleCard';

function rgbToHex(rgb: [number, number, number]): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(rgb[0])}${h(rgb[1])}${h(rgb[2])}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [255, 255, 255];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 255,
    Number.isFinite(g) ? g : 255,
    Number.isFinite(b) ? b : 255,
  ];
}

interface BrowserPanelProps {
  width: number;
  browserTab: BrowserTab;
  libraries: Library[];
  selectedLibraryId: string;
  selectedEventId: string | null;
  projectsById: Record<string, Project>;
  activeProjectId: string;
  mediaItems: MediaItem[];
  selectedMediaId: Id | null;
  onSelectLibrary: (libId: string) => void;
  onToggleLibraryExpand: (libId: string) => void;
  onSelectEvent: (libId: string, eventId: string) => void;
  onNewLibrary: () => void;
  onNewEvent: (libId?: string) => void;
  onNewProject: (eventId?: string) => void;
  onNewProjectFromTemplate?: (eventId?: string) => void;
  onRenameLibrary: (libId: string) => void;
  onRenameEvent: (libId: string, eventId: string) => void;
  onCloseLibrary: (libId: string) => void;
  onOpenProject: (projectId: string) => void;
  onRenameProject: (projectId: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onSelectMedia: (id: Id) => void;
  onAppendMedia: (id: Id) => void;
  onDragMediaStart?: (id: Id) => void;
  onDragMediaEnd?: () => void;
  onInsertGenerator: (g: GenKind) => void;
  onImport: () => void;
  onAddDefaultTransition: () => void;
  onAddTitle: (lowerThird: boolean) => void;
  selectedTitleTemplateId?: string | null;
  onSelectTitleTemplate?: (tpl: TitleTemplate) => void;
  onApplyTitleTemplate?: (tpl: TitleTemplate) => void;
  onDragTitleStart?: (tpl: TitleTemplate) => void;
  onDragTitleEnd?: () => void;
  selectedShaderId?: string | null;
  appliedShaderIds?: Set<string>;
  onSelectShader?: (pkg: EffectPackage) => void;
  onApplyGpuShader?: (pkg: EffectPackage) => void;
  onDragShaderStart?: (pkg: EffectPackage) => void;
  onDragShaderEnd?: () => void;
  activeTemplateId?: string;
  selectedSoundId?: string | null;
  onSelectSound?: (preset: SoundPreset) => void;
  onAddSound?: (preset: SoundPreset) => void;
  onDragSoundStart?: (preset: SoundPreset) => void;
  onDragSoundEnd?: () => void;
  activeProject?: Project;
  playhead?: number;
  selectedSubtitleId?: Id | null;
  onSelectSubtitle?: (id: Id | null) => void;
  onUpdateProject?: (mutator: (p: Project) => void, recordUndo?: boolean) => void;
  onSeekPlayhead?: (t: number) => void;
  onToast?: (msg: string) => void;
}

const GeneratorThumb: React.FC<{ gen: GenKind; time?: number }> = ({ gen, time = 0.7 }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    genFrameToCanvas(ctx, gen, time, 160, 90);
  }, [gen, time]);
  return <canvas ref={ref} width={160} height={90} className="w-full h-full object-cover rounded-[3px]" />;
};

const WaveformThumb: React.FC<{ peaks: number[] }> = ({ peaks }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.clearRect(0, 0, w, h);
    if (peaks.length === 0) return;
    const mid = h / 2;
    ctx.strokeStyle = THEME.WAVE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < w; x += 1.5) {
      const idx = Math.min(peaks.length - 1, Math.floor((x / w) * peaks.length));
      const hh = Math.max(0.5, peaks[idx] * (h - 14) * 0.5);
      ctx.moveTo(x, mid - hh);
      ctx.lineTo(x, mid + hh);
    }
    ctx.stroke();
  }, [peaks]);
  return <canvas ref={ref} width={126} height={71} className="w-full h-full" />;
};

interface MediaClipCardProps {
  item: MediaItem;
  selected: boolean;
  onSelect: () => void;
  onAppend: () => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}

const MediaClipCard: React.FC<MediaClipCardProps> = ({
  item,
  selected,
  onSelect,
  onAppend,
  onDragStart,
  onDragEnd,
}) => {
  const [hoverFrac, setHoverFrac] = useState<number | null>(null);
  const audioOnly = isAudioOnly(item);

  const frames =
    item.filmstrip && item.filmstrip.length > 0
      ? item.filmstrip
      : item.thumbDataUrl
        ? [item.thumbDataUrl]
        : [];

  let activeThumbSrc = item.thumbDataUrl;
  if (hoverFrac !== null && frames.length > 1) {
    const idx = Math.min(frames.length - 1, Math.max(0, Math.floor(hoverFrac * frames.length)));
    activeThumbSrc = frames[idx];
  }

  const handleThumbMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const frac = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width));
    setHoverFrac(frac);
  };

  const skimTime = hoverFrac !== null ? hoverFrac * item.duration : 0;

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onSelect}
      onDoubleClick={onAppend}
      title="Arrastra a la línea de tiempo, haz doble clic para añadir al final o pulsa E/W/D/Q"
      className="w-[132px] h-[96px] rounded-[4px] p-[3px] flex flex-col justify-between cursor-grab active:cursor-grabbing transition-colors"
      style={{
        backgroundColor: selected ? THEME.ACCENT_DIM : THEME.CARD,
        boxShadow: selected ? 'none' : `inset 0 0 0 1px ${THEME.HAIRLINE}`,
      }}
    >
      <div
        onMouseMove={handleThumbMouseMove}
        onMouseLeave={() => setHoverFrac(null)}
        className="w-[126px] h-[71px] rounded-[3px] overflow-hidden flex items-center justify-center relative"
        style={{ backgroundColor: '#101216' }}
      >
        {audioOnly ? (
          <WaveformThumb peaks={item.peaks} />
        ) : item.kind === 'Gen' && item.genKind ? (
          <GeneratorThumb
            gen={item.genKind}
            time={hoverFrac !== null ? hoverFrac * Math.max(2, item.duration * 0.6) : 0.7}
          />
        ) : activeThumbSrc ? (
          <img
            src={activeThumbSrc}
            alt={item.name}
            draggable={false}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-[10px]" style={{ color: THEME.TEXT_FAINT }}>
            {item.status === 'Importing' ? 'importando…' : 'sin vista previa'}
          </span>
        )}

        {/* FCP-style Browser skimmer line & live hover timecode */}
        {hoverFrac !== null && (
          <>
            <div
              className="absolute top-0 bottom-0 w-[1.5px] pointer-events-none"
              style={{
                left: `${(hoverFrac * 100).toFixed(2)}%`,
                backgroundColor: THEME.SKIMMER,
                boxShadow: '0 0 4px rgba(0,0,0,0.8)',
              }}
            />
            <div
              className="absolute bottom-1 right-1 px-1 py-[1px] rounded-[2px] text-[8.5px] font-mono pointer-events-none"
              style={{
                backgroundColor: 'rgba(10, 10, 13, 0.84)',
                color: '#f4f4f6',
              }}
            >
              {shortDur(skimTime)}
            </div>
          </>
        )}

        {/* Filmstrip indicator dots for multi-frame videos */}
        {item.kind === 'Video' && frames.length > 1 && hoverFrac === null && (
          <div className="absolute bottom-1 left-1 right-1 flex gap-[1.5px] pointer-events-none opacity-65">
            {frames.slice(0, 8).map((_, idx) => (
              <span
                key={idx}
                className="h-[2px] flex-1 rounded-full"
                style={{ backgroundColor: 'rgba(255,255,255,0.6)' }}
              />
            ))}
          </div>
        )}

        {item.status === 'Failed' && (
          <span className="absolute text-[18px]" style={{ color: THEME.MARK }}>
            ⚠
          </span>
        )}
      </div>
      <div className="flex items-center justify-between px-1 pb-0.5">
        <span
          className="text-[10.5px] truncate max-w-[88px]"
          style={{ color: selected ? '#ffffff' : THEME.TEXT }}
        >
          {item.name}
        </span>
        <span
          className="text-[9.5px]"
          style={{ color: selected ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT }}
        >
          {shortDur(item.duration)}
        </span>
      </div>
    </div>
  );
};

export const BrowserPanel: React.FC<BrowserPanelProps> = ({
  width,
  browserTab,
  libraries,
  selectedLibraryId,
  selectedEventId,
  projectsById,
  activeProjectId,
  mediaItems,
  selectedMediaId,
  onSelectLibrary,
  onToggleLibraryExpand,
  onSelectEvent,
  onNewLibrary,
  onNewEvent,
  onNewProject,
  onNewProjectFromTemplate,
  onRenameLibrary,
  onRenameEvent,
  onCloseLibrary,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onSelectMedia,
  onAppendMedia,
  onDragMediaStart,
  onDragMediaEnd,
  onInsertGenerator,
  onImport,
  onAddDefaultTransition,
  onAddTitle,
  selectedTitleTemplateId = null,
  onSelectTitleTemplate,
  onApplyTitleTemplate,
  onDragTitleStart,
  onDragTitleEnd,
  selectedShaderId = null,
  appliedShaderIds,
  onSelectShader,
  onApplyGpuShader,
  onDragShaderStart,
  onDragShaderEnd,
  activeTemplateId,
  selectedSoundId = null,
  onSelectSound,
  onAddSound,
  onDragSoundStart,
  onDragSoundEnd,
  activeProject,
  playhead = 0,
  selectedSubtitleId = null,
  onSelectSubtitle,
  onUpdateProject,
  onSeekPlayhead,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [shaderSearchQuery, setShaderSearchQuery] = useState('');
  const [shaderCategory, setShaderCategory] = useState<string>('Todos');
  const [titleSearchQuery, setTitleSearchQuery] = useState('');
  const [titleCategory, setTitleCategory] = useState<string>('Todos');
  const [soundSearchQuery, setSoundSearchQuery] = useState('');
  const [soundCategory, setSoundCategory] = useState<string>('Todos');
  const [soundKindFilter, setSoundKindFilter] = useState<'all' | SoundPresetKind>('all');
  const [playingSoundId, setPlayingSoundId] = useState<string | null>(null);
  const [subtitleScriptInput, setSubtitleScriptInput] = useState('');
  const [subtitleStartAtPlayhead, setSubtitleStartAtPlayhead] = useState(true);
  const srtInputRef = useRef<HTMLInputElement>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewAudioSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const previewSeqRef = useRef(0);
  const sideW = Math.min(182, Math.max(145, width * 0.36));

  const stopPreviewSound = () => {
    previewSeqRef.current++;
    if (previewAudioSrcRef.current) {
      try {
        previewAudioSrcRef.current.onended = null;
        previewAudioSrcRef.current.stop();
        previewAudioSrcRef.current.disconnect();
      } catch {
        // ignore
      }
      previewAudioSrcRef.current = null;
    }
    setPlayingSoundId(null);
  };

  const togglePreviewSound = async (preset: SoundPreset) => {
    if (playingSoundId === preset.id) {
      stopPreviewSound();
      return;
    }
    stopPreviewSound();
    const seq = ++previewSeqRef.current;
    try {
      setPlayingSoundId(preset.id);
      const { samples } = await loadSoundPresetAudio(preset);
      if (previewSeqRef.current !== seq) return;
      const frames = Math.floor(samples.length / 2);
      if (frames <= 0) {
        setPlayingSoundId(null);
        return;
      }
      if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === 'closed') {
        previewAudioCtxRef.current = new AudioContext({ sampleRate: SAMPLE_RATE });
      }
      const ctx = previewAudioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (previewSeqRef.current !== seq) return;
      const ab = ctx.createBuffer(2, frames, SAMPLE_RATE);
      const ch0 = ab.getChannelData(0);
      const ch1 = ab.getChannelData(1);
      for (let i = 0; i < frames; i++) {
        ch0[i] = samples[i * 2];
        ch1[i] = samples[i * 2 + 1];
      }
      const src = ctx.createBufferSource();
      src.buffer = ab;
      src.connect(ctx.destination);
      src.onended = () => {
        if (previewAudioSrcRef.current === src) {
          previewAudioSrcRef.current = null;
          setPlayingSoundId(null);
        }
      };
      previewAudioSrcRef.current = src;
      src.start();
    } catch {
      if (previewSeqRef.current === seq) {
        setPlayingSoundId(null);
      }
    }
  };

  useEffect(() => {
    setShaderCategory('Todos');
    setTitleCategory('Todos');
    setSoundCategory('Todos');
    setSoundKindFilter('all');
    if (browserTab !== 'Audio') {
      stopPreviewSound();
    }
  }, [browserTab]);

  useEffect(() => {
    return () => {
      stopPreviewSound();
      if (previewAudioCtxRef.current) {
        void previewAudioCtxRef.current.close().catch(() => {});
        previewAudioCtxRef.current = null;
      }
    };
  }, []);

  const soundCategories = useMemo(
    () =>
      SOUND_CATEGORIES.map((cat) => ({
        name: cat,
        count: SOUND_PRESETS.filter((p) => p.category === cat).length,
      })),
    [],
  );

  const filteredSounds = useMemo(() => {
    const q = soundSearchQuery.trim().toLowerCase();
    const list = SOUND_PRESETS.filter((p) => {
      if (soundCategory !== 'Todos' && p.category !== soundCategory) return false;
      if (soundKindFilter !== 'all' && p.kind !== soundKindFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
    if (!activeTemplateId) return list;
    return [...list].sort((a, b) => {
      const aRec = a.templateIds?.includes(activeTemplateId) ? 1 : 0;
      const bRec = b.templateIds?.includes(activeTemplateId) ? 1 : 0;
      return bRec - aRec;
    });
  }, [soundCategory, soundKindFilter, soundSearchQuery, activeTemplateId]);

  const titleCategories = useMemo(
    () =>
      TITLE_CATEGORIES.map((cat) => ({
        name: cat,
        count: TITLE_TEMPLATES.filter((t) => t.category === cat).length,
      })),
    [],
  );

  const filteredTitles = useMemo(() => {
    const q = titleSearchQuery.trim().toLowerCase();
    return TITLE_TEMPLATES.filter((tpl) => {
      if (titleCategory !== 'Todos' && tpl.category !== titleCategory) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q)
      );
    });
  }, [titleCategory, titleSearchQuery]);

  const activeShaderKind: PackageKind | null =
    browserTab === 'Effects'
      ? 'effect'
      : browserTab === 'Filters'
        ? 'filter'
        : browserTab === 'Transitions'
          ? 'transition'
          : null;

  const shaderSourceList = useMemo(() => {
    if (activeShaderKind === 'effect') return EFFECT_PACKAGES;
    if (activeShaderKind === 'filter') return FILTER_PACKAGES;
    if (activeShaderKind === 'transition') return TRANSITION_PACKAGES;
    return [];
  }, [activeShaderKind]);

  const shaderCategories = useMemo(() => {
    if (!activeShaderKind) return [];
    const cats = getCategoriesForKind(activeShaderKind);
    return cats.map((cat) => ({
      name: cat,
      count: shaderSourceList.filter((p) => p.category === cat).length,
    }));
  }, [activeShaderKind, shaderSourceList]);

  const filteredShaders = useMemo(() => {
    if (!activeShaderKind) return [];
    const q = shaderSearchQuery.trim().toLowerCase();
    return shaderSourceList.filter((pkg) => {
      if (shaderCategory !== 'Todos' && shaderCategory !== 'Generadores' && pkg.category !== shaderCategory) {
        return false;
      }
      if (shaderCategory === 'Generadores') return false;
      if (!q) return true;
      return (
        pkg.name.toLowerCase().includes(q) ||
        pkg.category.toLowerCase().includes(q) ||
        pkg.description.toLowerCase().includes(q)
      );
    });
  }, [activeShaderKind, shaderSourceList, shaderCategory, shaderSearchQuery]);

  const selectedLibrary = useMemo(
    () => libraries.find((l) => l.id === selectedLibraryId) ?? libraries[0],
    [libraries, selectedLibraryId],
  );

  const selectedEvent = useMemo(() => {
    if (!selectedLibrary || !selectedEventId) return null;
    return selectedLibrary.events.find((e) => e.id === selectedEventId) ?? null;
  }, [selectedLibrary, selectedEventId]);

  const { visibleProjects, visibleMedia } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const eventsScope = selectedEvent
      ? [selectedEvent]
      : selectedLibrary
        ? selectedLibrary.events
        : [];

    const projIdSet = new Set<string>();
    const mediaIdSet = new Set<Id>();
    for (const ev of eventsScope) {
      for (const pid of ev.projectIds) projIdSet.add(pid);
      for (const mid of ev.mediaIds) mediaIdSet.add(mid);
    }

    const projs = Array.from(projIdSet)
      .map((pid) => projectsById[pid])
      .filter((p): p is Project => Boolean(p))
      .filter((p) => !q || p.name.toLowerCase().includes(q));

    const clips = mediaItems
      .filter((m) => mediaIdSet.has(m.id))
      .filter((m) => !q || m.name.toLowerCase().includes(q));

    return { visibleProjects: projs, visibleMedia: clips };
  }, [selectedLibrary, selectedEvent, projectsById, mediaItems, searchQuery]);

  const totalProjectCount = Object.keys(projectsById).length;
  const targetEventIdForNewProject =
    selectedEvent?.id ?? selectedLibrary?.events[0]?.id ?? undefined;

  return (
    <div
      className="h-full shrink-0 flex flex-col border-r select-none"
      style={{ width, backgroundColor: THEME.PANEL, borderColor: THEME.BORDER }}
    >
      {/* Header */}
      <div
        className="h-[26px] shrink-0 flex items-center justify-between px-2.5 border-b gap-2"
        style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
      >
        <span className="text-[11.5px] truncate" style={{ color: THEME.TEXT_DIM }}>
          {selectedEvent
            ? `${selectedLibrary?.name ?? ''} › ${selectedEvent.name}`
            : selectedLibrary?.name || 'Bibliotecas'}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onNewProject(targetEventIdForNewProject)}
            title="Nuevo proyecto en este evento (Ctrl+N)"
            className="px-1.5 py-0.5 text-[10.5px] rounded-[4px] border cursor-default hover:brightness-110"
            style={{
              backgroundColor: THEME.SURFACE,
              borderColor: THEME.SURFACE_BORDER,
              color: THEME.TEXT,
            }}
          >
            + Proy
          </button>
          <button
            type="button"
            onClick={onImport}
            title="Importar multimedia en el evento seleccionado (Ctrl+I)"
            className="px-2 py-0.5 text-[10.5px] rounded-[4px] border cursor-default hover:brightness-110"
            style={{
              backgroundColor: THEME.SURFACE,
              borderColor: THEME.SURFACE_BORDER,
              color: THEME.TEXT,
            }}
          >
            Importar…
          </button>
        </div>
      </div>

      {/* Body split: FCP Libraries/Events (or Shader / Title Categories) sidebar + main */}
      <div className="flex-1 min-h-0 flex">
        {browserTab === 'Titles' ? (
          <div
            className="h-full shrink-0 border-r flex flex-col"
            style={{ width: sideW, backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
          >
            <div
              className="px-2 py-1.5 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: THEME.HAIRLINE }}
            >
              <span className="text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                Categorías
              </span>
              <span className="text-[9.5px] font-mono" style={{ color: THEME.TEXT_FAINT }}>
                {TITLE_TEMPLATES.length}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-1 space-y-0.5">
              <button
                type="button"
                onClick={() => setTitleCategory('Todos')}
                className="w-full h-[22px] px-2 rounded-[3px] flex items-center justify-between text-[11px] cursor-default"
                style={{
                  backgroundColor: titleCategory === 'Todos' ? THEME.ACCENT_DIM : 'transparent',
                  color: titleCategory === 'Todos' ? '#ffffff' : THEME.TEXT,
                }}
              >
                <span className="truncate">Todos</span>
                <span
                  className="text-[9.5px] font-mono"
                  style={{ color: titleCategory === 'Todos' ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT }}
                >
                  {TITLE_TEMPLATES.length}
                </span>
              </button>
              {titleCategories.map((cat) => {
                const active = titleCategory === cat.name;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setTitleCategory(cat.name)}
                    className="w-full h-[22px] px-2 rounded-[3px] flex items-center justify-between text-[11px] cursor-default hover:bg-[var(--t-surface-hover)]"
                    style={{
                      backgroundColor: active ? THEME.ACCENT_DIM : 'transparent',
                      color: active ? '#ffffff' : THEME.TEXT_DIM,
                    }}
                  >
                    <span className="truncate">{cat.name}</span>
                    <span
                      className="text-[9.5px] font-mono"
                      style={{ color: active ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT }}
                    >
                      {cat.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : activeShaderKind ? (
          <div
            className="h-full shrink-0 border-r flex flex-col"
            style={{ width: sideW, backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
          >
            <div
              className="px-2 py-1.5 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: THEME.HAIRLINE }}
            >
              <span className="text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                Categorías GPU
              </span>
              <span className="text-[9.5px] font-mono" style={{ color: THEME.TEXT_FAINT }}>
                {shaderSourceList.length}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-1 space-y-0.5">
              <button
                type="button"
                onClick={() => setShaderCategory('Todos')}
                className="w-full h-[22px] px-2 rounded-[3px] flex items-center justify-between text-[11px] cursor-default"
                style={{
                  backgroundColor: shaderCategory === 'Todos' ? THEME.ACCENT_DIM : 'transparent',
                  color: shaderCategory === 'Todos' ? '#ffffff' : THEME.TEXT,
                }}
              >
                <span className="truncate">Todos</span>
                <span
                  className="text-[9.5px] font-mono"
                  style={{ color: shaderCategory === 'Todos' ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT }}
                >
                  {shaderSourceList.length}
                </span>
              </button>
              {shaderCategories.map((cat) => {
                const active = shaderCategory === cat.name;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => setShaderCategory(cat.name)}
                    className="w-full h-[22px] px-2 rounded-[3px] flex items-center justify-between text-[11px] cursor-default hover:bg-[var(--t-surface-hover)]"
                    style={{
                      backgroundColor: active ? THEME.ACCENT_DIM : 'transparent',
                      color: active ? '#ffffff' : THEME.TEXT_DIM,
                    }}
                  >
                    <span className="truncate">{cat.name}</span>
                    <span
                      className="text-[9.5px] font-mono"
                      style={{ color: active ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT }}
                    >
                      {cat.count}
                    </span>
                  </button>
                );
              })}
              {browserTab === 'Effects' && (
                <>
                  <div className="my-1 h-px" style={{ backgroundColor: THEME.HAIRLINE }} />
                  <button
                    type="button"
                    onClick={() => setShaderCategory('Generadores')}
                    className="w-full h-[22px] px-2 rounded-[3px] flex items-center justify-between text-[11px] cursor-default hover:bg-[var(--t-surface-hover)]"
                    style={{
                      backgroundColor:
                        shaderCategory === 'Generadores' ? THEME.ACCENT_DIM : 'transparent',
                      color: shaderCategory === 'Generadores' ? '#ffffff' : THEME.TEXT_DIM,
                    }}
                  >
                    <span className="truncate">Generadores</span>
                    <span
                      className="text-[9.5px] font-mono"
                      style={{
                        color: shaderCategory === 'Generadores' ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT,
                      }}
                    >
                      {GEN_KINDS.length}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : browserTab === 'Audio' ? (
          <div
            className="h-full shrink-0 border-r flex flex-col"
            style={{ width: sideW, backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
          >
            <div
              className="px-2 py-1.5 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: THEME.HAIRLINE }}
            >
              <span className="text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                Librería de sonido
              </span>
              <span className="text-[9.5px] font-mono" style={{ color: THEME.TEXT_FAINT }}>
                {SOUND_PRESETS.length}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-1 space-y-0.5">
              <button
                type="button"
                onClick={() => setSoundCategory('Todos')}
                className="w-full h-[22px] px-2 rounded-[3px] flex items-center justify-between text-[11px] cursor-default"
                style={{
                  backgroundColor: soundCategory === 'Todos' ? THEME.ACCENT_DIM : 'transparent',
                  color: soundCategory === 'Todos' ? '#ffffff' : THEME.TEXT,
                }}
              >
                <span className="truncate">Todos los sonidos</span>
                <span
                  className="text-[9.5px] font-mono"
                  style={{ color: soundCategory === 'Todos' ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT }}
                >
                  {SOUND_PRESETS.length}
                </span>
              </button>

              {(['Música — ', 'SFX — '] as const).map((prefix) => {
                const groupLabel = prefix === 'Música — ' ? 'Música temática' : 'Efectos (SFX)';
                const groupCats = soundCategories.filter((c) => c.name.startsWith(prefix));
                return (
                  <div key={prefix} className="pt-1.5 space-y-0.5">
                    <div
                      className="px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider"
                      style={{ color: THEME.TEXT_FAINT }}
                    >
                      {groupLabel}
                    </div>
                    {groupCats.map((cat) => {
                      const active = soundCategory === cat.name;
                      const shortName = cat.name.replace(prefix, '');
                      return (
                        <button
                          key={cat.name}
                          type="button"
                          title={cat.name}
                          onClick={() => setSoundCategory(cat.name)}
                          className="w-full h-[22px] px-2 rounded-[3px] flex items-center justify-between text-[11px] cursor-default hover:bg-[var(--t-surface-hover)]"
                          style={{
                            backgroundColor: active ? THEME.ACCENT_DIM : 'transparent',
                            color: active ? '#ffffff' : THEME.TEXT_DIM,
                          }}
                        >
                          <span className="truncate">{shortName}</span>
                          <span
                            className="text-[9.5px] font-mono ml-1 shrink-0"
                            style={{ color: active ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT }}
                          >
                            {cat.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        ) : browserTab === 'Subtitles' ? (
          <div
            className="h-full shrink-0 border-r flex flex-col"
            style={{ width: sideW, backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
          >
            <div
              className="px-2 py-1.5 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: THEME.HAIRLINE }}
            >
              <span className="text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                Estilos virales
              </span>
              <span className="text-[9.5px] font-mono" style={{ color: THEME.TEXT_FAINT }}>
                {SUBTITLE_PRESET_CARDS.length}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1">
              {SUBTITLE_PRESET_CARDS.map((card) => {
                const curPreset = activeProject?.subtitleStyle?.presetId ?? 'hormozi';
                const active = curPreset === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      if (!onUpdateProject) return;
                      onUpdateProject((p) => {
                        const prevEnabled = p.subtitleStyle?.enabled ?? true;
                        const prevWords = p.subtitleStyle?.wordsPerCue;
                        const nextStyle = createSubtitleTrackStyle(card.id as SubtitleStylePresetId);
                        nextStyle.enabled = prevEnabled;
                        if (prevWords) nextStyle.wordsPerCue = prevWords;
                        p.subtitleStyle = nextStyle;
                      }, true);
                      onToast?.(`Estilo de subtítulos: ${card.name}`);
                    }}
                    className="w-full p-1.5 rounded-[4px] border text-left transition-colors cursor-default"
                    style={{
                      backgroundColor: active ? THEME.CARD_SELECTED : THEME.CARD,
                      borderColor: active ? THEME.ACCENT : THEME.HAIRLINE,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-medium truncate" style={{ color: THEME.TEXT }}>
                        {card.name}
                      </span>
                      <span
                        className="px-1 py-[1px] rounded-[2px] text-[8.5px] shrink-0"
                        style={{
                          backgroundColor: active ? THEME.ACCENT_DIM : THEME.SURFACE,
                          color: active ? '#ffffff' : THEME.TEXT_DIM,
                        }}
                      >
                        {card.badge}
                      </span>
                    </div>
                    <p className="text-[9.5px] leading-snug mt-0.5 line-clamp-2" style={{ color: THEME.TEXT_FAINT }}>
                      {card.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* Sidebar: Bibliotecas -> Eventos */
          <div
            className="h-full shrink-0 border-r flex flex-col"
            style={{ width: sideW, backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
          >
          {/* Sidebar quick actions */}
          <div
            className="px-1.5 py-1 border-b flex items-center justify-between gap-1 shrink-0"
            style={{ borderColor: THEME.HAIRLINE }}
          >
            <span className="text-[10px] uppercase tracking-wider px-1" style={{ color: THEME.TEXT_FAINT }}>
              Bibliotecas
            </span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={onNewLibrary}
                title="Nueva biblioteca…"
                className="px-1 py-0.5 text-[10px] rounded-[3px] hover:bg-[var(--t-surface-hover)] cursor-default"
                style={{ color: THEME.TEXT_DIM }}
              >
                +Bib
              </button>
              <button
                type="button"
                onClick={() => onNewEvent(selectedLibrary?.id)}
                title="Nuevo evento… (Alt+N)"
                className="px-1 py-0.5 text-[10px] rounded-[3px] hover:bg-[var(--t-surface-hover)] cursor-default"
                style={{ color: THEME.TEXT_DIM }}
              >
                +Ev
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-1">
            {libraries.map((lib) => {
              const libSelected = selectedLibraryId === lib.id && selectedEventId === null;
              return (
                <div key={lib.id} className="mb-1">
                  {/* Library row */}
                  <div
                    onClick={() => onSelectLibrary(lib.id)}
                    onDoubleClick={() => onRenameLibrary(lib.id)}
                    className="group h-[22px] px-1 rounded-[3px] flex items-center justify-between gap-1 cursor-default"
                    style={{
                      backgroundColor: libSelected ? THEME.ACCENT_DIM : 'transparent',
                      color: libSelected ? '#ffffff' : THEME.TEXT,
                    }}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLibraryExpand(lib.id);
                        }}
                        className="w-3.5 text-[9px] text-center shrink-0 cursor-default"
                        style={{ color: libSelected ? '#ffffff' : THEME.TEXT_FAINT }}
                      >
                        {lib.expanded ? '▾' : '▸'}
                      </button>
                      <span className="text-[10.5px] shrink-0">🗂</span>
                      <span className="text-[11px] font-medium truncate" title={lib.name}>
                        {lib.name}
                      </span>
                    </div>
                    <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNewEvent(lib.id);
                        }}
                        title="Nuevo evento en esta biblioteca"
                        className="px-1 text-[10px] rounded hover:bg-black/25 cursor-default"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRenameLibrary(lib.id);
                        }}
                        title="Renombrar biblioteca"
                        className="px-1 text-[9.5px] rounded hover:bg-black/25 cursor-default"
                      >
                        ✎
                      </button>
                      {libraries.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseLibrary(lib.id);
                          }}
                          title="Cerrar biblioteca"
                          className="px-1 text-[10px] rounded hover:bg-black/25 cursor-default"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Events inside library */}
                  {lib.expanded &&
                    lib.events.map((ev) => {
                      const evSelected = selectedLibraryId === lib.id && selectedEventId === ev.id;
                      const count = ev.projectIds.length + ev.mediaIds.length;
                      return (
                        <div
                          key={ev.id}
                          onClick={() => onSelectEvent(lib.id, ev.id)}
                          onDoubleClick={() => onRenameEvent(lib.id, ev.id)}
                          className="group h-[21px] pl-5 pr-1.5 rounded-[3px] flex items-center justify-between gap-1 cursor-default mt-0.5"
                          style={{
                            backgroundColor: evSelected ? THEME.ACCENT_DIM : 'transparent',
                            color: evSelected ? '#ffffff' : THEME.TEXT_DIM,
                          }}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="text-[10px] shrink-0"
                              style={{ color: evSelected ? '#ffffff' : THEME.TEXT_FAINT }}
                            >
                              ★
                            </span>
                            <span className="text-[11px] truncate" title={ev.name}>
                              {ev.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className="text-[9.5px] group-hover:hidden"
                              style={{ color: evSelected ? 'rgba(255,255,255,0.85)' : THEME.TEXT_FAINT }}
                            >
                              {count}
                            </span>
                            <div className="hidden group-hover:flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNewProject(ev.id);
                                }}
                                title="Nuevo proyecto en este evento"
                                className="px-1 text-[10px] rounded hover:bg-black/25 cursor-default"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRenameEvent(lib.id, ev.id);
                                }}
                                title="Renombrar evento"
                                className="px-1 text-[9.5px] rounded hover:bg-black/25 cursor-default"
                              >
                                ✎
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
              );
            })}
          </div>
        </div>
        )}

        {/* Main Content */}
        <div className="flex-1 min-w-0 h-full flex flex-col p-2 overflow-hidden">
          {browserTab === 'Media' && (
            <>
              {/* Top filter & info bar */}
              <div
                className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b shrink-0"
                style={{ borderColor: THEME.HAIRLINE }}
              >
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[12px] truncate" style={{ color: THEME.TEXT }}>
                    {selectedEvent ? selectedEvent.name : selectedLibrary?.name || 'Contenido'}
                  </span>
                  <span className="text-[10px] shrink-0" style={{ color: THEME.TEXT_FAINT }}>
                    {visibleProjects.length} proy. · {visibleMedia.length} clip
                    {visibleMedia.length === 1 ? '' : 's'}
                  </span>
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar…"
                  className="w-[116px] h-[20px] px-2 rounded-[4px] border text-[10.5px] outline-none focus:border-[var(--t-accent)]"
                  style={{
                    backgroundColor: THEME.INPUT,
                    borderColor: THEME.INPUT_BORDER,
                    color: THEME.TEXT,
                  }}
                />
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5">
                {/* Proyectos section */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className="text-[10.5px] font-medium uppercase tracking-wider"
                      style={{ color: THEME.TEXT_FAINT }}
                    >
                      Proyectos ({visibleProjects.length})
                    </span>
                    <div className="flex items-center gap-1">
                      {onNewProjectFromTemplate && (
                        <button
                          type="button"
                          onClick={() => onNewProjectFromTemplate(targetEventIdForNewProject)}
                          title="Crear proyecto desde plantilla (Ctrl+Shift+N)"
                          className="text-[10.5px] px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--t-surface-hover)] cursor-default"
                          style={{ color: THEME.TEXT_DIM }}
                        >
                          Plantillas…
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNewProject(targetEventIdForNewProject)}
                        className="text-[10.5px] px-1.5 py-0.5 rounded-[3px] hover:bg-[var(--t-surface-hover)] cursor-default"
                        style={{ color: THEME.ACCENT }}
                      >
                        + Nuevo proyecto
                      </button>
                    </div>
                  </div>

                  {visibleProjects.length === 0 ? (
                    <div
                      className="px-2.5 py-2 rounded-[4px] border border-dashed text-[10.5px] flex items-center justify-between"
                      style={{ borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT_FAINT }}
                    >
                      <span>Sin proyectos en esta selección.</span>
                      <button
                        type="button"
                        onClick={() => onNewProject(targetEventIdForNewProject)}
                        className="px-2 py-0.5 rounded-[3px] border text-[10.5px] cursor-default"
                        style={{
                          backgroundColor: THEME.SURFACE,
                          borderColor: THEME.SURFACE_BORDER,
                          color: THEME.TEXT,
                        }}
                      >
                        Crear proyecto
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {visibleProjects.map((proj) => {
                        const pid = proj.id || '';
                        const isActive = pid === activeProjectId;
                        const dur = projectDuration(proj);
                        return (
                          <div
                            key={pid}
                            onDoubleClick={() => onOpenProject(pid)}
                            title="Haz doble clic para abrir este proyecto en la línea de tiempo"
                            className="group w-[178px] rounded-[4px] border p-1.5 flex flex-col justify-between cursor-default transition-colors"
                            style={{
                              backgroundColor: isActive ? THEME.CARD_SELECTED : THEME.CARD,
                              borderColor: isActive ? THEME.ACCENT : THEME.SURFACE_BORDER,
                            }}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px]">🎞</span>
                                  <span
                                    className="text-[11px] font-medium truncate"
                                    style={{ color: THEME.TEXT }}
                                  >
                                    {proj.name}
                                  </span>
                                </div>
                                <div className="text-[9.5px] mt-0.5" style={{ color: THEME.TEXT_FAINT }}>
                                  {proj.width}×{proj.height} · {Number(proj.fps.toFixed(2))}p · {shortDur(dur)}
                                </div>
                              </div>
                              {isActive && (
                                <span
                                  className="px-1.5 py-0.5 rounded-[3px] text-[9px] font-medium shrink-0"
                                  style={{ backgroundColor: THEME.ACCENT_DIM, color: '#ffffff' }}
                                >
                                  Abierto
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between mt-1.5 pt-1 border-t" style={{ borderColor: THEME.HAIRLINE }}>
                              <button
                                type="button"
                                onClick={() => onOpenProject(pid)}
                                className="text-[10px] px-1.5 py-0.5 rounded-[3px] cursor-default hover:brightness-110"
                                style={{
                                  backgroundColor: isActive ? THEME.ACCENT_SOFT : THEME.SURFACE,
                                  color: THEME.TEXT,
                                }}
                              >
                                {isActive ? 'En línea de tiempo' : 'Abrir'}
                              </button>
                              <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRenameProject(pid);
                                  }}
                                  title="Renombrar proyecto"
                                  className="px-1 py-0.5 text-[10px] rounded hover:bg-[var(--t-surface-hover)] cursor-default"
                                  style={{ color: THEME.TEXT_DIM }}
                                >
                                  ✎
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDuplicateProject(pid);
                                  }}
                                  title="Duplicar proyecto"
                                  className="px-1 py-0.5 text-[10px] rounded hover:bg-[var(--t-surface-hover)] cursor-default"
                                  style={{ color: THEME.TEXT_DIM }}
                                >
                                  ⧉
                                </button>
                                {totalProjectCount > 1 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteProject(pid);
                                    }}
                                    title="Eliminar proyecto"
                                    className="px-1 py-0.5 text-[10px] rounded hover:bg-red-500/25 cursor-default"
                                    style={{ color: THEME.TEXT_DIM }}
                                  >
                                    🗑
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Clips section */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span
                      className="text-[10.5px] font-medium uppercase tracking-wider"
                      style={{ color: THEME.TEXT_FAINT }}
                    >
                      Clips ({visibleMedia.length})
                    </span>
                    <span className="text-[9.5px]" style={{ color: THEME.TEXT_FAINT }}>
                      arrastra a la línea, doble clic o E/W/D/Q
                    </span>
                  </div>

                  {visibleMedia.length === 0 ? (
                    <div
                      className="px-3 py-4 rounded-[4px] border border-dashed text-center space-y-2"
                      style={{ borderColor: THEME.SURFACE_BORDER }}
                    >
                      <div className="text-[11px]" style={{ color: THEME.TEXT_FAINT }}>
                        {searchQuery
                          ? 'No hay clips que coincidan con la búsqueda.'
                          : 'Este evento aún no contiene clips.'}
                      </div>
                      {!searchQuery && (
                        <button
                          type="button"
                          onClick={onImport}
                          className="px-2.5 py-1 rounded-[4px] border text-[11px] cursor-default hover:brightness-110"
                          style={{
                            backgroundColor: THEME.SURFACE,
                            borderColor: THEME.SURFACE_BORDER,
                            color: THEME.TEXT,
                          }}
                        >
                          Importar multimedia…
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2 content-start">
                      {visibleMedia.map((item) => (
                        <MediaClipCard
                          key={item.id}
                          item={item}
                          selected={selectedMediaId === item.id}
                          onSelect={() => onSelectMedia(item.id)}
                          onAppend={() => onAppendMedia(item.id)}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/x-fdpro-media-id', String(item.id));
                            e.dataTransfer.setData('text/plain', String(item.id));
                            e.dataTransfer.effectAllowed = 'copy';
                            onSelectMedia(item.id);
                            onDragMediaStart?.(item.id);
                          }}
                          onDragEnd={() => onDragMediaEnd?.()}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {activeShaderKind && (
            <>
              <div
                className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b shrink-0"
                style={{ borderColor: THEME.HAIRLINE }}
              >
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[12px] truncate" style={{ color: THEME.TEXT }}>
                    {browserTab === 'Effects'
                      ? 'Efectos GPU'
                      : browserTab === 'Filters'
                        ? 'Filtros de color GPU'
                        : 'Transiciones GPU'}
                  </span>
                  <span className="text-[10px] shrink-0" style={{ color: THEME.TEXT_FAINT }}>
                    {shaderCategory === 'Generadores'
                      ? `${GEN_KINDS.length} generadores`
                      : `${filteredShaders.length} módulos`}
                  </span>
                </div>
                <input
                  type="text"
                  value={shaderSearchQuery}
                  onChange={(e) => setShaderSearchQuery(e.target.value)}
                  placeholder="Buscar módulo…"
                  className="w-[124px] h-[20px] px-2 rounded-[4px] border text-[10.5px] outline-none focus:border-[var(--t-accent)]"
                  style={{
                    backgroundColor: THEME.INPUT,
                    borderColor: THEME.INPUT_BORDER,
                    color: THEME.TEXT,
                  }}
                />
              </div>

              {browserTab === 'Transitions' && (
                <div
                  className="flex items-center justify-between gap-2 px-2 py-1.5 mb-2 rounded-[4px] border shrink-0"
                  style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
                >
                  <span className="text-[10px] truncate" style={{ color: THEME.TEXT_DIM }}>
                    Arrastra sobre un corte o haz doble clic para aplicar.
                  </span>
                  <button
                    type="button"
                    onClick={onAddDefaultTransition}
                    className="px-2 py-0.5 rounded-[4px] border text-[10.5px] shrink-0 cursor-default hover:brightness-110"
                    style={{
                      backgroundColor: THEME.SURFACE,
                      borderColor: THEME.SURFACE_BORDER,
                      color: THEME.TEXT,
                    }}
                  >
                    Disolución clásica (Ctrl+T)
                  </button>
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-3">
                {filteredShaders.length > 0 && (
                  <div
                    className={`grid gap-2 ${
                      width - sideW >= 320 ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {filteredShaders.map((pkg) => (
                      <ShaderCard
                        key={pkg.id}
                        pkg={pkg}
                        isSelected={selectedShaderId === pkg.id}
                        isApplied={Boolean(appliedShaderIds?.has(pkg.id))}
                        onSelect={(p) => onSelectShader?.(p)}
                        onQuickApply={(p) => onApplyGpuShader?.(p)}
                        onDragStartShader={onDragShaderStart}
                        onDragEndShader={onDragShaderEnd}
                      />
                    ))}
                  </div>
                )}

                {filteredShaders.length === 0 && shaderCategory !== 'Generadores' && (
                  <div
                    className="px-3 py-5 rounded-[4px] border border-dashed text-center text-[11px]"
                    style={{ borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT_FAINT }}
                  >
                    No hay módulos GPU que coincidan con «{shaderSearchQuery}».
                  </div>
                )}

                {browserTab === 'Effects' &&
                  (shaderCategory === 'Todos' || shaderCategory === 'Generadores') && (
                    <div className="pt-1">
                      <div
                        className="text-[10.5px] font-medium uppercase tracking-wider pb-1 mb-2 border-b"
                        style={{ borderColor: THEME.HAIRLINE, color: THEME.TEXT_FAINT }}
                      >
                        Generadores integrados
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {GEN_KINDS.map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => onInsertGenerator(g)}
                            className="px-2.5 py-1 rounded-[4px] border text-[11px] cursor-default hover:brightness-110"
                            style={{
                              backgroundColor: THEME.SURFACE,
                              borderColor: THEME.SURFACE_BORDER,
                              color: THEME.TEXT,
                            }}
                          >
                            Insertar {genKindName(g)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            </>
          )}

          {browserTab === 'Titles' && (
            <>
              <div
                className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b shrink-0"
                style={{ borderColor: THEME.HAIRLINE }}
              >
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[12px] truncate" style={{ color: THEME.TEXT }}>
                    Títulos y Gráficos
                  </span>
                  <span className="text-[10px] shrink-0" style={{ color: THEME.TEXT_FAINT }}>
                    {filteredTitles.length} plantillas
                  </span>
                </div>
                <input
                  type="text"
                  value={titleSearchQuery}
                  onChange={(e) => setTitleSearchQuery(e.target.value)}
                  placeholder="Buscar título…"
                  className="w-[124px] h-[20px] px-2 rounded-[4px] border text-[10.5px] outline-none focus:border-[var(--t-accent)]"
                  style={{
                    backgroundColor: THEME.INPUT,
                    borderColor: THEME.INPUT_BORDER,
                    color: THEME.TEXT,
                  }}
                />
              </div>

              <div
                className="flex items-center justify-between gap-2 px-2 py-1.5 mb-2 rounded-[4px] border shrink-0"
                style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
              >
                <span className="text-[10px] truncate" style={{ color: THEME.TEXT_DIM }}>
                  Arrastra a la línea de tiempo o haz doble clic para añadir en el cabezal.
                </span>
                <button
                  type="button"
                  onClick={() => onAddTitle(false)}
                  title="Añadir título rápido (Ctrl+Shift+T)"
                  className="px-2 py-0.5 rounded-[4px] border text-[10.5px] shrink-0 cursor-default hover:brightness-110"
                  style={{
                    backgroundColor: THEME.SURFACE,
                    borderColor: THEME.SURFACE_BORDER,
                    color: THEME.TEXT,
                  }}
                >
                  + Título rápido
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                {filteredTitles.length > 0 ? (
                  <div
                    className={`grid gap-2 ${
                      width - sideW >= 320 ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {filteredTitles.map((tpl) => (
                      <TitleCard
                        key={tpl.id}
                        template={tpl}
                        isSelected={selectedTitleTemplateId === tpl.id}
                        onSelect={(t) => onSelectTitleTemplate?.(t)}
                        onApply={(t) => onApplyTitleTemplate?.(t)}
                        onDragStartTitle={onDragTitleStart}
                        onDragEndTitle={onDragTitleEnd}
                      />
                    ))}
                  </div>
                ) : (
                  <div
                    className="px-3 py-5 rounded-[4px] border border-dashed text-center text-[11px]"
                    style={{ borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT_FAINT }}
                  >
                    No hay títulos que coincidan con «{titleSearchQuery}».
                  </div>
                )}
              </div>
            </>
          )}

          {browserTab === 'Audio' && (
            <>
              <div
                className="flex flex-wrap items-center justify-between gap-2 pb-1.5 mb-2 border-b shrink-0"
                style={{ borderColor: THEME.HAIRLINE }}
              >
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-[12px] truncate" style={{ color: THEME.TEXT }}>
                    {soundCategory === 'Todos' ? 'Música, Ambientes y SFX' : soundCategory}
                  </span>
                  <span className="text-[10px] shrink-0 font-mono" style={{ color: THEME.TEXT_FAINT }}>
                    {filteredSounds.length} pistas
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center rounded-[4px] border overflow-hidden" style={{ borderColor: THEME.SURFACE_BORDER }}>
                    {(
                      [
                        { id: 'all', label: 'Todo' },
                        { id: 'music', label: 'Música' },
                        { id: 'sfx', label: 'SFX' },
                        { id: 'ambient', label: 'Ambiente' },
                      ] as const
                    ).map((opt) => {
                      const active = soundKindFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSoundKindFilter(opt.id)}
                          className="px-1.5 h-[20px] text-[9.5px] cursor-default transition-colors"
                          style={{
                            backgroundColor: active ? THEME.ACCENT_DIM : THEME.SURFACE,
                            color: active ? '#ffffff' : THEME.TEXT_DIM,
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={soundSearchQuery}
                    onChange={(e) => setSoundSearchQuery(e.target.value)}
                    placeholder="Buscar tema, tag…"
                    className="w-[128px] h-[20px] px-2 rounded-[4px] border text-[10.5px] outline-none focus:border-[var(--t-accent)]"
                    style={{
                      backgroundColor: THEME.INPUT,
                      borderColor: THEME.INPUT_BORDER,
                      color: THEME.TEXT,
                    }}
                  />
                </div>
              </div>

              <div
                className="flex items-center justify-between gap-2 px-2 py-1.5 mb-2 rounded-[4px] border shrink-0"
                style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
              >
                <span className="text-[10px] truncate" style={{ color: THEME.TEXT_DIM }}>
                  Escucha previa, arrastra a una pista A1/A2 o haz doble clic para añadir en el cabezal.
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-1.5">
                {filteredSounds.length > 0 ? (
                  filteredSounds.map((preset) => {
                    const isSelected = selectedSoundId === preset.id;
                    const isPlayingPreset = playingSoundId === preset.id;
                    const isRec = Boolean(activeTemplateId && preset.templateIds?.includes(activeTemplateId));
                    const peaks = getSoundPreviewPeaks(preset);
                    const kindLabel =
                      preset.kind === 'music' ? 'Música' : preset.kind === 'ambient' ? 'Ambiente' : 'SFX';
                    return (
                      <div
                        key={preset.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-fdpro-sound-id', preset.id);
                          e.dataTransfer.setData('text/plain', preset.id);
                          e.dataTransfer.effectAllowed = 'copy';
                          onSelectSound?.(preset);
                          onDragSoundStart?.(preset);
                        }}
                        onDragEnd={() => onDragSoundEnd?.()}
                        onClick={() => onSelectSound?.(preset)}
                        onDoubleClick={() => onAddSound?.(preset)}
                        className="p-2 rounded-[5px] border flex items-center gap-2.5 cursor-grab active:cursor-grabbing transition-colors"
                        style={{
                          backgroundColor: isSelected ? THEME.CARD_SELECTED : THEME.CARD,
                          borderColor: isSelected ? THEME.ACCENT : isRec ? '#2e8b6e' : THEME.HAIRLINE,
                        }}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void togglePreviewSound(preset);
                          }}
                          title={isPlayingPreset ? 'Detener vista previa' : 'Escuchar vista previa'}
                          className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center border text-[11px] cursor-default hover:brightness-110"
                          style={{
                            backgroundColor: isPlayingPreset ? THEME.ACCENT_DIM : THEME.SURFACE,
                            borderColor: isPlayingPreset ? THEME.ACCENT : THEME.SURFACE_BORDER,
                            color: isPlayingPreset ? '#ffffff' : THEME.TEXT,
                          }}
                        >
                          {isPlayingPreset ? '■' : '▶'}
                        </button>

                        <div
                          className="w-[74px] h-[34px] rounded-[3px] overflow-hidden shrink-0 bg-[#101216] border"
                          style={{ borderColor: THEME.SURFACE_BORDER }}
                        >
                          <WaveformThumb peaks={peaks} />
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: preset.accentHex }}
                            />
                            <span className="text-[11.5px] font-medium truncate" style={{ color: THEME.TEXT }}>
                              {preset.name}
                            </span>
                            <span
                              className="px-1 py-[0.5px] rounded text-[8.5px] uppercase tracking-wide shrink-0 border"
                              style={{
                                backgroundColor: THEME.SURFACE,
                                borderColor: THEME.SURFACE_BORDER,
                                color: THEME.TEXT_DIM,
                              }}
                            >
                              {kindLabel}
                            </span>
                            {isRec && (
                              <span
                                className="px-1 py-[1px] rounded text-[8.5px] font-medium shrink-0"
                                style={{ backgroundColor: '#166534', color: '#dcfce7' }}
                              >
                                Recomendado
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[9.5px] mt-0.5" style={{ color: THEME.TEXT_FAINT }}>
                            <span className="truncate">{preset.category}</span>
                            <span>·</span>
                            <span className="font-mono shrink-0">{shortDur(preset.duration)}</span>
                            {preset.bpm && (
                              <>
                                <span>·</span>
                                <span className="font-mono shrink-0">{preset.bpm} BPM</span>
                              </>
                            )}
                          </div>
                          <p className="text-[10px] truncate mt-0.5" style={{ color: THEME.TEXT_DIM }}>
                            {preset.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddSound?.(preset);
                          }}
                          className="px-2 py-1 rounded-[4px] border text-[10.5px] shrink-0 cursor-default hover:brightness-110"
                          style={{
                            backgroundColor: '#17543e',
                            borderColor: '#26805f',
                            color: '#e6fff4',
                          }}
                        >
                          + Añadir
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <div
                    className="px-3 py-5 rounded-[4px] border border-dashed text-center text-[11px]"
                    style={{ borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT_FAINT }}
                  >
                    No hay sonidos que coincidan con «{soundSearchQuery}».
                  </div>
                )}
              </div>
            </>
          )}

          {browserTab === 'Subtitles' && activeProject && onUpdateProject && (() => {
            const subStyle = activeProject.subtitleStyle ?? createSubtitleTrackStyle('hormozi');
            const cues = [...(activeProject.subtitles ?? [])].sort((a, b) => a.start - b.start);

            const updateSubStyle = (patch: Partial<typeof subStyle>, recordUndo = false) => {
              onUpdateProject((p) => {
                p.subtitleStyle = { ...(p.subtitleStyle ?? createSubtitleTrackStyle('hormozi')), ...patch };
              }, recordUndo);
            };

            const handleGenerateFromScript = () => {
              if (!subtitleScriptInput.trim()) {
                onToast?.('Escribe o pega un guion para dividirlo en subtítulos');
                return;
              }
              const startT = subtitleStartAtPlayhead ? Math.max(0, playhead) : 0;
              let createdCount = 0;
              let firstId: Id | null = null;
              onUpdateProject((p) => {
                if (!p.subtitleStyle) p.subtitleStyle = createSubtitleTrackStyle('hormozi');
                p.subtitleStyle.enabled = true;
                const generated = autoChunkScriptToSubtitles(
                  subtitleScriptInput,
                  startT,
                  subStyle.wordsPerCue || 3,
                  145,
                  () => allocId(p),
                );
                createdCount = generated.length;
                if (generated.length > 0) firstId = generated[0].id;
                const existing = subtitleStartAtPlayhead ? p.subtitles ?? [] : [];
                p.subtitles = [...existing, ...generated].sort((a, b) => a.start - b.start);
              }, true);
              if (firstId !== null) onSelectSubtitle?.(firstId);
              onToast?.(`${createdCount} bloque(s) de subtítulo generados`);
            };

            const handleAddCueAtPlayhead = () => {
              let newId: Id | null = null;
              onUpdateProject((p) => {
                if (!p.subtitleStyle) p.subtitleStyle = createSubtitleTrackStyle('hormozi');
                p.subtitleStyle.enabled = true;
                newId = allocId(p);
                const t = Math.max(0, Math.round(playhead * 100) / 100);
                p.subtitles = [
                  ...(p.subtitles ?? []),
                  { id: newId, start: t, dur: 2.0, text: 'Nuevo subtítulo' },
                ].sort((a, b) => a.start - b.start);
              }, true);
              if (newId !== null) onSelectSubtitle?.(newId);
            };

            const handleExportSrt = () => {
              if (cues.length === 0) {
                onToast?.('No hay subtítulos que exportar');
                return;
              }
              const srt = formatSubtitlesToSrt(cues);
              const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${activeProject.name || 'subtitulos'}.srt`;
              a.click();
              URL.revokeObjectURL(url);
              onToast?.(`Exportado ${a.download}`);
            };

            const handleImportSrt = async (e: React.ChangeEvent<HTMLInputElement>) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const raw = await file.text();
              let importedCount = 0;
              onUpdateProject((p) => {
                if (!p.subtitleStyle) p.subtitleStyle = createSubtitleTrackStyle('hormozi');
                p.subtitleStyle.enabled = true;
                const parsed = parseSrtText(raw, () => allocId(p));
                importedCount = parsed.length;
                if (parsed.length > 0) p.subtitles = parsed;
              }, true);
              onToast?.(
                importedCount > 0
                  ? `${importedCount} subtítulo(s) importados desde .SRT`
                  : 'No se detectaron marcas de tiempo .SRT válidas',
              );
            };

            return (
              <>
                <input
                  ref={srtInputRef}
                  type="file"
                  accept=".srt,.txt"
                  onChange={handleImportSrt}
                  className="hidden"
                />
                <div
                  className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b shrink-0"
                  style={{ borderColor: THEME.HAIRLINE }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[12px] truncate" style={{ color: THEME.TEXT }}>
                      Subtítulos estilizados
                    </span>
                    <span className="text-[10px] font-mono shrink-0" style={{ color: THEME.TEXT_FAINT }}>
                      {cues.length} bloque{cues.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <label className="flex items-center gap-1 text-[10.5px] mr-1 cursor-pointer" style={{ color: THEME.TEXT_DIM }}>
                      <input
                        type="checkbox"
                        checked={subStyle.enabled}
                        onChange={(e) => updateSubStyle({ enabled: e.target.checked }, true)}
                      />
                      <span>Activos</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => srtInputRef.current?.click()}
                      className="px-2 py-0.5 rounded-[3px] border text-[10px] cursor-default hover:brightness-110"
                      style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
                    >
                      Importar .SRT
                    </button>
                    <button
                      type="button"
                      onClick={handleExportSrt}
                      disabled={cues.length === 0}
                      className="px-2 py-0.5 rounded-[3px] border text-[10px] cursor-default disabled:opacity-40 hover:enabled:brightness-110"
                      style={{ backgroundColor: THEME.SURFACE, borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT }}
                    >
                      Exportar .SRT
                    </button>
                  </div>
                </div>

                {/* Compact style inspector bar */}
                <div
                  className="p-2 mb-2 rounded-[5px] border space-y-1.5 shrink-0"
                  style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
                >
                  <div className="grid grid-cols-2 gap-2 text-[10.5px]">
                    <label className="flex items-center justify-between gap-1.5">
                      <span style={{ color: THEME.TEXT_DIM }}>Fuente</span>
                      <select
                        value={subStyle.fontFamily}
                        onChange={(e) => updateSubStyle({ fontFamily: e.target.value }, true)}
                        className="h-[20px] max-w-[130px] px-1 rounded-[3px] border text-[10px] outline-none"
                        style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER, color: THEME.TEXT }}
                      >
                        <option value='Impact, "Arial Black", "Segoe UI", sans-serif'>Impact / Black</option>
                        <option value='"Segoe UI", system-ui, sans-serif'>Sans Limpia</option>
                        <option value='Georgia, "Times New Roman", serif'>Georgia Serif</option>
                        <option value='ui-monospace, Consolas, monospace'>Monoespacio</option>
                      </select>
                    </label>
                    <label className="flex items-center justify-between gap-1.5">
                      <span style={{ color: THEME.TEXT_DIM }}>Tamaño ({Math.round(subStyle.fontSize)}px)</span>
                      <input
                        type="range"
                        min={32}
                        max={120}
                        value={subStyle.fontSize}
                        onChange={(e) => updateSubStyle({ fontSize: Number(e.target.value) })}
                        className="w-20"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-1.5">
                      <span style={{ color: THEME.TEXT_DIM }}>Altura Y ({Math.round(subStyle.y * 100)}%)</span>
                      <input
                        type="range"
                        min={12}
                        max={92}
                        value={Math.round(subStyle.y * 100)}
                        onChange={(e) => updateSubStyle({ y: Number(e.target.value) / 100 })}
                        className="w-20"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-1.5">
                      <span style={{ color: THEME.TEXT_DIM }}>Contorno ({Math.round(subStyle.strokeWidth)}px)</span>
                      <input
                        type="range"
                        min={0}
                        max={20}
                        value={subStyle.strokeWidth}
                        onChange={(e) => updateSubStyle({ strokeWidth: Number(e.target.value) })}
                        className="w-20"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-1.5">
                      <span style={{ color: THEME.TEXT_DIM }}>Caja ({Math.round(subStyle.bgOpacity * 100)}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(subStyle.bgOpacity * 100)}
                        onChange={(e) => updateSubStyle({ bgOpacity: Number(e.target.value) / 100 })}
                        className="w-20"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-1.5">
                      <span style={{ color: THEME.TEXT_DIM }}>Pal./bloque</span>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        value={subStyle.wordsPerCue}
                        onChange={(e) =>
                          updateSubStyle({ wordsPerCue: Math.max(1, Math.min(12, Number(e.target.value) || 3)) })
                        }
                        className="w-12 h-[20px] px-1 rounded-[3px] border text-[10.5px] font-mono text-right outline-none"
                        style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER, color: THEME.TEXT }}
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t text-[10px]" style={{ borderColor: THEME.HAIRLINE }}>
                    <div className="flex items-center gap-2.5">
                      <label className="flex items-center gap-1 cursor-pointer" style={{ color: THEME.TEXT_DIM }}>
                        <input
                          type="checkbox"
                          checked={subStyle.wordHighlight}
                          onChange={(e) => updateSubStyle({ wordHighlight: e.target.checked }, true)}
                        />
                        <span>Palabra activa</span>
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer" style={{ color: THEME.TEXT_DIM }}>
                        <input
                          type="checkbox"
                          checked={subStyle.uppercase}
                          onChange={(e) => updateSubStyle({ uppercase: e.target.checked }, true)}
                        />
                        <span>MAYÚS</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1" title="Color del texto">
                        <span style={{ color: THEME.TEXT_FAINT }}>Txt</span>
                        <input
                          type="color"
                          value={rgbToHex(subStyle.color)}
                          onChange={(e) => updateSubStyle({ color: hexToRgb(e.target.value) })}
                          className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
                        />
                      </label>
                      <label className="flex items-center gap-1" title="Color palabra resaltada">
                        <span style={{ color: THEME.TEXT_FAINT }}>Res</span>
                        <input
                          type="color"
                          value={rgbToHex(subStyle.highlightColor)}
                          onChange={(e) => updateSubStyle({ highlightColor: hexToRgb(e.target.value) })}
                          className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
                        />
                      </label>
                      <label className="flex items-center gap-1" title="Color de caja / pastilla">
                        <span style={{ color: THEME.TEXT_FAINT }}>Caja</span>
                        <input
                          type="color"
                          value={rgbToHex(subStyle.bgColor)}
                          onChange={(e) => updateSubStyle({ bgColor: hexToRgb(e.target.value) })}
                          className="w-4 h-4 bg-transparent border-0 cursor-pointer p-0"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Quick batch script generator */}
                <div
                  className="p-2 mb-2 rounded-[5px] border space-y-1.5 shrink-0"
                  style={{ backgroundColor: THEME.CARD_ALT, borderColor: THEME.HAIRLINE }}
                >
                  <textarea
                    rows={2}
                    value={subtitleScriptInput}
                    onChange={(e) => setSubtitleScriptInput(e.target.value)}
                    placeholder="Pega tu guion o locución para dividirlo automáticamente en bloques sincronizados…"
                    className="w-full px-2 py-1 rounded-[4px] border text-[10.5px] outline-none resize-none focus:border-[var(--t-accent)]"
                    style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER, color: THEME.TEXT }}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setSubtitleStartAtPlayhead(false)}
                        className="px-1.5 py-0.5 rounded-[3px] cursor-default"
                        style={{
                          backgroundColor: !subtitleStartAtPlayhead ? THEME.ACCENT_DIM : THEME.SURFACE,
                          color: !subtitleStartAtPlayhead ? '#ffffff' : THEME.TEXT_DIM,
                        }}
                      >
                        Desde 00:00
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubtitleStartAtPlayhead(true)}
                        className="px-1.5 py-0.5 rounded-[3px] cursor-default"
                        style={{
                          backgroundColor: subtitleStartAtPlayhead ? THEME.ACCENT_DIM : THEME.SURFACE,
                          color: subtitleStartAtPlayhead ? '#ffffff' : THEME.TEXT_DIM,
                        }}
                      >
                        Desde cabezal ({playhead.toFixed(1)}s)
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleGenerateFromScript}
                      className="px-2.5 py-0.5 rounded-[3px] text-[10.5px] font-medium text-white cursor-default hover:brightness-110"
                      style={{ backgroundColor: '#7c3aed' }}
                    >
                      Generar bloques
                    </button>
                  </div>
                </div>

                {/* Inline cue list */}
                <div className="flex items-center justify-between mb-1 shrink-0">
                  <span className="text-[10px] uppercase tracking-wider" style={{ color: THEME.TEXT_FAINT }}>
                    Bloques cronometrados (pista SUB)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleAddCueAtPlayhead}
                      className="px-2 py-0.5 rounded-[3px] border text-[10px] cursor-default hover:brightness-110"
                      style={{ backgroundColor: THEME.ACCENT_SOFT, borderColor: THEME.ACCENT, color: THEME.TEXT }}
                    >
                      + Añadir en cabezal
                    </button>
                    {cues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateProject((p) => {
                            p.subtitles = [];
                          }, true);
                          onSelectSubtitle?.(null);
                        }}
                        className="px-1.5 py-0.5 rounded-[3px] text-[10px] cursor-default hover:bg-red-500/20"
                        style={{ color: THEME.MARK }}
                      >
                        Vaciar
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-1">
                  {cues.length === 0 ? (
                    <div
                      className="px-3 py-4 rounded-[4px] border border-dashed text-center text-[10.5px]"
                      style={{ borderColor: THEME.SURFACE_BORDER, color: THEME.TEXT_FAINT }}
                    >
                      Aún no hay subtítulos. Pega un guion arriba, importa un .SRT o añade un bloque en el cabezal.
                    </div>
                  ) : (
                    cues.map((cue) => {
                      const isSel = selectedSubtitleId === cue.id;
                      const isActiveNow =
                        playhead >= cue.start - 1e-3 && playhead < cue.start + cue.dur - 1e-3;
                      return (
                        <div
                          key={cue.id}
                          onClick={() => {
                            onSelectSubtitle?.(cue.id);
                            onSeekPlayhead?.(cue.start + 0.02);
                          }}
                          className="p-1.5 rounded-[4px] border flex items-center gap-1.5 transition-colors"
                          style={{
                            backgroundColor: isSel
                              ? THEME.CARD_SELECTED
                              : isActiveNow
                                ? THEME.ACCENT_SOFT
                                : THEME.CARD,
                            borderColor: isSel
                              ? THEME.ACCENT
                              : isActiveNow
                                ? THEME.ACCENT_DIM
                                : THEME.HAIRLINE,
                          }}
                        >
                          <input
                            type="text"
                            value={cue.text}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectSubtitle?.(cue.id);
                            }}
                            onChange={(e) => {
                              const val = e.target.value;
                              onUpdateProject((p) => {
                                const target = (p.subtitles ?? []).find((x) => x.id === cue.id);
                                if (target) target.text = val;
                              }, false);
                            }}
                            className="flex-1 min-w-0 h-[22px] px-1.5 rounded-[3px] border text-[11px] outline-none focus:border-[var(--t-accent)]"
                            style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER, color: THEME.TEXT }}
                          />
                          <input
                            type="number"
                            step={0.1}
                            min={0}
                            title="Inicio (s)"
                            value={Number(cue.start.toFixed(2))}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const nextStart = Math.max(0, Number(e.target.value) || 0);
                              onUpdateProject((p) => {
                                const target = (p.subtitles ?? []).find((x) => x.id === cue.id);
                                if (target) target.start = nextStart;
                              }, false);
                            }}
                            className="w-12 h-[22px] px-1 rounded-[3px] border text-[10px] font-mono text-right outline-none"
                            style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER, color: THEME.TEXT_DIM }}
                          />
                          <input
                            type="number"
                            step={0.1}
                            min={0.2}
                            title="Duración (s)"
                            value={Number(cue.dur.toFixed(2))}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const nextDur = Math.max(0.2, Number(e.target.value) || 0.2);
                              onUpdateProject((p) => {
                                const target = (p.subtitles ?? []).find((x) => x.id === cue.id);
                                if (target) target.dur = nextDur;
                              }, false);
                            }}
                            className="w-11 h-[22px] px-1 rounded-[3px] border text-[10px] font-mono text-right outline-none"
                            style={{ backgroundColor: THEME.INPUT, borderColor: THEME.INPUT_BORDER, color: THEME.TEXT_DIM }}
                          />
                          <button
                            type="button"
                            title="Eliminar bloque"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateProject((p) => {
                                p.subtitles = (p.subtitles ?? []).filter((x) => x.id !== cue.id);
                              }, true);
                              if (selectedSubtitleId === cue.id) onSelectSubtitle?.(null);
                            }}
                            className="w-5 h-[22px] rounded-[3px] text-[11px] hover:bg-red-500/20 cursor-default"
                            style={{ color: THEME.TEXT_FAINT }}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
