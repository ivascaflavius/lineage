// The playing screen: layout, choosing targets, toasts and the event log.
import { ACTIONS, INFLUENCE, RENDER, TICK_MY, TIME } from '../config.js';
import { TARGET, canApply } from '../sim/actions.js';
import { groupsOf } from '../sim/life.js';
import { NEIGHBOURS } from '../sim/world.js';
import { lineColour } from '../creature/draw.js';
import { ACTION_INFO, CARDS, GLOSSARY, ageText, describe } from '../learn.js';
import { button, h } from './dom.js';
import { icon } from './icons.js';
import { LAYERS, MapView, legendFor } from './map.js';
import { TreeView } from './tree.js';
import { ActionPanel, SpeciesPanel, dialog, dialogOpen, speciesButton } from './sheets.js';

const stat = (label) => { const v = h('b'); return { v, el: h('div', { class: 'stat' }, h('span', {}, label), v) }; };
const tool = (name, label, onclick, cls = '') => { const text = h('span', {}, label); const el = h('button', { type: 'button', class: `tool ${cls}`, onclick }, icon(name), text); return Object.assign(el, { text }); };

export class Play {
  constructor(app) {
    this.app = app; this.speed = 1; this.held = false; this.aim = null; this.toasts = []; this.quiet = 0; this.slow = 0;
    this.age = stat('Age'); this.o2 = stat('Oxygen'); this.temp = stat('Climate'); this.inf = stat('Influence');
    this.goalText = h('span', { class: 'goal-text' }); this.goalFill = h('i');
    this.goal = h('button', { type: 'button', class: 'goal', onclick: () => this.showGoal() }, this.goalText, h('b', { class: 'bar' }, this.goalFill));
    this.mapCanvas = h('canvas', { role: 'img', 'aria-label': 'Map of the planet. Tap a place to see what lives there.' });
    this.treeCanvas = h('canvas', { role: 'img', 'aria-label': 'Tree of life. Tap a branch to open its species.' });
    this.legend = h('div', { class: 'legend' });
    this.layerButton = tool('layers', 'Life', () => this.setLayer((LAYERS.indexOf(this.map.layer) + 1) % LAYERS.length), 'wide');
    this.layerButton.setAttribute('aria-label', 'Map layer: Life');
    this.toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    this.stubs = button('Show all', () => { app.store.data.settings.hideStubs = !app.store.data.settings.hideStubs; this.applySettings(); }, 'mini-btn', { 'aria-label': 'Show short-lived branches' });
    this.actionsButton = tool('actions', 'Actions', () => (this.actions.isOpen ? this.actions.close() : (this.species.close(), this.actions.open(), app.wake())), 'actions-toggle');
    this.holdButton = tool('hold', 'Hold', () => this.setHeld(!this.held));
    this.speedButton = tool('speed', '1×', () => { const s = TIME.speeds; this.speed = s[(s.indexOf(this.speed) + 1) % s.length]; this.setHeld(false); });
    this.pinButton = tool('pin', 'Pinned', () => this.openPinned());
    this.targetBar = h('div', { class: 'targetbar', role: 'group', 'aria-label': 'Confirm action', hidden: true });
    this.coach = h('div', { class: 'coach', hidden: true });
    this.strip = h('div', { class: 'strip', 'aria-label': 'Living species' });
    this.actions = new ActionPanel(this); this.species = new SpeciesPanel(this);
    this.el = h('div', { id: 'play' },
      h('header', { class: 'top' }, h('div', { class: 'stats' }, this.age.el, this.o2.el, this.temp.el, this.inf.el), this.goal),
      h('div', { class: 'map-area' }, h('div', { class: 'map-box' }, this.mapCanvas), h('div', { class: 'map-tools' }, this.legend, this.layerButton, tool('log', 'Log', () => this.showLog()))),
      h('div', { class: 'tree-area' }, this.treeCanvas, h('div', { class: 'tree-tools' }, this.stubs, button('−', () => this.tree.zoom(1 / 1.4, this.treeCanvas.clientWidth, 40), 'mini-btn fine', { 'aria-label': 'Zoom out' }), button('+', () => this.tree.zoom(1.4, this.treeCanvas.clientWidth, 40), 'mini-btn fine', { 'aria-label': 'Zoom in' }), button('Fit', () => this.tree.fit(), 'mini-btn', { 'aria-label': 'Fit the whole tree' }))),
      this.strip, this.actions.el, this.species.el,
      h('nav', { class: 'bar-bottom', 'aria-label': 'Controls' }, this.actionsButton, this.holdButton, this.speedButton, this.pinButton, tool('menu', 'Menu', () => app.pause())),
      this.toastBox, this.coach, this.targetBar);
    this.map = new MapView(this.mapCanvas, (r) => this.tapRegion(r));
    this.tree = new TreeView(this.treeCanvas, { onTap: (s) => this.openSpecies(s), onHold: (s) => this.pin(this.game.pinned === s.id ? null : s.id), onChange: () => app.wake() });
    new ResizeObserver(() => { this.tree.touch(); this.slowAt = 0; }).observe(this.el);
  }

  setGame(game) {
    this.game = game; this.speed = 1; this.held = false; this.slow = 0; this.toasts = []; this.quiet = 0; this.lastDay = -1;
    game.sim.fresh = [];
    this.toastBox.replaceChildren(); this.coach.hidden = true;
    this.species.close(); this.species.empty(); this.actions.close(); this.cancelAim();
    this.map.setGame(game); this.tree.setGame(game); this.tree.focus = null;
    this.setLayer(0); this.applySettings(); this.setHeld(false); this.stripKey = ''; this.slowAt = 0;
  }
  applySettings() {
    this.tree.hideStubs = this.app.store.data.settings.hideStubs;
    this.stubs.setAttribute('aria-pressed', String(!this.tree.hideStubs));
    this.tree.touch();
  }

  // --- time ---------------------------------------------------------------
  get stopped() { return this.held || this.aim !== null || dialogOpen(); }
  get rate() { return this.stopped ? 0 : this.speed * (this.slow > 0 ? TIME.slowMoFactor / this.speed : 1); }
  setHeld(on) {
    this.held = on;
    this.holdButton.replaceChild(icon(on ? 'play' : 'hold'), this.holdButton.firstChild);
    this.holdButton.text.textContent = on ? 'Go' : 'Hold';
    this.holdButton.classList.toggle('on', on);
    this.speedButton.text.textContent = `${this.speed}×`;
    this.app.wake();
  }

  // --- choosing where an action lands ---------------------------------------
  startAim(type) {
    if (!this.game.canAfford(type)) return;
    this.actions.close(); this.species.close();
    this.aim = { type, a: null, b: null };
    this.map.target = TARGET[type] === 'none' ? null : { a: null, b: null, options: this.game.tutorial ? this.tutorialBorder : null };
    if (this.map.target) this.setLayer(0);
    this.showAim(); this.app.wake();
  }
  cancelAim() { this.aim = null; this.map.target = null; this.targetBar.hidden = true; this.el.classList.remove('aiming'); this.app.wake(); }
  tapRegion(r) {
    const { aim } = this;
    if (!aim) { this.species.showRegion(r); this.actions.close(); this.focus(null); this.app.wake(); return; }
    const kind = TARGET[aim.type];
    if (kind === 'none') return;
    if (this.game.tutorial && !this.tutorialBorder.includes(r)) return;
    if (kind === 'border' && aim.a !== null && NEIGHBOURS[aim.a].includes(r) && canApply(this.game.sim, 'wall', aim.a, r)) aim.b = r;
    else { aim.a = r; aim.b = null; }
    this.map.target = { a: aim.a, b: aim.b, options: kind === 'border' && aim.b === null ? NEIGHBOURS[r].filter((n) => canApply(this.game.sim, 'wall', r, n) && (!this.game.tutorial || this.tutorialBorder.includes(n))) : null };
    this.showAim(); this.app.wake();
  }
  showAim() {
    const { type, a, b } = this.aim, kind = TARGET[type], info = ACTION_INFO[type], { sim } = this.game;
    let text = info.hint;
    const ready = (kind === 'none' || a !== null) && (kind !== 'border' || b !== null) && canApply(sim, type, a, b);
    if (!ready) {
      text = { raise: 'Tap a sea region.', flood: 'Tap a land region.', bloom: 'Tap a region. Its neighbours gain too.', asteroid: 'Tap the impact region. Everything there will die.', wall: a === null ? 'Tap a region on one side of the border.' : 'Now tap a neighbour across the border.' }[type];
      if (a !== null && type === 'raise') text = 'That is already land. Tap a sea region.';
      if (a !== null && type === 'flood') text = 'That is already sea. Tap a land region.';
    } else if (type === 'wall') text = this.wallHint(a, b);
    this.targetBar.replaceChildren(h('p', {}, h('b', {}, `${info.name}. `), text),
      h('div', { class: 'dialog-row' }, button('Cancel', () => this.cancelAim()), button(`Confirm (${ACTIONS[type].cost})`, () => this.confirmAim(), 'primary', { disabled: !ready })));
    this.targetBar.hidden = false; this.el.classList.add('aiming');
  }
  // A single border matters only where it is the last bridge, so say when it is.
  wallHint(a, b) {
    const { sim } = this.game, open = sim.world, shut = { blocked: (x, y) => open.blocked(x, y) || (x === a && y === b) || (x === b && y === a) };
    const n = sim.living.filter((s) => groupsOf(shut, s.pops).length > groupsOf(open, s.pops).length).length;
    return n ? `This border is the only bridge for ${n} species. Divided populations drift apart.` : 'Life can still go around this border, so little may change.';
  }
  confirmAim() {
    const { type, a, b } = this.aim;
    if (this.game.act(type, a, b)) { this.app.sound.cue('action'); if (a !== null) this.map.pulse(a, '#f2d28e'); }
    this.cancelAim(); this.drain(); this.slowAt = 0; this.app.save();
  }

  // --- species --------------------------------------------------------------
  focus(id) { this.map.focus = id; this.tree.focus = id; this.tree.touch(); }
  openSpecies(s) {
    const { store } = this.app, { game } = this;
    let news = null;
    if (s.death === null && !game.tutorial && !store.has(game.codexKey(s))) {
      if (store.codexFull) news = 'Your Codex is full. Release some entries from the menu to record this one.';
      else if (store.record(game.codexEntry(s))) { game.found.push(s.id); game.earn(INFLUENCE.newSpecies); news = `New to your Codex: +${INFLUENCE.newSpecies} Influence`; }
    }
    this.actions.close(); this.focus(s.id); this.species.show(s, news); this.slowAt = 0; this.app.wake();
  }
  pin(id) {
    this.game.pinned = id; this.tree.touch();
    if (id !== null) this.toast({ title: 'Lineage pinned', text: `You will hear news of ${this.game.sim.species[id].name} and its descendants.` }, true);
    this.species.refresh(); this.slowAt = 0; this.app.wake();
  }
  openPinned() {
    const { sim, pinned } = this.game;
    if (pinned === null) { this.toast({ title: 'No pinned lineage', text: 'Open a species and pin it, or hold a finger on its branch.' }, true); this.app.wake(); return; }
    const own = sim.species[pinned];
    if (own.death === null) return this.openSpecies(own);
    const kin = this.game.pinnedAlive();
    dialog(own.name, [h('p', {}, kin.length ? 'It is extinct, but these descendants are alive.' : 'This lineage has died out.'), h('div', { class: 'rows' }, kin.map((s) => speciesButton(s, (x) => { document.querySelector('dialog[open]')?.close(); this.openSpecies(x); })))]);
  }

  // --- events ---------------------------------------------------------------
  drain() {
    const { sim } = this.game, { settings, glossary } = this.app.store.data;
    for (const e of sim.fresh.splice(0)) {
      const s = e.id !== null && e.id !== undefined ? sim.species[e.id] : null, d = describe(sim, e), mine = s && this.game.inPinnedLine(s.id);
      if (e.type === 'birth') { this.app.sound.cue('birth'); if (s.pops[0]) this.map.pulse(s.pops[0].r, lineColour(s, 72)); }
      if (e.type === 'extinct') this.app.sound.cue('extinct');
      if (e.type === 'innovation' || e.type === 'mass') { this.app.sound.cue(e.type); if (settings.slowMo) this.slow = TIME.slowMoSeconds; }
      if (e.type === 'goal' && e.won) { this.app.sound.cue('goal'); if (!this.app.store.data.completed.includes(e.goal)) this.app.store.data.completed.push(e.goal); }
      const teach = settings.cards && d.card && !glossary.includes(CARDS[d.card].term) && !this.game.tutorial;
      const already = teach && this.toasts.some((t) => t.card === d.card);
      if (d.major || mine || (teach && !already)) this.toast({ title: mine && !d.major ? `Pinned: ${d.title}` : d.title, text: d.text, card: teach ? d.card : null, e, weight: d.major || mine ? 1 : 0 });
    }
  }
  toast(t, now = false) {
    if (now) { this.toasts.unshift(t); this.quiet = 0; } else this.toasts.push(t);
    if (this.toasts.length > 4) { const i = this.toasts.findIndex((x) => !x.weight); this.toasts.splice(i >= 0 ? i : 0, 1); }
  }
  tickToasts(dt) {
    this.quiet -= dt;
    if (this.quiet > 0) return;
    const t = this.toasts.shift();
    if (!t) { if (this.toastBox.firstChild && this.quiet < -2) this.toastBox.replaceChildren(); return; }
    this.quiet = RENDER.toastEvery;
    this.toastBox.replaceChildren(h('div', { class: 'toast' }, h('div', {}, h('b', {}, t.title), h('span', {}, t.text)), t.card ? button('Why?', () => this.explain(t.card, t.e), 'mini-btn') : null));
  }
  async explain(card, e) {
    const c = CARDS[card], { glossary } = this.app.store.data;
    if (!glossary.includes(c.term)) glossary.push(c.term);
    if (card === 'hunting' && !glossary.includes('Trophic level')) glossary.push('Trophic level');
    this.toastBox.replaceChildren();
    await dialog('Why did this happen?', [h('p', {}, c.text(this.game.sim, e)), h('p', { class: 'dim small' }, h('b', {}, `${c.term}. `), GLOSSARY[c.term])]);
    this.app.save();
  }
  showLog() {
    const { sim } = this.game;
    dialog('What has happened', h('ol', { class: 'log' }, sim.log.slice(-300).reverse().map((e) => { const d = describe(sim, e); return h('li', {}, h('time', {}, ageText(e.t)), h('div', {}, h('b', {}, d.title), h('span', { class: 'dim' }, d.text))); })));
  }
  showGoal() {
    const p = this.game.progress();
    if (p) dialog(p.title, [p.text === '' ? '' : `${p.text}.`, h('p', { class: 'dim' }, this.app.goalText(this.game.goal.id))]);
    else dialog('No Commission', 'You chose to watch and tinker without a goal.');
  }

  setLayer(i) {
    this.map.layer = LAYERS[i];
    this.layerButton.text.textContent = LAYERS[i]; this.layerButton.setAttribute('aria-label', `Map layer: ${LAYERS[i]}`);
    const l = legendFor(LAYERS[i]);
    this.legend.replaceChildren(...(l ? [h('span', {}, l.lo), h('i', { class: 'ramp', style: `background:${l.css}` }), h('span', {}, l.hi)] : [['producer', 'Plants'], ['grazer', 'Grazers'], ['hunter', 'Hunters']].map(([k, t]) => h('span', { class: `key ${k}` }, t))));
    this.app.wake();
  }

  // --- each frame -------------------------------------------------------------
  frame(time, dt) {
    const { game } = this, { sim } = game, running = this.rate > 0;
    if (this.slow > 0 && running) this.slow -= dt;
    this.drain();
    if (!dialogOpen()) this.tickToasts(dt);
    this.map.draw(time, dt, running);
    this.tree.draw(dt);
    if (this.species.id !== null) this.species.drawPortrait(this.app.calm() ? 0 : time);
    if (!this.slowAt || time - this.slowAt > 0.4 || time < this.slowAt) { this.slowAt = time; this.refresh(); }
    if (sim.tick !== this.lastDay) {
      this.lastDay = sim.tick;
      this.age.v.textContent = `${Math.floor(sim.tick * TICK_MY)} My`;
      this.o2.v.textContent = `${sim.o2.toFixed(1)}%`;
      this.temp.v.textContent = `${sim.world.globalT.toFixed(1)} °C`;
    }
    this.inf.v.textContent = `${game.influence}/${INFLUENCE.cap}`;
  }
  get animating() {
    return this.rate > 0 || this.map.moving || this.tree.gliding || this.tree.dirty || this.toasts.length > 0 || !!this.toastBox.firstChild || (this.species.animating && !this.app.calm());
  }
  refresh() {
    const { game } = this, { sim } = game, p = game.progress();
    this.goal.dataset.status = p?.status || 'none';
    this.goalText.textContent = game.tutorial ? 'Tutorial planet' : p ? `${p.title}: ${p.text}` : 'No Commission';
    this.goalFill.style.width = `${(p?.part || 0) * 100}%`;
    this.actions.update(game); this.species.refresh();
    this.pinButton.classList.toggle('on', game.pinned !== null);
    this.app.sound.setDiversity(sim.living.length);
    if (this.strip.clientHeight) {
      const key = sim.living.map((s) => s.id).join();
      if (key !== this.stripKey) { this.stripKey = key; this.strip.replaceChildren(...[...sim.living].sort((a, b) => a.guild - b.guild || b.birth - a.birth).map((s) => speciesButton(s, (x) => this.openSpecies(x)))); }
    }
  }
}
