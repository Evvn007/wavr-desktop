// Extracts a luminous 4-color multi-stop palette from album artwork for
// ambient edge lighting and multi-color animated lyrics. Pure pixel math +
// small cached canvas sampler so it runs cleanly at 60fps without lag.

export interface GlowPalette {
  /** Dominant luminous hue (used for Primary 60% & main word glow). */
  primary: string;
  /** Distinct secondary luminous hue (used for Secondary 40% & alternating words). */
  secondary: string;
  /** Third vibrant harmonic stop (for multi-color cycling). */
  accent: string;
  /** Bright highlight spark color (for current word bloom & stars). */
  spark: string;
  /** All 4 stops in order. */
  stops: [string, string, string, string];
  /** True when derived from an image rather than the neutral default. */
  fromArtwork: boolean;
}

type Rgb = [number, number, number];

export const DEFAULT_GLOW_PALETTE: GlowPalette = {
  primary: '#ff4f8b',
  secondary: '#6b7cff',
  accent: '#28d8ff',
  spark: '#ffd166',
  stops: ['#ff4f8b', '#6b7cff', '#28d8ff', '#ffd166'],
  fromArtwork: false,
};

const cache = new Map<string, GlowPalette>();
const MAX_CACHE = 64;

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

function liftToGlow(rgb: Rgb, lightnessBoost = 0): Rgb {
  const [h, s, l] = rgbToHsl(rgb);
  if (s < 0.11) {
    // Achromatic cover: crisp cool/warm silver-white glow rather than muddy grey.
    return hslToRgb(220, 0.08, Math.min(0.92, Math.max(0.76, l + 0.12 + lightnessBoost)));
  }
  const sat = Math.max(0.72, Math.min(0.98, s * 1.28));
  const lit = Math.min(0.76, Math.max(0.56, l * 0.65 + 0.30 + lightnessBoost));
  return hslToRgb(h, sat, lit);
}

function rgbDistSq(a: Rgb, b: Rgb): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function paletteFromPixels(px: ArrayLike<number>): GlowPalette {
  const samples: { rgb: Rgb; weight: number }[] = [];
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3]! < 140) continue;
    const rgb: Rgb = [px[i]!, px[i + 1]!, px[i + 2]!];
    const [, s, l] = rgbToHsl(rgb);
    const midtone = 1 - Math.abs(l - 0.52) * 1.65;
    const weight = Math.max(0.02, 0.06 + s * Math.max(0.1, midtone) * 1.4);
    samples.push({ rgb, weight });
  }
  if (!samples.length) return DEFAULT_GLOW_PALETTE;

  // Pick up to 4 well-separated vivid seeds deterministically.
  samples.sort((a, b) => b.weight - a.weight);
  const seeds: Rgb[] = [samples[0]!.rgb];
  for (const s of samples) {
    if (seeds.length >= 4) break;
    if (seeds.every((existing) => rgbDistSq(existing, s.rgb) > 58 ** 2)) {
      seeds.push(s.rgb);
    }
  }

  // Run 6 compact weighted k-means passes.
  let centroids = seeds.map((c) => [...c] as Rgb);
  let masses = centroids.map(() => 0);
  for (let pass = 0; pass < 6; pass++) {
    const acc = centroids.map(() => [0, 0, 0, 0]);
    for (const sample of samples) {
      let best = 0;
      let bestDist = Infinity;
      for (let j = 0; j < centroids.length; j++) {
        const d = rgbDistSq(centroids[j]!, sample.rgb);
        if (d < bestDist) {
          bestDist = d;
          best = j;
        }
      }
      const bucket = acc[best]!;
      bucket[0]! += sample.rgb[0] * sample.weight;
      bucket[1]! += sample.rgb[1] * sample.weight;
      bucket[2]! += sample.rgb[2] * sample.weight;
      bucket[3]! += sample.weight;
    }
    centroids = acc.map((b, j) =>
      b[3]! > 0 ? [b[0]! / b[3]!, b[1]! / b[3]!, b[2]! / b[3]!] : centroids[j]!,
    );
    masses = acc.map((b) => b[3]!);
  }

  const ranked = centroids
    .map((rgb, i) => ({ rgb, score: masses[i]! * (0.4 + rgbToHsl(rgb)[1]) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.rgb);

  const primaryRgb = liftToGlow(ranked[0] ?? samples[0]!.rgb);
  const [pH, pS, pL] = rgbToHsl(primaryRgb);

  let secondaryRgb: Rgb;
  if (ranked[1]) {
    const lifted = liftToGlow(ranked[1]);
    secondaryRgb = rgbDistSq(lifted, primaryRgb) > 42 ** 2 ? lifted : hslToRgb(pH + 46, Math.max(0.75, pS), pL);
  } else {
    secondaryRgb = hslToRgb(pH + 48, Math.max(0.76, pS), Math.min(0.74, pL + 0.03));
  }

  let accentRgb: Rgb;
  if (ranked[2]) {
    const lifted = liftToGlow(ranked[2]);
    accentRgb = rgbDistSq(lifted, primaryRgb) > 38 ** 2 && rgbDistSq(lifted, secondaryRgb) > 38 ** 2
      ? lifted
      : hslToRgb(pH - 52, Math.max(0.74, pS), Math.min(0.74, pL + 0.02));
  } else {
    accentRgb = hslToRgb(pH - 52, Math.max(0.74, pS), Math.min(0.76, pL + 0.04));
  }

  const sparkRgb = ranked[3]
    ? liftToGlow(ranked[3], 0.08)
    : hslToRgb(pH + 22, Math.min(0.95, Math.max(0.35, pS)), 0.80);

  const primary = toHex(primaryRgb);
  const secondary = toHex(secondaryRgb);
  const accent = toHex(accentRgb);
  const spark = toHex(sparkRgb);
  return {
    primary,
    secondary,
    accent,
    spark,
    stops: [primary, secondary, accent, spark],
    fromArtwork: true,
  };
}

/** Builds a 2-stop 60%/40% conic-gradient stop string from custom override colors. */
export function buildOverrideGradientStops(primary: string, secondary: string): string {
  return `${primary} 0deg, ${primary} 150deg, ${secondary} 216deg, ${secondary} 315deg, ${primary} 360deg`;
}

/** Builds a smooth flowing multi-stop conic-gradient from a 4-color GlowPalette. */
export function buildAlbumGradientStops(palette: GlowPalette): string {
  const [a, b, c, d] = palette.stops;
  return `${a} 0deg, ${b} 105deg, ${c} 205deg, ${d} 290deg, ${a} 360deg`;
}

export async function loadGlowPalette(url: string | null | undefined): Promise<GlowPalette> {
  if (!url) return DEFAULT_GLOW_PALETTE;
  const hit = cache.get(url);
  if (hit) return hit;

  const palette = await new Promise<GlowPalette>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const size = 28;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(DEFAULT_GLOW_PALETTE);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        resolve(paletteFromPixels(data));
      } catch {
        resolve(DEFAULT_GLOW_PALETTE);
      }
    };
    img.onerror = () => resolve(DEFAULT_GLOW_PALETTE);
    img.src = url;
  });

  if (cache.size >= MAX_CACHE) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  cache.set(url, palette);
  return palette;
}
