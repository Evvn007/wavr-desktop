import type { CSSProperties } from 'react';
import logoUrl from '@/assets/ftgamerv2-logo.png';
import { desktop } from '@/desktop';
import './BrandIntroCard.css';

export const BRAND_TELEGRAM_URL = 'https://t.me/ftgamer2';

export function BrandIntroCard({
  current,
  depth = 0,
  minimal = false,
}: {
  current: boolean;
  depth?: number;
  minimal?: boolean;
}) {
  const openTelegram = () => {
    if (desktop?.openExternal) {
      desktop.openExternal(BRAND_TELEGRAM_URL);
      return;
    }
    window.open(BRAND_TELEGRAM_URL, '_blank', 'noopener,noreferrer');
  };

  return (
    <button
      type="button"
      className="dispatch-card"
      data-kind="brand"
      data-depth={depth || undefined}
      data-minimal={minimal || undefined}
      aria-current={current || undefined}
      aria-label="Open @ftgamer2 on Telegram"
      style={{ '--enter': '380ms' } as CSSProperties}
      onClick={openTelegram}
    >
      <img className="dispatch-brand-logo" src={logoUrl} alt="FTGAMER V2" draggable={false} />
    </button>
  );
}
