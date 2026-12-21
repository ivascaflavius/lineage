// What the player, and nature, can do to the planet. Never to a species.
import { ACTIONS as A, NATURE } from '../config.js';
import { COUNT, NEIGHBOURS } from './world.js';
import { buryExtinct } from './life.js';

// target: 'none' acts on the whole planet, 'region' and 'border' need a choice.
export const TARGET = { warm: 'none', cool: 'none', raise: 'region', flood: 'region', wall: 'border', bloom: 'region', volcano: 'none', asteroid: 'region' };

export function canApply(sim, type, a, b) {
  const w = sim.world;
  if (!TARGET[type]) return false;
  if (TARGET[type] !== 'none' && !(a >= 0 && a < COUNT)) return false;
  if (type === 'raise') return !w.isLand(a);
  if (type === 'flood') return w.isLand(a);
  if (type === 'wall') return NEIGHBOURS[a].includes(b) && !w.blocked(a, b);
  return true;
}

function newIslands(sim, rng, count) {
  const w = sim.world, made = [];
  for (let k = 0; k < count; k++) {
    const sea = [];
    for (let i = 0; i < COUNT; i++) if (!w.isLand(i)) sea.push(i);
    if (sea.length <= 1) break;
    const r = rng.pick(sea);
    w.setLand(r, A.raise.height);
    made.push(r);
  }
  return made;
}

export function applyAction(sim, type, a = null, b = null) {
  if (!canApply(sim, type, a, b)) return false;
  const w = sim.world, t = sim.tick;
  const detail = { action: type, a, b };
  if (type === 'warm' || type === 'cool') w.offsets.push({ d: A[type].delta, from: t, to: null, ease: A[type].ease });
  if (type === 'raise') { w.setLand(a, A.raise.height); for (const n of NEIGHBOURS[a]) w.nudge(n, A.raise.neighbour); }
  if (type === 'flood') w.setSea(a, A.flood.depth);
  if (type === 'wall') w.walls.push({ a, b, to: t + A.wall.ticks });
  if (type === 'bloom') w.boosts.push({ r: [a, ...NEIGHBOURS[a]], f: A.bloom.factor, to: t + A.bloom.ticks });
  if (type === 'volcano') {
    w.offsets.push({ d: A.volcano.cold, from: t, to: t + A.volcano.coldTicks, ease: 0 });
    w.offsets.push({ d: A.volcano.warm, from: t + A.volcano.coldTicks, to: t + A.volcano.coldTicks + A.volcano.warmTicks, ease: 0 });
    detail.made = newIslands(sim, sim.natureRng, A.volcano.islands);
  }
  if (type === 'asteroid') {
    w.offsets.push({ d: A.asteroid.cold, from: t, to: t + A.asteroid.coldTicks, ease: 0 });
    w.boosts.push({ r: null, f: A.asteroid.dim, to: t + A.asteroid.dimTicks });
    for (const s of sim.living) {
      if (!s.pops.some((p) => p.r === a)) continue;
      const left = s.pops.filter((p) => p.r !== a);
      if (!left.length) { s.last = s.pops[0].g.slice(); s.cause = 'impact'; }
      s.pops = left;
    }
    buryExtinct(sim);
  }
  w.refresh(t);
  sim.actions.push([t, type, a, b]);
  sim.emit('action', detail);
  return true;
}

// Mild natural events, announced ahead of time.
const KINDS = ['chill', 'thaw', 'upwelling', 'drought', 'island'];

export function nature(sim) {
  if (!sim.opts.nature) return;
  const { world: w, natureRng: rng, tick } = sim;
  if (!sim.omen) {
    const wait = sim.natureNext;
    if (tick < wait - NATURE.warnTicks) return;
    const kind = rng.pick(KINDS);
    sim.omen = { kind, at: wait, r: rng.int(COUNT) };
    sim.emit('omen', { kind, r: sim.omen.r });
    return;
  }
  if (tick < sim.omen.at) return;
  const { kind, r } = sim.omen;
  sim.omen = null;
  sim.natureNext = tick + Math.round(NATURE.every * rng.range(1 - NATURE.jitter, 1 + NATURE.jitter));
  const around = [r, ...NEIGHBOURS[r]];
  let where = r;
  if (kind === 'chill' || kind === 'thaw') {
    w.offsets.push({ d: kind === 'chill' ? -NATURE.spellDelta : NATURE.spellDelta, from: tick, to: tick + NATURE.spellTicks, ease: 0 });
  } else if (kind === 'island') {
    const made = newIslands(sim, rng, 1);
    if (made.length) where = made[0];
  } else {
    w.boosts.push({ r: around, f: kind === 'upwelling' ? NATURE.bloomFactor : NATURE.droughtFactor, to: tick + NATURE.bloomTicks });
  }
  w.refresh(tick);
  sim.emit('nature', { kind, r: where });
}
