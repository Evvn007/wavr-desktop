import { expect, it } from 'vitest';
import { typingTimeline } from './lyricTyping';

it('uses sung word boundaries, holds across a pause, and rewinds', () => {
  const text = 'Near far';
  const read = typingTimeline(text, [
    { text: 'Near', startMs: 200, endMs: 600, syllables: [] },
    { text: 'far', startMs: 1800, endMs: 2200, syllables: [] },
  ], 200, 2400);
  expect(read(100)).toBe(0);
  expect(text.slice(0, read(1500))).toBe('Near');
  expect(text.slice(0, read(1800))).toBe('Near f');
  expect(read(2200)).toBe(text.length);
  expect(read(300)).toBe(2);
});

it('keeps Hindi and Punjabi vowel marks and emoji with their base glyphs', () => {
  for (const glyph of ['कि', 'ਕੀ', '🎧', '👩‍🎤']) {
    const text = glyph + ' music';
    const read = typingTimeline(text, [], 0, 3000);
    expect(text.slice(0,read(0))).toBe(glyph);
    expect(read(2999)).toBe(text.length);
  }
});

it('uses original spacing if provider tokens disagree', () => {
  const read = typingTimeline('I am', [{text:'Iam', startMs:0,endMs:300,syllables:[]}], 0, 300);
  expect(read(300)).toBe(4);
});
