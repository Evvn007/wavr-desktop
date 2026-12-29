import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { usePlayer } from '@/state/player';
import { FALLBACK_PALETTE, useAlbumPalette } from './albumPalette';

export type GlowGradientMode = 'default' | 'music-sync';
export type GlowAnimationMode = 'idle' | 'none';

export interface GlowSettings {
  gradientMode: GlowGradientMode;
  animationMode: GlowAnimationMode;
  notch: boolean;
  thickness: number; // 2..10 px
  glowBlur: number; // 4..28 px
  overrideColor: boolean;
  primaryColor: string;
  secondaryColor: string;
}

const STORAGE_KEY = 'wavr:glow-settings-v1';

export const DEFAULT_GLOW_SETTINGS: GlowSettings = {
  gradientMode: 'music-sync',
  animationMode: 'idle',
  notch: false,
  thickness: 4,
  glowBlur: 18,
  overrideColor: false,
  primaryColor: '#1976ed',
  secondaryColor: '#7c3aed',
};

export function loadGlowSettings(): GlowSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_GLOW_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GlowSettings>;
    return {
      gradientMode: parsed.gradientMode === 'default' ? 'default' : 'music-sync',
      animationMode: parsed.animationMode === 'none' ? 'none' : 'idle',
      notch: typeof parsed.notch === 'boolean' ? parsed.notch : DEFAULT_GLOW_SETTINGS.notch,
      thickness: typeof parsed.thickness === 'number' ? Math.min(10, Math.max(2, parsed.thickness)) : DEFAULT_GLOW_SETTINGS.thickness,
      glowBlur: typeof parsed.glowBlur === 'number' ? Math.min(28, Math.max(4, parsed.glowBlur)) : DEFAULT_GLOW_SETTINGS.glowBlur,
      overrideColor: Boolean(parsed.overrideColor),
      primaryColor: typeof parsed.primaryColor === 'string' ? parsed.primaryColor : DEFAULT_GLOW_SETTINGS.primaryColor,
      secondaryColor: typeof parsed.secondaryColor === 'string' ? parsed.secondaryColor : DEFAULT_GLOW_SETTINGS.secondaryColor,
    };
  } catch {
    return DEFAULT_GLOW_SETTINGS;
  }
}

export function saveGlowSettings(next: GlowSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

const BORDER_MASK: CSSProperties = {
  WebkitMaskImage: 'linear-gradient(#000 0 0), linear-gradient(#000 0 0)',
  WebkitMaskOrigin: 'content-box, border-box',
  WebkitMaskClip: 'content-box, border-box',
  WebkitMaskComposite: 'xor',
  maskImage: 'linear-gradient(#000 0 0), linear-gradient(#000 0 0)',
  maskOrigin: 'content-box, border-box',
  maskClip: 'content-box, border-box',
  maskComposite: 'exclude',
};

function buildGlowSpreadBg(p: string, s: string, blur: number): string {
  const reach = Math.max(36, Math.round(blur * 3.4));
  const softCorner = Math.max(120, Math.round(blur * 10));
  return [
    // Seamless corner blooms that merge organically across the edges
    `radial-gradient(${softCorner}px ${Math.round(softCorner * 0.72)}px at 14% 0%, color-mix(in srgb, ${p} 34%, transparent), transparent 72%)`,
    `radial-gradient(${softCorner}px ${Math.round(softCorner * 0.72)}px at 86% 100%, color-mix(in srgb, ${s} 32%, transparent), transparent 72%)`,
    `radial-gradient(${Math.round(softCorner * 0.8)}px ${softCorner}px at 0% 72%, color-mix(in srgb, ${s} 20%, transparent), transparent 74%)`,
    `radial-gradient(${Math.round(softCorner * 0.8)}px ${softCorner}px at 100% 28%, color-mix(in srgb, ${p} 20%, transparent), transparent 74%)`,
    // Ultra-smooth feathered inner rim so strip merges seamlessly into the screen
    `linear-gradient(to bottom, color-mix(in srgb, ${p} 34%, transparent) 0%, color-mix(in srgb, ${p} 10%, transparent) ${Math.round(reach * 0.45)}px, transparent ${reach}px)`,
    `linear-gradient(to top, color-mix(in srgb, ${s} 32%, transparent) 0%, color-mix(in srgb, ${s} 9%, transparent) ${Math.round(reach * 0.45)}px, transparent ${reach}px)`,
    `linear-gradient(to right, color-mix(in srgb, ${p} 24%, transparent) 0%, color-mix(in srgb, ${p} 7%, transparent) ${Math.round(reach * 0.42)}px, transparent ${Math.round(reach * 0.92)}px)`,
    `linear-gradient(to left, color-mix(in srgb, ${s} 24%, transparent) 0%, color-mix(in srgb, ${s} 7%, transparent) ${Math.round(reach * 0.42)}px, transparent ${Math.round(reach * 0.92)}px)`,
  ].join(', ');
}

function buildConicArc(p: string, s: string): string {
  return (
    `conic-gradient(from 0deg, ` +
    `rgba(0,0,0,0) 0deg, ` +
    `${p} 36deg, ` +
    `color-mix(in srgb, ${p} 78%, white) 68deg, ` +
    `${s} 106deg, ` +
    `rgba(0,0,0,0) 152deg, ` +
    `rgba(0,0,0,0) 360deg)`
  );
}

/**
 * Pure-CSS dual-layer glowing border with silky album-color crossfades:
 * - Zero JS rAF loop, zero per-frame blur filter stall
 * - Double-buffered palette layers smoothly crossfade (950ms ease) whenever the track color changes
 * - Soft feathered radial + linear edge merge spreads cleanly with no harsh cutoff line
 */
export function AmbientRimLight({
  enabled,
  settings = DEFAULT_GLOW_SETTINGS,
}: {
  enabled: boolean;
  settings?: GlowSettings;
}) {
  const artworkUrl = usePlayer((s) => s.nowPlaying?.artworkUrl ?? null);
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  const albumPalette = useAlbumPalette(
    artworkUrl,
    enabled && !settings.overrideColor && settings.gradientMode === 'music-sync',
  );

  // Stay synced to the current song's artwork even while paused (only white when idle/no cover)
  const targetColors = useMemo<[string, string]>(() => {
    if (settings.overrideColor) return [settings.primaryColor, settings.secondaryColor];
    if (settings.gradientMode === 'music-sync' && artworkUrl) {
      return [albumPalette.primaryHex, albumPalette.secondaryHex];
    }
    return [FALLBACK_PALETTE.primaryHex, FALLBACK_PALETTE.secondaryHex];
  }, [
    settings.overrideColor,
    settings.primaryColor,
    settings.secondaryColor,
    settings.gradientMode,
    artworkUrl,
    albumPalette.primaryHex,
    albumPalette.secondaryHex,
  ]);

  // Double-buffer previous & active palette so color changes smoothly crossfade over 950ms
  const [prevColors, setPrevColors] = useState<[string, string]>(targetColors);
  const [currColors, setCurrColors] = useState<[string, string]>(targetColors);
  const [crossfading, setCrossfading] = useState(false);
  const lastKeyRef = useRef(`${targetColors[0]}|${targetColors[1]}`);

  useEffect(() => {
    const key = `${targetColors[0]}|${targetColors[1]}`;
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    setPrevColors(currColors);
    setCurrColors(targetColors);
    setCrossfading(true);
  }, [targetColors, currColors]);

  // Updating currColors used to cancel the timer before it could retire the old layer.
  useEffect(() => {
    if (!crossfading) return;
    const id = window.setTimeout(() => setCrossfading(false), 1000);
    return () => window.clearTimeout(id);
  }, [crossfading, currColors]);

  if (!enabled) return null;

  const isAnimating = settings.animationMode !== 'none';
  const duration = playing && settings.gradientMode === 'music-sync' ? '4.8s' : '8.5s';

  const makeRotorStyle = (p: string, s: string): CSSProperties => ({
    backgroundImage: buildConicArc(p, s),
    backgroundRepeat: 'no-repeat',
    animation: isAnimating ? `lumn-spin ${duration} linear infinite` : 'none',
    transform: isAnimating ? undefined : 'translate(-50%, -50%) rotate(40deg)',
  });

  const [p, s] = currColors;
  const [pp, ps] = prevColors;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-[-2px] z-12 overflow-hidden rounded-[10px]"
    >
      {/* Subtle resting hairline bezel */}
      <div
        className="absolute inset-0 rounded-[10px] transition-shadow duration-700"
        style={{
          boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${p} 24%, rgba(255,255,255,0.08))`,
        }}
      />

      {/* Previous palette glow layer (real 950ms fade-out during track transitions) */}
      {crossfading && (
        <div
          key={`prev-${pp}-${ps}-${p}-${s}`}
          className="absolute inset-0"
          style={{
            ['--lumn-target' as string]: playing ? 0.92 : 0.54,
            background: buildGlowSpreadBg(pp, ps, settings.glowBlur),
            animation: 'lumn-fade-out 950ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
            willChange: 'opacity',
          }}
        />
      )}

      {/* Active premium merged edge spread (zero per-frame blur filter, smooth bass pulse) */}
      <div
        key={`fade-${p}-${s}`}
        className="absolute inset-0"
        style={
          crossfading
            ? {
                animation: 'lumn-fade-in 950ms cubic-bezier(0.22, 1, 0.36, 1) both',
                willChange: 'opacity',
              }
            : undefined
        }
      >
        <div
          className={`absolute inset-0 transition-opacity duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isAnimating && playing && settings.gradientMode === 'music-sync'
              ? 'animate-[lumn-bass-pulse_2.1s_ease-in-out_infinite]'
              : ''
          }`}
          style={{
            opacity: playing ? 0.92 : 0.54,
            background: buildGlowSpreadBg(p, s, settings.glowBlur),
            willChange: 'opacity',
          }}
        />
      </div>

      {/* Crisp sharp rounded rotating border strip */}
      <div
        className="absolute inset-0 overflow-hidden rounded-[10px]"
        style={{
          ...BORDER_MASK,
          padding: `${settings.thickness}px`,
          opacity: playing ? 0.98 : 0.72,
        }}
      >
        <div
          className="absolute top-1/2 left-1/2 size-[125vmax] will-change-transform"
          style={makeRotorStyle(p, s)}
        />
      </div>
    </div>
  );
}

/** Compact translucent control popover for the Ambient Edge Glow settings. */
export function GlowSettingsPopover({
  settings,
  onChange,
}: {
  settings: GlowSettings;
  onChange: (next: GlowSettings) => void;
}) {
  const update = <K extends keyof GlowSettings>(key: K, value: GlowSettings[K]) => {
    const next = { ...settings, [key]: value };
    onChange(next);
    saveGlowSettings(next);
  };

  const pill = (active: boolean) =>
    `flex-1 cursor-pointer rounded-[7px] px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
      active
        ? 'bg-white/20 text-white'
        : 'text-white/55 hover:bg-white/8 hover:text-white/85'
    }`;

  return (
    <div
      role="dialog"
      aria-label="Edge glow settings"
      className="mt-2.5 w-[248px] rounded-[14px] border border-white/14 bg-[#0b0b0e]/82 p-3.5 text-white shadow-[0_18px_42px_rgba(0,0,0,0.55)] backdrop-blur-xl"
    >
      {/* Gradient mode */}
      <div className="mb-3">
        <div className="mb-1.5 text-[10.5px] font-medium tracking-[0.02em] text-white/50">Gradient</div>
        <div className="flex gap-1 rounded-[9px] bg-white/6 p-0.5">
          <button type="button" onClick={() => update('gradientMode', 'default')} className={pill(settings.gradientMode === 'default')}>
            Default
          </button>
          <button type="button" onClick={() => update('gradientMode', 'music-sync')} className={pill(settings.gradientMode === 'music-sync')}>
            Music Sync
          </button>
        </div>
      </div>

      {/* Animation mode */}
      <div className="mb-3">
        <div className="mb-1.5 text-[10.5px] font-medium tracking-[0.02em] text-white/50">Animation</div>
        <div className="flex gap-1 rounded-[9px] bg-white/6 p-0.5">
          <button type="button" onClick={() => update('animationMode', 'idle')} className={pill(settings.animationMode === 'idle')}>
            Idle
          </button>
          <button type="button" onClick={() => update('animationMode', 'none')} className={pill(settings.animationMode === 'none')}>
            No Animation
          </button>
        </div>
      </div>

      {/* Thickness slider */}
      <div className="mb-2.5">
        <div className="mb-1 flex justify-between text-[11px] text-white/62">
          <span>Thickness</span>
          <span>{settings.thickness.toFixed(1)}px</span>
        </div>
        <input
          type="range"
          min={2}
          max={10}
          step={0.5}
          value={settings.thickness}
          onChange={(e) => update('thickness', Number(e.target.value))}
          className="h-1 w-full cursor-pointer accent-white"
        />
      </div>

      {/* Glow blur slider */}
      <div className="mb-3">
        <div className="mb-1 flex justify-between text-[11px] text-white/62">
          <span>Glow blur</span>
          <span>{settings.glowBlur}px</span>
        </div>
        <input
          type="range"
          min={4}
          max={28}
          step={1}
          value={settings.glowBlur}
          onChange={(e) => update('glowBlur', Number(e.target.value))}
          className="h-1 w-full cursor-pointer accent-white"
        />
      </div>

      {/* Override album color + pickers */}
      <label className="flex cursor-pointer items-center justify-between text-[11.5px] text-white/82">
        <span>Override album color</span>
        <input
          type="checkbox"
          checked={settings.overrideColor}
          onChange={(e) => update('overrideColor', e.target.checked)}
          className="size-3.5 accent-white"
        />
      </label>

      {settings.overrideColor && (
        <div className="mt-2.5 flex items-center gap-3">
          <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-[8px] bg-white/6 px-2 py-1.5 text-[11px] text-white/75">
            <input
              type="color"
              value={settings.primaryColor}
              onChange={(e) => update('primaryColor', e.target.value)}
              className="size-4 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            Primary
          </label>
          <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-[8px] bg-white/6 px-2 py-1.5 text-[11px] text-white/75">
            <input
              type="color"
              value={settings.secondaryColor}
              onChange={(e) => update('secondaryColor', e.target.value)}
              className="size-4 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            Secondary
          </label>
        </div>
      )}
    </div>
  );
}
