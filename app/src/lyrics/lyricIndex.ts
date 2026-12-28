/** Last line at or before the playhead, including explicit gaps and tied timestamps. */
export function lyricIndex(lines: readonly { timeMs: number }[], ms: number): number {
  let lo = 0, hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid]!.timeMs <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
