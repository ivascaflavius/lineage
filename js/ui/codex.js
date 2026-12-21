// The Codex: every species recorded across all planets, the glossary, and an
// honest page about what the game leaves out.
import { SAVE } from '../config.js';
import { drawCreature } from '../creature/draw.js';
import { GUILDS, PLANS } from '../creature/genome.js';
import { GLOSSARY, OPEN_TERMS, SIMPLIFIED, ageText } from '../learn.js';
import { button, calm, fitCanvas, h } from './dom.js';
import { dialog, thumb } from './sheets.js';

const lookOfEntry = (e) => ({ genes: e.e, guild: e.g, cosmetic: e.c });

export class CodexScreen {
  constructor(app) {
    this.app = app; this.tab = 'Species'; this.releasing = null;
    this.tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Codex sections' }); this.box = h('div', { class: 'codex-box' });
    this.el = h('main', { id: 'codex', class: 'screen', tabindex: -1 }, h('div', { class: 'page wide' }, h('h1', {}, 'Codex'), this.tabs, this.box, button('Back', () => app.closePage())));
    this.seen = new IntersectionObserver((list) => { for (const i of list) if (i.isIntersecting) { this.seen.unobserve(i.target); i.target.prepend(thumb(lookOfEntry(i.target.entry), 72)); } }, { rootMargin: '200px' });
  }
  enter() { this.releasing = null; this.draw(); }
  draw() {
    this.tabs.replaceChildren(...['Species', 'Glossary', 'What we simplified'].map((t) => button(t, () => { this.tab = t; this.draw(); }, 'tab', { 'aria-pressed': String(t === this.tab) })));
    this.seen.disconnect();
    if (this.tab === 'Species') this.drawSpecies();
    else if (this.tab === 'Glossary') this.drawGlossary();
    else this.box.replaceChildren(h('dl', { class: 'glossary' }, SIMPLIFIED.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
  }
  drawSpecies() {
    const { store } = this.app, list = [...store.data.codex].reverse(), { releasing } = this;
    const head = h('p', { class: 'dim' }, `${list.length} of ${SAVE.codexMax} recorded. ${store.codexFull ? 'The Codex is full: release some to make room.' : 'Open a living species to record it.'}`);
    const tools = list.length ? h('div', { class: 'stack row' }, releasing
      ? [button('Cancel', () => { this.releasing = null; this.draw(); }), button(`Release ${releasing.size}`, async () => { if (releasing.size && await dialog(`Release ${releasing.size} species?`, 'They will be removed from your Codex for good.', [['Cancel', false], ['Release', true, 'danger']])) { store.release([...releasing]); this.releasing = null; this.draw(); } }, 'danger', { disabled: !releasing.size })]
      : [button('Choose species to release', () => { this.releasing = new Set(); this.draw(); })]) : null;
    const grid = h('div', { class: 'codex-grid' }, list.map((e) => {
      const el = h('button', { type: 'button', class: 'codex-card', 'aria-pressed': releasing ? String(releasing.has(e.k)) : null, onclick: () => {
        if (!releasing) return this.app.showEntry(e);
        if (!releasing.delete(e.k)) releasing.add(e.k);
        el.setAttribute('aria-pressed', String(releasing.has(e.k)));
        const b = tools.lastChild; b.textContent = `Release ${releasing.size}`; b.disabled = !releasing.size;
      } }, h('span', { class: 'name' }, e.n), h('span', { class: 'dim' }, GUILDS[e.g]));
      el.entry = e; this.seen.observe(el);
      return el;
    }));
    this.box.replaceChildren(...[head, tools, list.length ? grid : h('p', { class: 'hint' }, 'Nothing here yet.')].filter(Boolean));
  }
  drawGlossary() {
    const open = new Set([...OPEN_TERMS, ...this.app.store.data.glossary]), locked = Object.keys(GLOSSARY).filter((k) => !open.has(k)).length;
    this.box.replaceChildren(h('dl', { class: 'glossary' }, Object.entries(GLOSSARY).filter(([k]) => open.has(k)).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
      h('p', { class: 'dim' }, locked ? `${locked} more ${locked === 1 ? 'entry opens' : 'entries open'} when you ask "Why?" as things happen.` : 'Every entry is open.'));
  }
}

export function showEntry(app, e) {
  const canvas = h('canvas', { class: 'entry-portrait', role: 'img', 'aria-label': e.n }), t0 = performance.now();
  const genes = ['Temperature', 'Land', 'Size', 'Defence', 'Mobility'].map((k, i) => `${k} ${e.e[i].toFixed(2)}`).join(', ');
  const done = dialog(e.n, [canvas, h('p', {}, `A ${GUILDS[e.g]} with a ${PLANS[e.c.plan]} body, from ${e.s} at ${ageText(e.b)}.`), h('p', { class: 'dim small' }, `${genes}${e.d ? `. Recorded ${e.d}` : ''}`)]);
  const draw = () => {
    if (!canvas.isConnected) return;
    const f = fitCanvas(canvas);
    if (f) { f.ctx.clearRect(0, 0, f.w, f.h); drawCreature(f.ctx, lookOfEntry(e), 0, 0, f.w, calm() ? 0 : (performance.now() - t0) / 1000); }
    if (!calm()) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return done;
}
