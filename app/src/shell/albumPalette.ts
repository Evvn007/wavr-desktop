import { sharePending } from '@/lib/recentCache';
import { useEffect, useState } from 'react';

export interface AlbumPalette {
  primaryHex: string;
  secondaryHex: string;
  primaryRgb: [number, number, number];
  secondaryRgb: [number, number, number];
}

export const FALLBACK_PALETTE: AlbumPalette = {
  primaryHex: '#ffffff',
  secondaryHex: '#cbd5e1',
  primaryRgb: [255, 255, 255],
  secondaryRgb: [203, 213, 225],
};

const paletteCache = new Map<string, AlbumPalette>();

function liftRgb(r: number, g: number, b: number): [number, number, number] {
  const lift = (v: number) => Math.min(255, Math.round(v * 0.72 + 72));
  return [lift(r), lift(g), lift(b)];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function extractAlbumPalette(url: string): Promise<AlbumPalette> {
  const cached = paletteCache.get(url);
  if (cached) return Promise.resolve(cached);

  return loadPalette(url);
}

const loadPalette = sharePending((url) => {
  return new Promise<AlbumPalette>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(FALLBACK_PALETTE);
        ctx.drawImage(img, 0, 0, 16, 16);
        const data = ctx.getImageData(0, 0, 16, 16).data;
        let r1 = 0, g1 = 0, b1 = 0, w1 = 0;
        let r2 = 0, g2 = 0, b2 = 0, w2 = 0;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = max / 255;
          const w = 0.14 + sat * 3.0 + lum * 0.4;
          if (i < data.length / 2) {
            r1 += r * w; g1 += g * w; b1 += b * w; w1 += w;
          } else {
            r2 += r * w; g2 += g * w; b2 += b * w; w2 += w;
          }
        }
        const primaryRgb: [number, number, number] =
          w1 > 0 ? liftRgb(r1 / w1, g1 / w1, b1 / w1) : FALLBACK_PALETTE.primaryRgb;
        const secondaryRgb: [number, number, number] =
          w2 > 0 ? liftRgb(r2 / w2, g2 / w2, b2 / w2) : primaryRgb;
        const result: AlbumPalette = {
          primaryHex: rgbToHex(primaryRgb),
          secondaryHex: rgbToHex(secondaryRgb),
          primaryRgb,
          secondaryRgb,
        };
        if (paletteCache.size >= 64) {
          const first = paletteCache.keys().next().value;
          if (first) paletteCache.delete(first);
        }
        paletteCache.set(url, result);
        resolve(result);
      } catch {
        resolve(FALLBACK_PALETTE);
      }
    };
    img.onerror = () => resolve(FALLBACK_PALETTE);
    img.src = url;
  });
});

export function useAlbumPalette(artworkUrl: string | null, enabled = true): AlbumPalette {
  const [palette, setPalette] = useState<AlbumPalette>(FALLBACK_PALETTE);
  useEffect(() => {
    if (!enabled || !artworkUrl) {
      setPalette(FALLBACK_PALETTE);
      return;
    }
    let active = true;
    void extractAlbumPalette(artworkUrl).then((next) => {
      if (active) setPalette(next);
    });
    return () => { active = false; };
  }, [artworkUrl, enabled]);
  return palette;
}
