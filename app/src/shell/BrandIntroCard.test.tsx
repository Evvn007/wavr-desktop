// @vitest-environment happy-dom
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { expect, it, vi } from 'vitest';
import { line } from '@/lyrics/model';

const { openExternalMock } = vi.hoisted(() => ({ openExternalMock: vi.fn() }));
vi.mock('@/desktop', () => ({ desktop: { openExternal: openExternalMock } }));

import { BRAND_TELEGRAM_URL, BrandIntroCard } from './BrandIntroCard';
import { DispatchLyrics } from './DispatchLyrics';

it('renders clean logo-only monochrome card with no timer/text and opens Telegram profile on click', () => {
  openExternalMock.mockClear();
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<BrandIntroCard current />));
    const card = host.querySelector('.dispatch-card[data-kind="brand"]') as HTMLButtonElement | null;
    const logo = host.querySelector('img.dispatch-brand-logo') as HTMLImageElement | null;
    expect(card).not.toBeNull();
    expect(card?.hasAttribute('aria-current')).toBe(true);
    expect(logo?.getAttribute('alt')).toBe('FTGAMER V2');
    expect(host.textContent?.trim()).toBe('');
    expect(host.querySelector('.dispatch-brand-track, .dispatch-brand-bar')).toBeNull();

    card?.click();
    expect(openExternalMock).toHaveBeenCalledWith(BRAND_TELEGRAM_URL);
    expect(BRAND_TELEGRAM_URL).toBe('https://t.me/ftgamer2');
  } finally {
    root.unmount();
  }
});

it('keeps the brand card inside DispatchLyrics camera stack and fades it as history when lyric 0 starts', () => {
  const lines = [
    line(4500, 'First lyric line'),
    line(7000, 'Second lyric line'),
  ];
  const brandIntro = { startMs: 1900, endMs: 4500 };
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (index: number, positionMs: number) =>
    flushSync(() => root.render(
      <DispatchLyrics
        lines={lines}
        index={index}
        artist="Artist"
        positionMs={positionMs}
        brandIntro={brandIntro}
        seek={vi.fn()}
      />
    ));

  try {
    render(-1, 3200);
    const stackDuringIntro = host.querySelector('.dispatch-stack') as HTMLElement;
    const brandNode = host.querySelector('.dispatch-card[data-kind="brand"]') as HTMLElement;
    expect(stackDuringIntro.dataset.shot).toMatch(/^[0-4]$/);
    expect(brandNode.hasAttribute('aria-current')).toBe(true);

    render(0, 4600);
    const buttons = host.querySelectorAll('.dispatch-card');
    expect(buttons.length).toBe(2);
    expect(buttons[0]).toBe(brandNode);
    expect(brandNode.hasAttribute('aria-current')).toBe(false);
    expect(brandNode.getAttribute('data-depth')).toBe('1');
    expect(buttons[1]?.hasAttribute('aria-current')).toBe(true);

    render(1, 7100);
    expect(host.querySelector('.dispatch-card[data-kind="brand"]')).toBeNull();
  } finally {
    root.unmount();
  }
});

it('shows the brand card even when withInstrumentalGaps inserts a leading blank line at index 0', () => {
  const lines = [
    line(0, ''),
    line(5000, 'First sung line'),
    line(7600, 'Second sung line'),
  ];
  const brandIntro = { startMs: 2400, endMs: 5000 };
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(
      <DispatchLyrics lines={lines} index={0} artist="Artist" positionMs={3200} brandIntro={brandIntro} seek={vi.fn()} />
    ));
    const brandNode = host.querySelector('.dispatch-card[data-kind="brand"]');
    expect(brandNode).not.toBeNull();
    expect(brandNode?.hasAttribute('aria-current')).toBe(true);

    flushSync(() => root.render(
      <DispatchLyrics lines={lines} index={1} artist="Artist" positionMs={5100} brandIntro={brandIntro} seek={vi.fn()} />
    ));
    expect(host.querySelector('.dispatch-card[data-kind="brand"]')).toBe(brandNode);
    expect(brandNode?.hasAttribute('aria-current')).toBe(false);
    expect(brandNode?.getAttribute('data-depth')).toBe('1');
  } finally {
    root.unmount();
  }
});
