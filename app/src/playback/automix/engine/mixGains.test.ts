import { expect, it } from 'vitest';
import { mixGains, rampMix, handover, HANDOVER_SEC } from './mixGains';

it('preserves solo level, reserves headroom at the pivot and never adds power', () => {
  expect(mixGains(0)).toEqual([1, 0]);
  expect(mixGains(1)).toEqual([0, 1]);
  for (let n = 0; n <= 1024; n++) {
    const [a,b] = mixGains(n / 1024);
    expect(a*a + b*b).toBeLessThanOrEqual(1);
    expect(a*a + b*b).toBeGreaterThan(.83);
  }
});

it('keeps both decks on the same audio clock and reaches unity exactly', () => {
  const times: number[][] = [[], []];
  const channel = (n: number) => ({
    linearRampToValueAtTime: (value: number, time: number) => times[n]!.push(value, time),
  }) as unknown as AudioParam;
  rampMix(channel(0), channel(1), 100, 108, .7, 1);
  expect(times[0]!.slice(-2)).toEqual([0, 108]);
  expect(times[1]!.slice(-2)).toEqual([1, 108]);
  for (let i = 0; i < times[0]!.length; i += 2) {
    expect(times[0]![i + 1]).toBe(times[1]![i + 1]);
    expect(times[0]![i]! ** 2 + times[1]![i]! ** 2).toBeLessThanOrEqual(1);
  }
});

it('keeps identical audio at unity throughout both sides of the handover', () => {
  const envelope = (rising: boolean) => {
    const values: [number, number][] = [];
    const add = (gain: number, time: number) => values.push([gain, time]);
    handover({ setValueAtTime: add, linearRampToValueAtTime: add } as unknown as AudioParam, 10, rising);
    return values;
  };
  const a = envelope(false), b = envelope(true);
  expect(a[0]).toEqual([1, 10]);
  expect(b.at(-1)).toEqual([1, 10 + HANDOVER_SEC]);
  a.forEach(([gain, time], i) => {
    expect(time).toBe(b[i]![1]);
    expect(gain + b[i]![0]).toBeCloseTo(1, 12);
  });
});

it('eases into and out of silence without moving the midpoint', () => {
  expect(mixGains(.001)[1]).toBeLessThan(.0001);
  expect(mixGains(.999)[0]).toBeLessThan(.0001);
  expect(mixGains(.5)[0]).toBeCloseTo(mixGains(.5)[1], 10);
});
