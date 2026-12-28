import { desktop } from '@/desktop';
import { connectPlayer, isRemote, usePlayer } from '@/state/player';
import { toast } from '@/state/toast';
import { spotifyHandoffUrl } from './spotifyTrack';

/** The listener chose to switch apps. Re-read both players in case they skipped since seeing the button. */
export async function openCurrentInSpotify(expectedUri: string): Promise<void> {
  const snap = await desktop?.spotifyMirror?.state().catch(() => null);
  const { nowPlaying, queue, index, status } = usePlayer.getState();
  const url = spotifyHandoffUrl(snap ?? null, nowPlaying, queue[index]?.track);
  if (!url || expectedUri !== snap?.uri || !desktop?.openExternal || isRemote()) {
    toast('Could not switch players. Check the current song in wavr.');
    return;
  }
  if (status === 'playing' || status === 'buffering' || status === 'loading') connectPlayer.pause();
  desktop.openExternal(url);
}
