// Every tunable number in the game lives here.
// "tested" values come from the prototype in spec/lineage-spec.md: change them
// only together with `npm test`. Everything else is a first guess to tune.

export const TICK_MY = 0.25; // million years per tick
export const my = (millionYears) => Math.round(millionYears / TICK_MY); // My -> ticks

export const TIME = {
  ticksPerSecond: 4, // at 1x
  speeds: [1, 2, 4],
  maxTicksPerFrame: 8,
  endTick: my(600),
  slowMoFactor: 0.5,
  slowMoSeconds: 3,
};

export const MAP = {
  cols: 8,
  rows: 6,
  smoothingPasses: 2, // tested
  seaPercentile: 0.6, // tested
};

export const CLIMATE = {
  startT: 15, // tested
  minT: -15,
  maxT: 40,
  base: 12, // tested
  latDrop: 34, // tested
  heightDrop: 18, // tested
  prodBestT: 22, // tested
  prodRange: 45, // tested
  prodMin: 0.1, // tested
  landProd: 0.9, // tested
};

export const OXYGEN = {
  start: 2, // tested
  gain: 0.035, // tested
  producerScale: 4800, // tested
  loss: 0.004, // tested
  consumerScale: 960, // tested
  decay: 0.0011, // tested
  max: 35, // tested
};

export const LIFE = { // all tested
  tempTolerance: 9,
  habitatFloor: 0.05,
  oxygenNeed: 22,
  oxygenSlack: 6,
  capProducer: 100,
  capGrazer: 0.2,
  capHunter: 0.3,
  loadBase: 0.75,
  loadNiche: 0.25,
  nicheWidth: 0.12,
  predMax: 0.5,
  predRate: 0.35,
  predDefence: 0.7,
  predMobility: 0.2,
  costDefence: 0.25,
  costMobility: 0.2,
  costSize: 0.15,
  growth: 0.25,
  noise: 0.09,
  threshold: [2, 0.4, 0.05],
  mutation: 0.03,
  drift: 0.004,
  landCapBeforeLandfall: 0.3,
  moveBase: 0.15,
  moveMobility: 0.5,
  geneFlow: 0.025,
  foundAt: 3,
  foundMatch: 0.25,
  foundShare: 0.02,
  foundMin: 1.5,
};

export const SPECIATION = { // all tested
  roomAt: 45,
  hardLimit: 60,
  splitTicks: 16,
  splitChance: 0.05,
  splitDistance: 0.1,
  shiftChance: 0.005,
  shiftRegions: 4,
  shiftShare: 0.3,
  shiftSize: 0.15,
};

export const INNOVATION = { // all tested
  grazing: { o2: 4, chance: 0.02 },
  hunting: { o2: 7, chance: 0.02 },
  landfall: { o2: 9, chance: 0.01 },
  founderRegions: 5,
  founderN: [0, 3, 0.6],
  founderMobility: 0.2,
  landEvery: 10,
  landChance: 0.08,
  landTempRange: 10,
  landGene: 0.75,
  landMaxSize: 0.3,
  landN: [6, 1.2, 0.3],
  landLivingGene: 0.6,
};

export const START = { // all tested
  bestT: 20, rangeT: 6, n: 20, minRegions: 3,
  size: 0.05, defence: 0.1, mobility: 0.2,
};

export const INFLUENCE = {
  start: 10, cap: 30, everyTicks: my(5), newSpecies: 2, innovation: 5,
};

export const ACTIONS = {
  warm: { cost: 3, delta: 3, ease: my(5) },
  cool: { cost: 3, delta: -3, ease: my(5) },
  raise: { cost: 4, height: 0.35, neighbour: 0.12 },
  flood: { cost: 4, depth: 0.35 },
  wall: { cost: 5, ticks: my(100) },
  bloom: { cost: 3, factor: 1.4, ticks: my(10) },
  volcano: { cost: 8, cold: -6, coldTicks: my(5), warm: 4, warmTicks: my(30), islands: 2 },
  asteroid: { cost: 15, cold: -12, coldTicks: my(5), dim: 0.3, dimTicks: my(3) },
};

export const NATURE = {
  every: my(80), jitter: 0.4, warnTicks: my(5), firstAfter: my(60),
  spellDelta: 2, spellTicks: my(10), bloomTicks: my(10), bloomFactor: 1.3, droughtFactor: 0.75,
};

export const MASS_EXTINCTION = { share: 0.2, window: my(35), minLiving: 12 };

// `moved`: both lineages must also have travelled this far from their split, or
// close cousins that never changed would count (20 to 60 false alarms a planet).
export const CONVERGENCE = { apart: my(150), distance: 0.08, moved: 0.6, checkEvery: my(5) };

export const RADIATION = { births: 6, window: my(15), quiet: my(100) };

// Thresholds checked with `npm run goals` (50 seeds, scripted player).
export const GOALS = {
  choices: 3,
  living40: { count: 40, by: my(300) },
  landfall: { by: my(300) },
  oldHunter: { ticks: my(350) },
  recovery: { lost: 8, window: my(35), count: 30, within: my(60) },
  regions: { count: 48 },
  oxygen: { level: 16 },
  giant: { size: 0.45 },
  hunters: { count: 5 },
  daughters: { count: 8 },
  lightTouch: { count: 35, actions: 5, by: my(250) },
};

export const TREE = { sampleEvery: 8, hideShorterThan: my(5) };

export const SAVE = {
  key: 'lineage.v1', schemaVersion: 1, autosaveSeconds: 15, codexMax: 500,
};

export const RENDER = {
  maxPixelRatio: 2,
  spriteCache: 400,
  smallCreature: 44, // px: silhouette, main colour and eye only
  animateFrom: 120, // px
  toastEvery: 3, // seconds
};

export const COSMETIC = { planChange: 0.03, step: 0.1, hueStep: 0.07 };
