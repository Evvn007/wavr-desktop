import { useId } from 'react';
import { inWinterSeason, useWinterTheme } from '@/data/winterTheme';
import { WORDMARK_CONTOURS, WORDMARK_HEIGHT, WORDMARK_WIDTH } from '@/shell/wavrOpeningPen';

const PATH = WORDMARK_CONTOURS.split('|')
  .map((contour) => `M${contour.split(';').map((p) => p.replace(',', ' ')).join(' L')} Z`)
  .join(' ');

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
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={(size * WORDMARK_WIDTH) / WORDMARK_HEIGHT}
      height={size}
      viewBox={`0 0 ${WORDMARK_WIDTH} ${WORDMARK_HEIGHT}`}
      fill="none"
      style={{ overflow: 'visible' }}
    >
      {frost && (
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2=".6">
            <stop stopColor="var(--winter-logo-start, currentColor)" />
            <stop offset=".48" stopColor="currentColor" />
            <stop offset="1" stopColor="var(--winter-logo-end, currentColor)" />
          </linearGradient>
        </defs>
      )}
      <path fill={frost ? `url(#${gradientId})` : 'currentColor'} fillRule="evenodd" d={PATH} />
      {frost && (
        <path fill="currentColor" d="M907 -49 Q910 -7 948 0 Q910 3 907 46 Q904 3 866 0 Q904 -7 907 -49Z" />
      )}
    </svg>
  );
}
