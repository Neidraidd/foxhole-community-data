// Zero-dependency validator - deliberately not pulling in a JSON Schema
// library, this repo has no build system and contributors shouldn't need
// `npm install` just to check a data file before opening a PR.
// Checks, per items/<codeName>.json:
//   1. Valid JSON.
//   2. Matches schema.json (required fields, types, enums).
//   3. codeName matches the file name.
//   4. Every ingredients[].codeName refers to a real file in items/.
// And per buildings/<key>.json:
//   1-3. Same three checks against buildings-schema.json + resourceKey.
//   4. Every cost[]/production[].input[]/output[].resourceKey refers to a
//      real entry in resources.json.
//
// Run: node scripts/validate.js
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ITEMS_DIR = path.join(ROOT, 'items');
const BUILDINGS_DIR = path.join(ROOT, 'buildings');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema.json'), 'utf8'));
const buildingsSchema = JSON.parse(fs.readFileSync(path.join(ROOT, 'buildings-schema.json'), 'utf8'));
const resources = JSON.parse(fs.readFileSync(path.join(ROOT, 'resources.json'), 'utf8'));

function typeOf(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    if (Number.isInteger(value)) return 'integer';
    return typeof value; // 'number' | 'string' | 'boolean' | 'object'
}

function matchesType(value, expected) {
    const types = Array.isArray(expected) ? expected : [expected];
    const actual = typeOf(value);
    return types.some(t => t === actual || (t === 'number' && actual === 'integer'));
}

function validateAgainstSchema(obj, schema, errors, pathLabel) {
    for (const key of schema.required || []) {
        if (!(key in obj)) errors.push(`${pathLabel}: missing required field "${key}"`);
    }
    if (schema.additionalProperties === false) {
        for (const key of Object.keys(obj)) {
            if (!(key in schema.properties)) errors.push(`${pathLabel}: unknown field "${key}" (not in schema.json)`);
        }
    }
    for (const [key, propSchema] of Object.entries(schema.properties || {})) {
        if (!(key in obj)) continue;
        const value = obj[key];
        if (propSchema.type && !matchesType(value, propSchema.type)) {
            errors.push(`${pathLabel}.${key}: expected type ${JSON.stringify(propSchema.type)}, got ${typeOf(value)}`);
            continue;
        }
        if (propSchema.enum && value !== null && !propSchema.enum.includes(value)) {
            errors.push(`${pathLabel}.${key}: "${value}" is not one of ${JSON.stringify(propSchema.enum)}`);
        }
        if (propSchema.minLength && typeof value === 'string' && value.length < propSchema.minLength) {
            errors.push(`${pathLabel}.${key}: must be non-empty`);
        }
        if (propSchema.type === 'array' || (Array.isArray(propSchema.type) && propSchema.type.includes('array'))) {
            if (Array.isArray(value) && propSchema.items) {
                value.forEach((item, i) => validateAgainstSchema(item, propSchema.items, errors, `${pathLabel}.${key}[${i}]`));
            }
        }
    }
}

function main() {
    if (!fs.existsSync(ITEMS_DIR)) {
        console.error(`No items/ directory found at ${ITEMS_DIR}`);
        process.exit(1);
    }
    const files = fs.readdirSync(ITEMS_DIR).filter(f => f.endsWith('.json'));
    const allCodeNames = new Set(files.map(f => f.replace(/\.json$/, '')));
    const errors = [];
    let needsContributionCount = 0;

    for (const file of files) {
        const filePath = path.join(ITEMS_DIR, file);
        const expectedCodeName = file.replace(/\.json$/, '');
        let obj;
        try {
            obj = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch (e) {
            errors.push(`items/${file}: invalid JSON - ${e.message}`);
            continue;
        }

        validateAgainstSchema(obj, schema, errors, `items/${file}`);

        if (obj.codeName !== expectedCodeName) {
            errors.push(`items/${file}: codeName "${obj.codeName}" doesn't match file name (expected "${expectedCodeName}")`);
        }
        if (obj.needsContribution) needsContributionCount++;
        if (Array.isArray(obj.ingredients)) {
            for (const ing of obj.ingredients) {
                if (ing.codeName && !allCodeNames.has(ing.codeName)) {
                    errors.push(`items/${file}: ingredient "${ing.codeName}" has no matching items/${ing.codeName}.json`);
                }
            }
        }
    }

    console.log(`Checked ${files.length} item files.`);
    console.log(`${needsContributionCount} still flagged needsContribution.`);

    if (fs.existsSync(BUILDINGS_DIR)) {
        const buildingFiles = fs.readdirSync(BUILDINGS_DIR).filter(f => f.endsWith('.json'));
        const resourceKeys = new Set(Object.keys(resources));

        for (const file of buildingFiles) {
            const filePath = path.join(BUILDINGS_DIR, file);
            const expectedKey = file.replace(/\.json$/, '');
            let obj;
            try {
                obj = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            } catch (e) {
                errors.push(`buildings/${file}: invalid JSON - ${e.message}`);
                continue;
            }

            validateAgainstSchema(obj, buildingsSchema, errors, `buildings/${file}`);

            if (obj.key !== expectedKey) {
                errors.push(`buildings/${file}: key "${obj.key}" doesn't match file name (expected "${expectedKey}")`);
            }
            const checkResourceRefs = (entries, label) => {
                for (const e of entries || []) {
                    if (e.resourceKey && !resourceKeys.has(e.resourceKey)) {
                        errors.push(`buildings/${file}: ${label} resourceKey "${e.resourceKey}" has no matching entry in resources.json`);
                    }
                }
            };
            checkResourceRefs(obj.cost, 'cost[]');
            (obj.production || []).forEach((p, i) => {
                checkResourceRefs(p.input, `production[${i}].input[]`);
                checkResourceRefs(p.output, `production[${i}].output[]`);
            });
        }
        console.log(`Checked ${buildingFiles.length} building files.`);
    }

    if (errors.length) {
        console.log(`\n${errors.length} problem(s) found:\n`);
        errors.forEach(e => console.log('  ✗ ' + e));
        process.exit(1);
    }
    console.log('\nAll good.');
}

main();
