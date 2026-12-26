import { useEffect, useRef, type CSSProperties } from 'react';
import {
  buildAlbumGradientStops,
  buildOverrideGradientStops,
  type GlowPalette,
} from '@/lib/artworkGlowPalette';
import { useLyricsVisualSettings } from '@/lyrics/visualSettings';

/**
 * Lumn-style 3-layer screen-edge ambient lighting:
 * wide outward/inward bloom, smooth mid glow, and a crisp luminous rim.
 * Uses pure GPU-composited conic-gradient rotation + optional Music Sync energy pulse.
 */
export function AmbientEdgeLight({
  palette,
  playing,
  beatSeed = 0,
}: {
  palette: GlowPalette;
  playing: boolean;
  /** Incremented/changed when active word or line advances so Music Sync pulses on cadence. */
  beatSeed?: number;
}) {
  const enabled = useLyricsVisualSettings((s) => s.ambientEnabled);
  const gradientMode = useLyricsVisualSettings((s) => s.ambientGradient);
  const animationMode = useLyricsVisualSettings((s) => s.ambientAnimation);
  const thickness = useLyricsVisualSettings((s) => s.ambientThickness);
  const glow = useLyricsVisualSettings((s) => s.ambientGlow);
  const overrideAlbumColor = useLyricsVisualSettings((s) => s.overrideAlbumColor);
  const primary = useLyricsVisualSettings((s) => s.ambientPrimary);
  const secondary = useLyricsVisualSettings((s) => s.ambientSecondary);

  const rootRef = useRef<HTMLDivElement>(null);
  const pulseRef = useRef(0);
  const lastBeatRef = useRef(beatSeed);

  useEffect(() => {
    if (beatSeed !== lastBeatRef.current) {
      lastBeatRef.current = beatSeed;
      pulseRef.current = 1;
    }
  }, [beatSeed]);

  useEffect(() => {
    if (!enabled || gradientMode !== 'music-sync' || animationMode === 'none') {
      rootRef.current?.style.setProperty('--wavr-ambient-lvl', playing ? '0.45' : '0.2');
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - t0) / 1000;
      if (playing) {
        // Gentle breathing wave combined with word-cadence impulses.
        pulseRef.current *= 0.91;
        const breathe = 0.42 + 0.24 * Math.sin(elapsed * 2.1) + 0.12 * Math.sin(elapsed * 4.4);
        const level = Math.min(1, Math.max(0.18, breathe + pulseRef.current * 0.52));
        rootRef.current?.style.setProperty('--wavr-ambient-lvl', level.toFixed(3));
      } else {
        pulseRef.current *= 0.85;
        rootRef.current?.style.setProperty('--wavr-ambient-lvl', '0.22');
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled, gradientMode, animationMode, playing]);

  if (!enabled) return null;

  const stops = overrideAlbumColor
    ? buildOverrideGradientStops(primary, secondary)
    : buildAlbumGradientStops(palette);
  const glowFactor = glow / 100;
  const spinClass =
    animationMode === 'none'
      ? ''
      : gradientMode === 'music-sync' && playing
        ? 'wavr-ambient-spin-fast'
        : 'wavr-ambient-spin';

  const style = {
    '--wavr-amb-th': `${thickness}px`,
    '--wavr-amb-glow': glowFactor.toFixed(3),
    '--wavr-amb-grad': `conic-gradient(from var(--wavr-amb-spin, 0deg), ${stops})`,
    '--wavr-ambient-lvl': playing ? '0.52' : '0.24',
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={`wavr-ambient-root ${spinClass}`}
      style={style}
      aria-hidden="true"
    >
      <div className="wavr-ambient-layer wavr-ambient-bloom">
        <div className="wavr-ambient-ring" />
      </div>
      <div className="wavr-ambient-layer wavr-ambient-soft">
        <div className="wavr-ambient-ring" />
      </div>
      <div className="wavr-ambient-layer wavr-ambient-edge">
        <div className="wavr-ambient-ring" />
      </div>
    </div>
  );
}
