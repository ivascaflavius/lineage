// Panels: the action list, the species card and the dialog. On phones they are
// bottom sheets that can be dragged closed; on desktop CSS docks them.
import { ACTIONS } from '../config.js';
import { drawCreature, lineColour, sprite } from '../creature/draw.js';
import { PLANS } from '../creature/genome.js';
import { biomassOf, prefersT } from '../sim/life.js';
import { genesOf, lookOf } from '../game.js';
import { ACTION_INFO, ageText, guildName, placeName, spanText, whySentence } from '../learn.js';
import { button, fitCanvas, h, pixelRatio } from './dom.js';
import { icon } from './icons.js';

export class Sheet {
  constructor(id, label, onClose) {
    this.body = h('div', { class: 'sheet-body' });
    this.handle = h('div', { class: 'sheet-handle' }, h('span', { class: 'grip' }), h('h2', { class: 'label' }, label), h('button', { type: 'button', class: 'sheet-close', 'aria-label': `Close ${label.toLowerCase()}`, onclick: () => this.close() }, icon('close')));
    this.el = h('section', { id, class: 'sheet', 'aria-label': label }, this.handle, this.body);
    this.onClose = onClose;
    this.handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      this.from = e.clientY; this.handle.setPointerCapture(e.pointerId); this.el.classList.add('dragging');
    });
    this.handle.addEventListener('pointermove', (e) => { if (this.from !== undefined) this.el.style.translate = `0 ${Math.max(0, e.clientY - this.from)}px`; });
    for (const t of ['pointerup', 'pointercancel']) this.handle.addEventListener(t, (e) => {
      if (this.from === undefined) return;
      const far = e.clientY - this.from > 70;
      this.from = undefined; this.el.classList.remove('dragging'); this.el.style.translate = '';
      if (far) this.close();
    });
  }
  open() { this.el.classList.add('open'); }
  close() { if (!this.isOpen) return; this.el.classList.remove('open'); this.onClose?.(); }
  get isOpen() { return this.el.classList.contains('open'); }
}

export const thumb = (look, px, cls = '') => {
  const c = h('canvas', { class: `thumb ${cls}`, width: 1, height: 1, 'aria-hidden': true, style: `width:${px}px;height:${px}px` });
  const n = Math.round(px * pixelRatio()); c.width = c.height = n;
  c.getContext('2d').drawImage(sprite(look, n), 0, 0);
  return c;
};

export const speciesButton = (s, onclick, note) => h('button', { type: 'button', class: 'species-row', onclick: () => onclick(s) },
  thumb(lookOf(s), 40), h('span', {}, h('span', { class: 'name' }, s.name), h('span', { class: 'dim' }, note ?? `${guildName(s)}${s.death !== null ? ', extinct' : ''}`)));

export class ActionPanel extends Sheet {
  constructor(play) {
    super('actions', 'Change the planet', null);
    this.buttons = Object.keys(ACTIONS).map((type) => {
      const b = h('button', { type: 'button', class: 'action', onclick: () => play.startAim(type) }, icon(type), h('span', { class: 'action-name' }, ACTION_INFO[type].name), h('span', { class: 'cost', 'aria-label': `costs ${ACTIONS[type].cost} Influence` }, ACTIONS[type].cost));
      return [type, b];
    });
    this.facts = h('dl', { class: 'facts' });
    this.body.append(h('div', { class: 'action-grid' }, this.buttons.map(([, b]) => b)), h('p', { class: 'dim small' }, 'You change the world, never its creatures.'), this.facts);
  }
  update(game) {
    for (const [type, b] of this.buttons) b.disabled = !game.canAfford(type) || (game.tutorial && type !== 'wall');
    const { sim } = game, n = [0, 0, 0];
    for (const s of sim.living) n[s.guild]++;
    const rows = [['Species alive', sim.living.length], ['Producers', n[0]], ['Grazers', n[1]], ['Hunters', n[2]], ['Ever lived', sim.species.length]];
    const text = JSON.stringify(rows);
    if (text !== this.text) { this.text = text; this.facts.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])); }
  }
}

const GENES = [
  ['Temperature', (v) => `prefers ${prefersT([v]).toFixed(0)} °C`], ['Land', (v) => (v > 0.6 ? 'terrestrial' : v > 0.35 ? 'in between' : 'aquatic')],
  ['Size', (v) => (v > 0.3 ? 'large' : v > 0.12 ? 'medium' : 'small')], ['Defence', (v) => (v > 0.5 ? 'heavily armoured' : v > 0.25 ? 'armoured' : 'soft')], ['Mobility', (v) => (v > 0.5 ? 'fast' : v > 0.25 ? 'mobile' : 'slow')],
];

export class SpeciesPanel extends Sheet {
  constructor(play) {
    super('species', 'Species', () => play.focus(null));
    this.play = play; this.id = null; this.empty();
  }
  empty() { this.id = null; this.region = null; this.body.replaceChildren(h('p', { class: 'dim hint' }, 'Tap a branch of the tree, or a place on the map, to meet what lives there.')); }
  close() { super.close(); this.empty(); }

  showRegion(r) {
    const { sim } = this.play.game, { world } = sim;
    this.id = null; this.region = r;
    const list = sim.living.map((s) => [s, s.pops.find((p) => p.r === r)]).filter(([, p]) => p).sort((a, b) => b[1].n - a[1].n);
    const place = placeName(sim, r);
    this.body.replaceChildren(
      h('h3', { class: 'name big' }, place[0].toUpperCase() + place.slice(1)),
      h('p', { class: 'dim' }, `${world.T[r].toFixed(0)} °C, productivity ${world.prod[r].toFixed(2)}, ${list.length} species`),
      list.length ? h('div', { class: 'rows' }, list.map(([s]) => speciesButton(s, (x) => this.play.openSpecies(x)))) : h('p', { class: 'hint' }, 'Nothing lives here yet.'));
    this.open();
  }

  show(s, news) {
    const { play } = this, colour = lineColour(s);
    this.id = s.id; this.region = null;
    this.canvas = h('canvas', { class: 'portrait', role: 'img', 'aria-label': `${s.name}, a ${guildName(s)} with a ${PLANS[s.cosmetic.plan]} body` });
    this.status = h('p', { class: 'dim' });
    this.why = h('p', { class: 'why' });
    this.mini = h('canvas', { class: 'mini', role: 'img', 'aria-label': `Range of ${s.name}` });
    this.bars = GENES.map(([label]) => { const fill = h('i', { style: `background:${colour}` }), note = h('span', { class: 'dim' }); return { fill, note, el: h('div', { class: 'gene' }, h('span', {}, label), h('b', { class: 'bar' }, fill), note) }; });
    this.pin = button('', () => play.pin(play.game.pinned === s.id ? null : s.id), 'pin');
    this.family = h('div', { class: 'rows' }); this.familyKey = '';
    this.body.replaceChildren(
      h('div', { class: 'card-head' }, this.canvas, h('div', {}, h('h3', { class: 'name big' }, s.name), this.status, this.pin)),
      ...(news ? [h('p', { class: 'news' }, news)] : []),
      this.why, h('div', { class: 'genes' }, this.bars.map((b) => b.el)), h('p', { class: 'label' }, 'Range'), this.mini, h('p', { class: 'label' }, 'Family'), this.family);
    this.body.scrollTop = 0;
    this.refresh(); this.open();
  }

  // Slow parts: twice a second is plenty.
  refresh() {
    if (this.region !== null && this.region !== undefined) return;
    if (this.id === null) return;
    const { play } = this, { game } = play, { sim } = game, s = sim.species[this.id], g = genesOf(s), kind = guildName(s)[0].toUpperCase() + guildName(s).slice(1);
    this.status.textContent = s.death !== null ? `${kind}, extinct. Lived ${ageText(s.birth)} to ${ageText(s.death)}`
      : `${kind}, alive for ${spanText(sim.tick - s.birth)}. In ${s.pops.length} ${s.pops.length === 1 ? 'region' : 'regions'}, biomass ${biomassOf(s) < 10 ? biomassOf(s).toFixed(1) : Math.round(biomassOf(s))}`;
    this.why.textContent = whySentence(sim, s);
    this.bars.forEach((b, i) => { b.fill.style.width = `${Math.max(2, g[i] * 100)}%`; b.note.textContent = `${g[i].toFixed(2)}, ${GENES[i][1](g[i])}`; });
    this.pin.textContent = game.pinned === s.id ? 'Unpin lineage' : 'Pin this lineage';
    this.pin.setAttribute('aria-pressed', String(game.pinned === s.id));
    play.map.drawMini(this.mini, s);
    const kids = sim.species.filter((k) => k.parent === s.id), key = kids.map((k) => `${k.id}${k.death === null}`).join();
    if (key !== this.familyKey || !this.family.children.length) {
      this.familyKey = key;
      const parent = s.parent !== null ? sim.species[s.parent] : null, go = (x) => play.openSpecies(x);
      this.family.replaceChildren(parent ? speciesButton(parent, go, `parent${parent.death !== null ? ', extinct' : ''}`) : h('p', { class: 'dim' }, 'The first life on this planet.'), ...kids.map((k) => speciesButton(k, go, `daughter${k.death !== null ? ', extinct' : ''}`)));
    }
  }
  get animating() { return this.id !== null && this.canvas?.clientWidth >= 120; }
  drawPortrait(time) {
    if (this.id === null) return;
    const f = fitCanvas(this.canvas);
    if (!f) return;
    f.ctx.clearRect(0, 0, f.w, f.h);
    drawCreature(f.ctx, lookOf(this.play.game.sim.species[this.id]), 0, 0, f.w, time);
  }
}

// A modal message. Resolves with the value of the pressed button, or null.
export function dialog(title, content, choices = [['Close', null]]) {
  return new Promise((resolve) => {
    let value = null;
    const el = h('dialog', { class: 'dialog', 'aria-label': title }, h('h2', { class: 'name big' }, title), ...[].concat(content).map((c) => (typeof c === 'string' ? h('p', {}, c) : c)),
      h('div', { class: 'dialog-row' }, choices.map(([label, v, cls]) => button(label, () => { value = v; el.close(); }, cls || ''))));
    el.addEventListener('close', () => { el.remove(); resolve(value); document.dispatchEvent(new Event('lineage:wake')); });
    document.body.append(el); el.showModal();
  });
}
export const dialogOpen = () => !!document.querySelector('dialog[open]');
