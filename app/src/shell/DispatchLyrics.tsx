import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { sizedArtwork } from '@/lib/artwork';
import { Check, CheckCheck, MessageCircle, Radio, Ticket, Disc3, Music2, Navigation, AudioLines, Send, Heart, Headphones } from 'lucide-react';
import { displayWords, line, type LyricLine } from '@/lyrics/model';
import { BrandIntroCard } from './BrandIntroCard';
import './DispatchLyrics.css';

export type DispatchKind =
  | 'route'
  | 'confirm'
  | 'reply'
  | 'voice'
  | 'pass'
  | 'type'
  | 'message'
  | 'ticket'
  | 'radio'
  | 'record';

export type DispatchAside = 'now' | 'signal' | 'chapter' | 'react';

export interface DispatchPlanItem {
  kind: DispatchKind;
  side: 'in' | 'out';
  shot: number;
  inChatStreak: boolean;
  /** Number of consecutive chat bubbles before this item (0..2). */
  chatDepth: number;
  /** Dial needle position (18..82%) seeded per song/line for variety. */
  dialPos: number;
  /** Route path variant matching road geometry. */
  routeVariant: 0 | 1;
  /** Occasional sleek companion micro-card slipped into the stack for surprise & pacing. */
  aside?: DispatchAside;
  asideAlign?: 'start' | 'end';
  asideLabel?: string;
  reactIcon?: 'heart' | 'headphones' | 'music';
  /** Occasional chat-like vertical feed burst where 3-4 mixed cards stay stacked and scroll up. */
  inFeedBurst?: boolean;
  feedDepth?: number;
}

const ROUTE_PATHS = [
  {
    d: 'M111,206 123,184 136,161 215,205 293,249 306,226 320,202 333,177 346,154 359,131 372,109',
    pts: [[111, 206], [123, 184], [136, 161], [215, 205], [293, 249], [306, 226], [320, 202], [333, 177], [346, 154], [359, 131], [372, 109]] as const,
  },
  {
    d: 'M162,114 241,158 320,202 333,177 346,154 359,131 437,175 450,152 463,129',
    pts: [[162, 114], [241, 158], [320, 202], [333, 177], [346, 154], [359, 131], [437, 175], [450, 152], [463, 129]] as const,
  },
] as const;

const VIEW_W = 720;
const VIEW_H = 260;

/** Interpolates exact [x, y] position along a route polyline by arc-length fraction (0..1). */
export function pointAlongRoute(pts: readonly (readonly [number, number])[], t: number): [number, number] {
  const clamped = t <= 0 ? 0 : t >= 1 ? 1 : t;
  if (clamped === 0) return [pts[0]![0], pts[0]![1]];
  const last = pts[pts.length - 1]!;
  if (clamped === 1) return [last[0], last[1]];
  let total = 0;
  const segLens: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const len = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
    segLens.push(len);
    total += len;
  }
  let target = clamped * total;
  for (let i = 0; i < segLens.length; i++) {
    const seg = segLens[i]!;
    if (target <= seg || i === segLens.length - 1) {
      const k = seg > 0 ? target / seg : 0;
      const a = pts[i]!;
      const b = pts[i + 1]!;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }
    target -= seg;
  }
  return [last[0], last[1]];
}

function formatStamp(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** Weighted word start times for line-synced lyrics so short words move briskly and long/punctuated ones breathe. */
export function weightedWordStarts(tokens: readonly string[], startMs: number, spanMs: number): number[] {
  if (!tokens.length) return [];
  const totalBudget = Math.min(spanMs * 0.84, Math.max(600, tokens.length * 360));
  const weights = tokens.map((tok) => {
    const clean = tok.replace(/[^a-zA-Z0-9\u0900-\u097F]/g, '').length;
    const base = Math.max(2.2, clean + 1.2);
    return /[,;.!?…]$/.test(tok) ? base + 1.8 : base;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return weights.map((w) => {
    const t = startMs + (acc / totalWeight) * totalBudget;
    acc += w;
    return t;
  });
}

const ROUTE_WORDS = /\b(road|drive|way|home|city|street|mile|car|fly|lost|back|night|map|town|where|run|away|gali|raat|ghar|safar|rasta|shehar|gaadi|chalo|door)\b/i;
const MUSIC_WORDS = /\b(song|music|radio|beat|tune|sing|dj|play|bass|sound|voice|hear|stereo|vinyl|record|gaana|awaaz|sun|dil|dhun|geet|sangeet|baja)\b/i;
const EVENT_WORDS = /\b(tonight|ticket|show|vip|party|club|date|pass|time|crowd|stage|lights|dance|dream|baje|aaj|kal|mil|scene|mehfil|jashn)\b/i;
const CHAT_WORDS = /\b(you|your|u|me|we|tell|say|said|talk|call|text|phone|reply|miss|love|need|want|why|what|when|how|baby|babe|yaar|sun|bata|bol|tu|tum|main|mera|tera|kya|kyun|kab)\b|[?]/i;

const NON_CHAT_KINDS: readonly DispatchKind[] = ['route', 'confirm', 'voice', 'pass', 'type', 'ticket', 'radio', 'record'];

/** Fast deterministic FNV-1a + Mulberry32 PRNG keyed per song so seeking never shuffles cards. */
function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weightedPick<T>(items: readonly { item: T; weight: number }[], rand: () => number): T {
  let total = 0;
  for (const e of items) total += Math.max(0, e.weight);
  if (total <= 0) return items[0]!.item;
  let roll = rand() * total;
  for (const e of items) {
    roll -= Math.max(0, e.weight);
    if (roll <= 0) return e.item;
  }
  return items[items.length - 1]!.item;
}

/**
 * Song-synced deterministic card director:
 * - Seeded by artist + lyrics + duration so every song feels unique yet seeking stays 100% stable.
 * - Matches card mood to lyric content and tempo/duration.
 * - Groups conversational lyrics into natural 2-3 bubble chat streaks before switching cards.
 */
export function buildDispatchDeck(lines: readonly LyricLine[], artist: string): DispatchPlanItem[] {
  const firstText = lines.find((l) => l.text.trim())?.text ?? '';
  const totalMs = lines.at(-1)?.timeMs ?? 0;
  const seed = hashSeed(`${artist}|${firstText}|${lines.length}|${Math.round(totalMs / 1000)}`);
  const rand = makeRng(seed);
  // Separate PRNG stream so optional companion cards never perturb main card/chat picks.
  const asideRand = makeRng(seed ^ 0x9e3779b9);

  const deck: DispatchPlanItem[] = [];
  const recent: DispatchKind[] = [];
  let chatRemaining = 0;
  let chatDepth = 0;
  let lastChatSide: 'message' | 'reply' = 'message';
  let lastShot = -1;
  let lastRoute: 0 | 1 = 0;
  let lastAsideIdx = -4;
  const hasDuet = lines.some((l) => l.alignment === 'end');

  for (let i = 0; i < lines.length; i++) {
    const cue = lines[i]!;
    const text = cue.text.trim();
    const prev = i > 0 ? lines[i - 1] : null;
    const next = lines[i + 1];
    const span = (next?.timeMs ?? cue.timeMs + 2200) - cue.timeMs;
    const gapFromPrev = prev ? cue.timeMs - prev.timeMs : Infinity;
    const wordCount = text ? text.split(/\s+/).length : 0;
    const wps = wordCount / Math.max(0.4, span / 1000);

    // Instrumental break resets any active chat streak cleanly.
    if (!text) {
      chatRemaining = 0;
      chatDepth = 0;
      deck.push({ kind: 'type', side: 'in', shot: 0, inChatStreak: false, chatDepth: 0, dialPos: 50, routeVariant: 0 });
      continue;
    }

    const prevPlan = deck[i - 1];
    const speakerSwitched = Boolean(hasDuet && prev && prev.text.trim() && cue.alignment !== prev.alignment);
    const duetReply = Boolean(
      speakerSwitched &&
      prevPlan &&
      (prevPlan.kind === 'message' || prevPlan.kind === 'reply') &&
      chatDepth < 2 &&
      gapFromPrev < 7200 &&
      text.length + prev!.text.length < 150,
    );
    const canContinueChat =
      duetReply ||
      (chatRemaining > 0 &&
        prev &&
        !!prev.text.trim() &&
        gapFromPrev < 7200 &&
        text.length + prev.text.length < 130);

    let kind: DispatchKind;
    let inChatStreak = false;

    if (canContinueChat) {
      if (chatRemaining > 0) chatRemaining--;
      chatDepth = Math.min(2, chatDepth + 1);
      inChatStreak = true;
      if (hasDuet) {
        kind = cue.alignment === 'end' ? 'reply' : 'message';
      } else {
        kind = lastChatSide === 'message' ? 'reply' : 'message';
      }
      lastChatSide = kind;
    } else {
      chatRemaining = 0;
      chatDepth = 0;
      const isChatty = CHAT_WORDS.test(text);
      const isRoute = ROUTE_WORDS.test(text);
      const isMusic = MUSIC_WORDS.test(text);
      const isEvent = EVENT_WORDS.test(text);
      const isPunchy = wordCount <= 3 || /!$/.test(text);
      const isSlow = span >= 3000;
      const isFast = span <= 1850 || wps >= 2.8;

      const penalty = (k: DispatchKind) => {
        if (recent.at(-1) === k) return 0.08;
        if (recent.at(-2) === k) return 0.42;
        if (recent.at(-3) === k) return 0.72;
        return 1;
      };

      const duetChatBoost = speakerSwitched ? 2.2 : hasDuet ? 1.35 : 1;
      const candidates: { item: DispatchKind; weight: number }[] = [
        { item: 'chat' as unknown as DispatchKind, weight: (isChatty ? 4.2 : 1.75) * duetChatBoost * penalty('message') * penalty('reply') },
        ...NON_CHAT_KINDS.map((k) => {
          let w = 1.05;
          if (k === 'route' && isRoute) w += 3.0;
          if ((k === 'radio' || k === 'record' || k === 'voice') && isMusic) w += 2.2;
          if ((k === 'ticket' || k === 'pass') && isEvent) w += 2.4;
          if (k === 'type' && isPunchy) w += 2.3;
          if (k === 'confirm' && (isPunchy || isFast)) w += 1.45;
          if ((k === 'pass' || k === 'record' || k === 'voice' || k === 'radio') && isSlow) w += 0.9;
          if (k === 'type' && wordCount >= 6) w *= 0.35;
          if (k === 'route' && span < 1200) w *= 0.35;
          return { item: k, weight: w * penalty(k) };
        }),
      ];

      const picked = weightedPick(candidates, rand);
      if ((picked as string) === 'chat') {
        inChatStreak = true;
        // Favor 2-3 bubble chat threads so conversations feel natural instead of single-line flashes.
        const roll = rand();
        const extra = isChatty ? (roll < 0.42 ? 2 : roll < 0.88 ? 1 : 0) : (roll < 0.3 ? 2 : roll < 0.76 ? 1 : 0);
        chatRemaining = extra;
        chatDepth = 0;
        if (hasDuet) {
          kind = cue.alignment === 'end' ? 'reply' : 'message';
        } else {
          kind = rand() < 0.45 ? 'reply' : 'message';
        }
        lastChatSide = kind;
      } else {
        kind = picked;
      }
    }

    recent.push(kind);
    if (recent.length > 4) recent.shift();

    const shotChoices = [0, 1, 2, 3, 4].filter((s) => s !== lastShot);
    const shot = shotChoices[Math.floor(rand() * shotChoices.length)]!;
    lastShot = shot;

    const dialPos = Math.round(18 + rand() * 64);
    const routeVariant: 0 | 1 = kind === 'route' ? ((lastRoute === 0 ? 1 : 0) as 0 | 1) : lastRoute;
    if (kind === 'route') lastRoute = routeVariant;

    const side: 'in' | 'out' =
      kind === 'reply' ? 'out' : kind === 'message' ? 'in' : cue.alignment === 'end' ? 'out' : 'in';

    let aside: DispatchAside | undefined;
    let asideAlign: 'start' | 'end' | undefined;
    let asideLabel: string | undefined;
    let reactIcon: 'heart' | 'headphones' | 'music' | undefined;

    if (i > 0 && i - lastAsideIdx >= 4 && span >= 1500) {
      const longBreak = !prev?.text.trim() || gapFromPrev >= 4200;
      const isChat = kind === 'message' || kind === 'reply';
      const roll = asideRand();
      if (longBreak && !isChat) {
        aside = 'chapter';
        asideLabel = formatStamp(cue.timeMs);
      } else if (isChat && roll < 0.32) {
        aside = 'react';
        const icons = ['heart', 'headphones', 'music'] as const;
        reactIcon = icons[Math.floor(asideRand() * icons.length)]!;
        asideAlign = kind === 'reply' ? 'start' : 'end';
      } else if (!isChat && (kind === 'radio' || kind === 'voice' || kind === 'route') && roll < 0.36) {
        aside = 'signal';
        const fm = (88.1 + Math.floor(asideRand() * 198) * 0.1).toFixed(1);
        asideLabel = kind === 'route' ? formatStamp(cue.timeMs) : `${fm} FM`;
        asideAlign = asideRand() < 0.5 ? 'start' : 'end';
      } else if (!isChat && roll < 0.28) {
        aside = 'now';
        asideLabel = formatStamp(cue.timeMs);
        asideAlign = asideRand() < 0.5 ? 'start' : 'end';
      }
      if (aside) lastAsideIdx = i;
    }

    deck.push({ kind, side, shot, inChatStreak, chatDepth, dialPos, routeVariant, aside, asideAlign, asideLabel, reactIcon });
  }

  // Second pass with its own PRNG stream: pick occasional brisk 3-4 line runs of mixed cards
  // that stay visible and scroll upward like a live chat feed (never disturbing main card picks).
  const feedRand = makeRng(seed ^ 0x517cc1b7);
  const firstSung = lines.findIndex((l) => l.text.trim());
  let lastBurstEnd = firstSung + 1;
  for (let i = Math.max(0, firstSung + 2); i < lines.length - 2; i++) {
    if (i - lastBurstEnd < 5) continue;
    const item = deck[i]!;
    if (item.inChatStreak || item.kind === 'route') continue;
    // Candidate length: 3 or 4 cards depending on pacing & PRNG.
    const desired = feedRand() < 0.45 ? 4 : 3;
    if (feedRand() > 0.34) continue;
    let validLen = 0;
    for (let j = i; j < Math.min(lines.length, i + desired); j++) {
      const cue = lines[j]!;
      const p = deck[j]!;
      const prevGap = j > i ? cue.timeMs - lines[j - 1]!.timeMs : 0;
      if (!cue.text.trim() || cue.text.length > 58 || p.kind === 'route' || p.inChatStreak || prevGap > 4200) {
        break;
      }
      validLen++;
    }
    if (validLen >= 3) {
      for (let k = 0; k < validLen; k++) {
        deck[i + k]!.inFeedBurst = true;
        deck[i + k]!.feedDepth = k;
      }
      lastBurstEnd = i + validLen - 1;
      i = lastBurstEnd;
    }
  }

  return deck;
}

// Split long lines only where there is time to read both parts. Derive
// everything from timestamps so seeking never replays earlier animations.
export function dispatchCues(lines: readonly LyricLine[]) {
  return lines.flatMap((l, i) => {
    const next = lines[i + 1]?.timeMs;
    const tokens = l.text.trim().split(/\s+/);
    const timed = displayWords(l, next);
    const words = timed.length === tokens.length || !l.text.trim()
      ? timed : displayWords({ ...l, words: [] }, next);
    const end = Math.min(next ?? Infinity, words.at(-1)?.endMs ?? l.timeMs);
    if (tokens.length < 6 || end - l.timeMs < 1700) return [words === timed ? l : { ...l, words }];
    const result: LyricLine[] = [];
    let start = 0;
    let at = l.timeMs;
    while (tokens.length - start > 5) {
      const target = (tokens.length - start) / Math.ceil((tokens.length - start) / 5);
      let cut = -1;
      let best = Infinity;
      for (let j = start + 2; j <= Math.min(start + 7, tokens.length - 2); j++) {
        const t = words[j]!.startMs;
        if (t - at < 800 || end - t < 800) continue;
        const breath = t - words[j - 1]!.endMs >= 140 || /[,;.!?]$/.test(tokens[j - 1]!);
        const score = Math.abs(j - start - target) - (breath ? 1.4 : 0);
        if (score < best) { best = score; cut = j; }
      }
      if (cut < 0) break;
      result.push(line(at, tokens.slice(start, cut).join(' '), { words: words.slice(start, cut), alignment: l.alignment }));
      start = cut;
      at = words[start]!.startMs;
    }
    result.push(line(at, tokens.slice(start).join(' '), { words: words.slice(start), alignment: l.alignment, background: l.background }));
    return result;
  });
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function DispatchLyrics({ lines, index, artist, seek, cover, positionMs = Infinity, brandIntro, minimal = false }: {
  lines: readonly LyricLine[];
  index: number;
  artist: string;
  cover?: string | null;
  positionMs?: number;
  seek: (sec: number) => void;
  brandIntro?: { startMs: number; endMs: number } | null;
  minimal?: boolean;
}) {
  const deck = useMemo(() => buildDispatchDeck(lines, artist), [lines, artist]);
  const active = lines[index];
  const stageRef = useRef<HTMLDivElement>(null);
  const stack = useRef<HTMLDivElement>(null);
  const last = useRef<{ node: HTMLElement; y: number } | null>(null);
  const firstSungIdx = useMemo(() => lines.findIndex((l) => l.text.trim()), [lines]);
  const brandActive = Boolean(brandIntro && firstSungIdx >= 0 && index < firstSungIdx && positionMs >= brandIntro.startMs);
  const showBrandHistory = Boolean(brandIntro && index === firstSungIdx && firstSungIdx >= 0);

  // Ultra-lightweight bass-reactive pulse (--beat 0..1) reusing Wavr's master analyser.
  useEffect(() => {
    const el = stageRef.current;
    if (!el || minimal || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      el?.style.setProperty('--beat', '0');
      return;
    }
    let bus: GainNode | undefined;
    let meter: AnalyserNode | undefined;
    const bins = new Uint8Array(64);
    let smooth = 0;
    let tick = 0;
    const sample = () => {
      if (!meter && tick % 20 === 0) {
        bus = (window as Window & { __bcAutomix?: { master: GainNode } }).__bcAutomix?.master;
        if (bus && bus.context.state === 'running') {
          meter = bus.context.createAnalyser();
          meter.fftSize = 256;
          meter.smoothingTimeConstant = 0.68;
          bus.connect(meter);
        }
      }
      tick++;
      if (!meter) return;
      meter.getByteFrequencyData(bins);
      let peak = 0;
      for (let i = 1; i <= 6; i++) if (bins[i]! > peak) peak = bins[i]!;
      const target = Math.max(0, (peak - 96) / 159) ** 1.45;
      smooth += (target - smooth) * (target > smooth ? 0.65 : 0.25);
      el.style.setProperty('--beat', smooth.toFixed(3));
    };
    const timer = window.setInterval(sample, 65);
    return () => {
      window.clearInterval(timer);
      if (meter) bus?.disconnect(meter);
      el.style.setProperty('--beat', '0');
    };
  }, [minimal]);

  useLayoutEffect(() => {
    const node = stack.current?.querySelector<HTMLElement>('[aria-current]');
    const prior = last.current;
    last.current = node ? { node, y: node.offsetTop } : null;
    if (!node || !prior || prior.node === node || prior.node.parentElement !== stack.current ||
        !prior.node.offsetHeight || !prior.node.animate || document.documentElement.dataset.motion === 'minimal' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dy = prior.y - prior.node.offsetTop;
    const move = prior.node.animate([{ translate: '0 ' + dy + 'px' }, { translate: '0 0' }],
      { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
    return () => move.cancel();
  }, [index, lines, brandActive]);

  if (brandActive && brandIntro) {
    const span = Math.max(1, brandIntro.endMs - brandIntro.startMs);
    const nextShot = deck[firstSungIdx]?.shot ?? 0;
    const brandShot = (nextShot + 2) % 5;
    const cameraMs = Math.min(1150, Math.max(260, span));
    return (
      <div className="dispatch" ref={stageRef}>
        <div ref={stack} className="dispatch-stack" data-shot={brandShot}
          style={{ '--camera-ms': cameraMs + 'ms' } as CSSProperties}>
          <BrandIntroCard
            key="brand"
            current
            minimal={minimal}
          />
        </div>
      </div>
    );
  }

  if (!active?.text.trim()) return <div className="dispatch" ref={stageRef}><AudioLines aria-label="Instrumental" opacity={0.5} /></div>;

  const activePlan = deck[index]!;

  const card = (i: number, current: boolean, depth = 0) => {
    const cue = lines[i]!;
    const plan = deck[i]!;
    const kind = plan.kind;
    const words = displayWords(cue, lines[i + 1]?.timeMs ?? null);
    const tokens = cue.text.trim().split(/\s+/);
    const nextMs = lines[i + 1]?.timeMs ?? cue.timeMs + 2200;
    const span = Math.max(400, nextMs - cue.timeMs);
    const duration = Math.max(85, Math.min(390, Math.round(span * 0.3)));
    const cueProgress = current ? clamp01((positionMs - cue.timeMs) / Math.max(300, span * 0.92)) : 1;
    const remainingSec = Math.max(0, Math.ceil(((cue.timeMs + span * 0.92) - positionMs) / 1000));
    const etaLabel = !current || cueProgress >= 0.93 ? 'Arrived' : formatStamp(remainingSec * 1000);

    const route = ROUTE_PATHS[plan.routeVariant];
    const startPt = route.pts[0]!;
    const endPt = route.pts[route.pts.length - 1]!;
    const moverPt = pointAlongRoute(route.pts, cueProgress);
    const endLeftPct = `${((endPt[0] / VIEW_W) * 100).toFixed(3)}%`;
    const endBottomPct = `${(((VIEW_H - endPt[1]) / VIEW_H) * 100).toFixed(3)}%`;
    const startLeftPct = `${((startPt[0] / VIEW_W) * 100).toFixed(3)}%`;
    const startBottomPct = `${(((VIEW_H - startPt[1]) / VIEW_H) * 100).toFixed(3)}%`;
    const arrived = cueProgress >= 0.93;

    // Determine currently active word using exact timings or length-weighted estimates.
    const estimatedStarts = words.length === tokens.length ? null : weightedWordStarts(tokens, cue.timeMs, span);
    let activeWordIdx = -1;
    if (current) {
      for (let n = 0; n < tokens.length; n++) {
        const start = words.length === tokens.length ? words[n]!.startMs : estimatedStarts![n]!;
        if (positionMs >= start) activeWordIdx = n;
      }
    }

    return (
      <button key={i} type="button" className="dispatch-card" data-kind={kind}
        data-side={plan.side}
        data-depth={depth || undefined}
        data-dense={cue.text.length > 54 || undefined}
        data-tight={cue.text.length > 82 || undefined}
        style={{
          '--enter': duration + 'ms',
          '--progress': cueProgress.toFixed(3),
          '--dial-pos': `${plan.dialPos}%`,
        } as CSSProperties}
        aria-current={current || undefined} onClick={() => seek(Math.max(0, cue.timeMs / 1000))}>
        {kind === 'route' && (
          <div aria-hidden="true" className="dispatch-map">
            <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none">
              <path
                className="dispatch-route-track"
                d={route.d}
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="9"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                className="dispatch-route"
                pathLength="1"
                d={route.d}
                strokeWidth="9"
                strokeLinejoin="round"
                strokeLinecap="round"
                style={{ strokeDashoffset: (1 - cueProgress).toFixed(4) }}
              />
              <circle cx={startPt[0]} cy={startPt[1]} r="6" stroke="rgba(255,255,255,0.75)" strokeWidth="2.5" fill="#2c63b8" />
              <circle
                className="dispatch-mover"
                cx={moverPt[0].toFixed(1)}
                cy={moverPt[1].toFixed(1)}
                r="8.5"
                stroke="#ffffff"
                strokeWidth="3.5"
                fill="#4a9aff"
              />
            </svg>
            <span
              className="dispatch-pin-halo"
              data-arrived={arrived || undefined}
              style={{ left: endLeftPct, bottom: endBottomPct }}
            />
            <span
              className="dispatch-pin"
              data-arrived={arrived || undefined}
              style={{ left: endLeftPct, bottom: endBottomPct }}
            />
            <span
              className="dispatch-origin-pulse"
              style={{ left: startLeftPct, bottom: startBottomPct }}
            />
          </div>
        )}
        {kind === 'message' && <span className="dispatch-avatar" aria-hidden="true">
          {cover ? <img src={sizedArtwork(cover, 40)} alt="" referrerPolicy="no-referrer" /> : <MessageCircle size={22}/>}
        </span>}
        {kind === 'record' && (
          <span className="dispatch-disc" aria-hidden="true">
            <svg className="dispatch-disc-ring" viewBox="0 0 88 88" aria-hidden="true">
              <circle
                cx="44"
                cy="44"
                r="41"
                pathLength="1"
                style={{ strokeDashoffset: (1 - cueProgress).toFixed(4) }}
              />
            </svg>
            {cover ? (
              <img className="dispatch-disc-art" src={sizedArtwork(cover, 64)} alt="" referrerPolicy="no-referrer" />
            ) : (
              <Disc3 size={30}/>
            )}
            <span className="dispatch-spindle" />
          </span>
        )}
        {kind === 'ticket' && <span className="dispatch-stub" aria-hidden="true" />}
        {kind === 'pass' && cover && <img className="dispatch-art" src={sizedArtwork(cover, 56)}
          alt="" referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true; }} />}
        {kind !== 'reply' && (
          <small>
            {kind === 'ticket' ? <Ticket size={16}/> : kind === 'radio' ? <Radio size={16}/> :
             kind === 'message' ? <MessageCircle size={14}/> : kind === 'route' ? <Navigation size={13}/> : kind === 'voice' ? <AudioLines size={16}/> : <Music2 size={14}/>}
            <span>{artist}</span>
            {kind === 'route' && <span className="dispatch-meta" data-arrived={arrived || undefined}>{etaLabel}</span>}
            {(kind === 'ticket' || kind === 'message') && <span className="dispatch-meta">{formatStamp(cue.timeMs)}</span>}
          </small>
        )}
        <strong dir="auto" aria-label={cue.text}>{tokens.map((token, n) => {
          const start = words.length === tokens.length ? words[n]!.startMs : estimatedStarts![n]!;
          const visible = !current || positionMs >= start;
          const isActiveWord = current && n === activeWordIdx;
          return <span key={n} className="dispatch-word"
            data-visible={visible || undefined}
            data-active-word={isActiveWord || undefined}
            aria-hidden="true">{n > 0 ? ' ' : ''}{token}</span>;
        })}</strong>
        {kind === 'reply' && (
          <span className="dispatch-reply-meta" aria-hidden="true">
            <span>{formatStamp(cue.timeMs)}</span>
            <CheckCheck className="dispatch-read" size={15}/>
          </span>
        )}
        {kind === 'radio' && <span className="dispatch-dial" aria-hidden="true" />}
        {kind === 'confirm' && <span className="dispatch-check" aria-hidden="true"><Check size={19}/></span>}
        {kind === 'voice' && <span className="dispatch-send" aria-hidden="true"><svg className="dispatch-wave" viewBox="0 0 210 24" preserveAspectRatio="none">
          {Array.from({ length: 42 }, (_, n) => {
            const liveBar = current && Math.abs(n / 41 - cueProgress) <= 0.06;
            const h = (2 + Math.abs(Math.sin(n * 2.7) * Math.cos(n * .24)) * 9) * (liveBar ? 1.24 : 1);
            return <path key={n} data-live-bar={liveBar || undefined} d={`M${n*5+2} ${12-h}v${2*h}`} />;
          })}
        </svg><Send size={16}/></span>}
      </button>
    );
  };

  // Show up to 2 previous bubbles in chat streaks, up to 3 mixed cards in scroll-feed bursts,
  // and gently step down the last card when leaving a feed burst so nothing snaps away.
  const prevPlan = index > 0 ? deck[index - 1] : undefined;
  const visibleIndices: number[] = [];
  if (activePlan.inFeedBurst && (activePlan.feedDepth ?? 0) > 0) {
    const startIdx = Math.max(0, index - Math.min(3, activePlan.feedDepth!));
    for (let j = startIdx; j < index; j++) {
      if (lines[j]?.text.trim()) visibleIndices.push(j);
    }
  } else if (activePlan.inChatStreak && activePlan.chatDepth > 0) {
    const startIdx = Math.max(0, index - Math.min(2, activePlan.chatDepth));
    for (let j = startIdx; j < index; j++) {
      if (lines[j]?.text.trim()) visibleIndices.push(j);
    }
  } else if (
    index > 0 &&
    lines[index - 1]?.text.trim() &&
    ((prevPlan?.inFeedBurst && (prevPlan.feedDepth ?? 0) >= 1) ||
      ((activePlan.kind === 'reply' || activePlan.kind === 'confirm') &&
        active.text.length + lines[index - 1]!.text.length < 95 &&
        active.timeMs - lines[index - 1]!.timeMs < 6500))
  ) {
    visibleIndices.push(index - 1);
  }
  visibleIndices.push(index);

  // Brief frosted typing indicator right before the next bubble lands inside a chat streak.
  const nextPlan = deck[index + 1];
  const activeNextMs = lines[index + 1]?.timeMs ?? active.timeMs + 2200;
  const activeSpan = Math.max(400, activeNextMs - active.timeMs);
  const activeProgress = clamp01((positionMs - active.timeMs) / Math.max(300, activeSpan * 0.92));
  const showTyping = Boolean(
    activePlan.inChatStreak &&
    nextPlan?.inChatStreak &&
    nextPlan.chatDepth > activePlan.chatDepth &&
    Number.isFinite(positionMs) &&
    activeProgress >= 0.72 &&
    activeSpan >= 1100,
  );
  const typingSide = nextPlan?.kind === 'reply' ? 'out' : 'in';

  const showReact = Boolean(
    activePlan.aside === 'react' &&
    activePlan.reactIcon &&
    !showTyping &&
    Number.isFinite(positionMs) &&
    activeProgress >= 0.44,
  );
  const showStackAside = Boolean(
    activePlan.aside &&
    activePlan.aside !== 'react' &&
    !showBrandHistory &&
    visibleIndices.length === 1,
  );

  const bgVocal = active.background?.text.trim() ? active.background : null;
  const showBgVocal = Boolean(
    bgVocal &&
    (!Number.isFinite(positionMs) || positionMs >= Math.min(bgVocal.timeMs, active.timeMs + activeSpan * 0.52)),
  );

  const cameraMs = Math.min(1150, Math.max(180, (lines[index + 1]?.timeMs ?? active.timeMs + 1600) - active.timeMs));
  return <div className="dispatch" ref={stageRef}><div ref={stack} className="dispatch-stack" data-shot={activePlan.shot}
    data-feed={activePlan.inFeedBurst || undefined}
    style={{ '--camera-ms': cameraMs + 'ms' } as CSSProperties}>
    {showBrandHistory && (
      <BrandIntroCard
        key="brand"
        current={false}
        depth={1}
        minimal={minimal}
      />
    )}
    {showStackAside && activePlan.aside === 'chapter' && (
      <div key={`chapter-${index}`} className="dispatch-chapter" aria-hidden="true">
        <span />
        <time>{activePlan.asideLabel}</time>
        <span />
      </div>
    )}
    {showStackAside && activePlan.aside === 'signal' && (
      <div key={`signal-${index}`} className="dispatch-aside" data-variant="signal"
        data-align={activePlan.asideAlign ?? 'end'} aria-hidden="true">
        <i className="dispatch-aside-dot" />
        <Radio size={12} />
        <span>{activePlan.asideLabel}</span>
      </div>
    )}
    {showStackAside && activePlan.aside === 'now' && (
      <div key={`now-${index}`} className="dispatch-aside" data-variant="now"
        data-align={activePlan.asideAlign ?? 'start'} aria-hidden="true">
        {cover ? (
          <img src={sizedArtwork(cover, 28)} alt="" referrerPolicy="no-referrer" />
        ) : (
          <Music2 size={12} />
        )}
        <span className="dispatch-aside-artist">{artist}</span>
        <span className="dispatch-eq"><i /><i /><i /></span>
        <time>{activePlan.asideLabel}</time>
      </div>
    )}
    {visibleIndices.map((idx, pos) => {
      const current = idx === index;
      const depth = visibleIndices.length - 1 - pos;
      return card(idx, current, depth);
    })}
    {showReact && (
      <div key={`react-${index}`} className="dispatch-aside-react"
        data-side={activePlan.kind === 'reply' ? 'out' : 'in'} aria-hidden="true">
        {activePlan.reactIcon === 'heart' ? <Heart size={13} fill="currentColor" /> :
         activePlan.reactIcon === 'headphones' ? <Headphones size={13} /> : <Music2 size={13} />}
      </div>
    )}
    {showBgVocal && bgVocal && (
      <div key={`bg-${index}`} className="dispatch-bg-vocal" aria-hidden="true">
        {bgVocal.text}
      </div>
    )}
    {showTyping && (
      <div className="dispatch-typing" data-side={typingSide} aria-hidden="true">
        <i /><i /><i />
      </div>
    )}
  </div></div>;
}
