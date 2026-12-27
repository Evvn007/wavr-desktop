import { useEffect, useMemo, useState } from 'react';
import { displayWords, endMs as lyricEndMs, type LyricLine } from '@/lyrics/model';
import { adjustedLyricsPositionMs, useLyricsSettings } from '@/lyrics/settings';
import { useLyrics } from '@/lyrics/useLyrics';
import { getAudioOutputDelaySec, getLyricsPlayhead, usePlayer } from '@/state/player';

export type VerciLyricStyle = 'classic' | 'cinema' | 'code' | 'aurora';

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
 * Experimental Verci / Novastarr inspired kinetic animated lyrics overlay.
 * Synced directly to wavr's audio clock & user lyric offset.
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

  useEffect(() => {
    if (!lines.length || paused) return;
    let raf = 0;
    const tick = () => {
      const ph = getLyricsPlayhead();
      const audibleSec = Math.max(0, (ph?.sec ?? 0) - getAudioOutputDelaySec());
      setPosMs(adjustedLyricsPositionMs(Math.round(audibleSec * 1000), offsetMs));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [lines, offsetMs, paused]);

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
  const words = slice.current
    ? displayWords(slice.current, slice.next?.timeMs ?? null)
    : [];

  if (style === 'code') {
    const chars = Math.max(1, Math.round(currentText.length * Math.min(1, slice.progress * 1.35 + 0.08)));
    const typed = currentText.slice(0, chars);
    return (
      <div className="flex h-full flex-col justify-center gap-5 px-2 font-mono select-none">
        {slice.prev?.text.trim() && (
          <div className="truncate text-[14px] text-white/25 transition-all duration-300">
            <span className="mr-2 text-white/20">01</span>
            {slice.prev.text}
          </div>
        )}
        <div
          key={slice.index}
          className="animate-[verci-code-in_260ms_cubic-bezier(0.22,1,0.36,1)_both] text-[clamp(22px,2.8vw,34px)] leading-[1.35] font-semibold tracking-[-0.02em] text-white"
        >
          <span className="mr-3 text-[15px] font-normal text-white/38">›</span>
          <span>{typed}</span>
          <span className="ml-1 inline-block h-[1.05em] w-[3px] translate-y-[0.14em] animate-pulse rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.85)]" />
        </div>
        {slice.next && (
          <button
            type="button"
            onClick={() => seek(Math.max(0, slice.next!.timeMs / 1000))}
            className="cursor-pointer truncate text-left text-[15px] text-white/38 transition-colors hover:text-white/65"
          >
            <span className="mr-2 text-white/22">//</span>
            {slice.next.text}
          </button>
        )}
      </div>
    );
  }

  if (style === 'aurora') {
    return (
      <div className="flex h-full flex-col justify-center gap-6 px-2 select-none">
        {slice.prev?.text.trim() && (
          <div className="translate-y-0 text-[clamp(16px,1.9vw,22px)] leading-snug font-medium text-white/26 blur-[1px] transition-all duration-500">
            {slice.prev.text}
          </div>
        )}
        <div
          key={slice.index}
          className="animate-[verci-aurora-in_420ms_cubic-bezier(0.22,1,0.36,1)_both] text-[clamp(26px,3.6vw,44px)] leading-[1.2] font-bold tracking-[0.01em] text-white drop-shadow-[0_0_24px_rgba(255,255,255,0.32)]"
        >
          {words.length ? (
            words.map((w, i) => {
              const active = slice.positionMs >= w.startMs;
              return (
                <span
                  key={`${w.startMs}-${i}`}
                  className={`inline-block mr-[0.26em] transition-all duration-300 ${
                    active ? 'text-white opacity-100 scale-[1.03]' : 'text-white/35 opacity-60 scale-100'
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
            className="cursor-pointer text-left text-[clamp(16px,2vw,24px)] leading-snug font-medium text-white/38 blur-[0.8px] transition-all duration-300 hover:text-white/70 hover:blur-0"
          >
            {slice.next.text}
          </button>
        )}
      </div>
    );
  }

  // Default: 'cinema'
  return (
    <div className="flex h-full flex-col justify-center gap-5 px-2 select-none">
      {slice.prev?.text.trim() && (
        <button
          type="button"
          onClick={() => seek(Math.max(0, slice.prev!.timeMs / 1000))}
          className="cursor-pointer text-left text-[clamp(15px,1.8vw,21px)] leading-snug font-medium text-white/24 transition-all duration-400 hover:text-white/55"
        >
          {slice.prev.text}
        </button>
      )}
      <div
        key={slice.index}
        className="animate-[verci-cinema-in_380ms_cubic-bezier(0.22,1,0.36,1)_both] text-[clamp(28px,4vw,48px)] leading-[1.15] font-extrabold tracking-[-0.03em] text-white"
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
          className="cursor-pointer text-left text-[clamp(18px,2.2vw,26px)] leading-snug font-semibold text-white/40 transition-all duration-300 hover:text-white/75"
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
