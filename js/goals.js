// The twelve Commissions. Each planet offers three; the player picks one.
import { GOALS as G, TIME, my } from './config.js';
import { stream } from './rng.js';
import { extinctionsSince } from './sim/events.js';
import { LAND, SIZE, averageGenes } from './sim/life.js';

const age = (ticks) => `${Math.round(ticks / my(1))} My`;
const DONE = { done: true }, FAILED = { failed: true };
const at = (now, target, unit = '') => ({ part: Math.min(1, now / target), text: `${now} of ${target}${unit}` });

// check(sim, memo) returns {done}, {failed} or progress. `memo` is saved with the game.
export const COMMISSIONS = [
  {
    id: 'living40', title: 'A crowded world', text: `Have ${G.living40.count} species alive before ${age(G.living40.by)}.`,
    check: (sim) => (sim.tick >= G.living40.by ? FAILED : sim.living.length >= G.living40.count ? DONE : at(sim.living.length, G.living40.count, ' species')),
  },
  {
    id: 'landfall', title: 'First footprints', text: `Reach landfall before ${age(G.landfall.by)}. It needs oxygen above 9%.`,
    check: (sim) => (sim.landfall !== null && sim.landfall < G.landfall.by ? DONE : sim.tick >= G.landfall.by ? FAILED
      : { part: Math.min(1, sim.o2 / 9), text: `Oxygen ${sim.o2.toFixed(1)}% of 9%` }),
  },
  {
    id: 'oldHunter', title: 'Living fossil', text: `Keep one hunter species alive for ${age(G.oldHunter.ticks)}.`,
    check: (sim) => {
      const oldest = Math.max(0, ...sim.living.filter((s) => s.guild === 2).map((s) => sim.tick - s.birth));
      return oldest >= G.oldHunter.ticks ? DONE : at(Math.floor(oldest / my(1)), G.oldHunter.ticks / my(1), ' My');
    },
  },
  {
    id: 'recovery', title: 'After the fall', text: `Lose at least ${G.recovery.lost} species within ${age(G.recovery.window)}, then recover to ${G.recovery.count} within ${age(G.recovery.within)}.`,
    check: (sim, memo) => {
      const lost = extinctionsSince(sim, sim.tick - G.recovery.window);
      // The clock starts at the loss, and only counts once life has dipped below the target.
      if (lost >= G.recovery.lost && sim.living.length < G.recovery.count) memo.fell ??= sim.tick;
      if (memo.fell !== undefined) {
        if (sim.living.length >= G.recovery.count) return DONE;
        if (sim.tick - memo.fell <= G.recovery.within) return at(sim.living.length, G.recovery.count, ` species, ${age(memo.fell + G.recovery.within - sim.tick)} left`);
        delete memo.fell; // too slow, but another crisis can start a new attempt
      }
      return { part: 0, text: `${lost} lost lately, ${sim.living.length} alive` };
    },
  },
  {
    id: 'landHunter', title: 'Teeth ashore', text: 'Evolve a hunter that lives on land.',
    check: (sim) => (sim.living.some((s) => s.guild === 2 && s.pops.some((p) => p.g[LAND] > 0.6 && sim.world.isLand(p.r))) ? DONE
      : { part: [sim.grazing, sim.hunting, sim.landed[0], sim.landed[1]].filter((v) => v !== null).length / 5, text: sim.landed[1] ? 'Grazers are ashore' : sim.landed[0] ? 'Plants are ashore' : sim.hunting ? 'Hunters are still at sea' : 'No hunters yet' }),
  },
  {
    id: 'convergence', title: 'Same answer twice', text: 'Evolve two unrelated species with nearly identical genes.',
    check: (sim) => (sim.converged.length ? DONE : { part: 0, text: 'Not seen yet' }),
  },
  {
    id: 'regions', title: 'No empty corner', text: `Have life in ${G.regions.count === 48 ? 'all 48' : G.regions.count} regions at once.`,
    check: (sim) => {
      const n = new Set(sim.living.flatMap((s) => s.pops.map((p) => p.r))).size;
      return n >= G.regions.count ? DONE : at(n, G.regions.count, ' regions');
    },
  },
  {
    id: 'oxygen', title: 'A breath of air', text: `Raise oxygen above ${G.oxygen.level}%.`,
    check: (sim) => (sim.o2 > G.oxygen.level ? DONE : { part: sim.o2 / G.oxygen.level, text: `${sim.o2.toFixed(1)}% of ${G.oxygen.level}%` }),
  },
  {
    id: 'giant', title: 'Giants', text: `Evolve a species with size above ${G.giant.size.toFixed(2)}. Large bodies need oxygen.`,
    check: (sim) => {
      const top = Math.max(0, ...sim.living.map((s) => averageGenes(s.pops)[SIZE]));
      return top > G.giant.size ? DONE : { part: top / G.giant.size, text: `Largest ${top.toFixed(2)} of ${G.giant.size.toFixed(2)}` };
    },
  },
  {
    id: 'hunters', title: 'A full food web', text: `Finish with at least ${G.hunters.count} hunter species alive.`,
    check: (sim) => {
      const n = sim.living.filter((s) => s.guild === 2).length;
      return sim.tick >= TIME.endTick ? (n >= G.hunters.count ? DONE : FAILED) : at(n, G.hunters.count, ' hunters, counted at the end');
    },
  },
  {
    id: 'daughters', title: 'The great branching', text: `Split one species into ${G.daughters.count} direct daughter species.`,
    check: (sim) => {
      const n = new Map();
      for (const s of sim.species) if (s.parent !== null) n.set(s.parent, (n.get(s.parent) || 0) + 1);
      const top = Math.max(0, ...n.values());
      return top >= G.daughters.count ? DONE : at(top, G.daughters.count, ' daughters');
    },
  },
  {
    id: 'lightTouch', title: 'A light touch', text: `Reach ${G.lightTouch.count} living species before ${age(G.lightTouch.by)}, using no more than ${G.lightTouch.actions} actions.`,
    check: (sim) => (sim.actions.length > G.lightTouch.actions || sim.tick >= G.lightTouch.by ? FAILED : sim.living.length >= G.lightTouch.count ? DONE
      : at(sim.living.length, G.lightTouch.count, ` species, ${sim.actions.length} actions used`)),
  },
];

export const commission = (id) => COMMISSIONS.find((c) => c.id === id) || null;

export function offeredFor(seed) {
  const rng = stream(seed, 'goals');
  const pool = COMMISSIONS.slice(), out = [];
  while (out.length < G.choices) out.push(pool.splice(rng.int(pool.length), 1)[0]);
  return out;
}
