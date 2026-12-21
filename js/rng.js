// Seeded randomness. Separate named streams keep drawing, naming and the
// simulation from ever influencing each other.

export function hash32(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 16; h = Math.imul(h, 2246822507);
  h ^= h >>> 13; h = Math.imul(h, 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export class Rng { // mulberry32
  constructor(state) { this.state = state >>> 0; }
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n) { return Math.floor(this.next() * n); }
  pick(list) { return list[this.int(list.length)]; }
  range(a, b) { return a + (b - a) * this.next(); }
  noise() { return (this.next() + this.next() + this.next() - 1.5) / 1.5; } // [-1, 1], centre-heavy
}

export const stream = (seed, name) => new Rng(hash32(`${seed}|${name}`));

const MOODS = 'mossy pale quiet amber drowned gilded restless hollow velvet salt ember frosted wandering sunken bright ashen tidal silver feral lunar'.split(' ');
const THINGS = 'tern reef fern shoal lichen marsh heron basin delta cinder kelp otter ridge newt dune sedge lagoon wren moth isle'.split(' ');

// `rng` is supplied by the caller, because a brand-new seed needs real randomness.
export const makeSeed = (rng) => `${rng.pick(MOODS)}-${rng.pick(THINGS)}-${rng.int(90) + 10}`;

export function cleanSeed(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}
