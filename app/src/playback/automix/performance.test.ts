import { afterEach, expect, it, vi } from 'vitest';
import { analyzer, prepareMono } from './analysis/analyzer';
import { ANALYSIS_VERSION, type TrackAnalysis, type TrackTags } from './analysis/types';
import { getAnalysis } from './db';
import { fetchTrackAudio } from './fetchAudio';
import { Deck } from './engine/deck';
import { Timeline } from './engine/timeline';

vi.mock('./analysis/models', () => ({ BEAT_SR: 22050, VOCAL_WINDOW_SEC: 20 }));
vi.mock('./db', () => ({ getAnalysis: vi.fn(), putAnalysis: vi.fn() }));
vi.mock('./fetchAudio', () => ({ fetchTrackAudio: vi.fn(), fetchAddonTrackAudio: vi.fn() }));
vi.mock('@/playback/trackLog', () => ({ trackLog: { w: vi.fn() } }));
vi.mock('./engine/trace', () => ({ trace: vi.fn(), audioState: vi.fn() }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('waits for slow cache hits without downloading a second copy', async () => {
  vi.useFakeTimers();
  const hit = { analysisVersion: ANALYSIS_VERSION } as TrackAnalysis;
  vi.mocked(getAnalysis).mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(hit), 180)));
  analyzer.request('slow', {} as TrackTags);
  await vi.advanceTimersByTimeAsync(250);
  expect(analyzer.get('slow')).toBe(hit);
  expect(fetchTrackAudio).not.toHaveBeenCalled();
});

it('yields during a long stereo downmix and preserves the last partial batch', async () => {
  const pause = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('scheduler', { yield: pause });
  let time = 0;
  vi.stubGlobal('performance', { now: () => time += 4 });
  const length = 262145;
  const channels = [new Float32Array(length).fill(1), new Float32Array(length).fill(-0.5)];
  const mono = await prepareMono({ length, numberOfChannels: 2, getChannelData: (i: number) => channels[i] } as AudioBuffer);
  expect(pause).toHaveBeenCalledTimes(2);
  expect(mono.length).toBe(length);
  expect(mono.every(x => x === 0.25)).toBe(true);
});

it.each([[1, 4, false], [0.2, 4, false], [0, 2, false], [0, 4, true]] as const)(
  'corrects drift for gain %s and readiness %s with seek=%s', (value, readyState, seek) => {
    vi.useFakeTimers();
    const audio = { currentTime: 8, playbackRate: 1, paused: false, seeking: false, readyState };
    const timeline = new Timeline();
    timeline.add({ output: 0, input: 0, rate: 1, active: true });
    const deck = Object.assign(Object.create(Deck.prototype), {
      ctx: { currentTime: 10 }, audio, gain: { gain: { value } }, timeline, pending: [], latencySec: 0.1,
    }) as Deck;
    deck.lock();
    vi.advanceTimersByTime(250);
    deck.release();
    expect(audio.currentTime).toBe(seek ? 10.1 : 8);
  },
);
