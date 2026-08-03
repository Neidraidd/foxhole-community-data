// One-time (re-runnable) backfill: sets productionSite on every Vehicles/
// Aircraft Parts/Shippables item the wiki's Cargo data confirms a real
// production site for. Same technique as fetch-mpf-eligibility.js (one
// cargoquery against productionmerged3, no per-page HTML scraping) - this
// time pulling the whole table rather than filtering by Source up front,
// since there isn't one shared Source value to filter on: Vehicles/Aircraft
// Parts split across Garage/Small Assembly Station/Large Assembly
// Station/Shipyard/Dry Dock/Aircraft Maintenance Factory (confirmed via
// research: zero Vehicles-category items use plain "Factory" at all), and
// Shippables mostly build at Construction Yard (foxhole.wiki.gg/wiki/
// Emplacement: "Most Shippable Structures are produced at Construction
// Yard" - Small Assembly Station is the one real exception, for a
// couple of advanced emplacements, already tracked below).
//
// Mass Production Factory/Factory deliberately NOT tracked even though
// the wiki notes Shippable crates can "also" be produced there at a
// discount - that's a secondary/alt path, not where routing should point;
// the app's existing Produce-tier picker already falls back to Factory/MPF
// on its own for anything with no tracked productionSite, so leaving it
// untracked here doesn't lose that path, just avoids it winning over the
// real primary site when a wiki row lists both.
//
// A handful of items intentionally get no productionSite here - a small
// number of niche/one-off Sources (Aircraft Hangar, Home Base, Base Ship,
// Beach, Crane Railway Track - 1-2 items each) aren't in the tracked enum,
// and some items are genuinely world-found/non-craftable (see
// isRawResource) rather than built anywhere at all.
//
// Run: node scripts/fetch-vehicle-production-sites.js
const fs = require('fs');
const path = require('path');

const ITEMS_DIR = path.join(__dirname, '..', 'items');
const API = 'https://foxhole.wiki.gg/api.php';
const UA = 'FoxUtilsRecipeBot/1.0 (https://foxutils.app; one-time data fetch, see scripts/fetch-vehicle-production-sites.js)';

const TRACKED_SITES = new Set([
    'Garage', 'Small Assembly Station', 'Large Assembly Station',
    'Shipyard', 'Dry Dock', 'Aircraft Maintenance Factory', 'Construction Yard'
]);

async function cargoQuery(offset) {
    const params = new URLSearchParams({
        action: 'cargoquery',
        tables: 'productionmerged3',
        fields: '_pageName,Output,Source',
        limit: '500',
        offset: String(offset || 0),
        format: 'json'
    });
    const res = await fetch(`${API}?${params}`, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(json.error.info || JSON.stringify(json.error));
    return (json.cargoquery || []).map(r => r.title);
}

// See fetch-mpf-eligibility.js's matching comment - the wiki's Cargo
// field content and its real page titles disagree on a couple of
// characters for some items (curly vs straight apostrophes/quotes, a
// stylized big-solidus slash).
function normalizeName(s) {
    return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/⧸/g, '/');
}

async function main() {
    const files = fs.readdirSync(ITEMS_DIR).filter(f => f.endsWith('.json'));
    const byDisplayName = new Map();
    let localCount = 0;
    for (const file of files) {
        const item = JSON.parse(fs.readFileSync(path.join(ITEMS_DIR, file), 'utf8'));
        if (item.category !== 'Vehicles' && item.category !== 'Aircraft Parts' && item.category !== 'Shippables') continue;
        localCount++;
        byDisplayName.set(item.displayName, { file, item });
        byDisplayName.set(normalizeName(item.displayName), { file, item });
    }
    console.log(`${localCount} local Vehicles/Aircraft Parts/Shippables items to match against.\n`);

    let rows = [];
    let offset = 0;
    while (true) {
        const batch = await cargoQuery(offset);
        rows = rows.concat(batch);
        if (batch.length < 500) break;
        offset += 500;
    }
    console.log(`Fetched ${rows.length} total production rows from the wiki.\n`);

    let matched = 0, siteSet = 0, skippedUntracked = 0;
    const matchedFiles = new Set();
    const untrackedSources = new Map(); // source -> count, for items matched but with a Source not in TRACKED_SITES
    for (const row of rows) {
        const output = row.Output || row._pageName;
        const entry = byDisplayName.get(output) || byDisplayName.get(normalizeName(output));
        if (!entry) continue; // not one of our Vehicles/Aircraft Parts/Shippables items - most rows are Weapons/Uniforms/etc, expected
        matched++;
        matchedFiles.add(entry.file);
        if (!TRACKED_SITES.has(row.Source)) {
            skippedUntracked++;
            untrackedSources.set(row.Source, (untrackedSources.get(row.Source) || 0) + 1);
            continue;
        }
        if (entry.item.productionSite !== row.Source) {
            entry.item.productionSite = row.Source;
            fs.writeFileSync(path.join(ITEMS_DIR, entry.file), JSON.stringify(entry.item, null, 2) + '\n');
        }
        siteSet++;
    }

    const neverMatched = [...new Set([...byDisplayName.values()].filter(e => !matchedFiles.has(e.file)).map(e => e.item.displayName))];

    console.log(`Matched ${matched} rows to local Vehicles/Aircraft Parts/Shippables items.`);
    console.log(`${siteSet} items now have a tracked productionSite.`);
    console.log(`${skippedUntracked} matched rows used an untracked Source (niche, 1-2 items each - not modeled):`);
    for (const [src, count] of untrackedSources) console.log(`  - ${src}: ${count}`);
    if (neverMatched.length) {
        console.log(`\n${neverMatched.length} local Vehicles/Aircraft Parts/Shippables items had NO production row at all on the wiki:`);
        neverMatched.forEach(name => console.log(`  - ${name}`));
    }
}

main().catch(e => {
    console.error('FAILED:', e.message);
    process.exitCode = 1;
});
