import type { ThreeBandEQ } from './eq';

type LowShelf = Pick<ThreeBandEQ, 'setGainAt' | 'rampGain'>;

/** Trade the sub on the beat. A full-bar linear dB cross leaves both
 * shelves deeply cut on the kick itself. Open the new low end just before
 * the beat and close the old one immediately after, without boosting. */
export function bassSwap(outgoing: LowShelf, incoming: LowShelf, start: number,
  beat: number, beatSec: number, cut: number, centreDb = -0.8) {
  const side = Math.min(beatSec * .7, (beat - start) * .85);
  incoming.setGainAt('low', cut, start);
  incoming.rampGain('low', cut, centreDb, beat - side, side);
  incoming.rampGain('low', centreDb, 0, beat, side);
  outgoing.rampGain('low', 0, centreDb, beat - side, side);
  outgoing.rampGain('low', centreDb, cut, beat, side);
}
