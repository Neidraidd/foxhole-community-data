// SUPERSEDED (2026-08-25) by scripts/fetch-building-stats.js - the wiki's
// own Cargo API turned out to have this same data (real cost/power/
// production), richer and more complete than this one-time third-party
// import, and it's the same canonical source every other fetch-*.js
// script here already trusts. Use that script for any refresh; this one
// is kept only for historical provenance (it's what originally seeded
// buildings/*.json before the wiki-sourced data replaced it) and in case
// that upstream repo's own data ever needs re-diffing for some reason.
//
// Original one-time seed: real stats for Foxhole's free-placement
// Facility construction buildings (Oil Refinery, Assembly Stations,
// Materials/Metalworks/Ammunition Factory, power infrastructure, pipes,
// storage) - the buildings a player actually lays out with a hammer, as
// opposed to Town-tier structures (MPF/Garage/Shipyard/Construction
// Yard/Rocket Site), which are built through a completely different
// in-game mechanic (regional Town upgrades, no player-chosen footprint
// at all) and aren't part of this repo's scope.
//
// Source: github.com/brandon-ray/foxhole-facility-planner (MIT licensed),
// public/games/foxhole/data.js - real per-building stats compiled from
// the game itself.
//
// Not part of any build - superseded, don't run this one:
//   node scripts/fetch-building-stats.js
const fs = require('fs');
const path = require('path');

const SOURCE_URL = 'https://raw.githubusercontent.com/brandon-ray/foxhole-facility-planner/master/public/games/foxhole/data.js';
const BUILDINGS_DIR = path.join(__dirname, '..', 'buildings');
const RESOURCES_FILE = path.join(__dirname, '..', 'resources.json');

// The real free-placement Facility construction catalog (see this file's
// own header comment for why Town-tier structures aren't in this list).
const TARGET_KEYS = [
    'oil_refinery', 'coal_refinery', 'materials_factory', 'metalworks_factory',
    'ammunition_factory', 'field_modification_center',
    'large_assembly_factory', 'light_vehicle_assembly_station',
    'power_station', 'diesel_power_plant', 'fuel_silo',
    'liquid_transfer_station', 'material_transfer_station', 'resource_transfer_station',
    'pipeline', 'pipeline_overhead', 'pipeline_underground', 'pipeline_valve',
    'power_box', 'power_line', 'power_pole',
    'catwalk_bridge', 'catwalk_platform', 'catwalk_stairs',
    'bms_foreman_stacker', 'bms_overseer_skyhauler'
];

function toEntries(obj) {
    return Object.entries(obj || {}).map(([resourceKey, quantity]) => ({ resourceKey, quantity }));
}

async function main() {
    const res = await fetch(SOURCE_URL, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; foxhole-community-data-research)' } });
    if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
    let src = await res.text();
    // Real file is `const gameData = {...};` (JS, not pure JSON) - strip
    // the wrapper rather than eval() it.
    src = src.replace(/^const gameData = /, '').replace(/;\s*$/, '');
    const gameData = JSON.parse(src);

    fs.mkdirSync(BUILDINGS_DIR, { recursive: true });
    const usedResourceKeys = new Set();
    let written = 0;

    for (const key of TARGET_KEYS) {
        const b = gameData.buildings[key];
        if (!b) { console.warn(`⚠ missing from source: ${key}`); continue; }
        const cost = toEntries(b.cost && b.cost !== false ? b.cost : {});
        const production = Array.isArray(b.production) ? b.production.map(p => ({
            input: toEntries(p.input), output: toEntries(p.output),
            time: p.time ?? null, power: typeof p.power === 'number' ? p.power : null
        })) : [];
        cost.forEach(e => usedResourceKeys.add(e.resourceKey));
        production.forEach(p => { p.input.forEach(e => usedResourceKeys.add(e.resourceKey)); p.output.forEach(e => usedResourceKeys.add(e.resourceKey)); });

        const out = {
            key, name: b.name, power: typeof b.power === 'number' ? b.power : null,
            cost, maxHealth: b.maxHealth ?? null, repairCost: b.repairCost ?? null,
            footprint: b.texture ? { width: b.texture.width, height: b.texture.height } : null,
            production, source: 'foxhole-facility-planner'
        };
        fs.writeFileSync(path.join(BUILDINGS_DIR, `${key}.json`), JSON.stringify(out, null, 2) + '\n');
        written++;
    }

    const resources = {};
    usedResourceKeys.forEach(key => {
        const r = gameData.resources[key];
        resources[key] = { name: r?.name || key, isLiquid: !!r?.isLiquid };
    });
    fs.writeFileSync(RESOURCES_FILE, JSON.stringify(resources, null, 2) + '\n');

    console.log(`✓ Wrote ${written} building files, ${Object.keys(resources).length} resources`);
}

main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
