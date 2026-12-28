import type { SpotifyMirrorSnapshot } from '@/desktop';

interface Row {
  videoId: string;
  spotifyId?: string | null;
  aliasVideoIds?: readonly string[];
}

const validId = /^[A-Za-z0-9]{22}$/;
const fromUri = (uri: string | null | undefined) => /^spotify:track:([A-Za-z0-9]{22})$/.exec(uri ?? '')?.[1] ?? null;

/** A queue index can move before the old NowPlaying is replaced. Never borrow the next row's ID. */
export function spotifyMirrorUri(np: Row | null, row?: Row | null): string | null {
  if (!np) return null;
  if (np.spotifyId && validId.test(np.spotifyId)) return 'spotify:track:' + np.spotifyId;
  for (const key of [np.videoId, ...(np.aliasVideoIds ?? [])]) {
    const id = /^spotify:([A-Za-z0-9]{22})$/.exec(key)?.[1];
    if (id) return 'spotify:track:' + id;
  }
  if (row?.spotifyId && validId.test(row.spotifyId) &&
    (row.videoId === np.videoId || np.aliasVideoIds?.includes(row.videoId))) {
    return 'spotify:track:' + row.spotifyId;
  }
  return null;
}

/** A counterpart found by search belongs only to the selection that requested it. */
export function currentSpotifyId(np: Row | null, row?: Row | null, snap?: SpotifyMirrorSnapshot | null): string | null {
  const explicit = fromUri(spotifyMirrorUri(np, row));
  if (explicit) return explicit;
  return np && snap?.sourceVideoId === np.videoId ? fromUri(snap.uri) : null;
}

export function mirrorMatches(snap: SpotifyMirrorSnapshot | null, np: Row | null, row?: Row | null): boolean {
  return !!np && !!snap && snap.sourceVideoId === np.videoId && !!fromUri(snap.uri) &&
    fromUri(snap.uri) === currentSpotifyId(np, row, snap);
}

export function preferSpotifyCard(snap: SpotifyMirrorSnapshot | null, np: Row | null, row?: Row | null): boolean {
  return !!snap && snap.enabled && !snap.failure && snap.status === 'counting' && snap.landed &&
    snap.pageActive === true && snap.pagePaused === false && snap.pageBuffering === false && !snap.ad &&
    snap.pageUri === snap.uri && mirrorMatches(snap, np, row);
}

export function spotifyHandoffUrl(snap: SpotifyMirrorSnapshot | null, np: Row | null, row?: Row | null): string | null {
  if (!snap?.enabled || snap.status !== 'error' || !mirrorMatches(snap, np, row)) return null;
  return 'https://open.spotify.com/track/' + fromUri(snap.uri);
}
