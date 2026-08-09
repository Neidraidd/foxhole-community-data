// One-time (re-runnable) backfill: sets factoryTimeSeconds on every item
// with a real Factory production row on the wiki.
//
// Same structured-Cargo-query shape as fetch-mpf-eligibility.js/
// fetch-vehicle-production-sites.js - foxhole.wiki.gg's Production tables
// are template-generated from productionmerged3, which has its own
// ProductionTime field (plain integer seconds, ProductionType="Timer" for
// every crafted item) - no HTML-table scraping needed.
//
// MPF's own build time is NOT a separate field to fetch or store: cross-
// checked three real items (.44 Mag, 14.5mm, 120mm) against the wiki's own
// rendered MPF production tables and confirmed MPF's base time is exactly
// 10x the Factory ProductionTime for the same item, every time - a real,
// verified formula, not a guess, same "it's a formula not per-item data"
// shape as the MPF cost-discount curve documented in README.md. So this
// script only ever queries Source="Factory" and stores one field;
// mpfTimeSeconds is computed at read time (factoryTimeSeconds * 10, see
// public/bom-engine.js) rather than duplicated here where it could drift.
//
// Run: node scripts/fetch-production-times.js
const fs = require('fs');
const path = require('path');

const ITEMS_DIR = path.join(__dirname, '..', 'items');
const API = 'https://foxhole.wiki.gg/api.php';
const UA = 'FoxUtilsRecipeBot/1.0 (https://foxutils.app; one-time data fetch, see scripts/fetch-production-times.js)';

async function cargoQuery(offset) {
    const params = new URLSearchParams({
        action: 'cargoquery',
        tables: 'productionmerged3',
        fields: '_pageName,Output,ProductionTime,ProductionType',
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

// Same mismatch shape fetch-mpf-eligibility.js already documented and
// handles - curly apostrophes/quotes and the wiki's stylized slash
// disagree between Cargo's Output field and real page titles/displayNames.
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

    let matched = 0, timeSet = 0, skippedNonTimer = 0;
    const unmatched = [];
    for (const row of rows) {
        const output = row.Output || row._pageName;
        const entry = byDisplayName.get(output) || byDisplayName.get(normalizeName(output));
        if (!entry) {
            unmatched.push(output);
            continue;
        }
        matched++;
        // A handful of Factory rows are non-Timer production types (e.g.
        // instant/passive) - only Timer rows have a real build-time to
        // record; anything else is left unset rather than guessed at.
        if (row.ProductionType !== 'Timer') {
            skippedNonTimer++;
            continue;
        }
        const seconds = parseInt(row.ProductionTime, 10);
        if (!Number.isFinite(seconds) || seconds <= 0) continue;
        if (entry.item.factoryTimeSeconds !== seconds) {
            entry.item.factoryTimeSeconds = seconds;
            fs.writeFileSync(path.join(ITEMS_DIR, entry.file), JSON.stringify(entry.item, null, 2) + '\n');
        }
        timeSet++;
    }

    console.log(`Matched ${matched}/${rows.length} rows to local items.`);
    console.log(`${timeSet} items now have a real factoryTimeSeconds (${skippedNonTimer} matched rows skipped - non-Timer production type).`);
    if (unmatched.length) {
        console.log(`\n${unmatched.length} unmatched (no local item with this exact displayName - review manually):`);
        unmatched.forEach(name => console.log(`  - ${name}`));
    }
}

main().catch(e => {
    console.error('FAILED:', e.message);
    process.exitCode = 1;
});
