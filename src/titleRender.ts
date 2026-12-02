import { Align, TitleAnimIn, TitleAnimOut, TitleSpec, defaultTitleSpec } from './model';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInCubic(t: number): number {
  const x = clamp01(t);
  return x * x * x;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function rgbStr(c: [number, number, number], a = 1): string {
  const r = Math.round(Math.max(0, Math.min(255, c[0])));
  const g = Math.round(Math.max(0, Math.min(255, c[1])));
  const b = Math.round(Math.max(0, Math.min(255, c[2])));
  return a >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function measureTrackedWidth(ctx: CanvasRenderingContext2D, text: string, trackingPx: number): number {
  if (!text) return 0;
  if (Math.abs(trackingPx) < 0.05) {
    return ctx.measureText(text).width;
  }
  const chars = Array.from(text);
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]).width;
    if (i < chars.length - 1) total += trackingPx;
  }
  return Math.max(0, total);
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: Align,
  trackingPx: number,
  options: {
    fill: string;
    strokeWidth?: number;
    strokeColor?: string;
    shadow?: boolean;
    shadowBlur?: number;
    shadowColor?: string;
    shadowOffset?: number;
  },
): void {
  if (!text) return;
  const totalW = measureTrackedWidth(ctx, text, trackingPx);
  let startX = x;
  if (align === 'Center') startX = x - totalW * 0.5;
  else if (align === 'Right') startX = x - totalW;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';

  const renderPass = (isStroke: boolean) => {
    if (Math.abs(trackingPx) < 0.05) {
      if (isStroke) ctx.strokeText(text, startX, y);
      else ctx.fillText(text, startX, y);
      return;
    }
    let cx = startX;
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (isStroke) ctx.strokeText(ch, cx, y);
      else ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + trackingPx;
    }
  };

  ctx.save();
  if (options.shadow) {
    ctx.shadowColor = options.shadowColor ?? 'rgba(0,0,0,0.62)';
    ctx.shadowBlur = options.shadowBlur ?? 6;
    ctx.shadowOffsetX = options.shadowOffset ?? 0;
    ctx.shadowOffsetY = options.shadowOffset ?? 0;
  }

  if (options.strokeWidth && options.strokeWidth > 0.25 && options.strokeColor) {
    ctx.strokeStyle = options.strokeColor;
    ctx.lineWidth = options.strokeWidth * 2;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    renderPass(true);
  }

  ctx.fillStyle = options.fill;
  renderPass(false);
  ctx.restore();
  ctx.textAlign = prevAlign;
}

interface AnimTransformState {
  alpha: number;
  dx: number;
  dy: number;
  scale: number;
  extraTracking: number;
  glitchIntensity: number;
  visibleCharRatio: number;
}

function computeAnimState(
  spec: TitleSpec,
  clipTime: number,
  clipDur: number,
  scaleFactor: number,
  w: number,
  h: number,
): AnimTransformState {
  const safeDur = Math.max(0.2, clipDur);
  const t = Math.max(0, Math.min(safeDur, clipTime));
  const rawIn = Math.max(0, spec.animInDur ?? 0.55);
  const rawOut = Math.max(0, spec.animOutDur ?? 0.45);
  const sum = rawIn + rawOut;
  const scaleDur = sum > safeDur * 0.92 && sum > 0 ? (safeDur * 0.92) / sum : 1;
  const inDur = rawIn * scaleDur;
  const outDur = rawOut * scaleDur;

  const animIn: TitleAnimIn = spec.animIn ?? 'fade';
  const animOut: TitleAnimOut = spec.animOut ?? 'fade';

  let alpha = 1;
  let dx = 0;
  let dy = 0;
  let scale = 1;
  let extraTracking = 0;
  let glitchIntensity = 0;
  let visibleCharRatio = 1;

  // Intro
  if (animIn !== 'none' && inDur > 0.001 && t < inDur) {
    const p = clamp01(t / inDur);
    const e = easeOutCubic(p);
    switch (animIn) {
      case 'fade':
        alpha *= e;
        break;
      case 'slideUp':
        alpha *= clamp01(p * 1.5);
        dy += (1 - e) * h * 0.09;
        break;
      case 'slideDown':
        alpha *= clamp01(p * 1.5);
        dy -= (1 - e) * h * 0.09;
        break;
      case 'slideLeft':
        alpha *= clamp01(p * 1.5);
        dx += (1 - e) * w * 0.09;
        break;
      case 'slideRight':
        alpha *= clamp01(p * 1.5);
        dx -= (1 - e) * w * 0.09;
        break;
      case 'scaleZoom':
        alpha *= e;
        scale *= 0.78 + 0.22 * e;
        break;
      case 'popBounce': {
        const eb = easeOutBack(p);
        alpha *= clamp01(p * 2.2);
        scale *= Math.max(0.35, 0.55 + 0.45 * eb);
        break;
      }
      case 'trackingExpand': {
        alpha *= e;
        const delta = (spec.trackingAnim ?? 16) * scaleFactor;
        extraTracking -= (1 - e) * delta * 0.8;
        scale *= 0.96 + 0.04 * e;
        break;
      }
      case 'typewriter':
        visibleCharRatio = p;
        break;
      case 'glitchIn':
        alpha *= p < 0.12 ? 0.4 : 1;
        glitchIntensity = Math.max(glitchIntensity, 1 - p);
        break;
    }
  } else if (animIn === 'trackingExpand') {
    // Subtle continuous cinematic drift after intro settles
    const drift = clamp01((t - inDur) / Math.max(1, safeDur - inDur - outDur));
    extraTracking += drift * (spec.trackingAnim ?? 12) * 0.35 * scaleFactor;
  }

  // Outro
  const outStart = safeDur - outDur;
  if (animOut !== 'none' && outDur > 0.001 && t > outStart) {
    const p = clamp01((t - outStart) / outDur);
    const e = easeInCubic(p);
    switch (animOut) {
      case 'fade':
        alpha *= 1 - e;
        break;
      case 'slideUp':
        alpha *= 1 - clamp01(p * 1.15);
        dy -= e * h * 0.08;
        break;
      case 'slideDown':
        alpha *= 1 - clamp01(p * 1.15);
        dy += e * h * 0.08;
        break;
      case 'slideLeft':
        alpha *= 1 - clamp01(p * 1.15);
        dx -= e * w * 0.08;
        break;
      case 'slideRight':
        alpha *= 1 - clamp01(p * 1.15);
        dx += e * w * 0.08;
        break;
      case 'scaleOut':
        alpha *= 1 - e;
        scale *= 1 + e * 0.2;
        break;
      case 'trackingCollapse': {
        alpha *= 1 - e;
        const delta = (spec.trackingAnim ?? 14) * scaleFactor;
        extraTracking -= e * delta * 0.65;
        break;
      }
      case 'glitchOut':
        alpha *= 1 - p * 0.85;
        glitchIntensity = Math.max(glitchIntensity, p);
        break;
    }
  }

  return {
    alpha: clamp01(alpha),
    dx,
    dy,
    scale,
    extraTracking,
    glitchIntensity,
    visibleCharRatio,
  };
}

function defaultXForAlign(spec: TitleSpec): number {
  if (typeof spec.x === 'number' && Number.isFinite(spec.x)) return spec.x;
  if (spec.align === 'Left') return 0.06;
  if (spec.align === 'Right') return 0.94;
  return 0.5;
}

function sliceChars(text: string, ratio: number): string {
  if (ratio >= 0.999) return text;
  const chars = Array.from(text);
  const count = Math.max(0, Math.floor(chars.length * clamp01(ratio)));
  return chars.slice(0, count).join('');
}

function drawCredits(
  ctx: CanvasRenderingContext2D,
  spec: TitleSpec,
  clipTime: number,
  clipDur: number,
  w: number,
  h: number,
  scaleFactor: number,
): void {
  const fontSize = Math.max(8, spec.size * scaleFactor);
  const fontWeight = spec.fontWeight ?? 600;
  const fontFamily = spec.fontFamily || '"Segoe UI", system-ui, sans-serif';
  const lineHeightMul = spec.lineHeight ?? 1.4;
  const tracking = (spec.letterSpacing ?? 1.5) * scaleFactor;
  const lines = (spec.text || '').split('\n');
  const stepH = fontSize * lineHeightMul;
  const totalBlockH = lines.length * stepH;

  const progress = clamp01(clipTime / Math.max(0.4, clipDur));
  const startTop = h + fontSize * 0.8;
  const endTop = -totalBlockH - fontSize * 0.8;
  const blockTop = startTop + (endTop - startTop) * progress;

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = spec.align === 'Left' ? 'left' : spec.align === 'Right' ? 'right' : 'center';
  const anchorX = defaultXForAlign(spec) * w;

  if (spec.subtitle && spec.subtitle.trim()) {
    const subSize = fontSize * 0.52;
    const subY = blockTop - stepH * 0.9;
    if (subY > -subSize && subY < h + subSize) {
      const edgeFade = clamp01(Math.min(subY / (h * 0.14), (h - subY) / (h * 0.14)));
      ctx.save();
      ctx.globalAlpha = edgeFade;
      ctx.font = `700 ${subSize}px ${fontFamily}`;
      drawTrackedText(ctx, spec.subtitle, anchorX, subY, spec.align, tracking * 1.4, {
        fill: rgbStr(spec.accentColor ?? [180, 186, 200]),
        shadow: spec.shadow,
        shadowBlur: 4 * scaleFactor,
      });
      ctx.restore();
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const ly = blockTop + i * stepH;
    if (ly < -stepH || ly > h + stepH) continue;
    const edgeFade = clamp01(Math.min(ly / (h * 0.15), (h - ly) / (h * 0.15)));
    const isRoleHeading = lines[i].length > 0 && lines[i] === lines[i].toUpperCase() && lines[i].length < 28 && !/\d/.test(lines[i]);
    const lineSize = isRoleHeading ? fontSize * 0.66 : fontSize;
    const lineWeight = isRoleHeading ? Math.max(600, fontWeight) : fontWeight;
    ctx.save();
    ctx.globalAlpha = edgeFade;
    ctx.font = `${lineWeight} ${lineSize}px ${fontFamily}`;
    drawTrackedText(
      ctx,
      lines[i],
      anchorX,
      ly,
      spec.align,
      isRoleHeading ? tracking * 1.5 : tracking,
      {
        fill: isRoleHeading
          ? rgbStr(spec.accentColor ?? [185, 192, 206])
          : rgbStr(spec.color),
        strokeWidth: (spec.strokeWidth ?? 0) * scaleFactor,
        strokeColor: rgbStr(spec.strokeColor ?? [0, 0, 0]),
        shadow: spec.shadow,
        shadowBlur: 5 * scaleFactor,
        shadowOffset: 2 * scaleFactor,
      },
    );
    ctx.restore();
  }
  ctx.restore();
}

export function drawAdvancedTitleToCanvas(
  ctx: CanvasRenderingContext2D,
  rawSpec: TitleSpec,
  clipTime: number,
  clipDur: number,
  w: number,
  h: number,
): void {
  const spec = defaultTitleSpec(rawSpec);
  const scaleFactor = h / 1080;
  const preset = spec.presetKind ?? 'basic';

  if (preset === 'credits') {
    drawCredits(ctx, spec, clipTime, clipDur, w, h, scaleFactor);
    return;
  }

  const anim = computeAnimState(spec, clipTime, clipDur, scaleFactor, w, h);
  if (anim.alpha <= 0.004) return;

  const fontSize = Math.max(6, spec.size * scaleFactor);
  const fontWeight = spec.fontWeight ?? 600;
  const fontFamily = spec.fontFamily || '"Segoe UI", system-ui, sans-serif';
  const lineHeightMul = spec.lineHeight ?? 1.24;
  const tracking = (spec.letterSpacing ?? 0) * scaleFactor + anim.extraTracking;
  const accent = spec.accentColor ?? [61, 139, 240];

  // Typewriter progressive text slicing
  const rawText = spec.text || '';
  const isTypewriter = preset === 'typewriter' || spec.animIn === 'typewriter';
  let displayText = rawText;
  let showCursor = false;
  if (isTypewriter) {
    const typingRatio = spec.animIn === 'typewriter'
      ? anim.visibleCharRatio
      : clamp01(clipTime / Math.max(0.6, Math.min(clipDur * 0.72, 2.2)));
    displayText = sliceChars(rawText, typingRatio);
    const blink = Math.floor(clipTime * 2.4) % 2 === 0;
    showCursor = blink && clipTime < Math.max(0.2, clipDur - (spec.animOutDur ?? 0.3));
  }

  const lines = displayText.split('\n');
  if (showCursor && lines.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1]}|`;
  }

  const hasSub = Boolean(spec.subtitle && spec.subtitle.trim().length > 0);
  const subSize = Math.max(5, fontSize * (preset === 'cinematic' ? 0.34 : preset === 'lowerThird' ? 0.56 : 0.48));
  const subFont = `${preset === 'cinematic' ? 500 : 500} ${subSize}px ${fontFamily}`;
  const mainFont = `${fontWeight} ${fontSize}px ${fontFamily}`;

  ctx.save();
  ctx.font = mainFont;
  let maxMainW = 0;
  for (const line of lines) {
    maxMainW = Math.max(maxMainW, measureTrackedWidth(ctx, line, tracking));
  }
  const mainLineH = fontSize * lineHeightMul;
  const mainBlockH = lines.length * mainLineH;

  let subW = 0;
  if (hasSub) {
    ctx.font = subFont;
    subW = measureTrackedWidth(ctx, spec.subtitle!.trim(), tracking * (preset === 'cinematic' ? 1.4 : 0.6));
  }

  // Extra space for social badge / avatar
  const socialExtraLeft =
    preset === 'socialHandle'
      ? fontSize * 1.15
      : preset === 'socialSubscribe'
        ? fontSize * 1.15
        : 0;
  const socialExtraRight = preset === 'socialSubscribe' ? fontSize * 4.1 : 0;

  const contentW = Math.max(maxMainW, subW) + socialExtraLeft + socialExtraRight;
  const subGap = hasSub ? subSize * 0.65 : 0;
  const contentH = mainBlockH + (hasSub ? subSize + subGap : 0);

  const anchorX = defaultXForAlign(spec) * w;
  const anchorY = spec.y * h;

  const padX = (spec.bgPaddingX ?? 28) * scaleFactor;
  const padY = (spec.bgPaddingY ?? 14) * scaleFactor;
  const boxW = contentW + padX * 2;
  const boxH = contentH + padY * 2;

  let boxLeft = anchorX - boxW * 0.5;
  if (spec.align === 'Left') boxLeft = anchorX - padX;
  else if (spec.align === 'Right') boxLeft = anchorX - boxW + padX;
  const boxTop = anchorY - boxH * 0.5;

  // Draw Callout Connector BEFORE transforming the text box so target stays anchored on the object
  if (preset === 'callout') {
    const targetX = (spec.calloutTargetX ?? 0.34) * w;
    const targetY = (spec.calloutTargetY ?? 0.62) * h;
    const introP = easeOutCubic(clamp01(clipTime / Math.max(0.25, spec.animInDur ?? 0.6)));
    const boxEdgeX =
      targetX < boxLeft
        ? boxLeft + anim.dx
        : targetX > boxLeft + boxW
          ? boxLeft + boxW + anim.dx
          : boxLeft + boxW * 0.5 + anim.dx;
    const boxEdgeY = boxTop + boxH * 0.5 + anim.dy;
    const elbowX = targetX + (boxEdgeX - targetX) * 0.45;
    const elbowY = boxEdgeY;

    ctx.save();
    ctx.globalAlpha = anim.alpha;
    const pulse = 1 + 0.18 * Math.sin(clipTime * 5.0);
    // Outer ring at target
    ctx.strokeStyle = rgbStr(accent, 0.45);
    ctx.lineWidth = Math.max(1.2, 3 * scaleFactor);
    ctx.beginPath();
    ctx.arc(targetX, targetY, 15 * scaleFactor * pulse, 0, Math.PI * 2);
    ctx.stroke();

    // Inner dot at target
    ctx.fillStyle = rgbStr(accent, 1);
    ctx.beginPath();
    ctx.arc(targetX, targetY, 6.5 * scaleFactor, 0, Math.PI * 2);
    ctx.fill();

    // Animated two-segment connector line
    const seg1Len = Math.hypot(elbowX - targetX, elbowY - targetY);
    const seg2Len = Math.hypot(boxEdgeX - elbowX, boxEdgeY - elbowY);
    const totalLen = Math.max(1, seg1Len + seg2Len);
    const drawnLen = totalLen * introP;

    ctx.strokeStyle = rgbStr(accent, 0.95);
    ctx.lineWidth = Math.max(1.2, 3.2 * scaleFactor);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(targetX, targetY);
    if (drawnLen <= seg1Len) {
      const f = drawnLen / Math.max(1, seg1Len);
      ctx.lineTo(targetX + (elbowX - targetX) * f, targetY + (elbowY - targetY) * f);
    } else {
      ctx.lineTo(elbowX, elbowY);
      const f = Math.min(1, (drawnLen - seg1Len) / Math.max(1, seg2Len));
      ctx.lineTo(elbowX + (boxEdgeX - elbowX) * f, elbowY + (boxEdgeY - elbowY) * f);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Glitch periodic micro-bursts for glitch preset
  let glitchBoost = anim.glitchIntensity;
  if (preset === 'glitch') {
    const slot = Math.floor(clipTime * 14);
    const r = hash01(slot);
    if (r > 0.78) glitchBoost = Math.max(glitchBoost, (r - 0.78) * 3.8);
  }

  // Neon flicker at startup
  let neonFlicker = 1;
  if (preset === 'neon' && clipTime < 0.75) {
    const f = hash01(Math.floor(clipTime * 28));
    neonFlicker = clipTime < 0.25 ? (f > 0.35 ? 0.95 : 0.25) : 0.7 + 0.3 * f;
  }

  ctx.save();
  ctx.globalAlpha = anim.alpha * neonFlicker;

  const pivotX = boxLeft + boxW * 0.5;
  const pivotY = boxTop + boxH * 0.5;
  ctx.translate(pivotX + anim.dx, pivotY + anim.dy);
  ctx.scale(anim.scale, anim.scale);
  ctx.translate(-pivotX, -pivotY);

  // Background Box / Pill
  if (spec.bgEnabled) {
    const radius = Math.min(boxH * 0.5, (spec.bgRadius ?? 12) * scaleFactor);
    const bgCol = spec.bgColor ?? [14, 16, 22];
    const bgAlpha = spec.bgOpacity ?? 0.78;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(boxLeft, boxTop, boxW, boxH, Math.max(0, radius));
    ctx.fillStyle = rgbStr(bgCol, bgAlpha);
    ctx.fill();
    if (preset === 'callout' || preset === 'socialHandle' || preset === 'socialSubscribe') {
      ctx.strokeStyle = rgbStr(accent, 0.6);
      ctx.lineWidth = Math.max(1, 2 * scaleFactor);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Lower Third Accent Bars / Rules
  if (preset === 'lowerThird') {
    const barProgress = easeOutCubic(clamp01(clipTime / Math.max(0.25, spec.animInDur ?? 0.55)));
    if (spec.templateId === 'lt-minimal') {
      const lineY = boxTop + boxH - 4 * scaleFactor;
      const lineW = (boxW - padX * 0.4) * barProgress;
      ctx.fillStyle = rgbStr(accent, 0.95);
      ctx.fillRect(boxLeft + padX * 0.2, lineY, lineW, Math.max(1.5, 4 * scaleFactor));
    } else {
      const barW = Math.max(2, 6 * scaleFactor);
      const barH = (boxH - padY * 0.6) * barProgress;
      const barX = spec.align === 'Right' ? boxLeft + boxW - barW - 4 * scaleFactor : boxLeft + 6 * scaleFactor;
      const barY = boxTop + padY * 0.3 + ((boxH - padY * 0.6) - barH) * 0.5;
      ctx.fillStyle = rgbStr(accent, 1);
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, barW * 0.5);
      ctx.fill();
    }
  }

  // Text positioning inside box
  const textStartY = boxTop + padY + mainLineH * 0.5;
  let textAnchorX = anchorX;
  if (spec.align === 'Left') {
    textAnchorX = boxLeft + padX + socialExtraLeft;
  } else if (spec.align === 'Center' && (socialExtraLeft > 0 || socialExtraRight > 0)) {
    textAnchorX = boxLeft + padX + socialExtraLeft + Math.max(maxMainW, subW) * 0.5;
  } else if (spec.align === 'Right') {
    textAnchorX = boxLeft + boxW - padX - socialExtraRight;
  }

  // Social Avatar & Subscribe Button
  if (preset === 'socialHandle' || preset === 'socialSubscribe') {
    const avR = fontSize * 0.42;
    const avX = boxLeft + padX + avR;
    const avY = boxTop + boxH * 0.5;
    ctx.save();
    ctx.fillStyle = rgbStr(accent, 1);
    ctx.beginPath();
    ctx.arc(avX, avY, avR, 0, Math.PI * 2);
    ctx.fill();

    // Inner emblem
    ctx.fillStyle = '#ffffff';
    if (spec.socialPlatform === 'youtube' || preset === 'socialSubscribe') {
      const pr = avR * 0.45;
      ctx.beginPath();
      ctx.moveTo(avX - pr * 0.55, avY - pr * 0.75);
      ctx.lineTo(avX + pr * 0.85, avY);
      ctx.lineTo(avX - pr * 0.55, avY + pr * 0.75);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.font = `700 ${avR * 1.05}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const emblem = spec.socialPlatform === 'tiktok' ? '♪' : spec.socialPlatform === 'x' ? '𝕏' : '@';
      ctx.fillText(emblem, avX, avY + avR * 0.04);
    }
    ctx.restore();
  }

  if (preset === 'socialSubscribe') {
    const clickTime = Math.min(clipDur * 0.5, 1.85);
    const isClicked = clipTime >= clickTime;
    const clickAge = clipTime - clickTime;
    const clickPop = isClicked && clickAge < 0.25 ? 1 - 0.12 * Math.sin((clickAge / 0.25) * Math.PI) : 1;

    const btnW = fontSize * 3.55;
    const btnH = Math.max(fontSize * 1.12, boxH * 0.58);
    const btnX = boxLeft + boxW - padX - btnW;
    const btnY = boxTop + (boxH - btnH) * 0.5;

    ctx.save();
    ctx.translate(btnX + btnW * 0.5, btnY + btnH * 0.5);
    ctx.scale(clickPop, clickPop);
    ctx.translate(-(btnX + btnW * 0.5), -(btnY + btnH * 0.5));

    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, btnH * 0.5);
    ctx.fillStyle = isClicked ? 'rgba(62,64,74,0.95)' : rgbStr(accent, 1);
    ctx.fill();

    ctx.font = `700 ${fontSize * 0.42}px ${fontFamily}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = isClicked ? 'SUSCRITO ✓  🔔' : 'SUSCRIBIRSE';
    ctx.fillText(label, btnX + btnW * 0.5, btnY + btnH * 0.52);
    ctx.restore();
  }

  // Main lines rendering (with Neon glow or Glitch RGB split when active)
  ctx.font = mainFont;
  ctx.textBaseline = 'middle';
  const strokeW = (spec.strokeWidth ?? 0) * scaleFactor;
  const strokeCol = rgbStr(spec.strokeColor ?? [0, 0, 0]);

  for (let i = 0; i < lines.length; i++) {
    const ly = textStartY + i * mainLineH;
    const lineStr = lines[i];

    if (glitchBoost > 0.02) {
      const shift = glitchBoost * 18 * scaleFactor * (hash01(Math.floor(clipTime * 40) + i) - 0.5) * 2;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      drawTrackedText(ctx, lineStr, textAnchorX - shift, ly, spec.align, tracking, {
        fill: 'rgba(255, 42, 109, 0.85)',
      });
      drawTrackedText(ctx, lineStr, textAnchorX + shift, ly, spec.align, tracking, {
        fill: 'rgba(5, 217, 232, 0.85)',
      });
      ctx.restore();
    }

    if (preset === 'neon') {
      // Outer neon bloom pass
      drawTrackedText(ctx, lineStr, textAnchorX, ly, spec.align, tracking, {
        fill: rgbStr(accent, 0.9),
        shadow: true,
        shadowBlur: 26 * scaleFactor,
        shadowColor: rgbStr(accent, 0.95),
        shadowOffset: 0,
      });
      // Bright inner core
      drawTrackedText(ctx, lineStr, textAnchorX, ly, spec.align, tracking, {
        fill: rgbStr(spec.color),
        strokeWidth: strokeW,
        strokeColor: strokeCol,
        shadow: true,
        shadowBlur: 10 * scaleFactor,
        shadowColor: rgbStr(accent, 0.85),
        shadowOffset: 0,
      });
    } else {
      drawTrackedText(ctx, lineStr, textAnchorX, ly, spec.align, tracking, {
        fill: rgbStr(spec.color),
        strokeWidth: strokeW,
        strokeColor: strokeCol,
        shadow: spec.shadow,
        shadowBlur: 5 * scaleFactor,
        shadowOffset: 2.2 * scaleFactor,
      });
    }
  }

  // Cinematic divider rule
  if (preset === 'cinematic' && hasSub) {
    const ruleP = easeOutCubic(clamp01(clipTime / Math.max(0.3, spec.animInDur ?? 0.8)));
    const ruleW = Math.max(maxMainW * 0.55, subW * 1.15) * ruleP;
    const ruleY = textStartY + (lines.length - 1) * mainLineH + mainLineH * 0.56;
    let ruleX = textAnchorX - ruleW * 0.5;
    if (spec.align === 'Left') ruleX = textAnchorX;
    else if (spec.align === 'Right') ruleX = textAnchorX - ruleW;
    ctx.fillStyle = rgbStr(accent, 0.85);
    ctx.fillRect(ruleX, ruleY, ruleW, Math.max(1, 2.2 * scaleFactor));
  }

  // Subtitle rendering
  if (hasSub) {
    const subY =
      preset === 'cinematic'
        ? textStartY + (lines.length - 1) * mainLineH + mainLineH * 0.56 + subSize * 0.95
        : textStartY + (lines.length - 1) * mainLineH + mainLineH * 0.5 + subGap + subSize * 0.42;
    ctx.font = subFont;
    ctx.textBaseline = 'middle';
    const subCol =
      preset === 'cinematic'
        ? rgbStr(accent, 0.95)
        : preset === 'lowerThird'
          ? rgbStr([210, 216, 228], 0.92)
          : rgbStr(spec.color, 0.78);
    drawTrackedText(
      ctx,
      spec.subtitle!.trim(),
      textAnchorX,
      subY,
      spec.align,
      tracking * (preset === 'cinematic' ? 1.4 : 0.6),
      {
        fill: subCol,
        shadow: spec.shadow,
        shadowBlur: 4 * scaleFactor,
        shadowOffset: 1.5 * scaleFactor,
      },
    );
  }

  ctx.restore();
  ctx.restore();
}
