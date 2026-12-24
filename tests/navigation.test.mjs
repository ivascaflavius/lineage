// Back takes one step inside the game, and leaves only from the main menu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { backAction, createNavigation } from '../js/navigation.js';

test('every screen has its own step', () => {
  for (const [where, action] of [
    [{ state: 'MENU' }, 'exit'], [{ state: 'MENU', page: 'codex' }, 'close-page'], [{ state: 'MENU', page: 'codex', dialog: true }, 'close-dialog'],
    [{ state: 'PLAYING' }, 'pause'], [{ state: 'PLAYING', aiming: true, sheet: true }, 'cancel-aim'], [{ state: 'PLAYING', sheet: true }, 'close-sheet'],
    [{ state: 'PAUSED' }, 'resume'], [{ state: 'PAUSED', page: 'settings' }, 'close-page'],
    [{ state: 'SUMMARY' }, 'menu'], [{ state: 'PLANET_SELECT' }, 'menu'],
  ]) assert.equal(backAction(where), action, JSON.stringify(where));
});

// A history with one entry below the guard, as in a browser.
function browser(state) {
  const entries = [null]; let onpop = null; const seen = [];
  const history = {
    get state() { return entries.at(-1); },
    pushState: (s) => entries.push(s), replaceState: (s) => { entries[entries.length - 1] = s; },
    back: () => { entries.pop(); onpop(); },
  };
  const target = { addEventListener: (_, fn) => { onpop = fn; } };
  const nav = createNavigation({ where: () => state, act: (a) => { seen.push(a); state.next?.(a); }, history, target, location: { pathname: '/' } });
  return { entries, seen, nav, history };
}

test('Back in a game stays in the game', () => {
  const state = { state: 'PLAYING' }, b = browser(state);
  b.nav.refresh();
  assert.equal(b.entries.length, 2);
  b.history.back();
  assert.deepEqual(b.seen, ['pause']);
  assert.equal(b.entries.length, 2, 'guarded again');
});

test('nothing is in the way on the main menu', () => {
  const state = { state: 'PLAYING' }, b = browser(state);
  b.nav.refresh();
  state.state = 'MENU';
  b.nav.refresh();
  assert.equal(b.entries.length, 1);
  assert.deepEqual(b.seen, []);
});
