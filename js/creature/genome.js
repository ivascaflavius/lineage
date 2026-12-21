// Cosmetic genomes and names. Nothing here affects the simulation, and every
// result depends only on the planet seed, the species id and its parent.
import { COSMETIC } from '../config.js';
import { stream } from '../rng.js';

export const PLANS = ['mat', 'frond', 'bell', 'worm', 'dome', 'crawler', 'swimmer', 'walker'];
export const GUILDS = ['producer', 'grazer', 'hunter'];

// Continuous traits, all 0 to 1.
export const TRAITS = ['seg', 'curve', 'limbs', 'limbShape', 'eyes', 'eyePos', 'tail', 'crest', 'pattern', 'patScale', 'hue', 'hue2', 'glow'];

const SEA_PLANS = [[0, 1, 2, 4], [0, 2, 3, 4, 5, 6], [2, 3, 5, 6]];
const LAND_PLANS = [[0, 1, 4], [3, 4, 5, 7], [3, 5, 7]];
export const plansFor = (guild, land) => (land > 0.5 ? LAND_PLANS : SEA_PLANS)[guild];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function randomCosmetic(rng, guild, land) {
  const cos = { plan: rng.pick(plansFor(guild, land)) };
  for (const t of TRAITS) cos[t] = round(rng.next());
  return cos;
}

const round = (v) => Math.round(v * 1000) / 1000;

// Children look like their parent. The body plan changes rarely, except when a
// lineage takes up a new way of life that the old plan cannot express.
export function inheritCosmetic(parent, rng, guild, land) {
  const cos = { plan: parent.plan };
  const allowed = plansFor(guild, land);
  const roll = rng.next();
  const other = allowed.filter((p) => p !== parent.plan);
  const pick = rng.pick(other);
  if (!allowed.includes(parent.plan) || roll < COSMETIC.planChange) cos.plan = pick;
  for (const t of TRAITS) {
    const jump = rng.next() < 0.06 ? 3.5 : 1; // now and then, a striking mutant
    cos[t] = round(t === 'hue' ? clamp01(parent.hue + COSMETIC.hueStep * 2 * rng.noise())
      : clamp01(parent[t] + COSMETIC.step * 2 * jump * rng.noise()));
  }
  return cos;
}

const ONSET = ['b', 'c', 'd', 'f', 'g', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'br', 'ch', 'cr', 'dr', 'gl', 'ph', 'pl', 'pt', 'th', 'tr', 'x', 'qu', ''];
const VOWEL = ['a', 'e', 'i', 'o', 'u', 'a', 'e', 'o', 'ae', 'y', 'io'];
const MID = ['l', 'r', 'n', 'm', 's', 'th', 'nd', 'll', 'pt', 'x', 'st', 'c', 'ph', 'v', 'rn'];
const GENUS_END = ['us', 'a', 'ia', 'is', 'on', 'ops', 'ella', 'ura', 'odon', 'yx', 'era', 'ium'];
const EPITHET_END = ['ensis', 'ata', 'ina', 'osa', 'ula', 'ica', 'ens', 'alis', 'ifera', 'aris', 'oides', 'ella'];

function stem(rng, parts) {
  let s = '';
  for (let i = 0; i < parts; i++) s += (i ? rng.pick(MID) : rng.pick(ONSET)) + rng.pick(VOWEL);
  return s + rng.pick(MID);
}
const capital = (s) => s[0].toUpperCase() + s.slice(1);

export function makeName(rng, parentName, keepGenus) {
  const genus = capital(stem(rng, 1 + rng.int(2)) + rng.pick(GENUS_END));
  const epithet = stem(rng, 1 + rng.int(2)) + rng.pick(EPITHET_END);
  return `${parentName && keepGenus ? parentName.split(' ')[0] : genus} ${epithet}`;
}

// The founder of a planet, and every species after it.
export function founderLook(seed, id, guild, land) {
  const cosmetic = randomCosmetic(stream(seed, `visuals-${id}`), guild, land);
  return { cosmetic, name: makeName(stream(seed, `names-${id}`)) };
}
export function childLook(seed, id, guild, land, parent) {
  const cosmetic = inheritCosmetic(parent.cosmetic, stream(seed, `visuals-${id}`), guild, land);
  return { cosmetic, name: makeName(stream(seed, `names-${id}`), parent.name, cosmetic.plan === parent.cosmetic.plan) };
}
