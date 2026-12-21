// The creature lab: a gallery for judging the generator on its own.
import { Rng } from './rng.js';
import { GUILDS, PLANS, inheritCosmetic, makeName, plansFor, randomCosmetic } from './creature/genome.js';
import { drawCreature } from './creature/draw.js';
import { button, calm, fitCanvas, h } from './ui/dom.js';

const GENES = ['Temperature', 'Land', 'Size', 'Defence', 'Mobility'];
const rng = new Rng((Math.random() * 2 ** 32) >>> 0);
const clamp = (v) => Math.max(0, Math.min(1, v));
let time = 0;

function randomLook() {
  const guild = rng.int(3), genes = GENES.map(() => rng.next());
  genes[1] = genes[1] < 0.55 ? genes[1] * 0.3 : 0.7 + 0.3 * rng.next();
  return named({ guild, genes, cosmetic: randomCosmetic(rng, guild, genes[1]) });
}
const named = (look, parent) => ({ ...look, name: makeName(rng, parent?.name, parent && parent.cosmetic.plan === look.cosmetic.plan) });
function child(p) {
  const genes = p.genes.map((g, i) => clamp(g + (i === 1 ? 0.04 : 0.13) * rng.noise()));
  return named({ guild: p.guild, genes, cosmetic: inheritCosmetic(p.cosmetic, rng, p.guild, genes[1]) }, p);
}

const still = (look, cls) => {
  const canvas = h('canvas', { class: cls, 'aria-hidden': true });
  const draw = () => { const f = fitCanvas(canvas); if (f) { f.ctx.clearRect(0, 0, f.w, f.h); drawCreature(f.ctx, look, 0, 0, f.w); } };
  requestAnimationFrame(draw);
  return Object.assign(canvas, { draw });
};
const card = (look) => h('button', { type: 'button', class: 'lab-card', onclick: () => select(look) }, still(look, 'lab-thumb'), h('span', { class: 'name' }, look.name), h('span', { class: 'dim' }, GUILDS[look.guild]));

let chosen = randomLook();
const big = h('canvas', { class: 'lab-big', role: 'img', 'aria-label': 'Selected creature' });
const title = h('h2', { class: 'name' });
const sizes = h('div', { class: 'lab-sizes' });
const sliders = h('div', { class: 'lab-sliders' });
const gallery = h('div', { class: 'lab-grid' });
const family = h('div', { class: 'lab-family' });

function select(look) {
  chosen = structuredClone(look);
  sliders.replaceChildren(
    choice('Guild', GUILDS, () => chosen.guild, (v) => { chosen.guild = v; if (!plansFor(v, chosen.genes[1]).includes(chosen.cosmetic.plan)) chosen.cosmetic.plan = plansFor(v, chosen.genes[1])[0]; }),
    choice('Body plan', PLANS, () => chosen.cosmetic.plan, (v) => { chosen.cosmetic.plan = v; }),
    ...GENES.map((label, i) => slider(label, () => chosen.genes[i], (v) => { chosen.genes[i] = v; })),
    ...Object.keys(chosen.cosmetic).filter((k) => k !== 'plan').map((k) => slider(k, () => chosen.cosmetic[k], (v) => { chosen.cosmetic[k] = v; })),
  );
  refresh();
  big.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
}
function slider(label, get, set) {
  return h('label', { class: 'field' }, h('span', {}, label), h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: get(), oninput: (e) => { set(Number(e.target.value)); refresh(); } }));
}
function choice(label, names, get, set) {
  const el = h('select', { onchange: (e) => { set(Number(e.target.value)); select(chosen); } }, names.map((n, i) => h('option', { value: i }, n)));
  el.value = get();
  return h('label', { class: 'field' }, h('span', {}, label), el);
}
function refresh() {
  title.textContent = chosen.name;
  sizes.replaceChildren(...[24, 32, 40, 64, 96].map((px) => { const c = still(structuredClone(chosen)); c.style.cssText = `width:${px}px;height:${px}px`; return c; }));
  paint();
}
function paint() {
  const f = fitCanvas(big);
  if (f) { f.ctx.clearRect(0, 0, f.w, f.h); drawCreature(f.ctx, chosen, 0, 0, Math.min(f.w, f.h), time); }
}
function evolve() {
  let line = [chosen];
  family.replaceChildren(h('div', { class: 'lab-row' }, card(chosen)));
  for (let g = 1; g <= 5; g++) {
    line = Array.from({ length: Math.min(6, 1 + g) }, () => child(rng.pick(line)));
    family.append(h('p', { class: 'label' }, `Generation ${g}`), h('div', { class: 'lab-row' }, line.map(card)));
  }
}
const shuffle = () => gallery.replaceChildren(...Array.from({ length: 24 }, () => card(randomLook())));

document.getElementById('lab').append(
  h('header', { class: 'lab-head' }, h('h1', {}, 'Creature lab'), h('a', { class: 'btn', href: './' }, 'Back to the game')),
  h('section', { class: 'lab-stage' }, h('div', {}, big, title, sizes), sliders),
  h('div', { class: 'lab-bar' }, button('Evolve five generations', evolve, 'primary'), button('24 new creatures', shuffle)),
  family, h('p', { class: 'label' }, 'Gallery'), gallery,
);
shuffle(); select(chosen);
window.scrollTo(0, 0);
window.addEventListener('resize', refresh);
if (!calm()) {
  let last = 0;
  const loop = (now) => { if (!document.hidden) { time += Math.min(0.05, (now - last) / 1000); paint(); } last = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
