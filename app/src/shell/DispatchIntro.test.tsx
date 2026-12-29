// @vitest-environment happy-dom
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { expect, it, vi } from 'vitest';
import { DispatchIntro } from './DispatchIntro';

it('mirrors spectrum bars and releases the analyser on pause and unmount', () => {
  vi.useFakeTimers();
  const meter = { getByteFrequencyData: vi.fn((bins: Uint8Array) => bins.fill(200)) };
  const master = { connect: vi.fn(), disconnect: vi.fn(), context: { state: 'running', createAnalyser: () => meter } };
  Object.assign(window, { __bcAutomix: { master } });
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (running: boolean, minimal = false) => flushSync(() => root.render(
    <DispatchIntro cover={null} running={running} minimal={minimal} />
  ));
  try {
    render(true);
    const bars = host.querySelectorAll('i');
    expect(bars).toHaveLength(38);
    vi.advanceTimersByTime(100);
    expect(bars[0]?.style.transform).toMatch(/scaleY/);
    expect(bars[0]?.style.transform).toBe(bars[19]?.style.transform);
    render(false);
    expect(master.disconnect).toHaveBeenCalledWith(meter);
    const calls = meter.getByteFrequencyData.mock.calls.length;
    render(true, true);
    vi.advanceTimersByTime(100);
    expect(meter.getByteFrequencyData).toHaveBeenCalledTimes(calls);
    render(true);
  } finally {
    root.unmount();
    Reflect.deleteProperty(window, '__bcAutomix');
    vi.useRealTimers();
  }
  expect(master.disconnect).toHaveBeenCalledTimes(2);
});
