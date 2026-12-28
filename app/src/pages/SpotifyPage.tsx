import { SpotifyMirrorControl } from './SpotifyMirrorControl';
import { SiSpotify } from 'react-icons/si';
import { PageHeader } from '@/components/PageHeader';
import { useSpotifyCatalogue } from '@/data/spotify/catalogue';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';
import { SquareLockup } from '@/components/music/Lockups';
import { EmptyState, LoadError, NeedsExtension, stateStyles } from '@/components/music/States';
import type { MusicItem } from '@/data/music/types';
import { useSpotifyPlaylists } from '@/data/spotify/queries';
import { useExtension } from '@/extension/useExtension';
import { openSpotifySignIn, useRefreshSpotifyAuth, useSetSpotifyConnected, useSpotifyAuth } from '@/extension/useSpotifyAuth';
import { PlainSkeleton } from '@/skeletons/PageSkeletons';
import { seeAllGrid } from './pageStyles';

/**
 * The signed-in Spotify account's playlists (SpotifyLibraryScreen): this page
 * is only the way in; a playlist opens as an ordinary playlist page whose
 * songs are matched to YouTube Music.
 */
function CatalogueToggles() {
  const on = useSpotifyCatalogue((s) => s.on);
  const setOn = useSpotifyCatalogue((s) => s.setOn);
  return (
    <div className="mx-(--body-gutter) mb-4 flex flex-col gap-3">
      <section className={settingsUi.group}>
        <Toggle label="Spotify is the catalogue" detail="Home, Search and Library come from Spotify. Convert plays the artist's official video." icon={<SiSpotify size={18} />} checked={on} onChange={setOn} />
      </section>
      <SpotifyMirrorControl label="Mirror plays to Spotify" />
    </div>
  );
}

export default function SpotifyPage() {
  const extension = useExtension();
  const auth = useSpotifyAuth();
  const playlists = useSpotifyPlaylists();
  const connect = useSetSpotifyConnected();
  const retry = useRefreshSpotifyAuth();

  if (extension.state === 'missing') return <NeedsExtension what="your Spotify playlists" />;
  if (auth.state === 'checking') return <PlainSkeleton />;
  if (auth.state === 'unavailable') {
    return (
      <>
        <PageHeader title="Spotify" /><CatalogueToggles />
        <EmptyState title="Update the extension" detail="This version of the wavr extension doesn’t include Spotify yet." />
      </>
    );
  }
  const state = auth.auth;
  if (!state.signedIn) {
    const [title, detail, action] = !state.browserSignedIn
      ? ['Sign in to Spotify', 'Sign in inside wavr — your playlists, Liked Songs and Canvas come with you. Nothing else needs a login.', 'Sign In']
      : !state.connected
        ? ['Spotify is disconnected', 'You’re signed in to Spotify in this browser. Connect to see your playlists here.', 'Connect']
        : ['Couldn’t read your Spotify account', state.problem ?? 'Spotify didn’t answer.', 'Try Again'];
    return (
      <>
        <PageHeader title="Spotify" /><CatalogueToggles />
        <div className={stateStyles.state}>
          <p className={stateStyles.title}>{title}</p>
          <p className={stateStyles.detail}>{detail}</p>
          <button
            className={stateStyles.button}
            disabled={connect.isPending || retry.isPending}
            onClick={() =>
              !state.browserSignedIn ? openSpotifySignIn() : !state.connected ? connect.mutate(true) : retry.mutate()
            }
          >
            {action}
          </button>
        </div>
      </>
    );
  }
  if (playlists.isError && !playlists.data) {
    return (
      <>
        <PageHeader title="Spotify" /><CatalogueToggles />
        <LoadError error={playlists.error} onRetry={() => void playlists.refetch()} />
      </>
    );
  }
  if (!playlists.data) {
    return (
      <>
        <PageHeader title="Spotify" /><CatalogueToggles />
        <PlainSkeleton />
      </>
    );
  }

  const items: MusicItem[] = playlists.data.map((p) => ({
    kind: 'spotify-playlist',
    id: p.id,
    title: p.name,
    subtitle: p.owner ?? 'Spotify',
    artists: [],
    album: null,
    thumbnail: p.imageUrl,
    wide: false,
    durationSec: null,
    explicit: false,
  }));
  return (
    <>
      <PageHeader title="Spotify" />
      <CatalogueToggles />
      <h2 className="mx-(--body-gutter) mb-2 type-title-2-emphasized">Playlists</h2>
      {!items.length && <EmptyState title="No playlists yet" />}
      <ul className={seeAllGrid}>
        {items.map((item) => (
          <li key={item.id}>
            <SquareLockup item={item} />
          </li>
        ))}
      </ul>
    </>
  );
}
