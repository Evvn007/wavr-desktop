import { useEffect, useId, useRef, useState } from 'react';
import { usePlayer } from '@/state/player';
import { startOpeningSound, type OpeningSound } from './wavrOpeningSound';
import './WavrOpening.css';

/** Exact 10-vertex swept-W monogram matching LogoMark.tsx and desktop icons. */
const W_MARK_PATH =
  'M86 28.9 L55.5 55.4 L49.5 44.5 L36.6 60.2 L30.4 48.6 L45.1 38 L20.1 44.6 L34.4 71.7 L47.9 56.9 L54.2 68.5 Z';

/** Optical offset so the weighted W body sits dead-center on the Iris origin. */
const W_OPTICAL_TRANSFORM = 'translate(4.8, -2.0)';

const MIN_SHOW_MS = 1100;
const MAX_WAIT_MS = 2800;
const SETTLE_AFTER_READY_MS = 140;
const IRIS_DURATION_MS = 860;
const SKIP_IRIS_MS = 480;
const SOUND_START_MS = 420;
const IRIS_EASE = 'cubic-bezier(0.45, 0, 0.2, 1)';

/**
 * Obsidian liquid-glass loading screen featuring the optically centered
 * ice-silver swept W logo. Waits until the app under it settles (window load,
 * fonts, initial images, and paint frames), then launches a native GPU
 * compositor-thread Iris Reveal via Web Animations API clip-path directly on
 * the app shell — zero SVG mask re-rasterization and zero per-frame JS loop.
 */
export function WavrOpening() {
  const [gone, setGone] = useState(false);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const metalGradId = `wavr-metal-${uid}`;
  const sheenGradId = `wavr-sheen-${uid}`;
  const sheenClipId = `wavr-sheen-clip-${uid}`;

  const overlayRef = useRef<HTMLDivElement>(null);
  const coreRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  const startedRef = useRef(false);
  const soundStartedRef = useRef(false);
  const soundRef = useRef<OpeningSound | null>(null);

  useEffect(() => {
    const overlay = overlayRef.current;
    const core = coreRef.current;
    const bar = barRef.current;
    const ring = ringRef.current;
    if (!overlay || !core || !ring) return;

    const getAppEl = () => (overlay.previousElementSibling as HTMLElement | null);
    let appEl = getAppEl();
    let savedAppStyle = appEl
      ? {
          position: appEl.style.position,
          zIndex: appEl.style.zIndex,
          clipPath: appEl.style.clipPath,
          willChange: appEl.style.willChange,
        }
      : null;

    const applyClipZero = (el: HTMLElement | null) => {
      if (!el) return;
      if (!el.style.position) el.style.position = 'relative';
      el.style.zIndex = '10000';
      el.style.clipPath = 'circle(0px at 50% 50%)';
      el.style.willChange = 'clip-path';
    };

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const minMs = reducedMotion ? 320 : MIN_SHOW_MS;
    const maxMs = reducedMotion ? 900 : MAX_WAIT_MS;
    const irisMs = reducedMotion ? 260 : IRIS_DURATION_MS;

    // Keep the live app mounted underneath a zero-pixel circle until Iris Reveal fires.
    applyClipZero(appEl);

    let disposed = false;
    let revealed = false;
    let finished = false;
    let readyAt: number | null = null;
    let progress = 0.14;
    let domDone = document.readyState === 'complete';
    let fontsDone = !document.fonts?.ready;
    let imagesDone = false;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let finishTimer: ReturnType<typeof setTimeout> | null = null;
    const t0 = performance.now();
    const anims: Animation[] = [];

    const setBar = (p: number) => {
      progress = Math.max(progress, Math.min(1, p));
      if (bar) bar.style.transform = `scaleX(${progress.toFixed(3)})`;
    };
    setBar(domDone ? 0.45 : 0.2);

    const restoreApp = () => {
      if (!appEl || !savedAppStyle) return;
      appEl.style.position = savedAppStyle.position;
      appEl.style.zIndex = savedAppStyle.zIndex;
      appEl.style.clipPath = savedAppStyle.clipPath;
      appEl.style.willChange = savedAppStyle.willChange;
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      // Hide the logo/ring and reveal the full app BEFORE cancelling WAAPI fill: 'forwards'
      // so neither the clip-path nor the W logo can ever flash back for a frame.
      overlay.style.visibility = 'hidden';
      overlay.style.opacity = '0';
      core.style.opacity = '0';
      ring.style.opacity = '0';
      restoreApp();
      for (const a of anims) a.cancel();
      anims.length = 0;
      soundRef.current?.stop(80);
      soundRef.current = null;
      if (!disposed) setGone(true);
    };

    const launchIris = (duration: number) => {
      if (revealed || finished || disposed) return;
      revealed = true;
      setBar(1);
      overlay.dataset.opening = 'true';

      // Re-check sibling in case RouterProvider mounted after our initial effect.
      const currentApp = getAppEl();
      if (currentApp && currentApp !== appEl) {
        restoreApp();
        appEl = currentApp;
        savedAppStyle = {
          position: appEl.style.position,
          zIndex: appEl.style.zIndex,
          clipPath: appEl.style.clipPath,
          willChange: appEl.style.willChange,
        };
        applyClipZero(appEl);
      }

      const maxR = Math.ceil(Math.hypot(window.innerWidth / 2, window.innerHeight / 2)) + 32;
      const diameter = maxR * 2;
      ring.style.width = `${diameter}px`;
      ring.style.height = `${diameter}px`;

      if (appEl && typeof appEl.animate === 'function') {
        const clipAnim = appEl.animate(
          [{ clipPath: 'circle(0px at 50% 50%)' }, { clipPath: `circle(${maxR}px at 50% 50%)` }],
          { duration, easing: IRIS_EASE, fill: 'forwards' },
        );
        anims.push(clipAnim);
        const ringAnim = ring.animate(
          [
            { transform: 'translate(-50%, -50%) scale(0.01)', opacity: 0.92 },
            { transform: 'translate(-50%, -50%) scale(0.65)', opacity: 0.55, offset: 0.55 },
            { transform: 'translate(-50%, -50%) scale(1)', opacity: 0 },
          ],
          { duration, easing: IRIS_EASE, fill: 'forwards' },
        );
        anims.push(ringAnim);
        const coreAnim = core.animate(
          [
            { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
            { transform: 'translate3d(0,0,0) scale(1.16)', opacity: 0 },
          ],
          { duration: Math.round(duration * 0.48), easing: IRIS_EASE, fill: 'forwards' },
        );
        anims.push(coreAnim);
      } else {
        const fade = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 280,
          easing: 'ease-out',
          fill: 'forwards',
        });
        anims.push(fade);
      }

      finishTimer = setTimeout(finish, duration + 24);
    };

    const tryStartIris = () => {
      if (disposed || revealed) return;
      const elapsed = performance.now() - t0;
      if (elapsed >= minMs && (readyAt !== null || elapsed >= maxMs)) {
        launchIris(irisMs);
      }
    };

    const checkAllReady = () => {
      if (disposed || revealed) return;
      const doneCount = Number(domDone) + Number(fontsDone) + Number(imagesDone);
      setBar(0.2 + doneCount * 0.24);
      if (domDone && fontsDone && imagesDone && readyAt === null) {
        settleTimer = setTimeout(() => {
          if (disposed || readyAt !== null) return;
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (disposed) return;
              readyAt = performance.now();
              setBar(1);
              tryStartIris();
            });
          });
        }, SETTLE_AFTER_READY_MS);
      }
    };

    const onLoad = () => {
      domDone = true;
      checkAllReady();
    };
    if (!domDone) window.addEventListener('load', onLoad, { once: true });

    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        fontsDone = true;
        checkAllReady();
      });
    }

    const imgTimer = setTimeout(() => {
      const pending = Array.from(document.querySelectorAll<HTMLImageElement>('img'))
        .slice(0, 12)
        .filter((img) => !img.complete && img.src);
      if (!pending.length) {
        imagesDone = true;
        checkAllReady();
        return;
      }
      let remaining = pending.length;
      const oneDone = () => {
        remaining--;
        if (remaining <= 0 && !imagesDone) {
          imagesDone = true;
          checkAllReady();
        }
      };
      for (const img of pending) {
        img.addEventListener('load', oneDone, { once: true });
        img.addEventListener('error', oneDone, { once: true });
      }
    }, 300);

    const imgCap = setTimeout(() => {
      if (!imagesDone) {
        imagesDone = true;
        checkAllReady();
      }
    }, 1700);

    const creepTimer = setInterval(() => {
      if (disposed || revealed) return;
      const elapsed = performance.now() - t0;
      if (readyAt === null) {
        setBar(Math.min(0.88, 0.2 + (elapsed / maxMs) * 0.72));
      }
      tryStartIris();
    }, 120);

    const soundTimer = !reducedMotion
      ? setTimeout(() => {
          if (disposed || revealed || startedRef.current || soundStartedRef.current) return;
          soundStartedRef.current = true;
          const player = usePlayer.getState();
          const musicAlreadyPlaying =
            player.status === 'playing' ||
            player.status === 'buffering' ||
            player.mixing ||
            Array.from(document.querySelectorAll<HTMLMediaElement>('audio, video')).some((el) => !el.paused && !el.ended);
          soundRef.current = startOpeningSound(musicAlreadyPlaying);
        }, SOUND_START_MS)
      : null;

    const minTimer = setTimeout(tryStartIris, minMs + 20);
    const maxTimer = setTimeout(() => launchIris(irisMs), maxMs + 40);
    const safety = setTimeout(finish, maxMs + irisMs + 900);

    const skip = () => {
      if (revealed || finished) return;
      startedRef.current = true;
      soundRef.current?.stop(220);
      launchIris(reducedMotion ? 180 : SKIP_IRIS_MS);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') skip();
    };
    overlay.addEventListener('pointerdown', skip);
    window.addEventListener('keydown', onKey);

    return () => {
      disposed = true;
      clearTimeout(imgTimer);
      clearTimeout(imgCap);
      clearInterval(creepTimer);
      if (soundTimer) clearTimeout(soundTimer);
      if (settleTimer) clearTimeout(settleTimer);
      if (finishTimer) clearTimeout(finishTimer);
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
      clearTimeout(safety);
      window.removeEventListener('load', onLoad);
      overlay.removeEventListener('pointerdown', skip);
      window.removeEventListener('keydown', onKey);
      for (const a of anims) a.cancel();
      if (!finished) restoreApp();
    };
  }, []);

  if (gone) return null;

  return (
    <>
      <div ref={overlayRef} className="wavr-opening" aria-hidden="true">
        <div className="wavr-opening-stage">
          <div ref={coreRef} className="wavr-opening-core">
            <div className="wavr-opening-halo" />
            <div className="wavr-opening-pulse" />
            <svg className="wavr-opening-mark" viewBox="16 24 74 52" fill="none">
              <defs>
                <linearGradient id={metalGradId} x1="18" y1="28" x2="88" y2="72" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="30%" stopColor="#dce5f2" />
                  <stop offset="56%" stopColor="#93a3b8" />
                  <stop offset="82%" stopColor="#e8f0fa" />
                  <stop offset="100%" stopColor="#b5c4d8" />
                </linearGradient>
                <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                  <stop offset="48%" stopColor="rgba(255,255,255,0.85)" />
                  <stop offset="100%" stopColor="rgba(255,255,255,0)" />
                </linearGradient>
                <clipPath id={sheenClipId}>
                  <path d={W_MARK_PATH} />
                </clipPath>
              </defs>
              <g transform={W_OPTICAL_TRANSFORM}>
                <path
                  d={W_MARK_PATH}
                  fill={`url(#${metalGradId})`}
                  className="wavr-opening-fill"
                />
                <g clipPath={`url(#${sheenClipId})`}>
                  <rect
                    className="wavr-opening-sheen"
                    x="10"
                    y="16"
                    width="34"
                    height="68"
                    fill={`url(#${sheenGradId})`}
                  />
                </g>
                <path
                  d={W_MARK_PATH}
                  pathLength={1}
                  className="wavr-opening-outline"
                />
              </g>
            </svg>
            <div className="wavr-opening-footer">
              <span className="wavr-opening-word">wavr</span>
              <div className="wavr-opening-track">
                <div ref={barRef} className="wavr-opening-bar" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div ref={ringRef} className="wavr-opening-ring" aria-hidden="true" />
    </>
  );
}
