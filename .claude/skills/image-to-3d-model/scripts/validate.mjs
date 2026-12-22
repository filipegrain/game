// Runs the Khronos glTF validator on assets/models/<id>.glb. Run from the repo root: node validate.mjs <id> ...
// The validator is an npm package; it goes into a temp folder, never into the repo.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const dir = path.join(os.tmpdir(), 'gltf-validator-2.0.0-dev.3.10');
if (!fs.existsSync(path.join(dir, 'node_modules/gltf-validator'))) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
  execSync('npm i --ignore-scripts --no-audit --no-fund gltf-validator@2.0.0-dev.3.10', { cwd: dir, stdio: 'ignore' });
}
const { validateBytes } = createRequire(path.join(dir, 'package.json'))('gltf-validator');
for (const id of process.argv.slice(2)) {
  const { issues } = await validateBytes(new Uint8Array(fs.readFileSync(`assets/models/${id}.glb`)));
  console.log(`${id}.glb: ${issues.numErrors} errors, ${issues.numWarnings} warnings`);
  for (const m of issues.messages.filter(m => m.severity < 2)) console.log(' ', m.code, m.message, m.pointer || '');
  if (issues.numErrors) process.exitCode = 1;
}
