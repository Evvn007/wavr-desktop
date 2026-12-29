// Equal power assumes unrelated signals. Leave a little headroom for
// correlated kick drums while preserving unity outside the overlap.
export function mixGains(x: number): [number, number] {
  if (x <= 0) return [1, 0];
  if (x >= 1) return [0, 1];
  // Ease the outer quarter of each fade into the existing linear centre.
  // Zero slope at silence, unity slope at the join, unchanged beat pivot.
  const edge = Math.min(x, 1 - x);
  const u = edge * 4;
  const eased = u < 1 ? edge * u * (2 - u) : edge;
  const angle = (x < .5 ? eased : 1 - eased) * Math.PI / 2;
  const trim = 1 - .085 * Math.sin(Math.PI * x) ** 2;
  return [Math.cos(angle) * trim, Math.sin(angle) * trim];
}

// Schedule both decks from one clock. Linear interpolation between these
// points stays inside the power budget, even when the tempo is changing.
export function rampMix(out: AudioParam, incoming: AudioParam, start: number, end: number, a: number, b: number) {
  for (let step = 1; step <= 12; step++) {
    const t = step / 12;
    const at = step === 12 ? end : start + (end - start) * t;
    const [left, right] = mixGains(a + (b - a) * t);
    out.linearRampToValueAtTime(left, at);
    incoming.linearRampToValueAtTime(right, at);
  }
}

// The worklet and element play the SAME signal here. Complementary gain,
// not two equal-power envelopes, keeps their sum at unity throughout.
export const HANDOVER_SEC = .054;
export function handover(param: AudioParam, start: number, rising: boolean) {
  param.setValueAtTime(rising ? 0 : 1, start);
  for (let i = 1; i <= 12; i++) {
    const u = i / 12;
    const gain = u * u * (3 - 2 * u);
    param.linearRampToValueAtTime(rising ? gain : 1 - gain, start + u * HANDOVER_SEC);
  }
}
