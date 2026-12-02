import {
  SubtitleCue,
  SubtitleStylePresetId,
  SubtitleTrackStyle,
  createSubtitleTrackStyle,
} from './model';

export interface SubtitlePresetCardMeta {
  id: SubtitleStylePresetId;
  name: string;
  badge: string;
  desc: string;
}

export const SUBTITLE_PRESET_CARDS: SubtitlePresetCardMeta[] = [
  {
    id: 'hormozi',
    name: 'Hormozi Viral',
    badge: 'Top Reels',
    desc: 'Mayúsculas contundentes con palabra activa en amarillo brillante',
  },
  {
    id: 'tiktok-pill',
    name: 'TikTok Pill',
    badge: 'Caja blanca',
    desc: 'Pastilla blanca estilo nativo con resaltado dinámico',
  },
  {
    id: 'karaoke-neon',
    name: 'Karaoke Neón',
    badge: 'Neón',
    desc: 'Trazo grueso oscuro y resaltado verde neón palabra a palabra',
  },
  {
    id: 'cine-clean',
    name: 'Cine Clásico',
    badge: 'Serif',
    desc: 'Tipografía serif elegante en crema cálido con trazo fino',
  },
  {
    id: 'youtube-contrast',
    name: 'YouTube Contraste',
    badge: 'Legible',
    desc: 'Fondo oscuro semitransparente pensado para vlogs y tutoriales',
  },
  {
    id: 'minimal',
    name: 'Minimalista',
    badge: 'Limpio',
    desc: 'Subtítulo discreto con lectura limpia sin saturar la imagen',
  },
];

function rgbStr(rgb: [number, number, number], alpha = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0])));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1])));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2])));
  return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

export function drawSubtitlesToCanvas(
  ctx: CanvasRenderingContext2D,
  cues: SubtitleCue[] | undefined,
  style: SubtitleTrackStyle | undefined,
  t: number,
  w: number,
  h: number,
): void {
  if (!cues || cues.length === 0) return;
  const s = style ?? createSubtitleTrackStyle('hormozi');
  if (s.enabled === false) return;

  const cue = cues.find((c) => t >= c.start - 1e-4 && t < c.start + c.dur - 1e-4);
  if (!cue || !cue.text.trim()) return;

  const rawText = s.uppercase ? cue.text.toUpperCase() : cue.text;
  const words = rawText.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const unit = Math.min(w, h) / 1080;
  const pxSize = Math.max(14, Math.round(s.fontSize * unit));
  const weight =
    s.presetId === 'hormozi' || s.presetId === 'karaoke-neon'
      ? 900
      : s.presetId === 'cine-clean' || s.presetId === 'minimal'
        ? 600
        : 800;

  ctx.save();
  ctx.font = `${weight} ${pxSize}px ${s.fontFamily || '"Segoe UI", system-ui, sans-serif'}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const spaceW = ctx.measureText(' ').width;
  const maxLineW = w * 0.86;

  interface WordToken {
    word: string;
    wordIdx: number;
    width: number;
  }
  const lines: { tokens: WordToken[]; totalWidth: number }[] = [];
  let curTokens: WordToken[] = [];
  let curW = 0;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const ww = ctx.measureText(word).width;
    const nextW = curTokens.length === 0 ? ww : curW + spaceW + ww;
    if (curTokens.length > 0 && nextW > maxLineW) {
      lines.push({ tokens: curTokens, totalWidth: curW });
      curTokens = [{ word, wordIdx: i, width: ww }];
      curW = ww;
    } else {
      curTokens.push({ word, wordIdx: i, width: ww });
      curW = nextW;
    }
  }
  if (curTokens.length > 0) {
    lines.push({ tokens: curTokens, totalWidth: curW });
  }

  const activeWordIdx =
    s.wordHighlight && words.length > 0
      ? Math.min(
          words.length - 1,
          Math.max(0, Math.floor(((t - cue.start) / Math.max(0.05, cue.dur)) * words.length)),
        )
      : -1;

  // Entrance pop micro-animation (first 0.11s)
  const localT = Math.max(0, t - cue.start);
  const popScale =
    s.presetId === 'hormozi' || s.presetId === 'tiktok-pill' || s.presetId === 'karaoke-neon'
      ? localT < 0.09
        ? 0.9 + (localT / 0.09) * 0.12
        : 1.0
      : 1.0;

  const lineH = pxSize * 1.28;
  const blockH = lines.length * lineH;
  const desiredCenterY = Math.max(
    blockH * 0.5 + pxSize * 0.45,
    Math.min(h - blockH * 0.5 - pxSize * 0.45, s.y * h),
  );
  const firstLineCenterY = desiredCenterY - blockH * 0.5 + lineH * 0.5;

  const padX = pxSize * 0.38;
  const padY = pxSize * 0.16;
  const pillRadius = pxSize * 0.24;
  const strokePx = Math.max(0, s.strokeWidth * unit);

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const cy = firstLineCenterY + li * lineH;

    if (s.bgOpacity > 0.01) {
      ctx.save();
      ctx.translate(w * 0.5, cy);
      ctx.scale(popScale, popScale);
      ctx.fillStyle = rgbStr(s.bgColor, s.bgOpacity);
      const bx = -(line.totalWidth * 0.5 + padX);
      const by = -(pxSize * 0.52 + padY);
      const bw = line.totalWidth + padX * 2;
      const bh = pxSize * 1.04 + padY * 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, pillRadius);
      ctx.fill();
      ctx.restore();
    }

    let cursorX = w * 0.5 - (line.totalWidth * popScale) * 0.5;
    for (let ti = 0; ti < line.tokens.length; ti++) {
      const tok = line.tokens[ti];
      const scaledW = tok.width * popScale;
      const wx = cursorX + scaledW * 0.5;
      const isActive = tok.wordIdx === activeWordIdx;
      const wordScale =
        popScale *
        (isActive && (s.presetId === 'hormozi' || s.presetId === 'karaoke-neon') ? 1.08 : 1.0);

      ctx.save();
      ctx.translate(wx, cy);
      ctx.scale(wordScale, wordScale);

      if (s.presetId !== 'tiktok-pill') {
        ctx.shadowColor = 'rgba(0,0,0,0.75)';
        ctx.shadowBlur = Math.max(3, pxSize * 0.14);
        ctx.shadowOffsetY = Math.max(1.5, pxSize * 0.06);
      }

      if (strokePx > 0.5) {
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = strokePx;
        ctx.strokeStyle = rgbStr(s.strokeColor, 1);
        ctx.strokeText(tok.word, 0, 0);
      }

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = rgbStr(isActive ? s.highlightColor : s.color, 1);
      ctx.fillText(tok.word, 0, 0);
      ctx.restore();

      cursorX += scaledW + spaceW * popScale;
    }
  }

  ctx.restore();
}
