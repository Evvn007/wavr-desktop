// From AutoMix (https://github.com/heydavidf/automix), Copyright (C) 2026 David Finnegan.
// AGPL-3.0-only: see ./LICENSE and ./NOTICE.md in playback/automix.

import type { TrackAnalysis } from '../analysis/types';
import { camelotScore } from '../analysis/camelot';
import { sungShare } from './loopMix';
import { mixGains } from './mixGains';
import { bassSwap } from './bassSwap';
import type { Deck } from './deck';
import { gridOf, phraseAtOrBefore, phraseAtOrAfter, downbeatAtOrAfter, BEATS_PER_BAR } from './grid';

export interface TransitionRequest {
  from: Deck;
  to: Deck;
  fromAnalysis: TrackAnalysis;
  toAnalysis: TrackAnalysis;
  /** Blend length in bars (of the outgoing track's tempo). */
  bars: number;
  /** Start at the outgoing track's next downbeat instead of its natural mix-out point. */
  forceNow?: boolean;
}

export interface TransitionPlan {
  /** AudioContext time the blend starts. */
  t0: number;
  /** Blend duration in seconds (output time). */
  durationSec: number;
  /** Incoming track position at t0. */
  mixInTrackTime: number;
  /** Outgoing track position at t0. */
  mixOutTrackTime: number;
  /** Rate the incoming deck plays at during the blend. */
  rate: number;
  /** True when grids were unusable and a plain crossfade was scheduled. */
  fallback: boolean;
  /**
   * wavr: how the blend is played. 'blend' is AutoMix's beatmatch;
   * 'filter' the phone's DJ_FILTER for a pair that can't be beatmatched;
   * 'crossfade' AutoMix's fallback.
   */
  style: 'blend' | 'filter' | 'crossfade' | 'loop';
  /** wavr: why a pair wasn't beatmatched, for stats for nerds. */
  reason: string | null;
}

// Below this, a beat-lock is more likely confidently WRONG than right (a
// 0.17 grid locked precisely off-beat) — a clean crossfade beats a bad
// beatmatch. 0.3 proved too aggressive on loose lofi (every mix fell back);
// 0.2-0.45 grids now beatmatch but only for the short 4-bar tier, so a
// wrong lock costs ~11s, not a 46s blend.
export const MIN_GRID_CONFIDENCE = 0.2;
// Bass swap depth: full on long blends with room for it; gentle on short
// blends so piano-led lows aren't gutted but the cross is still audible.
const KILL_DB = -12;
const SHORT_BLEND_KILL_DB = -6;
const FULL_SWAP_MIN_BARS = 8;

/**
 * Confidence-scaled blend length: the UI's bar count is a MAX, not a command.
 * Long overlaps are a house/techno assumption — two melodic tracks over a
 * shaky grid for 46s is mush, so weaker grids get shorter blends.
 */
export function effectiveBlendBars(
  requestedBars: number,
  fromConfidence: number,
  toConfidence: number,
): number {
  const conf = Math.min(fromConfidence, toConfidence);
  if (conf >= 0.6) return requestedBars;
  if (conf >= 0.45) return Math.min(requestedBars, 8);
  return Math.min(requestedBars, 4);
}

/**
 * Schedule a phrase-aligned DJ blend on the Web Audio clock:
 * - incoming starts at its pre-full-energy phrase boundary, stretched to the
 *   outgoing tempo
 * - equal-power gain cross over the window
 * - bass swap centred on the midpoint beat, gentle high-shelf cross over the window
 * - outgoing stops at the end; incoming glides back to rate 1
 */
export function scheduleTransition(req: TransitionRequest): TransitionPlan {
  const { from, to, fromAnalysis, toAnalysis, bars, forceNow } = req;
  const ctx = from.ctx;
  const now = ctx.currentTime;
  const earliest = now + Math.max(from.scheduleAhead, to.scheduleAhead) + 0.1;

  const fromGrid = gridOf(fromAnalysis);
  const toGrid = gridOf(toAnalysis);
  const gridsUsable =
    fromGrid !== null &&
    toGrid !== null &&
    fromAnalysis.gridConfidence >= MIN_GRID_CONFIDENCE &&
    toAnalysis.gridConfidence >= MIN_GRID_CONFIDENCE;

  // wavr: only the outgoing side's grid decides between a beat-aware mix
  // and AutoMix's plain crossfade. An incoming track without one, or a tempo
  // too far off to stretch, gets the phone's filter mix (scheduleFilterMix):
  // a radio queue isn't picked for tempo the way AutoMix's library was, and
  // falling back on all of those left nearly every join a plain fade.
  if (fromGrid === null || fromAnalysis.gridConfidence < MIN_GRID_CONFIDENCE) {
    return scheduleFallback(req, earliest, 'this song has no beat grid at its end');
  }
  if (!gridsUsable) return scheduleFilterMix(req, earliest, fromGrid, null, 'next song has no beat grid');

  const outRate = from.timeline.rateAt(now) || 1;
  const effectiveFromBpm = fromGrid.bpm * outRate;
  // fold half/double-time so the stretch stays near 1 (64 vs 128 BPM still beat-locks)
  const rawRate = effectiveFromBpm / toGrid.bpm;
  const rate = [rawRate, rawRate / 2, rawRate * 2].reduce((best, r) =>
    Math.abs(r - 1) < Math.abs(best - 1) ? r : best,
  );
  // tempo gap too wide to beatmatch musically. wavr: the next song slowed
  // at most 10% or sped up at most 25% (stretchAllowed) rather than AutoMix's
  // 8%; past it, a filter mix.
  if (!stretchAllowed(rate)) {
    return scheduleFilterMix(req, earliest, fromGrid, toGrid, `tempos ${Math.round(Math.abs(rate - 1) * 100)}% apart`);
  }
  // blend length measured in output seconds at the outgoing tempo
  let effBars = plannedBars(bars, fromAnalysis, toAnalysis, outRate);
  let durationSec = effBars * BEATS_PER_BAR * (60 / effectiveFromBpm);

  // --- outgoing mix-out point (track time) ---
  let mixOutTrackTime: number;
  const fromPos = from.expectedTrackTime ?? 0;
  if (forceNow) {
    const earliestTrack = from.timeline.trackTimeAt(earliest) ?? fromPos;
    mixOutTrackTime = downbeatAtOrAfter(fromGrid, earliestTrack);
  } else {
    const outro = fromAnalysis.outroStartSec ?? fromAnalysis.durationSec;
    const blendInputSec = durationSec * outRate;
    mixOutTrackTime = phraseAtOrBefore(fromGrid, outro - blendInputSec);
    const latestStart = fromAnalysis.durationSec - blendInputSec - fromGrid.barSec;
    mixOutTrackTime = Math.min(mixOutTrackTime, phraseAtOrBefore(fromGrid, latestStart));
    if (mixOutTrackTime < fromPos) {
      // too late for the natural point — go at the next phrase instead
      mixOutTrackTime = phraseAtOrAfter(fromGrid, from.timeline.trackTimeAt(earliest) ?? fromPos);
    }
  }

  let t0 = from.timeline.ctxTimeAt(mixOutTrackTime, now);
  if (t0 === null || t0 < earliest) {
    mixOutTrackTime = downbeatAtOrAfter(fromGrid, from.timeline.trackTimeAt(earliest) ?? fromPos);
    t0 = from.timeline.ctxTimeAt(mixOutTrackTime, now);
    if (t0 === null || t0 < earliest) return scheduleFallback(req, earliest);
  }

  // --- incoming mix-in point (track time) ---
  // A late preload may miss the last full phrase. Fall back to a bar
  // boundary and fit the blend into the actual remaining audio.
  const barOutSec = fromGrid.barSec / outRate;
  const end = Math.min(fromAnalysis.durationSec, from.durationSec || Infinity) - .25;
  if (mixOutTrackTime + durationSec * outRate > end) {
    mixOutTrackTime = downbeatAtOrAfter(fromGrid, from.timeline.trackTimeAt(earliest) ?? fromPos);
    t0 = from.timeline.ctxTimeAt(mixOutTrackTime, now);
    if (t0 === null || t0 < earliest) return scheduleFallback(req, earliest, 'late cue');
    effBars = Math.min(effBars, Math.floor((end - mixOutTrackTime) / fromGrid.barSec));
    if (effBars < 1) return scheduleFallback(req, earliest, 'less than one bar left');
    durationSec = effBars * barOutSec;
  }
  const introEnd = toAnalysis.introEndSec ?? 0;
  const fullEnergyPhrase = phraseAtOrAfter(toGrid, Math.max(introEnd, toGrid.downbeatSec));
  let mixInTrackTime = fullEnergyPhrase - durationSec * rate;
  if (mixInTrackTime < toGrid.downbeatSec) mixInTrackTime = toGrid.downbeatSec;
  const clampedMixIn = clampMixIn(mixInTrackTime, toAnalysis, durationSec * rate, to.durationSec);
  if (clampedMixIn < mixInTrackTime) {
    // Pulled earlier for a short track: step back by whole phrases (or bars) so the incoming
    // beats keep the phase this blend was planned on, rather than landing off the beat.
    const over = mixInTrackTime - clampedMixIn;
    const byPhrase = mixInTrackTime - Math.ceil(over / toGrid.phraseSec) * toGrid.phraseSec;
    const byBar = mixInTrackTime - Math.ceil(over / toGrid.barSec) * toGrid.barSec;
    mixInTrackTime = byPhrase >= 0 ? byPhrase : byBar >= 0 ? byBar : clampedMixIn;
  }

  // --- schedule transport ---
  to.playAt({ ctxTime: t0, trackTime: mixInTrackTime, rate });
  from.pauseAt(t0 + durationSec + 0.05);

  // --- gains: equal-power cross ---
  applyEqualPowerCross(from.gain.gain, to.gain.gain, t0, durationSec);

  const swapDb = effBars >= FULL_SWAP_MIN_BARS ? KILL_DB : SHORT_BLEND_KILL_DB;
  const mid = t0 + durationSec / 2;
  bassSwap(from.eq, to.eq, t0, mid, barOutSec / 4, swapDb);
  // Bring the new hats into focus first, then let the old ones recede.
  to.eq.setGainAt('high', -6, t0 - .02);
  to.eq.rampGain('high', -6, 0, t0, durationSec * .55);
  from.eq.rampGain('high', 0, -6, t0 + durationSec * .45, durationSec * .55);

  // AutoDJ owns deck cleanup on completion or cancellation. A wall-clock
  // timeout can otherwise reset a reused deck after a skip or suspension.
  const tEnd = t0 + durationSec;
  glideRateToUnity(to, rate, tEnd);

  return { t0, durationSec, mixInTrackTime, mixOutTrackTime, rate, fallback: false, style: 'blend', reason: null };
}

/**
 * wavr: the bars the scheduler will use for this pair, so the mix loop
 * times the mix-out for the same length: a filter mix (no incoming grid, or
 * tempos too far apart) is up to FILTER_MAX_BARS, a beatmatch is AutoMix's
 * confidence-scaled length.
 */
export function plannedBars(
  requestedBars: number,
  fromAnalysis: TrackAnalysis,
  toAnalysis: TrackAnalysis | null,
  outRate: number,
): number {
  const fromGrid = gridOf(fromAnalysis);
  const toGrid = toAnalysis ? gridOf(toAnalysis) : null;
  if (!toAnalysis) return effectiveBlendBars(requestedBars, fromAnalysis.gridConfidence, 1);
  if (!fromGrid || !toGrid || toAnalysis.gridConfidence < MIN_GRID_CONFIDENCE) return Math.min(requestedBars, FILTER_MAX_BARS);
  const raw = (fromGrid.bpm * outRate) / toGrid.bpm;
  const rate = [raw, raw / 2, raw * 2].reduce((best, r) => (Math.abs(r - 1) < Math.abs(best - 1) ? r : best));
  if (!stretchAllowed(rate)) return Math.min(requestedBars, FILTER_MAX_BARS);
  let bars = effectiveBlendBars(requestedBars, fromAnalysis.gridConfidence, toAnalysis.gridConfidence);
  // High stretch and harmonic clashes call for a short exchange. Unknown
  // keys and missing vocal masks are neutral, never a reason to cut early.
  const a = fromAnalysis, b = toAnalysis;
  if (Math.abs(rate - 1) > .10) bars = Math.min(bars, 4);
  if (a.camelot && b.camelot && a.keyConfidence >= .6 && b.keyConfidence >= .6 &&
      camelotScore(a.camelot, b.camelot) === 0) bars = Math.min(bars, 4);
  if (Math.abs(a.energy - b.energy) > .35) bars = Math.min(bars, 8);
  if (bars > 4 && a.vocals?.length && b.vocals?.length) {
    const end = a.outroStartSec ?? a.durationSec;
    const outStart = Math.max(0, phraseAtOrBefore(fromGrid, end - bars * fromGrid.barSec));
    const inStart = Math.max(toGrid.downbeatSec,
      phraseAtOrAfter(toGrid, Math.max(b.introEndSec ?? 0, toGrid.downbeatSec)) - bars * fromGrid.barSec * rate / outRate);
    const half = bars * fromGrid.barSec / 2;
    const outMid = outStart + half;
    const inMid = inStart + half * rate / outRate;
    const outVoice = sungShare(a.vocals, outMid - fromGrid.barSec, outMid + fromGrid.barSec);
    const inVoice = sungShare(b.vocals, inMid - toGrid.barSec, inMid + toGrid.barSec);
    if ((outVoice ?? 0) > .35 && (inVoice ?? 0) > .35) bars = 4;
  }
  return bars;
}

/**
 * wavr: how far the element blend may stretch the incoming song (the
 * user's call, 2026-10-23; the phone's STRETCH_WINDOW is 0.9..1.1). [rate] is
 * the incoming song's playback rate, outgoing BPM over incoming BPM:
 * - below 1, the incoming song is slowed down: at most 10%;
 * - above 1, it is sped up: at most 25%.
 * The loop mix ramps any gap; this is for the blend it falls back on.
 */
export function stretchAllowed(rate: number): boolean {
  return rate >= 1 ? rate - 1 <= MAX_SPEED_UP : 1 - rate <= MAX_SLOW_DOWN;
}
const MAX_SLOW_DOWN = 0.1;
const MAX_SPEED_UP = 0.25;
/** wavr: a filter mix is at most this many outgoing bars (the phone's DJ_FILTER length). */
const FILTER_MAX_BARS = 4;

/**
 * wavr, after the phone's DJ_FILTER (TransitionPlanner.kt): a pair that
 * can't be beatmatched still mixes on the outgoing track's phrase. The
 * incoming track starts on its own downbeat exactly on the outgoing one's, at
 * its own tempo, low-passed; the outgoing track drains away through a
 * rising high-pass; the bass hands over on the midpoint beat, so two
 * kick drums at two tempi never play at full weight together.
 */
function scheduleFilterMix(
  req: TransitionRequest,
  earliest: number,
  fromGrid: NonNullable<ReturnType<typeof gridOf>>,
  toGrid: ReturnType<typeof gridOf>,
  reason: string,
): TransitionPlan {
  const { from, to, fromAnalysis, toAnalysis, forceNow } = req;
  const ctx = from.ctx;
  const now = ctx.currentTime;
  const outRate = from.timeline.rateAt(now) || 1;
  const barOutSec = fromGrid.barSec / outRate;
  let bars = Math.min(req.bars, FILTER_MAX_BARS);
  let durationSec = bars * barOutSec;
  let blendInputSec = durationSec * outRate;

  const fromPos = from.expectedTrackTime ?? 0;
  let mixOutTrackTime: number;
  if (forceNow) {
    mixOutTrackTime = downbeatAtOrAfter(fromGrid, from.timeline.trackTimeAt(earliest) ?? fromPos);
  } else {
    const outro = fromAnalysis.outroStartSec ?? fromAnalysis.durationSec;
    mixOutTrackTime = phraseAtOrBefore(fromGrid, outro - blendInputSec);
    mixOutTrackTime = Math.min(mixOutTrackTime, phraseAtOrBefore(fromGrid, fromAnalysis.durationSec - blendInputSec - fromGrid.barSec));
    if (mixOutTrackTime < fromPos) mixOutTrackTime = phraseAtOrAfter(fromGrid, from.timeline.trackTimeAt(earliest) ?? fromPos);
  }
  let t0 = from.timeline.ctxTimeAt(mixOutTrackTime, now);
  if (t0 === null || t0 < earliest) {
    mixOutTrackTime = downbeatAtOrAfter(fromGrid, from.timeline.trackTimeAt(earliest) ?? fromPos);
    t0 = from.timeline.ctxTimeAt(mixOutTrackTime, now);
    if (t0 === null || t0 < earliest) return scheduleFallback(req, earliest, reason);
  }

  // never past the outgoing track's end: shorten to the bars that still fit
  const room = Math.min(fromAnalysis.durationSec, from.durationSec || Infinity) - .3 - mixOutTrackTime;
  if (room < fromGrid.barSec) return scheduleFallback(req, earliest, 'late filter cue');
  if (blendInputSec > room) {
    bars = Math.max(1, Math.floor(room / fromGrid.barSec));
    durationSec = bars * barOutSec;
    blendInputSec = durationSec * outRate;
  }

  // the incoming track from its first downbeat (its intro is what a filter mix is for)
  const rawMixIn = toGrid ? toGrid.downbeatSec : Math.min(toAnalysis.introEndSec ?? 0, 1);
  const mixInTrackTime = clampMixIn(rawMixIn, toAnalysis, durationSec, to.durationSec);
  to.playAt({ ctxTime: t0, trackTime: mixInTrackTime, rate: 1 });
  from.pauseAt(t0 + durationSec + 0.05);
  applyEqualPowerCross(from.gain.gain, to.gain.gain, t0, durationSec);

  // filters: outgoing high-pass rises, incoming low-pass opens
  const hp = from.sweep.highpass.frequency;
  const lp = to.sweep.lowpass.frequency;
  hp.cancelScheduledValues(t0 - 0.03);
  lp.cancelScheduledValues(t0 - 0.03);
  hp.setValueAtTime(FILTER_OPEN_LOW_HZ, t0);
  hp.exponentialRampToValueAtTime(55, t0 + durationSec * .5);
  hp.exponentialRampToValueAtTime(FILTER_HP_END_HZ, t0 + durationSec);
  lp.setValueAtTime(FILTER_LP_START_HZ, t0 - 0.02);
  lp.exponentialRampToValueAtTime(6400, t0 + durationSec * .5);
  lp.exponentialRampToValueAtTime(FILTER_OPEN_HIGH_HZ, t0 + durationSec);

  // bass hands over on the midpoint beat
  const mid = t0 + durationSec / 2;
  bassSwap(from.eq, to.eq, t0, mid, barOutSec / 4, KILL_DB);
  return { t0, durationSec, mixInTrackTime, mixOutTrackTime, rate: 1, fallback: false, style: 'filter', reason };
}

/** A filter at these is as good as open. */
const FILTER_OPEN_LOW_HZ = 20;
const FILTER_OPEN_HIGH_HZ = 20000;
/** Where the outgoing high-pass ends: the body of the track gone, its top still trailing. */
const FILTER_HP_END_HZ = 1800;
/** Where the incoming low-pass starts: kick and bass only, the rest arriving as it opens. */
const FILTER_LP_START_HZ = 350;

/** No usable grid: plain equal-power volume fade, no beatmatch, no EQ moves. */
export function fallbackWindow(track: TrackAnalysis) {
  const end = Math.max(0, Math.min(track.outroStartSec || track.durationSec, track.durationSec - .25));
  const length = Math.min(6, end * .25);
  return { start: end - length, end };
}

function scheduleFallback(req: TransitionRequest, earliest: number, reason: string | null = null): TransitionPlan {
  const { from, to, toAnalysis } = req;
  const ctx = from.ctx;
  // AutoDJ schedules ahead. Don't start fading at the look-ahead tick.
  const now = ctx.currentTime;
  const rate = from.timeline.rateAt(now) || 1;
  const pos = from.expectedTrackTime ?? from.timeline.trackTimeAt(now) ?? 0;
  const window = fallbackWindow(req.fromAnalysis);
  const target = req.forceNow || pos >= window.end ? pos : Math.max(pos, window.start);
  const t0 = Math.max(earliest, now + (target - pos) / rate);
  const mixOutTrackTime = pos + (t0 - now) * rate;
  const end = Math.min(from.durationSec || Infinity, req.fromAnalysis.durationSec) - .15;
  const durationSec = Math.max(.12, Math.min(6, (end - mixOutTrackTime) / rate,
    (to.durationSec || toAnalysis.durationSec || 24) / 4));
  const mixInTrackTime = clampMixIn(toAnalysis.introEndSec ?? 0, toAnalysis, durationSec, to.durationSec);
  to.playAt({ ctxTime: t0, trackTime: mixInTrackTime, rate: 1 });
  from.pauseAt(t0 + durationSec + 0.05);
  applyEqualPowerCross(from.gain.gain, to.gain.gain, t0, durationSec);
  return {
    t0,
    durationSec,
    mixInTrackTime,
    mixOutTrackTime,
    rate: 1,
    fallback: true,
    style: 'crossfade',
    reason,
  };
}

function applyEqualPowerCross(outParam: AudioParam, inParam: AudioParam, t0: number, durationSec: number): void {
  const N = 65;
  const fadeOut = new Float32Array(N);
  const fadeIn = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1);
    [fadeOut[i], fadeIn[i]] = mixGains(x);
  }
  outParam.cancelScheduledValues(t0 - 0.03);
  inParam.cancelScheduledValues(t0 - 0.03);
  outParam.setValueAtTime(1, t0 - 0.02);
  inParam.setValueAtTime(0, t0 - 0.02);
  outParam.setValueCurveAtTime(fadeOut, t0, durationSec);
  inParam.setValueCurveAtTime(fadeIn, t0, durationSec);
}

/**
 * Never start the incoming track at or past its own mix-out window (e.g. short tracks
 * or long quiet intros), which would trigger an immediate chain transition to the next song.
 */
function clampMixIn(mixIn: number, to: TrackAnalysis, blendInputSec: number, deckDurationSec: number): number {
  const safe = Math.max(0, mixIn);
  const knownDur = deckDurationSec > 0 ? deckDurationSec : to.durationSec;
  if (knownDur <= 0) return safe;
  const tailBoundary = to.outroStartSec && to.outroStartSec <= knownDur ? to.outroStartSec : knownDur;
  const maxMixIn = Math.max(0, tailBoundary - blendInputSec - 15);
  return Math.min(safe, maxMixIn);
}

/** Step the incoming deck's rate back to 1.0 in inaudible ~0.8% increments. */
function glideRateToUnity(deck: Deck, fromRate: number, startCtxTime: number): void {
  if (Math.abs(fromRate - 1) < 0.002) {
    deck.setRate(1, startCtxTime + 0.5);
    return;
  }
  // Ease in and out. More, smaller changes avoid a staircase in tempo.
  const steps = Math.max(24, Math.ceil(1.5 * Math.abs(fromRate - 1) / .006));
  const stepSec = 24 / steps;
  for (let i = 1; i <= steps; i++) {
    const u = i / steps;
    const r = fromRate + (1 - fromRate) * u * u * (3 - 2 * u);
    deck.setRate(i === steps ? 1 : r, startCtxTime + i * stepSec);
  }
}
