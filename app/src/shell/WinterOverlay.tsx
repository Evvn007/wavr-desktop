import { useEffect, useRef } from 'react';
import { inNewYearWindow, inWinterSeason, useWinterTheme } from '@/data/winterTheme';
import { useUi } from '@/state/ui';
import { useVisualPause } from './useVisualPause';
import './WinterOverlay.css';

// Bake the vertical light curtains once. Only their transforms move during playback.
function Curtain({ far }: { far: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    const width = 960, height = 320;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < width; i++) {
      const x = i / width;
      const wave = Math.sin(8 * x + (far ? 1 : 3.8));
      const fold = Math.sin(21 * x + wave * 2.3);
      const y = height * (.37 + .15 * wave + .058 * fold + .016 * Math.sin(48 * x));
      const depth = 132 + 74 * Math.sin(11 * x + 1);
      const blend = Math.min(1, Math.max(0, (x - .28) * 2.4));
      const rgb = far ? '121, 151, 255' : `84, ${Math.round(191 + 43 * blend)}, ${Math.round(238 - 41 * blend)}`;
      const grad = ctx.createLinearGradient(0, y - depth, 0, y + 46);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(.52, 'rgba(' + rgb + ',.12)');
      grad.addColorStop(.76, 'rgba(' + rgb + ',.44)');
      grad.addColorStop(.94, 'rgba(' + rgb + ',.035)');
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      const ripples = .84 + .09 * Math.sin(130 * x + 5 * wave) + .07 * Math.sin(410 * x);
      ctx.globalAlpha = ripples * (.42 - .29 * Math.cos(12 * x + (far ? 2 : 4)));
      ctx.fillRect(i, 0, 1, height);
    }
  }, [far]);
  return <canvas className="winter-veil" ref={ref} width={960} height={320} />;
}

function useSeason() {
  const on = useWinterTheme(s => s.on);
  const closed = useUi(s => s.fullScreenPhase === 'closed');
  return on && closed && inWinterSeason();
}

export function WinterSky() {
  const enabled = useSeason();
  const paused = useVisualPause();
  const minimal = useUi(s => s.motionMode === 'minimal');
  if (!enabled) return null;
  return (
    <div className="winter-sky" aria-hidden="true" data-still={minimal || undefined} data-paused={paused || undefined}>
      <Curtain far />
      <Curtain far={false} />
    </div>
  );
}

export function WinterOverlay() {
  const enabled = useSeason();
  const paused = useVisualPause();
  const motion = useUi(s => s.motionMode);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !enabled || paused) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const champagne = inNewYearWindow();
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 32;
    const paint = sprite.getContext('2d');
    if (!paint) return;
    const light = paint.createRadialGradient(16, 16, 0, 16, 16, 16);
    light.addColorStop(0, '#ffffff');
    light.addColorStop(.24, champagne ? '#ffe7ac' : '#def7ff');
    light.addColorStop(.5, champagne ? '#ffdca44d' : '#addfff55');
    light.addColorStop(1, 'transparent');
    paint.fillStyle = light;
    paint.fillRect(0, 0, 32, 32);

    const motes = Array.from({ length: 92 }, (_, i) => {
      const z = Math.random();
      return {
        x: Math.random(), y: Math.random(), phase: Math.random() * 6.28,
        radius: 1.25 + z * z * 3.1, speed: 8 + z * z * 28,
        opacity: .23 + z * .4, glint: i % 13 === 0,
      };
    });
    let w = 0, h = 0, count = 0, frame = 0, seconds = 0, last = 0;
    const draw = (now: number) => {
      const still = reduce.matches || motion === 'minimal';
      const elapsed = now - last;
      if (!still) frame = requestAnimationFrame(draw);
      if (!still && motion === 'balanced' && last && elapsed < 31) return;
      const dt = still || !last ? 0 : Math.min(.05, elapsed / 1000);
      last = now;
      seconds += dt;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = champagne ? '#fff0cb' : '#d3f6ff';
      for (let i = 0; i < count; i++) {
        const m = motes[i]!;
        m.y += dt * m.speed / h;
        if (m.y > 1.02) { m.y = -.02; m.x = Math.random(); }
        const x = m.x * w + Math.sin(seconds * .42 + m.phase) * m.radius * 4;
        const y = m.y * h;
        const r = m.radius;
        const sparkle = Math.max(0, Math.sin(seconds * .88 + m.phase)) ** 12;
        const edge = Math.max(Math.abs(m.x - .5) * 2, 1 - m.y);
        ctx.globalAlpha = m.opacity * (.35 + .65 * edge) * (.78 + .22 * sparkle);
        ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
        if (m.glint && sparkle > .08) {
          ctx.globalAlpha *= sparkle;
          ctx.fillRect(x - r, y - .4, 2 * r, .8);
          ctx.fillRect(x - .4, y - 1.5 * r, .8, 3 * r);
        }
      }
    };
    const resize = () => {
      cancelAnimationFrame(frame);
      w = Math.max(1, window.innerWidth);
      h = Math.max(1, window.innerHeight);
      count = Math.min(motes.length, Math.max(20, Math.round(w * h / 16500)));
      const dpr = Math.min(1.25, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      last = 0;
      draw(performance.now());
    };
    resize();
    window.addEventListener('resize', resize);
    reduce.addEventListener('change', resize);
    return () => {
      window.removeEventListener('resize', resize);
      reduce.removeEventListener('change', resize);
      cancelAnimationFrame(frame);
    };
  }, [enabled, motion, paused]);
  return enabled ? <canvas ref={ref} className="winter-dust" aria-hidden="true" /> : null;
}
