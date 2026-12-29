import type { LyricWord } from '@/lyrics/model';

const splitter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// Precompute character boundaries once per active line. Keep pauses between
// timed words and never slice a combining mark or emoji sequence in half.
export function typingTimeline(text: string, words: LyricWord[], start: number, end: number) {
  const tokens = Array.from(text.matchAll(/\S+/gu));
  const aligned = words.length === tokens.length && words.every((w, i) => w.text.trim() === tokens[i]?.[0]);
  const steps: { at: number; end: number }[] = [];
  const append = (part: string, offset: number, from: number, until: number) => {
    const glyphs = Array.from(splitter.segment(part));
    const duration = Math.min(glyphs.length * 74, Math.max(0, until - from) * .88);
    glyphs.forEach(({ index, segment }, i) => steps.push({
      at: from + i * duration / glyphs.length, end: offset + index + segment.length,
    }));
  };
  if (aligned) {
    words.forEach((word, i) => {
      const token = tokens[i]!;
      const limit = Math.min(end, words[i + 1]?.startMs ?? end);
      append(token[0], token.index!, word.startMs, word.endMs > word.startMs ? Math.min(limit, word.endMs) : limit);
    });
  } else append(text, 0, start, end);
  return (ms: number) => {
    let lo = 0, hi = steps.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (steps[mid]!.at <= ms) lo = mid + 1;
      else hi = mid;
    }
    return steps[lo - 1]?.end ?? 0;
  };
}
