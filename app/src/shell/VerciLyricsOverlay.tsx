import { typingTimeline } from './lyricTyping';
import './LyricStages.css';
import { DispatchIntro } from './DispatchIntro';
import { useUi } from '@/state/ui';
import { useVisualPause } from './useVisualPause';
import { lyricIndex } from '@/lyrics/lyricIndex';
import { DispatchLyrics, dispatchCues } from './DispatchLyrics';
import { ChatLyrics } from './ChatLyrics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { displayWords, endMs as lyricEndMs, type LyricLine } from '@/lyrics/model';
import { adjustedLyricsSeekTargetSec, adjustedLyricsPositionMs, useLyricsSettings } from '@/lyrics/settings';
import { useLyrics } from '@/lyrics/useLyrics';
import { getAudioOutputDelaySec, getLyricsPlayhead, usePlayer } from '@/state/player';
import { FALLBACK_PALETTE, useAlbumPalette, type AlbumPalette } from './albumPalette';
import { extraLinks, nextStar, type SkyPoint } from './celestialTrail';

export type VerciLyricStyle = 'classic' | 'cinema' | 'code' | 'chat' | 'dispatch' | 'celestial';

interface ActiveSlice {
  index: number;
  prev: LyricLine | null;
  current: LyricLine | null;
  next: LyricLine | null;
  positionMs: number;
}

function sliceAt(lines: readonly LyricLine[], positionMs: number): ActiveSlice {
  const idx = lyricIndex(lines, positionMs);
  const current = idx >= 0 && lines[idx]!.text.trim() ? lines[idx]! : null;
  const prev = idx > 0 ? lines[idx - 1]! : null;
  let next: LyricLine | null = null;
  for (let i = idx + 1; i < lines.length; i++) {
    if (lines[i]!.text.trim()) { next = lines[i]!; break; }
  }
  return { index: idx, prev, current, next, positionMs };
}

interface TrailNode extends SkyPoint {
  id: string;
  text: string;
  bornAt: number;
  durationMs: number;
  links: number[];
  emphasis: boolean;
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, alpha: number, color = "#fff") {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.quadraticCurveTo(0, 0, 0, r);
  ctx.quadraticCurveTo(0, 0, -r, 0);
  ctx.quadraticCurveTo(0, 0, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function CelestialStage({ hidden, trackKey, currentId, text, duration, emphasis }: {
  hidden: boolean;
  trackKey: string;
  currentId: string;
  text: string;
  duration: number;
  emphasis: boolean;
}) {
  const artworkUrl = usePlayer((s) => s.nowPlaying?.artworkUrl ?? null);
  const albumPalette = useAlbumPalette(artworkUrl, true);
  const paletteRef = useRef<AlbumPalette>(FALLBACK_PALETTE);
  paletteRef.current = albumPalette;

  // Single reusable offscreen canvas for glowing active word (zero GC churn on fast lyrics!)
  const wordCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null; w: number; h: number } | null>(null);
  // Reusable halo sprite so the 60fps loop never allocates createRadialGradient per frame
  const haloCacheRef = useRef<{ color: string; canvas: HTMLCanvasElement } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stage] = useState<{
    trackKey: string;
    nodes: TrailNode[];
    dust: { x: number; y: number; r: number; o: number; vy: number; phase: number }[];
  }>(() => ({
    trackKey: '',
    nodes: [],
    dust: Array.from({ length: 42 }, (_, i) => {
      const sx = Math.sin((i + 1) * 127.1) * 43758.5453;
      const sy = Math.sin((i + 1) * 311.7) * 43758.5453;
      const sr = Math.sin((i + 1) * 74.7) * 43758.5453;
      return {
        x: sx - Math.floor(sx),
        y: sy - Math.floor(sy),
        r: 0.8 + (sr - Math.floor(sr)) * 1.2,
        o: 0.08 + ((((sx + sy) % 1) + 1) % 1) * 0.22,
        vy: 0.003 + (sr - Math.floor(sr)) * 0.006,
        phase: (sx + sr) * 6.28,
      };
    }),
  }));

  useEffect(() => {
    const st = stage;
    if (st.trackKey !== trackKey) {
      st.trackKey = trackKey;
      st.nodes = [];
    }
    if (!text) return;
    if (st.nodes.at(-1)?.id === currentId) return;
    const aspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
    const point = nextStar(st.nodes, aspect);
    st.nodes.push({
      ...point, id: currentId, text, emphasis, bornAt: performance.now(),
      durationMs: Math.min(205, Math.max(70, duration * .46)),
      links: extraLinks(st.nodes, point, aspect),
    });
    if (st.nodes.length > 11) st.nodes.shift();
  }, [stage, trackKey, currentId, text, duration, emphasis]);

  useEffect(() => {
    if (hidden) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let lastTs = performance.now();

    const resize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Cap DPR to 1.0 on 1080p+ displays to slash GPU fillrate by 2.25x & stop random stutter
      const dpr = w * h > 1_500_000 ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const st = stage;
      const pal = paletteRef.current;
      const pRgb = `${pal.primaryRgb[0]},${pal.primaryRgb[1]},${pal.primaryRgb[2]}`;

      ctx.clearRect(0, 0, w, h);

      // 1. Pre-allocated drifting dust particles (zero allocations per frame)
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < st.dust.length; i++) {
        const s = st.dust[i]!;
        s.y -= s.vy * dt;
        if (s.y < -0.02) s.y = 1.02;
        const twinkle = 0.72 + 0.28 * Math.sin(now * 0.0015 + s.phase);
        ctx.globalAlpha = s.o * twinkle;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const nodes = st.nodes;
      if (!nodes.length) {
        raf = requestAnimationFrame(render);
        return;
      }

      const headIdx = nodes.length - 1;
      const head = nodes[headIdx]!;
      const drawT = easeInOutCubic((now - head.bornAt) / head.durationMs);
      const prev = nodes[headIdx - 1] ?? head;
      const tipPxX = (prev.x + (head.x - prev.x) * drawT) * w;
      const tipPxY = (prev.y + (head.y - prev.y) * drawT) * h;
      const elapsed = Math.max(0, now - head.bornAt);
      const unit = Math.max(.65, Math.min(1.45, Math.min(w / 1440, h / 810)));
      // Build/reuse a single radial halo sprite whenever album color changes (0 gradient allocs/frame!)
      let halo = haloCacheRef.current;
      if (!halo || halo.color !== pal.primaryHex) {
        const hc = halo?.canvas ?? document.createElement('canvas');
        hc.width = 96;
        hc.height = 96;
        const hctx = hc.getContext('2d');
        if (hctx) {
          hctx.clearRect(0, 0, 96, 96);
          const hg = hctx.createRadialGradient(48, 48, 0, 48, 48, 48);
          hg.addColorStop(0, `rgba(${pRgb}, 0.48)`);
          hg.addColorStop(0.45, `rgba(${pRgb}, 0.16)`);
          hg.addColorStop(1, `rgba(${pRgb}, 0)`);
          hctx.fillStyle = hg;
          hctx.fillRect(0, 0, 96, 96);
        }
        halo = { color: pal.primaryHex, canvas: hc };
        haloCacheRef.current = halo;
      }

      ctx.lineCap = 'round';
      // A single continuous path with a few lighter threads to nearby words.
      for (let i = 1; i <= headIdx; i++) {
        const node = nodes[i]!;
        const live = i === headIdx;
        const x = live ? tipPxX : node.x * w;
        const y = live ? tipPxY : node.y * h;
        const age = headIdx - i + drawT;
        const opacity = Math.max(0, 1 - age / 10);
        for (let j = -1; j < node.links.length; j++) {
          const from = nodes[i - (j < 0 ? 1 : node.links[j]!)];
          if (!from) continue;
          ctx.beginPath();
          ctx.moveTo(from.x * w, from.y * h);
          ctx.lineTo(x, y);
          const beam = live && j === -1;
          if (beam) {
            ctx.strokeStyle = pal.primaryHex;
            ctx.globalAlpha = .14;
            ctx.lineWidth = 5 * unit;
            ctx.stroke();
          }
          ctx.globalAlpha = beam ? .9 : opacity * (j < 0 ? .54 : .29) * (live ? drawT : 1);
          ctx.strokeStyle = beam ? pal.primaryHex : '#fff';
          ctx.lineWidth = (beam ? 1.9 : j < 0 ? 1.2 : .92) * unit;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `550 ${Math.max(13, Math.round(19 * unit))}px 'wavr SF Pro Display', 'Segoe UI', sans-serif`;
      for (let i = 0; i < headIdx; i++) {
        const node = nodes[i]!;
        const age = headIdx - i - 1 + drawT;
        const nx = node.x * w;
        const ny = node.y * h;
        const opacity = Math.max(0, 1 - age / 10);
        drawSparkle(ctx, nx, ny, 5.3 * unit, opacity);
        const labelAlpha = Math.max(0, 1 - age / 6);
        if (!labelAlpha || Math.hypot(nx - tipPxX, ny - tipPxY) < 32 * unit) continue;
        const labelY = ny + (node.above ? -1 : 1) * 25 * unit;
        ctx.globalAlpha = labelAlpha * .68;
        ctx.fillStyle = '#06060a';
        ctx.fillText(node.text, nx, labelY + 1.5, w * .22);
        ctx.globalAlpha = labelAlpha;
        ctx.fillStyle = '#fff';
        ctx.fillText(node.text, nx, labelY, w * .22);
      }
      ctx.globalAlpha = 1;
      const pulse = 1 + .045 * Math.sin(now * .004);
      const arrival = easeOutCubic((elapsed - head.durationMs * .5) / 440);
      const radius = unit * (17 + 13 * arrival) * pulse;
      const bloom = unit * (48 + 17 * (1 - arrival));
      ctx.drawImage(halo.canvas, tipPxX - bloom, tipPxY - bloom, bloom * 2, bloom * 2);
      ctx.save();
      ctx.translate(tipPxX, tipPxY);
      ctx.globalAlpha = .24 + .55 * (1 - arrival);
      ctx.strokeStyle = pal.primaryHex;
      ctx.lineWidth = 1.2 * unit;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-radius * 1.3, 0);
      ctx.lineTo(radius * 1.3, 0);
      ctx.moveTo(0, -radius * 1.3);
      ctx.lineTo(0, radius * 1.3);
      ctx.stroke();
      drawSparkle(ctx, 0, 0, 13 * unit * pulse, 1, pal.primaryHex);
      drawSparkle(ctx, 0, 0, 6 * unit, 1);
      ctx.restore();

      // Longer phrase endings swell gently once the star lands.
      const wordT = easeOutCubic(elapsed / head.durationMs);
      const fontSize = Math.round(Math.max(30, Math.min(62, w * .038, h * .068)));
      const cacheKey = `${head.id}|${head.text}|${fontSize}|${pal.primaryHex}`;
      let wc = wordCacheRef.current;
      if (!wc || wc.key !== cacheKey) {
        // Pre-allocate once at generous size so off.width NEVER reallocates mid-song!
        const off = wc?.canvas ?? document.createElement('canvas');
        if (off.width < 640) off.width = 640;
        if (off.height < 140) off.height = 140;
        const octx = wc?.ctx ?? off.getContext('2d');
        if (octx) {
          const pad = 28;
          const fontStr = `700 ${fontSize}px 'wavr SF Pro Display', 'SF Pro Display', 'DM Sans', sans-serif`;
          octx.clearRect(0, 0, off.width, off.height);
          octx.font = fontStr;
          if ('letterSpacing' in octx) octx.letterSpacing = '-0.025em';
          const tw = Math.ceil(octx.measureText(head.text).width);
          const cw = Math.min(off.width, Math.max(1, tw + pad * 2));
          const ch = Math.min(off.height, Math.max(1, fontSize + pad * 2));
          octx.textAlign = 'center';
          octx.textBaseline = 'top';
          octx.shadowColor = 'rgba(0,0,0,.92)';
          octx.shadowBlur = 10;
          octx.shadowOffsetY = 4;
          octx.fillStyle = '#ffffff';
          octx.fillText(head.text, cw / 2, pad, cw - 2 * pad);
          octx.shadowOffsetY = 0;
          octx.shadowColor = pal.primaryHex;
          octx.shadowBlur = 5;
          octx.globalAlpha = .46;
          octx.fillStyle = pal.primaryHex;
          octx.fillText(head.text, cw / 2, pad, cw - 2 * pad);
          octx.globalAlpha = 1;
          octx.shadowBlur = 0;
          wc = { key: cacheKey, canvas: off, ctx: octx, w: cw, h: ch };
          wordCacheRef.current = wc;
        }
      }

      if (wc) {
        const swell = head.emphasis ? 1 + .38 * arrival : 1;
        const scale = Math.min((.65 + .35 * wordT) * swell, (w - 16) / wc.w);
        const width = wc.w * scale;
        const height = wc.h * scale;
        const left = Math.max(8, Math.min(w - width - 8, tipPxX - width / 2));
        const top = tipPxY + (head.above ? -1 : 1) * (radius + 9 * unit + fontSize * scale / 2) - height / 2;
        ctx.globalAlpha = .32 + .68 * wordT;
        ctx.drawImage(wc.canvas, 0, 0, wc.w, wc.h, left, Math.max(0, Math.min(h - height, top)), width, height);
        ctx.globalAlpha = 1;
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [stage, hidden]);

  const [ready, setReady] = useState(false);

  // Wait briefly for display fonts before revealing the canvas.
  useEffect(() => {
    let cancelled = false;
    let revealTimer = 0;
    let deadline = 0;
    setReady(false);
    const start = performance.now();

    const finish = () => {
      if (cancelled) return;
      const elapsed = performance.now() - start;
      const wait = Math.max(0, 260 - elapsed);
      window.clearTimeout(deadline);
      revealTimer = window.setTimeout(() => {
        if (!cancelled) setReady(true);
      }, wait);
    };

    const tasks: Promise<unknown>[] = [];
    if (document.fonts && typeof document.fonts.load === 'function') {
      tasks.push(document.fonts.load("700 42px 'wavr SF Pro Display'").catch(() => {}));
      tasks.push(document.fonts.load("500 14px 'wavr SF Pro Display'").catch(() => {}));
    }

    // Hard 450ms cap so Celestial always opens fast
    const timeout = new Promise<void>((r) => { deadline = window.setTimeout(r, 450); });
    void Promise.race([Promise.all(tasks), timeout]).then(finish);

    return () => {
      cancelled = true;
      window.clearTimeout(deadline);
      window.clearTimeout(revealTimer);
    };
  }, [trackKey]);

  return (
    <>
      {!ready && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-10 flex flex-col items-center justify-center gap-3 pointer-events-none select-none transition-opacity duration-250"
        >
          <span className="relative flex size-10 items-center justify-center">
            <span className="absolute inset-0 rounded-full border border-white/25 border-t-white/90 animate-spin" />
            <span className="size-2 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]" />
          </span>
          <span className="text-[11px] font-medium tracking-[0.06em] text-white/55 uppercase">
            Preparing
          </span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        className={`fixed inset-0 z-10 pointer-events-none select-none transition-opacity duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          ready && text ? 'opacity-100' : 'opacity-0'
        }`}
        aria-hidden="true"
      />
    </>
  );
}

/**
 * Verci / Novastarr inspired kinetic animated lyrics overlay.
 * Visible 75ms sampler re-renders only when the active line, word, or character changes.
 */
export function VerciLyricsOverlay({
  style,
  paused,
}: {
  style: Exclude<VerciLyricStyle, 'classic'>;
  paused?: boolean;
}) {
  const hidden = useVisualPause();
  const { data, isLoading } = useLyrics();
  const offsetMs = useLyricsSettings((s) => s.offsetMs);
  const seek = usePlayer((s) => s.seek);
  const trackKey = usePlayer((s) => s.nowPlaying?.videoId ?? '');
  const running = usePlayer(s => style === 'dispatch' && s.status === 'playing');
  const minimal = useUi(s => s.motionMode === 'minimal');
  const artist = usePlayer((s) => s.nowPlaying?.artist ?? '');
  const cover = usePlayer((s) => s.nowPlaying?.artworkUrl ?? null);
  const lines = useMemo(() => {
    if (!data?.synced) return [];
    return style === 'dispatch' ? dispatchCues(data.lines) : data.lines;
  }, [data, style]);
  const firstSungIdx = useMemo(() => lines.findIndex((l) => l.text.trim()), [lines]);
  const firstLyricMs = firstSungIdx >= 0 ? lines[firstSungIdx]!.timeMs : 0;
  const [posMs, setPosMs] = useState(0);
  // Keep just the active line's derived word timings, shared by sampling and rendering.
  const wordsFor = useMemo(() => {
    let previous: LyricLine | null = null;
    let words: ReturnType<typeof displayWords> = [];
    return (slice: ActiveSlice) => {
      if (slice.current !== previous) {
        previous = slice.current;
        words = previous ? displayWords(previous, slice.next?.timeMs ?? null) : [];
      }
      return words;
    };
  }, [lines]);

  const typedEnd = useMemo(() => {
    let previous: LyricLine | null = null;
    let read = (_ms: number) => 0;
    return (slice: ActiveSlice) => {
      const l = slice.current;
      if (!l) return 0;
      if (l !== previous) {
        previous = l;
        read = typingTimeline(l.text.trim(), wordsFor(slice), l.timeMs,
          slice.next?.timeMs ?? Math.max(lyricEndMs(l), l.timeMs + 2600));
      }
      return read(slice.positionMs);
    };
  }, [wordsFor]);

  useEffect(() => {
    if (!lines.length || paused || hidden) return;
    let lastKey = '';
    let lastMs = -1;
    const sample = () => {
      const ph = getLyricsPlayhead();
      const audibleSec = Math.max(0, (ph?.sec ?? 0) - getAudioOutputDelaySec());
      const ms = adjustedLyricsPositionMs(Math.round(audibleSec * 1000), offsetMs);
      if (ms === lastMs) return;
      lastMs = ms;
      const s = sliceAt(lines, ms);
      let key: string;
      if (style === 'chat') {
        key = String(s.index);
      } else if (style === 'code') {
        key = `${s.index}:${typedEnd(s)}`;
      } else if (style === 'dispatch' && firstSungIdx >= 0 && s.index < firstSungIdx && firstLyricMs >= 3000) {
        const startMs = firstLyricMs <= 3400 ? 0 : firstLyricMs - 2600;
        key = ms >= startMs ? 'intro:brand' : 'intro:wait';
      } else {
        const words = wordsFor(s);
        let wIdx = -1;
        for (let i = 0; i < words.length; i++) {
          if (ms >= words[i]!.startMs) wIdx = i;
        }
        if (style === 'cinema' && wIdx === words.length - 1 && wIdx >= 0 && ms >= words[wIdx]!.endMs) wIdx++;
        key = `${s.index}:${wIdx}`;
      }
      if (key !== lastKey) {
        lastKey = key;
        setPosMs(ms);
      }
    };
    sample();
    const timer = window.setInterval(sample, style === 'dispatch' || style === 'code' ? 40 : 75);
    return () => window.clearInterval(timer);
  }, [lines, firstSungIdx, firstLyricMs, offsetMs, paused, style, wordsFor, typedEnd, hidden]);

  const slice = useMemo(() => sliceAt(lines, posMs), [lines, posMs]);
  const brandIntro = useMemo(() => {
    if (style !== 'dispatch' || isLoading || !data?.synced || firstSungIdx < 0 || firstLyricMs < 3000) return null;
    const startMs = firstLyricMs <= 3400 ? 0 : firstLyricMs - 2600;
    return { startMs, endMs: firstLyricMs };
  }, [style, isLoading, data?.synced, firstSungIdx, firstLyricMs]);

  if (style === 'dispatch' && (isLoading || !slice.current?.text.trim())) {
    if (brandIntro && slice.index < firstSungIdx && posMs >= brandIntro.startMs) {
      return (
        <DispatchLyrics
          key={trackKey}
          lines={lines}
          index={slice.index}
          artist={artist}
          cover={cover}
          positionMs={posMs}
          seek={seek}
          brandIntro={brandIntro}
          minimal={minimal}
        />
      );
    }
    return <DispatchIntro cover={cover} running={running && !hidden && !paused} minimal={minimal} />;
  }

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-white/45 type-body">
        Loading lyrics…
      </div>
    );
  }
  if (!data?.synced || !lines.length) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center text-white/45 type-body">
        Synced lyrics unavailable for this track
      </div>
    );
  }

  if (style === 'dispatch') {
    return (
      <DispatchLyrics
        key={trackKey}
        lines={lines}
        index={slice.index}
        artist={artist}
        cover={cover}
        positionMs={posMs}
        seek={seek}
        brandIntro={brandIntro}
        minimal={minimal}
      />
    );
  }
  if (style === 'chat') {
    return <ChatLyrics key={trackKey} lines={lines} index={slice.index} seek={seek} />;
  }
  const currentText = slice.current?.text.trim() || '♪';
  const words = wordsFor(slice);
  const jump = (l: LyricLine) => seek(adjustedLyricsSeekTargetSec(l.timeMs, offsetMs));

  if (style === 'code') {
    const end = minimal ? currentText.length : typedEnd(slice);
    const row = (l: LyricLine | null, i: number, current = false) => {
      if (!l?.text.trim()) return null;
      const text = l.text.trim();
      return (
        <button type="button" key={i} className="code-row" aria-current={current || undefined}
          aria-label={text} onClick={() => jump(l)}>
          <small aria-hidden="true">{String(i + 1).padStart(2, '0')}</small>
          <span dir="auto">{current ? <>
            <b aria-hidden="true">&gt; </b>{text.slice(0, end)}<i aria-hidden="true" />
            <em aria-hidden="true">{text.slice(end)}</em>
          </> : <><b aria-hidden="true">// </b>{text}</>}</span>
        </button>
      );
    };
    return <div className="lyric-stage"><div className="code-reel">
      {row(slice.prev, slice.index - 1)}
      {slice.current ? row(slice.current, slice.index, true) :
        <div className="code-row" aria-current="true"><small>...</small><span><b>&gt; </b><i /></span></div>}
      {slice.next && row(slice.next, lines.indexOf(slice.next, slice.index + 1))}
    </div></div>;
  }

  if (style === 'celestial') {
    let index = -1;
    for (let i = 0; i < words.length; i++) {
      if (words[i]!.startMs <= slice.positionMs) index = i;
    }
    const word = words[index];
    const duration = word ? (words[index + 1]?.startMs ?? word.endMs) - word.startMs : 0;
    return <CelestialStage hidden={hidden} key={trackKey} trackKey={trackKey} currentId={`${slice.index}:${index}`}
      text={word?.text ?? ''} duration={duration} emphasis={duration >= 560 || index === words.length - 1} />;
  }

  const { prev, current, next } = slice;
  return (
    <div className="lyric-stage">
      <div className="cinema-reel">
        {prev?.text.trim() ? <button className="cinema-context" type="button" dir="auto"
          onClick={() => jump(prev)}>{prev.text}</button> : <div className="cinema-context" />}
        <button type="button" key={slice.index} className="cinema-line" dir="auto"
          data-long={currentText.length > 58 || undefined} disabled={!current}
          aria-label={currentText} onClick={() => current && jump(current)}>
          {words.length ? words.map((w, i) => {
            const sung = posMs >= w.startMs;
            const now = sung && posMs < (words[i + 1]?.startMs ?? w.endMs);
            return <span key={i} data-sung={sung || undefined} data-now={now || undefined}
              style={{ marginInlineEnd: i === words.length - 1 ? 0 : '.23em' }}>{w.text}</span>;
          }) : currentText}
        </button>
        {next ? <button className="cinema-context" type="button" dir="auto"
          onClick={() => jump(next)}>{next.text}</button> : <div className="cinema-context" />}
      </div>
    </div>
  );
}
