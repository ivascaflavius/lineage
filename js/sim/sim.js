// Ties the simulation together. No clock, no Math.random, no drawing.
import { NATURE, OXYGEN, START, my } from '../config.js';
import { Rng, stream } from '../rng.js';
import { World } from './world.js';
import { addSpecies, growAndSelect, migrate, sampleHistory, speciate } from './life.js';
import { innovate } from './innovations.js';
import { nature } from './actions.js';
import { watchPatterns } from './events.js';
import { TRAITS } from '../creature/genome.js';

const COSMETIC_KEYS = ['plan', ...TRAITS];
const PLAIN = ['tick', 'o2', 'grazing', 'hunting', 'landfall', 'landed', 'deaths', 'counts', 'crisis', 'converged', 'burstUntil', 'actions', 'log', 'natureNext', 'omen'];

export class Sim {
  constructor(seed, opts = {}) {
    this.seed = seed;
    this.opts = { nature: true, tutorial: false, ...opts };
    this.rng = stream(seed, 'simulation');
    this.natureRng = stream(seed, 'nature');
    this.tick = 0;
    this.o2 = OXYGEN.start;
    this.species = [];
    this.living = [];
    this.grazing = this.hunting = this.landfall = null;
    this.landed = [null, null, null];
    this.deaths = [];
    this.counts = [];
    this.crisis = null;
    this.converged = [];
    this.burstUntil = 0;
    this.actions = [];
    this.log = [];
    this.fresh = []; // events since the interface last looked
    this.natureNext = NATURE.firstAfter + this.natureRng.int(my(40));
    this.omen = null;
  }

  static create(seed, opts) {
    const sim = new Sim(seed, opts);
    sim.world = World.generate(seed, sim.opts);
    const pops = sim.world.startRegions().map((r) => ({
      r, n: START.n, g: [(sim.world.T[r] + 10) / 50, 0, START.size, START.defence, START.mobility],
    }));
    addSpecies(sim, { parent: null, guild: 0, pops, how: 'start' });
    return sim;
  }

  emit(type, data = {}) {
    const e = { t: this.tick, type, ...data };
    this.log.push(e);
    this.fresh.push(e);
  }

  step() {
    this.tick++;
    nature(this);
    this.world.refresh(this.tick);
    if (this.living.length) {
      growAndSelect(this);
      migrate(this);
      speciate(this);
      innovate(this);
      sampleHistory(this);
      if (!this.living.length) this.emit('empty');
    }
    watchPatterns(this);
  }

  save() {
    const out = { seed: this.seed, opts: this.opts, rng: this.rng.state, natureRng: this.natureRng.state, world: this.world.save() };
    for (const k of PLAIN) out[k] = this[k];
    out.living = this.living.map((s) => s.id);
    out.species = this.species.map((s) => {
      const c = { p: s.parent, g: s.guild, h: s.how, b: s.birth, n: s.name, c: Object.values(s.cosmetic), w: s.hist, k: s.peak, i: s.origin };
      if (s.death !== null) { c.d = s.death; c.x = s.cause; c.l = s.last.map((v) => Math.round(v * 1000) / 1000); }
      else { c.a = s.apart; c.o = s.pops.map((p) => [p.r, p.n, ...p.g]); }
      return c;
    });
    return structuredClone(out);
  }

  static load(data) {
    const sim = new Sim(data.seed, data.opts);
    const copy = structuredClone(data);
    for (const k of PLAIN) sim[k] = copy[k];
    sim.rng = new Rng(data.rng);
    sim.natureRng = new Rng(data.natureRng);
    sim.world = World.load(data.world, data.tick);
    sim.species = copy.species.map((c, id) => ({
      id, parent: c.p, guild: c.g, how: c.h, birth: c.b, death: c.d ?? null, cause: c.x ?? null, name: c.n,
      cosmetic: Object.fromEntries(COSMETIC_KEYS.map((k, i) => [k, c.c[i]])),
      hist: c.w, peak: c.k, origin: c.i, apart: c.a ?? 0, last: c.l ?? null,
      pops: (c.o || []).map(([r, n, ...g]) => ({ r, n, g })),
    }));
    sim.living = data.living.map((id) => sim.species[id]);
    return sim;
  }
}
