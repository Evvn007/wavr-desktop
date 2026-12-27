export type CelestialPatternId =
  | 'heart'
  | 'half-heart'
  | 'crescent-moon'
  | 'crown'
  | 'butterfly'
  | 'saturn'
  | 'shooting-star'
  | 'star-spark';

export const CELESTIAL_PATTERNS: readonly CelestialPatternId[] = [
  'heart',
  'half-heart',
  'crescent-moon',
  'crown',
  'butterfly',
  'saturn',
  'shooting-star',
  'star-spark',
];

/**
 * Returns the exact normalized viewport coordinate (x ∈ [0.14..0.86], y ∈ [0.2..0.8])
 * for the `step`-th lyric star dot so the dots connect dot-to-dot into clean,
 * aesthetic night-sky shapes that match the music vibe (zero mathy diagrams).
 */
export function getPatternDot(
  pattern: CelestialPatternId,
  step: number,
  _timeSec: number,
): { x: number; y: number; pointsInShape: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  let x = 0.5;
  let y = 0.5;
  let pointsInShape = 10;

  switch (pattern) {
    case 'heart': {
      pointsInShape = 12;
      const t = ((step % pointsInShape) / pointsInShape) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      x = 0.5 + (hx / 18) * 0.28;
      y = 0.5 + (hy / 18) * 0.27;
      break;
    }

    case 'half-heart': {
      // Soft half-heart curve sweeping gracefully from top center down to the tip
      const pts: [number, number][] = [
        [0.48, 0.34],
        [0.36, 0.24],
        [0.24, 0.32],
        [0.22, 0.48],
        [0.3, 0.62],
        [0.42, 0.72],
        [0.52, 0.78],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }

    case 'crescent-moon': {
      pointsInShape = 10;
      const idx = step % pointsInShape;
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

    case 'saturn': {
      const pts: [number, number][] = [
        [0.18, 0.56],
        [0.3, 0.42],
        [0.5, 0.34],
        [0.7, 0.36],
        [0.82, 0.44],
        [0.7, 0.58],
        [0.5, 0.66],
        [0.3, 0.64],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }

    case 'shooting-star': {
      // Sweeping diagonal tail soaring toward a glowing bright star point
      const pts: [number, number][] = [
        [0.16, 0.7],
        [0.28, 0.63],
        [0.4, 0.55],
        [0.52, 0.46],
        [0.64, 0.37],
        [0.76, 0.28],
        [0.82, 0.24],
      ];
      pointsInShape = pts.length;
      [x, y] = pts[step % pts.length]!;
      break;
    }

    case 'star-spark': {
      const pts: [number, number][] = [
        [0.5, 0.2],
        [0.59, 0.42],
        [0.8, 0.44],
        [0.63, 0.58],
        [0.69, 0.78],
        [0.5, 0.66],
        [0.31, 0.78],
        [0.37, 0.58],
        [0.2, 0.44],
        [0.41, 0.42],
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
