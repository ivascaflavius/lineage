// The three innovations, and the colonisation of land that follows the last.
import { INNOVATION as I } from '../config.js';
import { NEIGHBOURS, clamp } from './world.js';
import { LAND, MOBILITY, SIZE, addSpecies, prefersT } from './life.js';

function shuffled(rng, list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = rng.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function foundGuild(sim, guild) {
  const parents = sim.living.filter((s) => s.guild === guild - 1);
  if (!parents.length) return null;
  const parent = sim.rng.pick(parents);
  const pops = shuffled(sim.rng, parent.pops).slice(0, I.founderRegions).map((p) => {
    const g = p.g.slice();
    g[MOBILITY] = clamp(g[MOBILITY] + I.founderMobility, 0, 1);
    return { r: p.r, n: I.founderN[guild], g };
  });
  return addSpecies(sim, { parent, guild, pops, how: guild === 1 ? 'grazing' : 'hunting' });
}

function colonise(sim, guild) {
  const { world, rng } = sim;
  const onLand = (g) => sim.living.some((s) => s.guild === g && s.pops.some((p) => p.g[LAND] > I.landLivingGene && world.isLand(p.r)));
  if (onLand(guild) || (guild > 0 && !onLand(guild - 1))) return;
  if (rng.next() >= I.landChance) return;
  const options = [];
  for (const s of sim.living) {
    if (s.guild !== guild) continue;
    for (const p of s.pops) {
      for (const r of NEIGHBOURS[p.r]) {
        if (world.isLand(r) && !world.blocked(p.r, r) && Math.abs(world.T[r] - prefersT(p.g)) <= I.landTempRange) options.push([s, p, r]);
      }
    }
  }
  if (!options.length) return;
  const [parent, p, r] = rng.pick(options);
  const g = p.g.slice();
  g[LAND] = I.landGene;
  g[SIZE] = Math.min(g[SIZE], I.landMaxSize);
  const s = addSpecies(sim, { parent, guild, pops: [{ r, n: I.landN[guild], g }], how: 'landing' });
  if (!sim.landed[guild]) {
    sim.landed[guild] = sim.tick;
    sim.emit('landing', { id: s.id, guild });
  }
}

export function innovate(sim) {
  if (sim.opts.tutorial) return;
  const { rng } = sim;
  const alive = [false, false, false];
  for (const s of sim.living) alive[s.guild] = true;
  for (const [guild, key, rule] of [[1, 'grazing', I.grazing], [2, 'hunting', I.hunting]]) {
    if (alive[guild] || !alive[guild - 1] || sim.o2 <= rule.o2) continue;
    if (rng.next() >= rule.chance) continue;
    const s = foundGuild(sim, guild);
    if (!s) continue;
    if (sim[key] === null) {
      sim[key] = sim.tick;
      sim.emit('innovation', { key, id: s.id });
    } else sim.emit('return', { key, id: s.id });
  }
  if (sim.landfall === null) {
    if (sim.o2 > I.landfall.o2 && rng.next() < I.landfall.chance) {
      sim.landfall = sim.tick;
      sim.emit('innovation', { key: 'landfall' });
    }
  } else if ((sim.tick - sim.landfall) % I.landEvery === 0) {
    for (let g = 0; g < 3; g++) colonise(sim, g);
  }
}

