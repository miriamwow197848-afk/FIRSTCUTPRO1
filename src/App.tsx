// @refresh reset
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AboutDialog,
  ChangeDurationDialog,
  CustomSpeedDialog,
  ExportProgressDialog,
  ExportSettingsDialog,
  HelpDialog,
  NewCompoundClipDialog,
  NewEventDialog,
  NewLibraryDialog,
  NewProjectConfig,
  NewProjectDialog,
  RenameDialog,
} from './components/Dialogs';
import { BrowserPanel } from './components/BrowserPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { MenuBar } from './components/MenuBar';
import { ProjectTemplateDialog } from './components/ProjectTemplateDialog';
import { SplashScreen } from './components/SplashScreen';
import { TimelineContextMenu } from './components/TimelineContextMenu';
import { TimelinePanel } from './components/TimelinePanel';
import { Toolbar } from './components/Toolbar';
import { ViewerPanel } from './components/ViewerPanel';
import { PACKAGES_BY_ID } from './data/catalog';
import {
  BuildTemplateOptions,
  ProjectTemplateId,
  buildProjectFromTemplate,
} from './data/projectTemplates';
import {
  SOUND_PRESETS,
  SOUND_PRESETS_BY_ID,
  SoundPreset,
  createMediaItemFromSoundPresetAsync,
} from './data/soundCatalog';
import { TITLE_TEMPLATES_BY_ID, TitleTemplate } from './data/titleCatalog';
import { exportTimelineWithWebCodecs, isWebCodecsAvailable } from './exportWebCodecs';
import {
  MediaItem,
  SAMPLE_RATE,
  createSeededMedia,
  decodeMediaFile,
  encodeAviBlob,
  encodeWavBlob,
  extractVideoFilmstrip,
  isAudioOnly,
  mixAudio,
} from './media';
import {
  ClipKind,
  DEFAULT_TRANSITION_SECONDS,
  GenKind,
  Id,
  Library,
  Project,
  addClipGpuLayer,
  addTransitionAt,
  allClips,
  allocId,
  appendClip,
  breakApartCompoundClip,
  clipAt,
  cloneProject,
  connectAt,
  createCompoundClip,
  createEmptyProject,
  cutPoints,
  defaultTitleSpec,
  deleteClip,
  detachClipAudio,
  duplicateClipInTimeline,
  findClip,
  frameDur,
  genKindName,
  insertAt,
  insertHoldFrameAt,
  markerToggle,
  overwriteAt,
  parseProject,
  primaryDuration,
  projectDuration,
  reframeProjectAspect,
  relayout,
  replacePlaceholderWithMedia,
  SafeZoneGuide,
  serializeProject,
  setClipDuration,
  setClipSpeed,
  setClipTransitionAt,
  shortDur,
  splitPrimaryAt,
  timecode,
  todayEventName,
  toggleClipReverse,
} from './model';
import { exportTimelineWithNativeFfmpeg, getNativeCapabilities, isNativeDesktop } from './nativeBridge';
import { pauseAllProjectVideos, prepareFrameMedia, renderFrameToCanvas } from './render';
import { createStarterProject } from './starterProject';
import { AppSkin, THEME, applySkin, getSavedSkin } from './theme';
import { BrowserTab, ExportJob, ExportSettings, Tool, WINDOWS_CODECS, resolveRecorderFormat } from './types';
import type { EffectPackage } from './types/effects';

type RenameTarget =
  | { kind: 'library'; id: string; initialName: string }
  | { kind: 'event'; libId: string; id: string; initialName: string }
  | { kind: 'project'; id: string; initialName: string }
  | { kind: 'clip'; id: Id; initialName: string };

export function App() {
  const initialMedia = useMemo(() => createSeededMedia(), []);
  const initialEventTitle = useMemo(() => todayEventName(), []);
  const initialStarter = useMemo(() => {
    const p = createStarterProject(initialMedia.items);
    p.id = 'proj-1';
    p.eventId = 'ev-1';
    p.eventName = initialEventTitle;
    return p;
  }, [initialMedia.items, initialEventTitle]);

  const [mediaItems, setMediaItems] = useState<MediaItem[]>(initialMedia.items);
  const nextMediaIdRef = useRef<Id>(initialMedia.nextId);
  const seqRef = useRef<number>(2);

  const [libraries, setLibraries] = useState<Library[]>(() => [
    {
      id: 'lib-1',
      name: 'Mi biblioteca',
      expanded: true,
      events: [
        {
          id: 'ev-1',
          name: initialEventTitle,
          mediaIds: initialMedia.items.map((i) => i.id),
          projectIds: ['proj-1'],
        },
      ],
    },
  ]);

  const [projectsById, setProjectsById] = useState<Record<string, Project>>(() => ({
    'proj-1': initialStarter,
  }));

  const [activeLibraryId, setActiveLibraryId] = useState<string>('lib-1');
  const [activeEventId, setActiveEventId] = useState<string | null>('ev-1');
  const [activeProjectId, setActiveProjectId] = useState<string>('proj-1');
  const [projectHistory, setProjectHistory] = useState<string[]>(['proj-1']);
  const [historyIdx, setHistoryIdx] = useState<number>(0);

  const [undoStacks, setUndoStacks] = useState<Record<string, Project[]>>({});
  const [redoStacks, setRedoStacks] = useState<Record<string, Project[]>>({});
  const [dirtyByProject, setDirtyByProject] = useState<Record<string, boolean>>({});

  const project = useMemo(() => {
    if (projectsById && typeof projectsById === 'object' && !Array.isArray(projectsById)) {
      return projectsById[activeProjectId] ?? Object.values(projectsById)[0] ?? initialStarter;
    }
    return initialStarter;
  }, [projectsById, activeProjectId, initialStarter]);

  const activeLibrary = useMemo(
    () => libraries.find((l) => l.id === activeLibraryId) ?? libraries[0],
    [libraries, activeLibraryId],
  );

  const activeEvent = useMemo(() => {
    if (!activeLibrary) return null;
    if (activeEventId) {
      const found = activeLibrary.events.find((e) => e.id === activeEventId);
      if (found) return found;
    }
    return activeLibrary.events[0] ?? null;
  }, [activeLibrary, activeEventId]);

  const [selection, setSelection] = useState<Id[]>(() =>
    initialStarter.primary[1] ? [initialStarter.primary[1].id] : [],
  );
  const [selectedSubtitleId, setSelectedSubtitleId] = useState<Id | null>(null);
  const [selectedMediaId, setSelectedMediaId] = useState<Id | null>(
    () => initialMedia.items[0]?.id ?? null,
  );

  const [tool, setTool] = useState<Tool>('Select');
  const [playhead, setPlayheadState] = useState<number>(3.2);
  const playheadRef = useRef<number>(3.2);
  const playheadListenersRef = useRef<Set<(t: number) => void>>(new Set());

  const subscribePlayhead = useCallback((fn: (t: number) => void) => {
    playheadListenersRef.current.add(fn);
    return () => {
      playheadListenersRef.current.delete(fn);
    };
  }, []);

  const notifyPlayheadListeners = useCallback((t: number) => {
    for (const fn of playheadListenersRef.current) fn(t);
  }, []);

  const setPlayhead = useCallback(
    (nextOrFn: number | ((prev: number) => number)) => {
      const next = typeof nextOrFn === 'function' ? nextOrFn(playheadRef.current) : nextOrFn;
      playheadRef.current = next;
      setPlayheadState(next);
      notifyPlayheadListeners(next);
    },
    [notifyPlayheadListeners],
  );

  const [playing, setPlaying] = useState<boolean>(false);
  const [playRate, setPlayRate] = useState<number>(1.0);
  const [zoom, setZoom] = useState<number>(46.0);
  const [scroll, setScroll] = useState<number>(0.0);
  const [snapping, setSnapping] = useState<boolean>(true);
  const [skimming, setSkimming] = useState<boolean>(true);
  const [showInspector, setShowInspector] = useState<boolean>(true);
  const [showBrowser, setShowBrowser] = useState<boolean>(true);
  const [browserTab, setBrowserTab] = useState<BrowserTab>('Media');
  const [browserWidth, setBrowserWidth] = useState<number>(540);
  const [timelineHeight, setTimelineHeight] = useState<number>(() =>
    Math.round(Math.max(220, Math.min(window.innerHeight * 0.72, window.innerHeight * 0.49))),
  );

  const [status, setStatus] = useState<string>(
    'Bibliotecas, eventos y línea de tiempo magnética listos — doble clic en un clip o E/W/D/Q para editar.',
  );

  const [skin, setSkin] = useState<AppSkin>(() => getSavedSkin());
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [showAbout, setShowAbout] = useState<boolean>(false);
  const [newProjectModal, setNewProjectModal] = useState<{ defaultEventId: string } | null>(null);
  const [templateWizardModal, setTemplateWizardModal] = useState<{ defaultEventId: string } | null>(
    null,
  );
  const [newEventModal, setNewEventModal] = useState<{ defaultLibraryId: string } | null>(null);
  const [showNewLibrary, setShowNewLibrary] = useState<boolean>(false);
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [exportSettings, setExportSettings] = useState<ExportSettings | null>(null);
  const [exportJob, setExportJob] = useState<ExportJob | null>(null);
  const [draggingMediaId, setDraggingMediaId] = useState<Id | null>(null);
  const [draggingShaderId, setDraggingShaderId] = useState<string | null>(null);
  const [selectedShaderId, setSelectedShaderId] = useState<string | null>(null);
  const [draggingTitleId, setDraggingTitleId] = useState<string | null>(null);
  const [selectedTitleTemplateId, setSelectedTitleTemplateId] = useState<string | null>(null);
  const [draggingSoundId, setDraggingSoundId] = useState<string | null>(null);
  const [selectedSoundId, setSelectedSoundId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    time: number;
    clipId: Id | null;
  } | null>(null);
  const [compoundModal, setCompoundModal] = useState<{
    ids: Id[];
    defaultName: string;
  } | null>(null);
  const [durationModal, setDurationModal] = useState<{
    clipId: Id;
    clipName: string;
    initialSeconds: number;
    maxSeconds?: number;
  } | null>(null);
  const [speedModal, setSpeedModal] = useState<{
    clipIds: Id[];
    clipName: string;
    initialSpeed: number;
    initialReversed: boolean;
  } | null>(null);

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const exportCancelRef = useRef<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const projectRef = useRef<Project>(project);
  projectRef.current = project;

  const unlockAudioContext = useCallback(() => {
    try {
      const actx = audioCtxRef.current ?? new AudioContext({ sampleRate: SAMPLE_RATE });
      audioCtxRef.current = actx;
      if (actx.state === 'suspended') {
        void actx.resume();
      }
    } catch {
      // ignore AudioContext errors
    }
  }, []);

  const mediaMap = useMemo(() => {
    const m = new Map<Id, MediaItem>();
    for (const item of mediaItems) m.set(item.id, item);
    return m;
  }, [mediaItems]);

  const toast = useCallback((msg: string) => {
    setStatus(msg);
  }, []);

  useEffect(() => {
    applySkin(skin);
  }, [skin]);

  const handleChangeSkin = useCallback(
    (nextSkin: AppSkin) => {
      applySkin(nextSkin);
      setSkin(nextSkin);
      const label = nextSkin === 'dark' ? 'Oscuro' : nextSkin === 'light' ? 'Claro' : 'Windows';
      toast(`Aspecto cambiado a ${label}`);
    },
    [toast],
  );

  const currentUndo = undoStacks[activeProjectId] ?? [];
  const currentRedo = redoStacks[activeProjectId] ?? [];
  const currentDirty = Boolean(dirtyByProject[activeProjectId]);

  const pushUndo = useCallback((pid: string, prev: Project) => {
    setUndoStacks((u) => ({
      ...u,
      [pid]: [...(u[pid] ?? []).slice(-59), cloneProject(prev)],
    }));
    setRedoStacks((r) => ({ ...r, [pid]: [] }));
    setDirtyByProject((d) => ({ ...d, [pid]: true }));
  }, []);

  const applyProjectEdit = useCallback(
    (mutator: (p: Project) => void, recordUndo = true) => {
      setProjectsById((prevMap) => {
        const cur = prevMap[activeProjectId];
        if (!cur) return prevMap;
        if (recordUndo) pushUndo(activeProjectId, cur);
        const next = cloneProject(cur);
        mutator(next);
        return { ...prevMap, [activeProjectId]: next };
      });
    },
    [activeProjectId, pushUndo],
  );

  const handleReplaceProject = useCallback(
    (next: Project, recordUndo = false, prevSnapshot?: Project) => {
      if (recordUndo && prevSnapshot) {
        pushUndo(activeProjectId, prevSnapshot);
      }
      const patched: Project = {
        ...next,
        id: next.id ?? activeProjectId,
        eventId: next.eventId ?? project?.eventId,
      };
      setProjectsById((prevMap) => ({ ...prevMap, [activeProjectId]: patched }));
    },
    [activeProjectId, project?.eventId, pushUndo],
  );

  const undo = useCallback(() => {
    setUndoStacks((uMap) => {
      const list = uMap[activeProjectId] ?? [];
      if (list.length === 0) return uMap;
      const last = list[list.length - 1];
      setProjectsById((prevMap) => {
        const cur = prevMap[activeProjectId];
        if (cur) {
          setRedoStacks((rMap) => ({
            ...rMap,
            [activeProjectId]: [...(rMap[activeProjectId] ?? []), cloneProject(cur)],
          }));
        }
        return { ...prevMap, [activeProjectId]: last };
      });
      toast('Deshacer');
      return { ...uMap, [activeProjectId]: list.slice(0, -1) };
    });
  }, [activeProjectId, toast]);

  const redo = useCallback(() => {
    setRedoStacks((rMap) => {
      const list = rMap[activeProjectId] ?? [];
      if (list.length === 0) return rMap;
      const last = list[list.length - 1];
      setProjectsById((prevMap) => {
        const cur = prevMap[activeProjectId];
        if (cur) {
          setUndoStacks((uMap) => ({
            ...uMap,
            [activeProjectId]: [...(uMap[activeProjectId] ?? []), cloneProject(cur)],
          }));
        }
        return { ...prevMap, [activeProjectId]: last };
      });
      toast('Rehacer');
      return { ...rMap, [activeProjectId]: list.slice(0, -1) };
    });
  }, [activeProjectId, toast]);

  const switchToProject = useCallback(
    (pid: string, pushHistory = true, overrideLibraries?: Library[], overrideName?: string) => {
      const libs = overrideLibraries ?? libraries;
      setPlaying(false);
      setSelection([]);
      setSelectedSubtitleId(null);
      setPlayhead(0);
      setScroll(0);
      setActiveProjectId(pid);

      for (const lib of libs) {
        for (const ev of lib.events) {
          if (ev.projectIds.includes(pid)) {
            setActiveLibraryId(lib.id);
            setActiveEventId(ev.id);
            break;
          }
        }
      }

      if (pushHistory) {
        setProjectHistory((hist) => {
          const base = hist.slice(0, historyIdx + 1);
          if (base[base.length - 1] === pid) return base;
          const next = [...base, pid];
          setHistoryIdx(next.length - 1);
          return next;
        });
      }

      const targetName = overrideName ?? projectsById[pid]?.name;
      if (targetName) toast(`Proyecto abierto: ${targetName}`);
    },
    [historyIdx, libraries, projectsById, toast],
  );

  const canGoBack = historyIdx > 0;
  const canGoForward = historyIdx < projectHistory.length - 1;

  const goBackProject = useCallback(() => {
    for (let i = historyIdx - 1; i >= 0; i--) {
      const pid = projectHistory[i];
      if (projectsById[pid]) {
        setHistoryIdx(i);
        switchToProject(pid, false);
        return;
      }
    }
  }, [historyIdx, projectHistory, projectsById, switchToProject]);

  const goForwardProject = useCallback(() => {
    for (let i = historyIdx + 1; i < projectHistory.length; i++) {
      const pid = projectHistory[i];
      if (projectsById[pid]) {
        setHistoryIdx(i);
        switchToProject(pid, false);
        return;
      }
    }
  }, [historyIdx, projectHistory, projectsById, switchToProject]);

  const audioGraphKey = useMemo(() => {
    const sigClip = (c: (typeof project.primary)[number]): string => {
      const k = c.kind;
      const kSig =
        k.type === 'media'
          ? `m${k.mediaId}:${mediaMap.get(k.mediaId)?.audio?.length ?? 0}`
          : k.type === 'compound'
            ? `c(${k.baseDur};${k.primary.map(sigClip).join(',')};${k.connected.map(sigClip).join(',')})`
            : k.type;
      const vKf =
        c.keyframes?.volume?.map((kf) => `${kf.time}:${kf.value}:${kf.easing ?? ''}`).join(',') ??
        '';
      return `${c.id}|${c.lane}|${c.start}|${c.dur}|${c.srcIn}|${c.enabled}|${c.muted}|${c.holdFrame ?? false}|${c.volume}|${c.fadeIn}|${c.fadeOut}|${c.speed ?? 1}|${c.reversed ?? false}|${vKf}|${kSig}`;
    };
    return `${project.id ?? ''}:${project.primary.map(sigClip).join(';')}:${project.connected.map(sigClip).join(';')}`;
  }, [project, mediaMap]);

  // Web Audio mix sync
  useEffect(() => {
    const stopCurrentSrc = () => {
      if (audioSrcRef.current) {
        try {
          audioSrcRef.current.stop();
        } catch {
          // ignore
        }
        audioSrcRef.current = null;
      }
    };

    if (!playing || playRate <= 0) {
      stopCurrentSrc();
      return;
    }

    let cancelled = false;
    const startAudio = async () => {
      try {
        const curProj = projectRef.current;
        const startPh = playheadRef.current;
        const dur = projectDuration(curProj);
        const isLong = dur > 900;
        const mixed = isLong
          ? mixAudio(curProj, mediaMap, startPh, 600)
          : mixAudio(curProj, mediaMap);
        if (mixed.length < 2 || startPh >= dur) return;

        const actx = audioCtxRef.current ?? new AudioContext({ sampleRate: SAMPLE_RATE });
        audioCtxRef.current = actx;
        const t0 = performance.now();
        if (actx.state === 'suspended') {
          await actx.resume();
        }
        if (cancelled) return;

        const resumeElapsed =
          actx.state === 'running' ? Math.max(0, ((performance.now() - t0) / 1000) * playRate) : 0;
        const frames = Math.floor(mixed.length / 2);
        const buf = actx.createBuffer(2, frames, SAMPLE_RATE);
        const ch0 = buf.getChannelData(0);
        const ch1 = buf.getChannelData(1);
        for (let i = 0; i < frames; i++) {
          ch0[i] = mixed[i * 2];
          ch1[i] = mixed[i * 2 + 1];
        }
        const src = actx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = Math.max(0.25, Math.min(4, playRate));
        src.connect(actx.destination);
        const rawOffset = isLong ? resumeElapsed : startPh + resumeElapsed;
        const safeOffset = Math.max(0, Math.min(Math.max(0, buf.duration - 0.01), rawOffset));
        src.start(0, safeOffset);
        audioSrcRef.current = src;
      } catch {
        // AudioContext blocked or unavailable
      }
    };

    void startAudio();

    return () => {
      cancelled = true;
      stopCurrentSrc();
    };
  }, [playing, playRate, audioGraphKey, mediaMap]);

  // Sync exact React playhead state whenever playback pauses/stops
  useEffect(() => {
    if (!playing) {
      setPlayheadState(playheadRef.current);
      notifyPlayheadListeners(playheadRef.current);
    }
  }, [playing, notifyPlayheadListeners]);

  // Playback RAF loop (native display refresh without 60Hz React re-renders)
  useEffect(() => {
    if (!playing) return;

    let lastTime = performance.now();
    let lastStateSync = lastTime;
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const end = projectDuration(projectRef.current);
      const rawNext = playheadRef.current + dt * playRate;
      if (rawNext >= end) {
        playheadRef.current = end;
        notifyPlayheadListeners(end);
        setPlayheadState(end);
        setPlaying(false);
        return;
      }
      if (rawNext <= 0 && playRate < 0) {
        playheadRef.current = 0;
        notifyPlayheadListeners(0);
        setPlayheadState(0);
        setPlaying(false);
        return;
      }
      const next = Math.max(0, rawNext);
      playheadRef.current = next;
      notifyPlayheadListeners(next);
      if (now - lastStateSync >= 100) {
        lastStateSync = now;
        setPlayheadState(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
    };
  }, [playing, playRate, notifyPlayheadListeners]);

  // Editing actions
  const getClipInfoForMedia = useCallback(
    (id: Id): { kind: ClipKind; name: string; dur: number; audio: boolean } | null => {
      const it = mediaMap.get(id);
      if (!it) return null;
      const kind: ClipKind =
        it.kind === 'Gen' && it.genKind
          ? { type: 'generator', gen: it.genKind }
          : { type: 'media', mediaId: it.id };
      return { kind, name: it.name, dur: it.duration, audio: isAudioOnly(it) };
    },
    [mediaMap],
  );

  const selectedOrFirstMedia = useMemo(() => {
    if (selectedMediaId !== null) return selectedMediaId;
    const firstEvMedia = activeEvent?.mediaIds[0];
    return firstEvMedia ?? mediaItems[0]?.id ?? null;
  }, [selectedMediaId, activeEvent, mediaItems]);

  const adoptFirstClipFormat = useCallback(
    (p: Project, mediaId?: Id): string | null => {
      if (!p.autoSettings || p.primary.length > 0 || mediaId === undefined) return null;
      const item = mediaMap.get(mediaId);
      if (!item || item.width <= 0 || item.height <= 0) return null;
      p.width = item.width;
      p.height = item.height;
      p.fps = item.fps || 30;
      p.autoSettings = false;
      return `${p.width}×${p.height} · ${p.fps.toFixed(2)} fps`;
    },
    [mediaMap],
  );

  const appendSelected = useCallback(
    (explicitId?: Id) => {
      const id = explicitId ?? selectedOrFirstMedia;
      if (id === null) return;
      const info = getClipInfoForMedia(id);
      if (!info) return;
      const t = projectDuration(project);
      const wasEmpty = t <= 0 && project.primary.length === 0 && project.connected.length === 0;
      const d = info.dur;
      let adaptedFmt: string | null = null;
      applyProjectEdit((p) => {
        if (info.audio) {
          const anchor = p.primary[p.primary.length - 1];
          if (anchor) {
            const minLane = p.connected
              .filter((c) => c.lane < 0)
              .reduce((acc, c) => Math.min(acc, c.lane), 0);
            const cid = allocId(p);
            p.connected.push({
              id: cid,
              kind: info.kind,
              lane: minLane - 1,
              start: t,
              dur: d,
              srcIn: 0,
              anchor: anchor.id,
              offset: t - anchor.start,
              volume: 1,
              fadeIn: 0,
              fadeOut: 0,
              enabled: true,
              muted: false,
              transitionIn: 0,
              name: info.name,
            });
          } else {
            appendClip(p, info.kind, info.name, d, 1.0, 0);
          }
        } else {
          adaptedFmt = adoptFirstClipFormat(p, id);
          appendClip(p, info.kind, info.name, d, 1.0, 0);
        }
        relayout(p);
      });
      if (wasEmpty && d > 60) {
        const w = window.innerWidth - (showBrowser ? Math.min(400, browserWidth) : 0);
        setZoom(Math.max(0.05, Math.min(400, Math.max(40, w - 80) / (d * 1.06))));
        setScroll(0);
      }
      toast(
        adaptedFmt
          ? `Ajustado al primer clip (${adaptedFmt}) y añadido al final`
          : `Añadido al final en ${timecode(t, project.fps, project.startTimecodeSeconds ?? 0, Boolean(project.dropFrame))}`,
      );
    },
    [
      selectedOrFirstMedia,
      getClipInfoForMedia,
      project,
      applyProjectEdit,
      adoptFirstClipFormat,
      showBrowser,
      browserWidth,
      toast,
    ],
  );

  const dropMediaAt = useCallback(
    (mediaId: Id, t: number, laneHint: number, explicitItem?: MediaItem) => {
      const it = explicitItem ?? mediaMap.get(mediaId);
      if (!it) return;
      const kind: ClipKind =
        it.kind === 'Gen' && it.genKind
          ? { type: 'generator', gen: it.genKind }
          : { type: 'media', mediaId: it.id };
      const audio = isAudioOnly(it);
      const d = it.duration;
      const wasEmpty = project.primary.length === 0 && project.connected.length === 0;
      let addedId: Id | null = null;
      let adaptedFmt: string | null = null;

      applyProjectEdit((p) => {
        const dur = primaryDuration(p);
        if (audio) {
          if (p.primary.length === 0) {
            addedId = appendClip(p, kind, it.name, d, 1.0, 0);
          } else {
            const clampedT = Math.max(0, t);
            addedId = connectAt(
              p,
              clampedT,
              kind,
              it.name,
              d,
              1.0,
              true,
              laneHint < 0 ? laneHint : -1,
            );
          }
          relayout(p);
          return;
        }

        if (p.autoSettings && p.primary.length === 0 && it.width > 0 && it.height > 0) {
          p.width = it.width;
          p.height = it.height;
          p.fps = it.fps || 30;
          p.autoSettings = false;
          adaptedFmt = `${p.width}×${p.height} · ${p.fps.toFixed(2)} fps`;
        }

        if (laneHint > 0 && p.primary.length > 0) {
          addedId = connectAt(p, Math.max(0, t), kind, it.name, d, 1.0, false, laneHint);
        } else if (p.primary.length === 0 || t >= dur - 0.05) {
          addedId = appendClip(p, kind, it.name, d, 1.0, 0);
        } else {
          addedId = insertAt(p, Math.max(0, t), kind, it.name, d, 1.0);
        }
        relayout(p);
      });

      if (addedId !== null) setSelection([addedId]);
      if (wasEmpty && d > 60) {
        const w = window.innerWidth - (showBrowser ? Math.min(400, browserWidth) : 0);
        setZoom(Math.max(0.05, Math.min(400, Math.max(40, w - 80) / (d * 1.06))));
        setScroll(0);
      }
      toast(
        adaptedFmt
          ? `Ajustado al primer clip (${adaptedFmt}) y colocado "${it.name}"`
          : `"${it.name}" añadido a la línea de tiempo`,
      );
    },
    [mediaMap, project.primary.length, project.connected.length, applyProjectEdit, showBrowser, browserWidth, toast],
  );

  const startBackgroundFilmstrip = useCallback((item: MediaItem) => {
    if (item.kind !== 'Video' || !item.objectUrl) return;
    void extractVideoFilmstrip(item, 16, (frames, bestThumb) => {
      setMediaItems((prev) =>
        prev.map((m) =>
          m.id === item.id
            ? {
                ...m,
                filmstrip: frames,
                thumbDataUrl: bestThumb && !m.thumbDataUrl ? bestThumb : m.thumbDataUrl,
              }
            : m,
        ),
      );
    });
  }, []);

  const dropExternalFiles = useCallback(
    async (files: File[], t: number, laneHint: number) => {
      if (files.length === 0) return;
      const targetEvId = activeEvent?.id ?? libraries[0]?.events[0]?.id;
      toast(`Importando y colocando ${files.length} archivo(s)…`);
      let cursorT = t;
      for (const f of files) {
        const id = nextMediaIdRef.current++;
        try {
          const item = await decodeMediaFile(f, id);
          setMediaItems((prev) => [...prev, item]);
          startBackgroundFilmstrip(item);
          if (targetEvId) {
            setLibraries((prevLibs) =>
              prevLibs.map((lib) => ({
                ...lib,
                events: lib.events.map((ev) =>
                  ev.id === targetEvId ? { ...ev, mediaIds: [...ev.mediaIds, id] } : ev,
                ),
              })),
            );
          }
          setSelectedMediaId(id);
          dropMediaAt(id, cursorT, laneHint, item);
          cursorT += item.duration;
        } catch (err) {
          toast(`Error al importar (${f.name}): ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    },
    [activeEvent?.id, libraries, dropMediaAt, startBackgroundFilmstrip, toast],
  );

  const replacePlaceholderClipWithMedia = useCallback(
    (placeholderClipId: Id, mediaId: Id, explicitItem?: MediaItem) => {
      const it = explicitItem ?? mediaMap.get(mediaId);
      if (!it || isAudioOnly(it)) {
        if (it && isAudioOnly(it)) {
          toast('Arrastra un vídeo o imagen para rellenar el hueco visual');
        }
        return;
      }
      const kind: ClipKind =
        it.kind === 'Gen' && it.genKind
          ? { type: 'generator', gen: it.genKind }
          : { type: 'media', mediaId: it.id };
      let replaced = false;
      applyProjectEdit((p) => {
        replaced = replacePlaceholderWithMedia(p, placeholderClipId, {
          kind,
          name: it.name,
          duration: it.duration,
          isStill: it.kind === 'Image',
        });
      });
      if (replaced) {
        setSelection([placeholderClipId]);
        toast(`Hueco rellenado con "${it.name}"`);
      }
    },
    [mediaMap, applyProjectEdit, toast],
  );

  const replacePlaceholderClipWithFiles = useCallback(
    async (placeholderClipId: Id, files: File[]) => {
      const targetFile = files.find((f) => !f.type.startsWith('audio/')) ?? files[0];
      if (!targetFile) return;
      const targetEvId = activeEvent?.id ?? libraries[0]?.events[0]?.id;
      const id = nextMediaIdRef.current++;
      try {
        const item = await decodeMediaFile(targetFile, id);
        setMediaItems((prev) => [...prev, item]);
        startBackgroundFilmstrip(item);
        if (targetEvId) {
          setLibraries((prevLibs) =>
            prevLibs.map((lib) => ({
              ...lib,
              events: lib.events.map((ev) =>
                ev.id === targetEvId ? { ...ev, mediaIds: [...ev.mediaIds, id] } : ev,
              ),
            })),
          );
        }
        setSelectedMediaId(id);
        replacePlaceholderClipWithMedia(placeholderClipId, id, item);
      } catch (err) {
        toast(
          `Error al importar (${targetFile.name}): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    },
    [activeEvent?.id, libraries, replacePlaceholderClipWithMedia, startBackgroundFilmstrip, toast],
  );

  const connectSelected = useCallback(() => {
    if (selectedOrFirstMedia === null) return;
    const info = getClipInfoForMedia(selectedOrFirstMedia);
    if (!info) return;
    let addedId: Id | null = null;
    applyProjectEdit((p) => {
      addedId = connectAt(p, playhead, info.kind, info.name, info.dur, 1.0, info.audio);
    });
    if (addedId !== null) {
      setSelection([addedId]);
      toast('Conectado a la línea principal');
    } else {
      toast('Coloca el cabezal sobre un clip para conectar');
    }
  }, [selectedOrFirstMedia, getClipInfoForMedia, applyProjectEdit, playhead, toast]);

  const insertSelected = useCallback(() => {
    if (selectedOrFirstMedia === null) return;
    const info = getClipInfoForMedia(selectedOrFirstMedia);
    if (!info) return;
    if (info.audio) {
      connectSelected();
      return;
    }
    const wasEmpty = project.primary.length === 0 && project.connected.length === 0;
    let addedId: Id | null = null;
    let adaptedFmt: string | null = null;
    applyProjectEdit((p) => {
      adaptedFmt = adoptFirstClipFormat(p, selectedOrFirstMedia);
      addedId = insertAt(p, playhead, info.kind, info.name, info.dur, 1.0);
    });
    if (addedId !== null) setSelection([addedId]);
    if (wasEmpty && info.dur > 60) {
      const w = window.innerWidth - (showBrowser ? Math.min(400, browserWidth) : 0);
      setZoom(Math.max(0.05, Math.min(400, Math.max(40, w - 80) / (info.dur * 1.06))));
      setScroll(0);
    }
    toast(adaptedFmt ? `Ajustado al primer clip (${adaptedFmt}) e insertado` : 'Insertado (con desplazamiento)');
  }, [
    selectedOrFirstMedia,
    getClipInfoForMedia,
    connectSelected,
    project.primary.length,
    project.connected.length,
    applyProjectEdit,
    adoptFirstClipFormat,
    playhead,
    showBrowser,
    browserWidth,
    toast,
  ]);

  const overwriteSelected = useCallback(() => {
    if (selectedOrFirstMedia === null) return;
    const info = getClipInfoForMedia(selectedOrFirstMedia);
    if (!info) return;
    if (info.audio) {
      connectSelected();
      return;
    }
    const wasEmpty = project.primary.length === 0 && project.connected.length === 0;
    let addedId: Id | null = null;
    let adaptedFmt: string | null = null;
    applyProjectEdit((p) => {
      adaptedFmt = adoptFirstClipFormat(p, selectedOrFirstMedia);
      addedId = overwriteAt(p, playhead, info.kind, info.name, info.dur, 1.0);
    });
    if (addedId !== null) setSelection([addedId]);
    if (wasEmpty && info.dur > 60) {
      const w = window.innerWidth - (showBrowser ? Math.min(400, browserWidth) : 0);
      setZoom(Math.max(0.05, Math.min(400, Math.max(40, w - 80) / (info.dur * 1.06))));
      setScroll(0);
    }
    toast(adaptedFmt ? `Ajustado al primer clip (${adaptedFmt}) y sobrescrito` : 'Sobrescrito');
  }, [
    selectedOrFirstMedia,
    getClipInfoForMedia,
    connectSelected,
    project.primary.length,
    project.connected.length,
    applyProjectEdit,
    adoptFirstClipFormat,
    playhead,
    showBrowser,
    browserWidth,
    toast,
  ]);

  const bladeAtPlayhead = useCallback(() => {
    let addedId: Id | null = null;
    const curT = playheadRef.current;
    applyProjectEdit((p) => {
      addedId = splitPrimaryAt(p, curT);
    });
    if (addedId !== null) {
      setSelection([addedId]);
      toast('Cortado en el cabezal');
    } else {
      toast('No hay ningún clip bajo el cabezal para cortar');
    }
  }, [applyProjectEdit, toast]);

  const deleteSelection = useCallback(() => {
    if (selection.length === 0) {
      if (selectedSubtitleId !== null) {
        const subId = selectedSubtitleId;
        applyProjectEdit((p) => {
          p.subtitles = (p.subtitles ?? []).filter((s) => s.id !== subId);
        });
        setSelectedSubtitleId(null);
        toast('Bloque de subtítulo eliminado');
      }
      return;
    }
    const ids = [...selection];
    applyProjectEdit((p) => {
      for (const id of ids) deleteClip(p, id);
    });
    setSelection([]);
    toast('Eliminado (con desplazamiento)');
  }, [selection, selectedSubtitleId, applyProjectEdit, toast]);

  const addDefaultTransition = useCallback(() => {
    let tid: Id | null = null;
    applyProjectEdit((p) => {
      tid = setClipTransitionAt(p, playhead, undefined, DEFAULT_TRANSITION_SECONDS);
    });
    if (tid !== null) {
      setSelection([tid]);
      toast('Disolución cruzada añadida en el punto de corte');
    } else {
      toast('Acerca el cabezal a un punto de corte');
    }
  }, [applyProjectEdit, playhead, toast]);

  const appliedShaderIds = useMemo(() => {
    const ids = new Set<string>();
    const activeClip =
      (selection.length > 0 ? findClip(project, selection[0]) : undefined) ??
      clipAt(project, playhead);
    if (activeClip?.gpuLayers) {
      for (const l of activeClip.gpuLayers) ids.add(l.packageId);
    }
    if (activeClip?.transitionConfig?.packageId) {
      ids.add(activeClip.transitionConfig.packageId);
    }
    return ids;
  }, [project, selection, playhead]);

  const applyGpuShader = useCallback(
    (pkg: EffectPackage, explicitClipId?: Id | null, explicitTime?: number) => {
      if (pkg.kind === 'transition') {
        const cuts = cutPoints(project);
        if (cuts.length === 0) {
          toast('Añade al menos dos clips seguidos en V1 para aplicar una transición');
          return;
        }
        let targetT = explicitTime ?? playhead;
        if (explicitTime === undefined && selection.length > 0) {
          const selClip = findClip(project, selection[0]);
          const primIdx = selClip ? project.primary.findIndex((c) => c.id === selClip.id) : -1;
          if (primIdx > 0) targetT = project.primary[primIdx].start;
        }
        // Snap search window to closest cut point even if user clicked far from cut
        let closestCut = cuts[0];
        let bestDist = Infinity;
        for (const cut of cuts) {
          const d = Math.abs(cut - targetT);
          if (d < bestDist) {
            bestDist = d;
            closestCut = cut;
          }
        }
        let tid: Id | null = null;
        applyProjectEdit((p) => {
          tid = setClipTransitionAt(p, closestCut, pkg, DEFAULT_TRANSITION_SECONDS);
        });
        if (tid !== null) {
          setSelection([tid]);
          setSelectedShaderId(pkg.id);
          setShowInspector(true);
          toast(`Transición "${pkg.name}" aplicada en el corte`);
        } else {
          toast('No se pudo aplicar la transición en ese corte');
        }
        return;
      }

      const targetClip =
        (explicitClipId !== undefined && explicitClipId !== null
          ? findClip(project, explicitClipId)
          : undefined) ??
        (explicitTime !== undefined ? clipAt(project, explicitTime) : undefined) ??
        (selection.length > 0 ? findClip(project, selection[0]) : undefined) ??
        clipAt(project, playhead) ??
        project.primary[0];

      if (!targetClip) {
        toast('Añade o selecciona un clip en la línea de tiempo para aplicar efectos GPU');
        return;
      }

      applyProjectEdit((p) => {
        addClipGpuLayer(p, targetClip.id, pkg);
      });
      setSelection([targetClip.id]);
      setSelectedShaderId(pkg.id);
      setShowInspector(true);
      toast(
        `${pkg.kind === 'filter' ? 'Filtro' : 'Efecto'} "${pkg.name}" aplicado a "${targetClip.name}"`,
      );
    },
    [project, playhead, selection, applyProjectEdit, toast],
  );

  const dropShaderAt = useCallback(
    (packageId: string, t: number, clipId: Id | null) => {
      const pkg = PACKAGES_BY_ID.get(packageId);
      if (!pkg) return;
      applyGpuShader(pkg, clipId, t);
    },
    [applyGpuShader],
  );

  const addTitleTemplate = useCallback(
    (tpl: TitleTemplate, explicitTime?: number, explicitLane?: number) => {
      const targetT = Math.max(0, explicitTime ?? playhead);
      const specCopy = defaultTitleSpec({
        ...tpl.spec,
        color: [...tpl.spec.color] as [number, number, number],
        accentColor: tpl.spec.accentColor
          ? ([...tpl.spec.accentColor] as [number, number, number])
          : undefined,
        strokeColor: tpl.spec.strokeColor
          ? ([...tpl.spec.strokeColor] as [number, number, number])
          : undefined,
        bgColor: tpl.spec.bgColor
          ? ([...tpl.spec.bgColor] as [number, number, number])
          : undefined,
      });

      let tid: Id | null = null;
      applyProjectEdit((p) => {
        const pDur = primaryDuration(p);
        const hasPrimary = p.primary.length > 0;
        const dropExplicitAbove = explicitLane !== undefined && explicitLane > 0;
        const wantsPrimary =
          !hasPrimary || (!dropExplicitAbove && targetT >= pDur - 0.05);
        if (wantsPrimary) {
          if (!hasPrimary || targetT >= pDur - 0.05) {
            tid = appendClip(p, { type: 'title', spec: specCopy }, tpl.name, tpl.defaultDuration, 1.0, 0);
          } else {
            tid = insertAt(p, targetT, { type: 'title', spec: specCopy }, tpl.name, tpl.defaultDuration, 1.0);
          }
        } else {
          const preferredLane =
            explicitLane !== undefined && explicitLane > 0 ? explicitLane : 1;
          tid = connectAt(
            p,
            targetT,
            { type: 'title', spec: specCopy },
            tpl.name,
            tpl.defaultDuration,
            1.0,
            false,
            preferredLane,
          );
        }
        relayout(p);
      });

      if (tid !== null) {
        setSelection([tid]);
        setSelectedTitleTemplateId(tpl.id);
        setShowInspector(true);
        toast(`Título "${tpl.name}" añadido`);
      } else {
        toast('Coloca el cabezal sobre un clip para añadir un título');
      }
    },
    [applyProjectEdit, playhead, toast],
  );

  const dropTitleAt = useCallback(
    (templateId: string, t: number, laneHint: number) => {
      const tpl = TITLE_TEMPLATES_BY_ID.get(templateId);
      if (!tpl) return;
      addTitleTemplate(tpl, t, laneHint);
    },
    [addTitleTemplate],
  );

  const addTitle = useCallback(
    (lowerThird: boolean) => {
      const fallbackTpl = TITLE_TEMPLATES_BY_ID.get(lowerThird ? 'lt-editorial' : 'cine-epic');
      if (fallbackTpl) {
        addTitleTemplate(fallbackTpl);
        return;
      }
      const spec = lowerThird
        ? defaultTitleSpec({ text: 'Tercio inferior', size: 64, align: 'Left', y: 0.78, presetKind: 'lowerThird' })
        : defaultTitleSpec({ text: 'Título básico', size: 120 });
      const name = lowerThird ? 'Tercio inferior' : 'Título básico';
      let tid: Id | null = null;
      applyProjectEdit((p) => {
        tid = connectAt(p, playhead, { type: 'title', spec }, name, 5.0, 1.0, false);
      });
      if (tid !== null) {
        setSelection([tid]);
        setShowInspector(true);
        toast('Título añadido sobre la línea principal');
      } else {
        toast('Coloca el cabezal sobre un clip para añadir un título');
      }
    },
    [addTitleTemplate, applyProjectEdit, playhead, toast],
  );

  const ensureSoundPresetMediaItem = useCallback(
    async (preset: SoundPreset, explicitEventId?: string): Promise<MediaItem> => {
      const existing = mediaItems.find(
        (m) => m.kind === 'Tone' && m.name === preset.name,
      );
      if (existing) return existing;

      const id = nextMediaIdRef.current++;
      const item = await createMediaItemFromSoundPresetAsync(preset, id);
      const targetEvId = explicitEventId ?? activeEvent?.id ?? libraries[0]?.events[0]?.id;
      setMediaItems((prev) => [...prev, item]);
      if (targetEvId) {
        setLibraries((prevLibs) =>
          prevLibs.map((lib) => ({
            ...lib,
            events: lib.events.map((ev) =>
              ev.id === targetEvId && !ev.mediaIds.includes(id)
                ? { ...ev, mediaIds: [...ev.mediaIds, id] }
                : ev,
            ),
          })),
        );
      }
      return item;
    },
    [mediaItems, activeEvent?.id, libraries],
  );

  const addSoundPreset = useCallback(
    async (preset: SoundPreset, explicitTime?: number, explicitLane?: number) => {
      const item = await ensureSoundPresetMediaItem(preset);
      const targetT = Math.max(0, explicitTime ?? playhead);
      const laneHint = explicitLane !== undefined && explicitLane < 0 ? explicitLane : -1;
      const dur = item.duration > 0 ? item.duration : preset.duration;
      let addedId: Id | null = null;

      applyProjectEdit((p) => {
        if (p.primary.length === 0) {
          addedId = appendClip(
            p,
            { type: 'media', mediaId: item.id },
            preset.name,
            dur,
            1.0,
            0,
          );
        } else {
          addedId = connectAt(
            p,
            targetT,
            { type: 'media', mediaId: item.id },
            preset.name,
            dur,
            1.0,
            true,
            laneHint,
          );
        }
        if (addedId !== null && preset.kind !== 'sfx') {
          const added = findClip(p, addedId);
          if (added) {
            added.volume = 0.72;
            added.fadeIn = 0.3;
            added.fadeOut = 0.8;
          }
        }
        relayout(p);
      });

      if (addedId !== null) {
        setSelection([addedId]);
        setSelectedSoundId(preset.id);
        toast(`Sonido añadido: "${preset.name}"`);
      }
    },
    [ensureSoundPresetMediaItem, playhead, applyProjectEdit, toast],
  );

  const toggleEnabled = useCallback(() => {
    if (selection.length === 0) return;
    const ids = [...selection];
    applyProjectEdit((p) => {
      for (const id of ids) {
        const c = findClip(p, id);
        if (c) c.enabled = !c.enabled;
      }
    });
  }, [selection, applyProjectEdit]);

  const toggleMuteClip = useCallback(
    (clipIds: Id[]) => {
      if (clipIds.length === 0) return;
      let anyMuted = false;
      applyProjectEdit((p) => {
        for (const id of clipIds) {
          const c = findClip(p, id);
          if (c) {
            c.muted = !c.muted;
            anyMuted = anyMuted || c.muted;
          }
        }
      });
      toast(anyMuted ? 'Audio del clip silenciado' : 'Audio del clip activado');
    },
    [applyProjectEdit, toast],
  );

  const holdFrameAtPlayhead = useCallback(
    (preferredClipId?: Id) => {
      let holdId: Id | null = null;
      const curT = playheadRef.current;
      applyProjectEdit((p) => {
        holdId = insertHoldFrameAt(p, curT, 2.0, preferredClipId ?? selection[0]);
      });
      if (holdId !== null) {
        setSelection([holdId]);
        setSelectedSubtitleId(null);
        toast('Fotograma congelado (2,0 s) insertado en el cabezal');
      } else {
        toast('Coloca el cabezal sobre un vídeo o imagen para congelar');
      }
    },
    [applyProjectEdit, selection, toast],
  );

  const toggleAspectRatio = useCallback(() => {
    let targetAspect: '16:9' | '9:16' = '9:16';
    applyProjectEdit((p) => {
      targetAspect = reframeProjectAspect(p);
    });
    toast(
      targetAspect === '9:16'
        ? 'Reencuadre cambiado a 9:16 vertical (guías activadas)'
        : 'Reencuadre cambiado a 16:9 horizontal (guías activadas)',
    );
  }, [applyProjectEdit, toast]);

  const openCompoundClipDialog = useCallback(
    (overrideIds?: Id[]) => {
      const targetIds = overrideIds && overrideIds.length > 0 ? overrideIds : selection;
      if (targetIds.length === 0) {
        toast('Selecciona uno o varios clips para crear un clip compuesto');
        return;
      }
      const first = findClip(project, targetIds[0]);
      const defaultName =
        targetIds.length === 1 && first ? `${first.name} (compuesto)` : 'Clip compuesto';
      setCompoundModal({ ids: [...targetIds], defaultName });
    },
    [project, selection, toast],
  );

  const confirmCreateCompound = useCallback(
    (name: string) => {
      if (!compoundModal) return;
      let createdId: Id | null = null;
      applyProjectEdit((p) => {
        createdId = createCompoundClip(p, compoundModal.ids, name);
      });
      setCompoundModal(null);
      if (createdId !== null) {
        setSelection([createdId]);
        toast(`Clip compuesto "${name}" creado`);
      }
    },
    [compoundModal, applyProjectEdit, toast],
  );

  const handleBreakApartCompound = useCallback(
    (clipId: Id) => {
      let restored: Id[] = [];
      applyProjectEdit((p) => {
        restored = breakApartCompoundClip(p, clipId);
      });
      if (restored.length > 0) {
        setSelection(restored);
        toast(`Elementos desagrupados (${restored.length} clips)`);
      }
    },
    [applyProjectEdit, toast],
  );

  const openDurationDialog = useCallback(
    (clipId?: Id) => {
      const targetId = clipId ?? selection[0];
      if (targetId === undefined) {
        toast('Selecciona un clip para cambiar su duración');
        return;
      }
      const c = findClip(project, targetId);
      if (!c) return;
      let maxSeconds: number | undefined;
      if (c.kind.type === 'media') {
        const item = mediaMap.get(c.kind.mediaId);
        if (item) {
          maxSeconds = Math.max(frameDur(project), (item.duration - c.srcIn) / (c.speed ?? 1));
        }
      }
      setDurationModal({
        clipId: c.id,
        clipName: c.name,
        initialSeconds: c.dur,
        maxSeconds,
      });
    },
    [project, selection, mediaMap, toast],
  );

  const confirmChangeDuration = useCallback(
    (seconds: number) => {
      if (!durationModal) return;
      applyProjectEdit((p) => {
        const c = findClip(p, durationModal.clipId);
        const maxDur =
          c && c.kind.type === 'media' ? mediaMap.get(c.kind.mediaId)?.duration : undefined;
        setClipDuration(p, durationModal.clipId, seconds, maxDur);
      });
      setDurationModal(null);
      toast(`Duración actualizada a ${seconds.toFixed(2)} s`);
    },
    [durationModal, applyProjectEdit, mediaMap, toast],
  );

  const applySpeedToClips = useCallback(
    (clipIds: Id[], speed: number, reversed?: boolean) => {
      if (clipIds.length === 0) return;
      applyProjectEdit((p) => {
        for (const id of clipIds) {
          const c = findClip(p, id);
          if (!c) continue;
          const maxDur = c.kind.type === 'media' ? mediaMap.get(c.kind.mediaId)?.duration : undefined;
          setClipSpeed(p, id, speed, maxDur);
          if (reversed !== undefined) c.reversed = reversed;
        }
      });
      toast(
        `Velocidad al ${Math.round(speed * 100)}%${reversed ? ' (invertido)' : ''}`,
      );
    },
    [applyProjectEdit, mediaMap, toast],
  );

  const handleToggleReverse = useCallback(
    (clipIds: Id[]) => {
      if (clipIds.length === 0) return;
      let nowReversed = false;
      applyProjectEdit((p) => {
        for (const id of clipIds) {
          nowReversed = toggleClipReverse(p, id);
        }
      });
      toast(nowReversed ? 'Reproducción invertida activada' : 'Reproducción normal restaurada');
    },
    [applyProjectEdit, toast],
  );

  const handleResetSpeed = useCallback(
    (clipIds: Id[]) => {
      applySpeedToClips(clipIds, 1.0, false);
      toast('Velocidad restablecida al 100%');
    },
    [applySpeedToClips, toast],
  );

  const openCustomSpeedDialog = useCallback(
    (clipIds: Id[]) => {
      const targetId = clipIds[0] ?? selection[0];
      if (targetId === undefined) return;
      const c = findClip(project, targetId);
      if (!c) return;
      setSpeedModal({
        clipIds: clipIds.length > 0 ? clipIds : [targetId],
        clipName: clipIds.length > 1 ? `${clipIds.length} clips seleccionados` : c.name,
        initialSpeed: c.speed ?? 1,
        initialReversed: Boolean(c.reversed),
      });
    },
    [project, selection],
  );

  const handleDetachAudio = useCallback(
    (clipId: Id) => {
      let audioId: Id | null = null;
      applyProjectEdit((p) => {
        audioId = detachClipAudio(p, clipId);
      });
      if (audioId !== null) {
        setSelection([audioId]);
        toast('Audio separado en carril inferior');
      } else {
        toast('Este clip no admite separar audio');
      }
    },
    [applyProjectEdit, toast],
  );

  const handleDuplicateClip = useCallback(
    (clipId: Id) => {
      let copyId: Id | null = null;
      applyProjectEdit((p) => {
        copyId = duplicateClipInTimeline(p, clipId);
      });
      if (copyId !== null) {
        setSelection([copyId]);
        toast('Clip duplicado en la línea de tiempo');
      }
    },
    [applyProjectEdit, toast],
  );

  const handleRevealClipInBrowser = useCallback(
    (clipId: Id) => {
      const c = findClip(project, clipId);
      if (!c || c.kind.type !== 'media') {
        toast('Solo los clips multimedia tienen origen en el explorador');
        return;
      }
      const mediaId = c.kind.mediaId;
      for (const lib of libraries) {
        const ev = lib.events.find((e) => e.mediaIds.includes(mediaId));
        if (ev) {
          setActiveLibraryId(lib.id);
          setActiveEventId(ev.id);
          break;
        }
      }
      setShowBrowser(true);
      setBrowserTab('Media');
      setSelectedMediaId(mediaId);
      toast(`Mostrando "${c.name}" en el explorador`);
    },
    [project, libraries, toast],
  );

  const nudge = useCallback(
    (frames: number) => {
      const f = frameDur(project);
      setPlaying(false);
      setPlayhead((ph) => Math.max(0, Math.min(projectDuration(project), ph + frames * f)));
    },
    [project, setPlayhead],
  );

  const gotoEdit = useCallback(
    (forward: boolean) => {
      const curPh = playheadRef.current;
      const pts = [0, ...cutPoints(project), projectDuration(project)].sort((a, b) => a - b);
      if (forward) {
        const next = pts.find((p) => p > curPh + 1e-6);
        if (next !== undefined) setPlayhead(next);
      } else {
        const prev = [...pts].reverse().find((p) => p < curPh - 1e-6);
        if (prev !== undefined) setPlayhead(prev);
      }
    },
    [project, setPlayhead],
  );

  const fitTimeline = useCallback(
    (widthPx?: number) => {
      const dur = Math.max(1, projectDuration(project));
      const w = widthPx ?? window.innerWidth - (showBrowser ? Math.min(400, browserWidth) : 0);
      setZoom(Math.max(0.05, Math.min(400, Math.max(40, w - 80) / (dur * 1.06))));
      setScroll(0);
    },
    [project, showBrowser, browserWidth],
  );

  // Final Cut Pro Hierarchy Management: Libraries, Events, Projects
  const allEventsForDialog = useMemo(() => {
    const multiLib = libraries.length > 1;
    const out: { id: string; name: string }[] = [];
    for (const lib of libraries) {
      for (const ev of lib.events) {
        out.push({
          id: ev.id,
          name: multiLib ? `${ev.name} (${lib.name})` : ev.name,
        });
      }
    }
    return out;
  }, [libraries]);

  const openNewProjectDialog = useCallback(
    (preferredEventId?: string) => {
      const fallbackEv =
        preferredEventId ?? activeEvent?.id ?? project?.eventId ?? libraries[0]?.events[0]?.id ?? 'ev-1';
      setNewProjectModal({ defaultEventId: fallbackEv });
    },
    [activeEvent?.id, libraries, project?.eventId],
  );

  const openNewEventDialog = useCallback(
    (preferredLibId?: string) => {
      setNewEventModal({
        defaultLibraryId: preferredLibId ?? activeLibrary?.id ?? libraries[0]?.id ?? 'lib-1',
      });
    },
    [activeLibrary?.id, libraries],
  );

  const confirmNewProject = useCallback(
    (cfg: NewProjectConfig) => {
      const pid = `proj-${seqRef.current++}`;
      const newProj = createEmptyProject(cfg.name, {
        id: pid,
        eventId: cfg.eventId,
        eventName: cfg.eventName,
        width: cfg.width,
        height: cfg.height,
        fps: cfg.fps,
        startTimecodeSeconds: cfg.startTimecodeSeconds,
        dropFrame: cfg.dropFrame,
        renderCodec: cfg.renderCodec,
        colorSpace: cfg.colorSpace,
        audioChannels: cfg.audioChannels,
        audioSampleRate: cfg.audioSampleRate,
        autoSettings: !cfg.custom,
      });

      const nextLibs = libraries.map((lib) => {
        const hasEv = lib.events.some((ev) => ev.id === cfg.eventId);
        if (!hasEv) return lib;
        return {
          ...lib,
          expanded: true,
          events: lib.events.map((ev) =>
            ev.id === cfg.eventId ? { ...ev, projectIds: [...ev.projectIds, pid] } : ev,
          ),
        };
      });

      setLibraries(nextLibs);
      setProjectsById((prev) => ({ ...prev, [pid]: newProj }));
      setDirtyByProject((d) => ({ ...d, [pid]: false }));
      setNewProjectModal(null);
      switchToProject(pid, true, nextLibs, cfg.name);
      toast(
        cfg.custom
          ? `Nuevo proyecto "${cfg.name}" (${cfg.width}×${cfg.height} · ${cfg.fps.toFixed(2)} fps)`
          : `Nuevo proyecto "${cfg.name}" (ajuste automático al primer clip)`,
      );
    },
    [libraries, switchToProject, toast],
  );

  const openTemplateWizard = useCallback(
    (preferredEventId?: string) => {
      const fallbackEv =
        preferredEventId ??
        activeEvent?.id ??
        project?.eventId ??
        libraries[0]?.events[0]?.id ??
        'ev-1';
      setTemplateWizardModal({ defaultEventId: fallbackEv });
    },
    [activeEvent?.id, libraries, project?.eventId],
  );

  const confirmCreateFromTemplate = useCallback(
    async (templateId: ProjectTemplateId, options: BuildTemplateOptions) => {
      const pid = `proj-${seqRef.current++}`;
      const newProj = buildProjectFromTemplate(templateId, options);
      newProj.id = pid;

      const targetEventId = options.eventId || activeEvent?.id || libraries[0]?.events[0]?.id;

      // Auto-attach matching curated music soundtrack on A1 when available
      const matchingSound = SOUND_PRESETS.find((s) => s.templateIds?.includes(templateId));
      let extraSoundMedia: MediaItem | null = null;
      if (matchingSound && newProj.primary.length > 0) {
        const existingMedia = mediaItems.find(
          (m) => m.kind === 'Tone' && m.name === matchingSound.name,
        );
        const soundItem =
          existingMedia ??
          (await createMediaItemFromSoundPresetAsync(matchingSound, nextMediaIdRef.current++));
        if (!existingMedia) {
          extraSoundMedia = soundItem;
          setMediaItems((prev) => [...prev, soundItem]);
        }
        const totalDur = Math.max(2, projectDuration(newProj));
        const trackDur = Math.min(soundItem.duration || matchingSound.duration, totalDur);
        const musicId = connectAt(
          newProj,
          0,
          { type: 'media', mediaId: soundItem.id },
          matchingSound.name,
          trackDur,
          1.0,
          true,
          -1,
        );
        if (musicId !== null) {
          const mc = findClip(newProj, musicId);
          if (mc) {
            mc.volume = 0.65;
            mc.fadeIn = 0.35;
            mc.fadeOut = Math.min(1.2, trackDur * 0.25);
          }
        }
      }

      const nextLibs = libraries.map((lib) => {
        const hasEv = lib.events.some((ev) => ev.id === targetEventId);
        if (!hasEv) return lib;
        return {
          ...lib,
          expanded: true,
          events: lib.events.map((ev) =>
            ev.id === targetEventId
              ? {
                  ...ev,
                  projectIds: [...ev.projectIds, pid],
                  mediaIds:
                    extraSoundMedia && !ev.mediaIds.includes(extraSoundMedia.id)
                      ? [...ev.mediaIds, extraSoundMedia.id]
                      : ev.mediaIds,
                }
              : ev,
          ),
        };
      });

      setLibraries(nextLibs);
      setProjectsById((prev) => ({ ...prev, [pid]: newProj }));
      setDirtyByProject((d) => ({ ...d, [pid]: false }));
      setTemplateWizardModal(null);
      switchToProject(pid, true, nextLibs, newProj.name);
      if (newProj.primary[0]) {
        setSelection([newProj.primary[0].id]);
      }
      const dur = Math.max(4, projectDuration(newProj));
      const w = window.innerWidth - (showBrowser ? Math.min(400, browserWidth) : 0);
      setZoom(Math.max(18, Math.min(120, Math.max(240, w - 100) / (dur * 1.08))));
      setScroll(0);
      toast(
        `Plantilla "${newProj.name}" lista (${newProj.width}×${newProj.height}) — arrastra vídeos a los huecos`,
      );
    },
    [activeEvent?.id, browserWidth, libraries, mediaItems, showBrowser, switchToProject, toast],
  );

  const confirmNewEvent = useCallback(
    (name: string, libraryId: string, createProject: boolean) => {
      const evId = `ev-${seqRef.current++}`;
      const projId = createProject ? `proj-${seqRef.current++}` : null;

      const nextLibs = libraries.map((lib) =>
        lib.id === libraryId
          ? {
              ...lib,
              expanded: true,
              events: [
                ...lib.events,
                {
                  id: evId,
                  name,
                  mediaIds: [],
                  projectIds: projId ? [projId] : [],
                },
              ],
            }
          : lib,
      );

      setLibraries(nextLibs);
      setActiveLibraryId(libraryId);
      setActiveEventId(evId);
      setNewEventModal(null);

      if (projId) {
        const autoProj = createEmptyProject('Proyecto sin título', {
          id: projId,
          eventId: evId,
          eventName: name,
          autoSettings: true,
        });
        setProjectsById((prev) => ({ ...prev, [projId]: autoProj }));
        switchToProject(projId, true, nextLibs, autoProj.name);
        toast(`Evento "${name}" y proyecto creados`);
      } else {
        toast(`Nuevo evento "${name}" creado`);
      }
    },
    [libraries, switchToProject, toast],
  );

  const confirmNewLibrary = useCallback(
    (name: string) => {
      const libId = `lib-${seqRef.current++}`;
      const evId = `ev-${seqRef.current++}`;
      const evName = todayEventName();
      const newLib: Library = {
        id: libId,
        name,
        expanded: true,
        events: [{ id: evId, name: evName, mediaIds: [], projectIds: [] }],
      };
      setLibraries((prev) => [...prev, newLib]);
      setActiveLibraryId(libId);
      setActiveEventId(evId);
      setShowNewLibrary(false);
      toast(`Nueva biblioteca "${name}" creada`);
    },
    [toast],
  );

  const closeLibrary = useCallback(
    (libId: string) => {
      if (libraries.length <= 1) {
        toast('Debe permanecer al menos una biblioteca abierta');
        return;
      }
      const target = libraries.find((l) => l.id === libId);
      if (!target) return;
      const removedProjIds = new Set(target.events.flatMap((e) => e.projectIds));
      const nextLibs = libraries.filter((l) => l.id !== libId);

      const nextProjects: Record<string, Project> = {};
      for (const [pid, p] of Object.entries(projectsById)) {
        if (!removedProjIds.has(pid)) nextProjects[pid] = p;
      }

      setLibraries(nextLibs);
      setProjectsById(nextProjects);
      setProjectHistory((h) => h.filter((pid) => !removedProjIds.has(pid)));

      if (activeLibraryId === libId || removedProjIds.has(activeProjectId)) {
        const fallbackLib = nextLibs[0];
        const fallbackEv = fallbackLib?.events[0];
        const fallbackPid =
          fallbackEv?.projectIds[0] ?? Object.keys(nextProjects)[0] ?? activeProjectId;
        if (fallbackLib) setActiveLibraryId(fallbackLib.id);
        setActiveEventId(fallbackEv?.id ?? null);
        if (nextProjects[fallbackPid]) {
          switchToProject(fallbackPid, true, nextLibs, nextProjects[fallbackPid].name);
        }
      }
      toast(`Biblioteca "${target.name}" cerrada`);
    },
    [libraries, projectsById, activeLibraryId, activeProjectId, switchToProject, toast],
  );

  const duplicateProject = useCallback(
    (pid: string) => {
      const src = projectsById[pid];
      if (!src) return;
      const copyId = `proj-${seqRef.current++}`;
      const copy: Project = {
        ...cloneProject(src),
        id: copyId,
        name: `${src.name} (copia)`,
      };

      const nextLibs = libraries.map((lib) => ({
        ...lib,
        events: lib.events.map((ev) => {
          const idx = ev.projectIds.indexOf(pid);
          if (idx === -1) return ev;
          const nextIds = [...ev.projectIds];
          nextIds.splice(idx + 1, 0, copyId);
          return { ...ev, projectIds: nextIds };
        }),
      }));

      setLibraries(nextLibs);
      setProjectsById((prev) => ({ ...prev, [copyId]: copy }));
      switchToProject(copyId, true, nextLibs, copy.name);
      toast(`Proyecto duplicado: "${copy.name}"`);
    },
    [projectsById, libraries, switchToProject, toast],
  );

  const deleteProject = useCallback(
    (pid: string) => {
      const keys = Object.keys(projectsById);
      if (keys.length <= 1) {
        toast('Debe quedar al menos un proyecto abierto');
        return;
      }
      const removed = projectsById[pid];
      const nextProjects: Record<string, Project> = {};
      for (const [k, v] of Object.entries(projectsById)) {
        if (k !== pid) nextProjects[k] = v;
      }
      const nextLibs = libraries.map((lib) => ({
        ...lib,
        events: lib.events.map((ev) => ({
          ...ev,
          projectIds: ev.projectIds.filter((id) => id !== pid),
        })),
      }));

      setLibraries(nextLibs);
      setProjectsById(nextProjects);
      setProjectHistory((h) => h.filter((id) => id !== pid));

      if (activeProjectId === pid) {
        const fallbackPid = Object.keys(nextProjects)[0];
        if (fallbackPid) switchToProject(fallbackPid, false, nextLibs, nextProjects[fallbackPid].name);
      }
      if (removed) toast(`Proyecto "${removed.name}" eliminado`);
    },
    [projectsById, libraries, activeProjectId, switchToProject, toast],
  );

  const confirmRename = useCallback(
    (nextName: string) => {
      if (!renameTarget) return;
      if (renameTarget.kind === 'library') {
        setLibraries((prev) =>
          prev.map((lib) => (lib.id === renameTarget.id ? { ...lib, name: nextName } : lib)),
        );
        toast(`Biblioteca renombrada a "${nextName}"`);
      } else if (renameTarget.kind === 'event') {
        setLibraries((prev) =>
          prev.map((lib) =>
            lib.id === renameTarget.libId
              ? {
                  ...lib,
                  events: lib.events.map((ev) =>
                    ev.id === renameTarget.id ? { ...ev, name: nextName } : ev,
                  ),
                }
              : lib,
          ),
        );
        setProjectsById((prev) => {
          const out = { ...prev };
          for (const [pid, p] of Object.entries(out)) {
            if (p.eventId === renameTarget.id) {
              out[pid] = { ...p, eventName: nextName };
            }
          }
          return out;
        });
        toast(`Evento renombrado a "${nextName}"`);
      } else if (renameTarget.kind === 'project') {
        setProjectsById((prev) => {
          const p = prev[renameTarget.id];
          if (!p) return prev;
          return { ...prev, [renameTarget.id]: { ...p, name: nextName } };
        });
        setDirtyByProject((d) => ({ ...d, [renameTarget.id]: true }));
        toast(`Proyecto renombrado a "${nextName}"`);
      } else if (renameTarget.kind === 'clip') {
        const clipId = renameTarget.id;
        applyProjectEdit((p) => {
          const c = findClip(p, clipId);
          if (c) c.name = nextName;
        });
        toast(`Clip renombrado a "${nextName}"`);
      }
      setRenameTarget(null);
    },
    [renameTarget, applyProjectEdit, toast],
  );

  const saveProjectFile = useCallback(() => {
    const text = serializeProject(project);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name || 'proyecto'}.fdpro`;
    a.click();
    URL.revokeObjectURL(url);
    setDirtyByProject((d) => ({ ...d, [activeProjectId]: false }));
    toast(`Guardado ${a.download}`);
  }, [project, activeProjectId, toast]);

  const handleProjectFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = parseProject(text);
      const pid = `proj-${seqRef.current++}`;
      const targetEvId = activeEvent?.id ?? libraries[0]?.events[0]?.id ?? 'ev-1';
      const targetEvName = activeEvent?.name ?? libraries[0]?.events[0]?.name ?? 'Evento';
      loaded.id = pid;
      loaded.eventId = targetEvId;
      loaded.eventName = targetEvName;

      const nextLibs = libraries.map((lib) => ({
        ...lib,
        events: lib.events.map((ev) =>
          ev.id === targetEvId ? { ...ev, projectIds: [...ev.projectIds, pid] } : ev,
        ),
      }));
      setLibraries(nextLibs);
      setProjectsById((prev) => ({ ...prev, [pid]: loaded }));
      setDirtyByProject((d) => ({ ...d, [pid]: false }));
      switchToProject(pid, true, nextLibs, loaded.name);
      toast(`Abierto ${file.name}`);
    } catch (err) {
      toast(`No se pudo abrir el proyecto: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleMediaFilesChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    const targetEvId = activeEvent?.id ?? libraries[0]?.events[0]?.id;
    toast(`Importando ${files.length} archivo(s)…`);
    for (const f of files) {
      const id = nextMediaIdRef.current++;
      try {
        const item = await decodeMediaFile(f, id);
        setMediaItems((prev) => [...prev, item]);
        startBackgroundFilmstrip(item);
        if (targetEvId) {
          setLibraries((prevLibs) =>
            prevLibs.map((lib) => ({
              ...lib,
              events: lib.events.map((ev) =>
                ev.id === targetEvId ? { ...ev, mediaIds: [...ev.mediaIds, id] } : ev,
              ),
            })),
          );
        }
        setSelectedMediaId(id);
        toast(`Importado ${item.name} (${shortDur(item.duration)})`);
      } catch (err) {
        toast(`Error al importar (${f.name}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };

  const openExport = useCallback(() => {
    setExportSettings({
      name: `${project.name || 'Mi proyecto'} - Exportación`,
      w: project.width,
      h: project.height,
      fps: project.fps,
      codec: project.renderCodec || 'H.264 (AVC)',
      includeAudio: true,
      hardwareGpu: isWebCodecsAvailable(),
    });
  }, [project]);

  const startExport = useCallback(async () => {
    if (!exportSettings) return;
    const settings = exportSettings;
    setExportSettings(null);
    setPlaying(false);
    pauseAllProjectVideos(mediaMap);
    const dur = projectDuration(project);
    if (dur <= 0) {
      toast('No hay nada que exportar');
      return;
    }

    const fmt = resolveRecorderFormat(settings.codec, settings.includeAudio);
    exportCancelRef.current = false;
    const total = Math.max(1, Math.round(dur * settings.fps));
    const job: ExportJob = {
      frame: 0,
      total,
      w: settings.w,
      h: settings.h,
      status: `Renderizando fotogramas (${fmt.usedCodec})…`,
      finished: false,
      videoUrl: null,
      videoFilename: `${settings.name}.${fmt.ext}`,
      wavUrl: null,
      wavFilename: `${settings.name}.wav`,
      error: null,
    };
    setExportJob(job);

    let mixedAudio: Float32Array | null = null;
    const audioChannels = project.audioChannels === 'Mono' ? 1 : 2;
    const audioSampleRate = project.audioSampleRate || SAMPLE_RATE;
    let wavUrl: string | null = null;
    let wavBytes: Uint8Array | null = null;
    if (settings.includeAudio) {
      mixedAudio = mixAudio(project, mediaMap);
      const wavBlob = encodeWavBlob(mixedAudio, audioChannels, audioSampleRate);
      wavUrl = URL.createObjectURL(wavBlob);
      if (isNativeDesktop()) {
        wavBytes = new Uint8Array(await wavBlob.arrayBuffer());
      }
    }

    const codecMeta = WINDOWS_CODECS.find((c) => c.id === settings.codec);
    const isDesktopProCodec = Boolean(codecMeta?.desktopOnly);

    // Native Desktop FFmpeg path (RTX NVENC H.264/HEVC/AV1, Apple ProRes 422 HQ/4444, Avid DNxHR)
    if (
      isNativeDesktop() &&
      fmt.mode !== 'avi' &&
      settings.codec !== 'AVI (MJPEG + Audio)' &&
      ((settings.hardwareGpu ?? true) || isDesktopProCodec)
    ) {
      const caps = await getNativeCapabilities();
      if (caps?.ffmpegAvailable) {
        try {
          const nativeRes = await exportTimelineWithNativeFfmpeg({
            name: settings.name,
            project,
            mediaMap,
            width: settings.w,
            height: settings.h,
            fps: settings.fps,
            codecId: settings.codec,
            wavBytes: settings.includeAudio ? wavBytes : null,
            isCancelled: () => exportCancelRef.current,
            onProgress: (frame, totalFrames, statusText) => {
              setExportJob((j) =>
                j ? { ...j, frame, total: totalFrames, status: statusText } : null,
              );
            },
          });
          if (exportCancelRef.current) return;
          setExportJob((j) =>
            j
              ? {
                  ...j,
                  frame: total,
                  finished: true,
                  nativePath: nativeRes.outPath,
                  videoFilename: `${settings.name}.${nativeRes.ext}`,
                  wavUrl,
                  status: `Exportación completada (${nativeRes.hardwareMode ? 'RTX NVENC · ' : 'FFmpeg Pro · '}${nativeRes.usedCodec}${settings.includeAudio && mixedAudio?.length ? ' + Audio' : ''} · .${nativeRes.ext})`,
                }
              : null,
          );
          return;
        } catch (err) {
          if (exportCancelRef.current) return;
          if (isDesktopProCodec) {
            setExportJob((j) =>
              j
                ? {
                    ...j,
                    finished: true,
                    wavUrl,
                    error: err instanceof Error ? err.message : String(err),
                  }
                : null,
            );
            return;
          }
          // Fall back smoothly to WebCodecs / MediaRecorder for standard MP4/WebM
        }
      }
    }

    // Fast GPU / offline WebCodecs path (MP4 / WebM), falling back cleanly to MediaRecorder if unsupported
    if (
      fmt.mode !== 'avi' &&
      isWebCodecsAvailable() &&
      settings.codec !== 'AVI (MJPEG + Audio)' &&
      (settings.hardwareGpu ?? true)
    ) {
      try {
        const res = await exportTimelineWithWebCodecs({
          project,
          mediaMap,
          width: settings.w,
          height: settings.h,
          fps: settings.fps,
          codecId: settings.codec,
          mixedAudio: settings.includeAudio ? mixedAudio : null,
          audioChannels: audioChannels as 1 | 2,
          preferHardware: settings.hardwareGpu ?? true,
          isCancelled: () => exportCancelRef.current,
          onProgress: (frame, totalFrames, statusText) => {
            setExportJob((j) =>
              j ? { ...j, frame, total: totalFrames, status: statusText } : null,
            );
          },
        });
        if (exportCancelRef.current) return;
        const videoUrl = URL.createObjectURL(res.blob);
        setExportJob((j) =>
          j
            ? {
                ...j,
                frame: total,
                finished: true,
                videoUrl,
                videoFilename: `${settings.name}.${res.ext}`,
                wavUrl,
                status: `Exportación completada (${res.hardwareMode ? 'GPU WebCodecs · ' : 'WebCodecs · '}${res.usedCodec}${settings.includeAudio && mixedAudio?.length ? ' + Audio' : ''} · .${res.ext})`,
              }
            : null,
        );
        return;
      } catch {
        if (exportCancelRef.current) return;
        // Fallback smoothly to MediaRecorder below
      }
    }

    const workCanvas = document.createElement('canvas');
    workCanvas.width = settings.w;
    workCanvas.height = settings.h;
    const workCtx = workCanvas.getContext('2d');

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = settings.w;
    exportCanvas.height = settings.h;
    const exportCtx = exportCanvas.getContext('2d');

    if (!workCtx || !exportCtx) {
      setExportJob((j) =>
        j ? { ...j, finished: true, wavUrl, error: 'Contexto Canvas 2D no disponible' } : null,
      );
      return;
    }

    if (fmt.mode === 'avi') {
      const aviFrames: Uint8Array[] = [];
      for (let f = 0; f < total; f++) {
        if (exportCancelRef.current) break;
        const t = (f + 0.5) / settings.fps;
        await prepareFrameMedia(project, mediaMap, t);
        if (exportCancelRef.current) break;
        renderFrameToCanvas(workCtx, project, mediaMap, t, settings.w, settings.h, { exportMode: true });
        const jpegBlob = await new Promise<Blob | null>((resolve) =>
          workCanvas.toBlob(resolve, 'image/jpeg', 0.95),
        );
        if (jpegBlob) {
          aviFrames.push(new Uint8Array(await jpegBlob.arrayBuffer()));
        }
        if (f % 3 === 0 || f === total - 1) {
          setExportJob((j) =>
            j ? { ...j, frame: f + 1, status: `Codificando AVI (MJPEG + PCM)… (${f + 1}/${total})` } : null,
          );
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      if (exportCancelRef.current) return;
      const aviBlob = encodeAviBlob(
        aviFrames,
        settings.w,
        settings.h,
        settings.fps,
        mixedAudio ? { samples: mixedAudio, channels: audioChannels, sampleRate: audioSampleRate } : null,
      );
      const videoUrl = URL.createObjectURL(aviBlob);
      setExportJob((j) =>
        j
          ? {
              ...j,
              frame: total,
              finished: true,
              videoUrl,
              wavUrl,
              status: mixedAudio
                ? 'Exportación completada (AVI MJPEG + Audio PCM · .avi)'
                : 'Exportación completada (AVI MJPEG · .avi)',
            }
          : null,
      );
      return;
    }

    if (typeof MediaRecorder === 'undefined' || !exportCanvas.captureStream) {
      setExportJob((j) =>
        j
          ? {
              ...j,
              frame: total,
              finished: true,
              wavUrl,
              status: 'Audio WAV listo (MediaRecorder no compatible en este navegador)',
            }
          : null,
      );
      return;
    }

    // Prepare first frame before starting recorder so frame 0 is never blank
    await prepareFrameMedia(project, mediaMap, 0.5 / settings.fps);
    renderFrameToCanvas(workCtx, project, mediaMap, 0.5 / settings.fps, settings.w, settings.h, {
      exportMode: true,
    });
    exportCtx.drawImage(workCanvas, 0, 0);

    const videoStream = exportCanvas.captureStream(0);
    const videoTrack = videoStream.getVideoTracks()[0] as
      | (MediaStreamTrack & { requestFrame?: () => void })
      | undefined;

    let exportAudioCtx: AudioContext | null = null;
    let exportAudioSrc: AudioBufferSourceNode | null = null;
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    if (settings.includeAudio && mixedAudio && mixedAudio.length >= 2) {
      try {
        exportAudioCtx = new AudioContext({ sampleRate: SAMPLE_RATE });
        if (exportAudioCtx.state === 'suspended') {
          await exportAudioCtx.resume();
        }
        const frames = Math.floor(mixedAudio.length / 2);
        const ab = exportAudioCtx.createBuffer(2, frames, SAMPLE_RATE);
        const ch0 = ab.getChannelData(0);
        const ch1 = ab.getChannelData(1);
        for (let i = 0; i < frames; i++) {
          ch0[i] = mixedAudio[i * 2];
          ch1[i] = mixedAudio[i * 2 + 1];
        }
        const dest = exportAudioCtx.createMediaStreamDestination();
        exportAudioSrc = exportAudioCtx.createBufferSource();
        exportAudioSrc.buffer = ab;
        exportAudioSrc.connect(dest);
        for (const at of dest.stream.getAudioTracks()) {
          tracks.push(at);
        }
      } catch {
        // Fallback to video-only if AudioContext fails
        exportAudioCtx = null;
        exportAudioSrc = null;
      }
    }

    const combinedStream = new MediaStream(tracks);
    const pixels = settings.w * settings.h;
    const videoBitsPerSecond =
      pixels >= 3840 * 2160 ? 32_000_000 : pixels >= 1920 * 1080 ? 18_000_000 : 12_000_000;

    const createRecorderWithAudioFallback = (): MediaRecorder => {
      const candidates = [
        fmt.mime,
        ...(fmt.ext === 'mp4'
          ? ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
          : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']),
      ];
      for (const mime of candidates) {
        if (!mime || !MediaRecorder.isTypeSupported(mime)) continue;
        try {
          return new MediaRecorder(combinedStream, {
            mimeType: mime,
            videoBitsPerSecond,
            audioBitsPerSecond: 192_000,
          });
        } catch {
          // Try next container/codec compatible with combined audio+video stream
        }
      }
      return new MediaRecorder(combinedStream, { videoBitsPerSecond });
    };

    const recorder = createRecorderWithAudioFallback();
    const actualMime = recorder.mimeType || fmt.mime;
    const actualExt = actualMime.includes('mp4') ? 'mp4' : 'webm';
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    const donePromise = new Promise<string>((resolve) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: actualMime });
        resolve(URL.createObjectURL(blob));
      };
    });

    recorder.start(250);
    if (exportAudioSrc) {
      try {
        exportAudioSrc.start(0);
      } catch {
        // ignore
      }
    }

    const frameMs = 1000 / Math.max(1, settings.fps);
    let nextWall = performance.now();

    for (let f = 0; f < total; f++) {
      if (exportCancelRef.current) break;
      const t = (f + 0.5) / settings.fps;
      if (f > 0) {
        await prepareFrameMedia(project, mediaMap, t);
        if (exportCancelRef.current) break;
        renderFrameToCanvas(workCtx, project, mediaMap, t, settings.w, settings.h, { exportMode: true });
      }

      const now = performance.now();
      const waitMs = nextWall - now;
      if (waitMs > 1) {
        await new Promise((r) => setTimeout(r, waitMs));
      } else if (waitMs < -frameMs * 2) {
        nextWall = performance.now();
      }
      if (exportCancelRef.current) break;

      // Atomic blit onto captured canvas + explicit frame emit
      exportCtx.drawImage(workCanvas, 0, 0);
      videoTrack?.requestFrame?.();
      nextWall += frameMs;

      if (f % 3 === 0 || f === total - 1) {
        setExportJob((j) =>
          j
            ? {
                ...j,
                frame: f + 1,
                videoFilename: `${settings.name}.${actualExt}`,
                status: `Renderizando (${fmt.usedCodec})… (${f + 1}/${total})`,
              }
            : null,
        );
      }
    }

    const cleanupAudio = () => {
      if (exportAudioSrc) {
        try {
          exportAudioSrc.stop();
        } catch {
          // ignore
        }
      }
      if (exportAudioCtx) {
        void exportAudioCtx.close().catch(() => {});
      }
    };

    if (exportCancelRef.current) {
      cleanupAudio();
      try {
        recorder.stop();
      } catch {
        // ignore
      }
      return;
    }

    // Hold final frame one frame duration cleanly before stopping recorder
    await new Promise((r) => setTimeout(r, frameMs));
    cleanupAudio();
    recorder.stop();
    const videoUrl = await donePromise;
    setExportJob((j) =>
      j
        ? {
            ...j,
            frame: total,
            finished: true,
            videoUrl,
            videoFilename: `${settings.name}.${actualExt}`,
            wavUrl,
            status: `Exportación completada (${fmt.usedCodec}${tracks.length > 1 ? ' + Audio' : ''} · .${actualExt})`,
          }
        : null,
    );
  }, [exportSettings, project, mediaMap, toast]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      const cmd = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();

      if (e.altKey && !cmd && k === 'n') {
        e.preventDefault();
        openNewEventDialog();
        return;
      }
      if (e.altKey && !cmd && k === 'g') {
        e.preventDefault();
        openCompoundClipDialog();
        return;
      }
      if (e.altKey && !cmd && k === 'r') {
        e.preventDefault();
        toggleAspectRatio();
        return;
      }
      if (cmd && k === 'd') {
        e.preventDefault();
        openDurationDialog();
        return;
      }
      if (cmd && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (cmd && k === 'b') {
        e.preventDefault();
        bladeAtPlayhead();
        return;
      }
      if (cmd && k === 't') {
        e.preventDefault();
        if (e.shiftKey) addTitle(true);
        else addDefaultTransition();
        return;
      }
      if (cmd && k === 'i') {
        e.preventDefault();
        mediaInputRef.current?.click();
        return;
      }
      if (cmd && k === 'e') {
        e.preventDefault();
        openExport();
        return;
      }
      if (cmd && k === 's') {
        e.preventDefault();
        saveProjectFile();
        return;
      }
      if (cmd && k === 'o') {
        e.preventDefault();
        projectInputRef.current?.click();
        return;
      }
      if (cmd && k === 'n') {
        e.preventDefault();
        if (e.shiftKey) openTemplateWizard();
        else openNewProjectDialog();
        return;
      }
      if (cmd && k === '4') {
        e.preventDefault();
        setShowInspector((s) => !s);
        return;
      }
      if (cmd && k === '3') {
        e.preventDefault();
        setShowBrowser((s) => !s);
        return;
      }
      if (cmd && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setZoom((z) => Math.min(400, z * 1.25));
        return;
      }
      if (cmd && e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(0.05, z / 1.25));
        return;
      }
      if (cmd && e.key === 'ArrowLeft') {
        e.preventDefault();
        gotoEdit(false);
        return;
      }
      if (cmd && e.key === 'ArrowRight') {
        e.preventDefault();
        gotoEdit(true);
        return;
      }
      if (cmd) return;

      if (e.shiftKey && k === 'z') {
        e.preventDefault();
        fitTimeline();
        return;
      }
      if (e.shiftKey && !e.altKey && k === 'h') {
        e.preventDefault();
        holdFrameAtPlayhead();
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        unlockAudioContext();
        setPlaying((p) => !p);
        setPlayRate(1.0);
      } else if (k === 'j') {
        unlockAudioContext();
        setPlaying(true);
        setPlayRate((r) => (r < 0 ? Math.max(-8, r * 2) : -1));
      } else if (k === 'k') {
        setPlaying(false);
        setPlayRate(1);
      } else if (k === 'l') {
        unlockAudioContext();
        setPlaying(true);
        setPlayRate((r) => (r > 0 ? Math.min(8, r * 2) : 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudge(e.shiftKey ? -10 : -1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudge(e.shiftKey ? 10 : 1);
      } else if (e.key === 'Home') {
        setPlayhead(0);
      } else if (e.key === 'End') {
        setPlayhead(projectDuration(project));
      } else if (k === 'a') setTool('Select');
      else if (k === 'b') setTool('Blade');
      else if (k === 't') setTool('Trim');
      else if (k === 'r') setTool('Range');
      else if (k === 'h') setTool('Hand');
      else if (k === 'p') setTool('Position');
      else if (k === 'n') setSnapping((s) => !s);
      else if (k === 's') setSkimming((s) => !s);
      else if (k === 'v') toggleEnabled();
      else if (k === 'e') appendSelected();
      else if (k === 'w') insertSelected();
      else if (k === 'd') overwriteSelected();
      else if (k === 'q') connectSelected();
      else if (k === 'm') {
        const curT = playheadRef.current;
        applyProjectEdit((p) => markerToggle(p, curT));
      } else if (k === 'i') {
        const curT = playheadRef.current;
        applyProjectEdit((p) => {
          p.inPoint = curT;
        }, false);
      } else if (k === 'o') {
        const curT = playheadRef.current;
        applyProjectEdit((p) => {
          p.outPoint = curT;
        }, false);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelection();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    undo,
    redo,
    bladeAtPlayhead,
    addTitle,
    addDefaultTransition,
    openExport,
    saveProjectFile,
    openNewProjectDialog,
    openTemplateWizard,
    openNewEventDialog,
    openCompoundClipDialog,
    openDurationDialog,
    gotoEdit,
    fitTimeline,
    nudge,
    project,
    toggleEnabled,
    appendSelected,
    insertSelected,
    overwriteSelected,
    connectSelected,
    applyProjectEdit,
    playhead,
    deleteSelection,
    toggleAspectRatio,
    holdFrameAtPlayhead,
  ]);

  // Splitters for browser width and timeline height
  const startResizeBrowser = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = browserWidth;
    const onMove = (ev: MouseEvent) => {
      setBrowserWidth(Math.max(320, Math.min(820, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResizeTimeline = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = timelineHeight;
    const onMove = (ev: MouseEvent) => {
      const maxH = window.innerHeight * 0.8;
      setTimelineHeight(Math.max(200, Math.min(maxH, startH - (ev.clientY - startY))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const importingCount = mediaItems.filter((i) => i.status === 'Importing').length;

  const projectBreadcrumbEvent = useMemo(() => {
    for (const lib of libraries) {
      for (const ev of lib.events) {
        if (ev.projectIds.includes(activeProjectId)) {
          return { libName: lib.name, evName: ev.name };
        }
      }
    }
    return {
      libName: activeLibrary?.name || 'Biblioteca',
      evName: project?.eventName || activeEvent?.name || 'Evento',
    };
  }, [libraries, activeProjectId, activeLibrary, activeEvent, project?.eventName]);

  return (
    <div
      className="w-screen h-screen flex flex-col overflow-hidden fcp-shell"
      style={{ background: THEME.SHELL_BG, color: THEME.TEXT }}
    >
      <input
        ref={mediaInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,image/*,.mov,.mkv,.mxf,.mts,.m2ts,.avi,.ts,.wmv,.flac"
        onChange={handleMediaFilesChosen}
        className="hidden"
      />
      <input
        ref={projectInputRef}
        type="file"
        accept=".fdpro,.txt"
        onChange={handleProjectFileChosen}
        className="hidden"
      />

      <MenuBar
        libraryName={projectBreadcrumbEvent.libName}
        eventName={projectBreadcrumbEvent.evName}
        projectName={project?.name ?? 'Mi proyecto'}
        skin={skin}
        canCloseLibrary={libraries.length > 1}
        dirty={currentDirty}
        canUndo={currentUndo.length > 0}
        canRedo={currentRedo.length > 0}
        hasSelection={selection.length > 0 || selectedSubtitleId !== null}
        showInspector={showInspector}
        showBrowser={showBrowser}
        snapping={snapping}
        skimming={skimming}
        onChangeSkin={handleChangeSkin}
        onNewProject={() => openNewProjectDialog()}
        onNewProjectFromTemplate={() => openTemplateWizard()}
        onNewEvent={() => openNewEventDialog()}
        onNewLibrary={() => setShowNewLibrary(true)}
        onCloseLibrary={() => closeLibrary(activeLibraryId)}
        onOpenProject={() => projectInputRef.current?.click()}
        onSaveProject={saveProjectFile}
        onImportMedia={() => mediaInputRef.current?.click()}
        onExportVideo={openExport}
        onUndo={undo}
        onRedo={redo}
        onDelete={deleteSelection}
        onSelectAll={() => setSelection(allClips(project).map((c) => c.id))}
        onDeselectAll={() => {
          setSelection([]);
          setSelectedSubtitleId(null);
        }}
        onClearInOut={() =>
          applyProjectEdit((p) => {
            p.inPoint = null;
            p.outPoint = null;
          })
        }
        onAppend={() => appendSelected()}
        onInsert={insertSelected}
        onOverwrite={overwriteSelected}
        onConnect={connectSelected}
        onBlade={bladeAtPlayhead}
        onTransition={addDefaultTransition}
        onAddTitle={addTitle}
        onToggleEnabled={toggleEnabled}
        onHoldFrame={() => holdFrameAtPlayhead()}
        onToggleAspectRatio={toggleAspectRatio}
        onToggleMarker={() => applyProjectEdit((p) => markerToggle(p, playhead))}
        onSetIn={() =>
          applyProjectEdit((p) => {
            p.inPoint = playhead;
          }, false)
        }
        onSetOut={() =>
          applyProjectEdit((p) => {
            p.outPoint = playhead;
          }, false)
        }
        onGotoEdit={gotoEdit}
        onToggleInspector={() => setShowInspector((s) => !s)}
        onToggleBrowser={() => setShowBrowser((s) => !s)}
        onToggleSnapping={() => setSnapping((s) => !s)}
        onToggleSkimming={() => setSkimming((s) => !s)}
        onZoomIn={() => setZoom((z) => Math.min(400, z * 1.25))}
        onZoomOut={() => setZoom((z) => Math.max(0.05, z / 1.25))}
        onFitTimeline={() => fitTimeline()}
        onShowHelp={() => setShowHelp(true)}
        onShowAbout={() => setShowAbout(true)}
        onShowSplash={() => setShowSplash(true)}
      />

      <Toolbar
        skin={skin}
        showBrowser={showBrowser}
        browserTab={browserTab}
        showInspector={showInspector}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        width={project.width}
        height={project.height}
        fps={project.fps}
        reframeGuides={Boolean(project.reframeGuides)}
        importingCount={importingCount}
        onChangeSkin={handleChangeSkin}
        onGoBack={goBackProject}
        onGoForward={goForwardProject}
        onToggleBrowser={() => setShowBrowser((s) => !s)}
        onSelectTab={(tab) => {
          setBrowserTab(tab);
          setShowBrowser(true);
        }}
        onImport={() => mediaInputRef.current?.click()}
        onNewProjectFromTemplate={() => openTemplateWizard()}
        onToggleAspectRatio={toggleAspectRatio}
        onToggleReframeGuides={() =>
          applyProjectEdit((p) => {
            p.reframeGuides = !p.reframeGuides;
          }, false)
        }
        onToggleInspector={() => setShowInspector((s) => !s)}
        onExport={openExport}
      />

      {/* Upper Deck: Browser | Viewer | Inspector */}
      <div className="flex-1 min-h-[160px] flex overflow-hidden">
        {showBrowser && (
          <>
            <BrowserPanel
              width={browserWidth}
              browserTab={browserTab}
              libraries={libraries}
              selectedLibraryId={activeLibraryId}
              selectedEventId={activeEventId}
              projectsById={projectsById}
              activeProjectId={activeProjectId}
              mediaItems={mediaItems}
              selectedMediaId={selectedMediaId}
              onSelectLibrary={(libId) => {
                setActiveLibraryId(libId);
                setActiveEventId(null);
              }}
              onToggleLibraryExpand={(libId) =>
                setLibraries((prev) =>
                  prev.map((l) => (l.id === libId ? { ...l, expanded: !l.expanded } : l)),
                )
              }
              onSelectEvent={(libId, evId) => {
                setActiveLibraryId(libId);
                setActiveEventId(evId);
              }}
              onNewLibrary={() => setShowNewLibrary(true)}
              onNewEvent={(libId) => openNewEventDialog(libId)}
              onNewProject={(evId) => openNewProjectDialog(evId)}
              onNewProjectFromTemplate={(evId) => openTemplateWizard(evId)}
              onRenameLibrary={(libId) => {
                const lib = libraries.find((l) => l.id === libId);
                if (lib) {
                  setRenameTarget({ kind: 'library', id: libId, initialName: lib.name });
                }
              }}
              onRenameEvent={(libId, evId) => {
                const ev = libraries
                  .find((l) => l.id === libId)
                  ?.events.find((e) => e.id === evId);
                if (ev) {
                  setRenameTarget({ kind: 'event', libId, id: evId, initialName: ev.name });
                }
              }}
              onCloseLibrary={closeLibrary}
              onOpenProject={(pid) => switchToProject(pid, true)}
              onRenameProject={(pid) => {
                const p = projectsById[pid];
                if (p) {
                  setRenameTarget({ kind: 'project', id: pid, initialName: p.name });
                }
              }}
              onDuplicateProject={duplicateProject}
              onDeleteProject={deleteProject}
              onSelectMedia={setSelectedMediaId}
              onAppendMedia={(id) => {
                setSelectedMediaId(id);
                appendSelected(id);
              }}
              onDragMediaStart={setDraggingMediaId}
              onDragMediaEnd={() => setDraggingMediaId(null)}
              onInsertGenerator={(g: GenKind) => {
                const found = mediaItems.find((i) => i.name === genKindName(g));
                if (found) {
                  setSelectedMediaId(found.id);
                  applyProjectEdit((p) => {
                    adoptFirstClipFormat(p, found.id);
                    const cid = insertAt(
                      p,
                      playhead,
                      { type: 'generator', gen: g },
                      genKindName(g),
                      10,
                      1,
                    );
                    setSelection([cid]);
                  });
                }
              }}
              onImport={() => mediaInputRef.current?.click()}
              onAddDefaultTransition={addDefaultTransition}
              onAddTitle={addTitle}
              selectedTitleTemplateId={selectedTitleTemplateId}
              onSelectTitleTemplate={(tpl) => setSelectedTitleTemplateId(tpl.id)}
              onApplyTitleTemplate={(tpl) => addTitleTemplate(tpl)}
              onDragTitleStart={(tpl) => setDraggingTitleId(tpl.id)}
              onDragTitleEnd={() => setDraggingTitleId(null)}
              selectedShaderId={selectedShaderId}
              appliedShaderIds={appliedShaderIds}
              onSelectShader={(pkg) => setSelectedShaderId(pkg.id)}
              onApplyGpuShader={(pkg) => applyGpuShader(pkg)}
              onDragShaderStart={(pkg) => setDraggingShaderId(pkg.id)}
              onDragShaderEnd={() => setDraggingShaderId(null)}
              activeTemplateId={project.templateId}
              selectedSoundId={selectedSoundId}
              onSelectSound={(preset) => setSelectedSoundId(preset.id)}
              onAddSound={(preset) => addSoundPreset(preset)}
              onDragSoundStart={(preset) => setDraggingSoundId(preset.id)}
              onDragSoundEnd={() => setDraggingSoundId(null)}
              activeProject={project}
              playhead={playhead}
              selectedSubtitleId={selectedSubtitleId}
              onSelectSubtitle={setSelectedSubtitleId}
              onUpdateProject={applyProjectEdit}
              onSeekPlayhead={(t) => {
                setPlaying(false);
                setPlayhead(Math.max(0, Math.min(projectDuration(project), t)));
              }}
              onToast={toast}
            />
            <div
              onMouseDown={startResizeBrowser}
              className="w-1 cursor-col-resize hover:bg-[var(--t-accent)]/40 shrink-0"
            />
          </>
        )}

        <ViewerPanel
          project={project}
          mediaMap={mediaMap}
          selection={selection}
          playhead={playhead}
          livePlayheadRef={playheadRef}
          subscribePlayhead={subscribePlayhead}
          playing={playing}
          playRate={playRate}
          onGoStart={() => {
            setPlaying(false);
            setPlayhead(0);
          }}
          onGoEnd={() => {
            setPlaying(false);
            setPlayhead(projectDuration(project));
          }}
          onGotoEdit={gotoEdit}
          onNudge={nudge}
          onTogglePlay={() => {
            unlockAudioContext();
            setPlaying((p) => !p);
            setPlayRate(1.0);
          }}
          onChangeRate={setPlayRate}
          onUpdateClip={(id, mutator, record = false) =>
            applyProjectEdit((p) => {
              const c = findClip(p, id);
              if (c) mutator(c);
            }, record)
          }
          onSetSpeed={(ids, spd) => applySpeedToClips(ids, spd)}
          onOpenCustomSpeed={(ids) => openCustomSpeedDialog(ids)}
          onToggleReverse={(ids) => handleToggleReverse(ids)}
          onResetSpeed={(ids) => handleResetSpeed(ids)}
          onOpenInspector={() => setShowInspector(true)}
          onChangeSafeZone={(zone: SafeZoneGuide) =>
            applyProjectEdit((p) => {
              p.safeZone = zone;
            }, false)
          }
          onToggleReframeGuides={(next) =>
            applyProjectEdit((p) => {
              p.reframeGuides = next;
            }, false)
          }
          onHoldFrame={() => holdFrameAtPlayhead()}
          onReplacePlaceholderWithMedia={(phId, mId) => replacePlaceholderClipWithMedia(phId, mId)}
          onReplacePlaceholderWithFiles={(phId, files) =>
            void replacePlaceholderClipWithFiles(phId, files)
          }
          onToast={toast}
        />

        {showInspector && (
          <InspectorPanel
            project={project}
            mediaMap={mediaMap}
            mediaItems={mediaItems}
            mediaCount={mediaItems.length}
            importingCount={importingCount}
            selection={selection}
            playhead={playhead}
            onClose={() => setShowInspector(false)}
            onUpdateClip={(id, mutator, record = false) =>
              applyProjectEdit((p) => {
                const c = p.primary.find((x) => x.id === id) ?? p.connected.find((x) => x.id === id);
                if (c) mutator(c);
              }, record)
            }
            onUpdateProject={(mutator) => applyProjectEdit(mutator, false)}
            onBladeAtPlayhead={bladeAtPlayhead}
            onDeleteSelection={deleteSelection}
            onImport={() => mediaInputRef.current?.click()}
            onExport={openExport}
            onReplacePlaceholderWithMedia={(phId, mId) => replacePlaceholderClipWithMedia(phId, mId)}
            onOpenShaderTab={(tab) => {
              setBrowserTab(tab);
              setShowBrowser(true);
            }}
            onSeekPlayhead={(t) => {
              setPlaying(false);
              setPlayhead(Math.max(0, Math.min(projectDuration(project), t)));
            }}
          />
        )}
      </div>

      {/* Horizontal seam resizer */}
      <div
        onMouseDown={startResizeTimeline}
        className="h-1 w-full cursor-row-resize hover:bg-[var(--t-accent)]/40 shrink-0"
      />

      {/* Lower Deck: Magnetic Timeline */}
      <TimelinePanel
        skin={skin}
        height={timelineHeight}
        project={project}
        mediaMap={mediaMap}
        selection={selection}
        selectedSubtitleId={selectedSubtitleId}
        tool={tool}
        playhead={playhead}
        livePlayheadRef={playheadRef}
        subscribePlayhead={subscribePlayhead}
        zoom={zoom}
        scroll={scroll}
        snapping={snapping}
        skimming={skimming}
        draggingMedia={draggingMediaId !== null ? mediaMap.get(draggingMediaId) ?? null : null}
        draggingShader={draggingShaderId ? PACKAGES_BY_ID.get(draggingShaderId) ?? null : null}
        draggingTitle={draggingTitleId ? TITLE_TEMPLATES_BY_ID.get(draggingTitleId) ?? null : null}
        draggingSound={draggingSoundId ? SOUND_PRESETS_BY_ID.get(draggingSoundId) ?? null : null}
        onSelectTool={setTool}
        onToggleSnapping={() => setSnapping((s) => !s)}
        onToggleSkimming={() => setSkimming((s) => !s)}
        onSetZoom={setZoom}
        onSetScroll={setScroll}
        onFitTimeline={fitTimeline}
        onSetPlayhead={(t) => {
          setPlaying(false);
          setPlayhead(t);
        }}
        onSetSelection={setSelection}
        onSelectSubtitle={setSelectedSubtitleId}
        onReplaceProject={handleReplaceProject}
        onDropMediaAt={(id, t, lane) => dropMediaAt(id, t, lane)}
        onDropShaderAt={dropShaderAt}
        onDropTitleAt={dropTitleAt}
        onDropSoundAt={(presetId, t, lane) => {
          const preset = SOUND_PRESETS_BY_ID.get(presetId);
          if (preset) addSoundPreset(preset, t, lane);
        }}
        onDropExternalFiles={dropExternalFiles}
        onReplacePlaceholderWithMedia={(phId, mId) => replacePlaceholderClipWithMedia(phId, mId)}
        onReplacePlaceholderWithFiles={(phId, files) =>
          void replacePlaceholderClipWithFiles(phId, files)
        }
        onClearDragMedia={() => setDraggingMediaId(null)}
        onClearDragShader={() => setDraggingShaderId(null)}
        onClearDragTitle={() => setDraggingTitleId(null)}
        onClearDragSound={() => setDraggingSoundId(null)}
        onContextMenuClip={(info) => {
          setCtxMenu(info);
        }}
        onToast={toast}
      />

      {/* Status Bar */}
      <div
        className="h-[22px] shrink-0 flex items-center justify-between px-2 border-t select-none"
        style={{ backgroundColor: THEME.MENUBAR, borderColor: THEME.BORDER }}
      >
        <span className="text-[10.5px] truncate" style={{ color: THEME.TEXT_DIM }}>
          {status}
        </span>
        <div className="flex items-center gap-4 text-[10px]" style={{ color: THEME.TEXT_FAINT }}>
          <span>zoom {Math.round(zoom)} px/s</span>
          <span>motor: navegador + Windows</span>
        </div>
      </div>

      {/* Modals */}
      {exportSettings && (
        <ExportSettingsDialog
          settings={exportSettings}
          onChange={setExportSettings}
          onStart={startExport}
          onClose={() => setExportSettings(null)}
        />
      )}
      {exportJob && (
        <ExportProgressDialog
          job={exportJob}
          onClose={() => {
            exportCancelRef.current = true;
            setExportJob(null);
          }}
        />
      )}
      {newProjectModal && (
        <NewProjectDialog
          events={allEventsForDialog}
          defaultEventId={newProjectModal.defaultEventId}
          onConfirm={confirmNewProject}
          onOpenTemplates={() => openTemplateWizard(newProjectModal.defaultEventId)}
          onClose={() => setNewProjectModal(null)}
        />
      )}
      {templateWizardModal && (
        <ProjectTemplateDialog
          events={allEventsForDialog}
          defaultEventId={templateWizardModal.defaultEventId}
          onConfirm={confirmCreateFromTemplate}
          onClose={() => setTemplateWizardModal(null)}
        />
      )}
      {newEventModal && (
        <NewEventDialog
          libraries={libraries.map((l) => ({ id: l.id, name: l.name }))}
          defaultLibraryId={newEventModal.defaultLibraryId}
          defaultName={todayEventName()}
          onConfirm={confirmNewEvent}
          onClose={() => setNewEventModal(null)}
        />
      )}
      {showNewLibrary && (
        <NewLibraryDialog
          onConfirm={confirmNewLibrary}
          onClose={() => setShowNewLibrary(false)}
        />
      )}
      {renameTarget && (
        <RenameDialog
          title={
            renameTarget.kind === 'library'
              ? 'Renombrar biblioteca'
              : renameTarget.kind === 'event'
                ? 'Renombrar evento'
                : renameTarget.kind === 'clip'
                  ? 'Renombrar clip'
                  : 'Renombrar proyecto'
          }
          initialValue={renameTarget.initialName}
          onConfirm={confirmRename}
          onClose={() => setRenameTarget(null)}
        />
      )}
      {compoundModal && (
        <NewCompoundClipDialog
          defaultName={compoundModal.defaultName}
          clipCount={compoundModal.ids.length}
          onConfirm={confirmCreateCompound}
          onClose={() => setCompoundModal(null)}
        />
      )}
      {durationModal && (
        <ChangeDurationDialog
          clipName={durationModal.clipName}
          initialSeconds={durationModal.initialSeconds}
          maxSeconds={durationModal.maxSeconds}
          fps={project.fps}
          onConfirm={confirmChangeDuration}
          onClose={() => setDurationModal(null)}
        />
      )}
      {speedModal && (
        <CustomSpeedDialog
          clipName={speedModal.clipName}
          initialSpeed={speedModal.initialSpeed}
          initialReversed={speedModal.initialReversed}
          onConfirm={(spd, rev) => {
            applySpeedToClips(speedModal.clipIds, spd, rev);
            setSpeedModal(null);
          }}
          onClose={() => setSpeedModal(null)}
        />
      )}
      {ctxMenu && (() => {
        const targetClip = ctxMenu.clipId !== null ? findClip(project, ctxMenu.clipId) ?? null : null;
        const activeIds =
          targetClip !== null
            ? selection.includes(targetClip.id) && selection.length > 1
              ? selection
              : [targetClip.id]
            : selection;
        const targetMedia =
          targetClip && targetClip.kind.type === 'media'
            ? mediaMap.get(targetClip.kind.mediaId)
            : undefined;
        const canSeparateAudio = Boolean(
          targetClip &&
            targetClip.kind.type === 'media' &&
            !targetClip.audioDetached &&
            (!targetMedia || !isAudioOnly(targetMedia)),
        );
        return (
          <TimelineContextMenu
            x={ctxMenu.x}
            y={ctxMenu.y}
            clip={targetClip}
            selectionCount={activeIds.length}
            canSeparateAudio={canSeparateAudio}
            canRevealInBrowser={Boolean(targetClip && targetClip.kind.type === 'media')}
            onNewCompoundClip={() => openCompoundClipDialog(activeIds)}
            onBreakApartCompound={() => targetClip && handleBreakApartCompound(targetClip.id)}
            onChangeDuration={() => targetClip && openDurationDialog(targetClip.id)}
            onSetSpeed={(spd) => applySpeedToClips(activeIds, spd)}
            onOpenCustomSpeed={() => openCustomSpeedDialog(activeIds)}
            onToggleReverse={() => handleToggleReverse(activeIds)}
            onResetSpeed={() => handleResetSpeed(activeIds)}
            onDetachAudio={() => targetClip && handleDetachAudio(targetClip.id)}
            onToggleMute={() => toggleMuteClip(activeIds)}
            onToggleEnabled={toggleEnabled}
            onHoldFrame={() => targetClip && holdFrameAtPlayhead(targetClip.id)}
            onBladeAtPlayhead={() => {
              let cutId: Id | null = null;
              applyProjectEdit((p) => {
                cutId = splitPrimaryAt(p, ctxMenu.time);
              });
              if (cutId !== null) {
                setSelection([cutId]);
                toast('Clip cortado');
              } else {
                bladeAtPlayhead();
              }
            }}
            onAddTransition={addDefaultTransition}
            onDuplicateClip={() => targetClip && handleDuplicateClip(targetClip.id)}
            onRenameClip={() =>
              targetClip &&
              setRenameTarget({ kind: 'clip', id: targetClip.id, initialName: targetClip.name })
            }
            onRevealInBrowser={() => targetClip && handleRevealClipInBrowser(targetClip.id)}
            onDelete={deleteSelection}
            onAddMarker={() => {
              applyProjectEdit((p) => {
                markerToggle(p, playhead);
              });
              toast('Marcador alternado en el cabezal');
            }}
            onGoStart={() => {
              setPlaying(false);
              setPlayhead(0);
            }}
            onGoEnd={() => {
              setPlaying(false);
              setPlayhead(projectDuration(project));
            }}
            onFitTimeline={() => fitTimeline()}
            onClose={() => setCtxMenu(null)}
          />
        );
      })()}
      {showHelp && <HelpDialog onClose={() => setShowHelp(false)} />}
      {showAbout && (
        <AboutDialog
          onClose={() => setShowAbout(false)}
          onShowSplash={() => setShowSplash(true)}
        />
      )}
      {showSplash && <SplashScreen onFinish={() => setShowSplash(false)} />}
    </div>
  );
}

export default App;
