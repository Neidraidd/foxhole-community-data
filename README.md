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
| `needsContribution` / `notes` | Only present on items still missing real data - see below. |

See [`schema.json`](./schema.json) for the formal JSON Schema (PRs are
validated against it automatically).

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

## Used by

- [FoxUtils](https://github.com/Neidraidd/foxutils) (foxutils.app) -
  pulls this repo in as a git submodule and builds it into its own
  `item-catalog.json`/`item-recipes.json` at release time, so an update
  here doesn't ship automatically - see that repo's
  `scripts/sync-community-data.js`.

## License

This dataset is licensed under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) -
see [LICENSE](./LICENSE). Much of it is sourced from
[foxhole.wiki.gg](https://foxhole.wiki.gg), used under the same license
per the [Foxhole Wiki's own copyright terms](https://foxhole.wiki.gg/wiki/Foxhole_Wiki:Copyrights) -
attribution required, non-commercial use only, share-alike. If you use
this data, please credit both this repo and the Foxhole Wiki.

Foxhole is a trademark of Siege Camp. This project isn't affiliated with
or endorsed by Siege Camp.
