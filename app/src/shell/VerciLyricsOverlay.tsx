import { useEffect, useMemo, useRef, useState } from 'react';
import { displayWords, endMs as lyricEndMs, type LyricLine } from '@/lyrics/model';
import { adjustedLyricsPositionMs, useLyricsSettings } from '@/lyrics/settings';
import { useLyrics } from '@/lyrics/useLyrics';
import { getAudioOutputDelaySec, getLyricsPlayhead, usePlayer } from '@/state/player';
import { FALLBACK_PALETTE, useAlbumPalette, type AlbumPalette } from './albumPalette';
import { CELESTIAL_PATTERNS, getPatternDot } from './celestialPatterns';

export type VerciLyricStyle = 'classic' | 'cinema' | 'code' | 'aurora' | 'chat' | 'celestial';

interface ActiveSlice {
  index: number;
  prev: LyricLine | null;
  current: LyricLine | null;
  next: LyricLine | null;
  upcoming: LyricLine | null;
  positionMs: number;
  progress: number;
}

function sliceAt(lines: readonly LyricLine[], positionMs: number): ActiveSlice {
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.timeMs <= positionMs) idx = i;
    else break;
  }
  const current = idx >= 0 && lines[idx]!.text.trim() ? lines[idx]! : null;
  const prev = idx > 0 ? lines[idx - 1]! : null;
  const next = lines.slice(idx + 1).find((l) => l.text.trim()) ?? null;
  const nextIdx = next ? lines.indexOf(next) : -1;
  const upcoming = nextIdx >= 0 ? (lines.slice(nextIdx + 1).find((l) => l.text.trim()) ?? null) : null;

  let progress = 0;
  if (current) {
    const end = next?.timeMs ?? Math.max(lyricEndMs(current), current.timeMs + 2800);
    const span = Math.max(1, end - current.timeMs);
    progress = Math.min(1, Math.max(0, (positionMs - current.timeMs) / span));
  }
  return { index: idx, prev, current, next, upcoming, positionMs, progress };
}

interface TrailNode {
  id: string;
  shapeId: number;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  fromX: number;
  fromY: number;
  text: string;
  bornAt: number;
  durationMs: number;
  /** Set when pushed out of active trail so it fades out smoothly instead of popping */
  exitingAt: number | null;
  /** Pre-computed nearby neighbor IDs so the 60fps loop never runs O(n²) hypot checks */
  links: string[];
}

const MAX_CONSTELLATION_NODES = 10;
const EXIT_FADE_MS = 1100;

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function drawSparkle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#ffffff';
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

/** Organic normal star-chart placement across the open screen (between special shapes). */
function normalStarPoint(lineIndex: number, wordIndex: number, totalWords: number): { x: number; y: number } {
  const n = Math.max(1, totalWords);
  const sA = Math.sin((lineIndex + 1) * 57.3 + (wordIndex + 1) * 31.7) * 43758.5453;
  const sB = Math.sin((lineIndex + 1) * 91.9 + (wordIndex + 1) * 63.1) * 43758.5453;
  const rA = sA - Math.floor(sA);
  const rB = sB - Math.floor(sB);
  const progress = n === 1 ? 0.5 : wordIndex / (n - 1);
  const dir = lineIndex % 2 === 0 ? progress : 1 - progress;
  const x = Math.max(0.14, Math.min(0.86, 0.16 + dir * 0.68 + (rA - 0.5) * 0.12));
  const wave = wordIndex % 2 === 0 ? -0.11 : 0.12;
  const y = Math.max(0.28, Math.min(0.72, 0.5 + wave + (rB - 0.5) * 0.15));
  return { x, y };
}

interface CelestialKeepout {
  left: number;
  right: number;
  top: number;
  bottom: number;
  hasWings: boolean;
}

function readCelestialKeepout(): CelestialKeepout {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const el = document.querySelector<HTMLElement>('[data-celestial-keepout]');
  const padX = Math.min(48, w * 0.036);
  const padY = Math.min(34, h * 0.042);
  let left = 0.33;
  let right = 0.67;
  let top = 0.1;
  let bottom = 0.88;
  if (el) {
    const r = el.getBoundingClientRect();
    if (r.width > 40 && r.height > 40) {
      left = Math.max(0.05, (r.left - padX) / w);
      right = Math.min(0.95, (r.right + padX) / w);
      top = Math.max(0.08, (r.top - padY) / h);
      bottom = Math.min(0.94, (r.bottom + padY) / h);
    }
  }
  return { left, right, top, bottom, hasWings: left >= 0.19 && 1 - right >= 0.19 };
}

/** Map a normalized constellation point [0.14..0.86] x [0.20..0.80] into an open left or right sky wing. */
function mapPointToWing(
  pt: { x: number; y: number },
  wing: 'left' | 'right',
  keepout: CelestialKeepout,
): { x: number; y: number } {
  if (!keepout.hasWings) {
    return { x: pt.x, y: Math.max(0.14, Math.min(0.82, pt.y)) };
  }
  const u = Math.max(0, Math.min(1, (pt.x - 0.14) / 0.72));
  const v = Math.max(0, Math.min(1, (pt.y - 0.2) / 0.6));
  const minX = wing === 'left' ? 0.07 : Math.min(0.88, keepout.right + 0.025);
  const maxX = wing === 'left' ? Math.max(0.12, keepout.left - 0.025) : 0.93;
  return {
    x: minX + u * (maxX - minX),
    y: 0.18 + v * 0.6,
  };
}

/** True when a straight line segment passes through the center album-cover/controls keep-out box. */
function segmentCrossesKeepout(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  k: CelestialKeepout,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  let t0 = 0;
  let t1 = 1;
  const checks: [number, number][] = [
    [-dx, ax - k.left],
    [dx, k.right - ax],
    [-dy, ay - k.top],
    [dy, k.bottom - ay],
  ];
  for (let i = 0; i < checks.length; i++) {
    const [p, q] = checks[i]!;
    if (Math.abs(p) < 1e-6) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

/**
 * Reference-matched Celestial Star-Chart engine (60fps HiDPI Canvas, zero shadowBlur):
 * - Runs normal organic star-chart flow by default
 * - Periodically picks a random shape from the 11 dot-to-dot constellations,
 *   draws it seamlessly, then returns to normal flow (unbroken line + cross-links)
 */
function CelestialStage({
  trackKey,
  lineIndex,
  tokens,
  activeIdx,
}: {
  trackKey: string;
  lineIndex: number;
  tokens: { text: string; active: boolean }[];
  activeIdx: number;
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
  const stateRef = useRef<{
    trackKey: string;
    lastId: string;
    mode: 'normal' | 'shape';
    pattern: number;
    wing: 'left' | 'right';
    modeStepsLeft: number;
    shapeStep: number;
    tipX: number;
    tipY: number;
    nodes: TrailNode[];
    dust: { x: number; y: number; r: number; o: number; vy: number; phase: number }[];
  }>({
    trackKey: '',
    lastId: '',
    mode: 'normal',
    pattern: 0,
    wing: 'right',
    modeStepsLeft: 8,
    shapeStep: 0,
    tipX: 0.8,
    tipY: 0.45,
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
  });

  const safeTokens = tokens.length ? tokens : [{ text: '♪', active: true }];
  const focusIdx = Math.max(0, Math.min(safeTokens.length - 1, activeIdx >= 0 ? activeIdx : 0));
  const currentText = safeTokens[focusIdx]!.text;
  const currentId = `${lineIndex}:${focusIdx}`;

  useEffect(() => {
    const st = stateRef.current;
    const now = performance.now();

    if (st.trackKey !== trackKey) {
      st.trackKey = trackKey;
      st.nodes = [];
      st.lastId = '';
      st.mode = 'normal';
      st.pattern = 0;
      st.wing = 'right';
      st.shapeStep = 0;
      st.modeStepsLeft = 8 + Math.floor(Math.random() * 6);
    }

    if (st.lastId === currentId) return;
    st.lastId = currentId;

    const keepout = readCelestialKeepout();
    let pt: { x: number; y: number };
    const currentShapeId = st.mode === 'shape' ? st.pattern + 1 : 0;

    if (st.mode === 'shape') {
      const patternId = CELESTIAL_PATTERNS[st.pattern % CELESTIAL_PATTERNS.length]!;
      const sp = getPatternDot(patternId, st.shapeStep, now / 1000);
      pt = mapPointToWing(sp, st.wing, keepout);
      st.shapeStep += 1;
      if (st.shapeStep >= sp.pointsInShape) {
        // Done tracing this random shape — smoothly go back to normal flow on the opposite sky wing
        st.mode = 'normal';
        st.shapeStep = 0;
        st.wing = st.wing === 'left' ? 'right' : 'left';
        st.modeStepsLeft = 9 + Math.floor(Math.random() * 7);
      }
    } else {
      // Keep each line flowing cleanly on one open sky wing so lines never slice across the cover.
      const lineWing: 'left' | 'right' = lineIndex % 2 === 0 ? 'right' : 'left';
      const rawPt = normalStarPoint(lineIndex, focusIdx, safeTokens.length);
      pt = mapPointToWing(rawPt, lineWing, keepout);
      st.wing = lineWing;
      st.modeStepsLeft -= 1;
      if (st.modeStepsLeft <= 0) {
        // Pick a random different shape for the next stretch
        const nextIdx = (st.pattern + 1 + Math.floor(Math.random() * (CELESTIAL_PATTERNS.length - 1))) % CELESTIAL_PATTERNS.length;
        st.pattern = nextIdx;
        st.mode = 'shape';
        st.shapeStep = 0;
        st.wing = st.wing === 'left' ? 'right' : 'left';
      }
    }

    const prev = st.nodes[st.nodes.length - 1] ?? null;

    // Restart smoothly on the new wing instead of dragging the beam straight across the album cover.
    const crossesCover =
      prev !== null && keepout.hasWings && segmentCrossesKeepout(st.tipX, st.tipY, pt.x, pt.y, keepout);
    const fromX = prev && !crossesCover ? st.tipX : pt.x;
    const fromY = prev && !crossesCover ? st.tipY : pt.y;
    const dist = Math.hypot(pt.x - fromX, pt.y - fromY);
    const durationMs = crossesCover ? 260 : Math.max(360, Math.min(680, dist * 1350));

    // Pre-compute nearby cross-link targets ONCE on word arrival (O(1) lookup at 60fps!)
    const links: string[] = [];
    for (let i = Math.max(0, st.nodes.length - 7); i < st.nodes.length - 1; i++) {
      const other = st.nodes[i]!;
      if (
        Math.hypot(pt.x - other.x, pt.y - other.y) < 0.27 &&
        !(keepout.hasWings && segmentCrossesKeepout(pt.x, pt.y, other.x, other.y, keepout))
      ) {
        links.push(other.id);
        if (links.length >= 3) break;
      }
    }

    st.nodes.push({
      id: currentId,
      shapeId: currentShapeId,
      x: pt.x,
      y: pt.y,
      fromX,
      fromY,
      text: currentText,
      bornAt: now,
      durationMs,
      exitingAt: null,
      links,
    });
    // Mark oldest nodes as exiting so they smoothly dissolve instead of vanishing abruptly
    let activeCount = 0;
    for (let i = st.nodes.length - 1; i >= 0; i--) {
      const n = st.nodes[i]!;
      if (n.exitingAt === null) {
        activeCount += 1;
        if (activeCount > MAX_CONSTELLATION_NODES) n.exitingAt = now;
      }
    }
  }, [trackKey, currentId, currentText, lineIndex, focusIdx, safeTokens.length]);

  useEffect(() => {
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
      if (document.hidden) {
        raf = requestAnimationFrame(render);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const st = stateRef.current;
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
      // Prune nodes whose smooth fade-out has finished
      for (let i = nodes.length - 1; i >= 0; i--) {
        const ex = nodes[i]!.exitingAt;
        if (ex !== null && now - ex >= EXIT_FADE_MS) nodes.splice(i, 1);
      }
      if (!nodes.length) {
        raf = requestAnimationFrame(render);
        return;
      }

      const headIdx = nodes.length - 1;
      const head = nodes[headIdx]!;
      const drawT = easeInOutCubic((now - head.bornAt) / head.durationMs);
      const curX = head.fromX + (head.x - head.fromX) * drawT;
      const curY = head.fromY + (head.y - head.fromY) * drawT;
      // Compute real-time velocity for crisp directional motion blur trail
      const prevTipPxX = st.tipX * w;
      const prevTipPxY = st.tipY * h;
      const tipPxX = curX * w;
      const tipPxY = curY * h;
      const velX = tipPxX - prevTipPxX;
      const velY = tipPxY - prevTipPxY;
      const speed = Math.hypot(velX, velY);
      st.tipX = curX;
      st.tipY = curY;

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

      // 2. Batched unbroken sequential line + pre-computed cross-links with smooth exit fade
      const keepout = readCelestialKeepout();
      const exitAlphaOf = (n: TrailNode) => {
        if (n.exitingAt === null) return 1;
        const t = Math.min(1, Math.max(0, (now - n.exitingAt) / EXIT_FADE_MS));
        return 1 - easeInOutCubic(t);
      };

      ctx.lineCap = 'round';
      for (let i = 0; i < headIdx - 1; i++) {
        const a = nodes[i]!;
        const b = nodes[i + 1]!;
        if (keepout.hasWings && segmentCrossesKeepout(a.x, a.y, b.x, b.y, keepout)) continue;
        const ex = Math.min(exitAlphaOf(a), exitAlphaOf(b));
        if (ex <= 0.01) continue;
        ctx.strokeStyle = `rgba(255,255,255,${(0.42 * ex).toFixed(3)})`;
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h - (1 - exitAlphaOf(a)) * 14);
        ctx.lineTo(b.x * w, b.y * h - (1 - exitAlphaOf(b)) * 14);
        ctx.stroke();
      }

      // Cross-link lines dissolving smoothly alongside their dots
      for (let i = 1; i <= headIdx; i++) {
        const node = nodes[i]!;
        if (!node.links.length) continue;
        const exB = exitAlphaOf(node);
        if (exB <= 0.01) continue;
        const bNormX = i === headIdx ? curX : node.x;
        const bNormY = i === headIdx ? curY : node.y;
        const bx = bNormX * w;
        const by = bNormY * h - (1 - exB) * 14;
        for (let k = 0; k < node.links.length; k++) {
          const lid = node.links[k]!;
          for (let m = 0; m < i; m++) {
            const other = nodes[m]!;
            if (other.id === lid) {
              if (keepout.hasWings && segmentCrossesKeepout(other.x, other.y, bNormX, bNormY, keepout)) break;
              const exA = exitAlphaOf(other);
              const ex = Math.min(exA, exB);
              if (ex <= 0.01) break;
              ctx.strokeStyle = `rgba(255,255,255,${(0.22 * ex).toFixed(3)})`;
              ctx.lineWidth = 0.85;
              ctx.beginPath();
              ctx.moveTo(other.x * w, other.y * h - (1 - exA) * 14);
              ctx.lineTo(bx, by);
              ctx.stroke();
              break;
            }
          }
        }
      }

      // Active glowing layered beam to gliding reticle (zero shadowBlur lag!)
      if (headIdx > 0) {
        const prev = nodes[headIdx - 1]!;
        const beamCrosses = keepout.hasWings && segmentCrossesKeepout(prev.x, prev.y, curX, curY, keepout);
        if (!beamCrosses) {
          const px = prev.x * w;
          const py = prev.y * h;
          ctx.strokeStyle = `rgba(${pRgb}, 0.16)`;
          ctx.lineWidth = 7.5;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(tipPxX, tipPxY);
          ctx.stroke();

          ctx.strokeStyle = `rgba(${pRgb}, 0.38)`;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(tipPxX, tipPxY);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255,255,255,0.94)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(tipPxX, tipPxY);
          ctx.stroke();
        }
      }

      // 3. Tiny crisp white star dots with subtle halo on recent nodes
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const labelFont = `500 ${Math.round(Math.max(12, Math.min(14, w * 0.01)))}px 'wavr SF Pro Display', 'SF Pro Display', 'DM Sans', sans-serif`;
      for (let i = 0; i < headIdx; i++) {
        const node = nodes[i]!;
        const age = headIdx - i;
        const shapeDim = node.shapeId === head.shapeId ? 1 : 0.34;
        const exitFactor = exitAlphaOf(node);
        const alpha = Math.max(0.18, 0.92 - age * 0.075) * shapeDim * exitFactor;
        const nx = node.x * w;
        const ny = node.y * h - (1 - exitFactor) * 14;
        const dotScale = 0.35 + 0.65 * exitFactor;

        if (age <= 3 && exitFactor > 0.2) {
          ctx.globalAlpha = alpha * 0.72;
          ctx.drawImage(halo.canvas, nx - 16 * dotScale, ny - 16 * dotScale, 32 * dotScale, 32 * dotScale);
          ctx.globalAlpha = 1;
        }

        drawSparkle(ctx, nx, ny, 3.8 * dotScale, alpha);

        ctx.font = labelFont;
        ctx.fillStyle = `rgba(0,0,0,${(alpha * 0.45).toFixed(3)})`;
        ctx.fillText(node.text, nx, ny + 9.5);
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.fillText(node.text, nx, ny + 8.5);
      }

      const reticleR = Math.round(Math.max(21, Math.min(27, w * 0.02)));
      const tSec = now * 0.001;
      const pulse = 1 + Math.sin(tSec * 2.6) * 0.05;

      // Directional motion blur echoes trailing smoothly behind the moving reticle
      if (speed > 1.2) {
        const clampedLen = Math.min(48, speed * 2.2);
        const dirX = velX / speed;
        const dirY = velY / speed;
        for (let g = 4; g >= 1; g--) {
          const frac = g / 4;
          const gx = tipPxX - dirX * clampedLen * frac;
          const gy = tipPxY - dirY * clampedLen * frac;
          const gAlpha = (1 - frac) * 0.34;
          ctx.save();
          ctx.translate(gx, gy);
          ctx.strokeStyle = `rgba(${pRgb}, ${(gAlpha * 0.8).toFixed(3)})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.arc(0, 0, reticleR * (0.94 - frac * 0.14), 0, Math.PI * 2);
          ctx.stroke();
          drawSparkle(ctx, 0, 0, (9.2 - frac * 2.6) * pulse, gAlpha * 1.1);
          ctx.restore();
        }
        // Silky velocity streak tail
        ctx.strokeStyle = `rgba(${pRgb}, 0.24)`;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tipPxX - dirX * clampedLen * 1.15, tipPxY - dirY * clampedLen * 1.15);
        ctx.lineTo(tipPxX, tipPxY);
        ctx.stroke();
      }

      // 4. Sleek rotating orbital reticle (segmented counter-rotating arcs + tapered ticks + dual sparkle)
      ctx.save();
      ctx.translate(tipPxX, tipPxY);

      // Soft ambient starlight bloom (reused cached sprite — zero allocations!)
      ctx.drawImage(halo.canvas, -reticleR * 2, -reticleR * 2, reticleR * 4, reticleR * 4);

      // Outer counter-rotating broken orbital arcs
      ctx.save();
      ctx.rotate(tSec * 0.55);
      ctx.strokeStyle = `rgba(${pRgb}, 0.72)`;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, reticleR * pulse, -0.55, 1.05);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, reticleR * pulse, Math.PI - 0.55, Math.PI + 1.05);
      ctx.stroke();
      ctx.restore();

      // Delicate inner counter-rotating thin ring arcs
      ctx.save();
      ctx.rotate(-tSec * 0.85);
      ctx.strokeStyle = 'rgba(255,255,255,0.62)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, reticleR * 0.72, 0.2, 1.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, reticleR * 0.72, Math.PI + 0.2, Math.PI + 1.35);
      ctx.stroke();
      ctx.restore();

      // 4 crisp tapered diamond tick-marks floating outside the reticle (no harsh center cross!)
      const tickIn = reticleR * pulse + 4;
      const tickOut = reticleR * pulse + 10;
      ctx.strokeStyle = 'rgba(255,255,255,0.82)';
      ctx.lineWidth = 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -tickOut); ctx.lineTo(0, -tickIn);
      ctx.moveTo(0, tickIn); ctx.lineTo(0, tickOut);
      ctx.moveTo(-tickOut, 0); ctx.lineTo(-tickIn, 0);
      ctx.moveTo(tickIn, 0); ctx.lineTo(tickOut, 0);
      ctx.stroke();

      // Dual-layered gleaming center star (primary 4-point + tiny 45° secondary glint)
      ctx.save();
      ctx.rotate(Math.PI / 4);
      drawSparkle(ctx, 0, 0, 5.2, 0.55);
      ctx.restore();
      drawSparkle(ctx, 0, 0, 9.8 * pulse, 1);
      ctx.restore();

      // 5. Active word with cached pixel-perfect letter-only glow (0ms blur per frame!)
      const wordT = easeOutCubic((now - head.bornAt) / 380);
      const wingPx = keepout.hasWings
        ? (curX < 0.5 ? keepout.left * w : (1 - keepout.right) * w)
        : w;
      const maxWingFont = keepout.hasWings ? Math.max(26, Math.min(48, wingPx * 0.145)) : 54;
      const fontSize = Math.round(Math.max(26, Math.min(maxWingFont, w * 0.036)));
      const textY = Math.min(h - fontSize - 38, tipPxY + reticleR + 12 + (1 - wordT) * 7);
      const wordPad = Math.min(110, Math.max(76, wingPx * 0.28));
      const clampedX = keepout.hasWings
        ? curX < 0.5
          ? Math.max(wordPad, Math.min(keepout.left * w - 56, tipPxX))
          : Math.max(keepout.right * w + 56, Math.min(w - wordPad, tipPxX))
        : Math.max(100, Math.min(w - 100, tipPxX));
      const cacheKey = `${head.id}|${fontSize}|${pal.primaryHex}`;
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
          // Fast zero-shadowBlur layered letter glow (eliminates pause->resume 18ms stalls!)
          octx.globalAlpha = 0.18;
          octx.fillStyle = pal.primaryHex;
          octx.fillText(head.text, cw / 2 - 2, pad);
          octx.fillText(head.text, cw / 2 + 2, pad);
          octx.fillText(head.text, cw / 2, pad - 2);
          octx.fillText(head.text, cw / 2, pad + 2);
          octx.globalAlpha = 0.28;
          octx.fillText(head.text, cw / 2 - 1, pad);
          octx.fillText(head.text, cw / 2 + 1, pad);
          octx.globalAlpha = 1;
          octx.fillStyle = pal.primaryHex;
          octx.fillText(head.text, cw / 2, pad);
          octx.globalAlpha = 0.42;
          octx.fillStyle = '#ffffff';
          octx.fillText(head.text, cw / 2, pad);
          octx.globalAlpha = 1;
          wc = { key: cacheKey, canvas: off, ctx: octx, w: cw, h: ch };
          wordCacheRef.current = wc;
        }
      }

      if (wc) {
        // Soft optical unblur ghost echo converging on arrival
        if (wordT < 0.99) {
          const spread = (1 - wordT) * 5;
          ctx.globalAlpha = (1 - wordT) * 0.28;
          ctx.drawImage(wc.canvas, 0, 0, wc.w, wc.h, clampedX - wc.w / 2 - spread, textY - 28, wc.w, wc.h);
          ctx.drawImage(wc.canvas, 0, 0, wc.w, wc.h, clampedX - wc.w / 2 + spread, textY - 28, wc.w, wc.h);
        }
        ctx.globalAlpha = wordT;
        ctx.drawImage(wc.canvas, 0, 0, wc.w, wc.h, clampedX - wc.w / 2, textY - 28, wc.w, wc.h);
        ctx.globalAlpha = 1;
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const [ready, setReady] = useState(false);

  // Fast pre-warm on track switch / Celestial mount: load display font + halo sprite
  // + first 2 lines before fading smoothly in so the first words never stutter.
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    const start = performance.now();

    const finish = () => {
      if (cancelled) return;
      const elapsed = performance.now() - start;
      const wait = Math.max(0, 260 - elapsed);
      window.setTimeout(() => {
        if (!cancelled) setReady(true);
      }, wait);
    };

    const tasks: Promise<unknown>[] = [];
    if (document.fonts && typeof document.fonts.load === 'function') {
      tasks.push(document.fonts.load("700 42px 'wavr SF Pro Display'").catch(() => {}));
      tasks.push(document.fonts.load("500 14px 'wavr SF Pro Display'").catch(() => {}));
    }

    // Hard 450ms cap so Celestial always opens fast
    const timeout = new Promise<void>((r) => window.setTimeout(r, 450));
    void Promise.race([Promise.all(tasks), timeout]).then(finish);

    return () => {
      cancelled = true;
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
          ready ? 'opacity-100' : 'opacity-0'
        }`}
        aria-hidden="true"
      />
    </>
  );
}

/**
 * Verci / Novastarr inspired kinetic animated lyrics overlay.
 * Smart 45ms sampler re-renders only when the active line, word, or character changes.
 */
export function VerciLyricsOverlay({
  style,
  paused,
}: {
  style: Exclude<VerciLyricStyle, 'classic'>;
  paused?: boolean;
}) {
  const { data, isLoading } = useLyrics();
  const offsetMs = useLyricsSettings((s) => s.offsetMs);
  const seek = usePlayer((s) => s.seek);
  const trackKey = usePlayer((s) => s.nowPlaying?.videoId ?? '');
  const lines = useMemo(() => (data?.synced ? data.lines : []), [data]);
  const [posMs, setPosMs] = useState(0);
  const lastKeyRef = useRef('');

  useEffect(() => {
    if (!lines.length || paused) return;
    lastKeyRef.current = '';
    const sample = () => {
      const ph = getLyricsPlayhead();
      const audibleSec = Math.max(0, (ph?.sec ?? 0) - getAudioOutputDelaySec());
      const ms = adjustedLyricsPositionMs(Math.round(audibleSec * 1000), offsetMs);
      const s = sliceAt(lines, ms);
      let key: string;
      if (style === 'code') {
        const len = s.current?.text.trim().length ?? 0;
        const chars = Math.max(1, Math.round(len * Math.min(1, s.progress * 1.35 + 0.08)));
        key = `${s.index}:${chars}`;
      } else {
        const words = s.current ? displayWords(s.current, s.next?.timeMs ?? null) : [];
        let wIdx = -1;
        for (let i = 0; i < words.length; i++) {
          if (ms >= words[i]!.startMs) wIdx = i;
        }
        key = `${s.index}:${wIdx}`;
      }
      if (key !== lastKeyRef.current) {
        lastKeyRef.current = key;
        setPosMs(ms);
      }
    };
    sample();
    const id = window.setInterval(sample, 75);
    return () => window.clearInterval(id);
  }, [lines, offsetMs, paused, style]);

  const slice = useMemo(() => sliceAt(lines, posMs), [lines, posMs]);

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

  const currentText = slice.current?.text.trim() || '♪';
  const words = slice.current ? displayWords(slice.current, slice.next?.timeMs ?? null) : [];
  const maskClass = '[mask-image:linear-gradient(180deg,transparent_0%,#000_12%,#000_88%,transparent_100%)]';

  if (style === 'code') {
    const chars = Math.max(1, Math.round(currentText.length * Math.min(1, slice.progress * 1.35 + 0.08)));
    const typed = currentText.slice(0, chars);
    return (
      <div className={`flex h-full flex-col justify-center gap-5 px-2 font-mono select-none ${maskClass}`}>
        {slice.prev?.text.trim() && (
          <div className="truncate text-[13.5px] text-white/24 transition-opacity duration-300">
            <span className="mr-2.5 text-white/18">{String(Math.max(1, slice.index)).padStart(2, '0')}</span>
            {slice.prev.text}
          </div>
        )}
        <div
          key={slice.index}
          className="animate-[verci-code-in_240ms_cubic-bezier(0.22,1,0.36,1)_both] text-[clamp(22px,2.8vw,34px)] leading-[1.36] font-semibold tracking-[-0.02em] text-white"
        >
          <span className="mr-3 text-[15px] font-normal text-white/36">›</span>
          <span>{typed}</span>
          <span className="ml-1 inline-block h-[1.02em] w-[2.5px] translate-y-[0.14em] animate-pulse rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)]" />
        </div>
        {slice.next && (
          <button
            type="button"
            onClick={() => seek(Math.max(0, slice.next!.timeMs / 1000))}
            className="cursor-pointer truncate text-left text-[14.5px] text-white/36 transition-colors duration-200 hover:text-white/68"
          >
            <span className="mr-2.5 text-white/20">//</span>
            {slice.next.text}
          </button>
        )}
      </div>
    );
  }

  if (style === 'celestial') {
    const tokens = words.length
      ? words.map((w) => ({ text: w.text, active: slice.positionMs >= w.startMs }))
      : currentText
          .split(/\s+/)
          .filter(Boolean)
          .map((text, i, all) => ({
            text,
            active: slice.progress * all.length >= i - 0.08,
          }));
    let activeIdx = -1;
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i]!.active) activeIdx = i;
    }
    return <CelestialStage trackKey={trackKey} lineIndex={slice.index} tokens={tokens} activeIdx={activeIdx} />;
  }

  if (style === 'chat') {
    const tokens = words.length
      ? words.map((w) => ({ text: w.text, active: slice.positionMs >= w.startMs }))
      : currentText
          .split(/\s+/)
          .filter(Boolean)
          .map((text, i, all) => ({
            text,
            active: slice.progress * all.length >= i - 0.15,
          }));
    return (
      <div className={`flex h-full flex-col justify-center gap-3.5 px-2 select-none ${maskClass}`}>
        {slice.prev?.text.trim() && (
          <div className="max-w-[82%] self-start rounded-[20px] rounded-bl-[6px] bg-white/[0.08] px-4 py-2.5 text-[15px] leading-snug text-white/46 backdrop-blur-xl transition-opacity duration-300">
            {slice.prev.text}
          </div>
        )}
        <div
          key={slice.index}
          className="animate-[verci-chat-in_280ms_cubic-bezier(0.22,1,0.36,1)_both] max-w-[88%] self-end rounded-[22px] rounded-br-[6px] bg-white/94 px-5 py-3.5 text-[clamp(17px,2.1vw,24px)] leading-[1.32] font-semibold tracking-[-0.015em] text-[#09090b] shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
        >
          {tokens.map((tok, i) => (
            <span
              key={`${slice.index}-${i}`}
              className={`mr-[0.26em] inline-block transition-[opacity,filter,transform] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                tok.active
                  ? 'translate-y-0 scale-100 opacity-100 blur-0'
                  : 'translate-y-[2px] scale-[0.97] opacity-18 blur-[3.5px]'
              }`}
            >
              {tok.text}
            </span>
          ))}
        </div>
        {slice.next && (
          <button
            type="button"
            onClick={() => seek(Math.max(0, slice.next!.timeMs / 1000))}
            className="max-w-[78%] cursor-pointer self-start rounded-[20px] rounded-bl-[6px] bg-white/[0.06] px-4 py-2 text-left text-[14.5px] leading-snug text-white/34 transition-colors duration-200 hover:bg-white/[0.1] hover:text-white/65"
          >
            {slice.next.text}
          </button>
        )}
      </div>
    );
  }

  if (style === 'aurora') {
    return (
      <div className={`flex h-full flex-col justify-center gap-6 px-2 select-none ${maskClass}`}>
        {slice.prev?.text.trim() && (
          <div className="text-[clamp(16px,1.9vw,22px)] leading-snug font-medium text-white/24 transition-opacity duration-500">
            {slice.prev.text}
          </div>
        )}
        <div
          key={slice.index}
          className="animate-[verci-aurora-in_380ms_cubic-bezier(0.22,1,0.36,1)_both] text-[clamp(26px,3.6vw,44px)] leading-[1.2] font-bold tracking-[0.01em] text-white drop-shadow-[0_0_22px_rgba(255,255,255,0.28)]"
        >
          {words.length ? (
            words.map((w, i) => {
              const active = slice.positionMs >= w.startMs;
              return (
                <span
                  key={`${w.startMs}-${i}`}
                  className={`inline-block mr-[0.26em] transition-[opacity,transform] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active ? 'opacity-100 translate-y-[-1px]' : 'opacity-38 translate-y-0'
                  }`}
                >
                  {w.text}
                </span>
              );
            })
          ) : (
            currentText
          )}
        </div>
        {slice.next && (
          <button
            type="button"
            onClick={() => seek(Math.max(0, slice.next!.timeMs / 1000))}
            className="cursor-pointer text-left text-[clamp(16px,2vw,24px)] leading-snug font-medium text-white/36 transition-[opacity,color] duration-300 hover:text-white/72"
          >
            {slice.next.text}
          </button>
        )}
      </div>
    );
  }

  // Default: 'cinema'
  return (
    <div className={`flex h-full flex-col justify-center gap-5 px-2 select-none ${maskClass}`}>
      {slice.prev?.text.trim() && (
        <button
          type="button"
          onClick={() => seek(Math.max(0, slice.prev!.timeMs / 1000))}
          className="cursor-pointer text-left text-[clamp(15px,1.8vw,21px)] leading-snug font-medium text-white/24 transition-colors duration-300 hover:text-white/58"
        >
          {slice.prev.text}
        </button>
      )}
      <div
        key={slice.index}
        className="animate-[verci-cinema-in_340ms_cubic-bezier(0.22,1,0.36,1)_both] text-[clamp(28px,4vw,48px)] leading-[1.16] font-extrabold tracking-[-0.03em] text-white"
      >
        {words.length ? (
          words.map((w, i) => {
            const sung = slice.positionMs >= w.startMs;
            return (
              <span
                key={`${w.startMs}-${i}`}
                className={`inline-block mr-[0.24em] transition-opacity duration-200 ${
                  sung ? 'opacity-100' : 'opacity-36'
                }`}
              >
                {w.text}
              </span>
            );
          })
        ) : (
          currentText
        )}
      </div>
      {slice.next && (
        <button
          type="button"
          onClick={() => seek(Math.max(0, slice.next!.timeMs / 1000))}
          className="cursor-pointer text-left text-[clamp(18px,2.2vw,26px)] leading-snug font-semibold text-white/38 transition-colors duration-250 hover:text-white/75"
        >
          {slice.next.text}
        </button>
      )}
      {slice.upcoming && (
        <div className="text-[clamp(14px,1.6vw,18px)] leading-snug font-medium text-white/18">
          {slice.upcoming.text}
        </div>
      )}
    </div>
  );
}
