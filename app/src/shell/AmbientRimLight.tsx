import { useEffect, useState, type CSSProperties } from 'react';
import { usePlayer } from '@/state/player';

/**
 * Lumn-style ambient edge lighting for the full-screen player.
 * Extracts a vivid accent color from the current album cover (once per track)
 * and paints a soft breathing rim glow along all 4 screen edges.
 * Pure CSS + opacity/transform only — zero WebGL overhead or idle polling.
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
        if (!ctx) return resolve(['rgb(160,180,255)', 'rgb(90,110,190)']);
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
          const w = 0.15 + sat * 2.4 + lum * 0.6;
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
  const [colors, setColors] = useState<[string, string]>(['rgba(255,255,255,0.28)', 'rgba(200,210,255,0.22)']);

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
      {/* Top & bottom ambient edges */}
      <div
        className={`absolute inset-x-[-10%] -top-14 h-36 rounded-full opacity-55 blur-[56px] transition-colors duration-1000 ${playing ? 'animate-[lumn-breathe_4.6s_ease-in-out_infinite]' : 'opacity-28'}`}
        style={{ background: 'linear-gradient(90deg, var(--rim-a), var(--rim-b), var(--rim-a))' }}
      />
      <div
        className={`absolute inset-x-[-10%] -bottom-16 h-40 rounded-full opacity-50 blur-[60px] transition-colors duration-1000 ${playing ? 'animate-[lumn-breathe_5.4s_ease-in-out_infinite_reverse]' : 'opacity-24'}`}
        style={{ background: 'linear-gradient(90deg, var(--rim-b), var(--rim-a), var(--rim-b))' }}
      />
      {/* Left & right ambient edges */}
      <div
        className={`absolute inset-y-[-8%] -left-14 w-32 rounded-full opacity-45 blur-[54px] transition-colors duration-1000 ${playing ? 'animate-[lumn-breathe_5.1s_ease-in-out_infinite]' : 'opacity-20'}`}
        style={{ background: 'linear-gradient(180deg, var(--rim-a), var(--rim-b))' }}
      />
      <div
        className={`absolute inset-y-[-8%] -right-14 w-32 rounded-full opacity-45 blur-[54px] transition-colors duration-1000 ${playing ? 'animate-[lumn-breathe_4.9s_ease-in-out_infinite_reverse]' : 'opacity-20'}`}
        style={{ background: 'linear-gradient(180deg, var(--rim-b), var(--rim-a))' }}
      />
      {/* Ultra-crisp inner hairline light bezel */}
      <div
        className="absolute inset-0 rounded-[inherit] transition-shadow duration-700"
        style={{
          boxShadow: playing
            ? 'inset 0 0 28px color-mix(in srgb, var(--rim-a) 32%, transparent), inset 0 0 0 1px color-mix(in srgb, var(--rim-a) 26%, transparent)'
            : 'inset 0 0 18px color-mix(in srgb, var(--rim-a) 16%, transparent), inset 0 0 0 1px rgba(255,255,255,0.08)',
        }}
      />
    </div>
  );
}
