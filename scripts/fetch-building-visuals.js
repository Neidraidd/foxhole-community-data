// Enriches buildings/*.json (see scripts/fetch-building-stats.js - the
// real cost/power/production source) with two things the wiki doesn't
// track at all: real footprint size and a real building image.
//
// Source: github.com/brandon-ray/foxhole-facility-planner (MIT licensed;
// its own README credits Siege Camp directly - "Allowing us to continue
// working on this project and featuring us on Foxhole's website"). Real
// feedback (2026-08-25): "we need to hold a link to the community data
// for [the] footprint in foxutils based off that repo... honestly build
// the image based system."
//
// Stated plainly, same honesty this whole pipeline has followed: the MIT
// license covers that repo's OWN code, not the extracted Foxhole game
// textures bundled inside it (public/games/foxhole/assets/game/Textures/
// Structures/*.webp - real ripped game art, not original artwork).
// Siege Camp's acknowledgement is real and a better signal than the bare
// wiki images had, but it's tolerance of THAT project, not a license
// this repo can rely on by extension. Same accepted-risk category as
// every other extracted-asset use in this whole toolchain (see FoxUtils'
// own memory/notes on this) - a deliberate, informed call, not an
// oversight.
//
// Matches buildings by real display NAME (not internal key - the two
// repos' internal keys don't line up, e.g. this repo's "large_assembly_
// station" vs. that repo's "large_assembly_factory"), with one manual
// alias for a genuine display-name mismatch (Fuel Silo -> Liquid Silo,
// confirmed the same real structure). Buildings absent from that repo
// entirely (Infantry Kit Factory, Aircraft Maintenance Factory, Dry
// Dock, Rocket Site, Crate Transfer Station) simply keep footprint/image
// null - genuinely no data, not zeroed or guessed.
//
// Run: node scripts/fetch-building-visuals.js
const fs = require('fs');
const path = require('path');

const SOURCE_URL = 'https://raw.githubusercontent.com/brandon-ray/foxhole-facility-planner/master/public/games/foxhole/data.js';
const TREE_URL = 'https://api.github.com/repos/brandon-ray/foxhole-facility-planner/git/trees/master?recursive=1';
const RAW_BASE = 'https://raw.githubusercontent.com/brandon-ray/foxhole-facility-planner/master';
const UA = 'FoxUtilsRecipeBot/1.0 (https://foxutils.app; re-runnable data fetch, see scripts/fetch-building-visuals.js)';

const BUILDINGS_DIR = path.join(__dirname, '..', 'buildings');
const IMAGES_DIR = path.join(__dirname, '..', 'assets', 'buildings');

// Real display-name mismatches between the two sources, confirmed to be
// the same structure (see this file's own header).
const NAME_ALIASES = { 'Liquid Silo': 'Fuel Silo' };

async function main() {
    console.log('Fetching data.js...');
    const dataRes = await fetch(SOURCE_URL, { headers: { 'User-Agent': UA } });
    if (!dataRes.ok) throw new Error(`data.js fetch failed: ${dataRes.status}`);
    let src = await dataRes.text();
    src = src.replace(/^const gameData = /, '').replace(/;\s*$/, '');
    const gameData = JSON.parse(src);

    console.log('Fetching real file tree (for exact texture paths)...');
    const treeRes = await fetch(TREE_URL, { headers: { 'User-Agent': UA } });
    if (!treeRes.ok) throw new Error(`tree fetch failed: ${treeRes.status}`);
    const tree = await treeRes.json();
    const texturePathByBasename = new Map();
    tree.tree.forEach(f => {
        if (f.path.includes('/Textures/Structures/') && f.path.endsWith('.webp')) {
            texturePathByBasename.set(path.basename(f.path), f.path);
        }
    });

    const byNameLower = new Map(Object.values(gameData.buildings).map(b => [(b.name || '').toLowerCase(), b]));

    fs.mkdirSync(IMAGES_DIR, { recursive: true });
    const files = fs.readdirSync(BUILDINGS_DIR).filter(f => f.endsWith('.json'));
    let footprintCount = 0, imageCount = 0;

    for (const file of files) {
        const filePath = path.join(BUILDINGS_DIR, file);
        const building = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const lookupName = NAME_ALIASES[building.name] || building.name;
        const match = byNameLower.get(lookupName.toLowerCase());
        if (!match) continue;

        if (match.texture && typeof match.texture.width === 'number' && typeof match.texture.height === 'number') {
            building.footprint = { width: match.texture.width, height: match.texture.height };
            footprintCount++;
        }

        const basename = match.texture && match.texture.src ? path.basename(match.texture.src) : null;
        const realTexturePath = basename ? texturePathByBasename.get(basename) : null;
        if (realTexturePath) {
            const imgRes = await fetch(`${RAW_BASE}/${realTexturePath}`, { headers: { 'User-Agent': UA } });
            if (imgRes.ok) {
                const buf = Buffer.from(await imgRes.arrayBuffer());
                fs.writeFileSync(path.join(IMAGES_DIR, `${building.key}.webp`), buf);
                building.image = `${building.key}.webp`;
                imageCount++;
            } else {
                console.warn(`⚠ image fetch failed for ${building.key}: ${imgRes.status}`);
            }
        }

        if (building.footprint || building.image) building.visualSource = 'foxhole-facility-planner';
        fs.writeFileSync(filePath, JSON.stringify(building, null, 2) + '\n');
    }

    console.log(`✓ ${footprintCount} buildings got a real footprint, ${imageCount} got a real image.`);
}

main().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
