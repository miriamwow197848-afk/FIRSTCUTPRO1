import { PACKAGES_BY_ID } from './catalog';
import {
  Clip,
  Id,
  Project,
  SafeZoneGuide,
  allocId,
  appendClip,
  connectAt,
  createEmptyProject,
  defaultTitleSpec,
  relayout,
} from '../model';
import type { AppliedLayer, TransitionConfig } from '../types/effects';
import { buildDefaultParams } from '../utils/sampleMedia';

export type ProjectTemplateId =
  | 'adventure-travel'
  | 'romantic-wedding'
  | 'instagram-reels'
  | 'tiktok-viral'
  | 'youtube-16-9'
  | 'intimate-night';

export interface ProjectTemplateSlotPreview {
  label: string;
  dur: number;
}

export interface ProjectTemplateMeta {
  id: ProjectTemplateId;
  name: string;
  category: string;
  tagline: string;
  description: string;
  aspect: '16:9' | '9:16';
  fps: number;
  defaultSafeZone: SafeZoneGuide;
  accentHex: string;
  secondaryHex: string;
  rhythmSummary: string;
  filtersSummary: string;
  transitionsSummary: string;
  titlesSummary: string;
  slotCount: number;
  defaultMainTitle: string;
  defaultSubtitle: string;
  slots: ProjectTemplateSlotPreview[];
}

export const PROJECT_TEMPLATES: ProjectTemplateMeta[] = [
  {
    id: 'adventure-travel',
    name: 'Aventuras / Viajes',
    category: 'Dinámico',
    tagline: 'Cortes rápidos, color vibrante y títulos de ruta',
    description:
      'Ritmo ágil con transiciones de empuje y zoom rápido, filtros de color vibrante y rótulos de ubicación y fecha.',
    aspect: '16:9',
    fps: 30,
    defaultSafeZone: 'none',
    accentHex: '#38BDF8',
    secondaryHex: '#F59E0B',
    rhythmSummary: 'Cortes dinámicos · 1.5–2.4 s',
    filtersSummary: 'Vivid, Landscape Pop, Tropical + Lens Flare',
    transitionsSummary: 'Push, Zoom rápido, Whip Pan',
    titlesSummary: 'Titular épico + ubicación y fecha',
    slotCount: 5,
    defaultMainTitle: 'EXPEDICIÓN NORTE',
    defaultSubtitle: 'PIRINEOS · 14 OCT · 2.480 M',
    slots: [
      { label: '01 · Apertura paisaje', dur: 2.2 },
      { label: '02 · Acción rápida', dur: 1.6 },
      { label: '03 · Plano detalle', dur: 1.8 },
      { label: '04 · Clímax / cima', dur: 1.5 },
      { label: '05 · Cierre atardecer', dur: 2.4 },
    ],
  },
  {
    id: 'romantic-wedding',
    name: 'Romántico / Boda',
    category: 'Cinematográfico',
    tagline: 'Ritmo pausado, luz cálida y tipografía serif',
    description:
      'Cadencia suave a 24p con disoluciones sedosas, filtros Golden Hour / Dreamy y tipografía editorial elegante.',
    aspect: '16:9',
    fps: 24,
    defaultSafeZone: 'none',
    accentHex: '#F4A261',
    secondaryHex: '#E9C46A',
    rhythmSummary: 'Ritmo pausado · 4.2–5.0 s',
    filtersSummary: 'Golden Hour, Dreamy, Soft Light + Light Leak',
    transitionsSummary: 'Disolución suave, Blur Dissolve, Fuga de luz',
    titlesSummary: 'Tipografía Serif clásica (Georgia)',
    slotCount: 4,
    defaultMainTitle: 'Laura & Mateo',
    defaultSubtitle: '24 DE JUNIO · JARDINES DE ARANJUEZ',
    slots: [
      { label: '01 · Retrato luz dorada', dur: 4.5 },
      { label: '02 · Detalle / manos', dur: 4.2 },
      { label: '03 · Mirada / movimiento', dur: 4.8 },
      { label: '04 · Abrazo final', dur: 5.0 },
    ],
  },
  {
    id: 'instagram-reels',
    name: 'Instagram Reels',
    category: 'Vertical 9:16',
    tagline: 'Cortes cortos, estética limpia y guías de zona segura',
    description:
      'Formato vertical 1080×1920 con cortes rápidos, look limpio luminoso y guías activas para no tapar textos con la interfaz.',
    aspect: '9:16',
    fps: 30,
    defaultSafeZone: 'instagram-reels',
    accentHex: '#E879F9',
    secondaryHex: '#FB7185',
    rhythmSummary: 'Cortes cortos · 1.4–1.8 s',
    filtersSummary: 'Clean, Fresh, Luminous',
    transitionsSummary: 'Whip Pan, Slide, Dissolve',
    titlesSummary: 'Títulos centrados en zona segura IG + @usuario',
    slotCount: 5,
    defaultMainTitle: '3 LUGARES SECRETOS',
    defaultSubtitle: '@tu_perfil',
    slots: [
      { label: '01 · Gancho visual', dur: 1.6 },
      { label: '02 · Escena 1', dur: 1.4 },
      { label: '03 · Escena 2', dur: 1.5 },
      { label: '04 · Escena 3', dur: 1.4 },
      { label: '05 · Cierre CTA', dur: 1.8 },
    ],
  },
  {
    id: 'tiktok-viral',
    name: 'TikTok',
    category: 'Vertical 9:16',
    tagline: 'Gancho en 2 s, Beat Shake / RGB y subtítulos nativos',
    description:
      'Impacto visual inmediato en los primeros 2 segundos con efectos rítmicos (Beat Shake, Flash, RGB) y cajas de texto estilo nativo.',
    aspect: '9:16',
    fps: 30,
    defaultSafeZone: 'tiktok',
    accentHex: '#2DD4BF',
    secondaryHex: '#F43F5E',
    rhythmSummary: 'Gancho 0–2 s · Cortes 1.3–1.8 s',
    filtersSummary: 'Beat Shake, Flash, RGB Flash, Beat Pulse',
    transitionsSummary: 'Flash, RGB Split Wipe, Zoom Blur',
    titlesSummary: 'Gancho superior + subtítulos grandes en caja nativa',
    slotCount: 5,
    defaultMainTitle: 'NO VAS A CREER ESTO',
    defaultSubtitle: 'Mira hasta el final ↓',
    slots: [
      { label: '01 · Gancho (0–1.8 s)', dur: 1.8 },
      { label: '02 · Impacto ritmo', dur: 1.3 },
      { label: '03 · Cambio plano', dur: 1.4 },
      { label: '04 · Zoom / detalle', dur: 1.3 },
      { label: '05 · Remate final', dur: 1.8 },
    ],
  },
  {
    id: 'youtube-16-9',
    name: 'YouTube (16:9)',
    category: 'Creadores',
    tagline: 'Intro + Tercio inferior + Outro con 2 marcos sugeridos',
    description:
      'Estructura completa para canal: apertura con título, bloques con tercio inferior y pantalla final con 2 huecos PiP y recordatorio de suscripción.',
    aspect: '16:9',
    fps: 30,
    defaultSafeZone: 'youtube',
    accentHex: '#EF4444',
    secondaryHex: '#F87171',
    rhythmSummary: 'Intro + Desarrollo + Outro (20 s)',
    filtersSummary: 'Clean, Cinematic Contrast',
    transitionsSummary: 'Slide, Disolución, Fundido a negro',
    titlesSummary: 'Intro + Tercio inferior + Tarjeta Suscribirse',
    slotCount: 6,
    defaultMainTitle: 'GUÍA COMPLETA EN 4 PASOS',
    defaultSubtitle: 'Tu Nombre · Canal Oficial',
    slots: [
      { label: '01 · Intro gancho', dur: 3.5 },
      { label: '02 · Bloque A', dur: 4.5 },
      { label: '03 · Bloque B', dur: 4.5 },
      { label: '04 · Fondo Outro', dur: 7.0 },
      { label: '05 · Vídeo sugerido 1 (PiP)', dur: 6.0 },
      { label: '06 · Vídeo sugerido 2 (PiP)', dur: 6.0 },
    ],
  },
  {
    id: 'intimate-night',
    name: 'Íntimo / Sensual / Nocturno',
    category: 'Atmósfera',
    tagline: 'Luz tenue, grano fino, viñeta y neón discreto',
    description:
      'Estética cinematográfica nocturna con After Hours y Soft Light, grano orgánico, destellos suaves y títulos minimalistas en blanco cálido o neón tenue.',
    aspect: '16:9',
    fps: 24,
    defaultSafeZone: 'none',
    accentHex: '#FB7185',
    secondaryHex: '#FBBF24',
    rhythmSummary: 'Ritmo lento · 4.6–5.2 s',
    filtersSummary: 'After Hours, Soft Light, Night, Film Grain, Viñeta',
    transitionsSummary: 'Blur Dissolve, Fuga de luz, Fundido a negro',
    titlesSummary: 'Blanco cálido minimalista + neón discreto',
    slotCount: 4,
    defaultMainTitle: 'medianoche',
    defaultSubtitle: 'LUZ TENUE · CAPÍTULO PRIVADO',
    slots: [
      { label: '01 · Atmósfera tenue', dur: 4.6 },
      { label: '02 · Silueta / contraluz', dur: 4.8 },
      { label: '03 · Destello cercano', dur: 4.6 },
      { label: '04 · Desvanecimiento final', dur: 5.2 },
    ],
  },
];

export const PROJECT_TEMPLATES_BY_ID = new Map<ProjectTemplateId, ProjectTemplateMeta>(
  PROJECT_TEMPLATES.map((t) => [t.id, t]),
);

function makeLayer(
  packageId: string,
  intensity = 85,
  paramOverrides?: Record<string, number>,
): AppliedLayer | null {
  const pkg = PACKAGES_BY_ID.get(packageId);
  if (!pkg) return null;
  const params = buildDefaultParams(pkg);
  if (paramOverrides) {
    Object.assign(params, paramOverrides);
  }
  return {
    uid: `${packageId}-${Math.random().toString(36).slice(2, 8)}`,
    packageId,
    enabled: true,
    intensity,
    params,
  };
}

function applyTransition(
  clip: Clip,
  packageId: string,
  duration: number,
): void {
  const pkg = PACKAGES_BY_ID.get(packageId);
  clip.transitionIn = duration;
  if (pkg) {
    clip.transitionConfig = {
      packageId: pkg.id,
      duration,
      params: buildDefaultParams(pkg),
    } satisfies Omit<TransitionConfig, 'progress'>;
  }
}

export interface BuildTemplateOptions {
  name: string;
  eventId?: string;
  eventName?: string;
  aspectOverride?: '16:9' | '9:16';
  safeZoneOverride?: SafeZoneGuide;
  mainTitle?: string;
  subtitle?: string;
}

export function buildProjectFromTemplate(
  templateId: ProjectTemplateId,
  opts: BuildTemplateOptions,
): Project {
  const meta = PROJECT_TEMPLATES_BY_ID.get(templateId) ?? PROJECT_TEMPLATES[0];
  const aspect = opts.aspectOverride ?? meta.aspect;
  const isVertical = aspect === '9:16';
  const width = isVertical ? 1080 : 1920;
  const height = isVertical ? 1920 : 1080;
  const mainTitle = (opts.mainTitle ?? meta.defaultMainTitle).trim() || meta.defaultMainTitle;
  const subtitle = (opts.subtitle ?? meta.defaultSubtitle).trim() || meta.defaultSubtitle;
  const safeZone = opts.safeZoneOverride ?? meta.defaultSafeZone;
  const sizeScale = isVertical ? 0.52 : 1;

  const p = createEmptyProject(opts.name.trim() || meta.name, {
    eventId: opts.eventId,
    eventName: opts.eventName,
    width,
    height,
    fps: meta.fps,
    templateId: meta.id,
    safeZone,
    autoSettings: false,
  });

  const addPrimarySlot = (
    slotIndex: number,
    label: string,
    hint: string,
    dur: number,
    layerSpecs: (AppliedLayer | null)[],
    transition?: { pkgId: string; dur: number },
  ): Clip => {
    const id = appendClip(
      p,
      {
        type: 'placeholder',
        spec: {
          slotIndex,
          label,
          hint,
          accentHex: meta.accentHex,
          templateId: meta.id,
        },
      },
      `Hueco ${String(slotIndex).padStart(2, '0')} · ${label.replace(/^\d+\s*·\s*/, '')}`,
      dur,
      1.0,
      0,
    );
    const clip = p.primary.find((c) => c.id === id)!;
    const layers = layerSpecs.filter((l): l is AppliedLayer => l !== null);
    if (layers.length > 0) clip.gpuLayers = layers;
    if (transition && p.primary.length > 1) {
      applyTransition(clip, transition.pkgId, transition.dur);
    }
    return clip;
  };

  if (meta.id === 'adventure-travel') {
    const s1 = addPrimarySlot(1, 'Apertura paisaje', 'Arrastra plano general o dron', 2.2, [
      makeLayer('concat.vivid', 80),
      makeLayer('concat.lens-flare', 45),
    ]);
    const s2 = addPrimarySlot(
      2,
      'Acción rápida',
      'Arrastra clip de movimiento',
      1.6,
      [makeLayer('concat.landscape-pop', 85)],
      { pkgId: 'concat.push', dur: 0.45 },
    );
    addPrimarySlot(
      3,
      'Plano detalle',
      'Arrastra detalle o mapa',
      1.8,
      [makeLayer('concat.vivid', 75)],
      { pkgId: 'concat.zoom-transition', dur: 0.4 },
    );
    const s4 = addPrimarySlot(
      4,
      'Clímax / cima',
      'Arrastra toma épica',
      1.5,
      [makeLayer('concat.tropical', 70), makeLayer('concat.lens-flare', 40)],
      { pkgId: 'concat.whip-pan', dur: 0.4 },
    );
    addPrimarySlot(
      5,
      'Cierre atardecer',
      'Arrastra plano final',
      2.4,
      [makeLayer('concat.landscape-pop', 80)],
      { pkgId: 'concat.zoom-transition', dur: 0.45 },
    );
    relayout(p);

    connectAt(
      p,
      s1.start + 0.15,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'cine-trailer',
          presetKind: 'cinematic',
          text: mainTitle,
          subtitle,
          size: Math.round(92 * sizeScale),
          color: [255, 255, 255],
          accentColor: [56, 189, 248],
          align: 'Center',
          y: 0.48,
          fontFamily: 'Impact, "Arial Black", sans-serif',
          fontWeight: 800,
          letterSpacing: Math.round(8 * sizeScale),
          trackingAnim: Math.round(10 * sizeScale),
          animIn: 'scaleZoom',
          animOut: 'fade',
          animInDur: 0.45,
          animOutDur: 0.35,
        }),
      },
      'Título Aventura',
      2.0,
      1.0,
      false,
      1,
    );

    connectAt(
      p,
      s2.start + 0.2,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'lt-editorial',
          presetKind: 'lowerThird',
          text: subtitle.split('·')[0]?.trim() || 'RUTA NORTE',
          subtitle: subtitle.split('·').slice(1).join(' · ').trim() || '14 OCT · 2.480 M',
          size: Math.round(52 * sizeScale),
          color: [255, 255, 255],
          accentColor: [245, 158, 11],
          align: 'Left',
          x: 0.07,
          y: 0.81,
          bgEnabled: true,
          bgColor: [12, 18, 28],
          bgOpacity: 0.78,
          bgRadius: 8,
          animIn: 'slideRight',
          animOut: 'slideLeft',
          animInDur: 0.4,
          animOutDur: 0.35,
        }),
      },
      'Ubicación y Fecha',
      2.6,
      1.0,
      false,
      1,
    );

    connectAt(
      p,
      s4.start + 0.2,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'callout-pin',
          presetKind: 'callout',
          text: 'PUNTO CULMINANTE',
          subtitle: 'ALTITUD MÁXIMA',
          size: Math.round(38 * sizeScale),
          color: [236, 254, 255],
          accentColor: [56, 189, 248],
          align: 'Left',
          x: 0.56,
          y: 0.26,
          calloutTargetX: 0.35,
          calloutTargetY: 0.58,
          bgEnabled: true,
          bgColor: [10, 18, 28],
          bgOpacity: 0.85,
          bgRadius: 28,
          animIn: 'popBounce',
          animOut: 'fade',
        }),
      },
      'Etiqueta Ruta',
      2.2,
      1.0,
      false,
      1,
    );
  } else if (meta.id === 'romantic-wedding') {
    const s1 = addPrimarySlot(1, 'Retrato luz dorada', 'Arrastra plano principal cálido', 4.5, [
      makeLayer('concat.golden-hour', 82),
    ]);
    addPrimarySlot(
      2,
      'Detalle / manos',
      'Arrastra primer plano íntimo',
      4.2,
      [makeLayer('concat.dreamy', 72)],
      { pkgId: 'concat.dissolve', dur: 1.2 },
    );
    addPrimarySlot(
      3,
      'Mirada / movimiento',
      'Arrastra clip en cámara lenta',
      4.8,
      [makeLayer('concat.soft-light', 76), makeLayer('concat.light-leak', 35)],
      { pkgId: 'concat.blur-dissolve', dur: 1.2 },
    );
    const s4 = addPrimarySlot(
      4,
      'Abrazo final',
      'Arrastra escena de cierre',
      5.0,
      [makeLayer('concat.golden-hour', 78), makeLayer('concat.dreamy', 45)],
      { pkgId: 'concat.light-leak-transition', dur: 1.0 },
    );
    relayout(p);

    connectAt(
      p,
      s1.start + 0.4,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'cine-epic',
          presetKind: 'cinematic',
          text: mainTitle,
          subtitle,
          size: Math.round(98 * sizeScale),
          color: [255, 246, 232],
          accentColor: [233, 196, 106],
          align: 'Center',
          y: 0.5,
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontWeight: 500,
          letterSpacing: Math.round(10 * sizeScale),
          trackingAnim: Math.round(14 * sizeScale),
          animIn: 'trackingExpand',
          animOut: 'fade',
          animInDur: 1.1,
          animOutDur: 0.9,
        }),
      },
      'Título Romántico Serif',
      3.8,
      1.0,
      false,
      1,
    );

    connectAt(
      p,
      s4.start + 1.0,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'cine-epic',
          presetKind: 'cinematic',
          text: 'PARA SIEMPRE',
          subtitle,
          size: Math.round(64 * sizeScale),
          color: [255, 246, 232],
          accentColor: [244, 162, 97],
          align: 'Center',
          y: 0.78,
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontWeight: 400,
          letterSpacing: Math.round(12 * sizeScale),
          trackingAnim: Math.round(8 * sizeScale),
          animIn: 'fade',
          animOut: 'fade',
          animInDur: 0.9,
          animOutDur: 0.9,
        }),
      },
      'Cierre Serif',
      3.5,
      1.0,
      false,
      1,
    );
  } else if (meta.id === 'instagram-reels') {
    const s1 = addPrimarySlot(1, 'Gancho visual', 'Arrastra clip vertical 9:16', 1.6, [
      makeLayer('concat.clean', 75),
    ]);
    addPrimarySlot(
      2,
      'Escena 1',
      'Arrastra corte rápido 1',
      1.4,
      [makeLayer('concat.fresh', 72)],
      { pkgId: 'concat.whip-pan', dur: 0.35 },
    );
    const s3 = addPrimarySlot(
      3,
      'Escena 2',
      'Arrastra corte rápido 2',
      1.5,
      [makeLayer('concat.luminous', 68)],
      { pkgId: 'concat.slide', dur: 0.35 },
    );
    addPrimarySlot(
      4,
      'Escena 3',
      'Arrastra corte rápido 3',
      1.4,
      [makeLayer('concat.clean', 75)],
      { pkgId: 'concat.dissolve', dur: 0.3 },
    );
    const s5 = addPrimarySlot(
      5,
      'Cierre CTA',
      'Arrastra toma final',
      1.8,
      [makeLayer('concat.fresh', 75)],
      { pkgId: 'concat.whip-pan', dur: 0.35 },
    );
    relayout(p);

    connectAt(
      p,
      s1.start + 0.05,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'cine-reveal',
          presetKind: 'cinematic',
          text: mainTitle,
          subtitle: 'DESLIZA Y GUARDA',
          size: Math.round(48 * (isVertical ? 1 : 1.4)),
          color: [255, 255, 255],
          accentColor: [232, 121, 249],
          align: 'Center',
          x: 0.48,
          y: 0.42,
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontWeight: 800,
          letterSpacing: 3,
          bgEnabled: true,
          bgColor: [16, 16, 22],
          bgOpacity: 0.72,
          bgRadius: 16,
          bgPaddingX: 28,
          bgPaddingY: 16,
          animIn: 'popBounce',
          animOut: 'fade',
          animInDur: 0.35,
          animOutDur: 0.25,
        }),
      },
      'Titular Zona Segura IG',
      2.6,
      1.0,
      false,
      1,
    );

    connectAt(
      p,
      s3.start + 0.1,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'lt-pill',
          presetKind: 'lowerThird',
          text: 'ESTÉTICA LIMPIA',
          subtitle: 'Dentro de zona segura',
          size: Math.round(36 * (isVertical ? 1 : 1.4)),
          color: [255, 255, 255],
          accentColor: [251, 113, 133],
          align: 'Center',
          x: 0.46,
          y: 0.64,
          bgEnabled: true,
          bgColor: [18, 18, 24],
          bgOpacity: 0.82,
          bgRadius: 36,
          animIn: 'slideUp',
          animOut: 'fade',
          animInDur: 0.3,
          animOutDur: 0.25,
        }),
      },
      'Subtítulo Seguro IG',
      2.2,
      1.0,
      false,
      1,
    );

    connectAt(
      p,
      s5.start,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'social-handle',
          presetKind: 'socialHandle',
          text: subtitle.startsWith('@') ? subtitle : `@${subtitle.replace(/\s+/g, '_').toLowerCase()}`,
          subtitle: 'Sígueme en Reels',
          size: Math.round(34 * (isVertical ? 1 : 1.4)),
          color: [255, 255, 255],
          accentColor: [232, 121, 249],
          align: 'Left',
          x: 0.12,
          y: 0.68,
          bgEnabled: true,
          bgColor: [18, 18, 26],
          bgOpacity: 0.88,
          bgRadius: 40,
          socialPlatform: 'instagram',
          animIn: 'popBounce',
          animOut: 'fade',
          animInDur: 0.3,
          animOutDur: 0.25,
        }),
      },
      'Tarjeta @Instagram',
      1.7,
      1.0,
      false,
      1,
    );
  } else if (meta.id === 'tiktok-viral') {
    const s1 = addPrimarySlot(1, 'Gancho (0–1.8 s)', 'Arrastra gancho impactante', 1.8, [
      makeLayer('concat.beat-shake', 65),
      makeLayer('concat.flash', 45),
    ]);
    const s2 = addPrimarySlot(
      2,
      'Impacto ritmo',
      'Arrastra corte al beat',
      1.3,
      [makeLayer('concat.rgb-flash', 60)],
      { pkgId: 'concat.flash-transition', dur: 0.25 },
    );
    const s3 = addPrimarySlot(
      3,
      'Cambio plano',
      'Arrastra escena dinámica',
      1.4,
      [makeLayer('concat.beat-pulse', 70)],
      { pkgId: 'concat.rgb-split-wipe', dur: 0.3 },
    );
    addPrimarySlot(
      4,
      'Zoom / detalle',
      'Arrastra detalle clave',
      1.3,
      [makeLayer('concat.zoom-pulse', 75)],
      { pkgId: 'concat.zoom-blur-transition', dur: 0.3 },
    );
    const s5 = addPrimarySlot(
      5,
      'Remate final',
      'Arrastra cierre viral',
      1.8,
      [makeLayer('concat.flash', 50)],
      { pkgId: 'concat.flash-transition', dur: 0.25 },
    );
    relayout(p);

    // 0-2s visual hook box
    connectAt(
      p,
      s1.start,
      {
        type: 'title',
        spec: defaultTitleSpec({
          presetKind: 'basic',
          text: mainTitle,
          subtitle: '',
          size: Math.round(46 * (isVertical ? 1 : 1.45)),
          color: [16, 18, 22],
          accentColor: [45, 212, 191],
          align: 'Center',
          x: 0.47,
          y: 0.28,
          shadow: false,
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontWeight: 900,
          bgEnabled: true,
          bgColor: [255, 255, 255],
          bgOpacity: 0.96,
          bgRadius: 16,
          bgPaddingX: 28,
          bgPaddingY: 14,
          animIn: 'popBounce',
          animOut: 'scaleOut',
          animInDur: 0.25,
          animOutDur: 0.2,
        }),
      },
      'Gancho TikTok (0-2s)',
      1.9,
      1.0,
      false,
      1,
    );

    // Large native centered subtitle 1
    connectAt(
      p,
      s2.start + 0.05,
      {
        type: 'title',
        spec: defaultTitleSpec({
          presetKind: 'basic',
          text: 'EL TRUCO ESTÁ AQUÍ',
          subtitle: '',
          size: Math.round(48 * (isVertical ? 1 : 1.45)),
          color: [255, 255, 255],
          accentColor: [244, 63, 94],
          align: 'Center',
          x: 0.46,
          y: 0.56,
          shadow: false,
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontWeight: 800,
          strokeWidth: 4,
          strokeColor: [12, 12, 16],
          bgEnabled: true,
          bgColor: [244, 63, 94],
          bgOpacity: 0.92,
          bgRadius: 14,
          bgPaddingX: 26,
          bgPaddingY: 12,
          animIn: 'popBounce',
          animOut: 'fade',
          animInDur: 0.2,
          animOutDur: 0.18,
        }),
      },
      'Subtítulo Nativo 1',
      1.4,
      1.0,
      false,
      1,
    );

    // Large native centered subtitle 2
    connectAt(
      p,
      s3.start + 0.25,
      {
        type: 'title',
        spec: defaultTitleSpec({
          presetKind: 'basic',
          text: 'MIRA EL RESULTADO',
          subtitle: '',
          size: Math.round(48 * (isVertical ? 1 : 1.45)),
          color: [16, 18, 22],
          accentColor: [45, 212, 191],
          align: 'Center',
          x: 0.46,
          y: 0.56,
          shadow: false,
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontWeight: 900,
          bgEnabled: true,
          bgColor: [45, 212, 191],
          bgOpacity: 0.95,
          bgRadius: 14,
          bgPaddingX: 26,
          bgPaddingY: 12,
          animIn: 'popBounce',
          animOut: 'fade',
          animInDur: 0.2,
          animOutDur: 0.18,
        }),
      },
      'Subtítulo Nativo 2',
      1.9,
      1.0,
      false,
      1,
    );

    connectAt(
      p,
      s5.start,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'social-handle',
          presetKind: 'socialHandle',
          text: subtitle,
          subtitle: 'Guárdalo para después',
          size: Math.round(36 * (isVertical ? 1 : 1.4)),
          color: [255, 255, 255],
          accentColor: [45, 212, 191],
          align: 'Center',
          x: 0.46,
          y: 0.66,
          bgEnabled: true,
          bgColor: [16, 18, 22],
          bgOpacity: 0.9,
          bgRadius: 24,
          socialPlatform: 'tiktok',
          animIn: 'slideUp',
          animOut: 'fade',
          animInDur: 0.25,
          animOutDur: 0.2,
        }),
      },
      'CTA TikTok',
      1.75,
      1.0,
      false,
      1,
    );
  } else if (meta.id === 'youtube-16-9') {
    const s1 = addPrimarySlot(1, 'Intro gancho', 'Arrastra clip de intro (3.5 s)', 3.5, [
      makeLayer('concat.clean', 70),
    ]);
    const s2 = addPrimarySlot(
      2,
      'Bloque A (Presentación)',
      'Arrastra vídeo principal A',
      4.5,
      [makeLayer('concat.fresh', 55)],
      { pkgId: 'concat.slide', dur: 0.5 },
    );
    addPrimarySlot(
      3,
      'Bloque B (Desarrollo)',
      'Arrastra vídeo principal B',
      4.5,
      [makeLayer('concat.clean', 60)],
      { pkgId: 'concat.dissolve', dur: 0.6 },
    );
    const s4 = addPrimarySlot(
      4,
      'Fondo Pantalla Final',
      'Arrastra fondo o clip para Outro',
      7.0,
      [makeLayer('concat.soft-light', 45), makeLayer('concat.vignette', 55)],
      { pkgId: 'concat.fade-black', dur: 0.7 },
    );
    relayout(p);

    // Intro title on V2
    connectAt(
      p,
      s1.start + 0.3,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'cine-reveal',
          presetKind: 'cinematic',
          text: mainTitle,
          subtitle,
          size: Math.round(84 * sizeScale),
          color: [255, 255, 255],
          accentColor: [239, 68, 68],
          align: 'Center',
          y: 0.48,
          fontFamily: '"Segoe UI", system-ui, sans-serif',
          fontWeight: 800,
          letterSpacing: Math.round(6 * sizeScale),
          animIn: 'slideUp',
          animOut: 'fade',
          animInDur: 0.55,
          animOutDur: 0.45,
        }),
      },
      'Intro YouTube',
      2.9,
      1.0,
      false,
      1,
    );

    // Lower Third on V2 anchored to s2
    connectAt(
      p,
      s2.start + 0.6,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'lt-editorial',
          presetKind: 'lowerThird',
          text: subtitle.split('·')[0]?.trim() || 'Tu Nombre',
          subtitle: subtitle.split('·').slice(1).join(' · ').trim() || 'Creador · Canal Oficial',
          size: Math.round(56 * sizeScale),
          color: [255, 255, 255],
          accentColor: [239, 68, 68],
          align: 'Left',
          x: 0.07,
          y: 0.79,
          bgEnabled: true,
          bgColor: [14, 16, 22],
          bgOpacity: 0.82,
          bgRadius: 8,
          animIn: 'slideRight',
          animOut: 'slideLeft',
          animInDur: 0.45,
          animOutDur: 0.4,
        }),
      },
      'Tercio Inferior YouTube',
      3.5,
      1.0,
      false,
      1,
    );

    // Outro header title on V2
    connectAt(
      p,
      s4.start + 0.5,
      {
        type: 'title',
        spec: defaultTitleSpec({
          presetKind: 'basic',
          text: 'SIGUE VIENDO',
          subtitle: 'VÍDEOS RECOMENDADOS PARA TI',
          size: Math.round(48 * sizeScale),
          color: [255, 255, 255],
          accentColor: [239, 68, 68],
          align: 'Center',
          y: 0.14,
          fontWeight: 700,
          letterSpacing: Math.round(6 * sizeScale),
          animIn: 'fade',
          animOut: 'fade',
        }),
      },
      'Cabecera Outro',
      6.0,
      1.0,
      false,
      1,
    );

    // Outro Suggested Video 1 PiP Placeholder on V3
    const pip1Id = allocId(p);
    p.connected.push({
      id: pip1Id,
      kind: {
        type: 'placeholder',
        spec: {
          slotIndex: 5,
          label: 'Vídeo sugerido 1',
          hint: 'Arrastra el vídeo anterior aquí',
          accentHex: '#EF4444',
          templateId: meta.id,
        },
      },
      lane: 2,
      start: s4.start + 0.5,
      dur: 6.0,
      srcIn: 0,
      anchor: s4.id,
      offset: 0.5,
      volume: 0,
      fadeIn: 0,
      fadeOut: 0,
      enabled: true,
      muted: true,
      transitionIn: 0,
      name: 'Hueco 05 · Vídeo sugerido 1',
      transform: {
        x: isVertical ? 0 : -0.23,
        y: isVertical ? -0.15 : -0.02,
        scale: isVertical ? 0.44 : 0.36,
        rotation: 0,
      },
    });

    // Outro Suggested Video 2 PiP Placeholder on V4
    const pip2Id = allocId(p);
    p.connected.push({
      id: pip2Id,
      kind: {
        type: 'placeholder',
        spec: {
          slotIndex: 6,
          label: 'Vídeo sugerido 2',
          hint: 'Arrastra el siguiente vídeo aquí',
          accentHex: '#EF4444',
          templateId: meta.id,
        },
      },
      lane: 3,
      start: s4.start + 0.5,
      dur: 6.0,
      srcIn: 0,
      anchor: s4.id,
      offset: 0.5,
      volume: 0,
      fadeIn: 0,
      fadeOut: 0,
      enabled: true,
      muted: true,
      transitionIn: 0,
      name: 'Hueco 06 · Vídeo sugerido 2',
      transform: {
        x: isVertical ? 0 : 0.23,
        y: isVertical ? 0.14 : -0.02,
        scale: isVertical ? 0.44 : 0.36,
        rotation: 0,
      },
    });

    // Subscribe reminder on V5
    connectAt(
      p,
      s4.start + 0.5,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'social-subscribe',
          presetKind: 'socialSubscribe',
          text: '¡Suscríbete al canal!',
          subtitle: 'Activa la campanita para nuevos vídeos',
          size: Math.round(42 * sizeScale),
          color: [255, 255, 255],
          accentColor: [239, 68, 68],
          align: 'Center',
          x: 0.5,
          y: 0.82,
          bgEnabled: true,
          bgColor: [20, 20, 24],
          bgOpacity: 0.92,
          bgRadius: 44,
          socialPlatform: 'youtube',
          animIn: 'slideUp',
          animOut: 'fade',
        }),
      },
      'Recordatorio Suscripción',
      6.0,
      1.0,
      false,
      4,
    );
  } else {
    // intimate-night
    const s1 = addPrimarySlot(1, 'Atmósfera tenue', 'Arrastra plano nocturno suave', 4.6, [
      makeLayer('concat.after-hours', 80),
      makeLayer('concat.film-grain', 38),
      makeLayer('concat.vignette', 62),
    ]);
    addPrimarySlot(
      2,
      'Silueta / contraluz',
      'Arrastra clip con luz cálida tenue',
      4.8,
      [
        makeLayer('concat.soft-light', 78),
        makeLayer('concat.halation', 46),
        makeLayer('concat.vignette', 55),
      ],
      { pkgId: 'concat.blur-dissolve', dur: 1.2 },
    );
    const s3 = addPrimarySlot(
      3,
      'Destello cercano',
      'Arrastra primer plano íntimo',
      4.6,
      [
        makeLayer('concat.night', 72),
        makeLayer('concat.bloom-pulse', 42),
        makeLayer('concat.film-grain', 35),
      ],
      { pkgId: 'concat.light-leak-transition', dur: 1.1 },
    );
    addPrimarySlot(
      4,
      'Desvanecimiento final',
      'Arrastra escena final nocturna',
      5.2,
      [
        makeLayer('concat.moody', 78),
        makeLayer('concat.light-leak', 32),
        makeLayer('concat.vignette', 68),
      ],
      { pkgId: 'concat.fade-black', dur: 1.3 },
    );
    relayout(p);

    connectAt(
      p,
      s1.start + 0.5,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'cine-epic',
          presetKind: 'cinematic',
          text: mainTitle,
          subtitle,
          size: Math.round(86 * sizeScale),
          color: [250, 240, 224],
          accentColor: [251, 113, 133],
          align: 'Center',
          y: 0.5,
          fontFamily: 'Georgia, "Times New Roman", serif',
          fontWeight: 400,
          letterSpacing: Math.round(14 * sizeScale),
          trackingAnim: Math.round(10 * sizeScale),
          animIn: 'trackingExpand',
          animOut: 'fade',
          animInDur: 1.2,
          animOutDur: 1.0,
        }),
      },
      'Título Blanco Cálido',
      3.8,
      1.0,
      false,
      1,
    );

    connectAt(
      p,
      s3.start + 0.7,
      {
        type: 'title',
        spec: defaultTitleSpec({
          templateId: 'neon-electric',
          presetKind: 'neon',
          text: 'after hours',
          subtitle: '',
          size: Math.round(68 * sizeScale),
          color: [255, 242, 244],
          accentColor: [251, 113, 133],
          align: 'Center',
          y: 0.76,
          fontFamily: '"Trebuchet MS", Helvetica, sans-serif',
          fontWeight: 500,
          letterSpacing: Math.round(10 * sizeScale),
          strokeWidth: 1,
          strokeColor: [251, 113, 133],
          animIn: 'fade',
          animOut: 'fade',
          animInDur: 1.0,
          animOutDur: 1.0,
        }),
      },
      'Neón Discreto',
      3.4,
      1.0,
      false,
      1,
    );
  }

  relayout(p);
  return p;
}
