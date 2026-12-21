// Success rate of every Commission over 50 seeds with a simple scripted player.
// Run: node tests/goals.mjs [seeds]
import { Sim } from '../js/sim/sim.js';
import { applyAction, canApply } from '../js/sim/actions.js';
import { ACTIONS, INFLUENCE, TIME } from '../js/config.js';
import { COMMISSIONS } from '../js/goals.js';
import { extinctionsSince } from '../js/sim/events.js';

const SEEDS = Number(process.argv[2]) || 50;
const empties = (sim) => { const full = new Set(sim.living.flatMap((s) => s.pops.map((p) => p.r))); return [...Array(48).keys()].filter((r) => !full.has(r)); };
const best = (sim) => sim.world.prod.map((p, r) => [p, r]).filter(([, r]) => !sim.world.isLand(r)).sort((a, b) => b[0] - a[0])[0]?.[1] ?? 0;
const bloom = (sim) => (sim.world.boosts.length < 2 ? ['bloom', best(sim)] : null);

// Each policy returns [action, a, b] or null. Deliberately naive.
const POLICY = {
  living40: bloom, landfall: bloom, oxygen: bloom, giant: bloom, hunters: bloom,
  oldHunter: bloom, daughters: () => null, lightTouch: () => null, convergence: () => null,
  landHunter: (sim) => (sim.landfall === null ? bloom(sim) : null),
  recovery: (sim) => (sim.living.length >= 36 && extinctionsSince(sim, sim.tick - 140) < 4 ? ['asteroid', best(sim)] : null),
  regions: (sim) => {
    const gaps = empties(sim);
    if (sim.tick < 800 || !gaps.length) return null;
    const land = gaps.find((r) => sim.world.isLand(r) && sim.landfall === null);
    if (land !== undefined) return ['flood', land];
    return sim.world.globalT < 24 ? ['warm'] : null;
  },
};

const rows = [];
for (const c of COMMISSIONS) {
  let won = 0, passive = 0, when = 0;
  for (const scripted of [true, false]) {
    for (let i = 0; i < SEEDS; i++) {
      const sim = Sim.create(`goal-${i}`);
      let influence = INFLUENCE.start, seen = 1, innovations = 0;
      const memo = {};
      while (sim.tick < TIME.endTick && sim.living.length) {
        sim.step();
        if (sim.tick % INFLUENCE.everyTicks === 0) influence++;
        // This player opens about half of the new species' cards.
        while (seen < sim.species.length) if (seen++ % 2) influence += INFLUENCE.newSpecies;
        const now = [sim.grazing, sim.hunting, sim.landfall].filter((v) => v !== null).length;
        influence = Math.min(INFLUENCE.cap, influence + (now - innovations) * INFLUENCE.innovation);
        innovations = now;
        const r = c.check(sim, memo);
        if (r.done) { if (scripted) { won++; when += sim.tick / 4; } else passive++; break; }
        if (r.failed) break;
        if (!scripted || sim.tick % 10) continue;
        const move = POLICY[c.id](sim);
        if (move && influence >= ACTIONS[move[0]].cost && canApply(sim, ...move)) { applyAction(sim, ...move); influence -= ACTIONS[move[0]].cost; }
      }
    }
  }
  rows.push({ commission: c.id, 'scripted %': Math.round(100 * won / SEEDS), 'no actions %': Math.round(100 * passive / SEEDS), 'mean My when met': won ? Math.round(when / won) : '-' });
}
console.table(rows);
