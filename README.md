# Foxhole Community Data

A community-maintained, open dataset of [Foxhole](https://store.steampowered.com/app/505460/Foxhole/)
items and their real production recipes — what each item is, what
category it belongs to, and exactly what it costs to build. One JSON file
per item, in [`items/`](./items), designed to be easy to review, diff,
and edit in a pull request.

This dataset powers [FoxUtils](https://foxutils.app), a logistics
planner for Foxhole regiments, but it isn't tied to that project — anyone
building Foxhole tools is welcome to use it or contribute to it.

## Status

423 items tracked. Most have real, verified recipe data; a handful are
still missing it entirely (`needsContribution: true` — see
[Contributing](#contributing)). Run this to see the current list:

```bash
grep -l '"needsContribution": true' items/*.json
```

## Schema

Each file in `items/` is named `<codeName>.json` and looks like this:

```json
{
  "codeName": "Harvester",
  "displayName": "BMS - Scrap Hauler",
  "category": "Vehicles",
  "quantityPerCrate": 1,
  "isRawResource": false,
  "ingredients": [
    { "codeName": "FacilityMaterials2", "quantity": 90 },
    { "codeName": "FacilityMaterials7", "quantity": 25 }
  ],
  "source": "wiki",
  "wikiTitle": "BMS - Scrap Hauler",
  "wikiConfidence": "exact"
}
```

| Field | Meaning |
|---|---|
| `codeName` | The item's internal Foxhole codename - matches the filename, and is how other items reference this one in their own `ingredients`. |
| `displayName` | The real in-game name. |
| `category` | One of the game's own item categories (`Vehicles`, `Shippables`, `Resources`, `Heavy Weapons`, etc.). |
| `quantityPerCrate` | How many real in-game units come out of one crate of this item. |
| `isRawResource` | `true` for a true raw/field-gathered resource or a world-spawned salvage item with no real production chain (its own `ingredients` is then self-referential - see `Metal`/`Wreckage`). `false` for anything actually crafted. |
| `ingredients` | `[{codeName, quantity}]` - what it costs to produce ONE CRATE of this item (not one unit). `quantity` refers to real in-game units of that ingredient, not crates of it. `null` when unknown. |
| `source` | Where this recipe came from - `game-data` (Foxhole's own data files, the most authoritative), `wiki` (scraped from a real foxhole.wiki.gg production-cost table), `inferred` (a world-spawned item with no real recipe, see `isRawResource`), or `missing` (nobody's filled this in yet). |
| `wikiTitle` / `wikiConfidence` | Only set when `source: "wiki"` - which wiki page this came from, and whether the title match was `exact` or a fuzzy `search` fallback worth double-checking. |
| `mpfEligible` | Only present (`true`) on items that can also be built at a Mass Production Factory - see [Production Sites](#production-sites-factory-vs-mpf) below. Absent (not `false`) everywhere else. |
| `productionSite` | `Vehicles`/`Aircraft Parts` items only - which real structure builds this (`Garage`, `Small Assembly Station`, `Large Assembly Station`, `Shipyard`, `Dry Dock`, or `Aircraft Maintenance Factory`; these categories never build at a plain Factory). Absent on other categories, and on a handful of Vehicles too niche to have gotten dedicated tracking yet. |
| `techId` | Only present on items gated behind a faction Technology-tree research unlock (not available from war start) - see [Technology Locks](#technology-locks) below. Absent on everything available by default. |
| `needsContribution` | Only present (`true`) on items still missing real data - see below. |
| `notes` | Normally paired with `needsContribution: true`, explaining what's missing. Occasionally present on an otherwise-resolved item too, to flag a real nuance worth knowing before using the data as-is (e.g. `RelicAPC`'s cost is a husk-reconstruction price, not an initial build cost). |

See [`schema.json`](./schema.json) for the formal JSON Schema (PRs are
validated against it automatically).

## Production Sites: Factory vs. MPF

`ingredients`/`quantityPerCrate` are always the **Factory** rate. Foxhole
has a second production site, the Mass Production Factory (MPF), which
most Small/Heavy Weapons, Utility, Uniforms, Heavy Ammunition, and
Medical items can also be built at, for a bulk discount that grows with
order size (minimum order: 3 crates). `mpfEligible: true` marks which
items support this - there's no separate curve/number to fill in, since
the discount is a fixed formula applied to the item's existing
`ingredients`, not per-item data:

```
multiplier by crate index (1-indexed): 0.9, 0.8, 0.7, 0.6, 0.5, 0.5, 0.5, ...
total(N crates) = sum of floor(multiplier × factoryAmount) for crate 1..min(N,5)
                   + floor(0.5 × factoryAmount) × max(0, N - 5)
```

Verified against the game's own wiki (foxhole.wiki.gg's Production
tables are template-generated from this exact formula, not hand-authored
per item, so it's identical for every MPF-eligible item - no per-item
scraping or curve data needed). `mpfEligible` itself is sourced from the
wiki's Cargo data (`IsMPFable`) via `scripts/fetch-mpf-eligibility.js` -
don't hand-set it in a PR; if an item's MPF-eligibility looks wrong,
that's a wiki data question, re-run the fetch script instead.

**Build time** works the same way. `factoryTimeSeconds` is real per-item
data (the wiki's Cargo table has an actual `ProductionTime` field per
item, not a formula) sourced via `scripts/fetch-production-times.js` -
same don't-hand-set rule. MPF's own build time is *not* a second field:
cross-checked three real items (`.44 Mag`, `14.5mm`, `120mm`) against the
wiki's own rendered MPF tables and confirmed MPF's base time is exactly
**10x** the Factory time for the same item, every time - store one number,
derive the other. MPF then speeds up further with queue depth:

```
speedMultiplier(N) = (N + 1) / 2      // N = orders already queued in that
                                       // category slot, including this one
mpfSeconds(N) = factoryTimeSeconds × 10 / speedMultiplier(N)
```

25 orders queued = 13x faster than MPF's own base rate. Real per-order
bounds: 3–9 crates per order (5 for Vehicles/Structures), up to 25 orders
queued per category. Implemented in FoxUtils' `public/bom-engine.js`.

## Production Sites: Vehicles and Aircraft Parts

Unlike weapons/uniforms/etc., Vehicles and Aircraft Parts never build at
a plain Factory - each real item is built at one specific structure
(`productionSite`): a ground vehicle at a `Garage`, most BMS-style
logistics vehicles at a `Small Assembly Station`, heavier ones at a
`Large Assembly Station`, real ships at a `Shipyard` or `Dry Dock`, and
Aircraft Parts at an `Aircraft Maintenance Factory`. Sourced from the
same Cargo data as `mpfEligible`, via
`scripts/fetch-vehicle-production-sites.js` - don't hand-set it; a small
number of Vehicles (world-found items, or ones from a Source too niche to
be worth its own tracked category, like Aircraft Hangar/Home Base/Base
Ship/Beach/Crane Railway Track) intentionally have no `productionSite` at
all.

## Technology Locks

Some items aren't available the instant a war starts - a faction has to
research them first, via the in-game [Technology](https://foxhole.wiki.gg/wiki/Technology)
tree (faction-wide, not per-regiment, and reset at the start of every
war, though a war can start with some things already pre-unlocked).
`techId` marks which items are gated this way - present (a real wiki
tech-unlock id, e.g. `"UnlockBinoculars"`) only when the item requires
research; absent for anything available by default (e.g. Blood Plasma).

Sourced from the wiki's own Cargo data (`vehicles`/`itemdata` tables'
`TechID` field) via `scripts/fetch-tech-locks.js` - don't hand-set it.
Deliberately *not* sourced from each page's rendered "Research" infobox
row: that row is filled in by hand per-page and is missing on plenty of
items that are genuinely gated (e.g. BMS Mineseeker's own wiki page has
no Research row at all), so scraping it as text would silently miss
real locks. `TechID` is the underlying structured field that row is
generated from when someone remembers to fill it in - querying it
directly catches every gated item, not just the annotated ones.

Coverage gap: Shippables have no `techId` data at all - their wiki data
lives in the `structures` Cargo table, which carries no `TechID` field
of its own.

## Buildings

Real cost/power/production stats for Foxhole's free-placement Facility
construction buildings (Oil Refinery, Assembly Stations, Materials/
Metalworks/Ammunition Factory, Infantry Kit Factory, Dry Dock, Aircraft
Maintenance Factory, Rocket Site, power infrastructure, pipes, storage) -
the buildings a player actually lays out with a hammer. One JSON file per
building in [`buildings/`](./buildings), validated against
[`buildings-schema.json`](./buildings-schema.json), same shape/spirit as
`items/` above. [`resources.json`](./resources.json) is the shared lookup
every building's `cost`/`production` entries reference by `resourceKey`.

The building *list* itself is sourced from the wiki too (`structures`
Cargo table, `facility` field IN a fixed set of real placeable
categories - see `scripts/fetch-building-stats.js`), not hand-picked -
a building the wiki adds under one of those categories in the future
gets picked up automatically next time the script runs. What's
deliberately NOT covered: the handful of Town-tier structures (MPF,
Garage, Shipyard, Construction Yard, Seaport, Storage Depot) built
through a completely different in-game mechanic (regional Town
upgrades, no player-chosen footprint or per-building stat sheet at all -
confirmed by their own wiki entries carrying only a generic, identical
"Basic Materials ×400" Town-upgrade cost, not a real distinct one), and
resource-harvesting/rail-track structures (Oil Well, Stationary
Harvesters, Water Pump, rail track pieces - out of this repo's
Facility-construction scope).

```json
{
  "key": "oil_refinery",
  "name": "Oil Refinery",
  "power": null,
  "cost": [{ "resourceKey": "construction_materials", "quantity": 50 }],
  "maxHealth": 3000,
  "repairCost": 150,
  "footprint": { "width": 220, "height": 553 },
  "production": [
    {
      "input": [{ "resourceKey": "oil", "quantity": 40 }, { "resourceKey": "water", "quantity": 10 }],
      "output": [{ "resourceKey": "petrol", "quantity": 50 }],
      "time": 50,
      "power": 1
    }
  ],
  "source": "wiki",
  "image": "oil_refinery.webp",
  "visualSource": "foxhole-facility-planner"
}
```

(Oil Refinery has 4 real recipes in practice - Petrol from Oil+Water,
Petrol from Oil alone, Heavy Oil from Oil, and Enriched Oil from Sulfur+
Heavy Oil - shortened above for the example.) A building's own top-level
`power` is usually `null` - the real mechanic is almost always per-recipe
(each `production[]` entry's own `power`, drawn while that recipe runs),
not one flat resting number.

`footprint`/`image` are a second real source layered on top - the wiki
has neither. [`assets/buildings/`](./assets/buildings) has a real image
per building where one exists (27 of 33 - the wiki-only additions
without a match in that source, like Infantry Kit Factory or Rocket
Site, simply have `image: null`, not a placeholder). Both come from
[brandon-ray/foxhole-facility-planner](https://github.com/brandon-ray/foxhole-facility-planner)
(MIT licensed) via `scripts/fetch-building-visuals.js` - **worth being
precise about what that license actually covers**: it's that repo's own
code, not the extracted Foxhole game textures bundled inside it
(`assets/game/Textures/Structures/*.webp` - real ripped game art, not
original artwork that repo's author created). That repo's own README
credits Siege Camp directly for "allowing us to continue working on
this project" - real, better than nothing, but personal tolerance of
*that* project isn't a license this repo can rely on by extension. Same
accepted-risk category the wiki icons would have been in, and every
other Foxhole fan tool already operates in for extracted game assets -
a deliberate, informed call, not an oversight.

Sourced from [foxhole.wiki.gg](https://foxhole.wiki.gg)'s Cargo API
(`structures` + `Production` tables) via `scripts/fetch-building-stats.js`
- re-runnable any time the wiki updates, same trust level as every other
`source: "wiki"` entry in `items/`. (The very first version of this
folder was seeded from a third-party repo before this wiki source was
found - see `scripts/fetch-facility-construction-data.js`'s own header
for that history; every file now says `source: "wiki"`.)

## Contributing

Found an item with wrong or missing data? Pull requests welcome.

1. Find the item's real production cost - in-game, or on
   [foxhole.wiki.gg](https://foxhole.wiki.gg) (search the item's display
   name, check its "Production" or "Acquisition" section).
2. Edit (or create) `items/<codeName>.json`. If you're filling in a
   `needsContribution` item, remove the `needsContribution`/`notes`
   fields once you've added real `ingredients`.
3. Set `source` honestly - `wiki` if you sourced it from the wiki (fill
   in `wikiTitle` too), `game-data` only if you're pulling from the
   game's own extracted data files.
4. Open a PR. Mention where the number came from in the PR description -
   a link to the wiki page, or a screenshot of the in-game build menu,
   is enough.

Adding a brand-new item (a codename that doesn't exist yet)? Same
process, just create the new file - use an existing item as a template
for the shape.

Please don't bulk-reformat or reorder existing files in the same PR as a
data change - keeps diffs reviewable.

Fixing a building in `buildings/`? Same process - real number, source it
honestly, PR it - see the [Buildings](#buildings) section above for the
file shape and where the initial data came from.

## License

This dataset is licensed under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) -
see [LICENSE](./LICENSE). Much of it is sourced from
[foxhole.wiki.gg](https://foxhole.wiki.gg), used under the same license
per the [Foxhole Wiki's own copyright terms](https://foxhole.wiki.gg/wiki/Foxhole_Wiki:Copyrights) -
attribution required, non-commercial use only, share-alike. `buildings/`
and `resources.json` were seeded from
[brandon-ray/foxhole-facility-planner](https://github.com/brandon-ray/foxhole-facility-planner)
(MIT licensed), whose permissive terms allow relicensing here under the
same CC BY-NC-SA terms as the rest of this repo. If you use this data,
please credit this repo, the Foxhole Wiki, and (for anything under
`buildings/`) the foxhole-facility-planner project.

Foxhole is a trademark of Siege Camp. This project isn't affiliated with
or endorsed by Siege Camp.
