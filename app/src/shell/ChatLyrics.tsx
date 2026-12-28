import { useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { type LyricLine } from '@/lyrics/model';
import { usePlayer } from '@/state/player';
import { useAlbumPalette } from './albumPalette';
import './ChatLyrics.css';

interface Props {
  lines: readonly LyricLine[];
  index: number;
  seek: (seconds: number) => void;
}

function stamp(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function ChatLyrics({ lines, index, seek }: Props) {
  const artwork = usePlayer(s => s.nowPlaying?.artworkUrl ?? null);
  const palette = useAlbumPalette(artwork, true);
  const thread = useRef<HTMLDivElement>(null);
  const entries = useMemo(() => {
    const duet = lines.some(line => line.alignment === 'end');
    let count = 0;
    return lines.map((line, i) => ({
      line, i, right: duet ? line.alignment === 'end' : !!line.text.trim() && count++ % 2 === 0,
    })).filter(entry => entry.line.text.trim());
  }, [lines]);

  const rows = useMemo(() => {
    const at = entries.findIndex(entry => entry.i >= index);
    const start = at < 0 ? entries.length : at;
    const current = entries[start]?.i === index;
    const visible: { line: LyricLine | null; i: number; right: boolean }[] = entries.slice(Math.max(0, start - 2), start + (current ? 3 : 2));
    if (!current) visible.splice(Math.min(start, 2), 0, {
      i: index, line: null, right: entries[start]?.right ?? true,
    });
    return visible;
  }, [entries, index]);

  // Measure only on line changes. The same bubble moves from preview to live to history.
  const previous = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const el = thread.current;
    if (!el) return;
    const active = el.querySelector<HTMLElement>('[aria-current="true"]');
    if (!active) return;
    function center() {
      if (active && el) el.style.top = 'calc(50% - ' + (active.offsetTop + active.offsetHeight / 2) + 'px)';
    }
    center();
    const observer = new ResizeObserver(center);
    observer.observe(el);
    observer.observe(active);
    const positions = new Map<string, number>();
    const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const bubble of Array.from(el.children) as HTMLElement[]) {
      const key = bubble.dataset.row!;
      const y = bubble.offsetTop - active.offsetTop - active.offsetHeight / 2;
      positions.set(key, y);
      const before = previous.current.get(key);
      if (!motion) continue;
      const distance = before === undefined ? 14 : before - y;
      bubble.animate([
        { transform: 'translateY(' + distance + 'px)', opacity: before === undefined ? 0 : getComputedStyle(bubble).opacity },
        { transform: 'translateY(0)' },
      ], { duration: 310, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
    previous.current = positions;
    return () => observer.disconnect();
  }, [rows]);

  const next = rows.find(row => row.i > index);
  return (
    <div className="lyric-chat" style={{ '--chat-tint': palette.primaryHex } as CSSProperties}>
      <div className="lyric-thread" ref={thread}>
        {rows.map(({ line, i, right }) => {
          const live = i === index;
          const side = right ? 'out' : 'in';
          if (!line) return (
            <div key={i} data-row={i} data-side={side} aria-current="true" className="lyric-message lyric-wait" role="status">
              <span className="sr-only">{next ? 'Instrumental' : 'End of lyrics'}</span>
              {next ? <><i/><i/><i/></> : '♪'}
            </div>
          );
          const time = stamp(line.timeMs);
          return (
            <button type="button" key={i} data-row={i} data-side={side}
              aria-current={live} aria-label={'Play at ' + time + ' · ' + line.text}
              className="lyric-message" onClick={() => seek(Math.max(0, line.timeMs / 1000))}>
              <span dir="auto">{line.text}</span>
              <span className="lyric-stamp" aria-hidden="true">
                {time}
                {i < index && <svg viewBox="0 0 20 12" width="16" height="11" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m1 6 4 4 8-8M8 8l2 2 8-8"/></svg>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

