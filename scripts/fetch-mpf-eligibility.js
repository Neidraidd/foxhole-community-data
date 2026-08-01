// One-time (re-runnable) backfill: sets mpfEligible:true on every item the
// wiki's own Cargo data flags as buildable at a Mass Production Factory.
//
// Unlike every other fetch script this repo has ever needed, this isn't a
// per-page HTML scrape - foxhole.wiki.gg runs the Cargo extension, and its
// Production tables are template-generated (Template:RecipeOutput3) from
// one structured table (productionmerged3) plus a fixed #expr formula, not
// hand-authored per item. See README.md's "Production Sites" section for
// the formula itself (implemented in FoxUtils' public/bom-engine.js) -
// this script only needs the one boolean flag (IsMPFable) per item, via a
// single cargoquery, not 100+ separate page fetches.
//
// Run: node scripts/fetch-mpf-eligibility.js
const fs = require('fs');
const path = require('path');

const ITEMS_DIR = path.join(__dirname, '..', 'items');
const API = 'https://foxhole.wiki.gg/api.php';
const UA = 'FoxUtilsRecipeBot/1.0 (https://foxutils.app; one-time data fetch, see scripts/fetch-mpf-eligibility.js)';

async function cargoQuery(offset) {
    const params = new URLSearchParams({
        action: 'cargoquery',
        tables: 'productionmerged3',
        fields: '_pageName,Output,IsMPFable',
        where: 'Source="Factory"',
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

// The wiki's Cargo table content and its rendered page titles disagree on
// a couple of characters for some items - confirmed real, not a parsing
// bug: Cargo's Output field uses a straight apostrophe (U+0027) and a
// plain slash for items whose actual displayName (and our data, matching
// the real page title) uses a curly apostrophe (U+2019) or the wiki's
// stylized big-solidus slash (⧸, U+29F8) - e.g. Output="Gentleman's
// Peacoat" vs displayName="Gentleman’s Peacoat", Output="AP⧸RPG" vs... no,
// the reverse for slashes (Output has the stylized one, "AP⧸RPG" vs
// displayName="AP/RPG"). Normalize both directions on both sides so either
// mismatch resolves to the same key.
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

    let rows = [];
    let offset = 0;
    while (true) {
        const batch = await cargoQuery(offset);
        rows = rows.concat(batch);
        if (batch.length < 500) break;
        offset += 500;
    }
    console.log(`Fetched ${rows.length} Factory-source production rows from the wiki.\n`);

    let matched = 0, mpfSet = 0;
    const unmatched = [];
    for (const row of rows) {
        const output = row.Output || row._pageName;
        const entry = byDisplayName.get(output) || byDisplayName.get(normalizeName(output));
        if (!entry) {
            unmatched.push(output);
            continue;
        }
        matched++;
        if (row.IsMPFable === '1') {
            if (!entry.item.mpfEligible) {
                entry.item.mpfEligible = true;
                fs.writeFileSync(path.join(ITEMS_DIR, entry.file), JSON.stringify(entry.item, null, 2) + '\n');
            }
            mpfSet++;
        }
    }

    console.log(`Matched ${matched}/${rows.length} rows to local items.`);
    console.log(`${mpfSet} items are MPF-eligible.`);
    if (unmatched.length) {
        console.log(`\n${unmatched.length} unmatched (no local item with this exact displayName - review manually):`);
        unmatched.forEach(name => console.log(`  - ${name}`));
    }
}

main().catch(e => {
    console.error('FAILED:', e.message);
    process.exitCode = 1;
});
