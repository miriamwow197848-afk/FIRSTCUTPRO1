import type { EffectPackage, ParamDef } from '../types/effects';

export interface BuiltinMediaItem {
  id: string;
  label: string;
  subtitle: string;
  kind: 'image' | 'procedural';
  url?: string;
}

export const BUILTIN_MEDIA: BuiltinMediaItem[] = [
  {
    id: 'card-still',
    label: 'Estudio Concat',
    subtitle: 'Referencia original',
    kind: 'image',
    url: '/samples/card-still.jpg',
  },
  {
    id: 'sunset',
    label: 'Horizonte Dorado',
    subtitle: 'Alto rango dinámico',
    kind: 'procedural',
  },
  {
    id: 'neon',
    label: 'Neón Urbano',
    subtitle: 'Luces y contraste',
    kind: 'procedural',
  },
  {
    id: 'portrait',
    label: 'Carta de Color',
    subtitle: 'Piel y espectro RGB',
    kind: 'procedural',
  },
  {
    id: 'greenscreen',
    label: 'Croma Estudio',
    subtitle: 'Fondo verde #00B140',
    kind: 'procedural',
  },
];

export function renderProceduralCanvas(id: string, width = 1280, height = 720): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  if (id === 'sunset') {
    const sky = ctx.createLinearGradient(0, 0, 0, height * 0.68);
    sky.addColorStop(0, '#131838');
    sky.addColorStop(0.45, '#6b2d5c');
    sky.addColorStop(0.82, '#e26a3f');
    sky.addColorStop(1, '#ffd07b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Sun glow
    const sunX = width * 0.62;
    const sunY = height * 0.56;
    const glow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, width * 0.36);
    glow.addColorStop(0, 'rgba(255, 250, 220, 1)');
    glow.addColorStop(0.18, 'rgba(255, 210, 115, 0.85)');
    glow.addColorStop(0.5, 'rgba(244, 108, 63, 0.25)');
    glow.addColorStop(1, 'rgba(244, 108, 63, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Distant ridges
    ctx.fillStyle = '#251731';
    ctx.beginPath();
    ctx.moveTo(0, height * 0.66);
    ctx.lineTo(width * 0.18, height * 0.54);
    ctx.lineTo(width * 0.38, height * 0.63);
    ctx.lineTo(width * 0.58, height * 0.56);
    ctx.lineTo(width * 0.82, height * 0.62);
    ctx.lineTo(width, height * 0.52);
    ctx.lineTo(width, height * 0.68);
    ctx.closePath();
    ctx.fill();

    // Water reflection
    const water = ctx.createLinearGradient(0, height * 0.66, 0, height);
    water.addColorStop(0, '#44203d');
    water.addColorStop(0.4, '#1b152a');
    water.addColorStop(1, '#0c0b14');
    ctx.fillStyle = water;
    ctx.fillRect(0, height * 0.66, width, height * 0.34);

    for (let i = 0; i < 28; i++) {
      const y = height * 0.68 + i * (height * 0.011);
      const w = Math.max(24, 240 - i * 6 + Math.sin(i * 1.7) * 28);
      ctx.fillStyle = `rgba(255, 200, 120, ${0.42 - i * 0.012})`;
      ctx.fillRect(sunX - w / 2 + Math.sin(i * 2.3) * 12, y, w, 3);
    }

    // Foreground silhouette palms / frame
    ctx.fillStyle = '#09090d';
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(0, height * 0.72);
    ctx.quadraticCurveTo(width * 0.25, height * 0.8, width * 0.52, height);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'neon') {
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#090916');
    bg.addColorStop(0.5, '#150d28');
    bg.addColorStop(1, '#081722');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Perspective grid
    ctx.strokeStyle = 'rgba(0, 232, 255, 0.24)';
    ctx.lineWidth = 1.5;
    const horizon = height * 0.58;
    for (let i = -10; i <= 10; i++) {
      ctx.beginPath();
      ctx.moveTo(width / 2 + i * 28, horizon);
      ctx.lineTo(width / 2 + i * 190, height);
      ctx.stroke();
    }
    for (let j = 1; j <= 10; j++) {
      const y = horizon + Math.pow(j / 10, 1.8) * (height - horizon);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Neon ring & geometric accents
    const cx = width * 0.5;
    const cy = height * 0.43;
    ctx.save();
    ctx.shadowColor = '#ff2a9d';
    ctx.shadowBlur = 32;
    ctx.strokeStyle = '#ff59b4';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, height * 0.23, 0, Math.PI * 2);
    ctx.stroke();

    ctx.shadowColor = '#cbf53f';
    ctx.shadowBlur = 22;
    ctx.strokeStyle = '#cbf53f';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 190, cy + 50);
    ctx.lineTo(cx, cy - 125);
    ctx.lineTo(cx + 190, cy + 50);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Bokeh circles
    const lights = [
      [0.16, 0.25, 42, 'rgba(0, 240, 255, 0.35)'],
      [0.24, 0.38, 22, 'rgba(255, 45, 150, 0.42)'],
      [0.82, 0.28, 52, 'rgba(203, 245, 63, 0.28)'],
      [0.77, 0.48, 26, 'rgba(130, 90, 255, 0.45)'],
      [0.12, 0.65, 34, 'rgba(255, 160, 60, 0.32)'],
    ] as const;
    for (const [rx, ry, r, col] of lights) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(width * rx, height * ry, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'greenscreen') {
    ctx.fillStyle = '#00b140';
    ctx.fillRect(0, 0, width, height);

    // Subject card centered on chroma backdrop
    const cx = width * 0.5;
    const cy = height * 0.54;
    ctx.fillStyle = '#18181f';
    ctx.beginPath();
    ctx.arc(cx, cy - 115, 76, 0, Math.PI * 2);
    ctx.fill();

    // Warm skin tone face
    const skin = ctx.createRadialGradient(cx - 16, cy - 130, 12, cx, cy - 110, 74);
    skin.addColorStop(0, '#f3c3a0');
    skin.addColorStop(1, '#c8825b');
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(cx, cy - 110, 62, 0, Math.PI * 2);
    ctx.fill();

    // Jacket silhouette
    const jacket = ctx.createLinearGradient(cx - 120, cy - 35, cx + 120, height);
    jacket.addColorStop(0, '#2a2e39');
    jacket.addColorStop(1, '#121318');
    ctx.fillStyle = jacket;
    ctx.beginPath();
    ctx.roundRect(cx - 135, cy - 32, 270, 320, 48);
    ctx.fill();

    // Accent collar stripe
    ctx.fillStyle = '#cbf53f';
    ctx.fillRect(cx - 16, cy - 18, 32, 160);
  } else {
    // 'portrait' color calibration card
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#1e2028');
    bg.addColorStop(1, '#111216');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Studio key light
    const key = ctx.createRadialGradient(width * 0.38, height * 0.36, 10, width * 0.38, height * 0.36, width * 0.48);
    key.addColorStop(0, 'rgba(255, 224, 195, 0.35)');
    key.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = key;
    ctx.fillRect(0, 0, width, height);

    // Skin-tone sphere
    const cx = width * 0.34;
    const cy = height * 0.5;
    const skin = ctx.createRadialGradient(cx - 45, cy - 55, 16, cx, cy, 170);
    skin.addColorStop(0, '#ffe1c8');
    skin.addColorStop(0.5, '#d68d67');
    skin.addColorStop(1, '#582e20');
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(cx, cy, 155, 0, Math.PI * 2);
    ctx.fill();

    // Color checker patches on the right
    const patches = [
      '#735244', '#c29682', '#627a9d', '#576c43', '#8580b1', '#67bdaa',
      '#d67e2c', '#505ba6', '#c15a63', '#5e3c6c', '#9dbc40', '#e0a32e',
      '#383d96', '#469449', '#af363c', '#e7c71f', '#bb5695', '#0885a1',
      '#f3f3f2', '#c8c8c8', '#a0a0a0', '#7a7a79', '#555555', '#222222',
    ];
    const startX = width * 0.54;
    const startY = height * 0.24;
    const size = 66;
    const gap = 12;
    patches.forEach((col, i) => {
      const colIdx = i % 6;
      const rowIdx = Math.floor(i / 6);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(startX + colIdx * (size + gap), startY + rowIdx * (size + gap), size, size, 8);
      ctx.fill();
    });
  }

  return canvas;
}

export function buildDefaultParams(pkg: EffectPackage): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of pkg.params) {
    if (p.type === 'wheel') {
      out[`${p.key}.x`] = 0;
      out[`${p.key}.y`] = 0;
      out[`${p.key}.m`] = 0;
    } else if (p.type === 'curve') {
      out[`${p.key}.count`] = 2;
      out[`${p.key}.0.x`] = 0;
      out[`${p.key}.0.y`] = 0;
      out[`${p.key}.1.x`] = 1;
      out[`${p.key}.1.y`] = 1;
    } else {
      out[p.key] = p.default;
    }
  }
  return out;
}

export function uintToRgbaFloats(val: number): [number, number, number, number] {
  const u = val >>> 0;
  const r = ((u >>> 24) & 0xff) / 255;
  const g = ((u >>> 16) & 0xff) / 255;
  const b = ((u >>> 8) & 0xff) / 255;
  const a = (u & 0xff) / 255;
  return [r, g, b, a];
}

export function uintToHex(val: number): string {
  const u = val >>> 0;
  const r = ((u >>> 24) & 0xff).toString(16).padStart(2, '0');
  const g = ((u >>> 16) & 0xff).toString(16).padStart(2, '0');
  const b = ((u >>> 8) & 0xff).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

export function hexToUint(hex: string, alphaByte = 255): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return (255 << 24) | alphaByte;
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return (((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (alphaByte & 0xff)) >>> 0;
}

export interface CurvePoint {
  x: number;
  y: number;
}

export function readCurvePoints(params: Record<string, number>, key: string): CurvePoint[] {
  const count = Math.max(2, Math.min(8, Math.round(params[`${key}.count`] ?? 2)));
  const pts: CurvePoint[] = [];
  for (let i = 0; i < count; i++) {
    const fallbackX = i / Math.max(count - 1, 1);
    const x = params[`${key}.${i}.x`] ?? fallbackX;
    const y = params[`${key}.${i}.y`] ?? fallbackX;
    pts.push({ x, y });
  }
  pts.sort((a, b) => a.x - b.x);
  return pts;
}

export function writeCurvePoints(
  prev: Record<string, number>,
  key: string,
  pts: CurvePoint[],
): Record<string, number> {
  const clamped = pts
    .slice(0, 8)
    .map((pt) => ({ x: Math.max(0, Math.min(1, pt.x)), y: Math.max(0, Math.min(1, pt.y)) }))
    .sort((a, b) => a.x - b.x);
  const next = { ...prev, [`${key}.count`]: clamped.length };
  for (let i = 0; i < 8; i++) {
    if (i < clamped.length) {
      next[`${key}.${i}.x`] = clamped[i].x;
      next[`${key}.${i}.y`] = clamped[i].y;
    } else {
      delete next[`${key}.${i}.x`];
      delete next[`${key}.${i}.y`];
    }
  }
  return next;
}

/** Packs up to 8 curve points into 32 floats (8 x vec4: x, y, tangent, count-in-0.w) */
export function packCurveUniform(params: Record<string, number>, key: string): Float32Array {
  const pts = readCurvePoints(params, key);
  const n = pts.length;
  const out = new Float32Array(32);

  // Finite-difference tangents for smooth monotone spline
  const tangents = new Array<number>(n).fill(1);
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const dx = Math.max(pts[1].x - pts[0].x, 1e-4);
      tangents[i] = (pts[1].y - pts[0].y) / dx;
    } else if (i === n - 1) {
      const dx = Math.max(pts[n - 1].x - pts[n - 2].x, 1e-4);
      tangents[i] = (pts[n - 1].y - pts[n - 2].y) / dx;
    } else {
      const dx0 = Math.max(pts[i].x - pts[i - 1].x, 1e-4);
      const dx1 = Math.max(pts[i + 1].x - pts[i].x, 1e-4);
      const s0 = (pts[i].y - pts[i - 1].y) / dx0;
      const s1 = (pts[i + 1].y - pts[i].y) / dx1;
      tangents[i] = s0 * s1 <= 0 ? 0 : (s0 + s1) * 0.5;
    }
  }

  for (let i = 0; i < n; i++) {
    out[i * 4 + 0] = pts[i].x;
    out[i * 4 + 1] = pts[i].y;
    out[i * 4 + 2] = tangents[i];
    out[i * 4 + 3] = i === 0 ? n : 0;
  }
  return out;
}

export function formatParamValue(param: ParamDef, value: number): string {
  if (param.type === 'bool') return value >= 0.5 ? 'Sí' : 'No';
  if (param.type === 'enum') {
    const idx = param.values.findIndex((v) => Math.abs(v - value) < 0.01);
    return idx >= 0 && param.labels[idx] ? param.labels[idx] : String(value);
  }
  if (param.type === 'int') return `${Math.round(value)}${param.unit ? ` ${param.unit}` : ''}`;
  const decimals = param.step >= 1 ? 0 : param.step >= 0.1 ? 1 : 2;
  const formatted = Number.isInteger(value) && decimals === 0 ? String(value) : value.toFixed(decimals);
  return `${formatted}${param.unit ? ` ${param.unit}` : ''}`;
}

/** Evaluates Concat's manifest shrink expressions (e.g. "if(radius < 6, 64, radius / 3)") */
export function evaluateShrink(expr: string | undefined, params: Record<string, number>): number {
  if (!expr) return 1;
  const trimmed = expr.trim();

  const evalMath = (s: string): number => {
    const str = s.trim();
    if (str.startsWith('if(') && str.endsWith(')')) {
      const inner = str.slice(3, -1);
      // Split top-level 3 args
      const parts: string[] = [];
      let d = 0;
      let cur = '';
      for (const ch of inner) {
        if (ch === '(') d++;
        else if (ch === ')') d--;
        if (ch === ',' && d === 0) {
          parts.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      if (cur.trim()) parts.push(cur.trim());
      if (parts.length === 3) {
        const condMatch = parts[0].match(/^(.+?)(<=|>=|<|>|==)(.+)$/);
        if (condMatch) {
          const l = evalMath(condMatch[1]);
          const op = condMatch[2];
          const r = evalMath(condMatch[3]);
          const ok =
            op === '<' ? l < r : op === '>' ? l > r : op === '<=' ? l <= r : op === '>=' ? l >= r : l === r;
          return ok ? evalMath(parts[1]) : evalMath(parts[2]);
        }
      }
    }
    if (str.startsWith('abs(') && str.endsWith(')')) {
      return Math.abs(evalMath(str.slice(4, -1)));
    }
    // Simple binary + - * /
    for (const op of ['+', '-', '*', '/']) {
      let d = 0;
      for (let i = str.length - 1; i >= 0; i--) {
        const ch = str[i];
        if (ch === ')') d++;
        else if (ch === '(') d--;
        if (d === 0 && ch === op && i > 0) {
          const left = evalMath(str.slice(0, i));
          const right = evalMath(str.slice(i + 1));
          if (op === '+') return left + right;
          if (op === '-') return left - right;
          if (op === '*') return left * right;
          return right !== 0 ? left / right : 1;
        }
      }
    }
    const num = Number(str);
    if (!Number.isNaN(num)) return num;
    return params[str] ?? 1;
  };

  const raw = Math.max(1, Math.min(64, Math.floor(evalMath(trimmed))));
  // Round down to power of two (1, 2, 4, 8, 16, 32, 64)
  let pow2 = 1;
  while (pow2 * 2 <= raw) pow2 *= 2;
  return pow2;
}
