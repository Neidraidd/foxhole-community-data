# Contributing

Thanks for helping keep this data accurate. Foxhole's item costs change
between updates, and there are still a few items with no recipe data at
all - both are exactly what this repo exists to fix.

## Before you start

- One item, one file: `items/<codeName>.json`. The `codeName` is the
  file name minus `.json`, and must match the `codeName` field inside it.
- Every PR is validated automatically against [`schema.json`](./schema.json)
  and cross-checked that every `ingredients[].codeName` refers to a real
  item file in this repo - a PR that fails either check won't merge, so
  run the check yourself first if you can:
  ```bash
  node scripts/validate.js
  ```
- Keep PRs scoped to the items you're actually fixing. Don't
  reformat/reorder unrelated files in the same PR - it makes the diff
  unreviewable.

## Fixing or adding a recipe

1. Find the real number. Two good sources, in order of trust:
   - **In-game**: open the build menu for the structure that makes this
     item and read the cost directly. Most reliable, but you need to
     actually be at that structure.
   - **[foxhole.wiki.gg](https://foxhole.wiki.gg)**: search the item's
     in-game display name, look for its "Production" or "Acquisition"
     section. Some pages use one heading, some the other - check both
     before concluding there's no recipe.
2. Edit `items/<codeName>.json` (or create it, for a brand-new item -
   copy the shape from a similar existing item).
3. Fill in:
   - `ingredients`: `[{codeName, quantity}]`, where `quantity` is the
     real in-game unit cost for ONE CRATE of the item you're editing (not
     one unit of it, and not crates of the ingredient - see the README's
     schema table if that's unclear).
   - `quantityPerCrate`: how many real units come out of one crate of
     THIS item.
   - `source`: `"wiki"` if you sourced it from the wiki (also fill in
     `wikiTitle` with the exact page title, and `wikiConfidence: "exact"`
     if the title matched directly or `"search"` if you had to search for
     it), or `"game-data"` if you pulled it from the game's own extracted
     data files directly.
   - If you just resolved a `needsContribution: true` item, remove both
     `needsContribution` and `notes` - their presence means "still
     missing," so leaving them in after adding real data is misleading.
4. If an ingredient's `codeName` doesn't exist yet as its own file in
   `items/`, either add that item too in the same PR (if you know its
   real data) or flag it in the PR description so someone else can.
5. Open the PR. In the description, say where the number came from - a
   wiki link, or a screenshot of the in-game menu. This isn't bureaucracy,
   it's what lets the next person trust the data without re-deriving it.

## Adding a whole new item

Same process as above, just starting from a blank file. Use `category`
values that match the game's own categories (see any existing file in
that category for the exact string - e.g. `"Vehicles"`, `"Shippables"`,
`"Heavy Weapons"`).

## What NOT to do

- Don't guess a number "close enough" and mark it `source: "wiki"` -
  mark uncertain data as `needsContribution: true` with a note explaining
  what you tried, rather than a wrong number that looks authoritative.
- Don't remove `isRawResource: true` self-referential items' `ingredients`
  (e.g. `Metal`'s `ingredients` pointing at itself) - that's the correct
  representation for a true raw/world-spawned resource, not a bug.
- Don't bulk-rewrite many files' formatting/key order in a data PR -
  open a separate PR for that if it's genuinely needed.
- Don't hand-set `mpfEligible` - it's sourced from the wiki's own Cargo
  data via `scripts/fetch-mpf-eligibility.js`, not something to guess at
  per item. See the README's [Production Sites](./README.md#production-sites-factory-vs-mpf)
  section for what it means and how the MPF discount is actually computed
  (it's a fixed formula, not per-item data, so there's nothing to fill in
  beyond the boolean).
- Don't hand-set `productionSite` either - same reasoning, sourced from
  Cargo via `scripts/fetch-vehicle-production-sites.js`. If a Vehicles/
  Aircraft Parts item is missing one, that's a script re-run, not a
  manual edit.
