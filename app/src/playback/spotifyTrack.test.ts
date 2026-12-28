import { describe, expect, it } from 'vitest';
import type { SpotifyMirrorSnapshot } from '@/desktop';
import { currentSpotifyId, preferSpotifyCard, spotifyHandoffUrl, spotifyMirrorUri } from './spotifyTrack';

const a = 'a'.repeat(22);
const b = 'b'.repeat(22);
const local = { videoId: 'videoA', spotifyId: a };
const next = { videoId: 'videoB', spotifyId: b };
const uri = 'spotify:track:' + a;
const other = 'spotify:track:' + b;
const playing: SpotifyMirrorSnapshot = {
  enabled: true, sourceVideoId: local.videoId, status: 'counting', uri, landed: true, ad: false, lastError: null,
  pageActive: true, pageUri: uri, pagePaused: false, pageBuffering: false,
};

describe('Spotify and wavr card selection', () => {
  it('does not borrow a new queue row while the previous song still plays', () => {
    expect(spotifyMirrorUri({ videoId: local.videoId }, next)).toBeNull();
    expect(spotifyMirrorUri({ videoId: 'spotify:' + a }, next)).toBe(uri);
    expect(spotifyMirrorUri({ videoId: 'cut', aliasVideoIds: [local.videoId] }, local)).toBe(uri);
    expect(currentSpotifyId({ videoId: local.videoId }, next, playing)).toBe(a);
    expect(currentSpotifyId({ videoId: next.videoId }, null, playing)).toBeNull();
  });

  it('only yields wavr to an exact match for this selection', () => {
    expect(preferSpotifyCard(playing, local)).toBe(true);
    expect(preferSpotifyCard(playing, next)).toBe(false);
    expect(preferSpotifyCard(playing, { ...local, spotifyId: b })).toBe(false);
    expect(preferSpotifyCard({ ...playing, pageUri: other }, local)).toBe(false);
    expect(preferSpotifyCard({ ...playing, pageActive: null }, local)).toBe(false);
    expect(preferSpotifyCard({ ...playing, pageBuffering: true }, local)).toBe(false);
    expect(preferSpotifyCard({ ...playing, ad: true }, local)).toBe(false);
    expect(preferSpotifyCard({ ...playing, status: 'error' }, local)).toBe(false);
    expect(preferSpotifyCard(null, local)).toBe(false);
  });

  it('opens only the requested Spotify track on failure and refuses stale or malformed handoffs', () => {
    const refused = { ...playing, pageUri: other, status: 'error' as const, landed: false };
    expect(spotifyHandoffUrl(refused, local)).toBe('https://open.spotify.com/track/' + a);
    expect(spotifyHandoffUrl(refused, next)).toBeNull();
    expect(spotifyHandoffUrl({ ...refused, uri: uri + '?bad' }, local)).toBeNull();
    expect(spotifyHandoffUrl(playing, local)).toBeNull();
  });
});
