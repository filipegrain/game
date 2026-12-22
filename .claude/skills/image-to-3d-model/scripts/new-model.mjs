// Starts a character: copies the working template to tools/models/build-<id>-model.mjs. Run from the repo root.
//   node new-model.mjs <id> "<Title>"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [id, title] = process.argv.slice(2);
if (!/^[a-z][a-z0-9-]*$/.test(id || '') || !title) { console.error('usage: new-model.mjs <id: lowercase-with-hyphens> "<Title>"'); process.exit(1); }
const out = `tools/models/build-${id}-model.mjs`;
if (fs.existsSync(out)) { console.error(`${out} already exists: edit it, or pick another id`); process.exit(1); }
const template = path.join(path.dirname(fileURLToPath(import.meta.url)), '../assets/template-model.mjs');
fs.writeFileSync(out, fs.readFileSync(template, 'utf8').replaceAll('__ID__', id).replaceAll("'__TITLE__'", () => JSON.stringify(title)).replaceAll('__TITLE__', () => title));
console.log('wrote', out);
