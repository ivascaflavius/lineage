# Lineage

**You are not a creature. You are the planet.**

Warm it, freeze it, split its continents and drain its seas, and watch a tree of life adapt, branch or die.

**[Play it here](https://ivascaflavius.github.io/lineage/)** · [Creature lab](https://ivascaflavius.github.io/lineage/lab.html)

![Lineage](assets/share.png)

Life on a small seeded planet spreads, splits and competes by itself. You spend Influence to change the environment, never the creatures, and see what follows over the next few million years. A planet lasts 600 million years, about ten minutes at normal speed, and then you can keep watching.

- A real simulation: every population has its own genes, and new species come from isolation and niche shifts, not from a script
- Eight ways to change a planet, from a warm spell to an asteroid
- Twelve Commissions to aim for, and a Codex of the species you have met
- Creatures drawn from their genes, so armour, fins and legs mean something
- Every planet can be shared with a link, such as [`?seed=mossy-tern-42`](https://ivascaflavius.github.io/lineage/?seed=mossy-tern-42)
- Works on phone, tablet and desktop, with touch or mouse. No accounts, tracking or external requests
- Works offline once it has loaded, and can be installed from Settings. The menu says when there's a new version

## Run it locally

There is nothing to install or build. ES modules do need a web server, so opening `index.html` directly will not work.

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Local copies skip the offline worker, so you always see your latest edit. Add `?sw` to the address to try it.

## Deploy

Every push to `main` runs the tests, then publishes to GitHub Pages if they pass (`.github/workflows/pages.yml`). Once per repository, set **Settings → Pages → Source** to **GitHub Actions**. All paths are relative, so it also works under any other repository name. If you fork it, change the absolute `og:` addresses in `index.html`.

## Tests

These need Node 20 or later, and no packages.

```sh
npm test        # simulation, saving, tutorial, texts, Back, and what gets published
npm run goals   # success rate of each Commission over 50 seeds (about 7 minutes)
```

## Tuning

Every number that shapes the game is in [`js/config.js`](js/config.js). Values marked `tested` come from the prototype described in the [specification](spec/lineage-spec.md): run `npm test` after changing them. After changing `GOALS`, `ACTIONS` or `INFLUENCE`, run `npm run goals`.

| Commission | Scripted player | No actions |
|---|---|---|
| 40 species alive before 300 My | 36% | 30% |
| Landfall before 300 My | 52% | 14% |
| One hunter species alive for 350 My | 84% | 66% |
| Recover to 30 species after losing 8 | 82% | 0% |
| A hunter on land | 90% | 82% |
| Convergence | 72% | 72% |
| Life in all 48 regions | 74% | 0% |
| Oxygen above 16% | 8% | 0% |
| A species with size above 0.45 | 28% | 18% |
| Finish with 5 hunters | 28% | 16% |
| 8 direct daughter species | 20% | 20% |
| 35 species before 250 My, at most 5 actions | 36% | 36% |

## Project structure

```
index.html            the game
lab.html              the creature lab
css/style.css         all styles and the four layouts
js/main.js            boot, state machine, main loop, autosave
js/config.js          every tunable number
js/rng.js             seeded random streams and planet names
js/game.js            one planet in play: Influence, Commission, pin, Codex finds
js/goals.js           the twelve Commissions
js/learn.js           all explanatory text
js/storage.js         localStorage, export and import
js/audio.js           generative sound
js/sim/               the simulation: no drawing, clock or Math.random
js/creature/          cosmetic genomes, names and drawing
js/ui/                map, tree, sheets, menus, Codex, tutorial
tests/                headless tests
spec/                 the design specification
```

The same seed and the same actions at the same ticks always give the same planet. Randomness is split into separate streams for the world, simulation, natural events, names and looks, so drawing can never affect history.

## Where it differs from the specification

- **Commission thresholds.** Five were below 5% or above 90% in the 50-seed test, so they changed, as the specification asks. Size 0.8 became 0.45, five daughters became eight, a light touch gained a deadline, "one lineage for 400 My" became one hunter species for 350 My, and convergence got a stricter rule.
- **Convergence** also requires both lineages to have changed a lot since they parted. Without that rule it fired 20 to 60 times per planet.
- **Mountain wall.** One border is rarely the only bridge between two groups (about 14% of borders divide any species), so the confirm bar says whether the chosen border would divide anything.
- **Body plans** change at every new way of life (grazing, hunting, landfall) as well as in 3% of other new species. Otherwise the first grazer could be a frond.
- **The Codex** records a living species when you open its card. That is what earns the 2 Influence.

## Licence

[GPL-3.0](LICENSE). You may play, study, change and share it. Versions you distribute must stay open under the same licence.
