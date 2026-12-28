import { useEffect, useState } from 'react';
import { desktop } from '@/desktop';

// Audio keeps Electron's background throttling disabled. A minimized window can
// still report document.hidden === false, so listen for both state changes.
export function useVisualPause() {
  const [paused, setPaused] = useState(() => document.hidden);
  useEffect(() => {
    let minimized = false;
    let active = true;
    let receivedEvent = false;
    const sync = () => setPaused(document.hidden || minimized);
    const win = desktop?.window;
    const off = win?.onStateChange?.(state => {
      receivedEvent = true;
      minimized = !!state.minimized;
      sync();
    });
    if (off) {
      void win?.state().then(state => {
        if (!active || receivedEvent) return;
        minimized = !!state.minimized;
        sync();
      }).catch(() => {});
    }
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      active = false;
      off?.();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return paused;
}
