import { it, expect } from 'vitest';
import { lyricIndex } from './lyricIndex';

it('matches a chronological scan including ties, gaps, reverse seeks and boundaries', () => {
  const lines = [100, 200, 200, 400, 500].map(timeMs => ({ timeMs }));
  for (const ms of [0, 100, 199, 200, 800, 410, 400, 210, 50]) {
    expect(lyricIndex(lines, ms)).toBe(lines.filter(l => l.timeMs <= ms).length - 1);
  }
  expect(lyricIndex([], 123)).toBe(-1);
});
