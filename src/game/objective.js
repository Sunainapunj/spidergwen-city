// Route objective logic (pure): which marked anchor to aim at next to get from the current roof to the destination.
// HOPS is the verified web-swing graph (tests/route.test.mjs runs a bot over every hop): each edge is ONE swing from roof
// `from` to roof `to`, hung from the anchor `via`.
const ROOFS = ['about', 'projects', 'work', 'contact'];
// every tower is ONE direct swing from the start roof and from every other tower, hung from the destination's own rooftop
// billboard (tests/character.test.mjs 'ALL routes arrive' and tests/route.test.mjs check each edge with real rope physics)
export const HOPS = [
  ...ROOFS.map((to) => ({ from: 'home', to, via: `mast:${to}` })),
  ...ROOFS.flatMap((from) => ROOFS.filter((to) => to !== from).map((to) => ({ from, to, via: `mast:${to}` }))),
];

/** Shortest hop sequence from -> to (breadth-first). Returns [] when already there, null when unreachable. */
export function routeTo(from, to, hops = HOPS) {
  if (from === to) return [];
  const prev = new Map([[from, null]]);
  const q = [from];
  while (q.length) {
    const cur = q.shift();
    for (const h of hops) {
      if (h.from !== cur || prev.has(h.to)) continue;
      prev.set(h.to, h);
      if (h.to === to) {
        const path = [];
        for (let n = to; prev.get(n); n = prev.get(n).from) path.unshift(prev.get(n));
        return path;
      }
      q.push(h.to);
    }
  }
  return null;
}

/** The next anchor to aim at, the roofs still to cross, and a 0..1 progress along the planned route. */
export function nextObjective(currentRoof, destination, hops = HOPS) {
  const path = routeTo(currentRoof || 'home', destination, hops);
  if (!path) return { anchorId: null, remaining: null, next: null, path: null };
  return { anchorId: path.length ? path[0].via : null, remaining: path.length, next: path.length ? path[0].to : null, path };
}
