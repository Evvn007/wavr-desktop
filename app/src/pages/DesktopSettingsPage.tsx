import { Layers, Monitor, Sliders } from 'lucide-react';
import { useEffect, useState } from 'react';
import { flashSettingApplied } from '@/components/SettingFeedback';
import { PageHeader } from '@/components/PageHeader';
import { desktop, useDesktopSettings, useSetDesktopSettings, type SpotifyCatchupSnapshot } from '@/desktop';
import { usePlayer } from '@/state/player';
import { useLyricsSettings } from '@/lyrics/settings';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

/** Desktop app window and tray/menu bar behaviour. */
export default function DesktopSettingsPage() {
  const settings = useDesktopSettings();
  const set = useSetDesktopSettings();
  const overlayShadow = useLyricsSettings((s) => s.overlayShadow);
  const setOverlayShadow = useLyricsSettings((s) => s.setOverlayShadow);
  const mac = desktop?.platform === 'darwin';
  const [mirror, setMirror] = useState<boolean | null>(null);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const playing = usePlayer(s => s.status === 'playing');
  const [mirrorStatus, setMirrorStatus] = useState<string>('');
  useEffect(() => {
    const read = () =>
      void desktop?.spotifyMirror?.state().then((s) => {
        if (!s) return;
        setMirror(s.enabled);
        setFailedUri(s.enabled && s.status === 'error' && s.uri && /^spotify:track:[a-zA-Z0-9]{22}$/.test(s.uri) ? s.uri : null);
        setMirrorStatus(
          s.status === 'counting'
            ? s.progressObserved ? 'Spotify playback is advancing. Stream credit is unconfirmed.' : 'Spotify reports playback. Waiting for progress.'
            : s.status === 'needs-login'
              ? 'Not counting: sign in to Spotify in wavr first.'
              : s.status === 'error'
                ? `Not counting: ${s.lastError ?? 'Spotify page would not start.'}`
                : s.status === 'loading'
                  ? 'Starting the hidden Spotify player…'
                  : s.deviceRegistered
                    ? 'In Spotify Connect as Web Player (Chrome): the next play will be mirrored and stay the active device.'
                    : 'Ready: the next play will be mirrored.',
        );
      });
    read();
    const t = setInterval(read, 3000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Desktop" back fallback="/settings" />
      <div className={settingsUi.body}>
        <h2 className={settingsUi.sectionHeaderFirst}>Window & Tray</h2>
        <section className={settingsUi.group}>
          <Toggle
            label={mac ? 'Keep in Menu Bar When Closed' : 'Keep in System Tray When Closed'}
            detail={
              mac
                ? 'Closing the window keeps the music playing. Quit from the menu bar icon or with ⌘Q.'
                : 'Closing the window keeps the music playing. Quit from the tray icon.'
            }
            icon={<Monitor size={18} />}
            checked={settings.data?.closeToTray ?? true}
            onChange={(on) => { set.mutate({ closeToTray: on }); flashSettingApplied('Saved', true); }}
          />
        </section>

        <h2 className={settingsUi.sectionHeader}>Mini Player & Floating Lyrics</h2>
        <section className={settingsUi.group}>
          <Toggle
            label="Show Mini Player on Minimize"
            detail="Displays the small draggable song card when wavr is minimized. Turn off to save memory and keep the desktop clear."
            icon={<Layers size={18} />}
            checked={settings.data?.miniPlayerEnabled ?? true}
            onChange={(on) => { set.mutate({ miniPlayerEnabled: on }); flashSettingApplied('Mini Player updated', true); }}
          />
          <div className={`${settingsUi.row} gap-4 hairline-[52px] ${(settings.data?.miniPlayerEnabled ?? true) ? '' : 'opacity-45 pointer-events-none'}`}>
            <span className={settingsUi.rowIcon} aria-hidden="true"><Sliders size={18} /></span>
            <div className={settingsUi.rowText}>
              <span>Mini Player Blur Intensity</span>
              <span className={settingsUi.rowDetail}>Adjust frosted glass blur behind the floating song card.</span>
            </div>
            <div className="flex flex-none items-center gap-3">
              <input
                type="range"
                min={0}
                max={36}
                step={1}
                aria-label="Mini Player Blur Intensity"
                value={settings.data?.miniBlur ?? 22}
                onChange={(e) => { set.mutate({ miniBlur: Number(e.target.value) }); flashSettingApplied(`Mini blur ${e.target.value}px`); }}
                className="h-1.5 w-28 cursor-pointer accent-key"
              />
              <span className="w-10 text-right type-callout-emphasized tabular-nums text-secondary">
                {settings.data?.miniBlur ?? 22}px
              </span>
            </div>
          </div>
          <Toggle
            label="Mini Player Lyrics"
            detail="When wavr is minimized, show a separate transparent floating lyrics card. Turning off frees its renderer memory."
            icon={<Monitor size={18} />}
            checked={settings.data?.miniLyrics ?? true}
            onChange={(on) => { set.mutate({ miniLyrics: on }); flashSettingApplied('Lyrics updated', true); }}
          />
          <Toggle
            label="Mini Player: Lyrics Only"
            detail={
              settings.data?.miniPlayerEnabled === false
                ? 'Turn on Mini Player on Minimize above to use floating lyrics only.'
                : 'When wavr is minimized, show only the synced lyrics — no song card, title or controls. Hover for play controls, double-click to open wavr.'
            }
            icon={<Monitor size={18} />}
            checked={settings.data?.miniLyricsOnly ?? false}
            onChange={(on) => { set.mutate({ miniLyricsOnly: on }); flashSettingApplied(on ? 'Lyrics-only enabled' : 'Sound card restored', true); }}
          />
          <Toggle
            label="Lyrics Overlay Shadow"
            detail="A soft shadow behind the floating lyrics words, so they stay readable over anything on screen. Off for a flat, clean look."
            icon={<Monitor size={18} />}
            checked={overlayShadow}
            onChange={(on) => { setOverlayShadow(on); flashSettingApplied('Shadow updated'); }}
          />
          <Toggle
            label="Lock Mini Player Place"
            detail="Locks the mini player card and the lyrics section where they are, so they cannot be dragged. You can also lock or unlock from the mini player itself."
            icon={<Monitor size={18} />}
            checked={settings.data?.miniPlaceLocked ?? false}
            onChange={(on) => set.mutate({ miniPlaceLocked: on })}
          />
        </section>

        {(desktop?.spotifyMirror || desktop?.spotifyCatchup) && (
          <h2 className={settingsUi.sectionHeader}>Spotify Integration</h2>
        )}
        {desktop?.spotifyMirror && (
          <section className={settingsUi.group}>
            <Toggle
              label="Spotify Background Player"
              detail={`Syncs the current track with a muted Spotify Web Player. Spotify controls playback permission and listening history. Wavr saves its own listening time in Stats / Replay. ${mirrorStatus}`}
              icon={<Monitor size={18} />}
              checked={mirror ?? true}
              onChange={(on) => { setMirror(on); void desktop?.spotifyMirror?.setEnabled(on); }}
            />
            {mirror && failedUri && desktop.openExternal && (
              <div className={settingsUi.row}>
                <button type="button" className={settingsUi.inlineButton} onClick={async () => {
                  const current = await desktop?.spotifyMirror?.state().catch(() => null);
                  if (!current?.enabled || current.status !== 'error' || current.uri !== failedUri) return;
                  const player = usePlayer.getState();
                  if (player.status === 'playing') player.togglePlay();
                  desktop?.openExternal?.(`https://open.spotify.com/track/${failedUri.slice('spotify:track:'.length)}`);
                }}>
                  {playing ? 'Pause Wavr and open in Spotify' : 'Open in Spotify'}
                </button>
              </div>
            )}
          </section>
        )}
        {desktop?.spotifyCatchup && <SpotifyCatchupSection />}
      </div>
    </div>
  );
}

/** Spotify Catchup (Spotishit): plays Spotify misses, sent later, never twice. */
function SpotifyCatchupSection() {
  const [snap, setSnap] = useState<SpotifyCatchupSnapshot | null>(null);
  useEffect(() => {
    const api = desktop?.spotifyCatchup;
    if (!api) return;
    const conn = (navigator as { connection?: { type?: string; saveData?: boolean } }).connection;
    api.setMetered(conn?.type === 'cellular' || conn?.saveData === true);
    const read = () => void api.state().then((v) => v && setSnap(v));
    read();
    const t = setInterval(read, 3000);
    return () => clearInterval(t);
  }, []);
  const api = desktop?.spotifyCatchup;
  if (!api) return null;
  const apply = (p: Promise<SpotifyCatchupSnapshot | null>) => void p.then((v) => v && setSnap(v));
  const pending = snap?.pending ?? [];
  const recent = snap?.recent ?? [];
  const headline = !snap?.enabled
    ? 'Catchup is off'
    : snap.running
      ? `Sending ${snap.running.number} of ${snap.running.total}`
      : pending.length > 0
        ? `${pending.length} ${pending.length === 1 ? 'play' : 'plays'} to send`
        : snap.sentCount > 0
          ? 'All caught up'
          : 'Nothing to send';
  return (
    <section className={settingsUi.group}>
      <div className={settingsUi.row}>
        <div className={settingsUi.rowText}>
          <span>Spotify Catchup</span>
          <span className={settingsUi.rowDetail}>
            {headline}
            {snap?.running
              ? ` · ${snap.running.title || 'Sending'} (${Math.round(snap.running.heardMs / 1000)}s of ${Math.round(snap.running.targetMs / 1000)}s)`
              : snap?.blocker
                ? ` · ${snap.blocker}`
                : ' · Plays Spotify misses show up here'}
          </span>
        </div>
        {pending.length > 0 && snap?.enabled && !snap.running && (
          <button className={settingsUi.inlineButton} onClick={() => apply(api.now())}>
            Catch up now
          </button>
        )}
      </div>
      {pending.map((entry) => (
        <div key={entry.id} className={settingsUi.row}>
          <div className={settingsUi.rowText}>
            <span>{entry.title || 'Spotify play'}</span>
            <span className={settingsUi.rowDetail}>
              {entry.artist} · {Math.round(entry.segments.reduce((a, seg) => a + Math.max(0, seg.endMs - seg.startMs), 0) / 1000)}s · {entry.reason}
            </span>
          </div>
          <button className={settingsUi.inlineButton} onClick={() => apply(api.remove(entry.id))}>
            Remove
          </button>
        </div>
      ))}
      {recent.slice(0, 3).map((done) => (
        <div key={done.id} className={settingsUi.row}>
          <div className={settingsUi.rowText}>
            <span>{done.title || 'Spotify play'}</span>
            <span className={settingsUi.rowDetail}>
              {done.outcome === 'unavailable' ? "Couldn't be played" : `Sent ${Math.round(done.sentMs / 1000)}s`} · {done.artist}
            </span>
          </div>
        </div>
      ))}
      <Toggle
        label="Spotify Catchup"
        detail="Keep missed songs in a queue. Playback only starts when you choose Catch up now while Wavr is idle."
        icon={<Monitor size={18} />}
        checked={snap?.enabled ?? false}
        onChange={(on) => apply(api.setEnabled(on))}
      />
      <Toggle
        label="Use mobile data"
        detail="Send waiting plays on a metered connection too, not only Wi-Fi."
        icon={<Monitor size={18} />}
        checked={snap?.mobileData ?? false}
        onChange={(on) => apply(api.setMobileData(on))}
      />
      <Toggle
        label="Leave out advertisements"
        detail="The hidden Spotify player skips advertisement items where it can, so songs lead to songs."
        icon={<Monitor size={18} />}
        checked={snap?.leaveOutAds ?? true}
        onChange={(on) => apply(api.setLeaveOutAds(on))}
      />
      {pending.length > 0 && (
        <div className={settingsUi.row}>
          <div className={settingsUi.rowText}>
            <span>Remove waiting plays</span>
            <span className={settingsUi.rowDetail}>Sent for as long as you listened. Never twice.</span>
          </div>
          <button className={settingsUi.inlineButton} onClick={() => apply(api.removeAll())}>
            Remove all
          </button>
        </div>
      )}
    </section>
  );
}
