import { useEffect, useMemo, useRef, useState } from 'react';
import { displayWords, endMs as lyricEndMs, type LyricLine } from '@/lyrics/model';
import { adjustedLyricsPositionMs, useLyricsSettings } from '@/lyrics/settings';
import { useLyrics } from '@/lyrics/useLyrics';
import { getAudioOutputDelaySec, getLyricsPlayhead, usePlayer } from '@/state/player';

export type VerciLyricStyle = 'classic' | 'cinema' | 'code' | 'aurora' | 'chat';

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
