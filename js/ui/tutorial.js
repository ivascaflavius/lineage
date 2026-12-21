// One guided planet, played rather than read: life spreads, a barrier rises,
// two populations drift apart, and a new species appears.
import { SPECIATION } from '../config.js';
import { averageGenes, geneDistance, groupsOf } from '../sim/life.js';
import { button, h } from './dom.js';

const STRAIT = [11, 12]; // the only bridge between the tutorial planet's seas

export class Tutorial {
  constructor(app) { this.app = app; }
  start() {
    const { play } = this.app;
    this.step = 0; play.tutorialBorder = STRAIT; play.speed = 2; play.setHeld(false); this.say();
  }
  stop() { this.step = -1; this.app.play.coach.hidden = true; this.app.play.actionsButton.classList.remove('beckon'); }
  get running() { return this.step >= 0; }

  say(extra = []) {
    const { play } = this.app, texts = [
      'This planet is yours. You cannot touch its creatures, only their world. Watch the first life spread through the sea.',
      'Two seas meet at one narrow strait. Open Actions and choose Mountain wall.',
      'Tap the two marked regions, one on each side of the strait. Then confirm.',
      'The wall holds, so genes no longer mix. The northern sea is colder. Watch the two groups grow different.',
      '',
    ];
    this.text = h('p', {}, texts[this.step]);
    play.coach.replaceChildren(this.text, ...extra, h('div', { class: 'dialog-row' }, this.step === 4
      ? button('Choose a real planet', () => this.finish('PLANET_SELECT'), 'primary') : button('Skip tutorial', () => this.finish('MENU'))));
    play.coach.hidden = false;
    play.coach.classList.toggle('finale', this.step === 4); // clear of the species card
    play.actionsButton.classList.toggle('beckon', this.step === 1);
  }
  finish(next) { const { store } = this.app; store.data.tutorialDone = true; store.save(); this.stop(); this.app.leaveGame(); this.app.go(next); }

  // Called every frame while the tutorial planet is played.
  update() {
    if (!this.running) return;
    const { play, game } = this.app, { sim } = game;
    const go = (n, extra) => { this.step = n; this.say(extra); };
    if (this.step === 0 && sim.tick >= 60) { play.speed = 1; play.setHeld(true); go(1); }
    else if (this.step === 1 && play.aim?.type === 'wall') go(2);
    else if (this.step === 2 && !play.aim && !sim.world.walls.length) go(1); // cancelled
    else if ((this.step === 1 || this.step === 2) && sim.world.walls.length) {
      this.meter = h('i'); this.note = h('span', { class: 'dim small' });
      play.speed = 4; play.setHeld(false);
      go(3, [h('b', { class: 'bar' }, this.meter), this.note]);
    } else if (this.step === 3) {
      const split = sim.species.find((s) => s.how === 'isolation');
      if (split) {
        play.speed = 1; play.setHeld(true); go(4);
        this.text.textContent = `${split.name} is a new species. You never touched it: you changed its world, and selection did the rest. Every planet is made this way.`;
        play.openSpecies(split);
      } else if (sim.tick !== this.seen) {
        this.seen = sim.tick;
        const groups = groupsOf(sim.world, sim.species[0].pops);
        const d = groups.length > 1 ? geneDistance(averageGenes(groups[0]), averageGenes(groups[1])) : 0;
        this.meter.style.width = `${Math.min(100, d / SPECIATION.splitDistance * 100)}%`;
        this.note.textContent = `Genetic difference ${d.toFixed(3)}. Around ${SPECIATION.splitDistance.toFixed(2)}, they can become two species.`;
      }
    }
  }
}
