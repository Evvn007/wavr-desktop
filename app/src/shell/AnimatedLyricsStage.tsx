import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { GlowPalette } from '@/lib/artworkGlowPalette';
import { iconForWord } from '@/lyrics/keywordIcons';
import { displayWords, isGap, type LyricLine, type LyricWord } from '@/lyrics/model';
import {
  fontById,
  useLyricsVisualSettings,
  type LyricVisualStyle,
} from '@/lyrics/visualSettings';
import './AnimatedLyricsStage.css';

export interface AnimatedLyricsStageProps {
  lines: LyricLine[];
  positionMs: number;
  playing: boolean;
  palette: GlowPalette;
  title: string;
  artist: string;
  artworkUrl: string | null;
  onSeekMs: (timeMs: number) => void;
  onBeat?: (seed: number) => void;
  /** Compact mode slightly reduces padding when paired beside artwork. */
  compact?: boolean;
}

interface ResolvedLine {
  line: LyricLine;
  index: number;
  words: LyricWord[];
  endMs: number;
}

function resolveLines(lines: LyricLine[]): ResolvedLine[] {
  return lines.map((line, index) => {
    const next = lines[index + 1];
    const words = isGap(line) ? [] : displayWords(line, next?.timeMs ?? null);
    const endMs =
      line.sungUntilMs ??
      words[words.length - 1]?.endMs ??
      next?.timeMs ??
      line.timeMs + 4000;
    return { line, index, words, endMs };
  });
}

function activeLineIndex(resolved: ResolvedLine[], positionMs: number): number {
  let active = -1;
  for (let i = 0; i < resolved.length; i++) {
    if (resolved[i]!.line.timeMs <= positionMs) active = i;
    else break;
  }
  return active;
}

function activeWordIndex(words: LyricWord[], positionMs: number): number {
  if (!words.length) return -1;
  let active = -1;
  for (let i = 0; i < words.length; i++) {
    if (words[i]!.startMs <= positionMs) active = i;
    else break;
  }
  return active;
}

function colorForWord(
  wordIdx: number,
  lineIdx: number,
  palette: GlowPalette,
  matchAlbumColor: boolean,
  multiColor: boolean,
  lyricTextColor: string,
  highlightColor: string,
): string {
  if (multiColor && matchAlbumColor) {
    return palette.stops[(wordIdx + lineIdx) % palette.stops.length]!;
  }
  if (matchAlbumColor) return palette.primary;
  return highlightColor || lyricTextColor;
}

function hexAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(255,255,255,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Deterministic pseudo-random helper for Constellation, Branches, Web & Map layouts. */
function hash01(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Interactive Canvas2D dot-field for Magnetic Record & Magnetic Rose. */
function MagneticCanvas({
  mode,
  palette,
  playing,
  energy,
}: {
  mode: 'record' | 'rose';
  palette: GlowPalette;
  playing: boolean;
  energy: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({ x: -9999, y: -9999, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top, active: true };
    };
    const onLeave = () => {
      pointerRef.current.active = false;
    };
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);

    // Pre-generate dot anchors (record concentric vinyl rings vs rose phyllotaxis petals).
    const count = mode === 'record' ? 420 : 380;
    const dots = Array.from({ length: count }, (_, i) => {
      const t = i / count;
      if (mode === 'record') {
        const ring = Math.floor(t * 11) + 1;
        const angle = (i * 2.39996) % (Math.PI * 2);
        const radius = 0.14 + ring * 0.036;
        return { angle, radius, colorIdx: ring % 4, size: 1.4 + (ring % 3) * 0.55, ox: 0, oy: 0 };
      }
      // Rose polar curve r = cos(k * theta) layered with soft phyllotaxis spread.
      const theta = i * 2.39996;
      const petal = Math.abs(Math.cos(2.5 * theta));
      const radius = 0.06 + (0.14 + 0.34 * petal) * Math.sqrt(t);
      return { angle: theta, radius, colorIdx: i % 4, size: 1.6 + petal * 1.6, ox: 0, oy: 0 };
    });

    let raf = 0;
    const t0 = performance.now();
    const render = (now: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const span = Math.min(w, h) * 0.88;
      const elapsed = (now - t0) / 1000;
      const speed = playing ? (mode === 'record' ? 0.34 : 0.16) : 0.04;
      const rot = elapsed * speed;
      const pulse = playing ? 1 + 0.045 * Math.sin(elapsed * 3.8) + energy * 0.06 : 1;

      const ptr = pointerRef.current;
      for (const dot of dots) {
        const sway = mode === 'rose' ? 0.06 * Math.sin(elapsed * 1.1 + dot.radius * 4) : 0;
        const a = dot.angle + rot + sway;
        const r = dot.radius * span * pulse;
        const bx = cx + Math.cos(a) * r;
        const by = cy + Math.sin(a) * r;

        let tx = 0;
        let ty = 0;
        if (ptr.active) {
          const dx = bx - ptr.x;
          const dy = by - ptr.y;
          const d = Math.hypot(dx, dy);
          if (d < 130 && d > 0.1) {
            const push = (1 - d / 130) * 42;
            tx = (dx / d) * push;
            ty = (dy / d) * push;
          }
        }
        dot.ox += (tx - dot.ox) * 0.14;
        dot.oy += (ty - dot.oy) * 0.14;

        ctx.beginPath();
        ctx.fillStyle = palette.stops[dot.colorIdx]!;
        ctx.globalAlpha = 0.28 + (dot.size / 3.4) * 0.42;
        ctx.arc(bx + dot.ox, by + dot.oy, dot.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, [mode, palette, playing, energy]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-auto absolute inset-0 h-full w-full opacity-85"
      aria-hidden="true"
    />
  );
}

/** Multi-color glowing word renderer shared across Kinetic, Broadcast, Classic & Scene styles. */
function GlowingWords({
  words,
  activeWord,
  lineIdx,
  isCurrentLine,
  isPastLine,
  palette,
  matchAlbumColor,
  multiColor,
  lyricTextColor,
  highlightColor,
  secondaryColor,
  withIcons = false,
  pillActive = false,
  tiltedPill = false,
  codeMode = false,
}: {
  words: LyricWord[];
  activeWord: number;
  lineIdx: number;
  isCurrentLine: boolean;
  isPastLine: boolean;
  palette: GlowPalette;
  matchAlbumColor: boolean;
  multiColor: boolean;
  lyricTextColor: string;
  highlightColor: string;
  secondaryColor: string;
  withIcons?: boolean;
  pillActive?: boolean;
  tiltedPill?: boolean;
  codeMode?: boolean;
}) {
  return (
    <>
      {words.map((w, j) => {
        const isCurrent = isCurrentLine && j === activeWord;
        const isSung = isPastLine || (isCurrentLine && j < activeWord);
        const wordColor = colorForWord(
          j,
          lineIdx,
          palette,
          matchAlbumColor,
          multiColor,
          lyricTextColor,
          highlightColor,
        );
        const activeColor = multiColor && matchAlbumColor ? wordColor : matchAlbumColor ? palette.primary : highlightColor;
        const icon = withIcons ? iconForWord(w.text) : null;

        const style: CSSProperties = isCurrent
          ? {
              color: pillActive ? '#0c0d12' : '#ffffff',
              background: pillActive
                ? `linear-gradient(120deg, ${activeColor}, ${palette.spark})`
                : undefined,
              padding: pillActive ? '0.04em 0.28em' : undefined,
              borderRadius: pillActive ? '0.32em' : undefined,
              boxShadow: pillActive
                ? `0 0 26px ${hexAlpha(activeColor, 0.72)}, 0 4px 16px rgba(0,0,0,0.28)`
                : undefined,
              textShadow: pillActive
                ? 'none'
                : `0 0 12px ${hexAlpha(activeColor, 0.95)}, 0 0 28px ${hexAlpha(activeColor, 0.65)}, 0 0 48px ${hexAlpha(palette.spark, 0.38)}`,
              transform: tiltedPill ? 'scale(1.09) rotate(-2deg)' : undefined,
              opacity: 1,
            }
          : isSung
            ? {
                color: multiColor && matchAlbumColor ? wordColor : lyricTextColor,
                textShadow: isCurrentLine
                  ? `0 0 14px ${hexAlpha(wordColor, 0.42)}`
                  : undefined,
                opacity: isCurrentLine ? 0.96 : 0.78,
              }
            : {
                color: codeMode ? hexAlpha(wordColor, 0.56) : secondaryColor,
                opacity: isCurrentLine ? 0.42 : 0.34,
              };

        return (
          <span
            key={`${j}-${w.startMs}`}
            className={`wls-word${isCurrent ? ' wls-word-active' : ''}`}
            style={style}
          >
            {icon && (
              <span
                className="mr-1 inline-block align-baseline text-[0.86em] transition-transform duration-300"
                style={{ transform: isCurrent ? 'scale(1.22)' : 'scale(0.95)', opacity: isSung || isCurrent ? 1 : 0.52 }}
              >
                {icon}
              </span>
            )}
            {w.text}
          </span>
        );
      })}
    </>
  );
}

export function AnimatedLyricsStage({
  lines,
  positionMs,
  playing,
  palette,
  title,
  artist,
  artworkUrl,
  onSeekMs,
  onBeat,
  compact = false,
}: AnimatedLyricsStageProps) {
  const styleId = useLyricsVisualSettings((s) => s.style);
  const fontId = useLyricsVisualSettings((s) => s.font);
  const textSize = useLyricsVisualSettings((s) => s.textSize);
  const autoSync = useLyricsVisualSettings((s) => s.autoSync);
  const matchAlbumColor = useLyricsVisualSettings((s) => s.matchAlbumColor);
  const multiColor = useLyricsVisualSettings((s) => s.multiColorLyrics);
  const lyricTextColor = useLyricsVisualSettings((s) => s.lyricTextColor);
  const highlightColor = useLyricsVisualSettings((s) => s.highlightColor);
  const secondaryColor = useLyricsVisualSettings((s) => s.secondaryColor);
  const camera3d = useLyricsVisualSettings((s) => s.camera3d);

  const font = fontById(fontId);
  const resolved = useMemo(() => resolveLines(lines), [lines]);
  const activeIdx = useMemo(() => activeLineIndex(resolved, positionMs), [resolved, positionMs]);
  const current = activeIdx >= 0 ? resolved[activeIdx]! : null;
  const wordIdx = current ? activeWordIndex(current.words, positionMs) : -1;

  const lastBeatKey = useRef('');
  const [beatEnergy, setBeatEnergy] = useState(0);

  useEffect(() => {
    const key = `${activeIdx}:${wordIdx}`;
    if (key !== lastBeatKey.current && activeIdx >= 0) {
      lastBeatKey.current = key;
      onBeat?.(activeIdx * 100 + Math.max(0, wordIdx));
      setBeatEnergy(1);
    }
  }, [activeIdx, wordIdx, onBeat]);

  useEffect(() => {
    if (beatEnergy <= 0.02) return;
    const t = setTimeout(() => setBeatEnergy((e) => e * 0.55), 80);
    return () => clearTimeout(t);
  }, [beatEnergy]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  useEffect(() => {
    if (!autoSync || activeIdx < 0) return;
    const el = lineRefs.current.get(activeIdx);
    const scroller = scrollRef.current;
    if (!el || !scroller) return;
    const targetTop = el.offsetTop - scroller.clientHeight * 0.34 + el.clientHeight * 0.5;
    scroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  }, [activeIdx, autoSync, styleId]);

  const scale = textSize / 100;
  const accent = matchAlbumColor ? palette.primary : highlightColor;
  const baseFontStyle: CSSProperties = {
    fontFamily: font.family,
    letterSpacing: font.letterSpacing,
    fontWeight: font.weight,
  };

  const renderWords = (r: ResolvedLine, opts: Partial<{ withIcons: boolean; pillActive: boolean; tiltedPill: boolean; codeMode: boolean }> = {}) => {
    const isCurrent = r.index === activeIdx;
    const isPast = r.index < activeIdx;
    if (isGap(r.line)) {
      return (
        <span className="inline-flex items-center gap-2 opacity-65">
          {[0, 1, 2].map((d) => (
            <span
              key={d}
              className="inline-block size-2.5 rounded-full"
              style={{
                background: palette.stops[d]!,
                boxShadow: `0 0 12px ${palette.stops[d]!}`,
                opacity: isCurrent ? 0.95 : 0.35,
              }}
            />
          ))}
        </span>
      );
    }
    if (!r.words.length) {
      return (
        <span
          style={{
            color: isCurrent ? (multiColor && matchAlbumColor ? palette.primary : lyricTextColor) : secondaryColor,
            textShadow: isCurrent ? `0 0 22px ${hexAlpha(accent, 0.72)}` : undefined,
            opacity: isCurrent ? 1 : isPast ? 0.72 : 0.36,
          }}
        >
          {r.line.text}
        </span>
      );
    }
    return (
      <GlowingWords
        words={r.words}
        activeWord={isCurrent ? wordIdx : -1}
        lineIdx={r.index}
        isCurrentLine={isCurrent}
        isPastLine={isPast}
        palette={palette}
        matchAlbumColor={matchAlbumColor}
        multiColor={multiColor}
        lyricTextColor={lyricTextColor}
        highlightColor={highlightColor}
        secondaryColor={secondaryColor}
        {...opts}
      />
    );
  };

  const renderStyle = (style: LyricVisualStyle) => {
    if (!resolved.length) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <p className="text-xl font-semibold text-white/90">No lyrics available</p>
          <p className="mt-1 text-sm text-white/60">Try another provider from the source pill above.</p>
        </div>
      );
    }

    // ---- 1. CLASSIC (Spacious full-screen flow, zero black box) ----
    if (style === 'classic') {
      const fs = Math.round((compact ? 30 : 40) * scale);
      return (
        <div ref={scrollRef} className="wls-scroll flex flex-col gap-5 text-left">
          {resolved.map((r) => {
            const dist = Math.abs(r.index - activeIdx);
            const isCurrent = r.index === activeIdx;
            return (
              <button
                key={r.index}
                ref={(node) => {
                  if (node) lineRefs.current.set(r.index, node);
                  else lineRefs.current.delete(r.index);
                }}
                type="button"
                onClick={() => onSeekMs(r.line.timeMs)}
                className="w-full cursor-pointer text-left transition-all duration-300 hover:opacity-100"
                style={{
                  ...baseFontStyle,
                  fontSize: `${isCurrent ? fs * 1.12 : fs}px`,
                  lineHeight: 1.24,
                  opacity: activeIdx < 0 ? 0.72 : isCurrent ? 1 : Math.max(0.24, 0.76 - dist * 0.14),
                  filter: !isCurrent && dist >= 3 ? `blur(${Math.min(3, (dist - 2) * 0.7)}px)` : 'none',
                }}
              >
                {renderWords(r)}
              </button>
            );
          })}
        </div>
      );
    }

    // ---- 2. BROADCAST (Frosted live pill + active word pill) ----
    if (style === 'broadcast') {
      const show = current ?? resolved[0]!;
      const next = resolved[(activeIdx >= 0 ? activeIdx : 0) + 1];
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="wls-broadcast-badge">
            <span className="wls-broadcast-dot" style={{ background: accent, boxShadow: `0 0 10px ${accent}` }} />
            Broadcast · {title}
          </div>
          <button
            key={show.index}
            type="button"
            onClick={() => onSeekMs(show.line.timeMs)}
            className="wls-line-enter max-w-4xl cursor-pointer"
            style={{ ...baseFontStyle, fontSize: `${Math.round((compact ? 38 : 54) * scale)}px`, lineHeight: 1.22 }}
          >
            {renderWords(show, { pillActive: true })}
          </button>
          {next && !isGap(next.line) && (
            <button
              type="button"
              onClick={() => onSeekMs(next.line.timeMs)}
              className="max-w-3xl cursor-pointer opacity-48 transition-opacity hover:opacity-80"
              style={{ ...baseFontStyle, fontSize: `${Math.round((compact ? 22 : 28) * scale)}px`, color: secondaryColor }}
            >
              {next.line.text}
            </button>
          )}
        </div>
      );
    }

    // ---- 3. KINETIC GLOW (Giant spotlight word halo) ----
    if (style === 'kinetic-glow') {
      const show = current ?? resolved[0]!;
      const prev = activeIdx > 0 ? resolved[activeIdx - 1] : null;
      const next = resolved[(activeIdx >= 0 ? activeIdx : 0) + 1];
      return (
        <div className="relative flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
          <div
            className="pointer-events-none absolute size-[420px] rounded-full blur-[95px] transition-all duration-500"
            style={{
              background: `radial-gradient(circle, ${hexAlpha(palette.stops[Math.max(0, wordIdx) % 4]!, 0.42)}, transparent 70%)`,
              transform: `scale(${1 + beatEnergy * 0.16})`,
            }}
          />
          {prev && !isGap(prev.line) && (
            <p className="relative max-w-3xl opacity-34 blur-[0.8px]" style={{ ...baseFontStyle, fontSize: `${Math.round(24 * scale)}px`, color: secondaryColor }}>
              {prev.line.text}
            </p>
          )}
          <button
            key={show.index}
            type="button"
            onClick={() => onSeekMs(show.line.timeMs)}
            className="wls-line-enter relative max-w-5xl cursor-pointer"
            style={{ ...baseFontStyle, fontSize: `${Math.round((compact ? 42 : 60) * scale)}px`, lineHeight: 1.18 }}
          >
            {renderWords(show)}
          </button>
          {next && !isGap(next.line) && (
            <p className="relative max-w-3xl opacity-38" style={{ ...baseFontStyle, fontSize: `${Math.round(24 * scale)}px`, color: secondaryColor }}>
              {next.line.text}
            </p>
          )}
        </div>
      );
    }

    // ---- 4. SHIP (3D drifting wall of words) ----
    if (style === 'ship') {
      const start = Math.max(0, activeIdx - 2);
      const slice = resolved.slice(start, start + 6);
      return (
        <div className="wls-ship-stage flex flex-1 items-center justify-center px-6">
          <div className="wls-ship-wall flex max-w-4xl flex-col gap-5 text-center">
            {slice.map((r) => {
              const isCurrent = r.index === activeIdx;
              const dist = Math.abs(r.index - activeIdx);
              return (
                <button
                  key={r.index}
                  type="button"
                  onClick={() => onSeekMs(r.line.timeMs)}
                  className="cursor-pointer transition-all duration-500"
                  style={{
                    ...baseFontStyle,
                    fontSize: `${Math.round((isCurrent ? 48 : 30) * scale)}px`,
                    opacity: isCurrent ? 1 : Math.max(0.2, 0.68 - dist * 0.16),
                    transform: `translateZ(${isCurrent ? 60 : -dist * 35}px)`,
                  }}
                >
                  {renderWords(r)}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    // ---- 5 & 7. FISHEYE / FISHEYE VISUAL (Tight 3-word lens bulge stack) ----
    if (style === 'fisheye' || style === 'fisheye-visual') {
      const withIcons = style === 'fisheye-visual';
      const show = current ?? resolved[0]!;
      const words = show.words.length
        ? show.words
        : show.line.text.split(/\s+/).filter(Boolean).map((t) => ({ startMs: show.line.timeMs, endMs: show.endMs, text: t, syllables: [] }));
      const center = Math.max(0, wordIdx);
      const tri = [
        { idx: center - 1, w: words[center - 1] },
        { idx: center, w: words[center] },
        { idx: center + 1, w: words[center + 1] },
      ];
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          {tri.map((entry, slot) => {
            if (!entry.w) return <div key={slot} className="h-10" />;
            const isCenter = slot === 1;
            const c = colorForWord(entry.idx, show.index, palette, matchAlbumColor, multiColor, lyricTextColor, highlightColor);
            const icon = withIcons ? iconForWord(entry.w.text) : null;
            return (
              <div
                key={`${show.index}-${entry.idx}`}
                className={`transition-all duration-250${isCenter && withIcons ? ' wls-fisheye-tilt' : ''}`}
                style={{
                  ...baseFontStyle,
                  fontSize: `${Math.round((isCenter ? (compact ? 58 : 82) : (compact ? 30 : 40)) * scale)}px`,
                  lineHeight: 1.04,
                  color: isCenter ? (withIcons ? '#0b0c10' : '#ffffff') : secondaryColor,
                  background: isCenter && withIcons ? `linear-gradient(125deg, #fff, ${c})` : undefined,
                  padding: isCenter && withIcons ? '0.06em 0.34em' : undefined,
                  borderRadius: isCenter && withIcons ? '0.26em' : undefined,
                  boxShadow: isCenter && withIcons ? `0 0 42px ${hexAlpha(c, 0.7)}` : undefined,
                  textShadow: isCenter && !withIcons ? `0 0 28px ${hexAlpha(c, 0.92)}, 0 0 60px ${hexAlpha(palette.spark, 0.55)}` : undefined,
                  opacity: isCenter ? 1 : 0.42,
                  transform: isCenter ? 'scale(1.06)' : `scale(0.84) perspective(500px) rotateX(${slot === 0 ? 18 : -18}deg)`,
                  filter: isCenter ? 'none' : 'blur(1px)',
                }}
              >
                {icon && <span className="mr-2">{icon}</span>}
                {entry.w.text}
              </div>
            );
          })}
        </div>
      );
    }

    // ---- 6. VISUAL (Centered bold stack with inline keyword icons) ----
    if (style === 'visual') {
      const start = Math.max(0, activeIdx - 1);
      const slice = resolved.slice(start, start + 4);
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
          {slice.map((r) => {
            const isCurrent = r.index === activeIdx;
            return (
              <button
                key={r.index}
                type="button"
                onClick={() => onSeekMs(r.line.timeMs)}
                className="max-w-4xl cursor-pointer transition-all duration-300"
                style={{
                  ...baseFontStyle,
                  fontSize: `${Math.round((isCurrent ? (compact ? 42 : 56) : (compact ? 24 : 32)) * scale)}px`,
                  lineHeight: 1.24,
                  opacity: isCurrent ? 1 : 0.38,
                }}
              >
                {renderWords(r, { withIcons: true, tiltedPill: isCurrent })}
              </button>
            );
          })}
        </div>
      );
    }

    // ---- 8. WALL (Rising full-song wall of bold typography) ----
    if (style === 'wall') {
      const fs = Math.round((compact ? 26 : 36) * scale);
      return (
        <div ref={scrollRef} className="wls-scroll flex flex-col gap-3 text-center">
          {resolved.map((r) => {
            const isCurrent = r.index === activeIdx;
            const c = palette.stops[r.index % 4]!;
            return (
              <button
                key={r.index}
                ref={(node) => {
                  if (node) lineRefs.current.set(r.index, node);
                  else lineRefs.current.delete(r.index);
                }}
                type="button"
                onClick={() => onSeekMs(r.line.timeMs)}
                className="cursor-pointer uppercase tracking-wide transition-all duration-300"
                style={{
                  ...baseFontStyle,
                  fontSize: `${Math.round(isCurrent ? fs * 1.22 : fs)}px`,
                  fontWeight: 900,
                  lineHeight: 1.08,
                  color: isCurrent ? c : undefined,
                  opacity: isCurrent ? 1 : 0.32,
                  textShadow: isCurrent ? `0 0 32px ${hexAlpha(c, 0.72)}` : undefined,
                }}
              >
                {renderWords(r)}
              </button>
            );
          })}
        </div>
      );
    }

    // ---- 9 & 10. CODESTYLE / CODESTYLE VISUAL ----
    if (style === 'codestyle' || style === 'codestyle-visual') {
      const withIcons = style === 'codestyle-visual';
      const start = Math.max(0, activeIdx - 3);
      const slice = resolved.slice(start, start + 8);
      return (
        <div className="flex flex-1 flex-col justify-center gap-3 px-[clamp(20px,6vw,90px)] font-mono">
          <div className="mb-2 flex items-center gap-2 text-xs text-white/50">
            <span className="size-2.5 rounded-full bg-rose-400/80" />
            <span className="size-2.5 rounded-full bg-amber-300/80" />
            <span className="size-2.5 rounded-full bg-emerald-400/80" />
            <span className="ml-2 font-mono">{title.toLowerCase().replace(/\s+/g, '_')}.lyrics</span>
          </div>
          {slice.map((r) => {
            const isCurrent = r.index === activeIdx;
            return (
              <button
                key={r.index}
                type="button"
                onClick={() => onSeekMs(r.line.timeMs)}
                className="flex cursor-pointer items-baseline gap-4 text-left transition-opacity duration-200"
                style={{
                  fontSize: `${Math.round((compact ? 18 : 24) * scale)}px`,
                  opacity: isCurrent ? 1 : 0.42,
                }}
              >
                <span className="w-8 shrink-0 text-right text-sm tabular-nums text-white/35">
                  {String(r.index + 1).padStart(2, '0')}
                </span>
                <span className="flex-1 leading-snug">
                  <span style={{ color: palette.accent }} className="mr-2 opacity-80">
                    {isCurrent ? '▸' : '·'}
                  </span>
                  {renderWords(r, { withIcons, codeMode: true })}
                  {isCurrent && (
                    <span
                      className="wls-cursor"
                      style={{ background: '#ff4766', boxShadow: '0 0 12px #ff4766' }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      );
    }

    // ---- 11. BRANCHES (Stem line with lit word nodes) ----
    if (style === 'branches') {
      const show = current ?? resolved[0]!;
      const words = show.words.length
        ? show.words
        : show.line.text.split(/\s+/).filter(Boolean).map((t) => ({ startMs: show.line.timeMs, endMs: show.endMs, text: t, syllables: [] }));
      return (
        <div className="relative flex flex-1 items-center justify-center px-8">
          <div className="relative flex w-full max-w-3xl flex-col gap-5 py-6">
            <div
              className="pointer-events-none absolute top-0 bottom-0 left-6 w-[2px] rounded-full opacity-55"
              style={{ background: `linear-gradient(180deg, transparent, ${palette.primary}, ${palette.secondary}, transparent)` }}
            />
            {words.map((w, i) => {
              const isLit = i <= wordIdx;
              const isNow = i === wordIdx;
              const c = palette.stops[i % 4]!;
              return (
                <div
                  key={`${show.index}-${i}`}
                  className="relative flex items-center gap-5 pl-14 transition-all duration-300"
                  style={{ marginLeft: `${(i % 2) * 28}px`, opacity: isLit ? 1 : 0.34 }}
                >
                  <span
                    className="absolute top-1/2 left-6 h-[2px] w-7 -translate-y-1/2"
                    style={{ background: isLit ? c : 'rgba(255,255,255,0.22)' }}
                  />
                  <span
                    className="absolute top-1/2 left-[20px] size-2.5 -translate-y-1/2 rounded-full transition-all duration-300"
                    style={{
                      background: isLit ? c : 'rgba(255,255,255,0.35)',
                      boxShadow: isNow ? `0 0 18px ${c}, 0 0 32px ${c}` : isLit ? `0 0 8px ${c}` : 'none',
                      transform: `translateY(-50%) scale(${isNow ? 1.55 : 1})`,
                    }}
                  />
                  <span
                    style={{
                      ...baseFontStyle,
                      fontSize: `${Math.round((isNow ? 42 : 30) * scale)}px`,
                      color: isNow ? '#fff' : isLit ? c : secondaryColor,
                      textShadow: isNow ? `0 0 24px ${hexAlpha(c, 0.85)}` : undefined,
                    }}
                  >
                    {w.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // ---- 12. WEB (Radiating geometric web strands connecting word nodes) ----
    if (style === 'web') {
      const show = current ?? resolved[0]!;
      const words = show.words.length
        ? show.words
        : show.line.text.split(/\s+/).filter(Boolean).map((t) => ({ startMs: show.line.timeMs, endMs: show.endMs, text: t, syllables: [] }));
      const pts = words.map((_, i) => {
        const angle = (i / Math.max(1, words.length)) * Math.PI * 2 - Math.PI / 2;
        const r = 28 + (i % 2) * 10;
        return { x: 50 + Math.cos(angle) * r, y: 50 + Math.sin(angle) * r };
      });
      return (
        <div className="relative flex flex-1 items-center justify-center overflow-hidden">
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
            {pts.map((p, i) => {
              const next = pts[(i + 1) % pts.length]!;
              const c = palette.stops[i % 4]!;
              const lit = i <= wordIdx;
              return (
                <g key={i}>
                  <line x1={50} y1={50} x2={p.x} y2={p.y} stroke={lit ? c : 'rgba(255,255,255,0.2)'} strokeWidth={i === wordIdx ? 0.45 : 0.2} opacity={lit ? 0.9 : 0.45} />
                  <line x1={p.x} y1={p.y} x2={next.x} y2={next.y} stroke="rgba(255,255,255,0.18)" strokeWidth={0.18} />
                </g>
              );
            })}
            <circle cx={50} cy={50} r={1.2} fill={palette.spark} />
          </svg>
          {words.map((w, i) => {
            const p = pts[i]!;
            const isNow = i === wordIdx;
            const c = palette.stops[i % 4]!;
            return (
              <span
                key={`${show.index}-${i}`}
                className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap transition-all duration-300"
                style={{
                  left: `${p.x}%`,
                  top: `${p.y}%`,
                  ...baseFontStyle,
                  fontSize: `${Math.round((isNow ? 36 : 22) * scale)}px`,
                  color: isNow ? '#fff' : i < wordIdx ? c : secondaryColor,
                  opacity: isNow ? 1 : i < wordIdx ? 0.85 : 0.38,
                  textShadow: isNow ? `0 0 22px ${c}, 0 0 42px ${palette.spark}` : undefined,
                }}
              >
                {w.text}
              </span>
            );
          })}
        </div>
      );
    }

    // ---- 13. CONSTELLATION (Night-sky star nodes & thin luminous lines) ----
    if (style === 'constellation') {
      const show = current ?? resolved[0]!;
      const words = show.words.length
        ? show.words
        : show.line.text.split(/\s+/).filter(Boolean).map((t) => ({ startMs: show.line.timeMs, endMs: show.endMs, text: t, syllables: [] }));
      const pts = words.map((_, i) => {
        const x = 14 + (i / Math.max(1, words.length - 1)) * 72;
        const y = 24 + hash01(show.index * 31 + i * 7) * 52;
        return { x, y };
      });
      return (
        <div className="relative flex flex-1 items-center justify-center overflow-hidden">
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            {pts.map((p, i) => {
              if (i === 0) return null;
              const prev = pts[i - 1]!;
              const lit = i <= wordIdx;
              const c = palette.stops[i % 4]!;
              return (
                <line
                  key={i}
                  x1={prev.x}
                  y1={prev.y}
                  x2={p.x}
                  y2={p.y}
                  stroke={lit ? c : 'rgba(255,255,255,0.22)'}
                  strokeWidth={lit ? 0.35 : 0.16}
                  opacity={lit ? 0.85 : 0.4}
                />
              );
            })}
          </svg>
          {words.map((w, i) => {
            const p = pts[i]!;
            const isNow = i === wordIdx;
            const lit = i <= wordIdx;
            const c = palette.stops[i % 4]!;
            return (
              <div
                key={`${show.index}-${i}`}
                className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 transition-all duration-300"
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
              >
                <span
                  className={isNow ? 'wls-star-active' : ''}
                  style={{
                    color: lit ? c : 'rgba(255,255,255,0.45)',
                    fontSize: isNow ? '20px' : '11px',
                    textShadow: isNow ? `0 0 16px ${c}, 0 0 32px #fff` : undefined,
                  }}
                >
                  ✦
                </span>
                <span
                  className="whitespace-nowrap"
                  style={{
                    ...baseFontStyle,
                    fontSize: `${Math.round((isNow ? 36 : 19) * scale)}px`,
                    color: isNow ? '#fff' : lit ? c : secondaryColor,
                    opacity: isNow ? 1 : lit ? 0.85 : 0.42,
                    textShadow: isNow ? `0 0 22px ${c}` : undefined,
                  }}
                >
                  {w.text}
                </span>
              </div>
            );
          })}
        </div>
      );
    }

    // ---- 14 & 15. MAGNETIC RECORD / MAGNETIC ROSE ----
    if (style === 'magnetic-record' || style === 'magnetic-rose') {
      const show = current ?? resolved[0]!;
      return (
        <div className="relative flex flex-1 items-center justify-center overflow-hidden">
          <MagneticCanvas
            mode={style === 'magnetic-record' ? 'record' : 'rose'}
            palette={palette}
            playing={playing}
            energy={beatEnergy}
          />
          <button
            key={show.index}
            type="button"
            onClick={() => onSeekMs(show.line.timeMs)}
            className="wls-line-enter relative z-10 max-w-4xl cursor-pointer px-8 text-center"
            style={{
              ...baseFontStyle,
              fontSize: `${Math.round((compact ? 38 : 54) * scale)}px`,
              lineHeight: 1.2,
              textShadow: '0 6px 28px rgba(0,0,0,0.65)',
            }}
          >
            {renderWords(show)}
          </button>
        </div>
      );
    }

    // ---- 16. MESSAGES (iMessage-style bubbles) ----
    if (style === 'messages') {
      const start = Math.max(0, activeIdx - 3);
      const slice = resolved.slice(start, Math.max(start + 1, activeIdx + 1));
      return (
        <div className="flex flex-1 flex-col justify-center gap-3.5 px-[clamp(16px,5vw,72px)]">
          <div className="mb-1 self-center rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/65 backdrop-blur-md">
            {artist} · {title}
          </div>
          {slice.map((r) => {
            const outgoing = r.index % 2 === 1;
            const isCurrent = r.index === activeIdx;
            const c = palette.stops[r.index % 4]!;
            return (
              <button
                key={r.index}
                type="button"
                onClick={() => onSeekMs(r.line.timeMs)}
                className={`wls-bubble cursor-pointer text-left ${outgoing ? 'wls-bubble-out' : 'wls-bubble-in'}`}
                style={{
                  ...baseFontStyle,
                  fontSize: `${Math.round((compact ? 22 : 28) * scale)}px`,
                  background: outgoing ? `linear-gradient(135deg, ${hexAlpha(c, 0.85)}, ${hexAlpha(palette.secondary, 0.78)})` : undefined,
                  opacity: isCurrent ? 1 : 0.64,
                }}
              >
                {renderWords(r)}
              </button>
            );
          })}
        </div>
      );
    }

    // ---- 17. MONEY (Digital payment card stream) ----
    if (style === 'money') {
      const start = Math.max(0, activeIdx - 2);
      const slice = resolved.slice(start, Math.max(start + 1, activeIdx + 1));
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
          {slice.map((r) => {
            const isCurrent = r.index === activeIdx;
            const c = palette.stops[r.index % 4]!;
            const amt = ((r.index + 1) * 1.25 + 4.99).toFixed(2);
            return (
              <button
                key={r.index}
                type="button"
                onClick={() => onSeekMs(r.line.timeMs)}
                className="wls-receipt cursor-pointer text-left"
                style={{
                  borderColor: isCurrent ? hexAlpha(c, 0.72) : undefined,
                  boxShadow: isCurrent ? `0 12px 36px ${hexAlpha(c, 0.28)}` : undefined,
                  opacity: isCurrent ? 1 : 0.56,
                }}
              >
                <div className="mb-1.5 flex items-center justify-between text-xs uppercase tracking-wider text-white/55">
                  <span className="flex items-center gap-2">
                    <span className="size-2 rounded-full" style={{ background: c }} />
                    {artist}
                  </span>
                  <span className="font-mono font-semibold text-white/80">${amt}</span>
                </div>
                <div style={{ ...baseFontStyle, fontSize: `${Math.round((compact ? 22 : 28) * scale)}px`, lineHeight: 1.24 }}>
                  {renderWords(r)}
                </div>
              </button>
            );
          })}
        </div>
      );
    }

    // ---- 18. MAP (Stylized route grid & lyric pin drops) ----
    if (style === 'map') {
      const start = Math.max(0, activeIdx - 2);
      const slice = resolved.slice(start, Math.max(start + 1, activeIdx + 1));
      const pts = [
        { x: 22, y: 68 },
        { x: 52, y: 46 },
        { x: 76, y: 30 },
      ];
      return (
        <div
          className="relative flex flex-1 items-center justify-center overflow-hidden rounded-3xl"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        >
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path
              d="M 10 82 Q 30 68 52 46 T 90 22"
              fill="none"
              stroke={palette.primary}
              strokeWidth="0.6"
              strokeDasharray="1.8 1.8"
              opacity="0.7"
            />
          </svg>
          {slice.map((r, slot) => {
            const p = pts[slot % pts.length]!;
            const isCurrent = r.index === activeIdx;
            const c = palette.stops[r.index % 4]!;
            return (
              <button
                key={r.index}
                type="button"
                onClick={() => onSeekMs(r.line.timeMs)}
                className="absolute flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-2 transition-all duration-500"
                style={{ left: `${p.x}%`, top: `${p.y}%`, opacity: isCurrent ? 1 : 0.56 }}
              >
                <div className="rounded-2xl border border-white/20 bg-black/55 px-4 py-2.5 backdrop-blur-xl" style={{ maxWidth: 320 }}>
                  <div style={{ ...baseFontStyle, fontSize: `${Math.round((isCurrent ? 22 : 17) * scale)}px` }}>
                    {renderWords(r)}
                  </div>
                </div>
                <span className="relative flex size-4 items-center justify-center">
                  {isCurrent && <span className="wls-map-pulse absolute inset-0 rounded-full" style={{ background: c }} />}
                  <span className="size-3 rounded-full border-2 border-white" style={{ background: c, boxShadow: `0 0 12px ${c}` }} />
                </span>
              </button>
            );
          })}
        </div>
      );
    }

    // ---- 19. NOTIFICATIONS (Lock-screen card stack) ----
    const start = Math.max(0, activeIdx - 2);
    const slice = resolved.slice(start, Math.max(start + 1, activeIdx + 1)).reverse();
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3.5 px-6">
        {slice.map((r, depth) => {
          const isCurrent = r.index === activeIdx;
          const c = palette.stops[r.index % 4]!;
          return (
            <button
              key={r.index}
              type="button"
              onClick={() => onSeekMs(r.line.timeMs)}
              className="wls-notif cursor-pointer text-left"
              style={{
                borderColor: isCurrent ? hexAlpha(c, 0.52) : undefined,
                transform: `scale(${1 - depth * 0.04})`,
                opacity: isCurrent ? 1 : Math.max(0.45, 0.82 - depth * 0.2),
              }}
            >
              <div className="mb-1.5 flex items-center gap-2.5">
                {artworkUrl ? (
                  <img src={artworkUrl} alt="" className="size-5 rounded-md object-cover" />
                ) : (
                  <span className="size-5 rounded-md" style={{ background: c }} />
                )}
                <span className="text-xs font-semibold text-white/85">{title}</span>
                <span className="ml-auto text-[11px] text-white/45">{isCurrent ? 'now' : `${depth}s ago`}</span>
              </div>
              <div style={{ ...baseFontStyle, fontSize: `${Math.round((compact ? 22 : 27) * scale)}px`, lineHeight: 1.24 }}>
                {renderWords(r)}
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="wls-root">
      <div className={`wls-camera${camera3d && playing ? ' wls-camera-drift' : ''}`}>
        {renderStyle(styleId)}
      </div>
    </div>
  );
}
