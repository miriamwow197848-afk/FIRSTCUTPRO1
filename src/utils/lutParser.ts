export interface BuiltinLutDef {
  id: string;
  name: string;
  category: 'Log → Rec.709' | 'Cine y Estilo';
  defaultPlacement: 'pre' | 'post';
  description: string;
}

export interface ClipLutSpec {
  id: string;
  name: string;
  size: number;
  intensity: number; // 0..100
  placement?: 'pre' | 'post';
  enabled?: boolean;
  dataB64?: string;
}

export const BUILTIN_LUTS: BuiltinLutDef[] = [
  {
    id: 'builtin:slog3-rec709',
    name: 'Sony S-Log3 → Rec.709',
    category: 'Log → Rec.709',
    defaultPlacement: 'pre',
    description: 'Convierte S-Log3 / S-Gamut3.Cine a Rec.709 equilibrado',
  },
  {
    id: 'builtin:clog-rec709',
    name: 'Canon C-Log2 → Rec.709',
    category: 'Log → Rec.709',
    defaultPlacement: 'pre',
    description: 'Recupera contraste y color estándar desde Canon Log',
  },
  {
    id: 'builtin:dlog-rec709',
    name: 'DJI D-Log → Rec.709',
    category: 'Log → Rec.709',
    defaultPlacement: 'pre',
    description: 'Curva Rec.709 optimizada para drones y cámaras DJI D-Log',
  },
  {
    id: 'builtin:vlog-rec709',
    name: 'Panasonic V-Log → Rec.709',
    category: 'Log → Rec.709',
    defaultPlacement: 'pre',
    description: 'Normaliza metraje Panasonic V-Log a contraste natural',
  },
  {
    id: 'builtin:applelog-rec709',
    name: 'Apple Log → Rec.709',
    category: 'Log → Rec.709',
    defaultPlacement: 'pre',
    description: 'Conversión limpia para iPhone ProRes Apple Log a Rec.709',
  },
  {
    id: 'builtin:kodak-2383',
    name: 'Kodak 2383 Print Film',
    category: 'Cine y Estilo',
    defaultPlacement: 'post',
    description: 'Película clásica 35mm: negros densos, sombras limpias y luces cálidas',
  },
  {
    id: 'builtin:teal-orange',
    name: 'Cine Teal & Orange',
    category: 'Cine y Estilo',
    defaultPlacement: 'post',
    description: 'Sombras verde azuladas y tonos de piel cálidos cinematográficos',
  },
  {
    id: 'builtin:bleach-bypass',
    name: 'Bleach Bypass (Plata)',
    category: 'Cine y Estilo',
    defaultPlacement: 'post',
    description: 'Alto contraste dramático con saturación reducida',
  },
];

const BUILTIN_LUT_CACHE = new Map<string, { size: number; bytes: Uint8Array }>();
const CUSTOM_LUT_CACHE = new Map<string, { size: number; bytes: Uint8Array }>();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToRec709(c: number): number {
  const x = Math.max(0, c);
  return x < 0.018 ? 4.5 * x : 1.099 * Math.pow(x, 0.45) - 0.099;
}

function filmicToneMap(x: number): number {
  // ACES-inspired soft highlight roll-off
  const v = Math.max(0, x);
  return clamp01((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14));
}

function mix3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function evalLogToRec709(
  r: number,
  g: number,
  b: number,
  blackLift: number,
  gammaPow: number,
  satBoost: number,
  warmShift: number,
): [number, number, number] {
  const decode = (v: number) => {
    const x = Math.max(0, (v - blackLift) / Math.max(0.1, 1 - blackLift * 1.15));
    const lin = Math.pow(x, gammaPow);
    return linearToRec709(filmicToneMap(lin * 1.15));
  };
  let rr = decode(r);
  let gg = decode(g);
  let bb = decode(b);

  const luma = rr * 0.2126 + gg * 0.7152 + bb * 0.0722;
  rr = luma + (rr - luma) * satBoost + warmShift * 0.02 * luma;
  gg = luma + (gg - luma) * satBoost;
  bb = luma + (bb - luma) * satBoost - warmShift * 0.02 * luma;
  return [clamp01(rr), clamp01(gg), clamp01(bb)];
}

function evalBuiltinSample(
  id: string,
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  switch (id) {
    case 'builtin:slog3-rec709':
      return evalLogToRec709(r, g, b, 0.085, 2.25, 1.38, 0.2);
    case 'builtin:clog-rec709':
      return evalLogToRec709(r, g, b, 0.072, 2.05, 1.32, 0.35);
    case 'builtin:dlog-rec709':
      return evalLogToRec709(r, g, b, 0.065, 2.15, 1.42, 0.05);
    case 'builtin:vlog-rec709':
      return evalLogToRec709(r, g, b, 0.08, 2.2, 1.34, 0.15);
    case 'builtin:applelog-rec709':
      return evalLogToRec709(r, g, b, 0.06, 2.1, 1.35, 0.1);
    case 'builtin:kodak-2383': {
      // Filmic S-curve + rich deep blacks + slightly teal shadows & warm cream highlights
      const curve = (v: number) => {
        const s = v * v * (3 - 2 * v);
        return clamp01(v * 0.38 + s * 0.62);
      };
      let rr = curve(r);
      let gg = curve(g);
      let bb = curve(b);
      const luma = rr * 0.2126 + gg * 0.7152 + bb * 0.0722;
      const shW = Math.max(0, 1 - luma * 2.1);
      const hiW = Math.max(0, (luma - 0.45) / 0.55);
      // Deepen blacks slightly & split-tone
      rr = rr * (1 + 0.06 * hiW - 0.07 * shW) + 0.025 * hiW;
      gg = gg * (1 + 0.02 * hiW + 0.015 * shW);
      bb = bb * (1 - 0.06 * hiW + 0.055 * shW);
      // Subtle 2383 density compression on bright saturated channels
      const l2 = rr * 0.2126 + gg * 0.7152 + bb * 0.0722;
      [rr, gg, bb] = mix3([l2, l2, l2], [rr, gg, bb], 1.12 - 0.14 * hiW);
      return [clamp01(rr), clamp01(gg), clamp01(bb)];
    }
    case 'builtin:teal-orange': {
      const lr = srgbToLinear(r);
      const lg = srgbToLinear(g);
      const lb = srgbToLinear(b);
      const luma = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
      const sh = Math.pow(1 - clamp01(luma), 1.4);
      const hi = clamp01(luma * 1.15);
      const tr = clamp01(r * 0.94 + hi * 0.12 - sh * 0.08);
      const tg = clamp01(g * 0.97 + sh * 0.03 + hi * 0.02);
      const tb = clamp01(b * 0.92 + sh * 0.13 - hi * 0.11);
      const sc = (v: number) => clamp01(v * 0.4 + v * v * (3 - 2 * v) * 0.6);
      return [sc(tr), sc(tg), sc(tb)];
    }
    case 'builtin:bleach-bypass': {
      const luma = r * 0.2126 + g * 0.7152 + b * 0.0722;
      const sLuma = luma * luma * (3 - 2 * luma);
      const c = (v: number) => clamp01((v - 0.5) * 1.32 + 0.5);
      return [
        c(r * 0.48 + sLuma * 0.52),
        c(g * 0.48 + sLuma * 0.52),
        c(b * 0.48 + sLuma * 0.52),
      ];
    }
    default:
      return [r, g, b];
  }
}

export function getBuiltinLutData(id: string): { size: number; bytes: Uint8Array } | null {
  const def = BUILTIN_LUTS.find((l) => l.id === id);
  if (!def) return null;
  const cached = BUILTIN_LUT_CACHE.get(id);
  if (cached) return cached;

  const size = 17;
  const bytes = new Uint8Array(size * size * size * 4);
  let idx = 0;
  for (let bz = 0; bz < size; bz++) {
    const b = bz / (size - 1);
    for (let gy = 0; gy < size; gy++) {
      const g = gy / (size - 1);
      for (let rx = 0; rx < size; rx++) {
        const r = rx / (size - 1);
        const [or, og, ob] = evalBuiltinSample(id, r, g, b);
        bytes[idx++] = Math.round(clamp01(or) * 255);
        bytes[idx++] = Math.round(clamp01(og) * 255);
        bytes[idx++] = Math.round(clamp01(ob) * 255);
        bytes[idx++] = 255;
      }
    }
  }
  const entry = { size, bytes };
  BUILTIN_LUT_CACHE.set(id, entry);
  return entry;
}

export function encodeLutBytesB64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function decodeLutBytesB64(b64: string): Uint8Array | null {
  try {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function resolveLutBytes(spec: ClipLutSpec | undefined): { size: number; bytes: Uint8Array } | null {
  if (!spec || spec.enabled === false) return null;
  if (spec.id.startsWith('builtin:')) {
    return getBuiltinLutData(spec.id);
  }
  const cached = CUSTOM_LUT_CACHE.get(spec.id);
  if (cached) return cached;
  if (spec.dataB64) {
    const decoded = decodeLutBytesB64(spec.dataB64);
    if (decoded && decoded.length === spec.size * spec.size * spec.size * 4) {
      const entry = { size: spec.size, bytes: decoded };
      CUSTOM_LUT_CACHE.set(spec.id, entry);
      return entry;
    }
  }
  return null;
}

export function parseCubeLutFile(
  fileName: string,
  text: string,
): { spec: ClipLutSpec; bytes: Uint8Array } {
  const lines = text.split(/\r?\n/);
  let title = fileName.replace(/\.cube$/i, '').trim() || 'LUT personalizada';
  let size3d = 0;
  let size1d = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const entries: Array<[number, number, number]> = [];

  for (const rawLine of lines) {
    const hashIdx = rawLine.indexOf('#');
    const clean = (hashIdx >= 0 ? rawLine.slice(0, hashIdx) : rawLine).trim();
    if (!clean) continue;

    if (/^TITLE\b/i.test(clean)) {
      const m = clean.match(/^TITLE\s+"?([^"]+)"?/i);
      if (m && m[1].trim()) title = m[1].trim();
      continue;
    }
    if (/^LUT_3D_SIZE\b/i.test(clean)) {
      const parts = clean.split(/\s+/);
      size3d = parseInt(parts[1] ?? '0', 10) || 0;
      continue;
    }
    if (/^LUT_1D_SIZE\b/i.test(clean)) {
      const parts = clean.split(/\s+/);
      size1d = parseInt(parts[1] ?? '0', 10) || 0;
      continue;
    }
    if (/^DOMAIN_MIN\b/i.test(clean)) {
      const parts = clean.split(/\s+/).slice(1).map(Number);
      if (parts.length >= 3 && parts.every(Number.isFinite)) {
        domainMin = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (/^DOMAIN_MAX\b/i.test(clean)) {
      const parts = clean.split(/\s+/).slice(1).map(Number);
      if (parts.length >= 3 && parts.every(Number.isFinite)) {
        domainMax = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (/^[A-Z_]+\b/.test(clean)) {
      // Other metadata keyword such as LUT_1D_INPUT_RANGE
      continue;
    }

    const nums = clean.split(/\s+/).map(Number);
    if (nums.length >= 3 && Number.isFinite(nums[0]) && Number.isFinite(nums[1]) && Number.isFinite(nums[2])) {
      entries.push([nums[0], nums[1], nums[2]]);
    }
  }

  const normOut = (v: number, ch: 0 | 1 | 2) => {
    const span = domainMax[ch] - domainMin[ch];
    if (Math.abs(span) > 1e-6 && (domainMin[ch] !== 0 || domainMax[ch] !== 1)) {
      return clamp01((v - domainMin[ch]) / span);
    }
    return clamp01(v);
  };

  if (size3d > 1) {
    const expected = size3d * size3d * size3d;
    if (entries.length < expected) {
      throw new Error(`El archivo .cube esperaba ${expected} filas 3D y solo contiene ${entries.length}.`);
    }
    const bytes = new Uint8Array(expected * 4);
    for (let i = 0; i < expected; i++) {
      const [r, g, b] = entries[i];
      bytes[i * 4 + 0] = Math.round(normOut(r, 0) * 255);
      bytes[i * 4 + 1] = Math.round(normOut(g, 1) * 255);
      bytes[i * 4 + 2] = Math.round(normOut(b, 2) * 255);
      bytes[i * 4 + 3] = 255;
    }
    const id = `custom:${title}:${size3d}:${Date.now().toString(36)}`;
    const dataB64 = encodeLutBytesB64(bytes);
    CUSTOM_LUT_CACHE.set(id, { size: size3d, bytes });
    return {
      spec: {
        id,
        name: title,
        size: size3d,
        intensity: 100,
        placement: 'pre',
        enabled: true,
        dataB64,
      },
      bytes,
    };
  }

  if (size1d > 1 || entries.length >= 2) {
    const n1 = size1d > 1 ? Math.min(size1d, entries.length) : entries.length;
    const sample1d = (t: number, ch: 0 | 1 | 2): number => {
      const pos = clamp01(t) * (n1 - 1);
      const i0 = Math.floor(pos);
      const i1 = Math.min(n1 - 1, i0 + 1);
      const f = pos - i0;
      const v0 = normOut(entries[i0][ch], ch);
      const v1 = normOut(entries[i1][ch], ch);
      return v0 + (v1 - v0) * f;
    };
    const size = 17;
    const bytes = new Uint8Array(size * size * size * 4);
    let idx = 0;
    for (let bz = 0; bz < size; bz++) {
      const ob = sample1d(bz / (size - 1), 2);
      for (let gy = 0; gy < size; gy++) {
        const og = sample1d(gy / (size - 1), 1);
        for (let rx = 0; rx < size; rx++) {
          const or = sample1d(rx / (size - 1), 0);
          bytes[idx++] = Math.round(or * 255);
          bytes[idx++] = Math.round(og * 255);
          bytes[idx++] = Math.round(ob * 255);
          bytes[idx++] = 255;
        }
      }
    }
    const id = `custom:${title}:${size}:${Date.now().toString(36)}`;
    const dataB64 = encodeLutBytesB64(bytes);
    CUSTOM_LUT_CACHE.set(id, { size, bytes });
    return {
      spec: {
        id,
        name: title,
        size,
        intensity: 100,
        placement: 'pre',
        enabled: true,
        dataB64,
      },
      bytes,
    };
  }

  throw new Error('Formato .cube no válido o vacío.');
}
