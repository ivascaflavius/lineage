// The planet, drawn as an organic map. The terrain image is rebuilt only when
// geography, climate or the layer changes; life is drawn on top of it.
import { MAP } from '../config.js';
import { hash32 } from '../rng.js';
import { COUNT, clamp, colOf, rowOf } from '../sim/world.js';
import { biomassOf, indexRegions } from '../sim/life.js';
import { lineColour, sprite } from '../creature/draw.js';
import { lookOf } from '../game.js';
import { calm, fitCanvas, pixelRatio } from './dom.js';

export const LAYERS = ['Life', 'Temperature', 'Productivity', 'Diversity'];
const CX = (r) => (colOf(r) + 0.25 + (rowOf(r) & 1 ? 0.5 : 0)) / MAP.cols;
const CY = (r) => (rowOf(r) + 0.5) / MAP.rows;
export const MAP_ASPECT = MAP.cols / (MAP.rows * 0.866);

// Periodic value noise, so the map's left and right edges match.
function noiseField(seed, w, h, cells) {
  const rows = Math.ceil(cells * h / w) + 2, grid = new Float32Array(cells * rows);
  for (let i = 0; i < grid.length; i++) grid[i] = hash32(`${seed}|${cells}|${i}`) / 4294967296;
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = x / w * cells, gy = y / w * cells, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = s(gx - x0), fy = s(gy - y0);
    const at = (a, b) => grid[Math.min(rows - 1, b) * cells + ((a % cells) + cells) % cells];
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  };
}

// For every pixel: the three regions that shape it, and by how much.
function buildField(seed) {
  const w = 400, h = Math.round(w / MAP_ASPECT), n = w * h;
  const near = new Uint8Array(n * 3), weight = new Float32Array(n * 3), rough = new Float32Array(n);
  const a = noiseField(`${seed}a`, w, h, 14), b = noiseField(`${seed}b`, w, h, 14), a2 = noiseField(`${seed}d`, w, h, 40), b2 = noiseField(`${seed}e`, w, h, 40), c = noiseField(`${seed}c`, w, h, 22), d = noiseField(`${seed}f`, w, h, 64);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const px = x / w * MAP.cols + (a(x, y) - 0.5) * 0.95 + (a2(x, y) - 0.5) * 0.4, py = y / h * MAP.rows + (b(x, y) - 0.5) * 0.95 + (b2(x, y) - 0.5) * 0.4;
      let i0 = 0, i1 = 0, i2 = 0, d0 = 99, d1 = 99, d2 = 99;
      const row = Math.floor(py);
      for (let r = Math.max(0, row - 1); r <= Math.min(MAP.rows - 1, row + 1); r++) {
        const base = px - 0.25 - (r & 1 ? 0.5 : 0), col = Math.round(base), dy = (py - r - 0.5) * 0.866;
        for (let k = -1; k <= 1; k++) {
          const dx = base - (col + k), q = dx * dx + dy * dy, id = r * MAP.cols + ((col + k) % MAP.cols + MAP.cols) % MAP.cols;
          if (q < d0) { d2 = d1; i2 = i1; d1 = d0; i1 = i0; d0 = q; i0 = id; } else if (q < d1) { d2 = d1; i2 = i1; d1 = q; i1 = id; } else if (q < d2) { d2 = q; i2 = id; }
        }
      }
      const w1 = Math.exp((d0 - d1) * 4.5), w2 = Math.exp((d0 - d2) * 4.5), t = 1 + w1 + w2, j = i * 3;
      near[j] = i0; near[j + 1] = i1; near[j + 2] = i2;
      weight[j] = 1 / t; weight[j + 1] = w1 / t; weight[j + 2] = w2 / t;
      rough[i] = (c(x, y) - 0.5) * 0.7 + (d(x, y) - 0.5) * 0.3;
    }
  }
  return { w, h, near, weight, rough };
}

// Colour ramps readable with colour-blind vision; the numbers are always shown too.
const RAMPS = {
  Temperature: [[-25, [44, 74, 150]], [0, [104, 160, 205]], [15, [222, 220, 200]], [27, [226, 152, 72]], [42, [148, 46, 34]]],
  Productivity: [[0, [26, 24, 48]], [0.35, [62, 74, 124]], [0.65, [122, 130, 122]], [0.9, [206, 186, 92]], [1.4, [255, 236, 150]]],
  Diversity: [[0, [16, 20, 30]], [4, [48, 62, 120]], [9, [146, 78, 128]], [15, [232, 130, 92]], [24, [252, 222, 150]]],
};
function ramp(stops, v) {
  let i = 0;
  while (i < stops.length - 2 && v > stops[i + 1][0]) i++;
  const [a, A] = stops[i], [b, B] = stops[i + 1], t = clamp((v - a) / (b - a), 0, 1);
  return A.map((c, k) => c + (B[k] - c) * t);
}
export function legendFor(layer) {
  const s = RAMPS[layer];
  if (!s) return null;
  const lo = s[0][0], hi = s.at(-1)[0], unit = { Temperature: ' °C', Productivity: '', Diversity: ' species' }[layer];
  return { css: `linear-gradient(90deg, ${s.map(([v, c]) => `rgb(${c}) ${(v - lo) / (hi - lo) * 100}%`).join(', ')})`, lo: `${lo}`, hi: `${hi}${unit}` };
}

const landTint = [[-20, [150, 162, 176]], [-6, [118, 130, 140]], [3, [70, 80, 76]], [14, [52, 66, 48]], [25, [72, 70, 40]], [36, [104, 74, 42]]];
const seaTint = [[-20, [70, 96, 118]], [-6, [36, 62, 84]], [8, [12, 44, 62]], [22, [10, 56, 66]], [36, [22, 60, 58]]];

export class MapView {
  constructor(canvas, onTap) {
    this.canvas = canvas; this.onTap = onTap; this.layer = 'Life';
    this.base = document.createElement('canvas');
    this.shown = new Map(); // what stands where, for cross-fades
    this.effects = [];
    this.target = null; // {a, b, options}: regions being chosen for an action
    this.focus = null; // species whose range is highlighted
    canvas.addEventListener('pointerdown', (e) => { this.down = [e.clientX, e.clientY]; });
    canvas.addEventListener('pointerup', (e) => {
      if (!this.down || Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]) > 14) return;
      const box = canvas.getBoundingClientRect();
      this.onTap(this.regionAt((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height));
    });
  }

  setGame(game) {
    this.game = game; this.field = buildField(game.sim.seed); this.baseKey = ''; this.shown.clear(); this.effects = []; this.target = this.focus = null;
  }

  // The nearest region centre, since regions can be smaller than a fingertip.
  regionAt(x, y) {
    let best = 0, bd = 9;
    for (let r = 0; r < COUNT; r++) {
      let dx = Math.abs(x - CX(r)); dx = Math.min(dx, 1 - dx);
      const d = (dx * MAP_ASPECT) ** 2 + (y - CY(r)) ** 2;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }

  paintBase() {
    const { sim } = this.game, { world } = sim, { w, h, near, weight, rough } = this.field, layer = this.layer;
    let counts = null;
    if (layer === 'Diversity') { counts = new Array(COUNT).fill(0); for (const s of sim.living) for (const p of s.pops) counts[p.r]++; }
    const key = [layer, world.version, layer === 'Productivity' ? world.prod.map((p) => p.toFixed(1)) : Math.round(world.globalT * 2), counts].join('|');
    if (key === this.baseKey) return;
    this.baseKey = key; this.counts = counts;
    const level = world.el.map((e, i) => (world.isLand(i) ? 0.35 + 0.65 * (e - world.sea) / (world.maxEl - world.sea) : -0.35 - 0.65 * clamp((world.sea - e) / (world.maxEl - world.sea), 0, 1)));
    const value = layer === 'Temperature' ? world.T : layer === 'Productivity' ? world.prod : counts;
    const lut = value ? value.map((v) => ramp(RAMPS[layer], v)) : null;
    const land = world.T.map((t) => ramp(landTint, t)), sea = world.T.map((t) => ramp(seaTint, t));
    this.base.width = w; this.base.height = h;
    const ctx = this.base.getContext('2d'), img = ctx.createImageData(w, h), px = img.data, H = new Float32Array(w * h);
    for (let i = 0; i < H.length; i++) { const j = i * 3; H[i] = level[near[j]] * weight[j] + level[near[j + 1]] * weight[j + 1] + level[near[j + 2]] * weight[j + 2] + rough[i] * 0.42; }
    for (let y = 0, i = 0; y < h; y++) {
      const edge = clamp(Math.min(y, h - 1 - y) / 16, 0, 1);
      for (let x = 0; x < w; x++, i++) {
        const j = i * 3, v = H[i], isLand = v > 0, tint = lut || (isLand ? land : sea);
        const A = tint[near[j]], B = tint[near[j + 1]], C = tint[near[j + 2]], a = weight[j], b = weight[j + 1], c = weight[j + 2];
        const right = H[y * w + (x + 1) % w], below = H[y < h - 1 ? i + w : i];
        let shade = isLand ? 0.86 + (v - right) * 7 + (v - below) * 7 + v * 0.35 : 1 + v * 0.62 + (v - below) * 1.5;
        if (lut) shade = isLand ? 0.95 + (v - below) * 3 : 0.7;
        shade = clamp(shade, 0.25, 1.7) * (0.35 + 0.65 * edge);
        let r = (A[0] * a + B[0] * b + C[0] * c) * shade, g = (A[1] * a + B[1] * b + C[1] * c) * shade, bl = (A[2] * a + B[2] * b + C[2] * c) * shade;
        const coast = Math.max(0, 1 - Math.abs(v) / 0.035) * edge; // a thin warm-gold shoreline
        if (coast > 0) { r += (214 - r) * coast * 0.62; g += (178 - g) * coast * 0.62; bl += (112 - bl) * coast * 0.62; }
        else if (!isLand && v > -0.2) { const s = (v + 0.2) * 1.6; g += 26 * s * edge; bl += 26 * s * edge; }
        const k = i * 4; px[k] = r; px[k + 1] = g; px[k + 2] = bl; px[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  pulse(r, colour, mark = 'ring') { if (this.effects.length < 40) this.effects.push({ r, colour, mark, age: 0 }); }
  get moving() { return this.effects.length > 0 || this.fading || this.target !== null; }

  draw(time, dt, running) {
    const f = fitCanvas(this.canvas);
    if (!f || !this.game) return;
    const { ctx, w, h } = f;
    this.paintBase();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.base, 0, 0, w, h);
    const cell = w / MAP.cols;
    // Anything near the left or right edge is drawn on both sides of the seam.
    const around = (x, pad, draw) => { draw(x); if (x < pad) draw(x + w); if (x > w - pad) draw(x - w); };
    if (this.layer === 'Life') this.drawLife(ctx, w, h, cell, around, time, dt, running);
    else this.drawNumbers(ctx, w, h, cell);
    this.drawMarks(ctx, w, h, cell, around, time, dt);
  }

  drawLife(ctx, w, h, cell, around, time, dt, running) {
    const { sim } = this.game, { at, B } = indexRegions(sim);
    const owner = new Map(), rarity = new Map();
    for (const s of sim.living) { rarity.set(s, (1 + biomassOf(s)) ** -0.7); for (const p of s.pops) owner.set(p, s); }
    ctx.globalCompositeOperation = 'lighter';
    for (let r = 0; r < COUNT; r++) { // living mass glows
      const x = CX(r) * w, y = CY(r) * h;
      [[0, '70,190,120', 80, 0.3], [1, '230,170,70', 16, 0.2], [2, '220,80,150', 3, 0.2]].forEach(([g, rgb, full, max]) => {
        const a = clamp(B[r][g] / full, 0, 1) * max;
        if (a < 0.02) return;
        around(x, cell, (X) => { const q = ctx.createRadialGradient(X, y, 0, X, y, cell * 0.72); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = q; ctx.fillRect(X - cell, y - cell, cell * 2, cell * 2); });
      });
    }
    ctx.globalCompositeOperation = 'source-over';
    const spots = [[-0.2, 0.13, 0.6], [0.2, 0.17, 0.52], [0.06, -0.2, 0.5]], dpr = pixelRatio();
    this.fading = false;
    const speed = calm() ? 99 : dt * 2.2;
    for (let r = 0; r < COUNT; r++) {
      for (let g = 0; g < 3; g++) {
        // Show local specialists rather than the same few giants everywhere, stay with
        // the current choice unless clearly beaten, and always show the selected species.
        const key = r * 3 + g, was = this.shown.get(key) || { a: 0, s: null };
        let s = null, top = 0;
        for (const p of at[r][g]) {
          const o = owner.get(p), score = o.id === this.focus ? Infinity : p.n * rarity.get(o) * (o === was.s ? 1.4 : 1);
          if (score > top) { top = score; s = o; }
        }
        if (was.s !== s) { was.a -= speed; if (was.a <= 0 || !was.s) { was.s = s; was.a = 0; } } else if (s) was.a = Math.min(1, was.a + speed);
        this.shown.set(key, was);
        if (was.s !== s || (s && was.a < 1)) this.fading = true;
        if (!was.s || was.a <= 0) continue;
        const [ox, oy, scale] = spots[g], size = clamp(cell * scale, 20, 56), dim = this.focus !== null && was.s.id !== this.focus ? 0.25 : 1;
        const bob = running && !calm() ? Math.sin(time * 1.5 + r * 2.1 + g) * cell * 0.02 : 0;
        const pic = sprite(lookOf(was.s), Math.round(size * dpr / 4) * 4);
        ctx.globalAlpha = clamp(was.a, 0, 1) * dim;
        around((CX(r) + ox / MAP.cols) * w, size, (X) => ctx.drawImage(pic, X - size / 2, CY(r) * h + oy * cell + bob - size / 2, size, size));
      }
    }
    ctx.globalAlpha = 1;
  }

  drawNumbers(ctx, w, h, cell) {
    const { world } = this.game.sim;
    ctx.font = `600 ${clamp(cell * 0.27, 10, 15)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,7,10,.85)'; ctx.fillStyle = '#fff';
    for (let r = 0; r < COUNT; r++) {
      const t = this.layer === 'Temperature' ? `${Math.round(world.T[r])}°` : this.layer === 'Productivity' ? world.prod[r].toFixed(1) : `${this.counts[r]}`;
      ctx.strokeText(t, CX(r) * w, CY(r) * h); ctx.fillText(t, CX(r) * w, CY(r) * h);
    }
  }

  drawMarks(ctx, w, h, cell, around, time, dt) {
    const { sim } = this.game, { world } = sim;
    const ring = (r, radius, colour, dash = [], width = 1.5) => around(CX(r) * w, cell, (X) => { ctx.beginPath(); ctx.arc(X, CY(r) * h, radius, 0, 7); ctx.setLineDash(dash); ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.stroke(); ctx.setLineDash([]); });
    for (const wall of world.walls) this.drawWall(ctx, wall.a, wall.b, w, h, cell);
    for (const b of world.boosts) if (b.r) ring(b.r[0], cell * 0.95, b.f > 1 ? 'rgba(150,230,140,.5)' : 'rgba(220,160,90,.5)', [2, 6]);
    if (sim.omen && !['chill', 'thaw', 'island'].includes(sim.omen.kind)) ring(sim.omen.r, cell * (0.8 + 0.06 * Math.sin(time * 4)), 'rgba(233,226,210,.7)', [3, 5]);
    if (this.focus !== null) {
      const s = sim.species[this.focus];
      if (s) for (const p of s.pops) ring(p.r, cell * 0.44, lineColour(s, 72), [], 2);
    }
    if (this.target) {
      const t = this.target, wob = calm() ? 0 : Math.sin(time * 4) * cell * 0.03;
      for (const r of t.options || []) ring(r, cell * 0.36 + wob, 'rgba(211,174,107,.55)', [3, 4]);
      if (t.a !== null) ring(t.a, cell * 0.46, '#f2d28e', [], 3);
      if (t.b !== null) { ring(t.b, cell * 0.46, '#f2d28e', [], 3); this.drawWall(ctx, t.a, t.b, w, h, cell); }
    }
    for (const e of this.effects) {
      e.age += dt;
      const t = calm() ? 0.3 : e.age / 1.6, a = 1 - e.age / 1.6;
      if (a <= 0) continue;
      ctx.globalAlpha = a;
      if (e.mark === 'ring') ring(e.r, cell * (0.15 + 0.6 * t), e.colour, [], 2.5);
      else around(CX(e.r) * w, cell, (X) => { const s = cell * 0.16, y = CY(e.r) * h; ctx.lineWidth = 2.5; ctx.strokeStyle = e.colour; ctx.beginPath(); ctx.moveTo(X - s, y - s); ctx.lineTo(X + s, y + s); ctx.moveTo(X + s, y - s); ctx.lineTo(X - s, y + s); ctx.stroke(); });
      ctx.globalAlpha = 1;
    }
    this.effects = this.effects.filter((e) => e.age < 1.6);
  }

  // A small mountain range along the border between two regions.
  drawWall(ctx, a, b, w, h, cell) {
    let ax = CX(a), bx = CX(b);
    if (bx - ax > 0.5) ax += 1; if (ax - bx > 0.5) bx += 1;
    const x0 = ax * w, y0 = CY(a) * h, x1 = bx * w, y1 = CY(b) * h, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
    const peaks = [-0.32, 0.02, 0.34, -0.15, 0.18].map((t, i) => [mx + nx * cell * t, my + ny * cell * t, cell * (i > 2 ? 0.2 : 0.15)]).sort((p, q) => p[1] - q[1]);
    for (const off of [0, -w]) for (const [x, y, s] of peaks) {
      ctx.beginPath(); ctx.moveTo(x + off - s, y + s * 0.6); ctx.lineTo(x + off, y - s); ctx.lineTo(x + off + s, y + s * 0.6); ctx.closePath();
      ctx.fillStyle = '#3a3126'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#d3ae6b'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + off - s * 0.3, y - s * 0.45); ctx.lineTo(x + off, y - s); ctx.lineTo(x + off + s * 0.3, y - s * 0.45); ctx.closePath(); ctx.fillStyle = '#efe7d6'; ctx.fill();
    }
  }

  // The range map on a species card.
  drawMini(canvas, s) {
    const f = fitCanvas(canvas);
    if (!f) return;
    const { ctx, w, h } = f, here = new Set(s.pops.map((p) => p.r)), cell = w / MAP.cols;
    this.paintBase();
    ctx.globalAlpha = 0.6; ctx.drawImage(this.base, 0, 0, w, h); ctx.globalAlpha = 1;
    for (const r of here) for (const X of [CX(r) * w, CX(r) * w - w, CX(r) * w + w]) {
      ctx.beginPath(); ctx.arc(X, CY(r) * h, cell * 0.4, 0, 7); ctx.fillStyle = lineColour(s, 62); ctx.globalAlpha = 0.75; ctx.fill(); ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
  }
}
