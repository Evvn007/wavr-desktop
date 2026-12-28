import { expect, it } from 'vitest';
import { extraLinks, nextStar, type SkyPoint } from './celestialTrail';

it.each([.5, 1, 16 / 9, 21 / 9])('keeps word steps visible and connected at aspect %s', aspect => {
  let seed = 441;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const trail: SkyPoint[] = [];
  let connections = 0;
  for (let i = 0; i < 400; i++) {
    const point = nextStar(trail, aspect, random);
    expect(point.x >= .14 && point.x <= .86 && point.y >= .23 && point.y <= .76).toBe(true);
    const prev = trail.at(-1);
    if (prev) {
      const step = Math.hypot((point.x - prev.x) * aspect, point.y - prev.y) / Math.min(1, aspect);
      expect(step).toBeGreaterThanOrEqual(.1449);
      expect(step).toBeLessThanOrEqual(.2651);
    }
    const links = extraLinks(trail, point, aspect);
    expect(links.length).toBeLessThanOrEqual(2);
    expect(links.every(offset => offset >= 2 && offset <= trail.length)).toBe(true);
    connections += links.length;
    trail.push(point);
    if (trail.length > 11) trail.shift();
  }
  expect(connections).toBeGreaterThan(0);
});
