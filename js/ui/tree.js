// The living tree. Time runs left to right; line width is biomass, colour is
// lineage, a cross is an extinction. Drag to pan, pinch or scroll to zoom.
import { TIME, TREE, my } from '../config.js';
import { widthOf } from '../sim/life.js';
import { lineColour, sprite } from '../creature/draw.js';
import { lookOf } from '../game.js';
import { calm, fitCanvas, pixelRatio } from './dom.js';

const TOP = 22, LEFT = 12;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class TreeView {
  constructor(canvas, { onTap, onHold, onChange }) {
    Object.assign(this, { canvas, onTap, onHold, onChange, hideStubs: true, focus: null });
    this.pointers = new Map();
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => this.up(e, t === 'pointerup'));
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const b = canvas.getBoundingClientRect();
      // A trackpad scrolls in small steps and pans; a mouse wheel or a pinch zooms.
      if (e.ctrlKey || e.deltaMode || (!e.deltaX && Math.abs(e.deltaY) >= 100)) this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - b.left, e.clientY - b.top);
      else if (this.game) { this.follow = false; this.px -= e.deltaX; this.py -= e.deltaY; this.touch(); }
    }, { passive: false });
  }

  setGame(game) { this.game = game; this.y = new Map(); this.rowsKey = ''; this.fit(); }
  fit() { this.follow = true; this.touch(); }
  touch() { this.dirty = true; this.onChange?.(); }

  // Rows: a parent, then its daughters from the latest to the earliest, so that
  // no branch ever crosses another.
  layout() {
    const { sim } = this.game, key = `${sim.species.length}|${sim.deaths.length}|${this.hideStubs}|${this.game.pinned}`;
    if (key === this.rowsKey) return;
    this.rowsKey = key;
    const kids = new Map();
    for (const s of sim.species) if (s.parent !== null) (kids.get(s.parent) || kids.set(s.parent, []).get(s.parent)).push(s);
    const keep = new Set();
    for (let i = sim.species.length - 1; i >= 0; i--) {
      const s = sim.species[i];
      const stub = s.death !== null && s.death - s.birth < TREE.hideShorterThan && !(kids.get(s.id) || []).some((k) => keep.has(k.id));
      if (!this.hideStubs || !stub || s.id === this.game.pinned) keep.add(s.id);
    }
    this.rows = [];
    const stack = sim.species.length ? [sim.species[0]] : [];
    while (stack.length) {
      const s = stack.pop();
      if (keep.has(s.id)) this.rows.push(s);
      stack.push(...(kids.get(s.id) || [])); // earliest pushed first, so the latest comes out next
    }
    this.rowOf = new Map(this.rows.map((s, i) => [s.id, i]));
    this.hidden = sim.species.length - this.rows.length;
  }

  view(w, h) {
    const { sim } = this.game, tick = sim.tick;
    this.pad = w > 620 ? 150 : 44;
    if (this.follow) {
      this.sx = (w - LEFT - this.pad) / Math.max(my(40), tick);
      this.row = clamp((h - TOP - 10) / Math.max(1, this.rows.length), 5, 30);
      this.px = 0;
      this.py = 0;
    }
    const high = this.rows.length * this.row, wide = tick * this.sx;
    this.px = clamp(this.px, Math.min(0, w - LEFT - this.pad - wide), 0);
    this.py = clamp(this.py, Math.min(0, h - TOP - 10 - high), 0);
  }
  X(t) { return LEFT + this.px + t * this.sx; }
  Y(id) { return this.y.get(id); }

  // Redraws only when something changed. Returns true while rows are still gliding.
  draw(dt) {
    const { sim } = this.game || {};
    if (!sim) return false;
    if (!this.dirty && this.lastTick === sim.tick && !this.gliding) return false;
    const f = fitCanvas(this.canvas);
    if (!f) return false;
    const { ctx, w, h } = f;
    this.layout(); this.view(w, h);
    this.dirty = false; this.lastTick = sim.tick; this.gliding = false;
    const ease = calm() ? 1 : 1 - Math.exp(-dt * 9);
    this.rows.forEach((s, i) => {
      const goal = TOP + this.py + (i + 0.5) * this.row, at = this.y.get(s.id) ?? (this.y.get(s.parent) ?? goal);
      const next = Math.abs(goal - at) < 0.4 || this.pointers.size ? goal : at + (goal - at) * ease;
      if (next !== goal) this.gliding = true;
      this.y.set(s.id, next);
    });
    ctx.clearRect(0, 0, w, h);
    this.drawTime(ctx, w, h);
    ctx.save(); ctx.beginPath(); ctx.rect(0, TOP - 4, w, h); ctx.clip();
    const line = this.kin();
    for (const s of this.rows) this.drawBranch(ctx, s, w, h, line);
    this.drawTips(ctx, w, h, line);
    ctx.restore();
    return this.gliding;
  }

  // The highlighted family: ancestors and descendants of the focused species.
  kin() {
    const { sim, pinned } = this.game, id = this.focus ?? pinned;
    if (id === null || !sim.species[id]) return null;
    const set = new Set([id]);
    for (let s = sim.species[id]; s; s = sim.species[s.parent]) set.add(s.id);
    const below = new Set([id]);
    for (const s of sim.species) if (below.has(s.parent)) { below.add(s.id); set.add(s.id); }
    return set;
  }

  drawTime(ctx, w, h) {
    const { sim } = this.game;
    ctx.font = '11px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const stepMy = [5, 10, 25, 50, 100, 200].find((s) => my(s) * this.sx > 54) || 500;
    for (let t = 0; t <= Math.max(sim.tick, TIME.endTick); t += my(stepMy)) {
      const x = this.X(t); if (x < 0 || x > w) continue;
      ctx.fillStyle = 'rgba(211,174,107,.13)'; ctx.fillRect(x, TOP - 4, 1, h);
      ctx.fillStyle = '#a39c8c'; ctx.fillText(`${t / my(1)}`, x + 3, 9);
    }
    for (const e of sim.log) {
      const x = this.X(e.t); if (x < -20 || x > w) continue;
      if (e.type === 'mass') { ctx.fillStyle = 'rgba(224,86,70,.14)'; ctx.fillRect(this.X(e.t - my(35)), TOP - 4, my(35) * this.sx, h); ctx.fillStyle = '#ee8d7c'; ctx.fillRect(x, TOP - 4, 1, h); }
      if (e.type === 'innovation') { ctx.setLineDash([2, 4]); ctx.strokeStyle = 'rgba(242,210,142,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, TOP - 4); ctx.lineTo(x, h); ctx.stroke(); ctx.setLineDash([]); }
    }
    const now = this.X(sim.tick);
    if (now < w) { ctx.fillStyle = 'rgba(233,226,210,.35)'; ctx.fillRect(now, TOP - 4, 1, h); }
  }

  drawBranch(ctx, s, w, h, line) {
    const { sim } = this.game, y = this.Y(s.id), end = s.death ?? sim.tick, x0 = this.X(s.birth), x1 = this.X(end);
    if (x1 < -20 || x0 > w + 20) return;
    const alpha = line && !line.has(s.id) ? (this.focus !== null ? 0.25 : 0.55) : 1, thick = Math.min(11, this.row * 0.72);
    ctx.globalAlpha = alpha; ctx.fillStyle = ctx.strokeStyle = lineColour(s, s.death === null ? 62 : 46);
    let from = x0;
    const parentY = s.parent !== null ? this.nearestShown(s) : null;
    if (parentY !== null) {
      const run = Math.min(14, Math.max(2, (x1 - x0) * 0.6));
      ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0, parentY); ctx.quadraticCurveTo(x0, y, x0 + run, y); ctx.stroke();
      from = x0 + run;
    }
    if (y < -20 || y > h + 20) { ctx.globalAlpha = 1; return; }
    const first = Math.ceil(s.birth / TREE.sampleEvery) * TREE.sampleEvery, n = s.hist.length, stride = Math.max(1, Math.ceil(3 / (TREE.sampleEvery * this.sx)));
    const up = [], down = [];
    for (let i = 0; i < n; i += stride) {
      const x = this.X(first + i * TREE.sampleEvery); if (x < from) continue; if (x > w + 30) break;
      const half = 0.5 + widthOf(s.hist[i]) * thick / 2;
      up.push([x, y - half]); down.push([x, y + half]);
    }
    const lastHalf = n ? 0.5 + widthOf(s.hist[n - 1]) * thick / 2 : 0.7, tip = s.death === null ? lastHalf : 0.4;
    ctx.beginPath(); ctx.moveTo(from, y - 0.6);
    for (const p of up) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(x1, y - tip); ctx.lineTo(x1, y + tip);
    for (let i = down.length - 1; i >= 0; i--) ctx.lineTo(down[i][0], down[i][1]);
    ctx.lineTo(from, y + 0.6); ctx.closePath(); ctx.fill();
    if (s.death !== null) {
      const c = clamp(this.row * 0.24, 2, 4.5);
      ctx.strokeStyle = '#d8cfbd'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x1 - c, y - c); ctx.lineTo(x1 + c, y + c); ctx.moveTo(x1 + c, y - c); ctx.lineTo(x1 - c, y + c); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Hidden parents are skipped: a branch hangs from its nearest visible ancestor.
  nearestShown(s) {
    for (let p = this.game.sim.species[s.parent]; p; p = this.game.sim.species[p.parent]) if (this.rowOf.has(p.id)) return this.Y(p.id);
    return null;
  }

  drawTips(ctx, w, h, line) {
    const { sim, pinned } = this.game, dpr = pixelRatio(), tipX = this.X(sim.tick) + 5;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = `italic ${clamp(this.row * 0.62, 10, 14)}px Georgia, "Noto Serif", serif`;
    for (const s of this.rows) {
      const special = s.id === pinned || s.id === this.focus;
      if (s.death !== null ? !special : this.row < 13 && !special) continue;
      const y = this.Y(s.id), x = s.death === null ? tipX : this.X(s.death) + 6, size = clamp(this.row * 1.15, special ? 24 : 16, 30);
      if (y < 0 || y > h + 20) continue;
      ctx.globalAlpha = line && !line.has(s.id) ? (this.focus !== null ? 0.35 : 0.65) : 1;
      ctx.drawImage(sprite(lookOf(s), Math.round(size * dpr / 4) * 4), x, y - size / 2, size, size);
      if (special) { ctx.strokeStyle = s.id === pinned ? '#f2d28e' : '#e9e2d2'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x + size / 2, y, size / 2 + 1, 0, 7); ctx.stroke(); }
      if (this.pad > 100) { ctx.fillStyle = '#cfc7b6'; ctx.fillText(s.name, x + size + 5, y, w - x - size - 8); }
    }
    ctx.globalAlpha = 1;
  }

  hit(x, y) {
    const { sim } = this.game, t = (x - LEFT - this.px) / this.sx;
    let best = null, bd = 26;
    for (const s of this.rows || []) {
      const end = s.death ?? sim.tick + 50 / this.sx, off = t < s.birth ? (s.birth - t) * this.sx : t > end ? (t - end) * this.sx : 0;
      const d = Math.abs(this.Y(s.id) - y) + off;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  zoom(k, x, y) {
    if (!this.game || !this.sx) return;
    const { sim } = this.game, w = this.canvas.clientWidth, h = this.canvas.clientHeight, sx = this.sx, row = this.row;
    this.follow = false;
    this.sx = clamp(sx * k, (w - LEFT - this.pad) / Math.max(my(40), sim.tick), 3);
    this.row = clamp(row * k, Math.min(5, (h - TOP) / Math.max(1, this.rows.length)), 40);
    this.px = x - LEFT - (x - LEFT - this.px) * this.sx / sx;
    this.py = y - TOP - (y - TOP - this.py) * this.row / row;
    this.touch();
  }

  local(e) { const b = this.canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }
  down(e) {
    if (!this.game) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
    this.pointers.set(e.pointerId, this.local(e));
    this.start = this.local(e); this.moved = this.pointers.size > 1;
    clearTimeout(this.timer);
    if (this.pointers.size === 1) this.timer = setTimeout(() => { const s = !this.moved && this.hit(...this.start); if (s) { this.moved = true; this.onHold(s); } }, 550);
  }
  move(e) {
    const was = this.pointers.get(e.pointerId);
    if (!was) return;
    const now = this.local(e);
    if (!this.moved && Math.hypot(now[0] - this.start[0], now[1] - this.start[1]) > 8) { this.moved = true; clearTimeout(this.timer); }
    if (!this.moved) return;
    if (this.pointers.size === 1) { this.follow = false; this.px += now[0] - was[0]; this.py += now[1] - was[1]; this.touch(); }
    else {
      const other = [...this.pointers].find(([id]) => id !== e.pointerId)[1], d = (p) => Math.max(20, Math.hypot(p[0] - other[0], p[1] - other[1]));
      this.zoom(d(now) / d(was), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
    }
    this.pointers.set(e.pointerId, now);
  }
  up(e, clean) {
    if (!this.pointers.delete(e.pointerId)) return;
    clearTimeout(this.timer);
    if (clean && !this.moved && !this.pointers.size) { const s = this.hit(...this.local(e)); if (s) this.onTap(s); }
    this.touch();
  }
}
