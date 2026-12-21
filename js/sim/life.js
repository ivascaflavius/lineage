// Populations: growth, selection, migration, extinction and new species.
import { LIFE, OXYGEN, SPECIATION, TREE } from '../config.js';
import { COUNT, NEIGHBOURS, clamp } from './world.js';
import { childLook, founderLook } from '../creature/genome.js';

export const TEMP = 0, LAND = 1, SIZE = 2, DEFENCE = 3, MOBILITY = 4;
const NICHE = 2 * LIFE.nicheWidth ** 2;

export const prefersT = (g) => g[TEMP] * 50 - 10;

export function matchParts(world, o2, g, r) {
  const dT = (world.T[r] - prefersT(g)) / LIFE.tempTolerance;
  const need = g[SIZE] * LIFE.oxygenNeed;
  return {
    climate: Math.exp(-dT * dT / 2),
    habitat: clamp(LIFE.habitatFloor + (world.isLand(r) ? g[LAND] : 1 - g[LAND]), 0, 1),
    oxygen: o2 >= need ? 1 : Math.max(0, 1 - (need - o2) / LIFE.oxygenSlack),
    dT,
  };
}

export function matchOf(world, o2, g, r) {
  const m = matchParts(world, o2, g, r);
  return m.climate * m.habitat * m.oxygen;
}

const predOf = (B, guild, g) => (guild === 2 || B[guild] <= 0 ? 0
  : Math.min(LIFE.predMax, LIFE.predRate * B[guild + 1] / (0.2 * B[guild])) * (1 - LIFE.predDefence * g[DEFENCE] - LIFE.predMobility * g[MOBILITY]));

const costOf = (g) => LIFE.costDefence * g[DEFENCE] + LIFE.costMobility * g[MOBILITY] + LIFE.costSize * g[SIZE];

function loadOf(rivals, g, skip) {
  let sum = 0;
  for (let i = 0; i < rivals.length; i++) {
    const p = rivals[i];
    if (p === skip) continue;
    const a = p.g[2] - g[2], b = p.g[3] - g[3], c = p.g[4] - g[4];
    sum += p.n * (LIFE.loadBase + LIFE.loadNiche * Math.exp(-(a * a + b * b + c * c) / NICHE));
  }
  return sum;
}

export function geneDistance(a, b) {
  let s = 0;
  for (let i = 0; i < 5; i++) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
}

export function averageGenes(pops) {
  const out = [0, 0, 0, 0, 0];
  for (const p of pops) for (let i = 0; i < 5; i++) out[i] += p.g[i] / pops.length;
  return out;
}

export const biomassOf = (s) => s.pops.reduce((t, p) => t + p.n, 0);

// Index of every population by region and guild, with biomass totals.
export function indexRegions(sim) {
  const at = Array.from({ length: COUNT }, () => [[], [], []]);
  const B = Array.from({ length: COUNT }, () => [0, 0, 0]);
  for (const s of sim.living) for (const p of s.pops) { at[p.r][s.guild].push(p); B[p.r][s.guild] += p.n; }
  return { at, B };
}

export function addSpecies(sim, { parent, guild, pops, how }) {
  const id = sim.species.length;
  const origin = averageGenes(pops), land = origin[LAND];
  const look = parent ? childLook(sim.seed, id, guild, land, parent) : founderLook(sim.seed, id, guild, land);
  const s = {
    id, parent: parent ? parent.id : null, guild, how, birth: sim.tick, death: null, cause: null,
    name: look.name, cosmetic: look.cosmetic, origin, pops, apart: 0, last: null, hist: '', peak: 0,
  };
  sim.species.push(s);
  sim.living.push(s);
  sim.emit(how === 'start' ? 'start' : 'birth', { id, how });
  return s;
}

// Why a population that just died was failing, for the species' obituary.
function causeOf(sim, p, guild, pred, crowd) {
  const m = matchParts(sim.world, sim.o2, p.g, p.r);
  const list = [
    [1 - m.climate, m.dT < 0 ? 'cold' : 'heat'],
    [1 - m.habitat, sim.world.isLand(p.r) ? 'stranded' : 'drowned'],
    [1 - m.oxygen, 'oxygen'],
    [pred, 'hunted'],
    [guild > 0 && crowd > 3 ? 0.6 : 0, 'hunger'],
    [Math.min(0.5, crowd * 0.25), 'crowded'],
  ];
  return list.sort((a, b) => b[0] - a[0])[0][1];
}

export function growAndSelect(sim) {
  const { world, rng, o2, landfall } = sim;
  const { at, B } = indexRegions(sim);
  let producers = 0, consumers = 0;
  const next = [];
  for (const s of sim.living) {
    const guild = s.guild;
    for (const p of s.pops) {
      const r = p.r, b = B[r], g = p.g;
      const K = Math.max(0.01, guild === 0 ? LIFE.capProducer * world.prod[r] : guild === 1 ? LIFE.capGrazer * b[0] : LIFE.capHunter * b[1]);
      const pred = predOf(b, guild, g);
      const others = loadOf(at[r][guild], g, p);
      const load = others + p.n; // its own share has distance 0, so weight 1
      const f = matchOf(world, o2, g, r) * (1 - costOf(g)) - pred;
      let n = p.n + LIFE.growth * p.n * clamp(f - load / K, -1, 1);
      n *= 1 + LIFE.noise * rng.noise();

      // Selection: try one small change, keep it only if it helps here.
      const genes = g.slice();
      const k = rng.int(5);
      const trial = g.slice();
      const cap = k === LAND && !landfall ? LIFE.landCapBeforeLandfall : 1;
      trial[k] = clamp(g[k] + LIFE.mutation * rng.noise(), 0, cap);
      const ft = matchOf(world, o2, trial, r) * (1 - costOf(trial)) - predOf(b, guild, trial);
      if (ft - loadOf(at[r][guild], trial, p) / K > f - others / K) genes[k] = trial[k];
      for (let i = 0; i < 5; i++) {
        if (i === LAND && !landfall) continue;
        genes[i] = clamp(genes[i] + LIFE.drift * rng.noise(), 0, 1);
      }
      next.push(n, genes);
      if (n < LIFE.threshold[guild]) p.why = causeOf(sim, p, guild, pred, load / K);
    }
  }
  let i = 0;
  for (const s of sim.living) {
    for (const p of s.pops) {
      p.n = next[i++]; p.g = next[i++];
      if (s.guild === 0) producers += p.n; else consumers += p.n;
    }
    removeDead(sim, s);
  }
  sim.o2 = clamp(o2 + OXYGEN.gain * producers / OXYGEN.producerScale - OXYGEN.loss * consumers / OXYGEN.consumerScale - OXYGEN.decay * o2, 0, OXYGEN.max);
  buryExtinct(sim);
}

export function removeDead(sim, s) {
  const min = LIFE.threshold[s.guild];
  let dead = null;
  for (const p of s.pops) if (p.n < min) dead = p;
  if (!dead) return;
  s.last = averageGenes(s.pops); // remembered in case this was the end
  s.pops = s.pops.filter((p) => p.n >= min);
  if (!s.pops.length) s.cause = dead.why || 'crowded';
}

export function buryExtinct(sim) {
  const gone = sim.living.filter((s) => !s.pops.length);
  if (!gone.length) return;
  sim.living = sim.living.filter((s) => s.pops.length);
  for (const s of gone) {
    s.death = sim.tick;
    sim.deaths.push(sim.tick);
    sim.emit('extinct', { id: s.id, cause: s.cause });
  }
}

export function migrate(sim) {
  const { world, rng } = sim;
  for (const s of sim.living) {
    const min = LIFE.threshold[s.guild];
    const here = new Map(s.pops.map((p) => [p.r, p]));
    for (const p of s.pops.slice()) { // a snapshot: founders wait for the next tick
      const chance = LIFE.moveBase + LIFE.moveMobility * p.g[MOBILITY];
      for (const r of NEIGHBOURS[p.r]) {
        if (rng.next() >= chance || world.blocked(p.r, r)) continue;
        const q = here.get(r);
        if (q) {
          for (let i = 0; i < 5; i++) {
            const d = (q.g[i] - p.g[i]) * LIFE.geneFlow;
            p.g[i] += d; q.g[i] -= d;
          }
        } else if (p.n > LIFE.foundAt * min && matchOf(world, sim.o2, p.g, r) > LIFE.foundMatch) {
          const born = { r, n: Math.max(LIFE.foundShare * p.n, LIFE.foundMin * min), g: p.g.slice() };
          p.n *= 1 - LIFE.foundShare;
          s.pops.push(born);
          here.set(r, born);
        }
      }
    }
  }
}

// Connected groups of regions, largest first. Mountain walls separate.
export function groupsOf(world, pops) {
  const left = new Map(pops.map((p) => [p.r, p]));
  const groups = [];
  for (const start of pops) {
    if (!left.has(start.r)) continue;
    left.delete(start.r);
    const group = [start];
    for (let i = 0; i < group.length; i++) {
      for (const r of NEIGHBOURS[group[i].r]) {
        if (left.has(r) && !world.blocked(group[i].r, r)) { group.push(left.get(r)); left.delete(r); }
      }
    }
    groups.push(group);
  }
  return groups.sort((a, b) => b.length - a.length);
}

export function speciate(sim) {
  const { world, rng } = sim;
  for (const s of sim.living.slice()) { // a snapshot: see the known trap in spec 4.5
    const room = Math.max(0, 1 - sim.living.length / SPECIATION.roomAt);
    const full = sim.living.length >= SPECIATION.hardLimit;
    const groups = groupsOf(world, s.pops);
    s.apart = groups.length > 1 ? s.apart + 1 : 0;
    if (s.apart >= SPECIATION.splitTicks && rng.next() < SPECIATION.splitChance * room && !full) {
      const main = averageGenes(groups[0]);
      const split = groups.slice(1).find((g) => geneDistance(averageGenes(g), main) > SPECIATION.splitDistance);
      if (split) {
        const moved = new Set(split);
        s.pops = s.pops.filter((p) => !moved.has(p));
        s.apart = 0;
        addSpecies(sim, { parent: s, guild: s.guild, pops: split, how: 'isolation' });
        continue;
      }
    }
    if (!sim.opts.tutorial && s.pops.length >= SPECIATION.shiftRegions && rng.next() < SPECIATION.shiftChance * room && !full) {
      const colder = s.pops.slice().sort((a, b) => a.g[TEMP] - b.g[TEMP]).slice(0, Math.floor(s.pops.length / 2));
      const gene = SIZE + rng.int(3);
      const by = rng.next() < 0.5 ? -SPECIATION.shiftSize : SPECIATION.shiftSize;
      const pops = colder.map((p) => {
        const g = p.g.slice();
        g[gene] = clamp(g[gene] + by, 0, 1);
        const n = p.n * SPECIATION.shiftShare;
        p.n -= n;
        return { r: p.r, n, g };
      });
      addSpecies(sim, { parent: s, guild: s.guild, pops, how: 'shift' });
    }
  }
}

// One character per sample: biomass on a log scale, for the tree's line width.
const SCALE = '0123456789abcdefghijklmnopqrstuvwxyz';
export const widthOf = (ch) => SCALE.indexOf(ch) / 35;
export function sampleHistory(sim) {
  if (sim.tick % TREE.sampleEvery) return;
  for (const s of sim.living) {
    const n = biomassOf(s);
    s.peak = Math.max(s.peak, Math.round(n));
    s.hist += SCALE[clamp(Math.round(Math.log2(1 + n) * 3.2), 0, 35)];
  }
}
