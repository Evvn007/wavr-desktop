import { Check, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { desktop } from '@/desktop';

type UsbDevice = { serial: string; model: string };

/**
 * Liquid Gooey / Metaball bubble-merge popup that appears when an Android phone
 * connects over USB, inviting the user to stream the sound card & synced lyrics.
 */
export function UsbCompanionPopup() {
  const [device, setDevice] = useState<UsbDevice | null>(null);
  const [dismissedSerial, setDismissedSerial] = useState<string | null>(null);
  const [state, setState] = useState<'prompt' | 'connecting' | 'live'>('prompt');

  useEffect(() => {
    const api = desktop?.companion;
    if (!api) return;
    let mounted = true;
    void api.getDevice().then((d) => {
      if (mounted && d) setDevice(d);
    });
    const unsub = api.onDevice((next) => {
      setDevice(next);
      setState('prompt');
      if (!next) setDismissedSerial(null);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  if (!device || device.serial === dismissedSerial) return null;

  const allow = async () => {
    const api = desktop?.companion;
    if (!api) return;
    setState('connecting');
    const res = await api.connect(device.serial);
    if (res.ok) {
      setState('live');
      window.setTimeout(() => setDismissedSerial(device.serial), 1900);
    } else {
      setState('prompt');
    }
  };

  return (
    <div
      role="dialog"
      aria-label="USB phone connected"
      className="pointer-events-none fixed top-14 left-1/2 z-(--z-modal) -translate-x-1/2"
    >
      {/* SVG Gooey / Metaball merge filter */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <filter id="wavr-gooey">
            <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Animated liquid metaball layer behind the crisp frosted card */}
      <div className="relative flex flex-col items-center">
        <div
          className="pointer-events-none absolute -top-3 left-1/2 h-24 w-[340px] -translate-x-1/2"
          style={{ filter: 'url(#wavr-gooey)' }}
          aria-hidden="true"
        >
          <span className="absolute top-3 left-1/2 size-12 -translate-x-1/2 animate-[goo-merge-left_0.9s_cubic-bezier(0.22,1,0.36,1)_both] rounded-full bg-white/18" />
          <span className="absolute top-3 left-1/2 size-12 -translate-x-1/2 animate-[goo-merge-right_0.9s_cubic-bezier(0.22,1,0.36,1)_both] rounded-full bg-white/14" />
          <span className="absolute top-4 left-1/2 h-14 w-[312px] -translate-x-1/2 rounded-full bg-[#121318]/86" />
        </div>

        {/* Crisp glass card content floating over the merged metaballs */}
        <div className="pointer-events-auto relative mt-1 flex w-[min(340px,calc(100vw-28px))] animate-[goo-card-in_0.52s_cubic-bezier(0.22,1,0.36,1)_both] items-center gap-3 rounded-[22px] border border-white/16 bg-[#101116]/76 px-4 py-3 text-white shadow-[0_20px_50px_rgba(0,0,0,0.52),inset_0_0.5px_0_rgba(255,255,255,0.26)] backdrop-blur-2xl">
          <div
            className={`grid size-10 flex-none place-items-center rounded-[13px] transition-colors duration-300 ${
              state === 'live'
                ? 'bg-emerald-500/22 text-emerald-300'
                : 'bg-white/12 text-white'
            }`}
          >
            {state === 'live' ? <Check size={18} strokeWidth={2.5} /> : <Smartphone size={18} />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold tracking-[-0.01em] text-white">
              {state === 'live' ? `Streaming to ${device.model}` : `${device.model} connected`}
            </div>
            <div className="truncate text-[11px] text-white/58">
              {state === 'live'
                ? 'Sound card & live lyrics active'
                : state === 'connecting'
                  ? 'Opening display over USB…'
                  : 'Allow streaming sound card on phone?'}
            </div>
          </div>
          {state !== 'live' && (
            <div className="flex flex-none items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDismissedSerial(device.serial)}
                className="cursor-pointer rounded-full px-2.5 py-1.5 text-[11px] font-medium text-white/55 transition-colors hover:bg-white/10 hover:text-white"
              >
                No
              </button>
              <button
                type="button"
                disabled={state === 'connecting'}
                onClick={() => void allow()}
                className="cursor-pointer rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold text-[#09090b] transition-[transform,opacity] duration-150 hover:opacity-92 active:scale-[0.95] disabled:opacity-60"
              >
                {state === 'connecting' ? '…' : 'Allow'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
