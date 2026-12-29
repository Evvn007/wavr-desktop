// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SpotifyTrack } from '@wavr/shared/bridge';

const search = vi.hoisted(() => vi.fn());
vi.mock('@/data/music/api', () => ({ searchSongs: search }));
vi.mock('@/extension/bridge', () => ({ getBridge: () => null }));
vi.mock('@/extension/useSpotifyAuth', () => ({ useSpotifySignedIn: () => true }));
const { matchToYouTube } = await import('./api');
const { useSpotifyTrackRows } = await import('./queries');
const source = (id: string): SpotifyTrack => ({
  id, title: 'Sky', artist: 'Cloud', album: null, durationMs: 180000, imageUrl: null,
});
const hit = { videoId: 'song', title: 'Sky', artists: [{ name: 'Cloud', id: null }], durationSec: 180 };
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  search.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('rechecks an empty answer immediately and shares the successful match', async () => {
  search.mockResolvedValue([]);
  const track = source('retry-empty');
  expect(await matchToYouTube(track)).toBeNull();
  search.mockClear().mockResolvedValue([hit]);
  const results = await Promise.all([matchToYouTube(track), matchToYouTube(track)]);
  expect(results[0]?.videoId).toBe('song');
  expect((await matchToYouTube(track))?.videoId).toBe('song');
  expect(search).toHaveBeenCalledTimes(1);
});

it('retains a match delivered after 15 seconds of queue and provider time', async () => {
  search.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve([hit]), 4400)));
  const queued = Array.from({ length: 9 }, (_, i) => matchToYouTube(source('queued-' + i)));
  const root = createRoot(document.createElement('div'));
  const tracks = [source('late')];
  let state!: ReturnType<typeof useSpotifyTrackRows>;
  function Page() { state = useSpotifyTrackRows('late', tracks); return null; }
  try {
    await act(async () => root.render(createElement(Page)));
    await act(async () => vi.advanceTimersByTimeAsync(15500));
    expect(state.rows[0]?.unavailable).toBe('matching');
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(state.rows[0]?.videoId).toBe('song');
    await Promise.all(queued);
  } finally { act(() => root.unmount()); }
});

it('shows retry after a provider failure and lets a click recover', async () => {
  search.mockRejectedValue(new Error('offline'));
  const root = createRoot(document.createElement('div'));
  const tracks = [source('offline')];
  let state!: ReturnType<typeof useSpotifyTrackRows>;
  function Page() { state = useSpotifyTrackRows('offline', tracks); return null; }
  try {
    await act(async () => root.render(createElement(Page)));
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(state.rows[0]?.unavailable).toBe('retry');
    search.mockResolvedValue([hit]);
    const play = vi.fn();
    await act(async () => state.requestPlay(0, play));
    expect(play).toHaveBeenCalledTimes(1);
    expect(state.rows[0]?.videoId).toBe('song');
  } finally { act(() => root.unmount()); }
});

it('does not re-label an unrelated first hit or a namesake by another artist', async () => {
  search.mockResolvedValue([{ ...hit, title: 'Completely Different' },
    { ...hit, artists: [{ name: 'Ocean', id: null }] }]);
  expect(await matchToYouTube(source('wrong-song'))).toBeNull();
});

it('shares one background lane and ignores obsolete clicks across slow searches', async () => {
  const root = createRoot(document.createElement('div'));
  const tracks = Array.from({ length: 25 }, (_, i) => source('burst-' + i));
  const more = tracks.map(t => ({ ...t, id: t.id + '-more' }));
  let state!: ReturnType<typeof useSpotifyTrackRows>;
  function Page() {
    state = useSpotifyTrackRows('burst', tracks);
    useSpotifyTrackRows('other-shelf', more);
    return null;
  }
  search.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve([hit]), 600)));
  const first = vi.fn(), last = vi.fn();
  try {
    await act(async () => root.render(createElement(Page)));
    expect(search).toHaveBeenCalledTimes(1);
    await act(async () => {
      state.requestPlay(10, first);
      state.requestPlay(20, last);
      await vi.advanceTimersByTimeAsync(610);
    });
    expect(first).not.toHaveBeenCalled();
    expect(last).toHaveBeenCalledTimes(1);
    expect(last.mock.calls[0]![1]).toBe(20);
    expect(search.mock.calls.length).toBeLessThanOrEqual(4);
  } finally {
    act(() => root.unmount());
    await vi.advanceTimersByTimeAsync(1000);
  }
});

it('does not match rows from an abandoned search prefix', async () => {
  const root = createRoot(document.createElement('div'));
  function Page() { useSpotifyTrackRows('search:typing', [source('prefix')]); return null; }
  await act(async () => root.render(createElement(Page)));
  act(() => root.unmount());
  await vi.advanceTimersByTimeAsync(1000);
  expect(search).not.toHaveBeenCalled();
});
