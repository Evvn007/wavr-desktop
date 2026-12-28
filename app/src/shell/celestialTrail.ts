export interface SkyPoint { x: number; y: number; above: boolean }

// Choose a short step around the last word. Penalize crowding and direct backtracking,
// but leave room for the faint diagonal links seen in the reference.
export function nextStar(history: readonly SkyPoint[], aspect: number, random = Math.random): SkyPoint {
  const prev = history.at(-1);
  if (!prev) return { x: .44 + .12 * random(), y: .46 + .1 * random(), above: false };
  let best = prev;
  let score = -Infinity;
  const unit = Math.min(1, aspect);
  for (let i = 0; i < 24; i++) {
    const angle = (i + random()) * Math.PI / 12;
    const step = (.145 + .12 * random()) * unit;
    const x = prev.x + Math.cos(angle) * step / aspect;
    const y = prev.y + Math.sin(angle) * step;
    if (x < .14 || x > .86 || y < .23 || y > .76) continue;
    let clearance = .21;
    for (let j = Math.max(0, history.length - 7); j < history.length - 1; j++) {
      const other = history[j]!;
      clearance = Math.min(clearance, Math.hypot((other.x - x) * aspect, other.y - y) / unit);
    }
    const dy = y - prev.y;
    const rank = clearance * 3 + random() * .21 + Math.min(.09, Math.abs(dy));
    if (rank > score) {
      best = { x, y, above: y < .36 || (y < .65 && dy < 0) };
      score = rank;
    }
  }
  return best;
}

export function extraLinks(history: readonly SkyPoint[], target: SkyPoint, aspect: number) {
  const links: number[] = [];
  for (let i = history.length - 2; i >= Math.max(0, history.length - 7); i--) {
    const other = history[i]!;
    if (Math.hypot((other.x - target.x) * aspect, other.y - target.y) < .39 * Math.min(1, aspect)) {
      links.push(history.length - i);
      if (links.length === 2) break;
    }
  }
  return links;
}
