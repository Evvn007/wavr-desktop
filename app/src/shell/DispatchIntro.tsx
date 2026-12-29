import { useEffect, useRef, type CSSProperties } from 'react';
import { Music2 } from 'lucide-react';
import { sizedArtwork } from '@/lib/artwork';
import './DispatchIntro.css';

const COUNT = 19;

export function DispatchIntro({ cover, running, minimal }: {
  cover: string | null;
  running: boolean;
  minimal: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || !running || minimal || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const bars = el.querySelectorAll<HTMLElement>('i');
    const levels = new Float32Array(COUNT);
    const bins = new Uint8Array(256);
    let bus: GainNode | undefined;
    let meter: AnalyserNode | undefined;
    let tick = 0;
    const update = () => {
      // The mixer can finish initialising after the first audio frame.
      if (!meter && tick % 20 === 0) {
        bus = (window as Window & { __bcAutomix?: { master: GainNode } }).__bcAutomix?.master;
        if (bus && bus.context.state === 'running') {
          meter = bus.context.createAnalyser();
          meter.fftSize = 1024;
          meter.smoothingTimeConstant = .62;
          bus.connect(meter);
        }
      }
      meter?.getByteFrequencyData(bins);
      const t = tick++ * .14;
      let start = 1;
      for (let i = 0; i < COUNT; i++) {
        const end = Math.max(start + 1, Math.round(220 ** ((i + 1) / COUNT)));
        let peak = 0;
        if (meter) for (let j = start; j < end; j++) peak = Math.max(peak, bins[j]!);
        start = end;
        const wave = .34 + .19 * Math.sin(t - i * .57) + .12 * Math.sin(t * 1.8 + i * .94);
        const target = meter ? Math.max(0, (peak - 62) / 193) ** 1.65 : wave;
        const old = levels[i]!;
        const value = old + (target - old) * (target > old ? .82 : .34);
        levels[i] = value;
        const height = .05 + value * (.93 - .53 * i / COUNT);
        const transform = 'scaleY(' + height.toFixed(3) + ')';
        bars[i]!.style.transform = transform;
        bars[COUNT + i]!.style.transform = transform;
      }
      el.style.setProperty('--energy', levels[0]!.toFixed(2));
    };
    update();
    const timer = window.setInterval(update, 50);
    return () => {
      window.clearInterval(timer);
      if (meter) bus?.disconnect(meter);
    };
  }, [running, minimal]);

  const wing = <span className="dispatch-wing">{Array.from({ length: COUNT }, (_, i) =>
    <i key={i} style={{ '--rest': .08 + .33 * Math.abs(Math.cos(i * .66)) * (1 - i / COUNT) } as CSSProperties} />
  )}</span>;
  return <div className="dispatch" role="img" aria-label="Instrumental">
    <div className="dispatch-intro" ref={root} aria-hidden="true">
      {wing}
      <span className="dispatch-sleeve">
        <Music2 size={28}/>
        {cover && <img key={cover} alt="" referrerPolicy="no-referrer" src={sizedArtwork(cover, 120)}
          onError={event => { event.currentTarget.hidden = true; }}/>}
      </span>
      {wing}
    </div>
  </div>;
}
