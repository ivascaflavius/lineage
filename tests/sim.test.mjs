// Headless checks of the simulation. Run: node tests/sim.test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Sim } from '../js/sim/sim.js';
import { ACTIONS, MAP, SPECIATION, TIME, my } from '../js/config.js';
import { applyAction, canApply } from '../js/sim/actions.js';
import { groupsOf } from '../js/sim/life.js';
import { NEIGHBOURS } from '../js/sim/world.js';
import { Game } from '../js/game.js';
import { ACTION_INFO, CARDS, collapseText, describe, keyMoments, whySentence } from '../js/learn.js';
import { offeredFor } from '../js/goals.js';

let failed = 0;
function test(name, run) {
  try { const note = run(); console.log(`ok    ${name}${note ? `  (${note})` : ''}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}
const run = (sim, to) => { while (sim.tick < to) sim.step(); return sim; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const same = (a, b) => assert.equal(JSON.stringify(a.save()), JSON.stringify(b.save()));
const sane = (sim) => {
  assert.ok(Number.isFinite(sim.o2) && sim.o2 >= 0 && sim.o2 <= 35);
  for (const s of sim.living) {
    assert.ok(s.pops.length, `${s.name} is living but has no population`);
    assert.equal(new Set(s.pops.map((p) => p.r)).size, s.pops.length, 'two populations of one species in one region');
    for (const p of s.pops) { assert.ok(Number.isFinite(p.n) && p.n > 0); for (const g of p.g) assert.ok(g >= 0 && g <= 1, 'gene out of range'); }
  }
};

console.log('Reference run: 10 seeds, 2,400 ticks, -9 °C between ticks 1200 and 1300');
const t0 = performance.now();
const planets = Array.from({ length: 10 }, (_, i) => {
  const sim = run(Sim.create(`seed-${i}`, { nature: false }), 1200);
  sim.world.offsets.push({ d: -9, from: 1200, to: 1300, ease: 0 });
  return run(sim, TIME.endTick);
});
const perTick = (performance.now() - t0) / (10 * TIME.endTick);
const deaths = (s, a, b) => s.deaths.filter((t) => t > a && t <= b).length;
const row = planets.map((s) => ({ seed: s.seed, alive: s.living.length, born: s.species.length, 'grazing My': s.grazing / 4, 'hunting My': s.hunting / 4, 'landfall My': s.landfall === null ? '-' : s.landfall / 4, 'lost before': deaths(s, 1200 - my(35), 1200), 'lost in shock': deaths(s, 1200, 1200 + my(35)), 'O2 %': Number(s.o2.toFixed(1)) }));
console.table(row);

test('25 to 60 species alive at the end', () => { for (const s of planets) assert.ok(s.living.length >= 25 && s.living.length <= SPECIATION.hardLimit, `${s.seed}: ${s.living.length}`); });
test('at least 10 extinctions on average', () => { const m = mean(planets.map((s) => s.deaths.length)); assert.ok(m >= 10, `${m}`); return m.toFixed(1); });
test('grazers and hunters evolve on every planet', () => { for (const s of planets) assert.ok(s.grazing !== null && s.hunting !== null && s.hunting > s.grazing, s.seed); });
test('the shock causes at least 3 times the usual extinctions', () => { const a = mean(row.map((r) => r['lost before'])), b = mean(row.map((r) => r['lost in shock'])); assert.ok(b >= 3 * a, `${a} before, ${b} after`); return `${a} before, ${b} after`; });
test('no NaN, no empty species, genes in range', () => planets.forEach(sane));
test('under 4 ms per tick', () => { assert.ok(perTick < 4); return `${perTick.toFixed(2)} ms`; });
test('about 40% land', () => { for (const s of planets) { const n = s.world.el.filter((e) => e > s.world.sea).length; assert.ok(n >= 17 && n <= 20, `${n}`); } });
test('neighbours are mutual and wrap left to right only', () => { NEIGHBOURS.forEach((l, i) => l.forEach((n) => assert.ok(NEIGHBOURS[n].includes(i)))); assert.ok(NEIGHBOURS[0].includes(MAP.cols - 1)); assert.equal(NEIGHBOURS[0].length, 4); });

const SCRIPT = [[100, 'warm'], [180, 'raise'], [260, 'wall'], [400, 'bloom'], [560, 'flood'], [700, 'cool'], [820, 'volcano'], [1100, 'asteroid']];
const firstTarget = (sim, type) => { for (let a = 0; a < 48; a++) for (const b of type === 'wall' ? NEIGHBOURS[a] : [null]) if (canApply(sim, type, a, b)) return [a, b]; return [null, null]; };
const scripted = (sim, from, to, watch) => { for (let t = from; t < to; t++) { for (const [at, type] of SCRIPT) if (at === t) assert.ok(applyAction(sim, type, ...firstTarget(sim, type)), type); sim.step(); watch?.(sim); } return sim; };

test('same seed and actions give the same planet', () => { const a = scripted(Sim.create('twin'), 0, 1500, (s) => s.tick % 50 || sane(s)), b = scripted(Sim.create('twin'), 0, 1500); same(a, b); assert.notEqual(JSON.stringify(a.save()), JSON.stringify(run(Sim.create('twin'), 1500).save())); });
test('saving and reloading mid-planet continues exactly', () => {
  for (const at of [90, 105, 830, 1105]) { const whole = scripted(Sim.create('resume'), 0, 1300), half = Sim.load(JSON.parse(JSON.stringify(scripted(Sim.create('resume'), 0, at).save()))); same(scripted(half, at, 1300), whole); }
});
test('a saved game keeps its Commission, Influence and pin', () => {
  const g = Game.start('keeper', offeredFor('keeper')[0].id); g.pinned = 0;
  for (let i = 0; i < 700; i++) { g.step(); if (i === 300) assert.ok(g.act('warm')); }
  const back = Game.load(JSON.parse(JSON.stringify(g.save())));
  for (let i = 0; i < 300; i++) { g.step(); back.step(); }
  assert.equal(JSON.stringify(back.save()), JSON.stringify(g.save()));
});
test('actions reject wrong targets and leave species genes alone', () => {
  const sim = run(Sim.create('rules'), 200), land = [...Array(48).keys()].find((r) => sim.world.isLand(r)), sea = [...Array(48).keys()].find((r) => !sim.world.isLand(r));
  assert.equal(applyAction(sim, 'raise', land), false); assert.equal(applyAction(sim, 'flood', sea), false); assert.equal(applyAction(sim, 'wall', 0, 30), false); assert.equal(applyAction(sim, 'smite', 0), false); assert.equal(applyAction(sim, 'asteroid', -1), false);
  const genes = () => JSON.stringify(sim.living.map((s) => s.pops.map((p) => p.g))); const before = genes();
  for (const type of ['warm', 'cool', 'raise', 'flood', 'wall', 'bloom', 'volcano']) assert.ok(applyAction(sim, type, ...(['raise', 'flood', 'wall', 'bloom'].includes(type) ? firstTarget(sim, type) : [])), type);
  assert.equal(genes(), before);
  assert.deepEqual(Object.keys(ACTIONS), Object.keys(ACTION_INFO));
});
test('land and sea switch when asked, and climate stays in range', () => {
  const sim = Sim.create('shape'), sea = firstTarget(sim, 'raise')[0]; applyAction(sim, 'raise', sea); assert.ok(sim.world.isLand(sea)); applyAction(sim, 'flood', sea); assert.ok(!sim.world.isLand(sea));
  for (let i = 0; i < 20; i++) { applyAction(sim, 'cool'); run(sim, sim.tick + 25); } assert.ok(sim.world.globalT >= -15 && sim.world.baseT >= -15);
  for (let i = 0; i < 40; i++) { applyAction(sim, 'warm'); run(sim, sim.tick + 25); } assert.ok(sim.world.globalT <= 40 && sim.world.baseT <= 40);
});
test('total extinction is handled', () => {
  const g = Game.start('doom');
  while (g.sim.tick < 400) g.step();
  for (const s of g.sim.living) for (const p of s.pops) p.n = 0.001; // life is hardy, so force the end
  assert.equal(g.step(), true);
  assert.equal(g.over, 'extinct'); assert.ok(collapseText(g.sim).length > 20); assert.ok(keyMoments(g.sim).length > 0); g.step(); Game.load(g.save());
});
test('the tutorial wall always ends in a new species', () => {
  let worst = 0;
  for (const at of [60, 80, 120, 200, 320]) {
    const g = Game.tutorial(); while (g.sim.tick < at) g.step();
    assert.equal(groupsOf(g.sim.world, g.sim.species[0].pops).length, 1); assert.ok(g.act('wall', 11, 12)); assert.equal(groupsOf(g.sim.world, g.sim.species[0].pops).length, 2);
    while (g.sim.species.length < 2 && g.sim.tick < at + ACTIONS.wall.ticks) g.step();
    assert.equal(g.sim.species[1]?.how, 'isolation'); worst = Math.max(worst, g.sim.tick - at);
  }
  return `at most ${Math.round(worst / 16)} s at 4x`;
});
test('every event has text, cards stay within 60 words, and nothing "wants" to evolve', () => {
  const banned = /\b(wanted|wants|decided|decides|tried|tries|trying|more evolved|undefined|NaN|null)\b/i; let seen = new Set(), longest = 0;
  for (const seed of ['words-1', 'words-2', 'words-3', 'words-4']) {
    const sim = run(scripted(Sim.create(seed), 0, 1200), 2400);
    for (const e of sim.log) { const d = describe(sim, e); seen.add(e.type); assert.ok(d.title && !banned.test(d.title + d.text), `${e.type}: ${d.title} ${d.text}`); if (d.card) { const t = CARDS[d.card].text(sim, e), n = t.split(/\s+/).length; longest = Math.max(longest, n); assert.ok(n <= 60, `${d.card}: ${n} words`); assert.ok(!banned.test(t), t); } }
    for (const s of sim.species) assert.ok(!banned.test(whySentence(sim, s)), whySentence(sim, s));
  }
  return `longest ${longest} words; saw ${[...seen].join(', ')}`;
});
test('the simulation never reads the clock or Math.random', () => {
  for (const dir of ['../js/sim/', '../js/creature/']) for (const f of readdirSync(new URL(dir, import.meta.url))) assert.ok(!/Math\.random\(|Date\.now|new Date|performance\./.test(readFileSync(new URL(dir + f, import.meta.url), 'utf8')), f);
});
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
