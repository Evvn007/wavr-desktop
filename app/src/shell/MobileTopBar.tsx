import { useLocation } from 'react-router';
import { PrefetchLink } from '@/components/PrefetchLink';
import { LogoMark } from '@/components/icons/LogoMark';
import { useUi } from '@/state/ui';
import { scrollPageToTop } from './navigationMemory';

/** Below 484px the sidebar folds into this bar and a drawer (report §11). */
export function MobileTopBar() {
  const drawerOpen = useUi((s) => s.drawerOpen);
  const setDrawerOpen = useUi((s) => s.setDrawerOpen);
  const location = useLocation();
  return (
    <header className="hidden max-sm:absolute max-sm:inset-x-0 max-sm:top-0 max-sm:z-[calc(var(--z-web-chrome)-2)] max-sm:grid max-sm:h-(--mobile-top-bar-height) max-sm:grid-cols-[44px_1fr_44px] max-sm:items-center max-sm:px-3.5 max-sm:glass-material">
      <button
        type="button"
        className="grid size-11 cursor-pointer place-items-center rounded-full active:scale-95 transition-transform duration-150"
        aria-label={drawerOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={drawerOpen}
        onClick={() => setDrawerOpen(!drawerOpen)}
      >
        <span className="relative block h-3.5 w-[18px] [color:var(--artist-icon,currentColor)]" aria-hidden="true">
          <span
            className={`absolute left-0 block h-[1.75px] w-full rounded-full bg-current transition-transform duration-280 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              drawerOpen ? 'top-[6px] rotate-45' : 'top-0'
            }`}
          />
          <span
            className={`absolute top-[6px] left-0 block h-[1.75px] w-full rounded-full bg-current transition-[opacity,transform] duration-200 ease-out ${
              drawerOpen ? 'scale-x-0 opacity-0' : 'opacity-100'
            }`}
          />
          <span
            className={`absolute left-0 block h-[1.75px] w-full rounded-full bg-current transition-transform duration-280 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              drawerOpen ? 'top-[6px] -rotate-45' : 'top-[12px]'
            }`}
          />
        </span>
      </button>
      <PrefetchLink
        to="/home"
        state={{ restoreScroll: true }}
        className="inline-flex items-center gap-1.5 justify-self-center type-[700_16px/20px]"
        aria-label="wavr, Home"
        onClick={(e) => {
          if (location.pathname === '/home') {
            e.preventDefault();
            scrollPageToTop();
          }
        }}
      >
        <LogoMark size={22} className="transition-colors duration-200 [color:var(--artist-icon,var(--systemPrimary))]" />
      </PrefetchLink>
      <span className="w-11" />
    </header>
  );
}
