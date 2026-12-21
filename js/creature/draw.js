// Draws a creature from its genes. Shape follows function: every ecological
// gene has a visible sign (spec section 7). All geometry is built in a free
// unit space, measured, and then fitted to the box, so nothing is ever clipped.
import { RENDER } from '../config.js';
import { Rng } from '../rng.js';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const step = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hsl = (h, s, l, a = 1) => `hsla(${((h % 360) + 360) % 360 | 0},${clamp(s, 0, 100) | 0}%,${clamp(l, 0, 100) | 0}%,${a})`;

// Each guild owns a part of the colour wheel; a lineage drifts within it.
export const hueOf = (guild, cos) => [mix(78, 188, cos.hue), mix(18, 56, cos.hue), mix(268, 352, cos.hue)][guild];
export const lineColour = (s, light = 62) => hsl(hueOf(s.guild, s.cosmetic), 62, light);

// --- drawing surface -------------------------------------------------------
// With no context it only records extents; with one it draws, scaled to fit.
class Pen {
  constructor(ctx, s = 1, ox = 0, oy = 0, minLine = 0) {
    Object.assign(this, { ctx, s, ox, oy, minLine, x0: 9, y0: 9, x1: -9, y1: -9 });
  }
  seen(x, y, r = 0) {
    if (x - r < this.x0) this.x0 = x - r; if (x + r > this.x1) this.x1 = x + r;
    if (y - r < this.y0) this.y0 = y - r; if (y + r > this.y1) this.y1 = y + r;
  }
  trace(pts, closed, sharp) {
    const { ctx, s, ox, oy } = this;
    if (!ctx) { for (const p of pts) this.seen(p[0], p[1]); return; }
    const X = (p) => ox + p[0] * s, Y = (p) => oy + p[1] * s;
    ctx.beginPath();
    const n = pts.length;
    if (sharp || n < 3) {
      pts.forEach((p, i) => (i ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
      if (closed) ctx.closePath();
      return;
    }
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (closed) {
      const m0 = mid(pts[n - 1], pts[0]);
      ctx.moveTo(X(m0), Y(m0));
      for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); ctx.quadraticCurveTo(X(pts[i]), Y(pts[i]), X(m), Y(m)); }
      ctx.closePath();
    } else {
      ctx.moveTo(X(pts[0]), Y(pts[0]));
      for (let i = 1; i < n - 1; i++) { const m = i === n - 2 ? pts[n - 1] : mid(pts[i], pts[i + 1]); ctx.quadraticCurveTo(X(pts[i]), Y(pts[i]), X(m), Y(m)); }
    }
  }
  fill(pts, style, sharp) { this.trace(pts, true, sharp); if (this.ctx) { this.ctx.fillStyle = style; this.ctx.fill(); } }
  line(pts, width, style, closed = false, sharp = false) {
    this.trace(pts, closed, sharp);
    if (!this.ctx) return;
    this.ctx.lineWidth = Math.max(this.minLine, width * this.s);
    this.ctx.strokeStyle = style; this.ctx.lineCap = 'round'; this.ctx.lineJoin = 'round';
    this.ctx.stroke();
  }
  dot(x, y, r, style, ry = r, rot = 0) {
    if (!this.ctx) { this.seen(x, y, Math.max(r, ry)); return; }
    this.ctx.beginPath();
    this.ctx.ellipse(this.ox + x * this.s, this.oy + y * this.s, Math.max(0.1, r * this.s), Math.max(0.1, ry * this.s), rot, 0, TAU);
    this.ctx.fillStyle = style; this.ctx.fill();
  }
  // A limb: a curve that narrows from w0 to w1.
  taper(pts, w0, w1, style) {
    const f = frames(pts), L = [], R = [];
    f.forEach((p, i) => {
      const w = Math.max(this.minLine / this.s / 2, mix(w0, w1, i / (f.length - 1)) / 2);
      L.push([p.x + p.nx * w, p.y + p.ny * w]); R.push([p.x - p.nx * w, p.y - p.ny * w]);
    });
    this.fill([...L, ...R.reverse()], style);
  }
  grad(x0, y0, x1, y1, stops) {
    if (!this.ctx) return '#000';
    const g = this.ctx.createLinearGradient(this.ox + x0 * this.s, this.oy + y0 * this.s, this.ox + x1 * this.s, this.oy + y1 * this.s);
    stops.forEach(([o, c]) => g.addColorStop(o, c));
    return g;
  }
  inside(pts, draw, sharp) {
    if (!this.ctx) return;
    this.ctx.save(); this.trace(pts, true, sharp); this.ctx.clip(); draw(); this.ctx.restore();
  }
}

function frames(pts) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return { x: p[0], y: p[1], tx: dx / l, ty: dy / l, nx: dy / l, ny: -dx / l }; // the normal points up when heading right
  });
}

// Smooth interpolation through [u, value...] keys.
function keyed(keys, u) {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], t = step(u, a[0], b[0]);
  return a.slice(1).map((v, k) => mix(v, b[k + 1], t));
}

// Sweeps a radius along a spine. u runs from 0 (tail) to 1 (head).
function sweep(point, radius, n = 26) {
  const f = frames(Array.from({ length: n + 1 }, (_, i) => point(i / n)));
  f.forEach((p, i) => { p.r = Math.max(0.004, radius(i / n)); });
  const top = f.map((p) => [p.x + p.nx * p.r, p.y + p.ny * p.r]);
  const bottom = f.map((p) => [p.x - p.nx * p.r, p.y - p.ny * p.r]);
  const h = f[n];
  const cap = [-0.6, 0, 0.6].map((a) => [h.x + (h.tx * Math.cos(a) - h.nx * Math.sin(a)) * h.r, h.y + (h.ty * Math.cos(a) - h.ny * Math.sin(a)) * h.r]);
  const at = (u, side = 0) => {
    const p = f[clamp(Math.round(u * n), 0, n)];
    return [p.x + p.nx * p.r * side, p.y + p.ny * p.r * side, p];
  };
  return { f, at, outline: [...top, ...cap, ...bottom.reverse()] };
}

// --- traits ---------------------------------------------------------------
function traitsOf(genes, guild, cos, small, time) {
  const [temp, land, size, defence, mob] = genes;
  const cold = 1 - step(temp, 0.18, 0.45), hot = step(temp, 0.62, 0.88);
  const H = hueOf(guild, cos);
  const matte = step(land, 0.35, 0.7);
  const sat = 66 - cold * 34 + hot * 12 - matte * 10, light = 56 + cold * 15 - matte * 5;
  const warn = step(defence, 0.4, 0.75);
  const accentHue = warn > 0.5 ? mix(52, 6, cos.hue2) : H + 50 + 230 * cos.hue2;
  const alpha = mix(0.86, 1, matte);
  return {
    temp, land, size, defence, mob, cold, hot, matte, warn, H, sat, light, guild, cos, small, time,
    bulk: mix(0.72, 1.36, size) * (1 + cold * 0.2 - hot * 0.14) * (1 - mob * 0.16),
    stretch: 1 + mob * 0.24 + hot * 0.12 - cold * 0.16,
    limb: (1 - cold * 0.32 + hot * 0.3) * mix(0.74, 1.3, mob),
    thick: mix(0.6, 1.5, size) * (small ? 1.5 : 1),
    base: hsl(H, sat, light, alpha), pale: hsl(H + 14, sat, light + 17, alpha), deep: hsl(H - 16, sat + 4, light - 30, alpha),
    dark: hsl(H - 20, sat, 13), soft: hsl(H + 8, sat, light + 6, 0.42), ink: hsl(H + 12, sat * 0.7, 88, 0.85),
    accent: hsl(accentHue, 74 - cold * 20 + warn * 14, 62), accentSoft: hsl(accentHue, 70, 62, 0.55),
    rng: new Rng(Math.round(cos.patScale * 997) * 31 + Math.round(cos.seg * 991)),
    kind: (v, n) => Math.min(n - 1, Math.floor(v * n)),
    wave: (speed, phase = 0) => Math.sin(time * speed + phase),
  };
}

// --- shared parts ---------------------------------------------------------
function skin(pen, c, outline, body) {
  let y0 = 9, y1 = -9, x0 = 9, x1 = -9;
  for (const [x, y] of outline) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  pen.fill(outline, pen.grad(x0, y0, mix(x0, x1, 0.25), y1, [[0, c.pale], [0.45, c.base], [1, c.deep]]));
  if (c.small) return;
  pen.inside(outline, () => {
    pattern(pen, c, body, { x0, x1, y0, y1 });
    // Shade below, light above: the rim makes it glow against the night.
    pen.fill([[x0, y1], [x1, y1], [x1, mix(y0, y1, 0.72)], [mix(x0, x1, 0.5), mix(y0, y1, 0.86)], [x0, mix(y0, y1, 0.72)]], hsl(c.H - 20, c.sat, 10, 0.3));
    pen.line(outline.map(([x, y]) => [x + 0.012, y + 0.02]), 0.055, hsl(c.H + 20, 70, 90, mix(0.42, 0.2, c.matte)), true);
  });
  pen.line(outline, 0.012, c.ink, true);
}

function pattern(pen, c, body, box) {
  const kind = c.kind(c.cos.pattern, 6), n = Math.round(mix(4, 13, c.cos.patScale));
  const w = box.x1 - box.x0, h = box.y1 - box.y0, r = mix(0.11, 0.035, c.cos.patScale);
  const at = (u, side) => (body ? body.at(u, side) : [box.x0 + w * u, mix(box.y0, box.y1, 0.5 - side / 2)]);
  const tint = c.warn > 0.5 ? c.accent : c.accentSoft;
  if (kind === 1 || (kind !== 2 && c.warn > 0.5 && c.guild > 0)) { // cross-bands
    for (let i = 1; i < n; i++) {
      const u = i / n, a = at(u, 1.1), m = at(Math.min(1, u + 0.03), 0), b = at(u, -0.35 - 0.6 * c.warn);
      pen.line([a, m, b], 0.6 * w / n * 0.42, tint);
    }
  } else if (kind === 2) { // spots
    for (let i = 0; i < n * 3; i++) { const p = at(c.rng.next(), c.rng.range(-0.6, 0.95)); pen.dot(p[0], p[1], r * c.rng.range(0.5, 1.1), tint); }
  } else if (kind === 3) { // lengthwise stripes
    for (const side of [0.55, 0.05]) pen.line(Array.from({ length: 12 }, (_, i) => at(i / 11, side)), r * 0.5, tint);
  } else if (kind === 4) { // eyespots
    for (let i = 0; i < Math.ceil(n / 2.5); i++) {
      const p = at((i + 0.8) / (n / 2.5 + 0.8), 0.25);
      pen.dot(p[0], p[1], r * 1.25, tint); pen.dot(p[0], p[1], r * 0.8, c.dark); pen.dot(p[0], p[1], r * 0.35, c.pale);
    }
  } else if (kind === 5) { // mottling
    for (let i = 0; i < n * 7; i++) { const p = at(c.rng.next(), c.rng.range(-1, 1)); pen.dot(p[0], p[1], r * c.rng.range(0.2, 0.6), i % 3 ? c.soft : tint); }
  }
  if (c.cold > 0.4) { // dense, frosted texture
    for (let i = 0; i < 46; i++) { const p = at(c.rng.next(), c.rng.range(-0.2, 1)); pen.line([[p[0], p[1]], [p[0] - 0.03, p[1] + 0.045]], 0.008, hsl(c.H, 20, 94, 0.45 * c.cold)); }
  }
}

// Plates and spines from the defence gene; a decorative crest without it.
function armour(pen, c, body, from = 0.14, to = 0.86, scale = 1) {
  const show = step(c.defence, 0.22, 0.85);
  if (show > 0.04) {
    const n = Math.round(mix(4, 9, c.cos.seg)), h = (0.07 + 0.25 * show) * scale, round = c.cos.crest < 0.4;
    for (let i = 0; i < n; i++) {
      const u = mix(from, to, i / (n - 1)), half = (to - from) / n * 0.62;
      const a = body.at(u - half, 0.86), b = body.at(u + half, 0.86), [x, y, f] = body.at(u, 0.9);
      const tall = h * (0.55 + 0.45 * Math.sin(Math.PI * (i + 0.7) / (n + 0.4)));
      const tip = [x + f.nx * tall - f.tx * tall * 0.35, y + f.ny * tall - f.ty * tall * 0.35];
      const pts = round ? [a, [a[0] + f.nx * tall * 0.9, a[1] + f.ny * tall * 0.9], tip, [b[0] + f.nx * tall * 0.7, b[1] + f.ny * tall * 0.7], b] : [a, tip, b];
      pen.fill(pts, i % 2 ? c.accent : c.warn > 0.5 ? c.dark : c.pale, !round);
      if (!c.small) pen.line(pts, 0.01, c.ink, false, !round);
    }
  } else if (!c.small || c.hot > 0.5) {
    const kind = c.kind(c.cos.crest, 4);
    if (kind === 1 || c.hot > 0.6) { // a cooling frill
      const n = 9, up = 0.12 + 0.14 * c.hot, pts = [body.at(from, 0.8)];
      for (let i = 0; i <= n; i++) { const [x, y, f] = body.at(mix(from, to, i / n), 0.9); const t = up * Math.sin(Math.PI * (i + 0.5) / (n + 1)) * (i % 2 ? 1 : 0.78); pts.push([x + f.nx * t - f.tx * 0.03, y + f.ny * t - f.ty * 0.03]); }
      pts.push(body.at(to, 0.8));
      pen.fill(pts, c.accentSoft);
      if (!c.small) pen.line(pts, 0.009, c.ink);
    } else if (kind === 2) { // a tuft
      for (let i = 0; i < 4; i++) { const [x, y, f] = body.at(to - i * 0.045, 0.9); pen.taper([[x, y], [x + f.nx * 0.1 - 0.03, y + f.ny * 0.1], [x + f.nx * 0.16 - 0.1, y + f.ny * 0.17]], 0.03, 0.006, c.accent); }
    }
  }
}

function eye(pen, c, x, y, r) {
  const R = r * (c.small ? 1.45 : 1);
  pen.dot(x, y, R * 1.18, c.dark);
  pen.dot(x, y, R, c.guild === 2 ? hsl(48, 95, 66) : hsl(c.H + 180, 25, 95));
  if (c.guild === 2) pen.dot(x + R * 0.25, y, R * 0.26, '#0a0508', R * 0.85);
  else pen.dot(x + R * 0.12, y + R * 0.1, R * 0.6, '#0a0a10', R * 0.52);
  if (!c.small) pen.dot(x - R * 0.28, y - R * 0.38, R * 0.22, '#fff');
}

// Grazers: side eyes and a downward mouth. Hunters: forward eyes and jaws.
function face(pen, c, x, y, r) {
  const er = r * mix(0.46, 0.25, c.size), n = 1 + c.kind(c.cos.eyes, 3);
  if (c.guild === 2) {
    const gape = 0.34 + 0.1 * c.wave(1.7), jaw = r * mix(1.25, 1.75, c.size);
    const hinge = [x - r * 0.1, y + r * 0.25];
    const up = [x + jaw * 1.05, y - r * 0.02 - gape * r * 0.3], low = [x + jaw * 0.92, y + r * 0.45 + gape * r];
    pen.fill([hinge, up, low], c.dark, true);
    pen.fill([[x - r * 0.5, y - r * 0.85], [x + r * 0.6, y - r * 0.72], [up[0], up[1] - r * 0.12], up, [x + r * 0.4, y + r * 0.12], hinge], c.base);
    pen.fill([hinge, [x + r * 0.5, y + r * 0.62 + gape * r * 0.4], low, [low[0] - r * 0.1, low[1] + r * 0.18], [x + r * 0.3, y + r * 1.05], [x - r * 0.6, y + r * 0.85]], c.deep);
    const teeth = c.small ? 2 : 5;
    for (let i = 0; i < teeth; i++) {
      const t = mix(0.4, 0.96, i / (teeth - 1)), w = r * (c.small ? 0.2 : 0.09), h = r * (c.small ? 0.42 : 0.27);
      const a = [mix(hinge[0], up[0], t), mix(hinge[1], up[1], t)], b = [mix(hinge[0], low[0], t), mix(hinge[1], low[1], t)];
      pen.fill([[a[0] - w, a[1]], [a[0] + w, a[1]], [a[0], a[1] + h]], '#fff6e2', true);
      if (!c.small) pen.fill([[b[0] - w, b[1]], [b[0] + w, b[1]], [b[0], b[1] - h * 0.8]], '#fff6e2', true);
    }
    for (let i = n - 1; i >= 0; i--) eye(pen, c, x + r * (0.48 - i * 0.42), y - r * (0.42 + i * 0.12), er * (1 - i * 0.2));
    if (!c.small) pen.line([[x + r * 0.08, y - r * 0.95], [x + r * 0.95, y - r * 0.62]], r * 0.13, c.dark); // brow
  } else {
    const sx = x + r * 0.78, sy = y + r * 0.62;
    pen.fill([[x + r * 0.1, y - r * 0.2], [x + r * 0.95, y], [sx + r * 0.42, sy + r * 0.2], [sx + r * 0.1, sy + r * 0.5], [x + r * 0.1, y + r * 0.8]], c.base);
    if (!c.small) {
      pen.line([[sx - r * 0.18, sy + r * 0.34], [sx + r * 0.12, sy + r * 0.24], [sx + r * 0.36, sy + r * 0.3]], r * 0.08, c.dark);
      pen.dot(sx + r * 0.24, sy - r * 0.1, r * 0.055, c.dark);
    }
    for (let i = n - 1; i >= 0; i--) eye(pen, c, x + r * (0.12 - i * 0.52), y - r * mix(0.12, 0.46, c.cos.eyePos), er * (1.12 - i * 0.24));
  }
}

function leaf(pen, c, x, y, angle, len, wide, style) {
  const dx = Math.cos(angle), dy = Math.sin(angle), nx = -dy, ny = dx, p = (t, s) => [x + dx * len * t + nx * wide * s, y + dy * len * t + ny * wide * s];
  const type = c.kind(c.cos.limbShape, 4);
  const pts = type === 0 ? [p(0, 0), p(0.3, 0.9), p(0.75, 0.7), p(1.05, 0), p(0.75, -0.7), p(0.3, -0.9)] // blade
    : type === 1 ? [p(0, 0), p(0.5, 0.35), p(0.8, 1), p(1.1, 0.55), p(1.1, -0.55), p(0.8, -1), p(0.5, -0.35)] // paddle
    : type === 2 ? [p(0, 0), p(0.25, 0.8), p(0.4, 0.35), p(0.55, 0.85), p(0.7, 0.3), p(0.85, 0.6), p(1.1, 0), p(0.85, -0.6), p(0.7, -0.3), p(0.55, -0.85), p(0.4, -0.35), p(0.25, -0.8)] // toothed
    : [p(0, 0), p(0.35, 0.4), p(1.15, 0.12), p(1.15, -0.12), p(0.35, -0.4)]; // ribbon
  pen.fill(pts, style || pen.grad(x, y, x + dx * len, y + dy * len, [[0, c.deep], [0.6, c.base], [1, c.pale]]));
  if (c.small) return;
  pen.line(pts, 0.008, c.ink, true);
  pen.line([p(0.08, 0), p(0.9, 0)], 0.009, c.soft);
}

function leg(pen, c, x, y, ground, dir, phase, style, w) {
  const swing = 0.07 * c.wave(2.2 + c.mob * 2, phase), lift = Math.max(0, 0.05 * c.wave(2.2 + c.mob * 2, phase + 1.4));
  const h = ground - y, foot = [x + dir * h * 0.16 + swing, ground - lift], knee = [x + dir * h * 0.42 + swing * 0.5, y + h * 0.45];
  pen.taper([[x, y - 0.03], mid2([x, y], knee), knee, mid2(knee, foot), foot], w, w * 0.5, style);
  const toe = w * mix(0.9, 1.5, c.size);
  pen.fill([[foot[0] - toe * 0.4, foot[1] - w * 0.35], [foot[0] + toe, foot[1] - w * 0.1], [foot[0] + toe * 1.15, foot[1] + w * 0.25], [foot[0] - toe * 0.5, foot[1] + w * 0.25]], style);
}
const mid2 = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

function fin(pen, c, x, y, angle, len, wide, style) {
  const p = (t, s) => [x + Math.cos(angle) * len * t - Math.sin(angle) * wide * s, y + Math.sin(angle) * len * t + Math.cos(angle) * wide * s];
  const pts = [p(0, -0.35), p(0.55, -0.8), p(1, -0.45), p(0.92, 0.1), p(0.6, 0.75), p(0, 0.4)];
  pen.fill(pts, style);
  if (c.small) return;
  for (let i = 0; i < 5; i++) pen.line([p(0.05, 0), p(0.88, -0.45 + i * 0.22)], 0.007, c.soft);
  pen.line(pts, 0.009, c.ink, true);
}

function tailFin(pen, c, x, y, size) {
  const kind = c.kind(c.cos.tail, 4), s = size, w = 0.12 * c.wave(3, 0.5) * s;
  const shapes = [
    [[0.1, 0], [-0.55, -0.75], [-0.95, -1.05], [-0.62, w], [-0.95, 1.05], [-0.55, 0.75]], // forked
    [[0.1, 0], [-0.4, -0.7], [-0.85, -0.65], [-1, w], [-0.85, 0.65], [-0.4, 0.7]], // fan
    [[0.1, -0.05], [-0.6, -0.34], [-1.55, w], [-0.6, 0.34], [0.1, 0.05]], // lance
    [[0.1, -0.1], [-0.5, -0.5 + w], [-1, -0.1 - w], [-1.6, -0.4 + w], [-1.3, 0.2 + w], [-0.6, 0.35], [0.1, 0.1]], // ribbon
  ];
  const pts = shapes[kind].map(([a, b]) => [x + a * s, y + b * s]);
  pen.fill(pts, c.matte > 0.5 ? c.deep : c.accentSoft);
  if (!c.small) { for (const q of pts.slice(1)) pen.line([[x, y], q], 0.007, c.soft); pen.line(pts, 0.01, c.ink, true); }
}

function feelers(pen, c, x, y, len) {
  for (const d of [0, 1]) {
    const w = 0.05 * c.wave(1.8, d * 1.7);
    pen.taper([[x, y], [x + len * 0.45, y - len * (0.5 + d * 0.28)], [x + len * (0.85 - d * 0.2), y - len * (0.62 + d * 0.4) + w]], 0.026 * c.thick, 0.008, c.pale);
    if (!c.small) pen.dot(x + len * (0.85 - d * 0.2), y - len * (0.62 + d * 0.4) + w, 0.022, c.accent);
  }
}

// --- the eight body plans -------------------------------------------------
const plans = {
  mat(pen, c) {
    const lobes = Math.round(mix(5, 9, c.cos.seg)), w = 0.8 * c.stretch, h = 0.42 * c.bulk, out = [];
    for (let i = 0; i <= 30; i++) {
      const a = Math.PI * (1 - i / 30), bump = 1 + 0.11 * Math.sin(a * lobes + c.cos.curve * 6) + 0.02 * c.wave(1.4, i);
      out.push([Math.cos(a) * w * bump, 0.3 - Math.sin(a) ** 0.8 * h * bump]);
    }
    const body = { at: (u, side = 0) => { const p = out[clamp(Math.round((1 - u) * 30), 0, 30)], q = out[30 - clamp(Math.round((1 - u) * 30), 0, 30)]; const y = side > 0 ? mix(0.2, q[1], side) : mix(0.2, 0.42, -side); return [q[0], y, { nx: q[0] * 0.5, ny: -0.9, tx: 0.9, ty: q[0] * 0.5, x: p[0] }]; } };
    if (c.guild === 0) {
      const n = Math.round(mix(5, 11, c.cos.limbs));
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, [x, y] = body.at(u, 0.8);
        leaf(pen, c, x, y, -Math.PI / 2 + (u - 0.5) * 1.5 + 0.06 * c.wave(1.2, i), (0.2 + 0.2 * Math.sin(Math.PI * u)) * c.limb * mix(1, 1.4, c.hot), 0.07 * c.thick);
      }
    }
    for (let i = 0; i < 5; i++) { // a creeping or rooted skirt
      const x = mix(-w * 0.85, w * 0.85, i / 4);
      pen.taper([[x, 0.3], [x + 0.02, 0.4], [x + Math.sign(x || 1) * 0.08 + 0.02 * c.wave(1.5, i), 0.5]], 0.1 * c.thick, 0.02, c.deep);
    }
    const outline = [...out, [w * 0.7, 0.42], [0, 0.44], [-w * 0.7, 0.42]];
    armour(pen, c, body, 0.16, 0.84);
    skin(pen, c, outline, body);
    if (c.guild > 0) face(pen, c, w * 0.62, 0.12, 0.2 * c.bulk);
  },

  frond(pen, c) {
    const h = 1.35 * c.stretch * mix(0.85, 1.1, c.hot), lean = (c.cos.curve - 0.5) * 0.7, n = Math.round(mix(4, 9, c.cos.seg));
    const spine = (u) => [lean * u * u + 0.05 * u * c.wave(1.1, -u * 2), 0.7 - h * u];
    const body = sweep(spine, (u) => 0.07 * c.bulk * mix(1.25, 0.35, u) * (1 + 0.25 * c.size));
    for (const d of [-1, -0.4, 0.4, 1]) pen.taper([[0, 0.66], [d * 0.16, 0.74 + 0.04 * c.matte], [d * mix(0.2, 0.36, c.matte), 0.78 + 0.1 * c.matte]], 0.08 * c.thick, 0.015, c.deep);
    const wide = c.kind(c.cos.limbs, 3); // feather, fan or pods
    for (let i = 0; i < n; i++) {
      const u = mix(0.24, 0.96, i / (n - 1)), [x, y] = spine(u);
      const len = (wide === 1 ? 0.3 + 0.42 * u : 0.52 * Math.sin(Math.PI * mix(0.28, 0.9, u))) * c.limb * mix(1, 1.2, c.size);
      for (const side of [-1, 1]) {
        const a = -Math.PI / 2 + side * mix(1.25, 0.45, u) * (1 + 0.15 * c.cold) + 0.05 * c.wave(1.3, i + side);
        leaf(pen, c, x, y, a, len, len * mix(0.2, 0.32, c.cold) * (0.8 + 0.4 * c.size));
        if (wide === 2) pen.dot(x + Math.cos(a) * len * 1.08, y + Math.sin(a) * len * 1.08, 0.045 * c.bulk, c.accent);
      }
      if (c.defence > 0.3 && !c.small) for (const s of [-1, 1]) pen.fill([[x, y - 0.03], [x + s * 0.17 * c.defence * 1.3, y - 0.09], [x, y + 0.03]], c.accent, true);
    }
    const [tx, ty] = spine(1);
    leaf(pen, c, tx, ty, -Math.PI / 2 + lean * 0.6, 0.3 * c.limb, 0.08);
    skin(pen, c, body.outline, body);
    if (c.cos.crest > 0.5) { pen.dot(tx, ty, 0.09 * c.bulk, c.accent); pen.dot(tx - 0.02, ty - 0.02, 0.035, c.pale); }
  },

  bell(pen, c) {
    const pulse = 1 + 0.05 * c.wave(2), w = 0.56 * c.bulk * pulse, h = 0.62 * mix(1.15, 0.9, c.cold) * c.stretch / pulse, n = Math.round(mix(5, 10, c.cos.limbs));
    const long = 0.8 * c.limb * (c.guild === 2 ? 1.25 : 1);
    for (let i = 0; i < n; i++) {
      const x = mix(-w * 0.86, w * 0.86, i / (n - 1)), l = long * (0.72 + 0.28 * Math.sin(i * 2.4 + c.cos.curve * 9)), pts = [];
      for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push([x * (1 - t * 0.18) + 0.07 * t * c.wave(1.8, -t * 4 + i), 0.02 + l * t]); }
      if (c.guild === 0) leaf(pen, c, x, 0.02, Math.PI / 2 + 0.12 * c.wave(1.2, i), l * 0.78, 0.075 * c.thick);
      else pen.taper(pts, 0.05 * c.thick, 0.012, i % 2 ? c.accentSoft : c.base);
      if (c.guild === 2 && !c.small) for (let k = 2; k < 7; k++) { const [px, py] = pts[k]; pen.fill([[px, py - 0.03], [px + 0.055, py - 0.045], [px, py + 0.01]], '#fff6e2', true); }
    }
    if (c.guild === 1) for (const d of [-0.16, 0, 0.16]) pen.taper([[d, 0], [d * 1.6, 0.2], [d + 0.04 * c.wave(1.4, d * 9), 0.46]], 0.15, 0.04, c.pale);
    const out = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI * (1 - i / 24); out.push([Math.cos(a) * w * (1 + 0.08 * Math.sin(a) ** 4), 0.02 - Math.sin(a) ** 0.85 * h]); }
    const rim = Array.from({ length: 9 }, (_, i) => [mix(w, -w, (i + 0.5) / 9), 0.02 + (i % 2 ? 0.02 : 0.085)]);
    const body = { at: (u, s = 0) => { const p = out[clamp(Math.round(u * 24), 0, 24)], k = (s + 1) / 2; const l = Math.hypot(p[0], p[1] - 0.02) || 1; return [p[0] * mix(0.5, 1, k), mix(0.06, p[1], k), { nx: p[0] / l, ny: (p[1] - 0.02) / l, tx: -(p[1] - 0.02) / l, ty: p[0] / l }]; } };
    armour(pen, c, body, 0.18, 0.82);
    skin(pen, c, [...out, ...rim], body);
    if (!c.small) for (let i = 1; i < 6; i++) { const t = i / 6; pen.line([[mix(-w, w, t) * 0.96, 0], [mix(-w, w, t) * 0.62, -h * 0.55], [mix(-w, w, t) * 0.12, -h * 0.94]], 0.012, c.soft); }
    if (c.guild === 0) { for (let i = 0; i < 4; i++) pen.dot(mix(-0.24, 0.24, i / 3) * c.bulk, -h * (0.42 + 0.14 * (i % 2)), 0.075 * c.bulk, c.accentSoft); }
    else if (c.guild === 2) { const e = 0.09 * mix(1.2, 0.85, c.size); eye(pen, c, w * 0.55, -h * 0.28, e); eye(pen, c, w * 0.18, -h * 0.24, e); }
    else { eye(pen, c, w * 0.5, -h * 0.3, 0.1); if (c.cos.eyes > 0.4) eye(pen, c, -w * 0.4, -h * 0.3, 0.085); }
  },

  worm(pen, c) {
    const L = 0.86 * c.stretch, bend = mix(0.1, 0.26, c.cos.curve), turns = mix(0.8, 1.5, c.cos.seg);
    const spine = (u) => [mix(-L, L * 0.72, u), bend * Math.sin(u * TAU * turns - 1 - c.time * (0.8 + c.mob)) * mix(1.1, 0.55, u) - 0.1 * u];
    const R = 0.15 * c.bulk, n = Math.round(mix(7, 16, c.cos.patScale));
    const body = sweep(spine, (u) => R * keyed([[0, 0.1], [0.25, 0.8], [0.7, 1], [0.92, 0.95], [1, 0.85]], u)[0], 34);
    const pairs = Math.round(mix(4, 9, c.cos.limbs));
    for (let i = 0; i < pairs; i++) {
      const [x, y, f] = body.at(mix(0.14, 0.84, i / (pairs - 1)), -0.7), l = (c.matte > 0.4 ? 0.2 : 0.15) * c.limb, s = 0.05 * c.wave(3, i);
      if (c.matte > 0.4) pen.taper([[x, y], [x + 0.03 + s, y + l * 0.6], [x + s * 2, y + l * 1.2]], 0.045 * c.thick, 0.015, c.deep);
      else fin(pen, c, x, y, 1.9 + s * 3, l * 1.2, 0.07, c.accentSoft);
      if (c.defence > 0.3) { const [a, b, g] = body.at(mix(0.14, 0.84, i / (pairs - 1)), 0.9); const k = 0.26 * c.defence; pen.fill([[a - 0.03, b], [a + g.nx * k - 0.05, b + g.ny * k], [a + 0.03, b]], c.accent, true); }
      void f;
    }
    const tail = body.at(0, 0);
    if (c.cos.tail > 0.5) tailFin(pen, c, tail[0] + 0.04, tail[1], 0.17);
    skin(pen, c, body.outline, body);
    if (!c.small) for (let i = 1; i < n; i++) { const u = i / n; pen.line([body.at(u, 0.98), body.at(Math.min(1, u + 0.015), 0), body.at(u, -0.98)], 0.01, hsl(c.H - 20, c.sat, 14, 0.5)); }
    const [hx, hy] = body.at(0.97, 0);
    if (c.guild === 1) feelers(pen, c, hx + R * 0.4, hy - R * 0.5, 0.3 * c.limb);
    face(pen, c, hx, hy, R * 1.12);
  },

  dome(pen, c) {
    const w = 0.62 * mix(0.9, 1.15, c.size) * (1 + 0.1 * c.cold), h = 0.66 * c.bulk * mix(0.85, 1.15, c.cos.curve), y0 = 0.3, out = [];
    for (let i = 0; i <= 26; i++) { const a = Math.PI * (1 - i / 26); out.push([Math.cos(a) * w - 0.06 * Math.sin(a) * (c.cos.curve - 0.5) * 4, y0 - Math.sin(a) ** 0.78 * h]); }
    const body = { at: (u, s = 0) => { const p = out[clamp(Math.round(u * 26), 0, 26)], k = (s + 1) / 2, l = Math.hypot(p[0], p[1] - y0) || 1; return [mix(p[0] * 0.75, p[0], k), mix(y0 + 0.04, p[1], k), { nx: p[0] / l, ny: (p[1] - y0) / l, tx: -(p[1] - y0) / l, ty: p[0] / l }]; } };
    if (c.guild === 0) {
      const n = Math.round(mix(5, 10, c.cos.limbs));
      for (let i = 0; i < n; i++) { const u = mix(0.14, 0.86, i / (n - 1)), [x, y, f] = body.at(u, 0.85); leaf(pen, c, x, y, Math.atan2(f.ny, f.nx) + 0.06 * c.wave(1.2, i), 0.36 * c.limb, 0.085 * c.thick); }
      for (const d of [-0.8, -0.3, 0.3, 0.8]) pen.taper([[d * w, y0], [d * w * 1.1, y0 + 0.1], [d * w * 1.25, y0 + 0.18]], 0.1 * c.thick, 0.02, c.deep);
    } else {
      const g = y0 + mix(0.16, 0.4, c.matte) * c.limb;
      if (c.matte > 0.4 || c.mob > 0.55) for (let i = 0; i < 4; i++) leg(pen, c, mix(-w * 0.72, w * 0.66, i / 3), y0, Math.max(g, y0 + 0.2), i < 2 ? -0.5 : 0.5, i * 1.9, i % 2 ? c.deep : c.base, 0.12 * c.thick);
      const slide = 0.03 * c.wave(1.3);
      pen.fill([[-w * 1.12 - slide, y0 + 0.13], [-w * 0.8, y0 - 0.03], [w * 0.9, y0 - 0.05], [w * 1.25 + slide, y0 + 0.02], [w * 1.15, y0 + 0.14]], c.deep);
      const r = 0.17 * mix(0.95, 1.2, c.size), hx = w * 1.12 + slide, hy = y0 - 0.12;
      pen.taper([[w * 0.6, y0], [w * 0.9, y0 - 0.02], [hx, hy]], r * 1.9, r * 1.7, c.base);
      pen.dot(hx, hy, r, c.base);
      if (c.guild === 1) feelers(pen, c, hx, hy - r * 0.7, 0.24 * c.limb);
      face(pen, c, hx, hy, r);
    }
    armour(pen, c, body, 0.14, 0.86, 1.15);
    skin(pen, c, [...out, [w * 0.9, y0 + 0.05], [0, y0 + 0.08], [-w * 0.9, y0 + 0.05]], body);
    if (c.small) return;
    if (c.cos.crest > 0.5) { // coiled shell
      const pts = [];
      for (let i = 0; i < 40; i++) { const t = i / 39, a = t * TAU * 2.2 + 0.4; pts.push([Math.cos(a) * w * 0.72 * (1 - t), y0 - h * 0.46 + Math.sin(a) * h * 0.42 * (1 - t)]); }
      pen.line(pts, 0.02, hsl(c.H - 20, c.sat, 16, 0.65));
    } else { // ribbed shell
      const n = Math.round(mix(4, 9, c.cos.seg));
      for (let i = 1; i < n; i++) { const p = body.at(i / n, 0.97); pen.line([[p[0] * 0.35, y0 + 0.02], [mix(p[0] * 0.35, p[0], 0.65), mix(y0, p[1], 0.5)], [p[0], p[1]]], 0.016, hsl(c.H - 20, c.sat, 16, 0.55)); }
    }
  },

  crawler(pen, c) {
    const L = 0.82 * c.stretch, segs = Math.round(mix(5, 11, c.cos.seg)), arch = mix(0.04, 0.22, c.cos.curve), R = 0.25 * c.bulk, ground = 0.36 + 0.2 * c.limb * mix(0.7, 1.2, c.matte);
    const spine = (u) => [mix(-L, L * 0.7, u), 0.12 - arch * Math.sin(Math.PI * u) + 0.015 * c.wave(2.4, u * 6)];
    const body = sweep(spine, (u) => R * keyed([[0, 0.18], [0.3, 0.8], [0.65, 1], [1, 0.72]], u)[0]);
    const legs = Math.max(4, Math.min(9, segs));
    for (const back of [1, 0]) for (let i = 0; i < legs; i++) {
      const u = mix(0.16, 0.86, (i + back * 0.4) / (legs - 0.6)), [x, y] = body.at(Math.min(u, 0.9), -0.55);
      leg(pen, c, x, y, ground - back * 0.04, i < legs / 2 ? -0.7 : 0.6, i * 1.3 + back * 2, back ? c.deep : c.base, 0.065 * c.thick);
    }
    const [tx, ty] = body.at(0, 0);
    if (c.cos.tail > 0.66) tailFin(pen, c, tx + 0.03, ty, 0.2);
    else for (const d of c.cos.tail > 0.33 ? [-0.1, 0.1] : [0]) pen.taper([[tx + 0.05, ty], [tx - 0.16, ty + d * 0.6], [tx - 0.36 * c.limb, ty + d - 0.05]], 0.06 * c.thick, 0.008, c.pale);
    armour(pen, c, body, 0.12, 0.88);
    skin(pen, c, body.outline, body);
    if (!c.small) for (let i = 1; i < segs; i++) {
      const u = i / segs, a = body.at(u, 1.03), b = body.at(u, -1), m = body.at(Math.max(0, u - 0.045), 0);
      pen.line([a, m, b], 0.02, hsl(c.H - 20, c.sat, 12, 0.7)); pen.line([[a[0] + 0.014, a[1]], [m[0] + 0.016, m[1]], [b[0] + 0.014, b[1]]], 0.008, c.soft);
    }
    const [hx, hy] = body.at(0.98, 0);
    feelers(pen, c, hx, hy - R * 0.5, mix(0.3, 0.46, c.cos.limbShape) * c.limb);
    face(pen, c, hx, hy, R * 0.82);
  },

  swimmer(pen, c) {
    const L = 0.72 * c.stretch, R = 0.3 * c.bulk, amp = 0.035 + 0.05 * c.mob;
    const spine = (u) => [mix(-L, L, u), (c.cos.curve - 0.5) * 0.24 * Math.sin(Math.PI * u) + amp * (1 - u) ** 1.4 * Math.sin(c.time * (2.4 + 2 * c.mob) - u * 4)];
    const body = sweep(spine, (u) => R * keyed([[0, 0.16], [0.2, 0.42], [0.62, 1], [0.85, 0.86], [1, 0.52]], u)[0]);
    const [tx, ty] = body.at(0, 0), F = c.limb * (1 + 0.25 * c.mob);
    tailFin(pen, c, tx, ty, 0.32 * F);
    if (c.defence < 0.45) { // dorsal fin
      const a = body.at(0.42, 0.85), b = body.at(0.72, 0.85), up = 0.24 * F;
      const pts = [a, [a[0] - 0.08, a[1] - up * 0.8], [a[0] + 0.05, a[1] - up], [b[0] - 0.05, b[1] - up * 0.45], b];
      pen.fill(pts, c.accentSoft); if (!c.small) pen.line(pts, 0.01, c.ink);
    }
    const [bx, by] = body.at(0.34, -0.8);
    fin(pen, c, bx, by, 2.1 + 0.1 * c.wave(2.6), 0.2 * F, 0.1, c.accentSoft);
    armour(pen, c, body, 0.2, 0.8);
    skin(pen, c, body.outline, body);
    const n = 1 + c.kind(c.cos.limbs, 3);
    for (let i = 0; i < n; i++) { const [x, y] = body.at(0.66 - i * 0.16, -0.35); fin(pen, c, x, y, 2.25 + 0.22 * c.wave(2.4 + c.mob * 2, i), (0.34 - i * 0.06) * F, 0.14, c.matte > 0.5 ? c.deep : c.accentSoft); }
    const [hx, hy] = body.at(0.94, 0);
    if (!c.small) pen.line([body.at(0.8, 0.7), body.at(0.765, 0), body.at(0.8, -0.7)], 0.014, hsl(c.H - 20, c.sat, 14, 0.6)); // gill
    face(pen, c, hx - R * 0.14, hy, R * 0.66);
  },

  walker(pen, c) {
    const st = c.stretch, R = 0.27 * c.bulk, neck = mix(0.16, 0.62, c.cos.curve) * mix(1, 0.75, c.size) * mix(0.8, 1.2, c.hot), low = c.guild === 1 ? 0.06 : 0;
    const keys = [[0, -1.02 * st, -0.12 - (c.cos.tail - 0.5) * 0.5], [0.26, -0.48 * st, -0.02], [0.6, 0.18 * st, -0.05], [0.82, 0.42 * st, -0.1 - neck * 0.7], [1, (0.6 + low) * st, -0.12 - neck + low]];
    const breathe = 0.012 * c.wave(1.6);
    const spine = (u) => { const [x, y] = keyed(keys, u); return [x, y + breathe + (u < 0.26 ? (0.26 - u) * 0.35 * c.wave(1.5) : 0)]; };
    const head = mix(0.62, 0.5, c.size);
    const body = sweep(spine, (u) => R * keyed([[0, 0.06], [0.2, 0.42], [0.34, 0.95], [0.56, 1.02], [0.76, 0.46], [0.9, head], [1, head * 0.9]], u)[0], 34);
    const ground = 0.3 + 0.36 * c.limb, pairs = 2 + c.kind(c.cos.limbs, 2), w = 0.13 * c.thick;
    const spots = pairs === 2 ? [0.34, 0.58] : [0.31, 0.46, 0.6];
    spots.forEach((u, i) => { const [x, y] = body.at(u + 0.03, -0.45); leg(pen, c, x + 0.06, y, ground - 0.05, i ? 0.35 : -0.55, i * 2 + 2.6, c.deep, w * 0.9); });
    armour(pen, c, body, 0.16, 0.72);
    skin(pen, c, body.outline, body);
    spots.forEach((u, i) => { const [x, y] = body.at(u, -0.4); leg(pen, c, x, y, ground, i ? 0.35 : -0.55, i * 2, pen.grad(x, y, x, ground, [[0, c.base], [1, c.deep]]), w); });
    const [hx, hy] = body.at(0.98, 0), r = R * head * 1.25;
    if (c.cos.crest > 0.62) for (const d of [0, 1]) pen.taper([[hx - r * 0.5 + d * r * 0.4, hy - r * 0.6], [hx - r * 0.75 + d * r * 0.4, hy - r * 1.5], [hx - r * 0.2 + d * r * 0.5, hy - r * 2.2]], 0.05 * c.thick, 0.012, c.accent);
    face(pen, c, hx, hy, r);
  },
};
const ORDER = ['mat', 'frond', 'bell', 'worm', 'dome', 'crawler', 'swimmer', 'walker'];

// Draws into the square box (x, y, px, px). `look` = {genes, guild, cosmetic}.
export function drawCreature(ctx, look, x, y, px, time = 0) {
  const { genes, guild, cosmetic: cos } = look;
  const small = px <= RENDER.smallCreature, plan = plans[ORDER[cos.plan]];
  const ruler = new Pen(null);
  plan(ruler, traitsOf(genes, guild, cos, small, 0));
  const w = ruler.x1 - ruler.x0, h = ruler.y1 - ruler.y0;
  const fill = small ? 0.94 : 0.88 * mix(0.78, 1, step(genes[2], 0, 0.7)); // small-bodied species look small
  const s = px * fill / Math.max(w, h);
  const c = traitsOf(genes, guild, cos, small, time);
  const cx = x + px / 2, cy = y + px / 2;
  ctx.save();
  if (!small) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, px * 0.5);
    g.addColorStop(0, hsl(c.H, 80, 60, 0.1 + 0.26 * cos.glow * (1 - c.matte * 0.6))); g.addColorStop(1, hsl(c.H, 80, 50, 0));
    ctx.fillStyle = g; ctx.fillRect(x, y, px, px);
  }
  plan(new Pen(ctx, s, cx - (ruler.x0 + w / 2) * s, cy - (ruler.y0 + h / 2) * s, small ? Math.max(1, px * 0.035) : 0.7), c);
  ctx.restore();
}

// Still sprites, cached with a size limit (least recently used goes first).
const cache = new Map();
export function sprite(look, px) {
  const { genes, guild, cosmetic: c } = look;
  const key = `${px}|${guild}|${genes.map((g) => Math.round(g * 12)).join()}|${Object.values(c).join()}`;
  let canvas = cache.get(key);
  if (canvas) { cache.delete(key); cache.set(key, canvas); return canvas; }
  canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  drawCreature(canvas.getContext('2d'), look, 0, 0, px);
  cache.set(key, canvas);
  if (cache.size > RENDER.spriteCache) cache.delete(cache.keys().next().value);
  return canvas;
}
