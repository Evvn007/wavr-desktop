import { useEffect, useState, type CSSProperties } from 'react';
import { usePlayer } from '@/state/player';

/**
 * Refined Lumn-style ambient perimeter lighting for the full-screen player.
 * Extracts a vivid 2-color palette from the album artwork once per track and
 * paints a smooth breathing dual-sweep edge aura + delicate hairline bezel.
 */
function samplePalette(url: string): Promise<[string, string]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 20;
        c.height = 20;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(['rgb(160,180,255)', 'rgb(96,118,200)']);
        ctx.drawImage(img, 0, 0, 20, 20);
        const data = ctx.getImageData(0, 0, 20, 20).data;
        let r1 = 0, g1 = 0, b1 = 0, w1 = 0;
        let r2 = 0, g2 = 0, b2 = 0, w2 = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = max / 255;
          const w = 0.15 + sat * 2.6 + lum * 0.5;
          if (i < data.length / 2) {
            r1 += r * w; g1 += g * w; b1 += b * w; w1 += w;
          } else {
            r2 += r * w; g2 += g * w; b2 += b * w; w2 += w;
          }
        }
        const c1 = w1 > 0 ? `rgb(${Math.round(r1 / w1)}, ${Math.round(g1 / w1)}, ${Math.round(b1 / w1)})` : 'rgb(160,180,255)';
        const c2 = w2 > 0 ? `rgb(${Math.round(r2 / w2)}, ${Math.round(g2 / w2)}, ${Math.round(b2 / w2)})` : c1;
        resolve([c1, c2]);
      } catch {
        resolve(['rgb(160,180,255)', 'rgb(110,130,210)']);
      }
    };
    img.onerror = () => resolve(['rgb(160,180,255)', 'rgb(110,130,210)']);
    img.src = url;
  });
}

export function AmbientRimLight({ enabled }: { enabled: boolean }) {
  const artworkUrl = usePlayer((s) => s.nowPlaying?.artworkUrl ?? null);
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  const [colors, setColors] = useState<[string, string]>(['rgba(255,255,255,0.22)', 'rgba(195,210,255,0.16)']);

  useEffect(() => {
    if (!enabled || !artworkUrl) return;
    let active = true;
    void samplePalette(artworkUrl).then((next) => {
      if (active) setColors(next);
    });
    return () => {
      active = false;
    };
  }, [enabled, artworkUrl]);

  if (!enabled) return null;

  const style = {
    '--rim-a': colors[0],
    '--rim-b': colors[1],
  } as CSSProperties;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-1 overflow-hidden transition-opacity duration-700"
      style={style}
    >
      {/* Primary sweeping radial aura */}
      <div
        className={`absolute inset-0 transition-opacity duration-1000 ${playing ? 'animate-[lumn-breathe_5.2s_ease-in-out_infinite]' : 'opacity-28'}`}
        style={{
          background:
            'radial-gradient(64% 46% at 14% 2%, color-mix(in srgb, var(--rim-a) 34%, transparent), transparent 72%), ' +
            'radial-gradient(64% 46% at 88% 98%, color-mix(in srgb, var(--rim-b) 30%, transparent), transparent 72%)',
        }}
      />
      {/* Counter-phase opposite-corner sweep for organic living feel */}
      <div
        className={`absolute inset-0 transition-opacity duration-1000 ${playing ? 'animate-[lumn-sweep_8.4s_ease-in-out_infinite_alternate]' : 'opacity-18'}`}
        style={{
          background:
            'radial-gradient(50% 38% at 88% 6%, color-mix(in srgb, var(--rim-b) 24%, transparent), transparent 70%), ' +
            'radial-gradient(50% 38% at 12% 94%, color-mix(in srgb, var(--rim-a) 22%, transparent), transparent 70%)',
        }}
      />
      {/* Clean continuous perimeter light bezel */}
      <div
        className="absolute inset-0 rounded-[inherit] transition-shadow duration-700"
        style={{
          boxShadow: playing
            ? 'inset 0 0 48px color-mix(in srgb, var(--rim-a) 24%, transparent), inset 0 0 14px color-mix(in srgb, var(--rim-b) 20%, transparent), inset 0 0 0 1px color-mix(in srgb, var(--rim-a) 22%, transparent)'
            : 'inset 0 0 22px color-mix(in srgb, var(--rim-a) 10%, transparent), inset 0 0 0 1px rgba(255,255,255,0.06)',
        }}
      />
    </div>
  );
}
