import { expect, it, vi } from 'vitest';
import { RecentCache, sharePending } from './recentCache';

it('evicts the least recently used result and respects negative hits', () => {
  const cache = new RecentCache<number | null>(2);
  cache.set('a', null);
  cache.set('b', 2);
  expect(cache.get('a')).toBeNull();
  cache.set('c', 3);
  expect(cache.get('b')).toBeUndefined();
  expect(cache.get('a')).toBeNull();
  cache.clear();
  expect(cache.get('c')).toBeUndefined();
});

it('expires even frequently read results', () => {
  vi.useFakeTimers();
  try {
    const cache = new RecentCache<number>(2, 50);
    cache.set('a', 1);
    vi.advanceTimersByTime(49);
    expect(cache.get('a')).toBe(1);
    vi.advanceTimersByTime(1);
    expect(cache.get('a')).toBeUndefined();
  } finally { vi.useRealTimers(); }
});

it('shares pending image work, releases failed requests and allows retry', async () => {
  const load = vi.fn(async (url: string) => url).mockRejectedValueOnce(new Error('offline'));
  const shared = sharePending(load);
  const a = shared('cover');
  expect(shared('cover')).toBe(a);
  await expect(a).rejects.toThrow('offline');
  expect(await shared('cover')).toBe('cover');
  expect(load).toHaveBeenCalledTimes(2);
});
