export type Tool = 'Select' | 'Blade' | 'Trim' | 'Range' | 'Hand' | 'Position';

export const TOOLS: { id: Tool; glyph: string; name: string }[] = [
  { id: 'Select', glyph: '↖', name: 'Seleccionar (A)' },
  { id: 'Blade', glyph: '✂', name: 'Cuchilla (B)' },
  { id: 'Trim', glyph: '⇤⇥', name: 'Recortar (T)' },
  { id: 'Range', glyph: '▭', name: 'Rango (R)' },
  { id: 'Hand', glyph: '✋', name: 'Mano (H)' },
  { id: 'Position', glyph: '✥', name: 'Posición (P)' },
];

export type BrowserTab = 'Media' | 'Effects' | 'Filters' | 'Transitions' | 'Titles' | 'Audio' | 'Subtitles';

export type WindowsCodecId =
  | 'H.264 (AVC)'
  | 'H.265 (HEVC)'
  | 'H.265 10-bit (HEVC)'
  | 'AV1 NVENC (.mp4)'
  | 'ProRes 422 HQ (.mov)'
  | 'ProRes 4444 (.mov)'
  | 'DNxHR HQ (.mov)'
  | 'AVI (MJPEG)'
  | 'WebM (VP9)'
  | 'WebM (VP8)'
  | 'WebM (AV1)';

export const WINDOWS_CODECS: {
  id: WindowsCodecId;
  label: string;
  ext: 'mp4' | 'mov' | 'avi' | 'webm';
  mimes: string[];
  desktopOnly?: boolean;
}[] = [
  {
    id: 'H.264 (AVC)',
    label: 'H.264 (AVC) — MP4 estándar Windows',
    ext: 'mp4',
    mimes: [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1.4d002a,mp4a.40.2',
      'video/mp4;codecs=avc1.640028,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4;codecs=avc1',
    ],
  },
  {
    id: 'H.265 (HEVC)',
    label: 'H.265 (HEVC) — MP4 4K / HDR Windows 11',
    ext: 'mp4',
    mimes: [
      'video/mp4;codecs=hvc1.1.6.L93.B0,mp4a.40.2',
      'video/mp4;codecs=hev1.1.6.L93.B0,mp4a.40.2',
      'video/mp4;codecs=hvc1,mp4a.40.2',
      'video/mp4;codecs=hev1,mp4a.40.2',
      'video/mp4;codecs=hvc1.1.6.L93.B0',
      'video/mp4;codecs=hev1.1.6.L93.B0',
      'video/mp4;codecs=hvc1',
      'video/mp4;codecs=hev1',
      'video/mp4;codecs=hevc',
    ],
  },
  {
    id: 'AVI (MJPEG)',
    label: 'AVI (MJPEG) — Clásico Windows (.avi)',
    ext: 'avi',
    mimes: ['video/x-msvideo'],
  },
  {
    id: 'WebM (VP9)',
    label: 'WebM (VP9) — Alta calidad Windows 11 / Web',
    ext: 'webm',
    mimes: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9', 'video/webm'],
  },
  {
    id: 'WebM (VP8)',
    label: 'WebM (VP8) — Compatibilidad navegador',
    ext: 'webm',
    mimes: ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm'],
  },
  {
    id: 'WebM (AV1)',
    label: 'WebM (AV1) — Alta eficiencia Windows 11',
    ext: 'webm',
    mimes: [
      'video/webm;codecs=av01.0.04M.08,opus',
      'video/webm;codecs=av01,opus',
      'video/webm;codecs=av01.0.04M.08',
      'video/webm;codecs=av01',
      'video/mp4;codecs=av01,mp4a.40.2',
      'video/mp4;codecs=av01',
    ],
  },
  {
    id: 'H.265 10-bit (HEVC)',
    label: 'H.265 10-bit (HEVC) — Master RTX NVENC (.mp4)',
    ext: 'mp4',
    mimes: [],
    desktopOnly: true,
  },
  {
    id: 'AV1 NVENC (.mp4)',
    label: 'AV1 NVENC (RTX 5090 Dual Encoder · .mp4)',
    ext: 'mp4',
    mimes: [],
    desktopOnly: true,
  },
  {
    id: 'ProRes 422 HQ (.mov)',
    label: 'Apple ProRes 422 HQ — Master Edición (.mov)',
    ext: 'mov',
    mimes: [],
    desktopOnly: true,
  },
  {
    id: 'ProRes 4444 (.mov)',
    label: 'Apple ProRes 4444 — Máxima Fidelidad (.mov)',
    ext: 'mov',
    mimes: [],
    desktopOnly: true,
  },
  {
    id: 'DNxHR HQ (.mov)',
    label: 'Avid DNxHR HQ — Intermedio Estudio (.mov)',
    ext: 'mov',
    mimes: [],
    desktopOnly: true,
  },
];

function normalizeCodecId(id: string): string {
  if (id === 'MP4 (H.264)') return 'H.264 (AVC)';
  return id;
}

export function isCodecSupportedInBrowser(id: string): boolean {
  const norm = normalizeCodecId(id);
  if (norm === 'AVI (MJPEG)') return true;
  if (typeof MediaRecorder === 'undefined') return false;
  const preset = WINDOWS_CODECS.find((c) => c.id === norm);
  if (!preset) return false;
  return preset.mimes.some((m) => MediaRecorder.isTypeSupported(m));
}

export function resolveRecorderFormat(
  codecId: string,
  includeAudio = true,
): {
  mode: 'avi' | 'mediarecorder';
  mime: string;
  ext: 'mp4' | 'avi' | 'webm';
  usedCodec: string;
  fallback: boolean;
} {
  const norm = normalizeCodecId(codecId);
  if (norm === 'AVI (MJPEG)') {
    return {
      mode: 'avi',
      mime: 'video/x-msvideo',
      ext: 'avi',
      usedCodec: 'AVI (MJPEG)',
      fallback: false,
    };
  }
  if (typeof MediaRecorder !== 'undefined') {
    const preset = WINDOWS_CODECS.find((c) => c.id === norm);
    if (preset) {
      const ordered = includeAudio
        ? [
            ...preset.mimes.filter(
              (m) => m.includes('opus') || m.includes('mp4a') || m === 'video/mp4' || m === 'video/webm',
            ),
            ...preset.mimes,
          ]
        : preset.mimes;
      const hit = ordered.find((m) => MediaRecorder.isTypeSupported(m));
      if (hit) {
        return {
          mode: 'mediarecorder',
          mime: hit,
          ext: hit.startsWith('video/mp4') ? 'mp4' : 'webm',
          usedCodec: preset.id,
          fallback: false,
        };
      }
    }
    const fallbacks: [string, 'mp4' | 'webm', string][] = includeAudio
      ? [
          ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4', 'H.264 (AVC)'],
          ['video/mp4', 'mp4', 'H.264 (AVC)'],
          ['video/webm;codecs=vp9,opus', 'webm', 'WebM (VP9)'],
          ['video/webm;codecs=vp8,opus', 'webm', 'WebM (VP8)'],
          ['video/webm', 'webm', 'WebM'],
        ]
      : [
          ['video/mp4;codecs=avc1.42E01E', 'mp4', 'H.264 (AVC)'],
          ['video/webm;codecs=vp9', 'webm', 'WebM (VP9)'],
          ['video/webm;codecs=vp8', 'webm', 'WebM (VP8)'],
          ['video/webm', 'webm', 'WebM'],
          ['video/mp4', 'mp4', 'H.264 (AVC)'],
        ];
    for (const [m, ext, usedCodec] of fallbacks) {
      if (MediaRecorder.isTypeSupported(m)) {
        return { mode: 'mediarecorder', mime: m, ext, usedCodec, fallback: true };
      }
    }
  }
  return { mode: 'mediarecorder', mime: 'video/webm', ext: 'webm', usedCodec: 'WebM', fallback: true };
}

export interface ExportSettings {
  name: string;
  w: number;
  h: number;
  fps: number;
  codec: string;
  includeAudio: boolean;
  hardwareGpu?: boolean;
}

export interface ExportJob {
  frame: number;
  total: number;
  w: number;
  h: number;
  status: string;
  finished: boolean;
  videoUrl: string | null;
  videoFilename: string | null;
  nativePath?: string | null;
  wavUrl: string | null;
  wavFilename: string | null;
  error: string | null;
}
