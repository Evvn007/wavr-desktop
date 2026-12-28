import { useEffect, useRef, useState } from 'react';
import { getMixBeat } from '@/state/player';
import { useUi } from '@/state/ui';
import { useVisualPause } from './useVisualPause';
import { FALLBACK_PALETTE, useAlbumPalette } from './albumPalette';
import './PlayerMotion.css';

export function PillAura({ artwork, active }: { artwork: string | null; active: boolean }) {
  const palette = useAlbumPalette(artwork);
  const rim = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!rim.current) return;
    if (!window.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting));
    observer.observe(rim.current);
    return () => observer.disconnect();
  }, [!!artwork]);
  const paused = useVisualPause();
  const mode = useUi(s => s.motionMode);
  useEffect(() => {
    const style = document.documentElement.style;
    if (palette === FALLBACK_PALETTE) return;
    style.setProperty('--cover-color', palette.primaryHex);
    style.setProperty('--cover-alt', palette.secondaryHex);
    return () => {
      style.removeProperty('--cover-color');
      style.removeProperty('--cover-alt');
    };
  }, [palette]);

  useEffect(() => {
    const layer = rim.current;
    if (!visible || !active || paused || !layer || mode === 'minimal' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    // The live desktop build exposes the existing mix bus. Never route the source
    // twice or start another audio context. Other builds can use the DJ beat.
    const bus = (window as Window & { __bcAutomix?: { master: GainNode } }).__bcAutomix?.master;
    const meter = bus?.context.createAnalyser();
    if (meter) {
      meter.fftSize = 1024;
      meter.smoothingTimeConstant = .56;
      bus?.connect(meter);
    }
    const bins = new Uint8Array(6);
    let envelope = 0;
    let last = -1;
    const timer = window.setInterval(() => {
      let energy = 0;
      if (meter) {
        meter.getByteFrequencyData(bins);
        const end = Math.min(5, Math.max(1, Math.round(180 * meter.fftSize / meter.context.sampleRate)));
        for (let i = 1; i <= end; i++) energy = Math.max(energy, bins[i]!);
        energy = Math.max(0, (energy - 108) / 147);
      } else {
        const phase = getMixBeat()?.phase;
        if (phase != null) energy = (1 - phase) ** 3;
      }
      envelope += (energy - envelope) * (energy > envelope ? .7 : .23);
      const level = Math.round(envelope * 48);
      if (level === last) return;
      last = level;
      layer.style.opacity = String(.26 + level / 75);
      layer.style.transform = `translateX(${level / 8}%) scaleY(${1 + level / 45})`;
    }, meter ? (mode === 'full' ? 40 : 64) : 80);
    return () => {
      window.clearInterval(timer);
      if (meter) bus?.disconnect(meter);
      layer.style.opacity = '';
      layer.style.transform = '';
    };
  }, [visible, active, paused, mode, artwork]);

  return artwork ? <div className="pill-rim" aria-hidden="true"><div ref={rim} /></div> : null;
}
