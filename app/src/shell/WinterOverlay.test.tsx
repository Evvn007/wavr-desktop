// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { WinterOverlay, WinterSky } from './WinterOverlay';

const prefs = vi.hoisted(() => ({ on: true, fullScreenPhase: 'closed', motionMode: 'full' }));
vi.mock('@/data/winterTheme', () => ({
  useWinterTheme: (select: (s: typeof prefs) => unknown) => select(prefs),
  inWinterSeason: () => true, inNewYearWindow: () => false,
}));
vi.mock('@/state/ui', () => ({ useUi: (select: (s: typeof prefs) => unknown) => select(prefs) }));
vi.mock('./useVisualPause', () => ({ useVisualPause: () => false }));

it('keeps the sky behind the page and releases snow frames when hidden or switched off', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const context = { clearRect: vi.fn(), fillRect: vi.fn(), setTransform: vi.fn(), drawImage: vi.fn(),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  const frame = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(77);
  const cancel = vi.spyOn(window, 'cancelAnimationFrame');
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = () => act(() => root.render(<><WinterSky/><main/><WinterOverlay/></>));
  try {
    render();
    expect(host.querySelectorAll('.winter-sky canvas')).toHaveLength(2);
    expect(host.querySelector('main + .winter-dust')).toBeTruthy();
    expect(frame).toHaveBeenCalled();
    prefs.fullScreenPhase = 'opening';
    render();
    expect(host.querySelector('canvas')).toBeNull();
    expect(cancel).toHaveBeenCalledWith(77);
    prefs.fullScreenPhase = 'closed';
    prefs.motionMode = 'minimal';
    frame.mockClear();
    render();
    expect(frame).not.toHaveBeenCalled();
    prefs.on = false;
    render();
    expect(host.querySelector('canvas')).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
