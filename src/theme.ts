export type AppSkin = 'dark' | 'light' | 'windows';

export const SKIN_OPTIONS: { id: AppSkin; label: string; swatch: string }[] = [
  { id: 'dark', label: 'Oscuro', swatch: '#1d1d20' },
  { id: 'light', label: 'Claro', swatch: '#f3f5f8' },
  { id: 'windows', label: 'Windows', swatch: '#0063e1' },
];

export interface ThemePalette {
  BG: string;
  SHELL_BG: string;
  MENUBAR: string;
  MENUBAR_ACTIVE: string;
  MENUBAR_ACTIVE_TEXT: string;
  TOOLBAR: string;
  PANEL: string;
  PANEL_ALT: string;
  HEADER: string;
  BORDER: string;
  HAIRLINE: string;
  TEXT: string;
  TEXT_DIM: string;
  TEXT_FAINT: string;
  ACCENT: string;
  ACCENT_DIM: string;
  ACCENT_SOFT: string;
  CARD: string;
  CARD_ALT: string;
  CARD_SELECTED: string;
  INPUT: string;
  INPUT_BORDER: string;
  SURFACE: string;
  SURFACE_HOVER: string;
  SURFACE_BORDER: string;
  MENU_BG: string;
  MENU_BORDER: string;
  VIEWER_BG: string;
  PLAYHEAD: string;
  SKIMMER: string;
  SELECT: string;
  MARK: string;
  CLIP_VIDEO: string;
  CLIP_VIDEO_BAR: string;
  CLIP_AUDIO: string;
  CLIP_AUDIO_BAR: string;
  CLIP_TITLE: string;
  CLIP_TITLE_BAR: string;
  CLIP_TEXT: string;
  WAVE: string;
  TRANSITION: string;
  RULER: string;
  BADGE_ACCENT_BG: string;
  BADGE_ACCENT_TEXT: string;
}

export const PALETTES: Record<AppSkin, ThemePalette> = {
  dark: {
    BG: '#18181a',
    SHELL_BG: '#18181a',
    MENUBAR: '#1d1d20',
    MENUBAR_ACTIVE: '#36363d',
    MENUBAR_ACTIVE_TEXT: '#ffffff',
    TOOLBAR: '#26262a',
    PANEL: '#202023',
    PANEL_ALT: '#1c1c1f',
    HEADER: '#2b2b30',
    BORDER: '#0e0e10',
    HAIRLINE: '#333339',
    TEXT: '#dcdcdf',
    TEXT_DIM: '#93939a',
    TEXT_FAINT: '#6c6c73',
    ACCENT: '#3d8bf0',
    ACCENT_DIM: '#2a5da3',
    ACCENT_SOFT: '#1e3554',
    CARD: '#19191c',
    CARD_ALT: '#212125',
    CARD_SELECTED: '#26262b',
    INPUT: '#141418',
    INPUT_BORDER: '#3c3c44',
    SURFACE: '#25252b',
    SURFACE_HOVER: '#34343c',
    SURFACE_BORDER: '#3a3a42',
    MENU_BG: '#242429',
    MENU_BORDER: '#42424a',
    VIEWER_BG: '#0c0c0e',
    PLAYHEAD: '#f2f2f4',
    SKIMMER: '#8e8e96',
    SELECT: '#f4f4f6',
    MARK: '#e04b4b',
    CLIP_VIDEO: '#2f3e59',
    CLIP_VIDEO_BAR: '#4a6ea6',
    CLIP_AUDIO: '#273f39',
    CLIP_AUDIO_BAR: '#448a74',
    CLIP_TITLE: '#3d3052',
    CLIP_TITLE_BAR: '#8a69c0',
    CLIP_TEXT: '#ffffff',
    WAVE: '#74c8a4',
    TRANSITION: '#45454c',
    RULER: '#242428',
    BADGE_ACCENT_BG: '#CBF53F',
    BADGE_ACCENT_TEXT: '#15220A',
  },
  light: {
    BG: '#e7eaef',
    SHELL_BG: '#e7eaef',
    MENUBAR: '#f3f5f8',
    MENUBAR_ACTIVE: '#dce4f0',
    MENUBAR_ACTIVE_TEXT: '#0f172a',
    TOOLBAR: '#f9fafc',
    PANEL: '#ffffff',
    PANEL_ALT: '#f4f6fa',
    HEADER: '#e6eaf2',
    BORDER: '#c5ccd8',
    HAIRLINE: '#dce1eb',
    TEXT: '#151821',
    TEXT_DIM: '#475063',
    TEXT_FAINT: '#6b7488',
    ACCENT: '#196fd9',
    ACCENT_DIM: '#1b6be0',
    ACCENT_SOFT: '#dceaff',
    CARD: '#f2f4f8',
    CARD_ALT: '#e8ecf4',
    CARD_SELECTED: '#dfecff',
    INPUT: '#ffffff',
    INPUT_BORDER: '#bcc4d4',
    SURFACE: '#edf0f5',
    SURFACE_HOVER: '#dfe5f0',
    SURFACE_BORDER: '#c4ccd9',
    MENU_BG: '#ffffff',
    MENU_BORDER: '#c5ccd9',
    VIEWER_BG: '#14161b',
    PLAYHEAD: '#151821',
    SKIMMER: '#5a657a',
    SELECT: '#196fd9',
    MARK: '#d93038',
    CLIP_VIDEO: '#3563a8',
    CLIP_VIDEO_BAR: '#5a8ee0',
    CLIP_AUDIO: '#23735e',
    CLIP_AUDIO_BAR: '#3fb898',
    CLIP_TITLE: '#61439e',
    CLIP_TITLE_BAR: '#9474db',
    CLIP_TEXT: '#ffffff',
    WAVE: '#8debd0',
    TRANSITION: '#b6bfcf',
    RULER: '#eef1f6',
    BADGE_ACCENT_BG: '#196fd9',
    BADGE_ACCENT_TEXT: '#ffffff',
  },
  windows: {
    BG: '#004ec4',
    SHELL_BG: 'linear-gradient(135deg, #003594 0%, #0066e6 48%, #0044b3 100%)',
    MENUBAR: '#003c9c',
    MENUBAR_ACTIVE: '#197bf0',
    MENUBAR_ACTIVE_TEXT: '#ffffff',
    TOOLBAR: '#0853c4',
    PANEL: '#063d94',
    PANEL_ALT: '#0847ad',
    HEADER: '#0b58cf',
    BORDER: '#022666',
    HAIRLINE: '#2b7be0',
    TEXT: '#ffffff',
    TEXT_DIM: '#d1e6ff',
    TEXT_FAINT: '#99c8ff',
    ACCENT: '#63d2ff',
    ACCENT_DIM: '#1685f0',
    ACCENT_SOFT: '#0e63cc',
    CARD: '#0949ad',
    CARD_ALT: '#0d57cc',
    CARD_SELECTED: '#1265e3',
    INPUT: '#032869',
    INPUT_BORDER: '#4da3ff',
    SURFACE: '#0c52bf',
    SURFACE_HOVER: '#176ae8',
    SURFACE_BORDER: '#4295f5',
    MENU_BG: '#0744a6',
    MENU_BORDER: '#4b9cff',
    VIEWER_BG: '#031942',
    PLAYHEAD: '#ffffff',
    SKIMMER: '#7fd4ff',
    SELECT: '#7ae0ff',
    MARK: '#ff5c5c',
    CLIP_VIDEO: '#1a5dc2',
    CLIP_VIDEO_BAR: '#59b3ff',
    CLIP_AUDIO: '#136e6b',
    CLIP_AUDIO_BAR: '#47dec4',
    CLIP_TITLE: '#473fa6',
    CLIP_TITLE_BAR: '#a187ff',
    CLIP_TEXT: '#ffffff',
    WAVE: '#7ff5da',
    TRANSITION: '#2872d6',
    RULER: '#08439e',
    BADGE_ACCENT_BG: '#63d2ff',
    BADGE_ACCENT_TEXT: '#022259',
  },
};

const SKIN_STORAGE_KEY = 'first_cut_pro_skin';

export function getSavedSkin(): AppSkin {
  if (typeof window === 'undefined') return 'dark';
  try {
    const raw = window.localStorage.getItem(SKIN_STORAGE_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'windows') return raw;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

export const THEME: ThemePalette = { ...PALETTES[getSavedSkin()] };

export function applySkin(skin: AppSkin): void {
  const palette = PALETTES[skin];
  Object.assign(THEME, palette);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.skin = skin;
    root.style.colorScheme = skin === 'light' ? 'light' : 'dark';
    root.style.setProperty('--t-bg', palette.BG);
    root.style.setProperty('--t-shell-bg', palette.SHELL_BG);
    root.style.setProperty('--t-menubar', palette.MENUBAR);
    root.style.setProperty('--t-toolbar', palette.TOOLBAR);
    root.style.setProperty('--t-panel', palette.PANEL);
    root.style.setProperty('--t-panel-alt', palette.PANEL_ALT);
    root.style.setProperty('--t-header', palette.HEADER);
    root.style.setProperty('--t-border', palette.BORDER);
    root.style.setProperty('--t-hairline', palette.HAIRLINE);
    root.style.setProperty('--t-text', palette.TEXT);
    root.style.setProperty('--t-text-dim', palette.TEXT_DIM);
    root.style.setProperty('--t-text-faint', palette.TEXT_FAINT);
    root.style.setProperty('--t-accent', palette.ACCENT);
    root.style.setProperty('--t-accent-dim', palette.ACCENT_DIM);
    root.style.setProperty('--t-accent-soft', palette.ACCENT_SOFT);
    root.style.setProperty('--t-card', palette.CARD);
    root.style.setProperty('--t-card-alt', palette.CARD_ALT);
    root.style.setProperty('--t-card-selected', palette.CARD_SELECTED);
    root.style.setProperty('--t-input', palette.INPUT);
    root.style.setProperty('--t-input-border', palette.INPUT_BORDER);
    root.style.setProperty('--t-surface', palette.SURFACE);
    root.style.setProperty('--t-surface-hover', palette.SURFACE_HOVER);
    root.style.setProperty('--t-surface-border', palette.SURFACE_BORDER);
    root.style.setProperty('--t-menu-bg', palette.MENU_BG);
    root.style.setProperty('--t-menu-border', palette.MENU_BORDER);
    root.style.setProperty('--t-viewer-bg', palette.VIEWER_BG);
    root.style.setProperty('--t-badge-bg', palette.BADGE_ACCENT_BG);
    root.style.setProperty('--t-badge-text', palette.BADGE_ACCENT_TEXT);
  }

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SKIN_STORAGE_KEY, skin);
    } catch {
      // ignore storage errors
    }
  }
}

// Initialize CSS variables immediately on module load
applySkin(getSavedSkin());
