export type CelestialPatternId =
  | 'hollow-heart'
  | 'crescent-moon'
  | 'crown'
  | 'butterfly'
  | 'infinity'
  | 'rose'
  | 'helix'
  | 'saturn'
  | 'hourglass'
  | 'lightning'
  | 'nested-triangles';

export const CELESTIAL_PATTERNS: readonly CelestialPatternId[] = [
  'hollow-heart',
  'crescent-moon',
  'crown',
  'butterfly',
  'infinity',
  'rose',
  'helix',
  'saturn',
  'hourglass',
  'lightning',
  'nested-triangles',
];

/**
 * Returns the exact normalized viewport coordinate (x ∈ [0.14..0.86], y ∈ [0.2..0.8])
 * for the `step`-th lyric star dot so the dots connect dot-to-dot into the shape!
 */
export function getPatternDot(
  pattern: CelestialPatternId,
  step: number,
  timeSec: number,
): { x: number; y: number; pointsInShape: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  let x = 0.5;
  let y = 0.5;
  let pointsInShape = 10;

  switch (pattern) {
    case 'hollow-heart': {
      pointsInShape = 12;
      const t = ((step % pointsInShape) / pointsInShape) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      x = 0.5 + (hx / 18) * 0.28;
      y = 0.5 + (hy / 18) * 0.27;
      break;
    }

    case 'crescent-moon': {
      pointsInShape = 10;
      const idx = step % pointsInShape;
      // First 6 dots trace the outer thick arc, next 4 return along the inner arc
      if (idx < 6) {
        const a = -Math.PI * 0.65 + (idx / 5) * Math.PI * 1.3;
        x = 0.5 + Math.cos(a) * 0.22;
        y = 0.5 + Math.sin(a) * 0.28;
      } else {
        const u = (idx - 6) / 3;
        const a = Math.PI * 0.55 - u * Math.PI * 1.1;
        x = 0.56 + Math.cos(a) * 0.14;
        y = 0.5 + Math.sin(a) * 0.22;
      }
      break;
    }

    case 'crown': {
      const pts: [number, number][] = [
        [0.2, 0.68],
        [0.18, 0.34],
        [0.34, 0.52],
        [0.5, 0.24],
        [0.66, 0.52],
        [0.82, 0.34],
        [0.8, 0.68],
        [0.5, 0.7],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }

    case 'butterfly': {
      // Alternates left & right symmetric wing loops
      const pts: [number, number][] = [
        [0.5, 0.52],
        [0.32, 0.24],
        [0.16, 0.36],
        [0.24, 0.62],
        [0.38, 0.72],
        [0.5, 0.52],
        [0.62, 0.72],
        [0.76, 0.62],
        [0.84, 0.36],
        [0.68, 0.24],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }

    case 'infinity': {
      pointsInShape = 12;
      const t = ((step % pointsInShape) / pointsInShape) * Math.PI * 2;
      const denom = 1 + Math.sin(t) * Math.sin(t);
      const a = 0.34;
      x = 0.5 + (a * Math.cos(t)) / denom;
      y = 0.5 + (a * Math.sin(t) * Math.cos(t)) / denom;
      break;
    }

    case 'rose': {
      pointsInShape = 12;
      const t = ((step % pointsInShape) / pointsInShape) * Math.PI * 2;
      const r = 0.27 * (0.45 + 0.55 * Math.abs(Math.cos(3 * t)));
      x = 0.5 + Math.cos(t + timeSec * 0.08) * r * 1.1;
      y = 0.5 + Math.sin(t + timeSec * 0.08) * r;
      break;
    }

    case 'helix': {
      pointsInShape = 12;
      const idx = step % pointsInShape;
      const u = idx / (pointsInShape - 1);
      const strand = idx % 2 === 0 ? 1 : -1;
      x = 0.16 + u * 0.68;
      y = 0.5 + strand * Math.sin(u * Math.PI * 2.5) * 0.22;
      break;
    }

    case 'saturn': {
      // First 8 trace tilted elliptical ring, last 4 trace central glowing planet
      const pts: [number, number][] = [
        [0.18, 0.56],
        [0.3, 0.42],
        [0.5, 0.34],
        [0.7, 0.36],
        [0.82, 0.44],
        [0.7, 0.58],
        [0.5, 0.66],
        [0.3, 0.64],
        [0.44, 0.44],
        [0.56, 0.44],
        [0.56, 0.56],
        [0.44, 0.56],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }

    case 'hourglass': {
      const pts: [number, number][] = [
        [0.32, 0.24],
        [0.68, 0.24],
        [0.5, 0.5],
        [0.32, 0.76],
        [0.68, 0.76],
        [0.5, 0.5],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }

    case 'lightning': {
      const pts: [number, number][] = [
        [0.56, 0.2],
        [0.36, 0.48],
        [0.54, 0.48],
        [0.42, 0.8],
        [0.66, 0.46],
        [0.48, 0.46],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }

    case 'nested-triangles': {
      const pts: [number, number][] = [
        [0.5, 0.22],
        [0.72, 0.64],
        [0.28, 0.64],
        [0.5, 0.22],
        [0.28, 0.36],
        [0.72, 0.36],
        [0.5, 0.78],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }
  }

  return {
    x: clamp(x, 0.14, 0.86),
    y: clamp(y, 0.2, 0.8),
    pointsInShape,
  };
}
