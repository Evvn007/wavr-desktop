// @vitest-environment happy-dom
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { expect, it, vi } from 'vitest';
import { line } from '@/lyrics/model';
import { ChatLyrics } from './ChatLyrics';

vi.mock('@/state/player', () => ({ usePlayer: () => null }));
vi.mock('./albumPalette', () => ({ useAlbumPalette: () => ({ primaryHex: '#bbccee' }) }));

it('keeps the same message while singing, handles gaps and seeks to the duet response', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const seek = vi.fn();
  const lines = [line(1000, 'Blue sky'), line(3000, ''), line(6000, 'Echo', { alignment: 'end' })];
  const render = (index: number) => flushSync(() => {
    root.render(<ChatLyrics {...{lines, index, seek}} />);
  });
  try {
    render(-1);
    expect(host.querySelectorAll('.lyric-wait i')).toHaveLength(3);
    const first = host.querySelector('button');
    render(0);
    expect(host.querySelector('[aria-current="true"]')).toBe(first);
    expect(first?.querySelector('[dir="auto"]')?.textContent).toBe('Blue sky');
    expect(host.querySelector('[data-word]')).toBeNull();
    render(1);
    expect(host.querySelector('.lyric-wait')).toBeTruthy();
    host.querySelector<HTMLButtonElement>('button[data-side="out"]')!.click();
    expect(seek).toHaveBeenCalledWith(6);
    render(2);
    expect(host.querySelector('[aria-current="true"]')?.getAttribute('data-side')).toBe('out');
  } finally {
    root.unmount();
  }
});
