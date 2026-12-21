// Everything the game remembers, under one localStorage key.
import { SAVE } from './config.js';
import { TRAITS } from './creature/genome.js';

const fresh = () => ({
  schemaVersion: SAVE.schemaVersion,
  settings: { sound: true, slowMo: true, cards: true, stillness: false, hideStubs: true },
  codex: [], glossary: [], completed: [], planets: 0, tutorialDone: false, planet: null,
});

const num = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
const validEntry = (e) => e && typeof e.k === 'string' && typeof e.n === 'string' && typeof e.s === 'string' && num(e.b, 0, 1e9)
  && Number.isInteger(e.g) && num(e.g, 0, 2) && Array.isArray(e.e) && e.e.length === 5 && e.e.every((v) => num(v, 0, 1))
  && e.c && Number.isInteger(e.c.plan) && num(e.c.plan, 0, 7) && TRAITS.every((t) => num(e.c[t], 0, 1));
const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);

// Accepts only what the game understands, so a damaged or foreign file is harmless.
function normalise(raw) {
  if (!raw || typeof raw !== 'object' || raw.schemaVersion !== SAVE.schemaVersion) return null;
  const out = fresh();
  for (const k of Object.keys(out.settings)) if (typeof raw.settings?.[k] === 'boolean') out.settings[k] = raw.settings[k];
  out.codex = (Array.isArray(raw.codex) ? raw.codex : []).filter(validEntry).slice(0, SAVE.codexMax);
  out.glossary = strings(raw.glossary);
  out.completed = strings(raw.completed);
  out.planets = num(raw.planets, 0, 1e9) ? raw.planets : 0;
  out.tutorialDone = raw.tutorialDone === true;
  out.planet = raw.planet && typeof raw.planet === 'object' && raw.planet.sim ? raw.planet : null;
  return out;
}

export class Store {
  constructor() { this.data = fresh(); this.working = true; this.load(); }
  load() {
    try {
      const text = localStorage.getItem(SAVE.key);
      if (text) this.data = normalise(JSON.parse(text)) || this.data;
    } catch { /* unreadable or blocked storage: start fresh */ }
  }
  save() {
    try { localStorage.setItem(SAVE.key, JSON.stringify(this.data)); this.working = true; }
    catch { this.working = false; } // private mode or a full disk; Settings says so
    return this.working;
  }
  has(key) { return this.data.codex.some((e) => e.k === key); }
  get codexFull() { return this.data.codex.length >= SAVE.codexMax; }
  record(entry) {
    if (this.codexFull || this.has(entry.k)) return false;
    this.data.codex.push(entry);
    return true;
  }
  release(keys) { const gone = new Set(keys); this.data.codex = this.data.codex.filter((e) => !gone.has(e.k)); this.save(); }
  exportText() { return JSON.stringify(this.data); }
  importText(text) {
    let next = null;
    try { next = normalise(JSON.parse(text)); } catch { return false; }
    if (!next) return false;
    this.data = next; this.save();
    return true;
  }
  reset() { this.data = fresh(); this.save(); }
}
