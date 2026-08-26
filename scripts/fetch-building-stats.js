// Real, re-runnable source for buildings/*.json + resources.json - the
// Foxhole Wiki's own Cargo API (foxhole.wiki.gg), the same canonical
// source every other fetch-*.js script here already trusts, instead of
// the one-time third-party import this data started from (see
// fetch-facility-construction-data.js's own header - that script's job
// is done, this one replaces it as the ongoing source of truth).
//
// Real feedback (2026-08-25): "now you have all the building names, can
// you see if all the info is available on the wiki api. if so write a
// script... so if updates happen its easy to stay on top of the
// changes." It is - and it's richer than the third-party import: the
// wiki's `structures` table has real per-building construction cost/HP/
// repair, and `Production` has real per-recipe input/output/power/time
// (multiple real recipes per building, not the one-recipe approximation
// the third-party data had for several buildings - e.g. real Oil
// Refinery has 4 recipes across 2 outputs, not the 1 the old import
// showed).
//
// Real correction this surfaced: Infantry Kit Factory, Aircraft
// Maintenance Factory, Dry Dock, and Rocket Site (wiki name "A0E-9
// Rocket Platform") all have real construction stats too - the
// third-party repo just didn't carry them. This script includes them;
// whether FoxUtils' own FACILITY_ROSTER_TYPES/FACILITY_CONSTRUCTION_TYPES
// split (server.js/app.js) should move them into the construction
// (real-stats/canvas) group is a separate decision, not made here.
//
// Building LIST comes from the wiki itself (structures.facility IN the
// categories below), not a hand-maintained key list - a building the
// wiki adds under one of these categories in the future is picked up
// automatically on the next run. Gathering/resource-harvesting
// structures (Oil Well, Stationary Harvesters, Water Pump - facility:
// "resource production") and rail/track infrastructure (facility:
// "crane track"/"large track"/"small track") are deliberately excluded -
// out of this repo's Facility-construction scope, matching FoxUtils' own
// "Production's own facility types only" decision.
//
// Real correction (2026-08-25): "foundation" used to be excluded in that
// same "not really Facility construction" bucket - wrong call. It's the
// literal prerequisite most Facility buildings need placed under them
// first (real feedback: "I can't find the foundations to put them
// down" - the option was simply missing). Included now; this pulls both
// real material tiers the wiki lists (Gravel base build, Concrete
// upgrade) as separate entries, same no-hand-curation rule as everything
// else this script fetches.
//
// Run: node scripts/fetch-building-stats.js
const fs = require('fs');
const path = require('path');

const API = 'https://foxhole.wiki.gg/api.php';
const UA = 'FoxUtilsRecipeBot/1.0 (https://foxutils.app; re-runnable data fetch, see scripts/fetch-building-stats.js)';
const BUILDINGS_DIR = path.join(__dirname, '..', 'buildings');
const RESOURCES_FILE = path.join(__dirname, '..', 'resources.json');

const TARGET_FACILITY_CATEGORIES = [
    'production', 'large production', 'power production', 'power transfer',
    'pipeline', 'catwalk', 'storage', 'utility', 'foundation'
];

// Only the one real name too awkward to slugify cleanly - every other key
// is derived straight from the wiki's own `name` field.
const KEY_OVERRIDES = {
    'A0E-9 Rocket Platform': 'rocket_site'
};

function slugify(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}
function keyFor(name) {
    return KEY_OVERRIDES[name] || slugify(name);
}

async function cargoQuery(params) {
    const url = `${API}?${new URLSearchParams({ action: 'cargoquery', format: 'json', ...params })}`;
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const json = await res.json();
    if (json.error) throw new Error(json.error.info || JSON.stringify(json.error));
    return (json.cargoquery || []).map(r => r.title);
}

async function cargoQueryAllPages(params) {
    let offset = 0;
    const all = [];
    for (;;) {
        const rows = await cargoQuery({ ...params, limit: '500', offset: String(offset) });
        all.push(...rows);
        if (rows.length < 500) break;
        offset += 500;
    }
    return all;
}

function num(v) {
    if (v === '' || v === undefined || v === null) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

async function main() {
    // 1. The real building list itself + construction cost/HP/repair.
    const structureRows = await cargoQueryAllPages({
        tables: 'structures',
        // Real Cargo quirk: the API returns "build material"/"structure hp"
        // (spaces, not underscores) when a field is requested bare, no
        // matter how the column itself is named - alias every underscored
        // field to get clean, code-safe keys back instead.
        fields: 'codename,name,facility,build_material=buildMaterial,build_amount=buildAmount,structure_hp=structureHp,repair',
        where: `facility IN (${TARGET_FACILITY_CATEGORIES.map(c => `"${c}"`).join(',')})`
    });
    console.log(`Found ${structureRows.length} real construction buildings on the wiki.`);

    // 2. Real recipes for all of them in one batched query.
    const names = structureRows.map(r => r.name);
    const productionRows = await cargoQueryAllPages({
        tables: 'Production',
        fields: 'Source,InputItem1,InputItem1Amount,InputItem2,InputItem2Amount,InputItem3,InputItem3Amount,InputItem4,InputItem4Amount,InputItem5,InputItem5Amount,InputItem6,InputItem6Amount,InputPower,Output,OutputAmount,SecondaryOutput,SecondaryOutputAmount,TertiaryOutput,TertiaryOutputAmount,ProductionTime',
        where: `Source IN (${names.map(n => `"${n.replace(/"/g, '')}"`).join(',')})`
    });
    const recipesBySource = new Map();
    for (const row of productionRows) {
        if (!recipesBySource.has(row.Source)) recipesBySource.set(row.Source, []);
        const input = [];
        for (let i = 1; i <= 6; i++) {
            const itemName = row[`InputItem${i}`];
            const qty = num(row[`InputItem${i}Amount`]);
            if (itemName && qty) input.push({ resourceKey: slugify(itemName), quantity: qty });
        }
        const output = [];
        if (row.Output && num(row.OutputAmount)) output.push({ resourceKey: slugify(row.Output), quantity: num(row.OutputAmount) });
        if (row.SecondaryOutput && num(row.SecondaryOutputAmount)) output.push({ resourceKey: slugify(row.SecondaryOutput), quantity: num(row.SecondaryOutputAmount) });
        if (row.TertiaryOutput && num(row.TertiaryOutputAmount)) output.push({ resourceKey: slugify(row.TertiaryOutput), quantity: num(row.TertiaryOutputAmount) });
        recipesBySource.get(row.Source).push({ input, output, time: num(row.ProductionTime), power: num(row.InputPower) });
    }

    // 3. Write buildings/<key>.json + collect every referenced resource name.
    fs.mkdirSync(BUILDINGS_DIR, { recursive: true });
    const resourceNameByKey = {};
    let written = 0;
    for (const s of structureRows) {
        const key = keyFor(s.name);
        const cost = (s.buildMaterial && num(s.buildAmount))
            ? [{ resourceKey: slugify(s.buildMaterial), quantity: num(s.buildAmount) }]
            : [];
        cost.forEach(e => { resourceNameByKey[e.resourceKey] = s.buildMaterial; });
        // Cargo doesn't guarantee row order for a given Source across
        // queries (confirmed: re-running this got the same real recipes
        // back in a different order, e.g. faction-variant pairs swapped) -
        // sort by real output resourceKey so a re-run's diff only ever
        // shows an actual data change, not shuffled rows.
        const production = (recipesBySource.get(s.name) || [])
            .slice()
            .sort((a, b) => (a.output[0]?.resourceKey || '').localeCompare(b.output[0]?.resourceKey || ''));

        const out = {
            key, name: s.name, power: null, cost,
            maxHealth: num(s.structureHp), repairCost: num(s.repair),
            footprint: null, production,
            // Real wiki grouping (structures.facility) - the same field
            // this script already filters TARGET_FACILITY_CATEGORIES by,
            // just also kept per-building now so a consumer can group/
            // filter buildings the same way the wiki itself does, instead
            // of re-deriving it by hand.
            category: s.facility || null,
            source: 'wiki'
        };
        fs.writeFileSync(path.join(BUILDINGS_DIR, `${key}.json`), JSON.stringify(out, null, 2) + '\n');
        written++;
    }

    // Real display names for every resourceKey referenced anywhere above -
    // recovered from the same rows rather than re-fetched, so resources.json
    // never lists a key with no real name behind it.
    for (const row of productionRows) {
        for (let i = 1; i <= 6; i++) {
            const itemName = row[`InputItem${i}`];
            if (itemName) resourceNameByKey[slugify(itemName)] = itemName;
        }
        if (row.Output) resourceNameByKey[slugify(row.Output)] = row.Output;
        if (row.SecondaryOutput) resourceNameByKey[slugify(row.SecondaryOutput)] = row.SecondaryOutput;
        if (row.TertiaryOutput) resourceNameByKey[slugify(row.TertiaryOutput)] = row.TertiaryOutput;
    }
    const resources = {};
    Object.keys(resourceNameByKey).sort().forEach(k => { resources[k] = { name: resourceNameByKey[k], isLiquid: false }; });
    fs.writeFileSync(RESOURCES_FILE, JSON.stringify(resources, null, 2) + '\n');

    console.log(`✓ Wrote ${written} building files, ${Object.keys(resources).length} resources.`);
}

main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
