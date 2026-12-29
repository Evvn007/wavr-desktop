// @vitest-environment happy-dom
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { expect, it, vi } from 'vitest';
import { line } from '@/lyrics/model';
import { buildDispatchDeck, dispatchCues, DispatchLyrics, pointAlongRoute, weightedWordStarts } from './DispatchLyrics';

it('retains fast lines and gaps, splits readable phrases on word timings', () => {
  const text = 'one two three four five six';
  const first = line(0, text);
  expect(dispatchCues([first, line(800, '')])).toEqual([first, line(800, '')]);
  const cues = dispatchCues([first, line(4200, '')]);
  expect(cues.map(c => c.text)).toEqual(['one two three','four five six','']);
  expect(cues[1]!.timeMs).toBeGreaterThanOrEqual(800);
});

it('builds deterministic song-synced decks that vary across songs and create multi-bubble chat streaks', () => {
  const songA = Array.from({ length: 28 }, (_, i) =>
    line(i * 2200, i % 5 === 0 ? 'Where are you going tonight?' : i % 3 === 0 ? 'Tell me baby do you feel it?' : `Driving down the road ${i}`),
  );
  const songB = Array.from({ length: 28 }, (_, i) =>
    line(i * 2600, i % 4 === 0 ? 'Turn the radio up loud' : `City lights tonight ${i}`),
  );
  const deckA1 = buildDispatchDeck(songA, 'Artist One');
  const deckA2 = buildDispatchDeck(songA, 'Artist One');
  const deckB = buildDispatchDeck(songB, 'Artist Two');

  expect(deckA1).toEqual(deckA2);
  expect(deckA1.map((d) => d.kind)).not.toEqual(deckB.map((d) => d.kind));
  expect(deckA1.some((d) => d.inChatStreak && d.chatDepth >= 1)).toBe(true);
});

it('aligns map pin tip exactly with route endpoint and fills the route line with playhead progress', () => {
  const lines = Array.from({ length: 30 }, (_, i) =>
    line(i * 2000, i === 0 ? 'Driving down the highway road home tonight' : `Road mile ${i}`),
  );
  const deck = buildDispatchDeck(lines, 'Navigator');
  const routeIdx = deck.findIndex((d) => d.kind === 'route');
  expect(routeIdx).toBeGreaterThanOrEqual(0);

  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (posMs: number) => flushSync(() => root.render(
    <DispatchLyrics lines={lines} index={routeIdx} artist="Navigator" positionMs={posMs} seek={vi.fn()} />
  ));
  try {
    const startMs = lines[routeIdx]!.timeMs;
    render(startMs);
    const route = host.querySelector('.dispatch-route') as SVGPathElement;
    const pin = host.querySelector('.dispatch-pin') as HTMLElement;
    expect(route.style.strokeDashoffset).toBe('1.0000');
    expect(pin.style.left).toMatch(/^\d+\.\d+%$/);
    expect(pin.style.bottom).toMatch(/^\d+\.\d+%$/);

    render(startMs + 920);
    expect(parseFloat(route.style.strokeDashoffset)).toBeLessThan(0.6);
    render(startMs + 1900);
    expect(parseFloat(route.style.strokeDashoffset)).toBe(0);
    expect(pin.hasAttribute('data-arrived')).toBe(true);
  } finally { root.unmount(); }
});

it('keeps previous chat bubbles during streaks, supports seeking and clears on instrumental gaps', () => {
  const lines = [
    line(500, 'Hey you still awake?'),
    line(2200, 'Tell me what you mean'),
    line(3900, 'Call me tonight baby'),
    line(5600, 'We can talk all night'),
    line(7300, 'Yeah I miss you too'),
    line(9000, ''),
  ];
  const deck = buildDispatchDeck(lines, 'Chat Artist');
  const streakIdx = deck.findIndex((d) => d.inChatStreak && d.chatDepth >= 1);
  expect(streakIdx).toBeGreaterThan(0);

  const host = document.createElement('div');
  const root = createRoot(host);
  const seek = vi.fn();
  const render = (index: number) => flushSync(() => root.render(
    <DispatchLyrics {...{ lines, index, seek }} artist="Chat Artist" />
  ));
  try {
    render(streakIdx - 1);
    const prevBtn = host.querySelector('[aria-current]');
    render(streakIdx);
    const buttons = host.querySelectorAll('button');
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    expect(Array.from(buttons)).toContain(prevBtn);
    buttons[0]?.click();
    expect(seek).toHaveBeenCalled();
    render(lines.length - 1);
    expect(host.querySelector('button')).toBeNull();
  } finally { root.unmount(); }
});

it('interpolates moving map dot smoothly along route polyline and renders ETA', () => {
  const pts = [[0, 0], [100, 0], [100, 100]] as const;
  expect(pointAlongRoute(pts, 0)).toEqual([0, 0]);
  expect(pointAlongRoute(pts, 0.5)).toEqual([100, 0]);
  expect(pointAlongRoute(pts, 1)).toEqual([100, 100]);
  expect(pointAlongRoute(pts, 0.75)).toEqual([100, 50]);
});

it('shows frosted typing dots before the next bubble inside a chat streak', () => {
  const lines = [
    line(500, 'Hey you still awake?'),
    line(2500, 'Tell me what you mean'),
    line(4500, 'Call me tonight baby'),
    line(6500, 'We can talk all night'),
  ];
  const deck = buildDispatchDeck(lines, 'Chat Artist');
  const idx = deck.findIndex((d, i) => d.inChatStreak && deck[i + 1]?.inChatStreak && (deck[i + 1]!.chatDepth > d.chatDepth));
  expect(idx).toBeGreaterThanOrEqual(0);
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(
      <DispatchLyrics lines={lines} index={idx} artist="Chat Artist" positionMs={lines[idx]!.timeMs + 1650} seek={vi.fn()} />
    ));
    expect(host.querySelector('.dispatch-typing')).not.toBeNull();
  } finally { root.unmount(); }
});

it('keeps breaths together and balances longer phrases', () => {
  const cues = dispatchCues([line(0, 'One two three four, five six seven eight nine'), line(5100, '')]);
  expect(cues.map(c => c.text)).toEqual(['One two three four,', 'five six seven eight nine', '']);
  expect(cues[1]!.timeMs).toBeGreaterThanOrEqual(800);
});

it('reveals words on their own timestamps and rewinds without remounting the card', () => {
  const rootNode = document.createElement('div');
  const root = createRoot(rootNode);
  const lines = [line(100, 'Keep the beat', { words: ['Keep','the','beat'].map((text, i) =>
    ({ text, startMs: 100 + i * 500, endMs: 600 + i * 500, syllables: [] })) })];
  const render = (positionMs: number) => flushSync(() => root.render(
    <DispatchLyrics lines={lines} index={0} artist="Test" seek={vi.fn()} positionMs={positionMs} />
  ));
  try {
    render(100);
    const card = rootNode.querySelector('button');
    expect(rootNode.querySelectorAll('[data-visible]')).toHaveLength(1);
    render(1100);
    expect(rootNode.querySelectorAll('[data-visible]')).toHaveLength(3);
    render(620);
    expect(rootNode.querySelectorAll('[data-visible]')).toHaveLength(2);
    expect(rootNode.querySelector('button')).toBe(card);
  } finally { root.unmount(); }
});

it('preserves duet alignment across split cues and maps singers to receive/send chat sides', () => {
  const duetLong = line(0, 'one two three four five six', { alignment: 'end' });
  const cues = dispatchCues([duetLong, line(4200, 'Answer me now', { alignment: 'start' })]);
  expect(cues[0]?.alignment).toBe('end');
  expect(cues[1]?.alignment).toBe('end');
  expect(cues[2]?.alignment).toBe('start');

  const duetLines = Array.from({ length: 16 }, (_, i) =>
    line(i * 1900, i % 2 === 0 ? 'Hey tell me where you are?' : 'Right here waiting for you baby', {
      alignment: i % 2 === 0 ? 'start' : 'end',
    }),
  );
  const deck = buildDispatchDeck(duetLines, 'Duet Duo');
  const chatItems = deck.filter((d) => d.kind === 'message' || d.kind === 'reply');
  expect(chatItems.length).toBeGreaterThanOrEqual(4);
  deck.forEach((item, i) => {
    if (item.kind === 'message') {
      expect(duetLines[i]!.alignment).toBe('start');
      expect(item.side).toBe('in');
    } else if (item.kind === 'reply') {
      expect(duetLines[i]!.alignment).toBe('end');
      expect(item.side).toBe('out');
    }
  });
  // When a duet speaker switches right after a chat bubble, the other singer replies in chat.
  const switchReply = deck.findIndex((d, i) =>
    i > 0 &&
    (deck[i - 1]!.kind === 'message' || deck[i - 1]!.kind === 'reply') &&
    duetLines[i]!.alignment !== duetLines[i - 1]!.alignment &&
    d.inChatStreak &&
    d.chatDepth >= 1,
  );
  expect(switchReply).toBeGreaterThan(0);

  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(
      <DispatchLyrics lines={duetLines} index={switchReply} artist="Duet Duo" positionMs={duetLines[switchReply]!.timeMs + 400} seek={vi.fn()} />
    ));
    const current = host.querySelector('[aria-current]') as HTMLElement;
    expect(current.dataset.side).toBe(duetLines[switchReply]!.alignment === 'end' ? 'out' : 'in');
    expect(host.querySelectorAll('.dispatch-meta, .dispatch-reply-meta').length).toBeGreaterThan(0);
  } finally { root.unmount(); }
});

it('spaces optional companion micro-cards deterministically without back-to-back clutter', () => {
  const lines = Array.from({ length: 36 }, (_, i) =>
    line(i * 2200 + (i === 12 ? 3200 : 0), i % 5 === 0 ? 'Turn the radio louder' : i % 4 === 0 ? 'Tell me where you are?' : `Keep moving down the road ${i}`),
  );
  const deckA = buildDispatchDeck(lines, 'Director');
  const deckB = buildDispatchDeck(lines, 'Director');
  expect(deckA).toEqual(deckB);

  const asideIndices = deckA.map((d, i) => (d.aside ? i : -1)).filter((i) => i >= 0);
  expect(asideIndices.length).toBeGreaterThan(0);
  for (let i = 1; i < asideIndices.length; i++) {
    expect(asideIndices[i]! - asideIndices[i - 1]!).toBeGreaterThanOrEqual(4);
  }

  const stackIdx = deckA.findIndex((d, i) =>
    d.aside && d.aside !== 'react' && (!d.inChatStreak || d.chatDepth === 0) &&
    !(i > 0 && (d.kind === 'reply' || d.kind === 'confirm')),
  );
  if (stackIdx >= 0) {
    const host = document.createElement('div');
    const root = createRoot(host);
    try {
      flushSync(() => root.render(
        <DispatchLyrics lines={lines} index={stackIdx} artist="Director" positionMs={lines[stackIdx]!.timeMs + 500} seek={vi.fn()} />
      ));
      expect(host.querySelector('.dispatch-aside, .dispatch-chapter')).not.toBeNull();
    } finally { root.unmount(); }
  }
});

it('creates occasional deterministic scroll-feed bursts that keep 3-4 mixed cards stacked', () => {
  const lines = Array.from({ length: 42 }, (_, i) =>
    line(i * 1900, `Beat drops on line ${i}`),
  );
  const deckA = buildDispatchDeck(lines, 'Scroll Flow');
  const deckB = buildDispatchDeck(lines, 'Scroll Flow');
  expect(deckA).toEqual(deckB);

  const deepIdx = deckA.findIndex((d) => d.inFeedBurst && (d.feedDepth ?? 0) >= 2);
  expect(deepIdx).toBeGreaterThan(0);

  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(
      <DispatchLyrics lines={lines} index={deepIdx} artist="Scroll Flow" positionMs={lines[deepIdx]!.timeMs + 400} seek={vi.fn()} />
    ));
    const stack = host.querySelector('.dispatch-stack') as HTMLElement;
    const cards = host.querySelectorAll('.dispatch-card');
    expect(stack.hasAttribute('data-feed')).toBe(true);
    expect(cards.length).toBeGreaterThanOrEqual(3);
    expect(cards.length).toBeLessThanOrEqual(4);
    expect(cards[cards.length - 1]?.hasAttribute('aria-current')).toBe(true);

    // Smooth feed exit: first card right after a burst keeps the last burst card visible as depth 1.
    const exitIdx = deckA.findIndex((d, i) => i > 0 && deckA[i - 1]?.inFeedBurst && (deckA[i - 1]!.feedDepth ?? 0) >= 1 && !d.inFeedBurst);
    if (exitIdx > 0) {
      flushSync(() => root.render(
        <DispatchLyrics lines={lines} index={exitIdx} artist="Scroll Flow" positionMs={lines[exitIdx]!.timeMs + 400} seek={vi.fn()} />
      ));
      const exitCards = host.querySelectorAll('.dispatch-card');
      expect(exitCards.length).toBeGreaterThanOrEqual(2);
    }
  } finally {
    root.unmount();
  }
});

it('weights plain LRC word timing and renders answering background vocals', () => {
  const starts = weightedWordStarts(['I', 'remember,', 'everything'], 1000, 3000);
  expect(starts).toHaveLength(3);
  const gapShort = starts[1]! - starts[0]!;
  const gapLongPunct = starts[2]! - starts[1]!;
  expect(gapLongPunct).toBeGreaterThan(gapShort);

  const bg = line(1400, '(ooh yeah)');
  const cues = dispatchCues([line(1000, 'Hold me closer through the night', { background: bg }), line(5000, '')]);
  expect(cues.at(-2)?.background?.text).toBe('(ooh yeah)');

  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(
      <DispatchLyrics lines={cues} index={cues.length - 2} artist="Vocalist" positionMs={3200} seek={vi.fn()} />
    ));
    expect(host.querySelector('.dispatch-bg-vocal')?.textContent).toBe('(ooh yeah)');
  } finally {
    root.unmount();
  }
});
