import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  Download,
  Eye,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  SplitSquareHorizontal,
  Trash2,
  Upload,
  Wand2,
  Blend,
} from 'lucide-react';
import rawPackages from './data/packages.json';
import type {
  AppliedLayer,
  EffectPackage,
  PackageKind,
  TransitionConfig,
} from './types/effects';
import { ConcatShaderEngine } from './engine/shaderEngine';
import {
  BUILTIN_MEDIA,
  buildDefaultParams,
  renderProceduralCanvas,
} from './utils/sampleMedia';
import { ShaderCard } from './components/ShaderCard';
import { ParameterInspector } from './components/ParameterInspector';

const ALL_PACKAGES = (rawPackages as EffectPackage[]).sort((a, b) => a.order - b.order);

const ASPECT_OPTIONS = [
  { id: '16:9', label: '16:9', width: 960, height: 540 },
  { id: '9:16', label: '9:16', width: 540, height: 960 },
  { id: '1:1', label: '1:1', width: 720, height: 720 },
] as const;

type AspectId = (typeof ASPECT_OPTIONS)[number]['id'];

interface LoadedSource {
  id: string;
  label: string;
  element: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement;
  isVideo: boolean;
  objectUrl?: string;
}

function makeUid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export default function App() {
  const packagesById = useMemo(
    () => new Map<string, EffectPackage>(ALL_PACKAGES.map((p) => [p.id, p])),
    [],
  );

  // Active workbench tab: effect | filter | transition
  const [activeKind, setActiveKind] = useState<PackageKind>('effect');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');

  // Canvas & Aspect
  const [aspect, setAspect] = useState<AspectId>('16:9');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ConcatShaderEngine | null>(null);

  // Media Sources A (Clip A / Main) and B (Clip B for transitions)
  const [sourceAId, setSourceAId] = useState<string>('card-still');
  const [sourceBId, setSourceBId] = useState<string>('sunset');
  const [loadedA, setLoadedA] = useState<LoadedSource | null>(null);
  const [loadedB, setLoadedB] = useState<LoadedSource | null>(null);

  // Applied stack (Effects + Filters)
  const defaultEffect = useMemo(
    () => ALL_PACKAGES.find((p) => p.id === 'concat.chromatic-aberration') ?? ALL_PACKAGES.find((p) => p.kind === 'effect')!,
    [],
  );
  const defaultTransition = useMemo(
    () => ALL_PACKAGES.find((p) => p.id === 'concat.dissolve') ?? ALL_PACKAGES.find((p) => p.kind === 'transition')!,
    [],
  );

  const [layers, setLayers] = useState<AppliedLayer[]>(() => [
    {
      uid: makeUid(),
      packageId: defaultEffect.id,
      enabled: true,
      intensity: 100,
      params: buildDefaultParams(defaultEffect),
    },
  ]);
  const [selectedLayerUid, setSelectedLayerUid] = useState<string>(() => layers[0].uid);

  const [transition, setTransition] = useState<TransitionConfig>(() => ({
    packageId: defaultTransition.id,
    progress: 0.5,
    duration: 1.5,
    params: buildDefaultParams(defaultTransition),
  }));

  // Transport & compare
  const [isPlaying, setIsPlaying] = useState(true);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [compareSplit, setCompareSplit] = useState(0.5);
  const timeRef = useRef(0);
  const [displayTime, setDisplayTime] = useState(0);
  const [shaderErrors, setShaderErrors] = useState<string[]>([]);

  const fileInputARef = useRef<HTMLInputElement | null>(null);
  const fileInputBRef = useRef<HTMLInputElement | null>(null);

  const stageMode: 'stack' | 'transition' = activeKind === 'transition' ? 'transition' : 'stack';

  // Counts by kind
  const kindCounts = useMemo(() => {
    const counts = { effect: 0, filter: 0, transition: 0 };
    for (const p of ALL_PACKAGES) counts[p.kind]++;
    return counts;
  }, []);

  // Categories for activeKind
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of ALL_PACKAGES) {
      if (p.kind === activeKind && p.category) set.add(p.category);
    }
    return ['Todas', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [activeKind]);

  useEffect(() => {
    setSelectedCategory('Todas');
  }, [activeKind]);

  // Filtered package list
  const filteredPackages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_PACKAGES.filter((p) => {
      if (p.kind !== activeKind) return false;
      if (selectedCategory !== 'Todas' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [activeKind, selectedCategory, searchQuery]);

  // Load built-in media
  const loadBuiltin = useCallback((id: string, slot: 'a' | 'b') => {
    const item = BUILTIN_MEDIA.find((m) => m.id === id);
    if (!item) return;
    const setter = slot === 'a' ? setLoadedA : setLoadedB;
    if (item.kind === 'image' && item.url) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        setter({ id: item.id, label: item.label, element: img, isVideo: false });
      };
      img.src = item.url;
    } else {
      const canvas = renderProceduralCanvas(item.id, 1280, 720);
      setter({ id: item.id, label: item.label, element: canvas, isVideo: false });
    }
  }, []);

  useEffect(() => {
    loadBuiltin(sourceAId, 'a');
  }, [sourceAId, loadBuiltin]);

  useEffect(() => {
    loadBuiltin(sourceBId, 'b');
  }, [sourceBId, loadBuiltin]);

  // Handle user file upload (image or video)
  const handleFileUpload = (slot: 'a' | 'b', file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const setter = slot === 'a' ? setLoadedA : setLoadedB;
    if (file.type.startsWith('video/')) {
      const video = document.createElement('video');
      video.src = url;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.onloadeddata = () => {
        video.play().catch(() => {});
        setter((prev) => {
          if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
          return { id: `custom-${slot}`, label: file.name, element: video, isVideo: true, objectUrl: url };
        });
      };
    } else {
      const img = new Image();
      img.onload = () => {
        setter((prev) => {
          if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
          return { id: `custom-${slot}`, label: file.name, element: img, isVideo: false, objectUrl: url };
        });
      };
      img.src = url;
    }
  };

  // Initialize WebGL2 engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new ConcatShaderEngine(canvas);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Upload static textures whenever loadedA / loadedB updates
  useEffect(() => {
    if (loadedA && !loadedA.isVideo && engineRef.current) {
      engineRef.current.uploadSource('a', loadedA.element);
    }
  }, [loadedA]);

  useEffect(() => {
    if (loadedB && !loadedB.isVideo && engineRef.current) {
      engineRef.current.uploadSource('b', loadedB.element);
    }
  }, [loadedB]);

  // Render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let pingDir = 1;

    const aspectSpec = ASPECT_OPTIONS.find((a) => a.id === aspect) ?? ASPECT_OPTIONS[0];

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      if (isPlaying) {
        timeRef.current += dt;
        setDisplayTime(timeRef.current);

        if (stageMode === 'transition') {
          setTransition((prev) => {
            const speed = 1 / Math.max(0.3, prev.duration);
            let nextProg = prev.progress + pingDir * dt * speed;
            if (nextProg >= 1) {
              nextProg = 1;
              pingDir = -1;
            } else if (nextProg <= 0) {
              nextProg = 0;
              pingDir = 1;
            }
            return { ...prev, progress: nextProg };
          });
        }
      }

      const engine = engineRef.current;
      if (engine) {
        if (loadedA?.isVideo) {
          const v = loadedA.element as HTMLVideoElement;
          if (v.readyState >= 2) engine.uploadSource('a', v);
        }
        if (loadedB?.isVideo) {
          const v = loadedB.element as HTMLVideoElement;
          if (v.readyState >= 2) engine.uploadSource('b', v);
        }

        const res = engine.renderFrame({
          width: aspectSpec.width,
          height: aspectSpec.height,
          time: timeRef.current,
          mode: stageMode,
          layers,
          transition,
          packagesById,
          compareSplit,
          compareEnabled,
        });
        setShaderErrors((prev) => {
          if (prev.length === res.errors.length && prev.every((e, i) => e === res.errors[i])) {
            return prev;
          }
          return res.errors;
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [aspect, isPlaying, stageMode, layers, transition, packagesById, compareSplit, compareEnabled, loadedA, loadedB]);

  // Selection & Stack Actions
  const selectedLayer = useMemo(
    () => layers.find((l) => l.uid === selectedLayerUid) ?? layers[layers.length - 1] ?? null,
    [layers, selectedLayerUid],
  );

  const selectedLayerPackage = selectedLayer ? packagesById.get(selectedLayer.packageId) ?? null : null;
  const activeTransitionPackage = packagesById.get(transition.packageId) ?? defaultTransition;

  const handleSelectPackage = (pkg: EffectPackage) => {
    if (pkg.kind === 'transition') {
      setTransition((prev) => ({
        ...prev,
        packageId: pkg.id,
        params: buildDefaultParams(pkg),
      }));
      return;
    }

    const existing = layers.find((l) => l.packageId === pkg.id);
    if (existing) {
      setSelectedLayerUid(existing.uid);
      if (!existing.enabled) {
        setLayers((prev) => prev.map((l) => (l.uid === existing.uid ? { ...l, enabled: true } : l)));
      }
      return;
    }

    const newLayer: AppliedLayer = {
      uid: makeUid(),
      packageId: pkg.id,
      enabled: true,
      intensity: 100,
      params: buildDefaultParams(pkg),
    };
    setLayers((prev) => [...prev, newLayer]);
    setSelectedLayerUid(newLayer.uid);
  };

  const handleAddCopy = (pkg: EffectPackage) => {
    if (pkg.kind === 'transition') {
      handleSelectPackage(pkg);
      return;
    }
    const newLayer: AppliedLayer = {
      uid: makeUid(),
      packageId: pkg.id,
      enabled: true,
      intensity: 100,
      params: buildDefaultParams(pkg),
    };
    setLayers((prev) => [...prev, newLayer]);
    setSelectedLayerUid(newLayer.uid);
  };

  const moveLayer = (uid: string, delta: -1 | 1) => {
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.uid === uid);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeLayer = (uid: string) => {
    setLayers((prev) => prev.filter((l) => l.uid !== uid));
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `concat-${stageMode === 'transition' ? activeTransitionPackage.id : 'frame'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const appliedPackageIds = useMemo(() => new Set(layers.map((l) => l.packageId)), [layers]);

  const handleCanvasCompareDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!compareEnabled || stageMode !== 'stack') return;
    if (e.buttons !== 1 && e.type !== 'pointerdown') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    setCompareSplit(x);
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0E0E10] text-[#F5F5F7]">
      {/* Top Studio Header */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/8 bg-[#161619] px-4">
        <div className="flex items-center gap-3">
          <img src="/concat-mark.svg" alt="Concat" className="h-6 w-6 rounded" />
          <div className="flex items-baseline gap-2">
            <span className="text-[14px] font-bold tracking-tight text-[#F5F5F7]">Concat</span>
            <span className="text-[12px] font-medium text-[#A1A1A6]">
              Estudio de Efectos, Filtros y Transiciones
            </span>
          </div>
          <span className="hidden sm:inline-block rounded bg-[#26262B] px-2 py-0.5 text-[11px] font-medium text-[#CBF53F] tnum">
            {ALL_PACKAGES.length} módulos GPU
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Aspect Ratio Switcher */}
          <div className="flex items-center rounded-md border border-white/8 bg-[#1E1E22] p-0.5">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAspect(opt.id)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors tnum ${
                  aspect === opt.id
                    ? 'bg-[#CBF53F] text-[#15220A]'
                    : 'text-[#A1A1A6] hover:text-[#F5F5F7]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Source A Picker */}
          <div className="flex items-center gap-1 rounded-md border border-white/8 bg-[#1E1E22] px-2 py-1">
            <span className="text-[10.5px] font-semibold text-[#6E6E73]">A</span>
            <select
              value={loadedA?.id.startsWith('custom-') ? 'custom' : sourceAId}
              onChange={(e) => {
                if (e.target.value !== 'custom') setSourceAId(e.target.value);
              }}
              className="bg-transparent text-[11.5px] font-medium text-[#F5F5F7] outline-none cursor-pointer"
            >
              {BUILTIN_MEDIA.map((m) => (
                <option key={m.id} value={m.id} className="bg-[#161619] text-[#F5F5F7]">
                  {m.label}
                </option>
              ))}
              {loadedA?.id.startsWith('custom-') && (
                <option value="custom" className="bg-[#161619] text-[#F5F5F7]">
                  {loadedA.label}
                </option>
              )}
            </select>
            <button
              type="button"
              onClick={() => fileInputARef.current?.click()}
              title="Subir imagen o video para Clip A"
              className="ml-1 rounded p-0.5 text-[#A1A1A6] hover:bg-[#2B2B2E] hover:text-[#CBF53F]"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>
            <input
              ref={fileInputARef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => handleFileUpload('a', e.target.files?.[0])}
            />
          </div>

          {/* Source B Picker (shown in transition mode) */}
          {stageMode === 'transition' && (
            <div className="flex items-center gap-1 rounded-md border border-white/8 bg-[#1E1E22] px-2 py-1">
              <span className="text-[10.5px] font-semibold text-[#8FC23A]">B</span>
              <select
                value={loadedB?.id.startsWith('custom-') ? 'custom' : sourceBId}
                onChange={(e) => {
                  if (e.target.value !== 'custom') setSourceBId(e.target.value);
                }}
                className="bg-transparent text-[11.5px] font-medium text-[#F5F5F7] outline-none cursor-pointer"
              >
                {BUILTIN_MEDIA.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#161619] text-[#F5F5F7]">
                    {m.label}
                  </option>
                ))}
                {loadedB?.id.startsWith('custom-') && (
                  <option value="custom" className="bg-[#161619] text-[#F5F5F7]">
                    {loadedB.label}
                  </option>
                )}
              </select>
              <button
                type="button"
                onClick={() => fileInputBRef.current?.click()}
                title="Subir imagen o video para Clip B"
                className="ml-1 rounded p-0.5 text-[#A1A1A6] hover:bg-[#2B2B2E] hover:text-[#CBF53F]"
              >
                <Upload className="h-3.5 w-3.5" />
              </button>
              <input
                ref={fileInputBRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => handleFileUpload('b', e.target.files?.[0])}
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleExportPng}
            className="flex items-center gap-1.5 rounded-md bg-[#CBF53F] px-3 py-1.5 text-[11.5px] font-semibold text-[#15220A] hover:bg-[#D9FF63] transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Exportar PNG</span>
          </button>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left/Center Stage */}
        <main className="flex min-w-0 flex-1 flex-col bg-[#0E0E10]">
          {/* Preview Canvas Area */}
          <div className="relative flex min-h-0 flex-1 items-center justify-center p-5">
            <div
              onPointerDown={handleCanvasCompareDrag}
              onPointerMove={handleCanvasCompareDrag}
              className={`relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#141417] shadow-2xl ${
                compareEnabled && stageMode === 'stack' ? 'cursor-ew-resize' : ''
              }`}
              style={{
                aspectRatio: aspect === '16:9' ? '16 / 9' : aspect === '9:16' ? '9 / 16' : '1 / 1',
                height: aspect === '9:16' ? '100%' : 'auto',
                width: aspect === '9:16' ? 'auto' : '100%',
                maxHeight: '100%',
                maxWidth: '100%',
              }}
            >
              <canvas
                ref={canvasRef}
                className="h-full w-full object-contain"
              />

              {compareEnabled && stageMode === 'stack' && (
                <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-between px-3 text-[10.5px] font-semibold">
                  <span className="rounded bg-black/65 px-2 py-0.5 text-white/90">Original</span>
                  <span className="rounded bg-[#CBF53F] px-2 py-0.5 text-[#15220A]">Procesado</span>
                </div>
              )}

              {shaderErrors.length > 0 && (
                <div className="absolute bottom-3 left-3 right-3 rounded-lg border border-red-500/40 bg-black/80 px-3 py-2 text-[11px] text-red-300">
                  {shaderErrors[0]}
                </div>
              )}
            </div>
          </div>

          {/* Transport Bar */}
          <div className="flex shrink-0 items-center justify-between gap-4 border-t border-white/8 bg-[#161619] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-[#CBF53F] text-[#15220A] hover:bg-[#D9FF63] transition-colors"
                title={isPlaying ? 'Pausar' : 'Reproducir'}
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  timeRef.current = 0;
                  setDisplayTime(0);
                  if (stageMode === 'transition') {
                    setTransition((prev) => ({ ...prev, progress: 0 }));
                  }
                }}
                className="flex h-8 w-8 items-center justify-center rounded-md bg-[#26262B] text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors"
                title="Reiniciar tiempo"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <span className="ml-1 text-[12px] font-medium text-[#A1A1A6] tnum">
                {displayTime.toFixed(2)}s
              </span>
            </div>

            {stageMode === 'transition' ? (
              <div className="flex flex-1 max-w-xl items-center gap-3">
                <span className="text-[11px] font-medium text-[#A1A1A6] tnum">
                  A → B
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.005}
                  value={transition.progress}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setTransition((prev) => ({
                      ...prev,
                      progress: parseFloat(e.target.value),
                    }));
                  }}
                  className="concat-slider flex-1"
                />
                <span className="w-11 text-right text-[11.5px] font-semibold text-[#CBF53F] tnum">
                  {Math.round(transition.progress * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const tmp = sourceAId;
                    setSourceAId(sourceBId);
                    setSourceBId(tmp);
                  }}
                  title="Intercambiar Clip A y Clip B"
                  className="flex items-center gap-1 rounded-md bg-[#26262B] px-2.5 py-1.5 text-[11px] font-medium text-[#F5F5F7] hover:bg-[#2B2B2E]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span>Invertir</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCompareEnabled((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11.5px] font-medium transition-colors ${
                    compareEnabled
                      ? 'bg-[#CBF53F] text-[#15220A]'
                      : 'bg-[#26262B] text-[#A1A1A6] hover:text-[#F5F5F7]'
                  }`}
                >
                  <SplitSquareHorizontal className="h-3.5 w-3.5" />
                  <span>Comparar A|B</span>
                </button>
                {compareEnabled && (
                  <input
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={compareSplit}
                    onChange={(e) => setCompareSplit(parseFloat(e.target.value))}
                    className="concat-slider w-28"
                  />
                )}
              </div>
            )}
          </div>

          {/* Active Effects & Filters Pipeline Stack */}
          {stageMode === 'stack' && (
            <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-t border-white/8 bg-[#121215] px-4 py-2.5">
              <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[#6E6E73]">
                Cadena ({layers.length})
              </span>

              {layers.length === 0 && (
                <span className="text-[11.5px] text-[#6E6E73]">
                  Selecciona un efecto o filtro del catálogo derecho para aplicarlo.
                </span>
              )}

              {layers.map((layer, index) => {
                const pkg = packagesById.get(layer.packageId);
                if (!pkg) return null;
                const isSelected = selectedLayer?.uid === layer.uid;
                const dotColor = pkg.kind === 'effect' ? '#F2674F' : '#6D63E8';
                return (
                  <div
                    key={layer.uid}
                    onClick={() => {
                      setSelectedLayerUid(layer.uid);
                      setActiveKind(pkg.kind);
                    }}
                    className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] transition-colors ${
                      isSelected
                        ? 'border-[#CBF53F] bg-[#26262B] text-[#F5F5F7]'
                        : 'border-white/8 bg-[#1E1E22] text-[#A1A1A6] hover:border-white/20'
                    } ${!layer.enabled ? 'opacity-50' : ''}`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: dotColor }}
                    />
                    <span className="max-w-[130px] truncate font-medium">{pkg.name}</span>
                    {pkg.kind === 'filter' && (
                      <span className="text-[10px] text-[#6E6E73] tnum">{layer.intensity}%</span>
                    )}

                    <div className="ml-1 flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLayers((prev) =>
                            prev.map((l) => (l.uid === layer.uid ? { ...l, enabled: !l.enabled } : l)),
                          );
                        }}
                        title={layer.enabled ? 'Desactivar' : 'Activar'}
                        className="rounded p-0.5 hover:bg-white/10"
                      >
                        {layer.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      </button>
                      {index > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveLayer(layer.uid, -1);
                          }}
                          title="Mover antes"
                          className="rounded p-0.5 hover:bg-white/10"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                      )}
                      {index < layers.length - 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveLayer(layer.uid, 1);
                          }}
                          title="Mover después"
                          className="rounded p-0.5 hover:bg-white/10"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeLayer(layer.uid);
                        }}
                        title="Quitar capa"
                        className="rounded p-0.5 hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {layers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLayers([])}
                  className="ml-auto shrink-0 rounded-md px-2 py-1 text-[11px] font-medium text-[#A1A1A6] hover:bg-[#26262B] hover:text-[#F5F5F7]"
                >
                  Limpiar
                </button>
              )}
            </div>
          )}
        </main>

        {/* Right Workbench: Catalogue + Parameter Inspector */}
        <aside className="flex w-[420px] xl:w-[460px] shrink-0 flex-col border-l border-white/8 bg-[#161619]">
          {/* Kind Tabs */}
          <div className="grid grid-cols-3 border-b border-white/8 bg-[#161619] p-1.5 gap-1">
            {(
              [
                { kind: 'effect' as const, label: 'Efectos', count: kindCounts.effect, Icon: Sparkles },
                { kind: 'filter' as const, label: 'Filtros', count: kindCounts.filter, Icon: Wand2 },
                { kind: 'transition' as const, label: 'Transiciones', count: kindCounts.transition, Icon: Blend },
              ] as const
            ).map(({ kind, label, count, Icon }) => {
              const active = activeKind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setActiveKind(kind)}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-[12px] font-semibold transition-colors ${
                    active
                      ? 'bg-[#CBF53F] text-[#15220A]'
                      : 'text-[#A1A1A6] hover:bg-[#212123] hover:text-[#F5F5F7]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                  <span
                    className={`text-[10.5px] tnum ${
                      active ? 'text-[#15220A]/80' : 'text-[#6E6E73]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search & Category Filters */}
          <div className="flex flex-col gap-2 border-b border-white/8 p-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar efecto, filtro o transición..."
                  className="w-full rounded-md border border-white/8 bg-[#26262B] py-1.5 pl-8 pr-3 text-[12px] text-[#F5F5F7] placeholder-[#6E6E73] outline-none focus:border-[#CBF53F]"
                />
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="rounded-md border border-white/8 bg-[#26262B] px-2.5 py-1.5 text-[11.5px] font-medium text-[#F5F5F7] outline-none focus:border-[#CBF53F]"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat} className="bg-[#161619]">
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Catalogue Grid (top half) */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {filteredPackages.length === 0 ? (
              <div className="flex h-32 items-center justify-center text-[12px] text-[#6E6E73]">
                Sin resultados para &ldquo;{searchQuery}&rdquo;
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {filteredPackages.map((pkg) => {
                  const isSelected =
                    pkg.kind === 'transition'
                      ? transition.packageId === pkg.id
                      : selectedLayer?.packageId === pkg.id;
                  const isApplied =
                    pkg.kind === 'transition'
                      ? transition.packageId === pkg.id
                      : appliedPackageIds.has(pkg.id);

                  return (
                    <ShaderCard
                      key={pkg.id}
                      pkg={pkg}
                      isSelected={isSelected}
                      isApplied={isApplied}
                      onSelect={handleSelectPackage}
                      onQuickApply={handleAddCopy}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Bottom Inspector Panel */}
          <div className="max-h-[46%] shrink-0 overflow-y-auto border-t border-white/10 bg-[#212123] p-3.5">
            {stageMode === 'transition' ? (
              <div className="flex flex-col gap-3">
                <ParameterInspector
                  pkg={activeTransitionPackage}
                  params={transition.params}
                  onChangeParams={(next) =>
                    setTransition((prev) => ({ ...prev, params: next }))
                  }
                  onReset={() =>
                    setTransition((prev) => ({
                      ...prev,
                      params: buildDefaultParams(activeTransitionPackage),
                    }))
                  }
                />
                <div className="flex flex-col gap-1 rounded-lg border border-white/8 bg-[#19191B] p-2.5">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-[#F5F5F7]">Duración de reproducción</span>
                    <span className="text-[#A1A1A6] tnum">{transition.duration.toFixed(1)} s</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={4.0}
                    step={0.1}
                    value={transition.duration}
                    onChange={(e) =>
                      setTransition((prev) => ({ ...prev, duration: parseFloat(e.target.value) }))
                    }
                    className="concat-slider w-full"
                  />
                </div>
              </div>
            ) : selectedLayer && selectedLayerPackage ? (
              <ParameterInspector
                pkg={selectedLayerPackage}
                params={selectedLayer.params}
                intensity={selectedLayer.intensity}
                onChangeParams={(next) =>
                  setLayers((prev) =>
                    prev.map((l) => (l.uid === selectedLayer.uid ? { ...l, params: next } : l)),
                  )
                }
                onChangeIntensity={(nextInt) =>
                  setLayers((prev) =>
                    prev.map((l) => (l.uid === selectedLayer.uid ? { ...l, intensity: nextInt } : l)),
                  )
                }
                onReset={() =>
                  setLayers((prev) =>
                    prev.map((l) =>
                      l.uid === selectedLayer.uid
                        ? { ...l, intensity: 100, params: buildDefaultParams(selectedLayerPackage) }
                        : l,
                    ),
                  )
                }
              />
            ) : (
              <div className="py-4 text-center text-[12px] text-[#A1A1A6]">
                Selecciona un efecto o filtro para ajustar sus parámetros en tiempo real.
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
