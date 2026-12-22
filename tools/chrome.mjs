// Path of an installed Chrome or Edge (CHROME_PATH overrides), or undefined.
// Used by tools/models/render.mjs and the verify-castle-defense skill.

import fs from 'node:fs';
import path from 'node:path';

export function findChrome() {
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  return [process.env.CHROME_PATH,
    ...roots.map(r => path.join(r, 'Google/Chrome/Application/chrome.exe')),
    ...roots.map(r => path.join(r, 'Microsoft/Edge/Application/msedge.exe')),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && fs.existsSync(p));
}
