import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MediaItem, sampleAudioLevels } from '../media';
import {
  Clip,
  Id,
  Project,
  SafeZoneGuide,
  clipAt,
  clipContains,
  computeClipCoverScale,
  evaluateClipColor,
  evaluateClipCrop,
  evaluateClipTransform,
  findClip,
  getAllClipKeyframeTimes,
  getKeyframeTrack,
  projectDuration,
  timecode,
  upsertKeyframe,
} from '../model';
import { pauseAllProjectVideos, renderFrameToCanvas } from '../render';
import { THEME } from '../theme';

export type ViewerOverlayTool = 'None' | 'Transform' | 'Crop' | 'Distort';

interface ViewerPanelProps {
  project: Project;
  mediaMap: Map<Id, MediaItem>;
  selection: Id[];
  playhead: number;
  livePlayheadRef?: React.RefObject<number>;
  subscribePlayhead?: (fn: (t: number) => void) => () => void;
  playing: boolean;
  playRate: number;
  onGoStart: () => void;
  onGoEnd: () => void;
  onGotoEdit: (forward: boolean) => void;
  onNudge: (frames: number) => void;
  onTogglePlay: () => void;
  onChangeRate: (rate: number) => void;
  onUpdateClip: (id: Id, mutator: (c: Clip) => void, recordUndo?: boolean) => void;
  onSetSpeed: (clipIds: Id[], speed: number) => void;
  onOpenCustomSpeed: (clipIds: Id[]) => void;
  onToggleReverse: (clipIds: Id[]) => void;
  onResetSpeed: (clipIds: Id[]) => void;
  onOpenInspector: () => void;
  onChangeSafeZone?: (zone: SafeZoneGuide) => void;
  onToggleReframeGuides?: (next: boolean) => void;
  onHoldFrame?: () => void;
  onReplacePlaceholderWithMedia?: (placeholderClipId: Id, mediaId: Id) => void;
  onReplacePlaceholderWithFiles?: (placeholderClipId: Id, files: File[]) => void;
  onToast: (msg: string) => void;
}

const TransformBoxIcon: React.FC<{ mode: ViewerOverlayTool }> = ({ mode }) => {
  if (mode === 'Crop') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M4.5 1.5v10h10" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M1.5 4.5h10v10" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (mode === 'Distort') {
    return (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
        <polygon points="3.5,3 13,4.5 14,13 2,12" />
        <circle cx="3.5" cy="3" r="1.3" fill="#1b1b1f" />
        <circle cx="13" cy="4.5" r="1.3" fill="#1b1b1f" />
        <circle cx="14" cy="13" r="1.3" fill="#1b1b1f" />
        <circle cx="2" cy="12" r="1.3" fill="#1b1b1f" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3">
      <rect x="3" y="3" width="10" height="10" rx="0.5" />
      <circle cx="3" cy="3" r="1.4" fill="#1b1b1f" />
      <circle cx="13" cy="3" r="1.4" fill="#1b1b1f" />
      <circle cx="3" cy="13" r="1.4" fill="#1b1b1f" />
      <circle cx="13" cy="13" r="1.4" fill="#1b1b1f" />
    </svg>
  );
};

const MagicWandIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35">
    <path d="M5.5 5.5L13.5 13.5" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M5.5 5.5L7.6 7.6" stroke="#1b1b1f" strokeWidth="1.1" />
    {/* Sparkles */}
    <path d="M5.5 1.3v2.2M4.4 2.4h2.2" strokeLinecap="round" strokeWidth="1.2" />
    <path d="M2.4 5.5v2M1.4 6.5h2" strokeLinecap="round" strokeWidth="1.2" />
    <path d="M10 1.8v1.8M9.1 2.7h1.8" strokeLinecap="round" strokeWidth="1.1" />
  </svg>
);

const SpeedDialIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35">
    <path d="M3.2 12.2a6 6 0 1 1 9.6 0" strokeLinecap="round" />
    <circle cx="8" cy="8.8" r="1.3" fill="currentColor" stroke="none" />
    <path d="M8.8 8l2.7-2.7" strokeLinecap="round" strokeWidth="1.5" />
    <path d="M8 2.8v1.1" strokeLinecap="round" strokeWidth="1.2" />
  </svg>
);

const FullscreenArrowsIcon: React.FC<{ active: boolean }> = ({ active }) =>
  active ? (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45">
      <path d="M6.5 2.5v4h-4M9.5 13.5v-4h4M2.5 6.5L6.5 6.5M13.5 9.5L9.5 9.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M2 14l4.5-4.5M14 2L9.5 6.5" strokeLinecap="round" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45">
      <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.5 2.5L9 7M2.5 13.5L7 9" strokeLinecap="round" />
    </svg>
  );

const ChevronDown: React.FC = () => (
  <svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M2.2 3.5L5 6.5L7.8 3.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const ViewerPanel: React.FC<ViewerPanelProps> = ({
  project,
  mediaMap,
  selection,
  playhead,
  livePlayheadRef,
  subscribePlayhead,
  playing,
  playRate,
  onGoStart,
  onGoEnd,
  onGotoEdit,
  onNudge,
  onTogglePlay,
  onChangeRate,
  onUpdateClip,
  onSetSpeed,
  onOpenCustomSpeed,
  onToggleReverse,
  onResetSpeed,
  onOpenInspector,
  onChangeSafeZone,
  onToggleReframeGuides,
  onHoldFrame,
  onReplacePlaceholderWithMedia,
  onReplacePlaceholderWithFiles,
  onToast,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const popoverRootRef = useRef<HTMLDivElement>(null);
  const timecodeSpanRef = useRef<HTMLSpanElement>(null);

  const dur = projectDuration(project);
  const aspect = project.width / Math.max(1, project.height);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number }>({ w: 960, h: 540 });

  const [lastActiveTool, setLastActiveTool] = useState<'Transform' | 'Crop' | 'Distort'>('Transform');
  const [overlayTool, setOverlayTool] = useState<ViewerOverlayTool>('None');
  const [openMenu, setOpenMenu] = useState<'transform' | 'enhance' | 'speed' | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [vuLevels, setVuLevels] = useState<[number, number]>([0, 0]);
  const [dragHud, setDragHud] = useState<string | null>(null);
  const [viewerDragOver, setViewerDragOver] = useState(false);

  // Resolve active clip in viewer (selected clip at playhead, or top visible clip at playhead)
  const targetClip = useMemo((): Clip | undefined => {
    for (const sid of selection) {
      const sc = findClip(project, sid);
      if (sc && clipContains(sc, playhead)) return sc;
    }
    const overlay = [...project.connected]
      .filter((c) => c.lane > 0 && c.enabled && clipContains(c, playhead))
      .sort((a, b) => b.lane - a.lane)[0];
    if (overlay) return overlay;
    const primary = clipAt(project, playhead);
    if (primary) return primary;
    if (selection.length > 0) return findClip(project, selection[0]);
    return undefined;
  }, [project, selection, playhead]);

  // Resolve active placeholder clip at playhead (prioritize selected placeholder, then V1/top placeholder)
  const activePlaceholder = useMemo((): Clip | undefined => {
    if (targetClip?.kind.type === 'placeholder') return targetClip;
    for (const sid of selection) {
      const sc = findClip(project, sid);
      if (sc && sc.kind.type === 'placeholder') return sc;
    }
    const prim = clipAt(project, playhead);
    if (prim && prim.kind.type === 'placeholder') return prim;
    const connPh = [...project.connected]
      .filter((c) => c.lane > 0 && c.enabled && c.kind.type === 'placeholder' && clipContains(c, playhead))
      .sort((a, b) => b.lane - a.lane)[0];
    return connPh;
  }, [targetClip, selection, project, playhead]);

  const safeZone: SafeZoneGuide = project.safeZone ?? 'none';

  // Measure viewer container smoothly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isFullscreen]);

  // Close popovers on outside click & handle Escape for fullscreen/overlay
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (popoverRootRef.current && !popoverRootRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openMenu) setOpenMenu(null);
        else if (isFullscreen) setIsFullscreen(false);
        else if (overlayTool !== 'None') setOverlayTool('None');
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu, isFullscreen, overlayTool]);

  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const targetMaxW = Math.min(1920, Math.max(960, Math.round(boxSize.w * dpr)));
  const pw = aspect >= 1 ? targetMaxW : Math.max(360, Math.round(targetMaxW * aspect));
  const ph = Math.max(240, Math.round(pw / aspect));

  const latestRef = useRef({
    project,
    mediaMap,
    playhead,
    playing,
    playRate,
    pw,
    ph,
    livePlayheadRef,
  });
  latestRef.current = {
    project,
    mediaMap,
    playhead,
    playing,
    playRate,
    pw,
    ph,
    livePlayheadRef,
  };

  const redrawRafRef = useRef<number>(0);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const {
      project: p,
      mediaMap: mm,
      playhead: stateT,
      livePlayheadRef: lphRef,
      playing: isPlaying,
      playRate: rate,
      pw: w,
      ph: h,
    } = latestRef.current;
    const t = lphRef?.current ?? stateT;
    renderFrameToCanvas(ctx, p, mm, t, w, h, {
      playing: isPlaying,
      playRate: rate,
      onFrameNeedRedraw: () => {
        if (redrawRafRef.current) return;
        redrawRafRef.current = requestAnimationFrame(() => {
          redrawRafRef.current = 0;
          redraw();
        });
      },
    });
  }, []);

  useEffect(() => {
    return () => {
      if (redrawRafRef.current) cancelAnimationFrame(redrawRafRef.current);
    };
  }, []);

  useEffect(() => {
    if (!playing) {
      pauseAllProjectVideos(mediaMap);
    }
  }, [playing, mediaMap]);

  useEffect(() => {
    redraw();
  }, [project, mediaMap, playhead, playing, playRate, pw, ph, redraw]);

  // Native-cadence direct playback render + DOM timecode update (bypasses React re-renders)
  const lastVuSyncRef = useRef<number>(0);
  useEffect(() => {
    if (!subscribePlayhead) return;
    return subscribePlayhead((t) => {
      const { project: p, mediaMap: mm, playing: isPlaying } = latestRef.current;
      if (timecodeSpanRef.current) {
        timecodeSpanRef.current.textContent = timecode(
          t,
          p.fps,
          p.startTimecodeSeconds ?? 0,
          Boolean(p.dropFrame),
        );
      }
      redraw();
      if (isPlaying) {
        const now = performance.now();
        if (now - lastVuSyncRef.current >= 65) {
          lastVuSyncRef.current = now;
          const [l, r] = sampleAudioLevels(p, mm, t);
          setVuLevels([l, r]);
        }
      }
    });
  }, [subscribePlayhead, redraw]);

  // Live Stereo Audio Meters reset on pause or immediate sample when paused/scrubbing
  useEffect(() => {
    if (!playing) {
      setVuLevels([0, 0]);
      return;
    }
    const t = livePlayheadRef?.current ?? playhead;
    const [l, r] = sampleAudioLevels(project, mediaMap, t);
    setVuLevels([l, r]);
  }, [playing, project, mediaMap, playhead, livePlayheadRef]);

  // Onscreen Transform / Crop / Distort pointer drag logic
  const startOverlayDrag = (
    e: React.PointerEvent,
    action:
      | 'move'
      | 'rotate'
      | 'scale'
      | 'distort-x'
      | 'distort-y'
      | 'distort-xy'
      | 'crop-left'
      | 'crop-right'
      | 'crop-top'
      | 'crop-bottom',
    signX = 1,
    signY = 1,
  ) => {
    if (!targetClip || !stageRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;

    const dragLocalT = Math.max(0, Math.min(targetClip.dur, playhead - targetClip.start));
    const evalInitTr = evaluateClipTransform(targetClip, dragLocalT);
    const evalInitCr = evaluateClipCrop(targetClip, dragLocalT);

    const initTr = {
      x: evalInitTr.x,
      y: evalInitTr.y,
      scale: evalInitTr.scale,
      scaleX: evalInitTr.scaleX,
      scaleY: evalInitTr.scaleY,
      rotation: evalInitTr.rotation,
    };
    const initCrop = {
      left: evalInitCr.left,
      right: evalInitCr.right,
      top: evalInitCr.top,
      bottom: evalInitCr.bottom,
    };

    const centerPxX = rect.left + (0.5 + initTr.x) * rect.width;
    const centerPxY = rect.top + (0.5 + initTr.y) * rect.height;
    const startAngle = Math.atan2(startY - centerPxY, startX - centerPxX);
    const startDist = Math.max(10, Math.hypot(startX - centerPxX, startY - centerPxY));

    let undoRecorded = false;
    const recordOnceAndMutate = (mutator: (c: Clip) => void) => {
      onUpdateClip(targetClip.id, mutator, !undoRecorded);
      undoRecorded = true;
    };

    const setTrProp = (
      c: Clip,
      prop: 'x' | 'y' | 'scale' | 'scaleX' | 'scaleY' | 'rotation',
      val: number,
    ) => {
      if (getKeyframeTrack(c, prop).length > 0) {
        upsertKeyframe(c, prop, dragLocalT, val);
      } else {
        c.transform = {
          x: c.transform?.x ?? 0,
          y: c.transform?.y ?? 0,
          scale: c.transform?.scale ?? 1,
          scaleX: c.transform?.scaleX ?? 1,
          scaleY: c.transform?.scaleY ?? 1,
          rotation: c.transform?.rotation ?? 0,
          [prop]: val,
        };
      }
    };

    const setCropProp = (
      c: Clip,
      prop: 'left' | 'right' | 'top' | 'bottom',
      kfKey: 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom',
      val: number,
    ) => {
      if (getKeyframeTrack(c, kfKey).length > 0) {
        upsertKeyframe(c, kfKey, dragLocalT, val);
      } else {
        c.crop = {
          left: c.crop?.left ?? 0,
          right: c.crop?.right ?? 0,
          top: c.crop?.top ?? 0,
          bottom: c.crop?.bottom ?? 0,
          [prop]: val,
        };
      }
    };

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / Math.max(1, rect.width);
      const dy = (ev.clientY - startY) / Math.max(1, rect.height);

      if (action === 'move') {
        const nx = Math.max(-1.5, Math.min(1.5, initTr.x + dx));
        const ny = Math.max(-1.5, Math.min(1.5, initTr.y + dy));
        recordOnceAndMutate((c) => {
          setTrProp(c, 'x', nx);
          setTrProp(c, 'y', ny);
        });
        setDragHud(`X: ${Math.round(nx * project.width)} px   Y: ${Math.round(ny * project.height)} px`);
      } else if (action === 'scale') {
        const curDist = Math.max(10, Math.hypot(ev.clientX - centerPxX, ev.clientY - centerPxY));
        const factor = curDist / startDist;
        const nextScale = Math.max(0.1, Math.min(4.0, initTr.scale * factor));
        recordOnceAndMutate((c) => {
          setTrProp(c, 'scale', nextScale);
        });
        setDragHud(`Escala: ${Math.round(nextScale * 100)}%`);
      } else if (action === 'rotate') {
        const curAngle = Math.atan2(ev.clientY - centerPxY, ev.clientX - centerPxX);
        let deg = initTr.rotation + ((curAngle - startAngle) * 180) / Math.PI;
        if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
        recordOnceAndMutate((c) => {
          setTrProp(c, 'rotation', deg);
        });
        setDragHud(`Rotación: ${Math.round(deg)}°`);
      } else if (action === 'distort-x') {
        const nextSX = Math.max(0.2, Math.min(3.0, initTr.scaleX + dx * 2 * signX));
        recordOnceAndMutate((c) => {
          setTrProp(c, 'scaleX', nextSX);
        });
        setDragHud(`Anchura: ${Math.round(nextSX * 100)}%`);
      } else if (action === 'distort-y') {
        const nextSY = Math.max(0.2, Math.min(3.0, initTr.scaleY + dy * 2 * signY));
        recordOnceAndMutate((c) => {
          setTrProp(c, 'scaleY', nextSY);
        });
        setDragHud(`Altura: ${Math.round(nextSY * 100)}%`);
      } else if (action === 'distort-xy') {
        const nextSX = Math.max(0.2, Math.min(3.0, initTr.scaleX + dx * 2 * signX));
        const nextSY = Math.max(0.2, Math.min(3.0, initTr.scaleY + dy * 2 * signY));
        recordOnceAndMutate((c) => {
          setTrProp(c, 'scaleX', nextSX);
          setTrProp(c, 'scaleY', nextSY);
        });
        setDragHud(`Ancho: ${Math.round(nextSX * 100)}%  Alto: ${Math.round(nextSY * 100)}%`);
      } else if (action === 'crop-left') {
        const nextL = Math.max(0, Math.min(0.45, initCrop.left + dx));
        recordOnceAndMutate((c) => {
          setCropProp(c, 'left', 'cropLeft', nextL);
        });
        setDragHud(`Recorte izq.: ${Math.round(nextL * 100)}%`);
      } else if (action === 'crop-right') {
        const nextR = Math.max(0, Math.min(0.45, initCrop.right - dx));
        recordOnceAndMutate((c) => {
          setCropProp(c, 'right', 'cropRight', nextR);
        });
        setDragHud(`Recorte der.: ${Math.round(nextR * 100)}%`);
      } else if (action === 'crop-top') {
        const nextT = Math.max(0, Math.min(0.45, initCrop.top + dy));
        recordOnceAndMutate((c) => {
          setCropProp(c, 'top', 'cropTop', nextT);
        });
        setDragHud(`Recorte sup.: ${Math.round(nextT * 100)}%`);
      } else if (action === 'crop-bottom') {
        const nextB = Math.max(0, Math.min(0.45, initCrop.bottom - dy));
        recordOnceAndMutate((c) => {
          setCropProp(c, 'bottom', 'cropBottom', nextB);
        });
        setDragHud(`Recorte inf.: ${Math.round(nextB * 100)}%`);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setDragHud(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Enhancement actions
  const applyColorPreset = (
    preset: string,
    brightness: number,
    contrast: number,
    saturation: number,
    hue = 0,
    autoEnhanced = false,
  ) => {
    if (!targetClip) {
      onToast('Coloca el cabezal sobre un clip para aplicar mejoras');
      return;
    }
    onUpdateClip(
      targetClip.id,
      (c) => {
        c.color = { brightness, contrast, saturation, hue, autoEnhanced, preset };
      },
      true,
    );
    onToast(`Ajuste de color aplicado: ${preset}`);
    setOpenMenu(null);
  };

  const toggleAutoBalanceColor = () => {
    if (!targetClip) {
      onToast('Coloca el cabezal sobre un clip para equilibrar color');
      return;
    }
    const already = Boolean(targetClip.color?.autoEnhanced);
    if (already) {
      onUpdateClip(
        targetClip.id,
        (c) => {
          c.color = undefined;
        },
        true,
      );
      onToast('Equilibrio automático de color desactivado');
    } else {
      applyColorPreset('Equilibrado automático', 104, 112, 114, 0, true);
    }
  };

  const matchPreviousClipColor = () => {
    if (!targetClip) return;
    const idx = project.primary.findIndex((c) => c.id === targetClip.id);
    const prev = idx > 0 ? project.primary[idx - 1] : undefined;
    if (!prev?.color) {
      onToast('El clip anterior no tiene ajustes de color que igualar');
      setOpenMenu(null);
      return;
    }
    onUpdateClip(
      targetClip.id,
      (c) => {
        c.color = { ...prev.color! };
      },
      true,
    );
    onToast(`Color igualado con "${prev.name}"`);
    setOpenMenu(null);
  };

  const autoEnhanceAudio = () => {
    if (!targetClip) return;
    onUpdateClip(
      targetClip.id,
      (c) => {
        c.muted = false;
        c.volume = 1.0;
        c.fadeIn = Math.max(c.fadeIn, 0.05);
        c.fadeOut = Math.max(c.fadeOut, 0.05);
      },
      true,
    );
    onToast(`Audio optimizado en "${targetClip.name}"`);
    setOpenMenu(null);
  };

  const resetClipTransformAndCrop = () => {
    if (!targetClip) return;
    onUpdateClip(
      targetClip.id,
      (c) => {
        c.transform = undefined;
        c.crop = undefined;
      },
      true,
    );
    onToast('Transformación y recorte restablecidos');
    setOpenMenu(null);
  };

  const applyCoverFillFrame = () => {
    if (!targetClip) {
      onToast('Coloca el cabezal sobre un clip para rellenar el encuadre');
      return;
    }
    let sw = project.width;
    let sh = project.height;
    if (targetClip.kind.type === 'media') {
      const m = mediaMap.get(targetClip.kind.mediaId);
      if (m && m.width > 0 && m.height > 0) {
        sw = m.width;
        sh = m.height;
      }
    }
    const coverScale = computeClipCoverScale(sw, sh, project.width, project.height);
    onUpdateClip(
      targetClip.id,
      (c) => {
        c.transform = {
          x: c.transform?.x ?? 0,
          y: c.transform?.y ?? 0,
          scale: coverScale,
          scaleX: 1,
          scaleY: 1,
          rotation: c.transform?.rotation ?? 0,
        };
      },
      true,
    );
    onToast(`Encuadre rellenado (${Math.round(coverScale * 100)}%)`);
  };

  const resetToContainFrame = () => {
    if (!targetClip) return;
    onUpdateClip(
      targetClip.id,
      (c) => {
        c.transform = {
          x: 0,
          y: 0,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
        };
      },
      true,
    );
    onToast('Encuadre restablecido al 100%');
  };

  const localT = targetClip ? Math.max(0, Math.min(targetClip.dur, playhead - targetClip.start)) : 0;
  const evalColor = targetClip ? evaluateClipColor(targetClip, localT) : undefined;
  const evalTr = targetClip
    ? evaluateClipTransform(targetClip, localT)
    : { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0 };
  const evalCr = targetClip ? evaluateClipCrop(targetClip, localT) : { left: 0, right: 0, top: 0, bottom: 0 };
  const hasKeyframes = targetClip ? getAllClipKeyframeTimes(targetClip).length > 0 : false;

  const hasEnhancement = Boolean(
    targetClip?.color?.autoEnhanced ||
      (evalColor &&
        (Math.abs(evalColor.brightness - 100) > 0.5 ||
          Math.abs(evalColor.contrast - 100) > 0.5 ||
          Math.abs(evalColor.saturation - 100) > 0.5 ||
          Math.abs(evalColor.hue ?? 0) > 0.5)),
  );
  const hasRetime = Boolean(
    targetClip && ((targetClip.speed && Math.abs(targetClip.speed - 1) > 1e-3) || targetClip.reversed),
  );
  const hasTransform = Boolean(
    targetClip?.kenBurns?.enabled ||
      Math.abs(evalTr.x) > 1e-4 ||
      Math.abs(evalTr.y) > 1e-4 ||
      Math.abs(evalTr.scale - 1) > 1e-4 ||
      Math.abs((evalTr.scaleX ?? 1) - 1) > 1e-4 ||
      Math.abs((evalTr.scaleY ?? 1) - 1) > 1e-4 ||
      Math.abs(evalTr.rotation) > 1e-3,
  );
  const hasCrop = Boolean(
    evalCr.left > 1e-4 || evalCr.right > 1e-4 || evalCr.top > 1e-4 || evalCr.bottom > 1e-4,
  );

  // Onscreen box geometry (evaluated at current playhead including Ken Burns & keyframes)
  const tr = evalTr;
  const cr = evalCr;

  const levelToDb = (level: number) =>
    level <= 1e-4 ? -60 : Math.max(-60, Math.min(0, 20 * Math.log10(level)));

  const peakDb = Math.round(Math.max(levelToDb(vuLevels[0]), levelToDb(vuLevels[1])));

  const renderVuBar = (level: number, chLabel: 'L' | 'R') => {
    const db = levelToDb(level);
    // Map -48 dB .. 0 dB onto 0..100% height
    const pct = level <= 1e-4 ? 0 : Math.max(4, Math.min(100, Math.round(((db + 48) / 48) * 100)));
    return (
      <div
        title={`${chLabel}: ${db <= -59 ? '-∞' : db.toFixed(1)} dB`}
        className="w-[5px] h-[20px] rounded-[1px] overflow-hidden flex flex-col justify-end relative"
        style={{ backgroundColor: '#24242a', border: '1px solid #16161a' }}
      >
        <div
          className="w-full transition-all duration-75"
          style={{
            height: `${pct}%`,
            background: 'linear-gradient(to top, #30d158 0%, #30d158 68%, #ffd60a 84%, #ff453a 100%)',
          }}
        />
      </div>
    );
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col select-none'
          : 'flex-1 min-w-[240px] h-full flex flex-col select-none'
      }
      style={{ backgroundColor: THEME.VIEWER_BG }}
    >
      {/* Header */}
      <div
        className="h-[26px] shrink-0 flex items-center justify-between px-2.5 border-b"
        style={{ backgroundColor: THEME.HEADER, borderColor: THEME.BORDER }}
      >
        <div className="flex items-center gap-2">
          <span className="text-[11.5px]" style={{ color: THEME.TEXT_DIM }}>
            Visor
          </span>
          {targetClip &&
            (hasTransform || hasCrop || hasEnhancement || hasRetime || hasKeyframes || targetClip.holdFrame) && (
            <span
              className="text-[10px] px-1.5 rounded"
              style={{
                backgroundColor: THEME.SURFACE,
                color: targetClip.holdFrame ? THEME.ACCENT : THEME.TEXT_FAINT,
              }}
            >
              {targetClip.holdFrame ? '❄ ' : ''}
              {hasKeyframes ? '◆ ' : ''}
              {targetClip.name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {overlayTool !== 'None' && (
            <button
              type="button"
              onClick={() => setOverlayTool('None')}
              className="px-2 py-0.5 rounded-[3px] text-[10.5px] font-medium text-white cursor-default"
              style={{ backgroundColor: THEME.ACCENT_DIM }}
            >
              Listo ({overlayTool === 'Transform' ? 'Transformar' : overlayTool === 'Crop' ? 'Recortar' : 'Distorsionar'})
            </button>
          )}
          {onToggleReframeGuides && (
            <button
              type="button"
              title="Guías de encuadre y regla de tercios (no se exportan)"
              onClick={() => onToggleReframeGuides(!project.reframeGuides)}
              className="h-[19px] px-1.5 rounded-[3px] border text-[10px] cursor-default"
              style={{
                backgroundColor: project.reframeGuides ? THEME.ACCENT_DIM : THEME.SURFACE,
                borderColor: project.reframeGuides ? THEME.ACCENT : THEME.SURFACE_BORDER,
                color: project.reframeGuides ? '#ffffff' : THEME.TEXT_DIM,
              }}
            >
              Guías: {project.reframeGuides ? 'On' : 'Off'}
            </button>
          )}
          {onChangeSafeZone && (
            <select
              value={safeZone}
              title="Guías de zona segura en el visor (no se exportan)"
              onChange={(e) => onChangeSafeZone(e.target.value as SafeZoneGuide)}
              className="h-[19px] px-1.5 rounded-[3px] border text-[10px] outline-none"
              style={{
                backgroundColor: safeZone !== 'none' ? THEME.ACCENT_DIM : THEME.SURFACE,
                borderColor: safeZone !== 'none' ? THEME.ACCENT : THEME.SURFACE_BORDER,
                color: safeZone !== 'none' ? '#ffffff' : THEME.TEXT_DIM,
              }}
            >
              <option value="none">Zonas: Off</option>
              <option value="instagram-reels">Zona IG Reels</option>
              <option value="tiktok">Zona TikTok</option>
              <option value="youtube">Zona YouTube</option>
            </select>
          )}
          <span className="text-[11px] font-mono" style={{ color: THEME.TEXT_FAINT, fontVariantNumeric: 'tabular-nums' }}>
            {timecode(dur, project.fps)}
          </span>
        </div>
      </div>

      {/* Picture stage */}
      <div
        ref={containerRef}
        className="flex-1 min-h-0 flex items-center justify-center p-2 overflow-hidden relative"
        style={{ backgroundColor: THEME.VIEWER_BG }}
      >
        <div
          ref={stageRef}
          onDragOver={(e) => {
            if (!activePlaceholder) return;
            const hasMedia =
              e.dataTransfer.types.includes('application/x-fdpro-media-id') ||
              e.dataTransfer.types.includes('Files');
            if (!hasMedia) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            if (!viewerDragOver) setViewerDragOver(true);
          }}
          onDragLeave={(e) => {
            const rel = e.relatedTarget as Node | null;
            if (!rel || !stageRef.current?.contains(rel)) {
              setViewerDragOver(false);
            }
          }}
          onDrop={(e) => {
            setViewerDragOver(false);
            if (!activePlaceholder) return;
            const rawId =
              e.dataTransfer.getData('application/x-fdpro-media-id') ||
              e.dataTransfer.getData('text/plain');
            const parsedId = rawId ? Number(rawId) : NaN;
            if (Number.isFinite(parsedId) && parsedId > 0 && onReplacePlaceholderWithMedia) {
              e.preventDefault();
              onReplacePlaceholderWithMedia(activePlaceholder.id, parsedId);
              return;
            }
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onReplacePlaceholderWithFiles) {
              e.preventDefault();
              onReplacePlaceholderWithFiles(activePlaceholder.id, Array.from(e.dataTransfer.files));
            }
          }}
          className="relative max-w-full max-h-full flex items-center justify-center overflow-hidden border"
          style={{
            aspectRatio: `${project.width} / ${Math.max(1, project.height)}`,
            borderColor: viewerDragOver ? '#4da3ff' : '#2a2a30',
          }}
        >
          <canvas
            ref={canvasRef}
            width={pw}
            height={ph}
            className="w-full h-full block"
          />

          {/* Reframe / Rule of Thirds & Opposite-Aspect Crop Guides */}
          {project.reframeGuides && (
            <div className="absolute inset-0 pointer-events-none z-10">
              {/* Rule of thirds */}
              <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/20" />
              <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/20" />
              <div className="absolute left-0 right-0 top-1/3 h-px bg-white/20" />
              <div className="absolute left-0 right-0 top-2/3 h-px bg-white/20" />

              {/* Center crosshair */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5">
                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-sky-300/60" />
                <div className="absolute top-1/2 left-0 right-0 h-px bg-sky-300/60" />
              </div>

              {/* Opposite-aspect reference frame (9:16 crop inside 16:9 or 16:9 crop inside 9:16) */}
              {project.width >= project.height ? (
                <div
                  className="absolute top-0 bottom-0 border-x-2 border-dashed border-sky-400/75 bg-sky-500/[0.03]"
                  style={{
                    left: `${((1 - (9 / 16) / (project.width / Math.max(1, project.height))) * 50).toFixed(2)}%`,
                    right: `${((1 - (9 / 16) / (project.width / Math.max(1, project.height))) * 50).toFixed(2)}%`,
                  }}
                >
                  <span className="absolute top-1.5 left-1.5 text-[9px] font-mono text-sky-200 bg-black/70 px-1 rounded">
                    RECORTE 9:16
                  </span>
                </div>
              ) : (
                <div
                  className="absolute left-0 right-0 border-y-2 border-dashed border-sky-400/75 bg-sky-500/[0.03]"
                  style={{
                    top: `${((1 - (project.width / Math.max(1, project.height)) / (16 / 9)) * 50).toFixed(2)}%`,
                    bottom: `${((1 - (project.width / Math.max(1, project.height)) / (16 / 9)) * 50).toFixed(2)}%`,
                  }}
                >
                  <span className="absolute top-1.5 left-1.5 text-[9px] font-mono text-sky-200 bg-black/70 px-1 rounded">
                    RECORTE 16:9
                  </span>
                </div>
              )}

              {/* Quick Fill / Fit HUD */}
              <div className="pointer-events-auto absolute top-2 right-2 flex items-center gap-1 bg-black/75 border border-white/15 rounded-[5px] p-1 shadow-lg">
                <button
                  type="button"
                  disabled={!targetClip}
                  onClick={applyCoverFillFrame}
                  title="Escalar el clip activo para llenar todo el encuadre sin bandas negras"
                  className="px-2 py-0.5 rounded-[3px] text-[10px] font-medium bg-[#2d63c8] text-white disabled:opacity-40 cursor-default hover:brightness-110"
                >
                  Rellenar encuadre
                </button>
                <button
                  type="button"
                  disabled={!targetClip}
                  onClick={resetToContainFrame}
                  className="px-2 py-0.5 rounded-[3px] text-[10px] bg-[#2a2a33] text-[#e6e6ee] disabled:opacity-40 cursor-default hover:bg-[#363642]"
                >
                  Encajar 100%
                </button>
                {onToggleReframeGuides && (
                  <button
                    type="button"
                    onClick={() => onToggleReframeGuides(false)}
                    title="Ocultar guías de reencuadre"
                    className="px-1.5 py-0.5 rounded-[3px] text-[10px] text-[#a6a6b2] hover:text-white cursor-default"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Non-destructive Social / Broadcast Safe-Zone Guides */}
          {safeZone !== 'none' && (
            <div className="absolute inset-0 pointer-events-none z-10">
              {safeZone === 'instagram-reels' && (
                <>
                  {/* Top & Bottom IG Reels UI masks */}
                  <div className="absolute top-0 left-0 right-0 h-[12%] bg-rose-500/10 border-b border-dashed border-rose-400/50" />
                  <div className="absolute bottom-0 left-0 right-0 h-[23%] bg-rose-500/12 border-t border-dashed border-rose-400/55" />
                  {/* Right IG Reels buttons column */}
                  <div className="absolute top-[40%] bottom-[23%] right-0 w-[16%] bg-rose-500/12 border-l border-dashed border-rose-400/55" />
                  {/* Inner Safe Content Area */}
                  <div
                    className="absolute border border-dashed border-emerald-400/75"
                    style={{ left: '5%', right: '17%', top: '13%', bottom: '24%' }}
                  >
                    <span className="absolute top-1 left-1.5 text-[9px] font-mono tracking-wide text-emerald-300 bg-black/65 px-1 rounded">
                      ZONA SEGURA IG REELS
                    </span>
                  </div>
                </>
              )}

              {safeZone === 'tiktok' && (
                <>
                  {/* Top For You bar */}
                  <div className="absolute top-0 left-0 right-0 h-[11%] bg-cyan-500/10 border-b border-dashed border-cyan-400/50" />
                  {/* Right interaction buttons */}
                  <div className="absolute top-[38%] bottom-[23%] right-0 w-[17%] bg-pink-500/12 border-l border-dashed border-pink-400/55" />
                  {/* Bottom caption + audio + nav bar */}
                  <div className="absolute bottom-0 left-0 right-0 h-[23%] bg-pink-500/12 border-t border-dashed border-pink-400/55" />
                  {/* Safe Text Frame */}
                  <div
                    className="absolute border border-dashed border-teal-300/75"
                    style={{ left: '5%', right: '18%', top: '12%', bottom: '24%' }}
                  >
                    <span className="absolute top-1 left-1.5 text-[9px] font-mono tracking-wide text-teal-200 bg-black/65 px-1 rounded">
                      ZONA SEGURA TIKTOK
                    </span>
                  </div>
                </>
              )}

              {safeZone === 'youtube' && (
                <>
                  {/* 5% Action Safe & 10% Title Safe */}
                  <div
                    className="absolute border border-dashed border-white/25"
                    style={{ left: '5%', right: '5%', top: '5%', bottom: '10%' }}
                  />
                  <div
                    className="absolute border border-dashed border-amber-300/60"
                    style={{ left: '8%', right: '8%', top: '8%', bottom: '14%' }}
                  >
                    <span className="absolute top-1 left-1.5 text-[9px] font-mono tracking-wide text-amber-200 bg-black/65 px-1 rounded">
                      MARGEN SEGURO YOUTUBE
                    </span>
                  </div>
                  {/* Bottom player controls bar guard */}
                  <div className="absolute bottom-0 left-0 right-0 h-[10%] bg-red-500/10 border-t border-dashed border-red-400/45" />
                </>
              )}
            </div>
          )}

          {/* Drag-and-drop onto placeholder feedback */}
          {viewerDragOver && activePlaceholder && (
            <div className="absolute inset-0 pointer-events-none z-20 bg-[#1c4b82]/35 border-2 border-dashed border-[#6db3ff] flex items-center justify-center">
              <div className="px-3 py-1.5 rounded-[6px] bg-black/85 border border-[#6db3ff] text-[12px] text-white font-medium shadow-lg">
                Soltar para reemplazar: {activePlaceholder.name}
              </div>
            </div>
          )}

          {/* Interactive Onscreen Final Cut Pro Transform / Crop / Distort Controls */}
          {overlayTool !== 'None' && targetClip && (
            <div className="absolute inset-0 pointer-events-none">
              {dragHud && (
                <div
                  className="absolute top-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded bg-black/80 border border-[#3d8bf0]/60 text-[11px] font-mono text-white z-20"
                >
                  {dragHud}
                </div>
              )}

              {(overlayTool === 'Transform' || overlayTool === 'Distort') && (
                <div
                  className="absolute inset-0 pointer-events-auto cursor-move"
                  onPointerDown={(e) => startOverlayDrag(e, 'move')}
                  style={{
                    transform: `translate(${tr.x * 100}%, ${tr.y * 100}%) rotate(${tr.rotation}deg) scale(${tr.scale * (tr.scaleX ?? 1)}, ${tr.scale * (tr.scaleY ?? 1)})`,
                    transformOrigin: 'center center',
                    border: '1.5px solid #4da3ff',
                    boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.45)',
                  }}
                >
                  {/* Center crosshair */}
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none">
                    <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#4da3ff]/80" />
                    <div className="absolute top-1/2 left-0 right-0 h-px bg-[#4da3ff]/80" />
                    <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-[#4da3ff] bg-black/50" />
                  </div>

                  {/* Top rotation handle for Transform */}
                  {overlayTool === 'Transform' && (
                    <div
                      onPointerDown={(e) => startOverlayDrag(e, 'rotate')}
                      title="Arrastra para rotar"
                      className="absolute left-1/2 -top-7 -translate-x-1/2 flex flex-col items-center cursor-grab"
                    >
                      <div className="w-3.5 h-3.5 rounded-full bg-white border-2 border-[#2d63c8] shadow" />
                      <div className="w-[1.5px] h-3.5 bg-[#4da3ff]" />
                    </div>
                  )}

                  {/* Corner handles */}
                  {(
                    [
                      ['-top-1.5 -left-1.5 cursor-nwse-resize', -1, -1],
                      ['-top-1.5 -right-1.5 cursor-nesw-resize', 1, -1],
                      ['-bottom-1.5 -left-1.5 cursor-nesw-resize', -1, 1],
                      ['-bottom-1.5 -right-1.5 cursor-nwse-resize', 1, 1],
                    ] as const
                  ).map(([cls, sx, sy], i) => (
                    <div
                      key={i}
                      onPointerDown={(e) =>
                        startOverlayDrag(
                          e,
                          overlayTool === 'Distort' ? 'distort-xy' : 'scale',
                          sx,
                          sy,
                        )
                      }
                      className={`absolute ${cls} w-3 h-3 rounded-full bg-white border-2 border-[#2d63c8] shadow`}
                    />
                  ))}

                  {/* Side handles for Distort */}
                  {overlayTool === 'Distort' && (
                    <>
                      <div
                        onPointerDown={(e) => startOverlayDrag(e, 'distort-x', -1, 0)}
                        className="absolute left-[-5px] top-1/2 -translate-y-1/2 w-2.5 h-4 rounded-sm bg-white border border-[#2d63c8] cursor-ew-resize"
                      />
                      <div
                        onPointerDown={(e) => startOverlayDrag(e, 'distort-x', 1, 0)}
                        className="absolute right-[-5px] top-1/2 -translate-y-1/2 w-2.5 h-4 rounded-sm bg-white border border-[#2d63c8] cursor-ew-resize"
                      />
                      <div
                        onPointerDown={(e) => startOverlayDrag(e, 'distort-y', 0, -1)}
                        className="absolute top-[-5px] left-1/2 -translate-x-1/2 w-4 h-2.5 rounded-sm bg-white border border-[#2d63c8] cursor-ns-resize"
                      />
                      <div
                        onPointerDown={(e) => startOverlayDrag(e, 'distort-y', 0, 1)}
                        className="absolute bottom-[-5px] left-1/2 -translate-x-1/2 w-4 h-2.5 rounded-sm bg-white border border-[#2d63c8] cursor-ns-resize"
                      />
                    </>
                  )}
                </div>
              )}

              {overlayTool === 'Crop' && (
                <div
                  className="absolute pointer-events-none"
                  style={{
                    left: `${cr.left * 100}%`,
                    right: `${cr.right * 100}%`,
                    top: `${cr.top * 100}%`,
                    bottom: `${cr.bottom * 100}%`,
                    border: '2px solid #4da3ff',
                    boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)',
                  }}
                >
                  <div
                    onPointerDown={(e) => startOverlayDrag(e, 'crop-left')}
                    title="Recortar izquierda"
                    className="pointer-events-auto absolute left-[-5px] top-1/2 -translate-y-1/2 w-2.5 h-8 rounded-full bg-white border border-[#2d63c8] cursor-ew-resize"
                  />
                  <div
                    onPointerDown={(e) => startOverlayDrag(e, 'crop-right')}
                    title="Recortar derecha"
                    className="pointer-events-auto absolute right-[-5px] top-1/2 -translate-y-1/2 w-2.5 h-8 rounded-full bg-white border border-[#2d63c8] cursor-ew-resize"
                  />
                  <div
                    onPointerDown={(e) => startOverlayDrag(e, 'crop-top')}
                    title="Recortar arriba"
                    className="pointer-events-auto absolute top-[-5px] left-1/2 -translate-x-1/2 w-8 h-2.5 rounded-full bg-white border border-[#2d63c8] cursor-ns-resize"
                  />
                  <div
                    onPointerDown={(e) => startOverlayDrag(e, 'crop-bottom')}
                    title="Recortar abajo"
                    className="pointer-events-auto absolute bottom-[-5px] left-1/2 -translate-x-1/2 w-8 h-2.5 rounded-full bg-white border border-[#2d63c8] cursor-ns-resize"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Final Cut Pro style bottom transport & tool strip */}
      <div
        ref={popoverRootRef}
        className="h-[34px] shrink-0 flex items-center justify-between px-2.5 border-t relative"
        style={{ backgroundColor: THEME.PANEL_ALT, borderColor: THEME.BORDER }}
      >
        {/* Left: Transform/Crop/Distort, Enhancements Wand, Speed/Retime */}
        <div className="flex items-center gap-1.5 relative">
          {/* 1. Transform / Crop / Distort split control */}
          <div className="flex items-center">
            <button
              type="button"
              title="Transformar / Recortar / Distorsionar en pantalla"
              onClick={() => {
                setOpenMenu(null);
                setOverlayTool((cur) => (cur === 'None' ? lastActiveTool : 'None'));
              }}
              className="h-[24px] px-1.5 rounded-l-[4px] flex items-center justify-center hover:bg-[var(--t-surface-hover)] cursor-default"
              style={{
                color:
                  overlayTool !== 'None' || hasTransform || hasCrop
                    ? THEME.ACCENT
                    : THEME.TEXT,
              }}
            >
              <TransformBoxIcon mode={overlayTool !== 'None' ? overlayTool : lastActiveTool} />
            </button>
            <button
              type="button"
              title="Opciones de transformación y recorte"
              onClick={() => setOpenMenu((m) => (m === 'transform' ? null : 'transform'))}
              className="h-[24px] px-0.5 rounded-r-[4px] flex items-center justify-center hover:bg-[var(--t-surface-hover)] cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              <ChevronDown />
            </button>
          </div>

          {/* 2. Enhancements / Color & Audio Auto-Enhance split control */}
          <div className="flex items-center">
            <button
              type="button"
              title="Equilibrar color automáticamente"
              onClick={() => {
                setOpenMenu(null);
                toggleAutoBalanceColor();
              }}
              className="h-[24px] px-1.5 rounded-l-[4px] flex items-center justify-center hover:bg-[var(--t-surface-hover)] cursor-default"
              style={{ color: hasEnhancement ? THEME.ACCENT : THEME.TEXT }}
            >
              <MagicWandIcon />
            </button>
            <button
              type="button"
              title="Mejoras de color y audio"
              onClick={() => setOpenMenu((m) => (m === 'enhance' ? null : 'enhance'))}
              className="h-[24px] px-0.5 rounded-r-[4px] flex items-center justify-center hover:bg-[var(--t-surface-hover)] cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              <ChevronDown />
            </button>
          </div>

          {/* 3. Retime / Speed dial split control */}
          <div className="flex items-center">
            <button
              type="button"
              title="Cambiar velocidad / Retiempo"
              onClick={() => setOpenMenu((m) => (m === 'speed' ? null : 'speed'))}
              className="h-[24px] px-1.5 rounded-l-[4px] flex items-center justify-center hover:bg-[var(--t-surface-hover)] cursor-default"
              style={{ color: hasRetime ? THEME.ACCENT : THEME.TEXT }}
            >
              <SpeedDialIcon />
            </button>
            <button
              type="button"
              title="Opciones de velocidad"
              onClick={() => setOpenMenu((m) => (m === 'speed' ? null : 'speed'))}
              className="h-[24px] px-0.5 rounded-r-[4px] flex items-center justify-center hover:bg-[var(--t-surface-hover)] cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              <ChevronDown />
            </button>
          </div>

          {onHoldFrame && (
            <button
              type="button"
              title="Congelar fotograma actual (Shift+H)"
              onClick={() => {
                setOpenMenu(null);
                onHoldFrame();
              }}
              className="h-[24px] px-1.5 rounded-[4px] flex items-center gap-1 hover:bg-[var(--t-surface-hover)] text-[11px] cursor-default"
              style={{ color: targetClip?.holdFrame ? THEME.ACCENT : THEME.TEXT }}
            >
              <span>❄</span>
              <span className="hidden lg:inline text-[10.5px]">Congelar</span>
            </button>
          )}

          {/* Dropdown 1: Transform / Crop / Distort */}
          {openMenu === 'transform' && (
            <div
              className="absolute bottom-[34px] left-0 w-[210px] p-1 rounded-[7px] border shadow-2xl z-40"
              style={{ backgroundColor: THEME.MENU_BG, borderColor: THEME.MENU_BORDER }}
            >
              {(
                [
                  ['Transform', 'Transformar', 'Shift+T'],
                  ['Crop', 'Recortar', 'Shift+C'],
                  ['Distort', 'Distorsionar', 'Shift+D'],
                ] as const
              ).map(([mode, label, sc]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setLastActiveTool(mode);
                    setOverlayTool(mode);
                    setOpenMenu(null);
                  }}
                  className="w-full px-2.5 py-1 flex items-center justify-between text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white cursor-default"
                  style={{ color: THEME.TEXT }}
                >
                  <span>
                    {overlayTool === mode ? '✓ ' : '   '}
                    {label}
                  </span>
                  <span className="text-[10.5px] font-mono opacity-70">{sc}</span>
                </button>
              ))}
              <div className="my-1 h-px" style={{ backgroundColor: THEME.HAIRLINE }} />
              <button
                type="button"
                disabled={!targetClip || (!hasTransform && !hasCrop)}
                onClick={resetClipTransformAndCrop}
                className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white disabled:opacity-40 cursor-default"
                style={{ color: THEME.TEXT }}
              >
                Restablecer ajustes
              </button>
              {overlayTool !== 'None' && (
                <button
                  type="button"
                  onClick={() => {
                    setOverlayTool('None');
                    setOpenMenu(null);
                  }}
                  className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white cursor-default"
                  style={{ color: THEME.TEXT }}
                >
                  Salir del modo en pantalla
                </button>
              )}
            </div>
          )}

          {/* Dropdown 2: Color & Audio Enhancements */}
          {openMenu === 'enhance' && (
            <div
              className="absolute bottom-[34px] left-[42px] w-[245px] p-1 rounded-[7px] border shadow-2xl z-40"
              style={{ backgroundColor: THEME.MENU_BG, borderColor: THEME.MENU_BORDER }}
            >
              <button
                type="button"
                onClick={() => {
                  toggleAutoBalanceColor();
                  setOpenMenu(null);
                }}
                className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white cursor-default"
                style={{ color: THEME.TEXT }}
              >
                {targetClip?.color?.autoEnhanced ? '✓ ' : '   '}Equilibrar color
              </button>
              <button
                type="button"
                onClick={matchPreviousClipColor}
                className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white cursor-default"
                style={{ color: THEME.TEXT }}
              >
                &nbsp;&nbsp;&nbsp;Igualar color al clip anterior
              </button>
              <button
                type="button"
                onClick={autoEnhanceAudio}
                className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white cursor-default"
                style={{ color: THEME.TEXT }}
              >
                &nbsp;&nbsp;&nbsp;Mejorar audio automáticamente
              </button>
              <div className="my-1 h-px" style={{ backgroundColor: '#3a3a42' }} />
              <div className="px-2.5 py-0.5 text-[10px]" style={{ color: THEME.TEXT_FAINT }}>
                Estilos rápidos de color
              </div>
              {(
                [
                  ['Normal (Original)', 100, 100, 100, 0],
                  ['Vívido', 103, 118, 132, 0],
                  ['Cinematográfico cálido', 98, 115, 108, -10],
                  ['Frío / Nocturno', 94, 114, 90, 16],
                  ['Blanco y negro', 102, 125, 0, 0],
                ] as const
              ).map(([label, br, co, sa, hu]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => applyColorPreset(label, br, co, sa, hu, false)}
                  className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white cursor-default"
                  style={{ color: THEME.TEXT }}
                >
                  {targetClip?.color?.preset === label ? '✓ ' : '   '}
                  {label}
                </button>
              ))}
              <div className="my-1 h-px" style={{ backgroundColor: '#3a3a42' }} />
              <button
                type="button"
                onClick={() => {
                  onOpenInspector();
                  setOpenMenu(null);
                }}
                className="w-full px-2.5 py-1 flex items-center justify-between text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white cursor-default"
                style={{ color: THEME.TEXT }}
              >
                <span>&nbsp;&nbsp;&nbsp;Mostrar Inspector de color</span>
                <span className="text-[10.5px] font-mono opacity-70">Ctrl+4</span>
              </button>
              <button
                type="button"
                disabled={!hasEnhancement}
                onClick={() => applyColorPreset('Original', 100, 100, 100, 0, false)}
                className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white disabled:opacity-40 cursor-default"
                style={{ color: THEME.TEXT }}
              >
                &nbsp;&nbsp;&nbsp;Restablecer corrección de color
              </button>
            </div>
          )}

          {/* Dropdown 3: Retime / Speed */}
          {openMenu === 'speed' && (
            <div
              className="absolute bottom-[34px] left-[84px] w-[225px] p-1 rounded-[7px] border shadow-2xl z-40"
              style={{ backgroundColor: THEME.MENU_BG, borderColor: THEME.MENU_BORDER }}
            >
              {(() => {
                const ids = targetClip ? [targetClip.id] : [];
                const spd = targetClip?.speed ?? 1;
                const rev = Boolean(targetClip?.reversed);
                return (
                  <>
                    <button
                      type="button"
                      disabled={ids.length === 0}
                      onClick={() => {
                        onSetSpeed(ids, 1);
                        setOpenMenu(null);
                      }}
                      className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white disabled:opacity-40 cursor-default"
                      style={{ color: THEME.TEXT }}
                    >
                      {Math.abs(spd - 1) < 0.01 && !rev ? '✓ ' : '   '}Normal (100%)
                    </button>
                    <div className="my-1 h-px" style={{ backgroundColor: '#3a3a42' }} />
                    {(
                      [
                        ['Lento (50%)', 0.5],
                        ['Lento (25%)', 0.25],
                        ['Lento (10%)', 0.1],
                        ['Rápido (2× · 200%)', 2],
                        ['Rápido (4× · 400%)', 4],
                        ['Rápido (8× · 800%)', 8],
                      ] as const
                    ).map(([label, val]) => (
                      <button
                        key={val}
                        type="button"
                        disabled={ids.length === 0}
                        onClick={() => {
                          onSetSpeed(ids, val);
                          setOpenMenu(null);
                        }}
                        className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white disabled:opacity-40 cursor-default"
                        style={{ color: THEME.TEXT }}
                      >
                        {Math.abs(spd - val) < 0.01 ? '✓ ' : '   '}
                        {label}
                      </button>
                    ))}
                    <div className="my-1 h-px" style={{ backgroundColor: '#3a3a42' }} />
                    <button
                      type="button"
                      disabled={ids.length === 0}
                      onClick={() => {
                        onOpenCustomSpeed(ids);
                        setOpenMenu(null);
                      }}
                      className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white disabled:opacity-40 cursor-default"
                      style={{ color: THEME.TEXT }}
                    >
                      &nbsp;&nbsp;&nbsp;Velocidad personalizada…
                    </button>
                    <button
                      type="button"
                      disabled={ids.length === 0}
                      onClick={() => {
                        onToggleReverse(ids);
                        setOpenMenu(null);
                      }}
                      className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white disabled:opacity-40 cursor-default"
                      style={{ color: THEME.TEXT }}
                    >
                      {rev ? '✓ ' : '   '}Invertir clip
                    </button>
                    {onHoldFrame && (
                      <button
                        type="button"
                        onClick={() => {
                          onHoldFrame();
                          setOpenMenu(null);
                        }}
                        className="w-full px-2.5 py-1 flex items-center justify-between text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white cursor-default"
                        style={{ color: THEME.TEXT }}
                      >
                        <span>&nbsp;&nbsp;&nbsp;❄ Congelar fotograma</span>
                        <span className="text-[10px] font-mono opacity-70">Shift+H</span>
                      </button>
                    )}
                    <div className="my-1 h-px" style={{ backgroundColor: '#3a3a42' }} />
                    <button
                      type="button"
                      disabled={ids.length === 0 || (!hasRetime)}
                      onClick={() => {
                        onResetSpeed(ids);
                        setOpenMenu(null);
                      }}
                      className="w-full px-2.5 py-1 text-left text-[12px] rounded-[4px] hover:bg-[#2d63c8] hover:text-white disabled:opacity-40 cursor-default"
                      style={{ color: THEME.TEXT }}
                    >
                      &nbsp;&nbsp;&nbsp;Restablecer velocidad
                    </button>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Center: Frame step + FCP Play + Timecode + Stereo VU Meters */}
        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-0.5 opacity-65 hover:opacity-100 transition-opacity">
            <button
              type="button"
              title="Ir al inicio (Inicio)"
              onClick={onGoStart}
              className="px-1 py-0.5 text-[11px] hover:text-white cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              ⏮
            </button>
            <button
              type="button"
              title="Corte anterior"
              onClick={() => onGotoEdit(false)}
              className="px-1 py-0.5 text-[10px] hover:text-white cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              ◀|
            </button>
            <button
              type="button"
              title="Retroceder 1 fotograma"
              onClick={() => onNudge(-1)}
              className="px-1 py-0.5 text-[10px] hover:text-white cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              ◀
            </button>
          </div>

          <button
            type="button"
            title="Reproducir / pausar (Espacio)"
            onClick={onTogglePlay}
            className="px-1.5 py-0.5 rounded hover:bg-[var(--t-surface-hover)] flex items-center justify-center cursor-default"
            style={{ color: playing ? THEME.ACCENT : THEME.TEXT }}
          >
            {playing ? (
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                <rect x="3" y="2" width="3" height="10" rx="0.5" />
                <rect x="8" y="2" width="3" height="10" rx="0.5" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
                <polygon points="3,2 12,7 3,12" />
              </svg>
            )}
          </button>

          {/* FCP tabular monospace timecode */}
          <span
            ref={timecodeSpanRef}
            className="text-[17px] font-mono tracking-[0.04em] leading-none"
            style={{ color: THEME.TEXT_DIM, fontVariantNumeric: 'tabular-nums' }}
          >
            {timecode(
              livePlayheadRef?.current ?? playhead,
              project.fps,
              project.startTimecodeSeconds ?? 0,
              Boolean(project.dropFrame),
            )}
          </span>

          {/* Two vertical Stereo VU Meter bars + dB readout */}
          <div
            className="flex items-center gap-[3px] ml-0.5 px-1 py-0.5 rounded-[3px] border"
            style={{ backgroundColor: THEME.INPUT, borderColor: THEME.SURFACE_BORDER }}
            title="Medidor estéreo de audio (dBFS L/R)"
          >
            {renderVuBar(vuLevels[0], 'L')}
            {renderVuBar(vuLevels[1], 'R')}
            <span
              className="text-[9px] font-mono ml-0.5 min-w-[28px] text-right"
              style={{
                color: peakDb >= -2 ? '#ff453a' : peakDb >= -8 ? '#ffd60a' : THEME.TEXT_FAINT,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {playing && peakDb > -58 ? `${peakDb}dB` : '-∞dB'}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-0.5 opacity-75 hover:opacity-100 transition-opacity ml-1">
            <button
              type="button"
              title="Avanzar 1 fotograma"
              onClick={() => onNudge(1)}
              className="px-1 py-0.5 text-[10px] hover:text-[var(--t-text)] cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              ▶
            </button>
            <button
              type="button"
              title="Siguiente corte"
              onClick={() => onGotoEdit(true)}
              className="px-1 py-0.5 text-[10px] hover:text-[var(--t-text)] cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              |▶
            </button>
            <button
              type="button"
              title="Ir al final (Fin)"
              onClick={onGoEnd}
              className="px-1 py-0.5 text-[11px] hover:text-[var(--t-text)] cursor-default"
              style={{ color: THEME.TEXT_DIM }}
            >
              ⏭
            </button>
          </div>
        </div>

        {/* Right: Speed rate selector + Fullscreen toggle */}
        <div className="flex items-center gap-2">
          <select
            value={Math.abs(playRate)}
            title="Velocidad de reproducción del visor"
            onChange={(e) => {
              const r = parseFloat(e.target.value);
              onChangeRate(playRate < 0 ? -r : r);
            }}
            className="h-[20px] px-1 rounded-[3px] border text-[10.5px] outline-none"
            style={{
              backgroundColor: THEME.SURFACE,
              borderColor: THEME.SURFACE_BORDER,
              color: THEME.TEXT_DIM,
            }}
          >
            {[0.25, 0.5, 1.0, 1.5, 2.0, 4.0, 8.0].map((r) => (
              <option key={r} value={r}>
                {r.toFixed(1)}×
              </option>
            ))}
          </select>

          <button
            type="button"
            title={isFullscreen ? 'Salir de pantalla completa (Esc)' : 'Visor a pantalla completa'}
            onClick={() => {
              setOpenMenu(null);
              setIsFullscreen((v) => !v);
            }}
            className="w-[24px] h-[24px] rounded-[4px] flex items-center justify-center hover:bg-[var(--t-surface-hover)] cursor-default"
            style={{ color: isFullscreen ? THEME.ACCENT : THEME.TEXT }}
          >
            <FullscreenArrowsIcon active={isFullscreen} />
          </button>
        </div>
      </div>
    </div>
  );
};
