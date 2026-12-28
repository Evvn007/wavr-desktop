// Ordered vertices in a square design space. The renderer closes the last edge.
const outlines = {
  diamond: [[0, -0.74], [.59, -.74], [1, -.18], [.5, .38], [0, .94], [-.5, .38], [-1, -.18], [-.59, -.74]],
  heart: [[0, -.45], [.23, -.72], [.53, -.81], [.83, -.69], [1, -.39], [.95, -.05],
    [.7, .29], [0, .94], [-.7, .29], [-.95, -.05], [-1, -.39], [-.83, -.69], [-.53, -.81], [-.23, -.72]],
  crown: [[-.76, .68], [-1, -.58], [-.47, -.03], [0, -.9], [.47, -.03], [1, -.58],
    [.76, .68], [0, .68]],
  star: [[0, -1], [.25, -.34], [.96, -.3], [.4, .13], [.59, .82],
    [0, .44], [-.59, .82], [-.4, .13], [-.96, -.3], [-.25, -.34]],
  crescent: [[.53, -.91], [.04, -.97], [-.43, -.77], [-.74, -.41], [-.82, .04],
    [-.68, .5], [-.31, .85], [.15, .96], [.65, .8], [.14, .66], [-.16, .31],
    [-.21, -.14], [.02, -.6]],
  butterfly: [[0,-.23],[.44,-.7],[.96,-.86],[.92,-.28],[.58,.06],[.8,.46],[.6,.82],[.22,.65],[0,.22],[-.22,.65],[-.6,.82],[-.8,.46],[-.58,.06],[-.92,-.28],[-.96,-.86],[-.44,-.7]],
  bolt: [[.08,-1],[-.68,.12],[-.09,.12],[-.39,1],[.71,-.28],[.13,-.28],[.46,-1]],
  paperPlane: [[-.98,-.12],[.98,-.84],[.42,.84],[-.01,.44],[-.39,.8],[-.37,.15],[.57,-.55],[-.53,.07]],
  lotus: [[0,.77],[-.59,.64],[-1,.18],[-.6,.18],[-.76,-.5],[-.29,-.24],[0,-.95],[.29,-.24],[.76,-.5],[.6,.18],[1,.18],[.59,.64]],
  cat: [[-.85,-.89],[-.35,-.5],[.35,-.5],[.85,-.89],[.8,-.1],[.93,.25],[.64,.65],[0,.84],[-.64,.65],[-.93,.25],[-.8,-.1]],
  tulip: [[0,.87],[-.54,.53],[-.72,-.76],[-.28,-.32],[0,-.97],[.28,-.32],[.72,-.76],[.54,.53]],
  mountain: [[-1,.61],[-.56,-.19],[-.31,.13],[.14,-.85],[.56,.01],[.73,-.26],[1,.61],[0,.61]],
  maple: [[0,-1],[.21,-.49],[.46,-.64],[.36,-.03],[.94,-.34],[.77,.04],[1,.14],[.36,.53],[.46,.74],[.09,.64],[0,1],[-.09,.64],[-.46,.74],[-.36,.53],[-1,.14],[-.77,.04],[-.94,-.34],[-.36,-.03],[-.46,-.64],[-.21,-.49]],
  dove: [[-.98,.02],[-.54,-.16],[-.18,.02],[-.36,-.88],[.17,-.55],[.43,-.03],[.97,-.26],[.69,.28],[.98,.64],[.27,.46],[-.14,.61],[-.54,.32]],
  sparkle: [[0,-1],[.19,-.27],[.85,0],[.19,.27],[0,1],[-.19,.27],[-.85,0],[-.19,-.27]],
  whale: [[-.99,.08],[-.78,-.3],[-.41,-.44],[.09,-.34],[.54,.04],[.46,-.48],[.94,-.72],[.85,-.29],[.99,.07],[.64,.13],[.33,.53],[-.31,.69],[-.82,.49]],
} as const;

export type CelestialPatternId = keyof typeof outlines;
export const CELESTIAL_PATTERNS = Object.keys(outlines) as CelestialPatternId[];

export function getPatternDot(pattern: CelestialPatternId, step: number, aspect: number) {
  const points = outlines[pattern];
  const [x, y] = points[step % points.length]!;
  const radius = Math.min(.34 * aspect, .29);
  return { x: .5 + x * radius / aspect, y: .49 + y * radius, pointsInShape: points.length };
}

interface Star {
  shapeId: number;
  exitingAt: number | null;
}

// Shape dots never compete for the ten slots in the free-flowing trail.
export function scheduleFades(nodes: Star[], now: number) {
  const active = nodes.at(-1)?.shapeId ?? 0;
  // Keep the previous section attached until the new one has a segment of its own.
  if (nodes.length > 1 && nodes.at(-2)?.shapeId !== active) return;
  let trail = 0;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]!;
    if (node.exitingAt !== null) continue;
    if (node.shapeId !== active) {
      node.exitingAt = now + (node.shapeId ? 1800 : 650);
    } else if (!active && ++trail > 10) {
      node.exitingAt = now;
    }
  }
}
