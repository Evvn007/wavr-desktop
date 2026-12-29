import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackAnalysis } from '../analysis/types';
import { Timeline } from './timeline';

const mockAnalyzerGet = vi.fn<(videoId: string) => TrackAnalysis | null>();
const mockAnalyzerRequest = vi.fn();

vi.mock('../analysis/analyzer', () => ({
  analyzer: {
    get: (videoId: string) => mockAnalyzerGet(videoId),
    request: (...args: unknown[]) => mockAnalyzerRequest(...args),
    audioBytes: vi.fn(),
  },
}));

import { analyzer } from '../analysis/analyzer';
import { AutoDJ, type AutomixHost } from './autodj';
import type { Deck } from './deck';
import { plannedBars, scheduleTransition } from './transition-scheduler';

function makeTrackAnalysis(videoId: string, durationSec: number, overrides: Partial<TrackAnalysis> = {}): TrackAnalysis {
  return {
    fileKey: videoId,
    path: `youtube:${videoId}`,
    tags: { title: videoId, artist: 'Artist' },
    durationSec,
    bpm: 120,
    beatIntervalSec: 0.5,
    firstDownbeatSec: 0.5,
    gridConfidence: 0.9,
    camelot: { num: 8, letter: 'A' },
    keyName: 'A minor',
    keyConfidence: 0.9,
    energy: 0.8,
    energyCurve: [],
    introEndSec: 8,
    outroStartSec: Math.max(0, durationSec - 16),
    analysisVersion: 1,
    ...overrides,
  } as TrackAnalysis;
}

function makeFakeDeck(options: {
  id?: string;
  durationSec?: number;
  expectedTrackTime?: number | null;
  reportedTrackTime?: number;
  timelineEmpty?: boolean;
}) {
  const timeline = new Timeline();
  if (!options.timelineEmpty) {
    timeline.add({ output: 100, input: options.reportedTrackTime ?? 10, rate: 1, active: true });
  }
  const param = () => ({
    value: 1,
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    setValueCurveAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  return {
    id: options.id ?? 'A',
    ctx: { currentTime: 100 } as AudioContext,
    audio: {} as HTMLAudioElement,
    eq: {
      reset: vi.fn(),
      setGainAt: vi.fn(),
      rampGain: vi.fn(),
    },
    gain: { gain: param() },
    fader: { gain: param() },
    sweep: { highpass: { frequency: param() }, lowpass: { frequency: param() } },
    timeline,
    loaded: null,
    latencySec: 0.12,
    scheduleAhead: 0.17,
    isPlaying: true,
    durationSec: options.durationSec ?? 200,
    expectedTrackTime: options.expectedTrackTime === undefined ? (options.reportedTrackTime ?? 10) : options.expectedTrackTime,
    reportedTrackTime: options.reportedTrackTime ?? 10,
    anchor: vi.fn(),
    lock: vi.fn(),
    release: vi.fn(),
    cancel: vi.fn(),
    resetSweep: vi.fn(),
    playAt: vi.fn(),
    pauseAt: vi.fn(),
    setRate: vi.fn(),
    setVolume: vi.fn(),
    unfollow: vi.fn(),
  } as unknown as Deck;
}

describe('AutoDJ boundary & mix-in safety guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockAnalyzerGet.mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits when an unanalyzed front deck has durationSec 0 instead of immediately mixing to the next song', async () => {
    const front = makeFakeDeck({ id: 'A', durationSec: 0, expectedTrackTime: 0, reportedTrackTime: 0, timelineEmpty: true });
    const back = makeFakeDeck({ id: 'B', durationSec: 200 });
    const loadBack = vi.fn(async () => true);

    const host: AutomixHost = {
      ctx: { currentTime: 100 } as AudioContext,
      front: () => front,
      back: () => back,
      current: () => ({ videoId: 'track-b', title: 'Track B', artist: 'Artist' }),
      next: () => ({ videoId: 'track-c', title: 'Track C', artist: 'Artist' }),
      loadBack,
      handoff: vi.fn(),
      finished: vi.fn(),
      loopDecks: vi.fn(),
      sungSpans: vi.fn(async () => null),
      hold: vi.fn(),
    };

    const dj = new AutoDJ(host);
    dj.start();
    await Promise.resolve();

    expect(loadBack).not.toHaveBeenCalled();
    expect(dj.snapshot.state).toBe('playing');
    dj.stop();
  });

  it('estimates remaining time from pos when front.timeline.ctxTimeAt returns null instead of triggering an instant blend', async () => {
    mockAnalyzerGet.mockImplementation((id) => (id === 'track-b' ? makeTrackAnalysis('track-b', 200) : makeTrackAnalysis('track-c', 200)));

    const front = makeFakeDeck({
      id: 'A',
      durationSec: 200,
      expectedTrackTime: null,
      reportedTrackTime: 20,
      timelineEmpty: true,
    });
    const back = makeFakeDeck({ id: 'B', durationSec: 200 });
    const loadBack = vi.fn(async () => true);

    const host: AutomixHost = {
      ctx: { currentTime: 100 } as AudioContext,
      front: () => front,
      back: () => back,
      current: () => ({ videoId: 'track-b', title: 'Track B', artist: 'Artist' }),
      next: () => ({ videoId: 'track-c', title: 'Track C', artist: 'Artist' }),
      loadBack,
      handoff: vi.fn(),
      finished: vi.fn(),
      loopDecks: vi.fn(),
      sungSpans: vi.fn(async () => null),
      hold: vi.fn(),
    };

    const dj = new AutoDJ(host);
    dj.start();
    await Promise.resolve();

    expect(loadBack).not.toHaveBeenCalled();
    expect(dj.snapshot.state).toBe('playing');
    dj.stop();
  });

  it('ignores truncated cached analysis shorter than live deck duration so mix-out does not fire minutes early', async () => {
    // Simulated truncated cached analysis (50s vs real 220s playback).
    mockAnalyzerGet.mockImplementation((id) => (id === 'track-b' ? makeTrackAnalysis('track-b', 50) : makeTrackAnalysis('track-c', 200)));

    const front = makeFakeDeck({
      id: 'A',
      durationSec: 220,
      reportedTrackTime: 30,
    });
    const back = makeFakeDeck({ id: 'B', durationSec: 200 });
    const loadBack = vi.fn(async () => true);

    const host: AutomixHost = {
      ctx: { currentTime: 100 } as AudioContext,
      front: () => front,
      back: () => back,
      current: () => ({ videoId: 'track-b', title: 'Track B', artist: 'Artist' }),
      next: () => ({ videoId: 'track-c', title: 'Track C', artist: 'Artist' }),
      loadBack,
      handoff: vi.fn(),
      finished: vi.fn(),
      loopDecks: vi.fn(),
      sungSpans: vi.fn(async () => null),
      hold: vi.fn(),
    };

    const dj = new AutoDJ(host);
    dj.start();
    await Promise.resolve();

    expect(loadBack).not.toHaveBeenCalled();
    expect(dj.snapshot.state).toBe('playing');
    dj.stop();
  });

  it('clamps incoming mixInTrackTime away from the end of a short incoming track', () => {
    const from = makeFakeDeck({ id: 'A', durationSec: 200, reportedTrackTime: 170 });
    const to = makeFakeDeck({ id: 'B', durationSec: 36, reportedTrackTime: 0, timelineEmpty: true });
    const plan = scheduleTransition({
      from,
      to,
      fromAnalysis: makeTrackAnalysis('track-a', 200),
      toAnalysis: makeTrackAnalysis('track-b', 36, { introEndSec: 30, outroStartSec: 34 }),
      bars: 8,
    });

    // Must never start near the end of Track B (36s track with 16s blend should stay near the start).
    expect(plan.mixInTrackTime).toBeLessThanOrEqual(8);
    expect(plan.mixInTrackTime).toBeGreaterThanOrEqual(0);
  });

  it('keeps long blends for compatible tracks and limits key or vocal collisions', () => {
    const a = makeTrackAnalysis('a', 200);
    const b = makeTrackAnalysis('b', 200);
    expect(plannedBars(16, a, b, 1)).toBe(16);
    expect(plannedBars(16, a, { ...b, camelot: { num: 2, letter: 'A' } }, 1)).toBe(4);
    expect(plannedBars(16, a, { ...b, energy: .25 }, 1)).toBe(8);
    const vocals = [{ startSec: 0, fps: 10, curve: Array(2000).fill(.95) }];
    expect(plannedBars(16, { ...a, vocals }, { ...b, vocals }, 1)).toBe(4);
    expect(plannedBars(16, { ...a, vocals }, b, 1)).toBe(16);
  });

  it('schedules a gridless fade near the actual end instead of at lookahead', () => {
    const from = makeFakeDeck({ reportedTrackTime: 182 });
    const to = makeFakeDeck({ id: 'B' });
    const plan = scheduleTransition({ from, to, bars: 16,
      fromAnalysis: makeTrackAnalysis('a', 200, { bpm: null, outroStartSec: null }),
      toAnalysis: makeTrackAnalysis('b', 200) });
    expect(plan.t0).toBeCloseTo(111.75);
    expect(plan.mixOutTrackTime + plan.durationSec).toBeCloseTo(199.75);
    expect(plan.style).toBe('crossfade');
  });

  it('fits a late load inside the remaining track and keeps the bass at the pivot', () => {
    const from = makeFakeDeck({ reportedTrackTime: 191 });
    const to = makeFakeDeck({ id: 'B' });
    const plan = scheduleTransition({ from, to, bars: 16,
      fromAnalysis: makeTrackAnalysis('a', 200), toAnalysis: makeTrackAnalysis('b', 200) });
    expect(plan.style).toBe('blend');
    expect(plan.mixOutTrackTime + plan.durationSec).toBeLessThan(200);
    expect(plan.durationSec % 2).toBe(0);
    const pivot = plan.t0 + plan.durationSec / 2;
    expect(to.eq.rampGain).toHaveBeenCalledWith('low', -.8, 0, pivot, .35);
    expect(from.eq.rampGain).toHaveBeenCalledWith('low', -.8, expect.any(Number), pivot, .35);
  });

  it('uses a quick fade when less than one bar remains', () => {
    const from = makeFakeDeck({ reportedTrackTime: 198.8 });
    const plan = scheduleTransition({ from, to: makeFakeDeck({ id: 'B' }), bars: 8, forceNow: true,
      fromAnalysis: makeTrackAnalysis('a', 200), toAnalysis: makeTrackAnalysis('b', 200) });
    expect(plan.style).toBe('crossfade');
    expect(plan.durationSec).toBeGreaterThan(0);
    expect(plan.mixOutTrackTime + plan.durationSec).toBeLessThan(200);
  });

  it('leaves reused decks alone after a cancelled transition', () => {
    const from = makeFakeDeck({ reportedTrackTime: 155 });
    const to = makeFakeDeck({ id: 'B' });
    scheduleTransition({ from, to, bars: 8,
      fromAnalysis: makeTrackAnalysis('a', 200), toAnalysis: makeTrackAnalysis('b', 200) });
    from.cancel();
    to.cancel();
    vi.advanceTimersByTime(90000);
    expect(from.eq.reset).not.toHaveBeenCalled();
    expect(from.setVolume).not.toHaveBeenCalled();
    expect(to.resetSweep).not.toHaveBeenCalled();
  });

  it('decodes each track only once when no usable instrumental loop exists', async () => {
    const front = makeFakeDeck({ reportedTrackTime: 106, durationSec: 200 });
    const back = makeFakeDeck({ id: 'B' });
    const decodeAudioData = vi.fn(async () => ({
      duration: 200, sampleRate: 100, length: 20000, numberOfChannels: 1,
      getChannelData: () => new Float32Array(20000),
    }));
    mockAnalyzerGet.mockImplementation(id => makeTrackAnalysis(id, 200));
    vi.mocked(analyzer.audioBytes).mockResolvedValue(new ArrayBuffer(4));
    const dj = new AutoDJ({
      ctx: { currentTime: 100, decodeAudioData } as unknown as AudioContext,
      front: () => front, back: () => back,
      current: () => ({ videoId: 'a', title: 'A', artist: 'A' }),
      next: () => ({ videoId: 'b', title: 'B', artist: 'B' }),
      loadBack: vi.fn(async () => true), handoff: vi.fn(), finished: vi.fn(),
      loopDecks: vi.fn(async () => [] as never), sungSpans: vi.fn(async () => null), hold: vi.fn(),
    });
    dj.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(decodeAudioData).toHaveBeenCalledTimes(2);
    dj.stop();
  });

  it('returns to native tempo smoothly within the servo release window', () => {
    const from = makeFakeDeck({ reportedTrackTime: 150 });
    const to = makeFakeDeck({ id: 'B' });
    const plan = scheduleTransition({ from, to, bars: 8, fromAnalysis: makeTrackAnalysis('a', 200),
      toAnalysis: makeTrackAnalysis('b', 200, { bpm: 100, beatIntervalSec: .6 }) });
    const calls = vi.mocked(to.setRate).mock.calls;
    let previous = plan.rate;
    expect(previous).toBeCloseTo(1.2);
    for (const [rate] of calls) {
      expect(Math.abs(rate - previous)).toBeLessThanOrEqual(.00601);
      previous = rate;
    }
    expect(previous).toBe(1);
    expect(calls.at(-1)![1]).toBeCloseTo(plan.t0 + plan.durationSec + 24);
  });
});
