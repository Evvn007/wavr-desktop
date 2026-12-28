// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useVisualPause } from './useVisualPause';

const win = vi.hoisted(() => ({
  state: vi.fn().mockResolvedValue({ minimized: false }),
  onStateChange: vi.fn(),
}));
vi.mock('@/desktop', () => ({ desktop: { window: win } }));

it('stops drawing on native minimize or page hide and cleans up on unmount', async () => {
  const off = vi.fn();
  win.onStateChange.mockReturnValue(off);
  const host = document.createElement('div');
  const root = createRoot(host);
  function Probe() { return useVisualPause() ? 'paused' : 'drawing'; }
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  try {
    await act(async () => root.render(<Probe />));
    const state = win.onStateChange.mock.calls[0]![0];
    expect(host.textContent).toBe('drawing');
    act(() => state({ minimized: true }));
    expect(host.textContent).toBe('paused');
    hidden.mockReturnValue(true);
    act(() => state({ minimized: false }));
    expect(host.textContent).toBe('paused');
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(host.textContent).toBe('drawing');
  } finally {
    act(() => root.unmount());
    hidden.mockRestore();
    vi.unstubAllGlobals();
  }
  expect(off).toHaveBeenCalledOnce();
});
