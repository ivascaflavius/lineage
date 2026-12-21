// All explanatory writing: event text, "why" cards, glossary, predictions.
// House rule: species never want, decide or try. Nothing is "more evolved".
import { TICK_MY, my } from './config.js';
import { MAP_ROWS, rowOf } from './sim/world.js';
import { DEFENCE, LAND, MOBILITY, SIZE, TEMP, matchParts, prefersT } from './sim/life.js';
import { GUILDS } from './creature/genome.js';
import { genesOf } from './game.js';

export const ageText = (tick) => `${(tick * TICK_MY).toFixed(tick * TICK_MY < 100 ? 1 : 0)} My`;
export const spanText = (ticks) => `${Math.round(ticks * TICK_MY)} My`;
export const guildName = (s) => GUILDS[s.guild];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function placeName(sim, r) {
  const T = sim.world.T[r], land = sim.world.isLand(r);
  const warmth = T < -5 ? 'frozen' : T < 6 ? 'cold' : T < 18 ? 'cool' : T < 29 ? 'warm' : 'hot';
  const row = rowOf(r), band = row === 0 || row === MAP_ROWS - 1 ? 'polar' : row === 1 || row === MAP_ROWS - 2 ? 'middle-latitude' : 'equatorial';
  return `${warmth} ${band} ${land ? 'land' : 'sea'}`;
}

export const CAUSES = {
  cold: 'the climate became too cold for it', heat: 'the climate became too hot for it',
  stranded: 'its sea became land', drowned: 'its land was flooded', oxygen: 'there was too little oxygen for its body size',
  hunted: 'it was eaten faster than it could regrow', hunger: 'its food ran short', crowded: 'rivals outcompeted it for the same resources', impact: 'the asteroid struck its last home',
};

export const ACTION_INFO = {
  warm: { name: 'Warm', hint: 'Heat-loving life will spread towards the poles. Cold specialists are at risk.' },
  cool: { name: 'Cool', hint: 'Cold-loving life will spread. Tropical specialists are at risk.' },
  raise: { name: 'Raise land', hint: 'New land divides the sea. Swimmers caught here will struggle.' },
  flood: { name: 'Flood', hint: 'New sea joins separate waters. Land life here will struggle.' },
  wall: { name: 'Mountain wall', hint: 'Nothing crosses this border. Divided populations drift apart.' },
  bloom: { name: 'Nutrient bloom', hint: 'More food for producers, then for everything that eats them.' },
  volcano: { name: 'Volcanic age', hint: 'A sharp chill, then a long warm spell, and new islands. Many species are at risk.' },
  asteroid: { name: 'Asteroid', hint: 'Darkness, cold and hunger everywhere. Survivors inherit an emptier world.' },
};

const NATURE_TEXT = {
  chill: ['A cool spell', 'Temperatures drop a little for 10 My.'], thaw: ['A warm spell', 'Temperatures rise a little for 10 My.'],
  upwelling: ['An upwelling', 'Nutrients rise from the deep and feed one part of the planet.'],
  drought: ['A lean time', 'One part of the planet becomes less productive for 10 My.'], island: ['A new island', 'A volcano breaks the surface of the sea.'],
};
const INNOVATION_TEXT = {
  grazing: ['Grazing appears', 'has begun to eat other life. Producers now have a reason to be armoured.'],
  hunting: ['Hunting appears', 'eats grazers. The food web has a third level.'],
};

// {title, text, major, card} for the feed. `major` events may become toasts.
export function describe(sim, e) {
  const s = e.id !== null && e.id !== undefined ? sim.species[e.id] : null, name = s?.name;
  switch (e.type) {
    case 'start': return { title: 'Life begins', text: `${name} spreads through the warm sea.`, major: true };
    case 'birth': {
      const from = s.parent !== null ? sim.species[s.parent].name : '';
      const how = { isolation: `split from ${from} after living apart`, shift: `branched from ${from} into a different way of life`, landing: `descends from ${from} and lives on land` }[e.how] || `branched from ${from}`;
      return { title: `New species: ${name}`, text: `This ${guildName(s)} ${how}.`, card: { isolation: 'isolation', shift: 'niche' }[e.how] };
    }
    case 'extinct': return { title: `${name} is extinct`, text: `After ${spanText(s.death - s.birth)}, ${CAUSES[e.cause]}.`, card: 'extinction' };
    case 'innovation': return e.key === 'landfall'
      ? { title: 'Landfall is possible', text: 'With enough oxygen in the air, life can now settle on land.', major: true, card: 'landfall' }
      : { title: INNOVATION_TEXT[e.key][0], text: `${name} ${INNOVATION_TEXT[e.key][1]}`, major: true, card: e.key };
    case 'return': return { title: `${e.key === 'grazing' ? 'Grazing' : 'Hunting'} returns`, text: `${name} fills a role that had been empty.`, major: true };
    case 'landing': return { title: `${['Producers', 'Grazers', 'Hunters'][e.guild]} reach land`, text: `${name} is the first of its kind ashore.`, major: true };
    case 'mass': return { title: 'Mass extinction', text: `${e.lost} species lost within 35 My, out of ${e.before}.`, major: true, card: 'mass' };
    case 'radiation': return { title: 'A burst of new species', text: `${e.births} species appeared within 15 My.`, major: true, card: 'radiation' };
    case 'convergence': return { title: 'Convergence', text: `${name} and ${sim.species[e.other].name} parted ${spanText(e.t - e.parted)} earlier, yet their genes now nearly match.`, major: true, card: 'convergence' };
    case 'omen': return { title: `Soon: ${NATURE_TEXT[e.kind][0].toLowerCase()}`, text: 'Expected in about 5 My.', major: true };
    case 'nature': return { title: NATURE_TEXT[e.kind][0], text: NATURE_TEXT[e.kind][1], major: true };
    case 'action': return { title: `You: ${ACTION_INFO[e.action].name}`, text: e.a !== null ? `In the ${placeName(sim, e.a)}.` : 'Across the whole planet.' };
    case 'goal': return e.won ? { title: 'Commission complete', text: 'The planet has done what was asked.', major: true } : { title: 'Commission missed', text: 'It can no longer be met on this planet. Life goes on.', major: true };
    case 'empty': return { title: 'The planet is silent', text: 'No living species remain.', major: true };
    default: return { title: e.type, text: '' };
  }
}

// --- "Why did this happen?" cards. At most 60 words each, checked by a test.
export const CARDS = {
  isolation: { term: 'Geographic isolation', text: (sim, e) => { const s = sim.species[e.id], p = sim.species[s.parent]; return `${s.name} and ${p.name} were one species. A barrier kept two groups apart, so their genes stopped mixing. Different places favoured different traits, and small random changes added up. In time they were too different to count as one species.`; } },
  niche: { term: 'Niche', text: (sim, e) => { const s = sim.species[e.id], p = sim.species[s.parent]; return `${s.name} lives beside ${p.name} but differs in size, defence or movement. Species that live in the same way compete hardest. Living a little differently means sharing less, so both can last. Biologists call each way of living a niche.`; } },
  extinction: { term: 'Extinction', text: (sim, e) => { const s = sim.species[e.id]; return `${s.name} died out because ${CAUSES[s.cause]}. Selection only works with the variation that exists right now. When conditions change faster than a population can shift, it shrinks and may vanish. Nearly every species that has lived on Earth is extinct.`; } },
  mass: { term: 'Mass extinction', text: (sim, e) => `${e.lost} species vanished in a short time, far above the usual rate. Specialists with small ranges are hit hardest, and losing producers starves those above them. Survivors are often the widespread or the lucky, not the "best". Watch what fills the empty niches.` },
  radiation: { term: 'Adaptive radiation', text: (sim, e) => `${sim.species[e.id].name} is one of ${e.births} species to appear within 15 million years. Many niches are open, so new species meet few rivals and more of them last. This is an adaptive radiation. It slows down as the niches fill. Mammals did this on Earth after the dinosaurs.` },
  convergence: { term: 'Convergent evolution', text: (sim, e) => `${sim.species[e.id].name} and ${sim.species[e.other].name} are distant relatives with nearly the same genes. Similar conditions favoured similar traits in both, separately. On Earth, dolphins and ichthyosaurs came to share a body shape this way. Likeness alone does not prove close kinship.` },
  grazing: { term: 'Trophic level', text: (sim, e) => `${sim.species[e.id].name} lives by eating producers. Only about a fifth of the producers' mass can be supported here at this level, because energy is lost at each step. Being eaten also changes the producers: armour costs energy, but now it can pay for itself.` },
  hunting: { term: 'Food web', text: (sim, e) => `${sim.species[e.id].name} eats grazers. Hunters are always few, because they live on what is left after two steps of energy loss. They still shape everything below: fewer grazers can mean more producers. Pull one thread of a food web and the others move.` },
  landfall: { term: 'Oxygen and life', text: (sim) => `Producers have raised oxygen to ${sim.o2.toFixed(1)}%. Life itself changed the air. On Earth, oxygen also formed the ozone layer, which shields land from harsh sunlight. The shore is now open to species that can live in both worlds for a while.` },
};

// The glossary opens term by term, as the cards are seen.
export const GLOSSARY = {
  'Geographic isolation': 'Populations of one species separated by a barrier, so that their genes no longer mix. Given time, they may become separate species.',
  Niche: 'The way a species lives: where it is found, what it eats, and how it avoids being eaten. Two species rarely share one niche for long.',
  Extinction: 'The death of the last member of a species. A steady trickle is normal.',
  'Mass extinction': 'A short period in which far more species vanish than usual. Earth has had five large ones.',
  'Adaptive radiation': 'One lineage branching quickly into many species, each living in a different way. It often follows a mass extinction or the settling of new places.',
  'Convergent evolution': 'Distant relatives coming to resemble each other because similar conditions favoured similar traits.',
  'Trophic level': 'A step in a food chain: producers, then grazers, then hunters. Each step holds much less living mass than the one below.',
  'Food web': 'All the feeding links between species in one place.',
  'Oxygen and life': 'Oxygen made by producers builds up in the air. This planet starts at 2%. Earth has 21% today. Large bodies need more of it.',
  'Natural selection': 'Individuals vary. Those whose traits suit the place leave more offspring, so those traits become more common. No plan is involved.',
};
export const OPEN_TERMS = ['Natural selection'];

export const SIMPLIFIED = [
  ['Genes', 'Here a population has five ecological genes. Real organisms have thousands, and most traits depend on many of them, on chance and on surroundings.'],
  ['Number of species', 'This planet holds a few dozen species. Earth holds millions.'],
  ['Time', 'Everything is compressed. On Earth, life existed for billions of years before there were animals.'],
  ['Climate', 'You turn temperature up and down directly. Real climate depends on greenhouse gases, sunlight, oceans and ice, all affecting one another.'],
  ['Selection', 'Selection here is far more efficient than in nature, where many useful changes are lost by chance and many harmful ones persist.'],
  ['Food', 'Real food webs are tangled. Many species eat at several levels, and decomposers, missing here, recycle almost everything.'],
  ['Direction', 'Evolution has no goal and no ladder. Later does not mean better. Bacteria are as modern as we are.'],
];

// One sentence on why a species is the way it is, from its real genes and range.
export function whySentence(sim, s) {
  const g = genesOf(s);
  if (s.death !== null) return `It lasted ${spanText(s.death - s.birth)}, until ${CAUSES[s.cause]}.`;
  const here = new Set(s.pops.map((p) => p.r));
  const eaters = s.guild < 2 ? sim.living.filter((o) => o.guild === s.guild + 1 && o.pops.some((p) => here.has(p.r))) : [];
  const rivals = sim.living.filter((o) => o !== s && o.guild === s.guild && o.pops.some((p) => here.has(p.r)));
  const T = s.pops.reduce((t, p) => t + sim.world.T[p.r], 0) / s.pops.length, gap = T - prefersT(g);
  const who = eaters.length ? plural(eaters.length, GUILDS[s.guild + 1]) : '';
  const fits = s.pops.reduce((t, p) => t + matchParts(sim.world, sim.o2, g, p.r).climate, 0) / s.pops.length;
  if (g[DEFENCE] > 0.4 && who) return `Its thick plates cost energy, but ${who} ${eaters.length === 1 ? 'shares' : 'share'} its range.`;
  if (g[DEFENCE] > 0.4) return 'Its plates cost energy and nothing hunts it now. Lighter offspring would do better here.';
  if (fits < 0.6) return `Its surroundings average ${T.toFixed(0)} °C, ${Math.abs(gap).toFixed(0)} °C ${gap > 0 ? 'warmer' : 'colder'} than suits it, so every generation is a struggle.`;
  if (g[MOBILITY] > 0.45) return `Moving costs it energy, but ${s.guild === 2 ? 'its prey is thinly spread' : who ? `it escapes some of the ${who} in its range` : 'its young reach new regions before others do'}.`;
  if (g[SIZE] > 0.3) return `Its large body needs oxygen above ${(g[SIZE] * 22).toFixed(0)}%, and sets it apart from ${plural(rivals.length, 'smaller rival')}.`;
  if (g[LAND] > 0.6) return 'It keeps water in and holds itself up on land, where few others compete with it.';
  if (g[DEFENCE] < 0.12 && !who) return 'Nothing in its range eats it, so armour would only waste energy.';
  if (who) return `It has little armour, although ${who} ${eaters.length === 1 ? 'shares' : 'share'} its range. It lasts by regrowing quickly.`;
  if (g[TEMP] < 0.35) return `It suits water near ${prefersT(g).toFixed(0)} °C, too cold for most of its ${plural(rivals.length, 'rival')}.`;
  return `It suits places near ${prefersT(g).toFixed(0)} °C and shares them with ${plural(rivals.length, 'rival')}.`;
}

// Five moments for the end screen: the rarest kinds first, then in time order.
export function keyMoments(sim) {
  const rank = { mass: 0, innovation: 1, empty: 1, landing: 2, convergence: 3, goal: 3, radiation: 4, return: 5, nature: 7, start: 8 };
  return sim.log.filter((e) => e.type in rank && !(e.type === 'goal' && !e.won)).map((e, i) => ({ e, i }))
    .sort((a, b) => rank[a.e.type] - rank[b.e.type] || a.i - b.i).slice(0, 5).sort((a, b) => a.i - b.i).map(({ e }) => ({ t: e.t, ...describe(sim, e) }));
}

// What ended a planet, in one sentence.
export function collapseText(sim) {
  const recent = sim.species.filter((s) => s.death !== null && s.death > sim.tick - my(35)), tally = {};
  for (const s of recent) tally[s.cause] = (tally[s.cause] || 0) + 1;
  const [cause] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0] || ['crowded'];
  const last = [...sim.log].reverse().find((e) => (e.type === 'action' || e.type === 'nature') && e.t > sim.tick - my(35));
  const main = { cold: 'The planet became too cold for the life it had.', heat: 'The planet became too hot for the life it had.', hunger: 'Food ran out from the bottom of the web upwards.', oxygen: 'Oxygen fell below what these bodies needed.', stranded: 'The seas became land under their inhabitants.', drowned: 'The land was drowned under its inhabitants.', hunted: 'The food web collapsed.', crowded: 'Too little was left to live on.', impact: 'The impact struck the last refuge.' }[cause];
  const before = last ? ` The last big change before it was ${last.type === 'action' ? `yours: ${ACTION_INFO[last.action].name.toLowerCase()}` : `natural: ${NATURE_TEXT[last.kind][0].toLowerCase()}`}, ${spanText(sim.tick - last.t)} earlier.` : '';
  return `${main} ${plural(recent.length, 'species', 'species')} vanished in the final 35 My.${before}`;
}

