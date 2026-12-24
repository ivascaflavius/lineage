// Full-screen pages: title, planet choice, pause, settings and the summary.
import { TIME } from '../config.js';
import { Rng, cleanSeed, makeSeed } from '../rng.js';
import { Sim } from '../sim/sim.js';
import { inheritCosmetic, randomCosmetic } from '../creature/genome.js';
import { drawCreature } from '../creature/draw.js';
import { Game, lookOf } from '../game.js';
import { commission, offeredFor } from '../goals.js';
import { ageText, collapseText, keyMoments } from '../learn.js';
import { button, calm, fitCanvas, h, stillness } from './dom.js';
import { MapView } from './map.js';
import { TreeView } from './tree.js';
import { dialog, thumb } from './sheets.js';
import { canInstall, install, isApple, updateReady } from '../updates.js';
import { APP_VERSION } from '../version.js';

const page = (id, ...kids) => h('main', { id, class: 'screen', tabindex: -1 }, h('div', { class: 'page' }, ...kids));
const realRng = () => new Rng((Math.random() * 2 ** 32) >>> 0); // choosing a new planet may be truly random

// The title creature: every few seconds it gives way to a descendant.
class Ancestor {
  constructor(canvas) { this.canvas = canvas; this.rng = realRng(); this.age = 0; this.now = this.found(); this.next = null; }
  found() { const { rng } = this, guild = rng.int(3), genes = [0.55, rng.next() * 0.2, 0.3, 0.3, 0.4]; return { guild, genes, cosmetic: { ...randomCosmetic(rng, guild, 0), glow: 0.9 } }; }
  child(p) {
    const { rng } = this;
    if (rng.next() < 0.12) return this.found();
    const genes = p.genes.map((g, i) => Math.max(0, Math.min(1, g + (i === 1 ? 0.02 : 0.3) * rng.noise())));
    return { guild: p.guild, genes, cosmetic: inheritCosmetic(inheritCosmetic(p.cosmetic, rng, p.guild, genes[1]), rng, p.guild, genes[1]) };
  }
  draw(time, dt) {
    const f = fitCanvas(this.canvas);
    if (!f) return;
    this.age += dt;
    if (this.age > 4 && !this.next && !calm()) this.next = this.child(this.now);
    const t = this.next ? Math.min(1, (this.age - 4) / 0.9) : 0, px = Math.min(f.w, f.h), x = (f.w - px) / 2, y = (f.h - px) / 2;
    f.ctx.clearRect(0, 0, f.w, f.h);
    f.ctx.globalAlpha = 1 - t; drawCreature(f.ctx, this.now, x, y, px, time);
    if (this.next) { f.ctx.globalAlpha = t; drawCreature(f.ctx, this.next, x, y, px, time); }
    f.ctx.globalAlpha = 1;
    if (t >= 1) { this.now = this.next; this.next = null; this.age = 0; }
  }
}

export class MenuScreen {
  constructor(app) {
    this.app = app;
    this.canvas = h('canvas', { class: 'title-creature', 'aria-hidden': true });
    this.list = h('div', { class: 'stack' });
    this.el = page('menu', this.canvas, h('h1', {}, 'Lineage'), h('p', { class: 'tagline' }, 'You are not a creature. You are the planet.'), this.list);
    this.show = new Ancestor(this.canvas);
  }
  enter() {
    const { app } = this, { data } = app.store, saved = data.planet;
    this.list.replaceChildren(...[
      updateReady() && button('Update to the new version', () => app.update()),
      saved && button(`Continue ${saved.sim.seed} at ${ageText(saved.sim.tick)}`, () => app.resumeSaved(), 'primary'),
      button('New planet', () => app.go('PLANET_SELECT'), saved || !data.tutorialDone ? '' : 'primary'),
      button(data.tutorialDone ? 'Tutorial' : 'Learn to play (2 minutes)', () => app.startTutorial(), !saved && !data.tutorialDone ? 'primary' : ''),
      button(`Codex (${data.codex.length})`, () => app.openPage('codex')),
      button('Settings', () => app.openPage('settings')),
      h('a', { class: 'btn quiet', href: 'lab.html' }, 'Creature lab'),
    ].filter(Boolean));
  }
  frame(time, dt) { this.show.draw(calm() ? 0 : time, dt); }
}

export class SelectScreen {
  constructor(app) {
    this.app = app; this.goal = null;
    this.input = h('input', { type: 'text', id: 'seed', maxlength: 40, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', oninput: () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.preview(), 350); } });
    this.canvas = h('canvas', { class: 'planet-preview', role: 'img', 'aria-label': 'Preview of this planet' });
    this.goals = h('div', { class: 'goals', role: 'radiogroup', 'aria-label': 'Commission' });
    this.map = new MapView(this.canvas, () => {});
    this.el = page('select', h('h1', {}, 'Choose a planet'), this.canvas,
      h('label', { class: 'label', for: 'seed' }, 'Planet name'), h('div', { class: 'seed-row' }, this.input, button('Another', () => { this.input.value = makeSeed(realRng()); this.preview(); })),
      h('p', { class: 'label' }, 'Commission'), this.goals,
      h('div', { class: 'stack row' }, button('Back', () => app.go('MENU')), button('Begin', () => this.begin(), 'primary')));
  }
  enter({ seed } = {}) { this.input.value = cleanSeed(seed) || makeSeed(realRng()); this.preview(); }
  get seed() { return cleanSeed(this.input.value) || 'first-planet'; }
  preview() {
    const offers = offeredFor(this.seed), { completed } = this.app.store.data;
    this.map.setGame(new Game(Sim.create(this.seed))); this.dirty = true;
    this.goal = offers[0].id;
    const option = (id, title, text) => h('label', { class: 'goal-card' }, h('input', { type: 'radio', name: 'goal', value: id, checked: id === this.goal, onchange: () => { this.goal = id; } }), h('span', {}, h('b', {}, title), h('span', { class: 'dim' }, text)));
    this.goals.replaceChildren(...offers.map((c) => option(c.id, `${c.title}${completed.includes(c.id) ? ' (done before)' : ''}`, c.text)), option('', 'No Commission', 'Just watch, and tinker.'));
    this.app.wake();
  }
  async begin() {
    clearTimeout(this.timer);
    if (offeredFor(this.seed).every((c) => c.id !== this.goal) && this.goal) this.preview(); // the name changed a moment ago
    if (this.app.store.data.planet && !await dialog('Start a new planet?', `${this.app.store.data.planet.sim.seed} is still saved and will be replaced.`, [['Keep it', false], ['Start new', true, 'primary']])) return;
    this.app.startPlanet(this.seed, this.goal || null);
  }
  frame(time, dt) { this.map.draw(0, dt, false); }
}

export class PauseScreen {
  constructor(app) {
    this.app = app; this.info = h('p', { class: 'tagline' });
    this.el = page('pause', h('h1', {}, 'Paused'), this.info, h('div', { class: 'stack' },
      button('Resume', () => app.go('PLAYING'), 'primary'), button('Event log', () => app.play.showLog()), button('Codex', () => app.openPage('codex')), button('Settings', () => app.openPage('settings')),
      button('Share this planet', () => app.share()), button('Main menu', () => app.go('MENU'))));
  }
  enter() { const { sim } = this.app.game; this.info.textContent = sim.opts.tutorial ? 'Tutorial planet' : `${sim.seed}, ${ageText(sim.tick)}, ${sim.living.length} species alive`; }
}

export class SettingsScreen {
  constructor(app) { this.app = app; this.box = h('div', { class: 'stack' }); this.el = page('settings', h('h1', {}, 'Settings'), this.box); }
  enter() {
    const { app } = this, { store } = app, s = store.data.settings;
    const toggle = (key, label, note) => h('label', { class: 'toggle' }, h('span', {}, h('b', {}, label), h('span', { class: 'dim' }, note)), h('input', { type: 'checkbox', role: 'switch', checked: s[key], onchange: (e) => { s[key] = e.target.checked; app.applySettings(); store.save(); } }));
    const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const text = await f.text(); e.target.value = '';
      if (!await dialog('Replace everything saved here?', 'The imported file replaces your Codex, settings and current planet.', [['Cancel', false], ['Import', true, 'primary']])) return;
      if (store.importText(text)) { app.leaveGame(); app.applySettings(); app.go('MENU'); } else dialog('That file did not work', 'It is not a Lineage export, or it is from another version.');
    } });
    this.box.replaceChildren(
      toggle('sound', 'Sound', 'A quiet pad that grows with diversity.'), toggle('slowMo', 'Slow down for big moments', 'Innovations and mass extinctions.'), toggle('cards', '"Why did this happen?" cards', 'Offered the first time something happens.'),
      toggle('hideStubs', 'Hide short-lived branches', 'Extinct side branches under 5 My.'), toggle('stillness', 'Reduce motion', 'Also follows your device setting.'),
      ...(canInstall() ? [button('Install', () => (isApple() ? dialog('Add to your home screen', 'Open the browser’s Share menu, then choose Add to Home Screen.') : install()))] : []),
      button('Export saved data', () => { const a = h('a', { href: URL.createObjectURL(new Blob([store.exportText()], { type: 'application/json' })), download: 'lineage-save.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }),
      button('Import saved data', () => file.click()), file,
      button('Reset everything', async () => { if (await dialog('Reset everything?', 'This deletes your Codex, glossary, settings and current planet from this device. It cannot be undone.', [['Cancel', false], ['Delete all', true, 'danger']])) { store.reset(); app.leaveGame(); app.applySettings(); app.go('MENU'); } }, 'danger'),
      ...(store.working ? [] : [h('p', { class: 'news' }, 'This browser is not letting the game save. Progress will be lost when you close the page.')]),
      h('p', { class: 'dim small' }, `Saved only on this device. Nothing is sent anywhere. Version ${APP_VERSION}.`),
      button('Back', () => app.closePage()));
  }
}

export class SummaryScreen {
  constructor(app) {
    this.app = app; this.box = h('div', { class: 'page wide' });
    this.el = h('main', { id: 'summary', class: 'screen', tabindex: -1 }, this.box);
  }
  enter() {
    const { app } = this, { game } = app, { sim } = game, dead = game.over === 'extinct', p = game.progress();
    const canvas = h('canvas', { class: 'summary-tree', role: 'img', 'aria-label': 'The finished tree of life' });
    this.tree = new TreeView(canvas, { onTap: (s) => app.showEntry({ n: s.name, g: s.guild, c: s.cosmetic, e: lookOf(s).genes, s: sim.seed, b: s.birth }), onHold: () => {}, onChange: () => app.wake() });
    this.tree.setGame(game);
    const found = game.found.map((id) => sim.species[id]);
    this.box.replaceChildren(...[
      h('h1', {}, dead ? 'The planet is silent' : `${sim.seed} at ${ageText(TIME.endTick)}`),
      h('p', { class: 'tagline' }, dead ? collapseText(sim) : `${sim.living.length} species alive, ${sim.species.length} ever lived.`),
      canvas,
      p && h('p', { class: `result ${p.status}` }, h('b', {}, `${p.title}: `), p.status === 'done' ? p.text.toLowerCase() : 'not met this time'),
      h('p', { class: 'label' }, 'Key moments'), h('ol', { class: 'log' }, keyMoments(sim).map((m) => h('li', {}, h('time', {}, ageText(m.t)), h('div', {}, h('b', {}, m.title), h('span', { class: 'dim' }, m.text))))),
      h('p', { class: 'label' }, `New in your Codex: ${found.length}`), found.length && h('div', { class: 'found' }, found.slice(-24).map((s) => thumb(lookOf(s), 48))),
      h('div', { class: 'stack row wrap' },
        dead ? button('Retry same planet', () => app.startPlanet(sim.seed, game.goal?.id || null), 'primary') : button('Keep watching', () => { game.endless = true; app.go('PLAYING'); }, 'primary'),
        button('New planet', () => app.go('PLANET_SELECT')), button('Share this planet', () => app.share()), button('Main menu', () => app.go('MENU'))),
    ].filter(Boolean));
  }
  frame(time, dt) { return this.tree?.draw(dt); }
}
