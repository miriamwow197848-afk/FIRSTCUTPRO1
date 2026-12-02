import { MediaItem, SAMPLE_RATE, computePeaks } from '../media';
import type { Id } from '../model';
import audioManifestRaw from './audioManifest.json';

type ManifestEntry = { duration: number; peaks: number[] };
const AUDIO_MANIFEST = audioManifestRaw as Record<string, ManifestEntry>;

export type SoundCategory =
  | 'Música — Acción y Épica'
  | 'Música — Romántica y Emotiva'
  | 'Música — Naturaleza y Relax'
  | 'Música — Urbana, Reels y Lo-Fi'
  | 'Música — Tensión y Misterio'
  | 'SFX — Transiciones y Whooshes'
  | 'SFX — Impactos y Cinemático'
  | 'SFX — Naturaleza y Clima'
  | 'SFX — Foley y Cotidiano'
  | 'SFX — Tecnología y UI'
  | 'SFX — Ambiente y Ciudad';

export const SOUND_CATEGORIES: SoundCategory[] = [
  'Música — Acción y Épica',
  'Música — Romántica y Emotiva',
  'Música — Naturaleza y Relax',
  'Música — Urbana, Reels y Lo-Fi',
  'Música — Tensión y Misterio',
  'SFX — Transiciones y Whooshes',
  'SFX — Impactos y Cinemático',
  'SFX — Naturaleza y Clima',
  'SFX — Foley y Cotidiano',
  'SFX — Tecnología y UI',
  'SFX — Ambiente y Ciudad',
];

export type SoundPresetKind = 'music' | 'sfx' | 'ambient';

export interface SoundPreset {
  id: string;
  name: string;
  category: SoundCategory;
  kind: SoundPresetKind;
  duration: number;
  bpm?: number;
  templateIds?: string[];
  tags: string[];
  accentHex: string;
  description: string;
  audioFile: string;
}

interface SoundPresetSeed {
  id: string;
  name: string;
  category: SoundCategory;
  kind: SoundPresetKind;
  bpm?: number;
  templateIds?: string[];
  tags: string[];
  accentHex: string;
  description: string;
}

const PRESET_SEEDS: SoundPresetSeed[] = [
  // ======================== MÚSICA — ACCIÓN Y ÉPICA ========================
  {
    id: 'music-adventure',
    name: 'Horizonte Épico (Guitarra y Orquesta)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 120,
    templateIds: ['adventure-travel'],
    tags: ['aventura', 'viajes', 'acción', 'épico', 'orquesta', 'guitarra', 'drones'],
    accentHex: '#38BDF8',
    description: 'Guitarra acústica enérgica combinada con arreglos orquestales luminosos para viajes y drones.',
  },
  {
    id: 'music-epic-trailer',
    name: 'Cinemato (Tráiler Orquestal)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 112,
    tags: ['épico', 'tráiler', 'cine', 'acción', 'heroico', 'orquesta'],
    accentHex: '#F97316',
    description: 'Producción cinematográfica con percusión potente y cuerdas épicas para tráilers y entradas.',
  },
  {
    id: 'music-action-chase',
    name: 'Furia Táctica (Persecución)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 140,
    tags: ['acción', 'persecución', 'furia', 'combate', 'adrenalina'],
    accentHex: '#EF4444',
    description: 'Ritmo acelerado e intenso con pegada agresiva ideal para escenas de persecución y montaje rápido.',
  },
  {
    id: 'music-sport-adrenaline',
    name: 'Espíritu Deportivo (Adrenalina)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 132,
    tags: ['deporte', 'fitness', 'acción', 'energía', 'competición'],
    accentHex: '#FB7185',
    description: 'Pista dinámica y motivadora con pulso deportivo para resúmenes atléticos, motor y fitness.',
  },
  {
    id: 'music-heroic-brass',
    name: 'El Campeón (Victoria Épica)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 108,
    tags: ['campeón', 'victoria', 'épico', 'superación', 'logro'],
    accentHex: '#F59E0B',
    description: 'Tema triunfal e inspirador para finales de proyecto, premiaciones y momentos heroicos.',
  },
  {
    id: 'music-cyber-battle',
    name: 'Pulso Dubstep (Acción Sci-Fi)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 140,
    tags: ['dubstep', 'cyberpunk', 'acción', 'gaming', 'electrónica'],
    accentHex: '#D946EF',
    description: 'Bajos modulados y sintetizadores contundentes para vídeos gaming, VFX y acción futurista.',
  },
  {
    id: 'music-hybrid-rock',
    name: 'Agente Secreto (Rock Acción)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 136,
    tags: ['rock', 'espía', 'motor', 'acción', 'guitarras'],
    accentHex: '#EA580C',
    description: 'Guitarras eléctricas con espíritu de thriller de espías y batería contundente.',
  },
  {
    id: 'music-fantasy-epic',
    name: 'Reino Fantástico (Banda Sonora)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 105,
    tags: ['fantasía', 'orquesta', 'cine', 'aventura', 'banda sonora'],
    accentHex: '#A855F7',
    description: 'Banda sonora orquestal de fantasía con arcos amplios y atmósfera cinematográfica.',
  },
  {
    id: 'music-action-powerful',
    name: 'Impacto Poderoso (Clímax)',
    category: 'Música — Acción y Épica',
    kind: 'music',
    bpm: 126,
    tags: ['poderoso', 'clímax', 'épico', 'batalla', 'tráiler'],
    accentHex: '#B91C1C',
    description: 'Crescendo dramático y enérgico para clímax de acción, batallas o presentaciones de alto impacto.',
  },

  // ======================== MÚSICA — ROMÁNTICA Y EMOTIVA ========================
  {
    id: 'music-romantic',
    name: 'Una Carta para Ti (Piano Romántico)',
    category: 'Música — Romántica y Emotiva',
    kind: 'music',
    bpm: 78,
    templateIds: ['romantic-wedding'],
    tags: ['romántica', 'boda', 'piano', 'amor', 'carta', 'emotiva'],
    accentHex: '#F4A261',
    description: 'Piano solista delicado y muy expresivo ideal para historias de amor, votos y bodas.',
  },
  {
    id: 'music-passion',
    name: 'Sonido de Pasión (Melodía Íntima)',
    category: 'Música — Romántica y Emotiva',
    kind: 'music',
    bpm: 82,
    tags: ['pasión', 'romántica', 'boda', 'amor', 'sensible'],
    accentHex: '#F472B6',
    description: 'Melodía cálida y envolvente para momentos de cercanía, retratos y recuerdos especiales.',
  },
  {
    id: 'music-sweetheart',
    name: 'Dulce Compañía (Indie Acústico)',
    category: 'Música — Romántica y Emotiva',
    kind: 'music',
    bpm: 88,
    tags: ['romántica', 'dulce', 'pareja', 'indie', 'feliz'],
    accentHex: '#FB7185',
    description: 'Instrumentación lo-fi cálida y nostálgica con aire tierno para vlogs en pareja y recuerdos.',
  },
  {
    id: 'music-romantic-strings',
    name: 'Piano Melancólico (Emoción Pura)',
    category: 'Música — Romántica y Emotiva',
    kind: 'music',
    bpm: 70,
    tags: ['triste', 'emotiva', 'piano', 'drama', 'despedida'],
    accentHex: '#A78BFA',
    description: 'Piano sentimental lento para escenas dramáticas, documentales humanos o reflexiones.',
  },
  {
    id: 'music-acoustic-love',
    name: 'Solo la Bondad (Guitarra Acústica)',
    category: 'Música — Romántica y Emotiva',
    kind: 'music',
    bpm: 92,
    tags: ['guitarra', 'acústica', 'boda', 'familia', 'cálida'],
    accentHex: '#F59E0B',
    description: 'Arpegios reales de guitarra acústica con timbre natural y cercano para vídeos familiares.',
  },
  {
    id: 'music-nostalgia',
    name: 'Hojas de Otoño (Nostalgia)',
    category: 'Música — Romántica y Emotiva',
    kind: 'music',
    bpm: 74,
    tags: ['otoño', 'nostalgia', 'piano', 'emotiva', 'recuerdos'],
    accentHex: '#D97706',
    description: 'Pieza instrumental otoñal serena y conmovedora para narraciones y viajes en el tiempo.',
  },
  {
    id: 'music-intimate',
    name: 'Gnossienne No. 1 (Satie · Piano Cine)',
    category: 'Música — Romántica y Emotiva',
    kind: 'music',
    bpm: 66,
    templateIds: ['minimal-cinematic'],
    tags: ['clásica', 'satie', 'minimalista', 'piano', 'cine', 'arte'],
    accentHex: '#E5C07B',
    description: 'Clásico atemporal de Erik Satie al piano solo para cine de autor, arte y moda minimalista.',
  },
  {
    id: 'music-wedding-spring',
    name: 'La Primavera (Vivaldi · Clásica Alegre)',
    category: 'Música — Romántica y Emotiva',
    kind: 'music',
    bpm: 112,
    tags: ['vivaldi', 'clásica', 'boda', 'primavera', 'violín', 'elegante'],
    accentHex: '#FBBF24',
    description: 'Interpretación clásica vibrante para celebraciones elegantes, eventos y bodas de día.',
  },

  // ======================== MÚSICA — NATURALEZA Y RELAX ========================
  {
    id: 'music-relax-zen',
    name: 'Lluvia y Meditación (Zen)',
    category: 'Música — Naturaleza y Relax',
    kind: 'music',
    bpm: 62,
    tags: ['relax', 'zen', 'meditación', 'lluvia', 'spa', 'calma'],
    accentHex: '#34D399',
    description: 'Atmósfera suave con lluvia sutil y texturas relajantes para yoga, meditación y descanso.',
  },
  {
    id: 'music-nature-river',
    name: 'Paz como un Río (Ambient Acústico)',
    category: 'Música — Naturaleza y Relax',
    kind: 'music',
    bpm: 72,
    tags: ['río', 'naturaleza', 'paz', 'paisajes', 'suave'],
    accentHex: '#10B981',
    description: 'Melodía contemplativa y fluida perfecta para paisajes de agua, montañas y amaneceres.',
  },
  {
    id: 'music-relax-clouds',
    name: 'Entre Nubes (Calma Etérea)',
    category: 'Música — Naturaleza y Relax',
    kind: 'music',
    bpm: 68,
    tags: ['nubes', 'cielo', 'relax', 'ambient', 'dormir'],
    accentHex: '#6EE7B7',
    description: 'Colchón ambiental aéreo con armonías suaves para timelapses de nubes y secuencias tranquilas.',
  },
  {
    id: 'music-relax-unwind',
    name: 'Desconexión Total (Unwind)',
    category: 'Música — Naturaleza y Relax',
    kind: 'music',
    bpm: 75,
    tags: ['unwind', 'relax', 'descanso', 'chill', 'bienestar'],
    accentHex: '#2DD4BF',
    description: 'Tema cálido sin estridencias diseñado para acompañar narraciones de bienestar y calma.',
  },
  {
    id: 'music-nature-flute',
    name: 'Flauta de Pan en el Bosque (Celta)',
    category: 'Música — Naturaleza y Relax',
    kind: 'music',
    bpm: 80,
    tags: ['flauta', 'bosque', 'celta', 'naturaleza', 'folk'],
    accentHex: '#059669',
    description: 'Flauta melódica orgánica con aire medieval y campestre ideal para rutas de senderismo.',
  },
  {
    id: 'music-nature-wind',
    name: 'Brisa de Verano (Piano Suave)',
    category: 'Música — Naturaleza y Relax',
    kind: 'music',
    bpm: 78,
    tags: ['verano', 'brisa', 'naturaleza', 'suave', 'campo'],
    accentHex: '#84CC16',
    description: 'Base instrumental luminosa y serena evocando tardes soleadas al aire libre.',
  },
  {
    id: 'music-baroque-ambient',
    name: 'Nieve Derretida (Barroco Ambiental)',
    category: 'Música — Naturaleza y Relax',
    kind: 'music',
    bpm: 70,
    tags: ['nieve', 'invierno', 'ambient', 'barroco', 'relax'],
    accentHex: '#93C5FD',
    description: 'Fusión ambiental cristalina de timbre clásico para documentales de invierno y naturaleza.',
  },
  {
    id: 'music-desert-chill',
    name: 'Dunas del Desierto (Ambient Exótico)',
    category: 'Música — Naturaleza y Relax',
    kind: 'music',
    bpm: 76,
    tags: ['desierto', 'ambient', 'viajes', 'exótico', 'meditación'],
    accentHex: '#FBBF24',
    description: 'Textura ambiental espaciosa con aire árido y místico para planos aéreos y documentales.',
  },

  // ======================== MÚSICA — URBANA, REELS Y LO-FI ========================
  {
    id: 'music-reels',
    name: 'Progressive House (Reels & Shorts)',
    category: 'Música — Urbana, Reels y Lo-Fi',
    kind: 'music',
    bpm: 124,
    templateIds: ['social-reels'],
    tags: ['house', 'reels', 'shorts', 'moda', 'moderno', 'verano'],
    accentHex: '#FF4F87',
    description: 'Track house moderno con ritmo bailable limpio ideal para Reels, moda, fitness y lifestyle.',
  },
  {
    id: 'music-tiktok',
    name: 'Electro Mix 128 BPM (TikTok)',
    category: 'Música — Urbana, Reels y Lo-Fi',
    kind: 'music',
    bpm: 128,
    templateIds: ['tiktok-viral'],
    tags: ['electro', 'tiktok', 'viral', 'cortes', '128bpm', 'baile'],
    accentHex: '#22D3EE',
    description: 'Base electrónica directa con batería definida para sincronizar cortes rápidos y transiciones.',
  },
  {
    id: 'music-youtube',
    name: 'Tarde Soleada (Vlog & YouTube)',
    category: 'Música — Urbana, Reels y Lo-Fi',
    kind: 'music',
    bpm: 96,
    templateIds: ['youtube-vlog'],
    tags: ['vlog', 'youtube', 'alegre', 'verano', 'locución'],
    accentHex: '#F97316',
    description: 'Ritmo amable y positivo de estilo indie-chill ideal como fondo debajo de voz en YouTube.',
  },
  {
    id: 'music-lofi-study',
    name: 'Lo-Fi Cinematográfico (Chill Beat)',
    category: 'Música — Urbana, Reels y Lo-Fi',
    kind: 'music',
    bpm: 84,
    tags: ['lofi', 'chill', 'beat', 'estudio', 'vlog'],
    accentHex: '#38BDF8',
    description: 'Beat lo-fi con textura cálida y batería relajada para tutoriales, tecnología y vlogs diarios.',
  },
  {
    id: 'music-lofi-coffee',
    name: 'Mellow Café Vibe (Jazz Lounge)',
    category: 'Música — Urbana, Reels y Lo-Fi',
    kind: 'music',
    bpm: 88,
    tags: ['café', 'jazz', 'lounge', 'lofi', 'gastronomía'],
    accentHex: '#D97706',
    description: 'Jazz instrumental relajado con aroma de cafetería perfecto para cocina, café y lifestyle.',
  },
  {
    id: 'music-funk-groove',
    name: 'Groove Urbano (Funk)',
    category: 'Música — Urbana, Reels y Lo-Fi',
    kind: 'music',
    bpm: 108,
    tags: ['funk', 'groove', 'dinámico', 'comercial', 'moda'],
    accentHex: '#EAB308',
    description: 'Bajo funk con mucha personalidad para unboxings, reviews dinámicas y vídeos de producto.',
  },
  {
    id: 'music-deep-house',
    name: 'Deep House Nocturno (120 BPM)',
    category: 'Música — Urbana, Reels y Lo-Fi',
    kind: 'music',
    bpm: 120,
    tags: ['deep house', 'noche', 'ciudad', 'moda', 'club'],
    accentHex: '#6366F1',
    description: 'Base elegante y sofisticada para planos nocturnos en ciudad, automoción y arquitectura.',
  },
  {
    id: 'music-trap-hiphop',
    name: 'Phonk / Trap Urbano',
    category: 'Música — Urbana, Reels y Lo-Fi',
    kind: 'music',
    bpm: 135,
    tags: ['phonk', 'trap', 'urbano', 'coches', 'drift', 'hiphop'],
    accentHex: '#8B5CF6',
    description: 'Base urbana contundente estilo phonk/trap con graves profundos para ediciones callejeras y motor.',
  },

  // ======================== MÚSICA — TENSIÓN Y MISTERIO ========================
  {
    id: 'music-tension-thriller',
    name: 'Tensión en el Aire (Suspense)',
    category: 'Música — Tensión y Misterio',
    kind: 'music',
    bpm: 92,
    tags: ['tensión', 'suspense', 'thriller', 'documental', 'misterio'],
    accentHex: '#64748B',
    description: 'Atmósfera inquietante y creciente para investigaciones, documentales de crimen o intriga.',
  },
  {
    id: 'music-mystery-noir',
    name: 'Medianoche Noir (Lluvia y Misterio)',
    category: 'Música — Tensión y Misterio',
    kind: 'music',
    bpm: 80,
    tags: ['noir', 'misterio', 'detective', 'noche', 'lluvia'],
    accentHex: '#475569',
    description: 'Acordes nocturnos oscuros y melancólicos estilo cine negro e investigación.',
  },
  {
    id: 'music-horror-dark',
    name: 'Sombra Interior (Terror Oscuro)',
    category: 'Música — Tensión y Misterio',
    kind: 'music',
    bpm: 74,
    tags: ['terror', 'oscuro', 'miedo', 'horror', 'sombra'],
    accentHex: '#DC2626',
    description: 'Drones graves y texturas sombrías para escenas de terror psicológico y suspenso extremo.',
  },
  {
    id: 'music-scifi-mystery',
    name: 'Horizonte Sci-Fi (Enigma Espacial)',
    category: 'Música — Tensión y Misterio',
    kind: 'music',
    bpm: 98,
    tags: ['scifi', 'espacio', 'misterio', 'tecnología', 'futuro'],
    accentHex: '#0EA5E9',
    description: 'Sonido misterioso de ciencia ficción para documentales espaciales, tecnología e enigmas.',
  },
  {
    id: 'music-chase-suspense',
    name: 'En la Huida (Suspense Rítmico)',
    category: 'Música — Tensión y Misterio',
    kind: 'music',
    bpm: 128,
    tags: ['huida', 'persecución', 'suspense', 'rápido', 'peligro'],
    accentHex: '#F97316',
    description: 'Secuencia en Re menor a 128 BPM con tensión urgente para escapes o cuentas atrás.',
  },
  {
    id: 'music-creepy-violins',
    name: 'Violines de Tensión (Psicosis)',
    category: 'Música — Tensión y Misterio',
    kind: 'music',
    bpm: 84,
    tags: ['violines', 'terror', 'cuerdas', 'thriller', 'susto'],
    accentHex: '#991B1B',
    description: 'Cuerdas tensas y disonantes de estilo clásico de terror para momentos de peligro inminente.',
  },

  // ======================== SFX — TRANSICIONES Y WHOOSHES ========================
  {
    id: 'sfx-whoosh',
    name: 'Whoosh Orgánico Clásico',
    category: 'SFX — Transiciones y Whooshes',
    kind: 'sfx',
    tags: ['whoosh', 'transición', 'aire', 'barrido', 'orgánico'],
    accentHex: '#60A5FA',
    description: 'Barrido aéreo limpio y natural perfecto para transiciones de empuje, zoom o títulos.',
  },
  {
    id: 'sfx-whoosh-fast',
    name: 'Swish Corto de Corte',
    category: 'SFX — Transiciones y Whooshes',
    kind: 'sfx',
    tags: ['swish', 'whoosh', 'rápido', 'corte', 'texto'],
    accentHex: '#38BDF8',
    description: 'Movimiento veloz y seco ideal para entrada de títulos, gráficos o cortes de ritmo.',
  },
  {
    id: 'sfx-whoosh-heavy',
    name: 'Barrido Doble (Combo)',
    category: 'SFX — Transiciones y Whooshes',
    kind: 'sfx',
    tags: ['combo', 'whoosh', 'doble', 'acción', 'transición'],
    accentHex: '#3B82F6',
    description: 'Doble desplazamiento aéreo dinámico para transiciones rápidas en secuencias de acción.',
  },
  {
    id: 'sfx-whip-pan',
    name: 'Látigo Paneo (Slash)',
    category: 'SFX — Transiciones y Whooshes',
    kind: 'sfx',
    tags: ['whip', 'látigo', 'slash', 'paneo', 'cámara'],
    accentHex: '#0EA5E9',
    description: 'Chasquido cortante ultra rápido sincronizado para giros de cámara tipo whip-pan.',
  },
  {
    id: 'sfx-whoosh-gentle',
    name: 'Brisa Transición Suave',
    category: 'SFX — Transiciones y Whooshes',
    kind: 'sfx',
    tags: ['suave', 'brisa', 'swish', 'elegante', 'disolución'],
    accentHex: '#818CF8',
    description: 'Pasada de aire delicada para transiciones sutiles en documentales, bodas o vlogs.',
  },
  {
    id: 'sfx-whoosh-twirl',
    name: 'Giro Aéreo Envolvente (Twirl)',
    category: 'SFX — Transiciones y Whooshes',
    kind: 'sfx',
    tags: ['giro', 'rotación', 'twirl', 'viento', 'transición'],
    accentHex: '#A78BFA',
    description: 'Efecto aéreo giratorio prolongado ideal para rotaciones 3D o transiciones de escena.',
  },
  {
    id: 'sfx-whoosh-air',
    name: 'Soplo de Aire Cinematográfico',
    category: 'SFX — Transiciones y Whooshes',
    kind: 'sfx',
    tags: ['aire', 'viento', 'ráfaga', 'cinematográfico', 'transición'],
    accentHex: '#93C5FD',
    description: 'Ráfaga atmosférica larga para cambios amplios de capítulo o apariciones lentas.',
  },
  {
    id: 'sfx-vinyl-drop',
    name: 'Caída de Aguja Vinilo (Stop)',
    category: 'SFX — Transiciones y Whooshes',
    kind: 'sfx',
    tags: ['vinilo', 'aguja', 'retro', 'corte', 'tocadiscos'],
    accentHex: '#F43F5E',
    description: 'Efecto auténtico de aguja cayendo sobre vinilo para cortes cómicos o entradas retro.',
  },

  // ======================== SFX — IMPACTOS Y CINEMÁTICO ========================
  {
    id: 'sfx-boom',
    name: 'Sonic Boom (Impacto Sub-Bass)',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['boom', 'sonic boom', 'impacto', 'sub', 'cine'],
    accentHex: '#F97316',
    description: 'Impacto sub-grave masivo con cola expansiva para revelar logotipos o títulos épicos.',
  },
  {
    id: 'sfx-explosion',
    name: 'Explosión Cinematográfica',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['explosión', 'fuego', 'acción', 'estallido', 'cine'],
    accentHex: '#EF4444',
    description: 'Detonación real contundente con pegada explosiva para escenas de acción y tráilers.',
  },
  {
    id: 'sfx-cannon',
    name: 'Cañonazo / Disparo Pesado',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['cañón', 'golpe', 'pesado', 'guerra', 'impacto'],
    accentHex: '#DC2626',
    description: 'Disparo de cañón grave y reverberante para impactos históricos o transiciones dramáticas.',
  },
  {
    id: 'sfx-gong',
    name: 'Gong Épico Resonante',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['gong', 'oriental', 'épico', 'revelación', 'final'],
    accentHex: '#F59E0B',
    description: 'Golpe real de gong metálico con armónicos profundos ideal para cierres o introducciones.',
  },
  {
    id: 'sfx-metal-hit',
    name: 'Impacto Metálico Pesado',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['metal', 'golpe', 'industrial', 'clang', 'título'],
    accentHex: '#94A3B8',
    description: 'Colisión metálica real seca y resonante para títulos industriales o transiciones duras.',
  },
  {
    id: 'sfx-sword-clang',
    name: 'Desenvaine de Acero / Hoja',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['espada', 'acero', 'cuchillo', 'filo', 'combate'],
    accentHex: '#CBD5E1',
    description: 'Sonido metálico real de hoja deslizándose al desenvainar para duelos y revelaciones.',
  },
  {
    id: 'sfx-punch-hit',
    name: 'Golpe Seco de Acción (Punch)',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['puñetazo', 'golpe', 'pelea', 'acción', 'boxeo'],
    accentHex: '#E11D48',
    description: 'Impacto físico contundente para coreografías de combate, deportes de contacto o humor.',
  },
  {
    id: 'sfx-sparkle',
    name: 'Campanillas de Viento (Destello)',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['campanillas', 'destello', 'magia', 'brillo', 'chimes'],
    accentHex: '#A78BFA',
    description: 'Campanillas metálicas reales para transiciones mágicas, bodas o momentos luminosos.',
  },
  {
    id: 'sfx-riser',
    name: 'Sting Victoria / Clímax',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['victoria', 'sting', 'clímax', 'fanfarria', 'final'],
    accentHex: '#FBBF24',
    description: 'Acorde cinematográfico corto de culminación ideal para destacar un logro o cierre.',
  },
  {
    id: 'sfx-heartbeat',
    name: 'Latido Real de Corazón',
    category: 'SFX — Impactos y Cinemático',
    kind: 'sfx',
    tags: ['corazón', 'latido', 'tensión', 'suspense', 'emoción'],
    accentHex: '#BE123C',
    description: 'Latidos cardíacos reales profundos para escenas de suspenso, drama o intros de emoción.',
  },

  // ======================== SFX — NATURALEZA Y CLIMA ========================
  {
    id: 'amb-rain',
    name: 'Lluvia Natural Continua',
    category: 'SFX — Naturaleza y Clima',
    kind: 'ambient',
    tags: ['lluvia', 'clima', 'agua', 'relax', 'ambiente'],
    accentHex: '#38BDF8',
    description: 'Grabación natural de lluvia constante ideal como cama sonora para escenas nocturnas.',
  },
  {
    id: 'amb-storm',
    name: 'Tormenta con Truenos Reales',
    category: 'SFX — Naturaleza y Clima',
    kind: 'ambient',
    tags: ['tormenta', 'trueno', 'lluvia', 'clima', 'drama'],
    accentHex: '#6366F1',
    description: 'Tormenta intensa con lluvia y retumbos reales para secuencias dramáticas o misterio.',
  },
  {
    id: 'amb-ocean',
    name: 'Olas del Mar en la Playa',
    category: 'SFX — Naturaleza y Clima',
    kind: 'ambient',
    tags: ['mar', 'océano', 'olas', 'playa', 'relax'],
    accentHex: '#0EA5E9',
    description: 'Romper natural de olas en la orilla perfecto para planos de costa, vacaciones y calma.',
  },
  {
    id: 'amb-wind',
    name: 'Viento Fuerte en Pinos',
    category: 'SFX — Naturaleza y Clima',
    kind: 'ambient',
    tags: ['viento', 'bosque', 'montaña', 'frío', 'exterior'],
    accentHex: '#94A3B8',
    description: 'Grabación real de viento soplando entre pinos de montaña para exteriores y drones.',
  },
  {
    id: 'amb-birds',
    name: 'Pájaros en el Bosque',
    category: 'SFX — Naturaleza y Clima',
    kind: 'ambient',
    tags: ['pájaros', 'aves', 'mañana', 'bosque', 'primavera'],
    accentHex: '#22C55E',
    description: 'Cantos reales de aves silvestres para amaneceres, jardines, fincas y naturaleza.',
  },
  {
    id: 'amb-forest',
    name: 'Selva Tropical Viva',
    category: 'SFX — Naturaleza y Clima',
    kind: 'ambient',
    tags: ['selva', 'bosque', 'jungla', 'naturaleza', 'aventura'],
    accentHex: '#10B981',
    description: 'Ambiente rico de selva húmeda para documentales de fauna, viajes y expediciones.',
  },
  {
    id: 'amb-fire',
    name: 'Hoguera y Chimenea Real',
    category: 'SFX — Naturaleza y Clima',
    kind: 'ambient',
    tags: ['fuego', 'chimenea', 'hoguera', 'invierno', 'hogar'],
    accentHex: '#FB923C',
    description: 'Crepitar real de leña ardiendo para escenas acogedoras de interior o camping nocturno.',
  },
  {
    id: 'amb-river',
    name: 'Arroyo de Montaña',
    category: 'SFX — Naturaleza y Clima',
    kind: 'ambient',
    tags: ['río', 'arroyo', 'agua', 'bosque', 'naturaleza'],
    accentHex: '#2DD4BF',
    description: 'Corriente real de agua cristalina fluyendo entre piedras para planos de río y senderismo.',
  },
  {
    id: 'sfx-thunder-crack',
    name: 'Trueno Seco Cercano',
    category: 'SFX — Naturaleza y Clima',
    kind: 'sfx',
    tags: ['trueno', 'rayo', 'tormenta', 'impacto', 'clima'],
    accentHex: '#64748B',
    description: 'Estallido puntual de trueno real ideal para sincronizar con un relámpago o corte brusco.',
  },
  {
    id: 'sfx-splash',
    name: 'Chapuzón en el Agua',
    category: 'SFX — Naturaleza y Clima',
    kind: 'sfx',
    tags: ['agua', 'chapuzón', 'salpicadura', 'piscina', 'mar'],
    accentHex: '#06B6D4',
    description: 'Salpicadura real de caída al agua para deportes acuáticos, piscina o playa.',
  },

  // ======================== SFX — FOLEY Y COTIDIANO ========================
  {
    id: 'sfx-camera-shutter',
    name: 'Disparo Cámara Réflex (Canon)',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['cámara', 'foto', 'shutter', 'obturador', 'flash'],
    accentHex: '#E5C07B',
    description: 'Clic mecánico real de obturador de cámara réflex ideal para congelados de imagen.',
  },
  {
    id: 'sfx-typewriter',
    name: 'Máquina de Escribir con Timbre',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['máquina escribir', 'vintage', 'teclas', 'timbre', 'título'],
    accentHex: '#D1D5DB',
    description: 'Tecleo mecánico clásico con campanilla real de retorno para títulos tipo texto.',
  },
  {
    id: 'sfx-keyboard',
    name: 'Teclado Mecánico Escribiendo',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['teclado', 'oficina', 'ordenador', 'teclas', 'tech'],
    accentHex: '#93C5FD',
    description: 'Escritura rápida real en teclado mecánico para tutoriales, coding y escenas de oficina.',
  },
  {
    id: 'sfx-clock-tick',
    name: 'Reloj Analógico Tic-Tac',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['reloj', 'tic tac', 'tiempo', 'cuenta atrás', 'espera'],
    accentHex: '#FBBF24',
    description: 'Mecanismo real de reloj marcando segundos para escenas de espera, plazos o suspense.',
  },
  {
    id: 'sfx-footsteps-wood',
    name: 'Pasos sobre Madera',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['pasos', 'madera', 'caminar', 'interior', 'foley'],
    accentHex: '#B45309',
    description: 'Pisada real en suelo de madera para reforzar tomas de movimiento en interiores.',
  },
  {
    id: 'sfx-footsteps-gravel',
    name: 'Pasos en Exterior / Tierra',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['pasos', 'tierra', 'grava', 'caminar', 'exterior'],
    accentHex: '#A16207',
    description: 'Pisada natural en terreno exterior para caminar por senderos o calles.',
  },
  {
    id: 'sfx-door-slam',
    name: 'Puerta Cerrándose con Golpe',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['puerta', 'portazo', 'cerrar', 'casa', 'foley'],
    accentHex: '#78716C',
    description: 'Cierre real de puerta con golpe seco útil para salidas de escena o cortes narrativos.',
  },
  {
    id: 'sfx-page-flip',
    name: 'Pasar Página de Libro',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['papel', 'página', 'libro', 'revista', 'transición'],
    accentHex: '#FDE68A',
    description: 'Paso real de hoja de papel para transiciones de capítulo, lectura o álbumes de fotos.',
  },
  {
    id: 'sfx-glass-break',
    name: 'Cristal Rompiéndose',
    category: 'SFX — Foley y Cotidiano',
    kind: 'sfx',
    tags: ['cristal', 'vidrio', 'rotura', 'impacto', 'foley'],
    accentHex: '#BAE6FD',
    description: 'Rotura real de vidrio con fragmentos dispersos para impactos o cortes dramáticos.',
  },

  // ======================== SFX — TECNOLOGÍA Y UI ========================
  {
    id: 'sfx-pop',
    name: 'Pop Confirmación Burbuja',
    category: 'SFX — Tecnología y UI',
    kind: 'sfx',
    tags: ['pop', 'burbuja', 'confirmar', 'ui', 'redes'],
    accentHex: '#34D399',
    description: 'Sonido limpio y amable para aparición de iconos, stickers, mensajes y suscripciones.',
  },
  {
    id: 'sfx-ui-click',
    name: 'Clic Limpio de Botón',
    category: 'SFX — Tecnología y UI',
    kind: 'sfx',
    tags: ['clic', 'botón', 'ratón', 'ui', 'tutorial'],
    accentHex: '#60A5FA',
    description: 'Clic digital nítido para resaltar pulsaciones en tutoriales de software y web.',
  },
  {
    id: 'sfx-ui-error',
    name: 'Alerta de Error / Fallo',
    category: 'SFX — Tecnología y UI',
    kind: 'sfx',
    tags: ['error', 'alerta', 'fallo', 'aviso', 'ui'],
    accentHex: '#EF4444',
    description: 'Aviso breve de error para tomas falsas, chistes visuales o alertas de pantalla.',
  },
  {
    id: 'sfx-notify-chime',
    name: 'Campana Notificación (Bling)',
    category: 'SFX — Tecnología y UI',
    kind: 'sfx',
    tags: ['notificación', 'campana', 'bling', 'idea', 'suscribir'],
    accentHex: '#FBBF24',
    description: 'Campanilla brillante para destacar textos clave, llamadas a la acción o buenas ideas.',
  },
  {
    id: 'sfx-laser-scifi',
    name: 'Disparo Láser Sci-Fi',
    category: 'SFX — Tecnología y UI',
    kind: 'sfx',
    tags: ['láser', 'scifi', 'futuro', 'retro', 'gaming'],
    accentHex: '#C084FC',
    description: 'Rayo láser sintético limpio para efectos de videojuegos, tecnología o gráficos animados.',
  },
  {
    id: 'sfx-alarm-tech',
    name: 'Alarma Digital / Emergencia',
    category: 'SFX — Tecnología y UI',
    kind: 'sfx',
    tags: ['alarma', 'emergencia', 'alerta', 'radar', 'peligro'],
    accentHex: '#F43F5E',
    description: 'Señal electrónica de advertencia para escenas de tensión tecnológica o cuenta atrás.',
  },
  {
    id: 'sfx-rocket-whoosh',
    name: 'Propulsor Cohete Sci-Fi',
    category: 'SFX — Tecnología y UI',
    kind: 'sfx',
    tags: ['cohete', 'despegue', 'propulsor', 'scifi', 'espacio'],
    accentHex: '#F97316',
    description: 'Ignición espacial prolongada para intros futuristas, lanzamientos o títulos en movimiento.',
  },
  {
    id: 'sfx-slide-ui',
    name: 'Deslizamiento Interfaz (Slide)',
    category: 'SFX — Tecnología y UI',
    kind: 'sfx',
    tags: ['deslizar', 'slide', 'menú', 'tarjeta', 'ui'],
    accentHex: '#22D3EE',
    description: 'Tono ascendente suave para entrada de tarjetas, tercios inferiores o menús animados.',
  },

  // ======================== SFX — AMBIENTE Y CIUDAD ========================
  {
    id: 'amb-vinyl',
    name: 'Vinilo Vintage (Aguja y Ruido)',
    category: 'SFX — Ambiente y Ciudad',
    kind: 'ambient',
    tags: ['vinilo', 'retro', 'lofi', 'nostalgia', 'tocadiscos'],
    accentHex: '#F59E0B',
    description: 'Textura real de disco de vinilo girando para darle carácter cálido a montajes lo-fi.',
  },
  {
    id: 'sfx-amb-city',
    name: 'Calle Peatonal y Tráfico Urbano',
    category: 'SFX — Ambiente y Ciudad',
    kind: 'ambient',
    tags: ['ciudad', 'calle', 'tráfico', 'voces', 'urbano'],
    accentHex: '#94A3B8',
    description: 'Grabación real de calle peatonal con pasos, murmullo urbano y tráfico lejano.',
  },
  {
    id: 'sfx-amb-crowd',
    name: 'Feria y Multitud Animada',
    category: 'SFX — Ambiente y Ciudad',
    kind: 'ambient',
    tags: ['multitud', 'feria', 'mercado', 'gente', 'evento'],
    accentHex: '#FBBF24',
    description: 'Ambiente auténtico de mercado al aire libre con bullicio de público y vida urbana.',
  },
  {
    id: 'sfx-amb-cafe',
    name: 'Bar / Cafetería con Ambiente',
    category: 'SFX — Ambiente y Ciudad',
    kind: 'ambient',
    tags: ['cafetería', 'bar', 'restaurante', 'fondo', 'gente'],
    accentHex: '#D97706',
    description: 'Grabación real en interior de bar/café con voces lejanas y ambiente acogedor.',
  },
  {
    id: 'sfx-amb-applause',
    name: 'Aplausos de Público Real',
    category: 'SFX — Ambiente y Ciudad',
    kind: 'sfx',
    tags: ['aplausos', 'público', 'teatro', 'éxito', 'evento'],
    accentHex: '#34D399',
    description: 'Ovación real de audiencia en sala ideal para eventos, presentaciones y finales.',
  },
  {
    id: 'sfx-amb-siren',
    name: 'Sirena de Policía Real',
    category: 'SFX — Ambiente y Ciudad',
    kind: 'sfx',
    tags: ['sirena', 'policía', 'ciudad', 'tensión', 'noche'],
    accentHex: '#EF4444',
    description: 'Grabación real de sirena policial americana para escenas nocturnas y acción urbana.',
  },
  {
    id: 'sfx-sad-trombone',
    name: 'Trombón Cómico (Wah-Wah)',
    category: 'SFX — Ambiente y Ciudad',
    kind: 'sfx',
    tags: ['trombón', 'comedia', 'humor', 'fail', 'broma'],
    accentHex: '#FBBF24',
    description: 'Clásico efecto cómico de trombón triste ideal para tomas falsas, memes y humor.',
  },
];

export const SOUND_PRESETS: SoundPreset[] = PRESET_SEEDS.map((seed) => {
  const entry = AUDIO_MANIFEST[seed.id];
  return {
    ...seed,
    duration: entry?.duration ?? (seed.kind === 'music' ? 20 : seed.kind === 'ambient' ? 12 : 2),
    audioFile: `${seed.id}.mp3`,
  };
});

export const SOUND_PRESETS_BY_ID = new Map<string, SoundPreset>(
  SOUND_PRESETS.map((p) => [p.id, p]),
);

const AUDIO_CACHE = new Map<string, { samples: Float32Array; peaks: number[]; duration: number }>();
const LOADING_PROMISES = new Map<
  string,
  Promise<{ samples: Float32Array; peaks: number[]; duration: number }>
>();

function resampleStereoToProjectRate(
  ch0: Float32Array,
  ch1: Float32Array,
  srcRate: number,
  dstRate: number,
): Float32Array {
  if (srcRate === dstRate) {
    const out = new Float32Array(ch0.length * 2);
    for (let i = 0; i < ch0.length; i++) {
      out[i * 2] = ch0[i];
      out[i * 2 + 1] = ch1[i];
    }
    return out;
  }
  const ratio = srcRate / dstRate;
  const dstLen = Math.max(1, Math.round(ch0.length / ratio));
  const out = new Float32Array(dstLen * 2);
  for (let i = 0; i < dstLen; i++) {
    const srcPos = i * ratio;
    const i0 = Math.min(ch0.length - 1, Math.floor(srcPos));
    const i1 = Math.min(ch0.length - 1, i0 + 1);
    const frac = srcPos - i0;
    out[i * 2] = ch0[i0] + (ch0[i1] - ch0[i0]) * frac;
    out[i * 2 + 1] = ch1[i0] + (ch1[i1] - ch1[i0]) * frac;
  }
  return out;
}

export function getSoundPreviewPeaks(preset: SoundPreset): number[] {
  const cached = AUDIO_CACHE.get(preset.id);
  if (cached) return cached.peaks;
  const entry = AUDIO_MANIFEST[preset.id];
  if (entry && entry.peaks.length > 0) return entry.peaks;
  return [0.2, 0.45, 0.7, 0.55, 0.35, 0.6, 0.4, 0.25];
}

export function getCachedSoundPresetAudio(
  presetId: string,
): { samples: Float32Array; peaks: number[]; duration: number } | null {
  return AUDIO_CACHE.get(presetId) ?? null;
}

let sharedDecodeCtx: AudioContext | null = null;
function getDecodeAudioContext(): AudioContext {
  if (!sharedDecodeCtx || sharedDecodeCtx.state === 'closed') {
    sharedDecodeCtx = new AudioContext({ sampleRate: SAMPLE_RATE });
  }
  return sharedDecodeCtx;
}

export async function loadSoundPresetAudio(preset: SoundPreset): Promise<{
  samples: Float32Array;
  peaks: number[];
  duration: number;
}> {
  const cached = AUDIO_CACHE.get(preset.id);
  if (cached) return cached;

  const inflight = LOADING_PROMISES.get(preset.id);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const url = `./audio/${preset.audioFile}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arrBuf = await res.arrayBuffer();
      const ctx = getDecodeAudioContext();
      const audioBuf = await ctx.decodeAudioData(arrBuf.slice(0));
      const ch0 = audioBuf.getChannelData(0);
      const ch1 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : ch0;
      const samples = resampleStereoToProjectRate(ch0, ch1, audioBuf.sampleRate, SAMPLE_RATE);
      const duration = samples.length / 2 / SAMPLE_RATE;
      const peaks = computePeaks(samples, 900);
      const result = { samples, peaks, duration };
      AUDIO_CACHE.set(preset.id, result);
      return result;
    } catch {
      const frames = Math.max(1024, Math.floor(preset.duration * SAMPLE_RATE));
      const out = new Float32Array(frames * 2);
      const peaks = getSoundPreviewPeaks(preset);
      const result = { samples: out, peaks, duration: preset.duration };
      return result;
    } finally {
      LOADING_PROMISES.delete(preset.id);
    }
  })();

  LOADING_PROMISES.set(preset.id, task);
  return task;
}

export async function createMediaItemFromSoundPresetAsync(
  preset: SoundPreset,
  id: Id,
): Promise<MediaItem> {
  const { samples, peaks, duration } = await loadSoundPresetAudio(preset);
  return {
    id,
    name: preset.name,
    kind: 'Tone',
    duration,
    width: 0,
    height: 0,
    fps: 30,
    audio: samples,
    peaks,
    status: 'Ready',
  };
}
