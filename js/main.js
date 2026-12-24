// Boot, state machine and the main loop.
import { SAVE, TIME } from './config.js';
import { cleanSeed } from './rng.js';
import { Store } from './storage.js';
import { Sound } from './audio.js';
import { Game } from './game.js';
import { commission } from './goals.js';
import { calm, stillness } from './ui/dom.js';
import { Play } from './ui/play.js';
import { MenuScreen, PauseScreen, SelectScreen, SettingsScreen, SummaryScreen } from './ui/menu.js';
import { CodexScreen, showEntry } from './ui/codex.js';
import { Tutorial } from './ui/tutorial.js';
import { dialog, dialogOpen } from './ui/sheets.js';
import { createNavigation } from './navigation.js';
import { lookForUpdate, startUpdates, switchToUpdate } from './updates.js';
import { APP_VERSION } from './version.js';

document.documentElement.dataset.version = APP_VERSION; // for errors.js

// MENU -> PLANET_SELECT -> PLAYING <-> PAUSED -> SUMMARY
const app = {
  state: null, game: null, page: null, store: new Store(), sound: new Sound(), calm,
  goalText: (id) => commission(id).text,
  showEntry: (e) => showEntry(app, e),

  go(next, options) {
    const last = app.state;
    if (last === 'PLAYING' || last === 'PAUSED' || last === 'SUMMARY') app.save();
    if (next === 'MENU' || next === 'PLANET_SELECT') { app.tutorial.stop(); app.game = null; }
    app.state = next; app.page = null;
    app.play.el.hidden = !(next === 'PLAYING' || next === 'PAUSED');
    app.play.el.inert = next !== 'PLAYING';
    for (const [key, s] of Object.entries(screens)) s.el.hidden = key !== next;
    screens[next]?.enter(options);
    (screens[next]?.el || app.play.el).focus?.({ preventScroll: true });
    app.sound.setActive(next === 'PLAYING');
    if (next === 'PLAYING') { app.play.slowAt = 0; app.play.tree.touch(); }
    owed = 0; app.wake(); navigation.refresh();
    if (next === 'MENU') lookForUpdate();
  },
  pause() { if (app.state === 'PLAYING') app.go('PAUSED'); },

  // The Codex and Settings open over the menu or the pause screen.
  openPage(name) { app.page = name; screens[app.state].el.hidden = true; pages[name].el.hidden = false; pages[name].enter(); pages[name].el.scrollTop = 0; pages[name].el.focus({ preventScroll: true }); navigation.refresh(); },
  closePage() { const p = pages[app.page]; app.page = null; if (p) p.el.hidden = true; const s = screens[app.state]; s.el.hidden = false; s.enter(); app.wake(); navigation.refresh(); },
  async update() { if (!await switchToUpdate()) dialog('Another tab is open', 'Close the other Lineage tabs first, then update.'); },

  begin(game) { app.game = game; app.play.setGame(game); app.go('PLAYING'); },
  startPlanet(seed, goal) {
    app.store.data.planets++;
    history.replaceState(history.state, '', `?seed=${encodeURIComponent(seed)}`);
    app.begin(Game.start(seed, goal)); app.save();
  },
  startTutorial() { app.begin(Game.tutorial()); app.tutorial.start(); },
  resumeSaved() {
    let game = null;
    try { game = Game.load(app.store.data.planet); } catch { /* damaged save, handled below */ }
    if (!game) { app.store.data.planet = null; app.store.save(); app.go('MENU'); dialog('That planet could not be opened', 'Its saved data is damaged. Your Codex is safe.'); return; }
    history.replaceState(history.state, '', `?seed=${encodeURIComponent(game.sim.seed)}`);
    app.game = game; app.play.setGame(game);
    app.go(game.over && !game.endless ? 'SUMMARY' : 'PLAYING');
  },
  leaveGame() { app.game = null; app.state = null; app.page = null; for (const p of Object.values(pages)) p.el.hidden = true; },
  save() {
    if (app.game && !app.game.tutorial) app.store.data.planet = app.game.save();
    sinceSave = 0;
    return app.store.save();
  },
  applySettings() {
    const s = app.store.data.settings;
    stillness.forced = s.stillness; document.documentElement.classList.toggle('still', s.stillness);
    app.sound.setOn(s.sound && app.touched); app.sound.on = s.sound;
    if (app.game) app.play.applySettings();
  },
  async share() {
    const url = `${location.origin}${location.pathname}?seed=${encodeURIComponent(app.game.sim.seed)}`, data = { title: 'Lineage', text: `A planet to look after: ${app.game.sim.seed}`, url };
    try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); dialog('Link copied', `Anyone who opens it starts on the same planet: ${url}`); } catch { dialog('Share this planet', url); }
  },
  wake() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } },
};

const BACK = {
  'close-dialog': () => [...document.querySelectorAll('dialog[open]')].at(-1).close(),
  'close-page': () => app.closePage(),
  'cancel-aim': () => app.play.cancelAim(),
  'close-sheet': () => { app.play.species.close(); app.play.actions.close(); },
  pause: () => app.pause(),
  resume: () => app.go('PLAYING'),
  menu: () => app.go('MENU'),
};
const navigation = createNavigation({
  where: () => ({ state: app.state, page: app.page, dialog: dialogOpen(), aiming: app.play.aim !== null, sheet: app.play.species.isOpen || app.play.actions.isOpen }),
  act: (action) => BACK[action](),
});

let raf = 0, last = 0, clock = 0, owed = 0, sinceSave = 0;

function frame(now) {
  raf = 0;
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
  last = now; clock += dt;
  let busy = false;
  if (app.state === 'PLAYING') {
    const { play, game } = app;
    owed = Math.min(TIME.maxTicksPerFrame, owed + dt * TIME.ticksPerSecond * play.rate);
    let ended = false;
    while (owed >= 1 && !ended) { owed--; ended = game.step(); }
    if (app.tutorial.running) app.tutorial.update();
    if (ended && !game.tutorial) { play.drain(); app.go('SUMMARY'); return; }
    if (app.state !== 'PLAYING') return;
    play.frame(clock, dt);
    sinceSave += dt;
    if (sinceSave > SAVE.autosaveSeconds) app.save();
    busy = play.animating;
  } else if (app.state === 'SUMMARY') busy = screens.SUMMARY.frame(clock, dt);
  else if (!app.page && screens[app.state]?.frame) { screens[app.state].frame(clock, dt); busy = app.state === 'MENU' && !calm(); }
  if (busy && !raf) raf = requestAnimationFrame(frame);
}

const root = document.getElementById('app');
app.play = new Play(app); app.play.el.tabIndex = -1;
app.tutorial = new Tutorial(app);
const screens = { MENU: new MenuScreen(app), PLANET_SELECT: new SelectScreen(app), PAUSED: new PauseScreen(app), SUMMARY: new SummaryScreen(app) };
const pages = { codex: new CodexScreen(app), settings: new SettingsScreen(app) };
root.replaceChildren(app.play.el, ...Object.values(screens).map((s) => s.el), ...Object.values(pages).map((p) => p.el));
for (const p of Object.values(pages)) p.el.hidden = true;

// Audio may start only after a gesture.
const firstTouch = () => { app.touched = true; if (app.store.data.settings.sound) app.sound.start(); };
window.addEventListener('pointerup', firstTouch, { once: true }); window.addEventListener('keyup', firstTouch, { once: true });
const leave = () => { app.pause(); if (app.game) app.save(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else { app.wake(); if (app.state === 'MENU') lookForUpdate(); } });
window.addEventListener('app-broken', () => app.sound.setActive(false));
new MutationObserver(navigation.refresh).observe(document.body, { childList: true }); // dialogs
window.addEventListener('pagehide', leave);
window.addEventListener('resize', () => app.wake());
document.addEventListener('lineage:wake', () => app.wake());

app.applySettings();
const seed = cleanSeed(new URLSearchParams(location.search).get('seed'));
// A shared link opens its planet, unless it is the one already in progress.
if (seed && app.store.data.planet?.sim.seed !== seed) app.go('PLANET_SELECT', { seed });
else app.go('MENU');
startUpdates(() => { if (app.state === 'MENU' && !app.page) screens.MENU.enter(); });
