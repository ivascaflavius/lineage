// The event log, and the slow patterns only visible across many ticks:
// mass extinctions, radiations and convergence.
import { CONVERGENCE, MASS_EXTINCTION as M, RADIATION } from '../config.js';
import { averageGenes, geneDistance } from './life.js';

export const extinctionsSince = (sim, tick) => {
  let n = 0;
  for (let i = sim.deaths.length - 1; i >= 0 && sim.deaths[i] > tick; i--) n++;
  return n;
};

// When the lineages of two species parted, and the first species of the split.
export function partedAt(sim, a, b) {
  const seen = new Map();
  for (let s = a, below = null; s; below = s, s = sim.species[s.parent]) seen.set(s.id, below);
  for (let s = b, below = null; s; below = s, s = sim.species[s.parent]) {
    if (!seen.has(s.id)) continue;
    const other = seen.get(s.id);
    return [below, other].filter(Boolean).sort((p, q) => p.birth - q.birth)[0];
  }
  return null;
}

export function watchPatterns(sim) {
  const { tick } = sim;
  sim.counts.push(sim.living.length);
  if (sim.counts.length > M.window + 1) sim.counts.shift();

  const before = Math.max(...sim.counts);
  const lost = extinctionsSince(sim, tick - M.window);
  if (sim.crisis === null) {
    if (before >= M.minLiving && lost >= M.share * before && sim.living.length < before) {
      sim.crisis = tick;
      sim.emit('mass', { lost, before });
    }
  } else if (tick - sim.crisis > M.window && lost < M.share * before * 0.5) {
    sim.crisis = null;
  }

  if (tick >= sim.burstUntil) {
    let births = 0;
    for (let i = sim.species.length - 1; i > 0 && sim.species[i].birth > tick - RADIATION.window; i--) births++;
    if (births >= RADIATION.births) {
      sim.burstUntil = tick + RADIATION.quiet;
      sim.emit('radiation', { births, id: sim.species.at(-1).id });
    }
  }

  if (tick % CONVERGENCE.checkEvery) return;
  const list = sim.living.map((s) => ({ s, g: averageGenes(s.pops) }));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a.s.guild !== b.s.guild) continue;
      if (geneDistance(a.g, b.g) >= CONVERGENCE.distance) continue;
      const split = partedAt(sim, a.s, b.s), parted = split.birth;
      if (tick - parted < CONVERGENCE.apart) continue;
      if (Math.min(geneDistance(a.g, split.origin), geneDistance(b.g, split.origin)) < CONVERGENCE.moved) continue;
      const key = `${a.s.id}-${b.s.id}`;
      if (sim.converged.includes(key)) continue;
      sim.converged.push(key);
      sim.emit('convergence', { id: a.s.id, other: b.s.id, parted });
    }
  }
}
