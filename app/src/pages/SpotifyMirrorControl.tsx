import { useEffect, useState } from 'react';
import { SiSpotify } from 'react-icons/si';
import { desktop, type SpotifyMirrorSnapshot } from '@/desktop';
import { openCurrentInSpotify } from '@/playback/openSpotify';
import { spotifyHandoffUrl } from '@/playback/spotifyTrack';
import { usePlayer } from '@/state/player';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

function description(s: SpotifyMirrorSnapshot | null): string {
  switch (s?.status) {
    case 'off': return 'The Spotify background player is off.';
    case 'needs-login': return 'Sign in to Spotify in wavr first.';
    case 'error': return s.lastError ?? 'Spotify could not start this song.';
    case 'paused': return 'Paused with wavr.';
    case 'loading': return s.pageBuffering ? 'Spotify is buffering.' : 'Waiting for Spotify to play the selected song.';
    case 'counting': return 'Spotify reports this song playing. Only Spotify can confirm stream counts.';
    case 'idle': return 'A muted Spotify Web Player will try to play the same song when you listen in wavr.';
    default: return 'Checking Spotify playback…';
  }
}

export function SpotifyMirrorControl({ label }: { label: string }) {
  const api = desktop?.spotifyMirror;
  const [snapshot, setSnapshot] = useState<SpotifyMirrorSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const current = usePlayer((s) => s.nowPlaying);
  const row = usePlayer((s) => s.queue[s.index]?.track);

  useEffect(() => {
    if (!api || busy) return;
    let cancelled = false;
    const read = async () => {
      const s = await api.state().catch(() => null);
      if (cancelled) return;
      setSnapshot(s);
      setUnavailable(!s);
    };
    void read();
    const timer = setInterval(() => void read(), 3000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [api, busy]);

  if (!api) return null;
  const change = async (on: boolean) => {
    setBusy(true);
    const s = await api.setEnabled(on).catch(() => null);
    setUnavailable(!s);
    if (s) setSnapshot(s);
    setBusy(false);
  };
  const target = spotifyHandoffUrl(snapshot, current, row) && snapshot?.uri;
  return (
    <section className={settingsUi.group}>
      <Toggle
        label={label}
        detail={unavailable ? 'Spotify playback status unavailable.' : description(snapshot)}
        icon={<SiSpotify size={18} />}
        checked={snapshot?.enabled ?? false}
        disabled={busy || !snapshot}
        onChange={(on) => void change(on)}
      />
      {target && desktop?.openExternal && (
        <div className={settingsUi.row + ' gap-3'}>
          <span className={settingsUi.rowText}>
            <span className="truncate">{current?.title}</span>
            <span className={settingsUi.rowDetail}>Pause wavr and open this song. Press Play in Spotify.</span>
          </span>
          <button type="button" className={settingsUi.secondaryButton} onClick={() => void openCurrentInSpotify(target)}>
            Open Spotify
          </button>
        </div>
      )}
    </section>
  );
}
