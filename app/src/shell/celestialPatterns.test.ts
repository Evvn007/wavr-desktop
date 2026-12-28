import { expect, it } from 'vitest';
import { CELESTIAL_PATTERNS, getPatternDot, scheduleFades } from './celestialPatterns';

it.each(CELESTIAL_PATTERNS)('keeps every %s vertex through completion, then fades together', pattern => {
  const count = getPatternDot(pattern, 0, 16 / 9).pointsInShape;
  const nodes: { shapeId: number; exitingAt: number | null }[] = [];
  for (let i = 0; i < count; i++) {
    nodes.push({ shapeId: 1, exitingAt: null });
    scheduleFades(nodes, i * 90);
    expect(nodes.every(n => n.exitingAt === null)).toBe(true);
  }
  nodes.push({ shapeId: 0, exitingAt: null });
  scheduleFades(nodes, 1900);
  expect(nodes.every(n => n.exitingAt === null)).toBe(true);
  nodes.push({ shapeId: 0, exitingAt: null });
  scheduleFades(nodes, 2000);
  scheduleFades(nodes, 2100);
  expect(nodes.slice(0, count).every(n => n.exitingAt === 3800)).toBe(true);
  expect(nodes[count]!.exitingAt).toBeNull();
});

it('preserves the trail limit outside shapes', () => {
  const nodes = Array.from({ length: 12 }, () => ({ shapeId: 0, exitingAt: null }));
  scheduleFades(nodes, 500);
  expect(nodes.filter(n => n.exitingAt === null)).toHaveLength(10);
});

it.each([.5, 1, 16 / 9, 21 / 9])('keeps the heart proportional on a %s aspect screen', aspect => {
  const right = getPatternDot('heart', 4, aspect);
  const left = getPatternDot('heart', 10, aspect);
  const tip = getPatternDot('heart', 7, aspect);
  expect((right.x - left.x) * aspect / (tip.y - .49)).toBeCloseTo(2 / .94);
});
