import { create } from 'zustand';

export type LyricVisualStyle =
  | 'classic'
  | 'broadcast'
  | 'kinetic-glow'
  | 'ship'
  | 'fisheye'
  | 'visual'
  | 'fisheye-visual'
  | 'wall'
  | 'codestyle'
  | 'codestyle-visual'
  | 'branches'
  | 'web'
  | 'constellation'
  | 'magnetic-record'
  | 'magnetic-rose'
  | 'messages'
  | 'money'
  | 'map'
  | 'notifications';

export type LyricStyleCategory = 'Kinetic Type' | 'Motion Scenes' | 'Magnetic' | 'Native Design';

export interface LyricStyleMeta {
  id: LyricVisualStyle;
  label: string;
  category: LyricStyleCategory;
  shortDesc: string;
}

export const LYRIC_STYLES: readonly LyricStyleMeta[] = [
  // Kinetic Type
  { id: 'classic', label: 'Classic', category: 'Kinetic Type', shortDesc: 'Full-screen glowing flow' },
  { id: 'broadcast', label: 'Broadcast', category: 'Kinetic Type', shortDesc: 'Live pill highlight stage' },
  { id: 'kinetic-glow', label: 'Kinetic Glow', category: 'Kinetic Type', shortDesc: 'Spotlight word halo' },
  { id: 'ship', label: 'Ship', category: 'Kinetic Type', shortDesc: '3D drifting word wall' },
  { id: 'fisheye', label: 'Fisheye', category: 'Kinetic Type', shortDesc: 'Lens-bulge 3-word stack' },
  { id: 'visual', label: 'Visual', category: 'Kinetic Type', shortDesc: 'Icons beside keywords' },
  { id: 'fisheye-visual', label: 'Fisheye Visual', category: 'Kinetic Type', shortDesc: 'Lens stack with icons' },
  { id: 'wall', label: 'Wall', category: 'Kinetic Type', shortDesc: 'Rising letter-pop wall' },
  // Motion Scenes
  { id: 'codestyle', label: 'Codestyle', category: 'Motion Scenes', shortDesc: 'Code typing with cursor' },
  { id: 'codestyle-visual', label: 'Codestyle Visual', category: 'Motion Scenes', shortDesc: 'Code tokens with icons' },
  { id: 'branches', label: 'Branches', category: 'Motion Scenes', shortDesc: 'Stem & lit word nodes' },
  { id: 'web', label: 'Web', category: 'Motion Scenes', shortDesc: 'Radiating web strands' },
  { id: 'constellation', label: 'Constellation', category: 'Motion Scenes', shortDesc: 'Star nodes & light lines' },
  // Magnetic
  { id: 'magnetic-record', label: 'Magnetic Record', category: 'Magnetic', shortDesc: 'Reactive dot vinyl field' },
  { id: 'magnetic-rose', label: 'Magnetic Rose', category: 'Magnetic', shortDesc: 'Swaying dot-petal rose' },
  // Native Design
  { id: 'messages', label: 'Messages', category: 'Native Design', shortDesc: 'Chat bubble thread' },
  { id: 'money', label: 'Money', category: 'Native Design', shortDesc: 'Payment card stream' },
  { id: 'map', label: 'Map', category: 'Native Design', shortDesc: 'Route pins on grid map' },
  { id: 'notifications', label: 'Notifications', category: 'Native Design', shortDesc: 'Lock-screen card stack' },
];

export type LyricFontId =
  | 'sf-pro'
  | 'sf-rounded'
  | 'new-york'
  | 'helvetica-neue'
  | 'avenir-next'
  | 'futura'
  | 'didot';

export interface LyricFontMeta {
  id: LyricFontId;
  label: string;
  family: string;
  letterSpacing: string;
  weight: number;
}

export const LYRIC_FONTS: readonly LyricFontMeta[] = [
  {
    id: 'sf-pro',
    label: 'SF Pro',
    family: "'wavr SF Pro Display', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'DM Sans', 'Nirmala UI', 'Noto Sans Devanagari', sans-serif",
    letterSpacing: '-0.02em',
    weight: 700,
  },
  {
    id: 'sf-rounded',
    label: 'SF Rounded',
    family: "ui-rounded, 'SF Pro Rounded', 'Segoe UI Rounded', 'Nunito', 'DM Sans', 'Nirmala UI', sans-serif",
    letterSpacing: '-0.012em',
    weight: 700,
  },
  {
    id: 'new-york',
    label: 'New York',
    family: "ui-serif, 'New York', 'Iowan Old Style', Georgia, 'Cambria', 'Times New Roman', serif",
    letterSpacing: '-0.01em',
    weight: 600,
  },
  {
    id: 'helvetica-neue',
    label: 'Helvetica Neue',
    family: "'Helvetica Neue', Helvetica, Arial, 'DM Sans', sans-serif",
    letterSpacing: '-0.025em',
    weight: 700,
  },
  {
    id: 'avenir-next',
    label: 'Avenir Next',
    family: "'Avenir Next', 'Century Gothic', 'DM Sans', 'Segoe UI', sans-serif",
    letterSpacing: '0.005em',
    weight: 700,
  },
  {
    id: 'futura',
    label: 'Futura',
    family: "Futura, 'Century Gothic', 'Trebuchet MS', 'DM Sans', sans-serif",
    letterSpacing: '0.015em',
    weight: 700,
  },
  {
    id: 'didot',
    label: 'Didot',
    family: "Didot, 'Bodoni MT', 'Bodoni 72', 'Playfair Display', Georgia, serif",
    letterSpacing: '0.01em',
    weight: 600,
  },
];

export type AmbientGradientMode = 'default' | 'music-sync';
export type AmbientAnimationMode = 'idle' | 'none';
export type StageLayoutMode = 'overlay' | 'split';

export interface LyricsVisualState {
  style: LyricVisualStyle;
  font: LyricFontId;
  /** Percentage scale, 70..150 (default 100). */
  textSize: number;
  keepScreenAwake: boolean;
  autoSync: boolean;
  /** Derives highlight & ambient colors from album artwork. */
  matchAlbumColor: boolean;
  /** Multi-color mode: distributes song's album hues across words with a glowing current word. */
  multiColorLyrics: boolean;
  lyricTextColor: string;
  highlightColor: string;
  secondaryColor: string;
  /** Full-screen overlay puts lyrics right across the enlarged glowing album art with zero black box. */
  stageLayout: StageLayoutMode;
  /** Album art size scale percentage (60..160, default 115). */
  albumArtSize: number;
  /** Album art soft radiant glow intensity (0..100, default 78). */
  albumArtGlow: number;
  /** Subtle handheld 3D perspective drift around lyrics. */
  camera3d: boolean;
  // Lumn-style ambient edge lighting
  ambientEnabled: boolean;
  ambientGradient: AmbientGradientMode;
  ambientAnimation: AmbientAnimationMode;
  /** Rim border thickness in px (2..24, default 8). */
  ambientThickness: number;
  /** Outward/inward bloom intensity (0..100, default 78). */
  ambientGlow: number;
  overrideAlbumColor: boolean;
  /** Primary 60% rim color when overriding album colors. */
  ambientPrimary: string;
  /** Secondary 40% rim color when overriding album colors. */
  ambientSecondary: string;
  /** Enables lock-screen-style full player presentation / shortcut. */
  lockScreenPlayer: boolean;
  /** Show wavr icon in macOS Dock / Windows-Linux taskbar. */
  showInDock: boolean;

  set: <K extends keyof LyricsVisualData>(key: K, value: LyricsVisualData[K]) => void;
  resetColors: () => void;
  resetAll: () => void;
}

export type LyricsVisualData = Omit<LyricsVisualState, 'set' | 'resetColors' | 'resetAll'>;

export const LYRICS_VISUAL_DEFAULTS: LyricsVisualData = {
  style: 'classic',
  font: 'sf-pro',
  textSize: 100,
  keepScreenAwake: true,
  autoSync: true,
  matchAlbumColor: true,
  multiColorLyrics: true,
  lyricTextColor: '#ffffff',
  highlightColor: '#ff4f8b',
  secondaryColor: '#b9c0cc',
  stageLayout: 'overlay',
  albumArtSize: 115,
  albumArtGlow: 78,
  camera3d: false,
  ambientEnabled: true,
  ambientGradient: 'music-sync',
  ambientAnimation: 'idle',
  ambientThickness: 8,
  ambientGlow: 78,
  overrideAlbumColor: false,
  ambientPrimary: '#ff4f8b',
  ambientSecondary: '#6366f1',
  lockScreenPlayer: false,
  showInDock: true,
};

const STORAGE_KEY = 'wavr:lyrics-visual';
const VALID_STYLES = new Set<string>(LYRIC_STYLES.map((s) => s.id));
const VALID_FONTS = new Set<string>(LYRIC_FONTS.map((f) => f.id));

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
}

function isHex(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}

function sanitize(raw: Partial<LyricsVisualData>): LyricsVisualData {
  const d = LYRICS_VISUAL_DEFAULTS;
  return {
    style: typeof raw.style === 'string' && VALID_STYLES.has(raw.style) ? (raw.style as LyricVisualStyle) : d.style,
    font: typeof raw.font === 'string' && VALID_FONTS.has(raw.font) ? (raw.font as LyricFontId) : d.font,
    textSize: clamp(raw.textSize, 70, 150, d.textSize),
    keepScreenAwake: typeof raw.keepScreenAwake === 'boolean' ? raw.keepScreenAwake : d.keepScreenAwake,
    autoSync: typeof raw.autoSync === 'boolean' ? raw.autoSync : d.autoSync,
    matchAlbumColor: typeof raw.matchAlbumColor === 'boolean' ? raw.matchAlbumColor : d.matchAlbumColor,
    multiColorLyrics: typeof raw.multiColorLyrics === 'boolean' ? raw.multiColorLyrics : d.multiColorLyrics,
    lyricTextColor: isHex(raw.lyricTextColor) ? raw.lyricTextColor : d.lyricTextColor,
    highlightColor: isHex(raw.highlightColor) ? raw.highlightColor : d.highlightColor,
    secondaryColor: isHex(raw.secondaryColor) ? raw.secondaryColor : d.secondaryColor,
    stageLayout: raw.stageLayout === 'overlay' || raw.stageLayout === 'split' ? raw.stageLayout : d.stageLayout,
    albumArtSize: clamp(raw.albumArtSize, 60, 160, d.albumArtSize),
    albumArtGlow: clamp(raw.albumArtGlow, 0, 100, d.albumArtGlow),
    camera3d: typeof raw.camera3d === 'boolean' ? raw.camera3d : d.camera3d,
    ambientEnabled: typeof raw.ambientEnabled === 'boolean' ? raw.ambientEnabled : d.ambientEnabled,
    ambientGradient: raw.ambientGradient === 'default' || raw.ambientGradient === 'music-sync' ? raw.ambientGradient : d.ambientGradient,
    ambientAnimation: raw.ambientAnimation === 'idle' || raw.ambientAnimation === 'none' ? raw.ambientAnimation : d.ambientAnimation,
    ambientThickness: clamp(raw.ambientThickness, 2, 24, d.ambientThickness),
    ambientGlow: clamp(raw.ambientGlow, 0, 100, d.ambientGlow),
    overrideAlbumColor: typeof raw.overrideAlbumColor === 'boolean' ? raw.overrideAlbumColor : d.overrideAlbumColor,
    ambientPrimary: isHex(raw.ambientPrimary) ? raw.ambientPrimary : d.ambientPrimary,
    ambientSecondary: isHex(raw.ambientSecondary) ? raw.ambientSecondary : d.ambientSecondary,
    lockScreenPlayer: typeof raw.lockScreenPlayer === 'boolean' ? raw.lockScreenPlayer : d.lockScreenPlayer,
    showInDock: typeof raw.showInDock === 'boolean' ? raw.showInDock : d.showInDock,
  };
}

function loadInitial(): LyricsVisualData {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<LyricsVisualData>;
    return sanitize(parsed);
  } catch {
    return { ...LYRICS_VISUAL_DEFAULTS };
  }
}

function persist(state: LyricsVisualData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function extractData(state: LyricsVisualState): LyricsVisualData {
  return {
    style: state.style,
    font: state.font,
    textSize: state.textSize,
    keepScreenAwake: state.keepScreenAwake,
    autoSync: state.autoSync,
    matchAlbumColor: state.matchAlbumColor,
    multiColorLyrics: state.multiColorLyrics,
    lyricTextColor: state.lyricTextColor,
    highlightColor: state.highlightColor,
    secondaryColor: state.secondaryColor,
    stageLayout: state.stageLayout,
    albumArtSize: state.albumArtSize,
    albumArtGlow: state.albumArtGlow,
    camera3d: state.camera3d,
    ambientEnabled: state.ambientEnabled,
    ambientGradient: state.ambientGradient,
    ambientAnimation: state.ambientAnimation,
    ambientThickness: state.ambientThickness,
    ambientGlow: state.ambientGlow,
    overrideAlbumColor: state.overrideAlbumColor,
    ambientPrimary: state.ambientPrimary,
    ambientSecondary: state.ambientSecondary,
    lockScreenPlayer: state.lockScreenPlayer,
    showInDock: state.showInDock,
  };
}

export const useLyricsVisualSettings = create<LyricsVisualState>()((set, get) => ({
  ...loadInitial(),
  set: (key, value) => {
    const next = sanitize({ ...extractData(get()), [key]: value });
    set(next);
    persist(next);
  },
  resetColors: () => {
    const next = sanitize({
      ...extractData(get()),
      matchAlbumColor: true,
      multiColorLyrics: true,
      lyricTextColor: LYRICS_VISUAL_DEFAULTS.lyricTextColor,
      highlightColor: LYRICS_VISUAL_DEFAULTS.highlightColor,
      secondaryColor: LYRICS_VISUAL_DEFAULTS.secondaryColor,
      overrideAlbumColor: false,
      ambientPrimary: LYRICS_VISUAL_DEFAULTS.ambientPrimary,
      ambientSecondary: LYRICS_VISUAL_DEFAULTS.ambientSecondary,
    });
    set(next);
    persist(next);
  },
  resetAll: () => {
    const next = { ...LYRICS_VISUAL_DEFAULTS };
    set(next);
    persist(next);
  },
}));

export function fontById(id: LyricFontId): LyricFontMeta {
  return LYRIC_FONTS.find((f) => f.id === id) ?? LYRIC_FONTS[0]!;
}

export function styleById(id: LyricVisualStyle): LyricStyleMeta {
  return LYRIC_STYLES.find((s) => s.id === id) ?? LYRIC_STYLES[0]!;
}
