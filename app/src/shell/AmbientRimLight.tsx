import { useEffect, useMemo, useRef, useState } from 'react';
import { getLyricsPlayhead, usePlayer } from '@/state/player';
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
  notch: true,
  thickness: 3.5,
  glowBlur: 14,
  overrideColor: false,
  primaryColor: '#4cc9f0',
  secondaryColor: '#f72585',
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

/**
 * Builds one closed SVG border path tracing all four rounded viewport corners
 * and the optional top-center notch cutout using smooth cubic bezier arcs.
 */
function buildViewportBorderPath(w: number, h: number, inset: number, notch: boolean): string {
  const l = inset;
  const r = w - inset;
  const t = inset;
  const b = h - inset;
  const cr = Math.min(20, Math.max(12, Math.min(w, h) * 0.02));
  const k = 0.5522847498; // circular cubic-bezier handle factor
  const ck = cr * k;

  const restOfViewport = [
    `L ${r - cr} ${t}`,
    `C ${r - cr + ck} ${t} ${r} ${t + cr - ck} ${r} ${t + cr}`,
    `L ${r} ${b - cr}`,
    `C ${r} ${b - cr + ck} ${r - cr + ck} ${b} ${r - cr} ${b}`,
    `L ${l + cr} ${b}`,
    `C ${l + cr - ck} ${b} ${l} ${b - cr + ck} ${l} ${b - cr}`,
    `L ${l} ${t + cr}`,
    `C ${l} ${t + cr - ck} ${l + cr - ck} ${t} ${l + cr} ${t}`,
    'Z',
  ];

  if (!notch || w < 420) {
    return [`M ${l + cr} ${t}`, ...restOfViewport].join(' ');
  }

  const nw = Math.min(204, Math.max(132, w * 0.145));
  const nh = Math.min(34, Math.max(22, h * 0.036));
  const nr = 12;
  const nk = nr * k;
  const cx = w / 2;
  const nl = cx - nw / 2;
  const nri = cx + nw / 2;

  return [
    `M ${l + cr} ${t}`,
    `L ${nl - nr} ${t}`,
    `C ${nl - nr + nk} ${t} ${nl} ${t + nr - nk} ${nl} ${t + nr}`,
    `L ${nl} ${t + nh - nr}`,
    `C ${nl} ${t + nh - nr + nk} ${nl + nr - nk} ${t + nh} ${nl + nr} ${t + nh}`,
    `L ${nri - nr} ${t + nh}`,
    `C ${nri - nr + nk} ${t + nh} ${nri} ${t + nh - nr + nk} ${nri} ${t + nh - nr}`,
    `L ${nri} ${t + nr}`,
    `C ${nri} ${t + nr - nk} ${nri + nr - nk} ${t} ${nri + nr} ${t}`,
    ...restOfViewport,
  ].join(' ');
}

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
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const gradRef = useRef<SVGLinearGradientElement | null>(null);
  const bloomRef = useRef<SVGPathElement | null>(null);
  const coreRef = useRef<SVGPathElement | null>(null);

  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [primary, secondary] = useMemo<[string, string]>(() => {
    if (settings.overrideColor) return [settings.primaryColor, settings.secondaryColor];
    if (settings.gradientMode === 'music-sync' && playing && artworkUrl) {
      return [albumPalette.primaryHex, albumPalette.secondaryHex];
    }
    return [FALLBACK_PALETTE.primaryHex, FALLBACK_PALETTE.secondaryHex];
  }, [
    settings.overrideColor,
    settings.primaryColor,
    settings.secondaryColor,
    settings.gradientMode,
    playing,
    artworkUrl,
    albumPalette.primaryHex,
    albumPalette.secondaryHex,
  ]);

  const borderPath = useMemo(
    () => buildViewportBorderPath(vp.w, vp.h, Math.max(3, settings.thickness * 0.65), settings.notch),
    [vp.w, vp.h, settings.thickness, settings.notch],
  );

  // Lightweight GPU-friendly single-path gradient rotation & bass/energy pulse
  useEffect(() => {
    if (!enabled) return;
    const grad = gradRef.current;
    const bloom = bloomRef.current;
    const core = coreRef.current;
    if (!grad || !bloom || !core) return;

    if (settings.animationMode === 'none') {
      grad.setAttribute('gradientTransform', 'rotate(25 0.5 0.5)');
      bloom.style.opacity = '0.58';
      core.style.opacity = '0.94';
      return;
    }

    let raf = 0;
    let angle = 0;
    let smoothedEnergy = 0.52;
    let lastTs = performance.now();
    let lastGradUpdate = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const isSync = settings.gradientMode === 'music-sync' && playing;
      const playSec = getLyricsPlayhead()?.sec ?? now / 1000;
      const beat = isSync ? Math.pow((Math.sin(playSec * Math.PI * 2 * 1.95) + 1) * 0.5, 2.0) : 0.25;
      const swell = (Math.sin(now * 0.0011) + 1) * 0.5;
      const target = isSync ? 0.55 + beat * 0.35 + swell * 0.1 : 0.42 + swell * 0.18;
      smoothedEnergy += (target - smoothedEnergy) * 0.14;

      const speedDegPerSec = isSync ? 28 + smoothedEnergy * 24 : 12;
      angle = (angle + speedDegPerSec * dt) % 360;

      // Throttle SVG gradient matrix updates to ~24fps to slash full-viewport blur repaint cost
      if (now - lastGradUpdate >= 40) {
        lastGradUpdate = now;
        grad.setAttribute('gradientTransform', `rotate(${angle.toFixed(1)} 0.5 0.5)`);
      }
      bloom.style.opacity = Math.min(1, 0.45 + smoothedEnergy * 0.55).toFixed(3);
      core.style.opacity = Math.min(1, 0.72 + smoothedEnergy * 0.28).toFixed(3);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled, settings.animationMode, settings.gradientMode, playing, vp.w, vp.h]);

  if (!enabled) return null;

  return (
    <svg
      aria-hidden="true"
      width={vp.w}
      height={vp.h}
      viewBox={`0 0 ${vp.w} ${vp.h}`}
      className="pointer-events-none fixed inset-0 z-12 overflow-visible"
    >
      <defs>
        <linearGradient
          ref={gradRef}
          id="wavr-lumn-grad"
          gradientUnits="objectBoundingBox"
          spreadMethod="reflect"
          x1="0"
          y1="0"
          x2="1"
          y2="1"
        >
          <stop offset="0%" stopColor={primary} />
          <stop offset="28%" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="56%" stopColor={secondary} />
          <stop offset="82%" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="100%" stopColor={primary} />
        </linearGradient>
      </defs>

      {/* Soft atmospheric outer edge stroke (no extra full-viewport blur pass!) */}
      <path
        d={borderPath}
        fill="none"
        stroke="url(#wavr-lumn-grad)"
        strokeWidth={settings.thickness * 6}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={{ opacity: 0.14 }}
      />

      {/* Single GPU-friendly blurred neon halo layer */}
      <path
        ref={bloomRef}
        d={borderPath}
        fill="none"
        stroke="url(#wavr-lumn-grad)"
        strokeWidth={settings.thickness * 3.2}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={{ filter: `blur(${Math.round(settings.glowBlur * 0.85)}px)`, opacity: 0.65, willChange: 'opacity' }}
      />

      {/* Crisp luminous continuous edge light tube */}
      <path
        ref={coreRef}
        d={borderPath}
        fill="none"
        stroke="url(#wavr-lumn-grad)"
        strokeWidth={settings.thickness}
        strokeLinejoin="round"
        strokeLinecap="round"
        style={{ opacity: 0.96 }}
      />
    </svg>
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

      {/* Notch toggle */}
      <label className="mb-3 flex cursor-pointer items-center justify-between text-[11.5px] text-white/82">
        <span>Notch compatibility</span>
        <input
          type="checkbox"
          checked={settings.notch}
          onChange={(e) => update('notch', e.target.checked)}
          className="size-3.5 accent-white"
        />
      </label>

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
