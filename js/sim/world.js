// The planet: geography, climate and productivity.
import { MAP, CLIMATE, START } from '../config.js';
import { stream } from '../rng.js';

export const COUNT = MAP.cols * MAP.rows;
export const MAP_ROWS = MAP.rows;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const colOf = (i) => i % MAP.cols;
export const rowOf = (i) => Math.floor(i / MAP.cols);

// Offset hex grid, odd rows shifted right. Wraps left to right only.
export const NEIGHBOURS = Array.from({ length: COUNT }, (_, i) => {
  const c = colOf(i), r = rowOf(i), s = r & 1 ? 0 : -1;
  return [[c - 1, r], [c + 1, r], [c + s, r - 1], [c + s + 1, r - 1], [c + s, r + 1], [c + s + 1, r + 1]]
    .filter(([, y]) => y >= 0 && y < MAP.rows)
    .map(([x, y]) => y * MAP.cols + ((x + MAP.cols) % MAP.cols));
});

export const edgeKey = (a, b) => (a < b ? a * COUNT + b : b * COUNT + a);

function elevations(rng) {
  let el = Array.from({ length: COUNT }, () => rng.next());
  for (let p = 0; p < MAP.smoothingPasses; p++) {
    el = el.map((v, i) => (2 * v + NEIGHBOURS[i].reduce((s, n) => s + el[n], 0)) / (2 + NEIGHBOURS[i].length));
  }
  return el;
}

// The tutorial planet: two warm seas joined by a single strait.
// '#' is land, '.' is sea.
const TUTORIAL = ['#####..#', '##.....#', '#...####', '#...####', '##.#####', '########'];

function fromLayout(rows) {
  const el = [];
  for (const row of rows) for (const ch of row) el.push(ch === '#' ? 0.62 + 0.02 * (el.length % 3) : 0.36 + 0.02 * (el.length % 4));
  return el;
}

export class World {
  static generate(seed, opts = {}) {
    for (let sub = 0; ; sub++) {
      const w = new World();
      w.sub = sub;
      w.el = opts.tutorial ? fromLayout(TUTORIAL) : elevations(stream(seed, sub ? `world-${sub}` : 'world'));
      const sorted = [...w.el].sort((a, b) => a - b);
      w.sea = opts.tutorial ? 0.5 : sorted[Math.floor(MAP.seaPercentile * COUNT)];
      w.maxEl = sorted[COUNT - 1];
      w.refresh(0);
      if (opts.tutorial || w.startRegions().length >= START.minRegions) return w;
    }
  }

  constructor() {
    this.baseT = CLIMATE.startT; // permanent climate, moved by Warm and Cool
    this.offsets = []; // {d, from, to, ease}: temporary or eased changes
    this.boosts = []; // {r: [regions] or null for all, f, to}
    this.walls = []; // {a, b, to}
    this.T = new Array(COUNT).fill(0);
    this.prod = new Array(COUNT).fill(0);
    this.version = 0; // increases whenever geography changes
    this.wallSet = new Set();
  }

  isLand(i) { return this.el[i] > this.sea; }
  blocked(a, b) { return this.wallSet.size > 0 && this.wallSet.has(edgeKey(a, b)); }

  startRegions() {
    const out = [];
    for (let i = 0; i < COUNT; i++) if (!this.isLand(i) && Math.abs(this.T[i] - START.bestT) <= START.rangeT) out.push(i);
    return out;
  }

  // Recompute climate for this tick and drop effects that have ended.
  refresh(tick) {
    let t = this.baseT;
    for (const o of this.offsets) {
      if (tick < o.from) continue;
      if (o.to === null) { // eased, permanent
        t += o.d * clamp((tick - o.from) / o.ease, 0, 1);
      } else if (tick < o.to) t += o.d;
    }
    this.offsets = this.offsets.filter((o) => {
      if (o.to !== null) return tick < o.to;
      if (tick < o.from + o.ease) return true;
      this.baseT = clamp(this.baseT + o.d, CLIMATE.minT, CLIMATE.maxT);
      return false;
    });
    this.globalT = clamp(t, CLIMATE.minT, CLIMATE.maxT);
    this.boosts = this.boosts.filter((b) => tick < b.to);
    this.walls = this.walls.filter((w) => tick < w.to);
    this.wallSet = new Set(this.walls.map((w) => edgeKey(w.a, w.b)));

    for (let i = 0; i < COUNT; i++) {
      const lat = Math.abs(rowOf(i) + 0.5 - MAP.rows / 2) / (MAP.rows / 2);
      const land = this.isLand(i);
      const height = land ? CLIMATE.heightDrop * (this.el[i] - this.sea) / (this.maxEl - this.sea) : 0;
      this.T[i] = this.globalT + CLIMATE.base - CLIMATE.latDrop * lat * lat - height;
      let p = clamp(1 - Math.abs(this.T[i] - CLIMATE.prodBestT) / CLIMATE.prodRange, CLIMATE.prodMin, 1) * (land ? CLIMATE.landProd : 1);
      for (const b of this.boosts) if (!b.r || b.r.includes(i)) p *= b.f;
      this.prod[i] = p;
    }
  }

  // `amount` is a share of the planet's height range above the sea.
  setLand(i, amount) {
    this.el[i] = Math.min(this.maxEl, Math.max(this.el[i], this.sea + amount * (this.maxEl - this.sea)));
    this.version++;
  }
  nudge(i, amount) { // rises slightly, but never turns sea into land
    const next = this.el[i] + amount * (this.maxEl - this.sea);
    this.el[i] = this.isLand(i) ? Math.min(this.maxEl, next) : Math.min(this.sea - 1e-6, next);
    this.version++;
  }
  setSea(i, amount) {
    this.el[i] = Math.min(this.el[i], this.sea - amount * (this.maxEl - this.sea));
    this.version++;
  }

  save() {
    const { sub, el, sea, maxEl, baseT, globalT, offsets, boosts, walls, version } = this;
    return { sub, el, sea, maxEl, baseT, globalT, offsets, boosts, walls, version };
  }
  static load(data, tick) {
    const w = Object.assign(new World(), structuredClone(data));
    w.refresh(tick);
    return w;
  }
}
