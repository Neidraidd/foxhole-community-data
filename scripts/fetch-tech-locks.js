// One-time (re-runnable) backfill: sets techId on every local item the
// wiki's Cargo data confirms requires a Technology-tree unlock before it
// can be built at all. Same technique as fetch-mpf-eligibility.js/
// fetch-vehicle-production-sites.js (cargoquery, no per-page HTML
// scraping) - this time against two tables (`vehicles` for Vehicles/
// most Aircraft Parts, `itemdata` for everything else that carries a
// TechID: Small/Heavy Weapons, Uniforms, Utility, Medical, some Aircraft
// Parts) since the wiki splits item data across them and neither alone
// covers every category we track.
//
// Why this exists (not the page's own "Research" infobox row): that row
// is populated by hand per-page and is missing on plenty of pages that
// genuinely ARE tech-gated (e.g. BMS Mineseeker's own page has no
// Research row at all) - unreliable to scrape as rendered text. TechID
// is the underlying structured field the infobox row is generated from
// when someone remembers to fill it in; querying it directly gets every
// item the game itself gates, not just the ones a wiki editor annotated.
//
// A non-empty TechID means "gated behind a faction research unlock, not
// available from war start" - exactly what FoxUtils' production-board
// "Not unlocked?" report button needs to only offer itself on. An empty
// TechID means available by default (matches Blood Plasma testing empty
// here, and Binoculars testing "UnlockBinoculars" - confirmed against
// real user-reported examples before this script was written).
//
// Genuinely has no coverage: Shippables (their data lives in the wiki's
// `structures` Cargo table, which carries no TechID field at all) -
// left untouched, same "absent rather than guessed" convention as
// productionSite's own niche gaps.
//
// Run: node scripts/fetch-tech-locks.js
const fs = require('fs');
const path = require('path');

const ITEMS_DIR = path.join(__dirname, '..', 'items');
const API = 'https://foxhole.wiki.gg/api.php';
const UA = 'FoxUtilsRecipeBot/1.0 (https://foxutils.app; one-time data fetch, see scripts/fetch-tech-locks.js)';
const TABLES = ['vehicles', 'itemdata'];

async function cargoQuery(table, offset) {
    const params = new URLSearchParams({
        action: 'cargoquery',
        tables: table,
        fields: '_pageName,name,TechID',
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
    for (const file of files) {
        const item = JSON.parse(fs.readFileSync(path.join(ITEMS_DIR, file), 'utf8'));
        byDisplayName.set(item.displayName, { file, item });
        byDisplayName.set(normalizeName(item.displayName), { file, item });
    }
    console.log(`${files.length} local items to match against.\n`);

    let rows = [];
    for (const table of TABLES) {
        let offset = 0;
        while (true) {
            const batch = await cargoQuery(table, offset);
            rows = rows.concat(batch);
            if (batch.length < 500) break;
            offset += 500;
        }
    }
    console.log(`Fetched ${rows.length} total rows across ${TABLES.join(', ')}.\n`);

    let matched = 0, lockedSet = 0, clearedStale = 0;
    const matchedFiles = new Set();
    for (const row of rows) {
        const name = row.name || row._pageName;
        const entry = byDisplayName.get(name) || byDisplayName.get(normalizeName(name));
        if (!entry) continue; // not one of our tracked items - expected, these tables cover more than we vendor
        matchedFiles.add(entry.file);
        matched++;
        const techId = (row.TechID || '').trim();
        if (techId) {
            if (entry.item.techId !== techId) {
                entry.item.techId = techId;
                fs.writeFileSync(path.join(ITEMS_DIR, entry.file), JSON.stringify(entry.item, null, 2) + '\n');
            }
            lockedSet++;
        } else if (entry.item.techId) {
            // Wiki no longer lists a TechID for something we previously
            // tracked as locked (a past war reset, a wiki correction) -
            // clear it rather than leave stale gate data behind.
            delete entry.item.techId;
            fs.writeFileSync(path.join(ITEMS_DIR, entry.file), JSON.stringify(entry.item, null, 2) + '\n');
            clearedStale++;
        }
    }

    const neverMatched = [...new Set([...byDisplayName.values()].filter(e => !matchedFiles.has(e.file)).map(e => `${e.item.category}: ${e.item.displayName}`))].sort();

    console.log(`Matched ${matched} rows to local items.`);
    console.log(`${lockedSet} items now carry a real techId (tech-gated).`);
    if (clearedStale) console.log(`${clearedStale} items had a stale techId cleared (wiki no longer lists one).`);
    if (neverMatched.length) {
        console.log(`\n${neverMatched.length} local items had NO row on either table (expected for Shippables - see comment header):`);
        neverMatched.forEach(name => console.log(`  - ${name}`));
    }
}

main().catch(e => {
    console.error('FAILED:', e.message);
    process.exitCode = 1;
});
