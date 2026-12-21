// One planet being played: the simulation plus Influence, the Commission, the
// pinned lineage and discoveries. No drawing here, so tests can run it.
import { ACTIONS, INFLUENCE, TIME, my } from './config.js';
import { Sim } from './sim/sim.js';
import { applyAction, canApply } from './sim/actions.js';
import { averageGenes } from './sim/life.js';
import { commission } from './goals.js';

export const TUTORIAL_SEED = 'first-light';

export class Game {
  constructor(sim, goalId = null) {
    this.sim = sim;
    this.influence = INFLUENCE.start;
    this.goal = goalId ? { id: goalId, memo: {}, status: 'open', at: null } : null;
    this.pinned = null;
    this.found = []; // ids recorded in the Codex from this planet
    this.endless = false;
    this.over = null; // 'time' or 'extinct' once the summary has been earned
    this.paid = 0; // innovations already rewarded
  }

  static start(seed, goalId) { return new Game(Sim.create(seed), goalId); }
  static tutorial() { return new Game(Sim.create(TUTORIAL_SEED, { tutorial: true, nature: false })); }

  get tutorial() { return this.sim.opts.tutorial; }

  earn(n) { this.influence = Math.min(INFLUENCE.cap, this.influence + n); }

  // Advances one tick. Returns true when the planet has just reached its end.
  step() {
    const { sim } = this;
    sim.step();
    if (sim.tick % INFLUENCE.everyTicks === 0) this.earn(1);
    const known = [sim.grazing, sim.hunting, sim.landfall].filter((v) => v !== null).length;
    if (known > this.paid) { this.earn((known - this.paid) * INFLUENCE.innovation); this.paid = known; }
    this.judge();
    if (!sim.living.length && this.over !== 'extinct') { this.over = 'extinct'; return true; }
    if (sim.tick >= TIME.endTick && !this.over && !this.endless) { this.over = 'time'; return true; }
    return false;
  }

  judge() {
    const g = this.goal;
    if (!g || g.status !== 'open') return;
    const r = commission(g.id).check(this.sim, g.memo);
    if (!r.done && !r.failed && this.sim.living.length && this.sim.tick < TIME.endTick) return;
    g.status = r.done ? 'done' : 'failed';
    g.at = this.sim.tick;
    this.sim.emit('goal', { id: null, goal: g.id, won: !!r.done });
  }

  progress() {
    const g = this.goal;
    if (!g) return null;
    const c = commission(g.id);
    if (g.status === 'done') return { ...c, part: 1, text: `Complete at ${Math.round(g.at / my(1))} My`, status: 'done' };
    if (g.status === 'failed') return { ...c, part: 0, text: 'No longer possible', status: 'failed' };
    // A copy of the memo: looking at progress must not change it.
    const r = c.check(this.sim, { ...g.memo });
    return { ...c, part: r.part ?? 1, text: r.text ?? '', status: 'open' };
  }

  canAfford(type) { return this.influence >= ACTIONS[type].cost; }
  act(type, a = null, b = null) {
    if (!this.canAfford(type) || !canApply(this.sim, type, a, b) || !applyAction(this.sim, type, a, b)) return false;
    this.influence -= ACTIONS[type].cost;
    return true;
  }

  // The pinned species and everything descended from it.
  inPinnedLine(id) {
    if (this.pinned === null || id === null || id === undefined) return false;
    for (let s = this.sim.species[id]; s; s = this.sim.species[s.parent]) if (s.id === this.pinned) return true;
    return false;
  }
  pinnedAlive() { return this.sim.living.filter((s) => this.inPinnedLine(s.id)); }

  codexKey(s) { return `${this.sim.seed}|${s.name}|${s.birth}`; }
  codexEntry(s) {
    return {
      k: this.codexKey(s), n: s.name, g: s.guild, c: s.cosmetic, s: this.sim.seed, b: s.birth,
      e: averageGenes(s.pops).map((v) => Math.round(v * 1000) / 1000), d: new Date().toISOString().slice(0, 10),
    };
  }

  save() {
    const { influence, goal, pinned, found, endless, over, paid } = this;
    return structuredClone({ sim: this.sim.save(), influence, goal, pinned, found, endless, over, paid });
  }
  static load(data) {
    const { sim, ...rest } = structuredClone(data);
    return Object.assign(new Game(Sim.load(sim)), rest);
  }
}

export const genesOf = (s) => (s.pops.length ? averageGenes(s.pops) : s.last || s.origin);
export const lookOf = (s) => ({ genes: genesOf(s), guild: s.guild, cosmetic: s.cosmetic });
