# Lineage: build specification

**How to use this file:** put it in the root of an empty repo and tell Claude Code: "Read lineage-spec.md in full. Build Phase 1 only, then stop and summarise." Continue one phase at a time.

## Instructions to the implementer

- Build only the phase you are asked for. Stop at the end of each phase, list what was done, and list what I should check by hand.
- Numbers marked **[tested]** come from a headless prototype run for 2,400 ticks on 10 seeds. Implement them exactly before changing anything. Numbers marked **[start]** are untested first guesses to tune.
- Test simulation logic with headless Node scripts. Do not run repeated in-browser visual testing loops; I do visual and device testing myself.
- If the `responsive-webapp` skill is available, follow it.
- No placeholder code. If something is simplified or left out, say so.
- If this spec contradicts itself or proves unworkable, say so and propose a fix. Do not silently work around it.

---

## 1. The game

**Pitch:** You are not a creature. You are the planet. Warm it, freeze it, split its continents and drain its seas, and watch a tree of life adapt, branch or die.

**Core loop**
1. Watch life spread, split and compete on a small seeded planet.
2. Spend Influence to change the environment, never the creatures.
3. See the consequences over the next few million years.
4. Discover new species, record them in the Codex, and complete the planet's Commission.

**The rule that defines the game:** the player can never directly edit, move, protect or kill a species. If a feature breaks this rule, leave it out.

**What makes it hard to put down**
- Curiosity: "what will this lineage turn into?"
- Attachment: the player can pin one lineage and follow its descendants.
- Collection: a permanent Codex across all planets.
- Short goals: something should be about to happen at every pause.

**Session:** 600 million years per planet, about 10 minutes at 1× plus pauses. Endless mode is available after the end.

**What it teaches:** natural selection, geographic isolation, niches and competition, trophic levels, adaptive radiation, mass extinction and recovery, convergent evolution, and how life itself changes the atmosphere.

---

## 2. Technical constraints

- Vanilla HTML, CSS and JavaScript (ES modules). No build step, framework, backend, external assets, fonts or CDN.
- Deploys to GitHub Pages from the repo root. All paths relative, so it works under `/repo-name/`.
- ES modules need a local server (`python3 -m http.server`); note this in the README.
- Touch and mouse only, through Pointer Events. No keyboard-only or hover-only feature. Buttons are real `<button>` elements and must still work with keyboard focus.
- Target devices: Galaxy S25 Ultra (portrait first), iPad mini (both orientations), MacBook Air.
- The simulation is deterministic: same seed plus the same player actions at the same ticks gives the same history. Never call `Math.random()` or read the clock in `sim/`.
- Use separate PRNG streams (mulberry32, seeded by hashing the seed with a stream name) for world, simulation, names and visuals, so drawing never affects the simulation.
- Share a planet with `?seed=`. Seeds are short strings, such as `mossy-tern-42`, hashed to 32 bits.

```
index.html
css/style.css
js/main.js            boot, state machine, loop
js/config.js          every tunable number in this spec
js/rng.js
js/sim/world.js       map, climate, productivity
js/sim/life.js        populations, selection, migration, speciation
js/sim/innovations.js
js/sim/actions.js     player interventions
js/sim/events.js      event log entries
js/creature/genome.js
js/creature/draw.js
js/ui/                map, tree, sheets, menu, codex, tutorial
js/storage.js
js/audio.js
tests/sim.test.mjs    headless, run with node
```

---

## 3. World model

### 3.1 Map
- 48 regions: 8 columns × 6 rows, offset hex grid (odd rows shifted right half a cell). Wraps left to right, not top to bottom.
- Elevation: one random value per region, then two smoothing passes: `el = (2*el + sum(neighbours)) / (2 + neighbourCount)`. **[tested]**
- Sea level sits at the 60th percentile of elevation, so about 40% of regions are land. **[tested]**
- Render as an organic map, not visible hexagons: draw each region as a blob with noise-displaced edges and blend neighbours.

### 3.2 Climate **[tested]**
```
lat   = abs(row + 0.5 - 3) / 3                       // 0 equator, 1 pole
T     = globalT + 12 - 34*lat² - (land ? 18*(el - sea)/(maxEl - sea) : 0)
prod  = clamp(1 - abs(T - 22)/45, 0.1, 1) * (land ? 0.9 : 1)
```
`globalT` starts at 15 °C.

### 3.3 Oxygen **[tested]**
Starts at 2%. Each tick, using total producer biomass `P` and total consumer biomass `C`:
```
O2 = clamp(O2 + 0.035*P/4800 - 0.004*C/960 - 0.0011*O2, 0, 35)
```
In tests it settled between 9.7% and 14.5%. Earth's present 21% should be mentioned in the glossary as a comparison.

### 3.4 Time
1 tick = 0.25 million years. 1× speed = 4 ticks per second. Also offer pause, 2× and 4×. Run the simulation on a fixed timestep, separate from rendering. Cap catch-up at 8 ticks per frame.

---

## 4. Life model

A **species** has an id, parent id, guild, birth tick, cosmetic genome and a set of **populations**. A population is one species in one region, with its own biomass `N` and its own genes. Local genes are what make isolation matter, so do not simplify them to one genome per species.

**Guilds:** 0 producer, 1 grazer, 2 hunter.

**Ecological genes, all 0 to 1**

| Gene | Meaning | Trade-off |
|---|---|---|
| `temp` | preferred temperature, 0 = −10 °C, 1 = 40 °C | specialises to a climate |
| `land` | 0 fully aquatic, 1 fully terrestrial | poor in between |
| `size` | body size | costs 0.15, needs oxygen |
| `defence` | armour, spines, toxins | costs 0.25 |
| `mobility` | movement and spread | costs 0.20 |

### 4.1 Per-tick update **[tested]**

Compute step 1 for every population from the same starting state, then apply.

```
// Fit to the place
dT       = (T - (temp*50 - 10)) / 9
habitat  = clamp(0.05 + (isLand ? land : 1 - land), 0, 1)
need     = size * 22
oxygen   = O2 >= need ? 1 : max(0, 1 - (need - O2)/6)
match    = exp(-dT²/2) * habitat * oxygen

// Food. B[g] = total biomass of guild g in this region
K[0] = 100 * prod
K[1] = 0.2 * B[0]
K[2] = 0.3 * B[1]

// Competition within a guild, including the population itself
d²       = squared distance over (size, defence, mobility)
load     = Σ N_other * (0.75 + 0.25*exp(-d² / (2*0.12²)))

// Being eaten (guilds 0 and 1 only)
pred     = min(0.5, 0.35 * B[g+1] / (0.2*B[g])) * (1 - 0.7*defence - 0.2*mobility)

cost     = 0.25*defence + 0.20*mobility + 0.15*size
f        = match*(1 - cost) - pred
N        = N + 0.25*N*clamp(f - load/max(K[g], 0.01), -1, 1)
N        = N * (1 + 0.09*noise())        // noise in [-1,1] = (r+r+r-1.5)/1.5
```
A population dies when `N` falls below 2 (producer), 0.4 (grazer) or 0.05 (hunter). A species with no populations is extinct.

**Selection.** Each tick each population tries a change of `0.03*noise()` to one randomly chosen gene and keeps it only if `f - load/K` improves (exclude its own `N` from `load` here). Then every gene drifts by `0.004*noise()`. Before landfall, `land` cannot exceed 0.3 and does not drift.

**Migration and gene flow.** For each neighbouring region, with chance `0.15 + 0.5*mobility`:
- If the species already lives there, move both gene sets 2.5% towards each other.
- Otherwise, if `N` is over 3× the death threshold and `match` there exceeds 0.25, found a population with `max(2% of N, 1.5 × threshold)`. The parent loses 2%.

### 4.2 New species **[tested]**
Let `room = max(0, 1 - livingSpecies/45)`. Hard limit: 60 living species.

- **By isolation.** Find the connected groups of regions a species occupies. If there has been more than one group for at least 16 consecutive ticks, then with chance `0.05*room` per tick compare each smaller group's average genes with the largest group's. The first group further than 0.10 away (over all five genes) becomes a new species. Reset the counter.
- **By ecological shift.** A species in 4 or more regions has chance `0.005*room` per tick. The colder-adapted half of its populations each give 30% of their biomass to a new species, with one of size, defence or mobility shifted by ±0.15.

`room` represents diversity-dependent diversification: new species form more slowly as niches fill. After a mass extinction it opens again, which produces the recovery burst.

### 4.3 Innovations **[tested]**

| Innovation | Needs | Chance per tick | Effect |
|---|---|---|---|
| Grazing | O2 > 4% | 0.02 | first grazer branches from a random producer |
| Hunting | grazing, O2 > 7% | 0.02 | first hunter branches from a random grazer |
| Landfall | O2 > 9% | 0.01 | unlocks land colonisation |

- A new guild's founders take up to 5 of the parent's regions with `N` 3 (grazer) or 0.6 (hunter) and +0.2 mobility. If a guild dies out while its food survives, it can re-emerge at chance 0.02.
- Colonising land: every 10 ticks after landfall, for each guild with no species whose `land` exceeds 0.6 living on a land region, roll an 8% chance. Grazers need land producers first, and hunters need land grazers. Choose a population of that guild next to a land region within 10 °C of its preference. Its founders form a new species with `land` 0.75, `size` at most 0.3, and `N` 6, 1.2 or 0.3 by guild.

### 4.4 Start
One producer species, in every water region within 6 °C of 20 °C, with `N` 20 and genes: `temp` matched to the region, `land` 0, `size` 0.05, `defence` 0.1, `mobility` 0.2. If fewer than 3 regions qualify, regenerate the map from the next sub-seed.

### 4.5 Expected behaviour (use as the headless test)
With no player input except a −9 °C shock between ticks 1200 and 1300, the prototype gave:

| Measure | Result over 10 seeds |
|---|---|
| Species alive at the end | 44 to 47 |
| Species ever born | 59 to 99 |
| Grazing appears | 52 to 105 My |
| Hunting appears | 185 to 390 My |
| Landfall unlocks | 293 to 548 My |
| Extinctions in the 35 My before the shock | 1.8 on average |
| Extinctions in the 35 My from its start | 9.9 on average |

Tests should assert broad ranges, not exact values: 25 to 60 alive, at least 10 extinctions in total, all guilds evolved, shock extinctions at least 3× the period before (both averaged over 10 seeds), no NaN, and identical results from two runs with the same seed.

**Known trap:** do not iterate over a live species collection while adding to it. New species visited before they have been updated produced NaN values in the prototype. Iterate over a snapshot.

---

## 5. Player actions

Influence starts at 10 and is capped at 30. Earn 1 per 5 My, plus 2 for each species new to the Codex and 5 for an innovation. **[start]**

| Action | Cost | Effect **[start]** |
|---|---|---|
| Warm / Cool | 3 | ±3 °C global, eased over 5 My |
| Raise land | 4 | chosen region rises above sea level, neighbours rise slightly |
| Flood | 4 | chosen region drops below sea level |
| Mountain wall | 5 | blocks migration across one chosen border; decays over 100 My |
| Nutrient bloom | 3 | +40% productivity in a region and its neighbours for 10 My |
| Volcanic age | 8 | −6 °C for 5 My, then +4 °C for 30 My; new land in 2 regions |
| Asteroid | 15 | −12 °C for 5 My, productivity ×0.3 for 3 My; destroys life in the impact region |

- Choosing an action shows a one-line prediction in general terms ("Cold-loving life will spread. Tropical specialists are at risk."), never exact outcomes.
- Regional actions use two steps: tap to highlight a region, then confirm with a full-size button. Tapping picks the nearest region centre, since regions may be under 44 px on a small phone.
- When a region switches between land and water, populations there stay and must survive on their own.
- Nature also acts: about one mild natural event per 80 My, announced 5 My ahead. **[start]**
- Clamp `globalT` to −15 to 40 °C so the game stays recoverable.

**Total extinction:** show the full tree and what caused the collapse, then offer Retry same planet or New planet. Never treat it as an insult; it is a result.

---

## 6. Goals

Each planet offers three **Commissions**; the player picks one. Launch with these 12:

1. Have 40 species alive before 300 My
2. Reach landfall before 300 My
3. Keep one lineage alive for 400 My
4. Recover to 30 species within 60 My of losing at least 8 in 35 My
5. Evolve a hunter on land
6. Evolve two unrelated species with nearly identical genes (convergence)
7. Have life in all 48 regions
8. Raise O2 above 16%
9. Evolve a species with size above 0.8
10. Finish with at least 5 hunters alive
11. Split one species into 5 direct daughter species
12. Reach 35 living species using no more than 5 actions

Before shipping, run each goal on 50 seeds with a simple scripted player and report the success rate. Goals below 5% or above 90% need new thresholds.

**Convergence** = last common ancestor at least 150 My ago, and gene distance under 0.08. Announce it whenever it happens. **[start]**

End-of-planet screen: the finished tree, five key moments, Commission result, new Codex entries and a share link. No overall numeric score in v1.

---

## 7. Creature generator (the main risk, so it comes first)

If the creatures are dull, the game is dull. Phase 1 builds only this.

**Input:** ecological genes, guild and a cosmetic genome. **Output:** a side-view creature drawn on canvas at any size from 24 to 600 px.

**Cosmetic genome:** body plan, segment count, body curve, limb count, limb shape, eye count and position, tail type, crest type, pattern type, pattern scale, hue, second hue, glow. Children inherit it with small mutations, so relatives must look related. Body plan changes in only about 3% of new species.

**Body plans (8):** mat/blob, frond, radial bell, worm, shelled dome, segmented crawler, finned swimmer, limbed walker.

**Function must show in the form**

| Gene | Visible sign |
|---|---|
| `size` high | bulkier, smaller eyes in proportion, thicker limbs |
| `defence` high | plates, spines, warning colours |
| `mobility` high | streamlined, larger fins or longer legs |
| `land` high | legs or roots and matte skin; aquatic forms get fins, fronds, translucency |
| cold-adapted | rounder, shorter limbs, pale or dense texture |
| hot-adapted | slender, long limbs or frills |
| producer / grazer / hunter | leaf-like surfaces / downward mouth, side eyes / forward eyes, jaws |

**Method:** build a spine curve, sweep a radius profile along it for the body, and attach parts at anchor points. Fill with a gradient, clip the pattern to the body, then add rim light. Creatures move by bending the spine with a slow sine wave and swinging the limbs. No image assets.

**Level of detail:** 24 to 40 px is silhouette, main colour and eye only. Cache still sprites in offscreen canvases with a size limit. Animate only creatures shown at 120 px or more.

**Names:** a seeded syllable generator for two-part names. The genus is inherited; it changes when the body plan changes.

---

## 8. Interface

**Art direction:** an illuminated naturalist's atlas at night. Near-black background (#05070A, good on OLED), luminous ink creatures, thin warm-gold rules and labels. Serif display face from system fonts for names, clean sans for data. Avoid neon-dashboard styling.

**States:** `MENU → PLANET_SELECT → PLAYING ⇄ PAUSED → SUMMARY`. The Codex and Settings open from the menu and from pause. Auto-pause on tab hide or blur, and show a real pause screen.

**Phone portrait**
- Top bar: age in My, O2, temperature, Influence.
- Map, across the full width.
- Below it, a live tree of life that grows to the right and can be panned and pinched.
- Bottom bar in thumb reach: Actions, Speed, Pinned lineage, Pause.
- Species card and actions open as bottom sheets that can be dragged closed.

**Tablet:** landscape puts the map left and the tree right, with a species panel sliding over the tree. Portrait uses the phone layout with a permanent species strip.

**Desktop (≥1100 px):** three columns: actions and planet data, map, species detail. The tree runs along the full bottom.

**Tree of life**
- Time runs left to right. Line thickness shows total biomass, colour shows lineage hue, and a small cross marks extinction.
- Hide extinct side branches shorter than 5 My by default, with a toggle.
- Tap a line to open its species; long-press or use the card button to pin it.

**Map layers:** Life (default), Temperature, Productivity, Diversity. Tint must never be the only signal; include a legend with values.

**Species card:** animated creature, name, guild, status, range on a mini-map, five gene bars, parent and daughters, and one generated sentence explaining *why it is the way it is*, taken from its actual genes and region ("Its thick plates cost energy, but three hunters share its range.").

**Event feed:** short toasts for major events only (innovation, mass extinction, convergence, pinned-lineage news). At most one every 3 seconds; everything goes to a scrollable log. For innovations and mass extinctions slow to 0.5× for a moment, and allow this to be turned off.

**Mass extinction** = at least 20% of living species lost within 35 My, from at least 12 species. **[start]**

**Accessibility:** touch targets at least 44 × 44 px, text contrast at least 4.5:1, `prefers-reduced-motion` respected, colour-blind-safe palettes for map layers, safe-area insets, `100dvh` layout.

**Audio:** Web Audio only, off until the first tap, with a mute button. A quiet generative pad whose number of voices follows diversity, plus soft cues for births, extinctions and innovations.

---

## 9. Learning layer

- **Learn by cause:** the first time something happens (isolation, radiation, extinction, convergence), offer a "Why did this happen?" card. Maximum 60 words, using the player's own species as the example.
- **Glossary** in the Codex, unlocked by those cards.
- **"What we simplified" page.** Include at least:
  - Real evolution involves many genes, chance and far more species.
  - Time is compressed: on Earth, life existed for billions of years before animals.
  - Real climate depends on greenhouse gases, sunlight, oceans and ice.
  - Selection here is more efficient than in nature.
  - Evolution has no goal or ladder. Later does not mean better.
- Never write that a species "wanted", "decided" or "tried" to evolve something. Never call species "more evolved".

**Tutorial:** one guided planet, under 3 minutes, played not read. Life spreads; the player raises a barrier; two populations diverge; a new species appears. Can be skipped.

---

## 10. Saving

- `localStorage`, key `lineage.v1`, wrapped in try/catch, with a `schemaVersion`.
- Autosave the current planet every 15 seconds, on pause and on tab hide. Save full simulation state, including PRNG states and living genomes. Store extinct species in compact form.
- Codex: at most 500 full entries (genome, name, seed, dates). When full, ask the player what to release; never delete silently.
- Settings include Export and Import as a JSON file, and Reset with confirmation.

## 11. Performance targets

- The unoptimised prototype averaged about 0.65 ms per tick in Node on a server. Target under 4 ms per tick on the phone.
- 60 fps on the MacBook and iPad, and at least 50 fps on the phone at 4× speed.
- Cap canvas pixel ratio at 2. Redraw the map base only when geography or climate changes. Stop the render loop when paused with nothing animating.

---

## 12. Phases

**Phase 1: Creature lab (go or no-go).** Creature generator plus a gallery page: 24 random creatures, gene sliders, and an "evolve" button showing 5 generations of descendants.
*Pass if:* I can tell guilds apart at 40 px, relatives look related, and I want to keep pressing the button. **Stop here and wait for my decision.**

**Phase 2: Headless simulation.** All of sections 3 and 4 with tests matching 4.5. No interface.

**Phase 3: Watchable planet.** Map, tree, species card, speed control, pause, menu, seeds in the URL. No actions yet.
*Pass if:* it is interesting to watch for 5 minutes without touching anything.

**Phase 4: Playable game.** Actions, Influence, natural events, Commissions, event feed, end screen, saving, Codex.

**Phase 5: Polish.** Tutorial, learning cards, audio, tablet and desktop refinement, accessibility and performance passes, icon and share image, README, GitHub Pages deployment.

**Later, not in this build:** intelligence and tool use, civilisation, spaceflight to a second planet, daily shared planet, flight as an innovation. Do not add hooks or stubs for these.

## 13. Done means

- [ ] Same seed and actions reproduce the same planet
- [ ] Headless tests pass and results are reported
- [ ] Works in portrait and landscape at 360, 768 and 1440 px wide with no page scroll or clipped controls
- [ ] Reloading mid-planet resumes exactly
- [ ] No external requests and no console errors
- [ ] No feature lets the player edit a species directly
- [ ] README covers running locally, deploying, project structure and tuning through `config.js`
