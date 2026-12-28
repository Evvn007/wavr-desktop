import { useId } from 'react';
import { inWinterSeason, useWinterTheme } from '@/data/winterTheme';

/** Sharp angular swept-W monogram matching the wavr obsidian & ice-silver theme. */
const W_MARK_PATH =
  'M86 28.9 L55.5 55.4 L49.5 44.5 L36.6 60.2 L30.4 48.6 L45.1 38 L20.1 44.6 L34.4 71.7 L47.9 56.9 L54.2 68.5 Z';

export function LogoMark({
  size = 20,
  className,
  seasonal = true,
}: {
  size?: number;
  className?: string;
  seasonal?: boolean;
}) {
  const winterOn = useWinterTheme((s) => s.on);
  const frost = seasonal && winterOn && inWinterSeason();
  const gradientId = 'winter-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const width = Math.round(size * 1.48);

  return (
    <svg
      aria-hidden="true"
      className={className}
      width={width}
      height={size}
      viewBox="18 26 70 48"
      fill="none"
      style={{ overflow: 'visible' }}
    >
      {frost && (
        <defs>
          <linearGradient id={gradientId} x1="18" y1="28" x2="86" y2="72" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--winter-logo-start, currentColor)" />
            <stop offset=".5" stopColor="currentColor" />
            <stop offset="1" stopColor="var(--winter-logo-end, currentColor)" />
          </linearGradient>
        </defs>
      )}
      <path fill={frost ? `url(#${gradientId})` : 'currentColor'} d={W_MARK_PATH} />
      {frost && (
        <path fill="currentColor" d="M86 22 Q86.8 27.6 92 28.9 Q86.8 30 86 35.6 Q85.2 30 80 28.9 Q85.2 27.6 86 22 Z" />
      )}
    </svg>
  );
}
