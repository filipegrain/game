// Poses and draws the .glb models in one headless Chrome page. Shared by render-skin.mjs and atlas.mjs (the game's sprite sheets) and the
// image-to-3d-model skill (reference comparison). Needs Chrome or Edge (CHROME_PATH overrides) and network for three.js.

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findChrome } from '../chrome.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const VIEWER = fs.readFileSync(path.join(HERE, 'viewer.html'), 'utf8');   // the three.js version and the lights come from it

// Runs the body of an async function in a page and returns the string or canvas (as PNG bytes) it returns. The body sees
// `data` (sent as JSON), `loadImage(url)`, `canvas(w, h)` and `loadModel(base64)`, whose result is
//   { clips: { name: seconds }, draw(ctx, view, x, y, w, h) }
// view: { clip, t: seconds or u: 0..1, yaw, pitch: degrees, ppu: px per model unit, ox, oy: where in the tile the point
// between the feet lands, ss: supersampling, turn: { joint, deg } (that joint turned about the model's vertical axis, on top of the clip), hide: joints left out of this picture }. yaw 0 sees the front, 90 the model's left side. The light stays with the camera.
export async function inChrome(body, data = {}, { timeout = 90000 } = {}) {
  const importmap = VIEWER.match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
  const html = `<!doctype html><meta charset="utf-8">${importmap}<script type="module">
    const send = (kind, body) => fetch('/' + kind, { method: 'POST', body });
    try {
      const data = await (await fetch('/data')).json();
      ${PAGE}
      const out = await (async () => { ${body}
      })();
      await send('done', out instanceof HTMLCanvasElement ? await new Promise(r => out.toBlob(r, 'image/png')) : String(out ?? ''));
    } catch (e) { await send('error', e.stack || String(e)); }
  </script>`;
  const exe = findChrome();
  if (!exe) throw new Error('Chrome or Edge not found: set CHROME_PATH');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'model-render-'));
  let chrome, server, timer;
  try {
    return await new Promise((resolve, reject) => {
      server = http.createServer((req, res) => {
        if (req.method === 'POST') {
          const chunks = [];
          req.on('data', c => chunks.push(c)).on('end', () => {
            res.end();
            const got = Buffer.concat(chunks);
            if (req.url === '/done') resolve(got); else reject(new Error(`page: ${got}`));
          });
        } else if (req.url === '/data') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(data)); }
        else if (req.url === '/') { res.setHeader('content-type', 'text/html'); res.end(html); }
        else { res.statusCode = 404; res.end(); }
      }).listen(0, '127.0.0.1', () => {
        chrome = spawn(exe, ['--headless=new', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-first-run',
          '--no-default-browser-check', `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' });
        chrome.on('error', reject);
        timer = setTimeout(() => reject(new Error(`no answer from the page in ${timeout / 1000} s (three.js loads from jsDelivr: is the network up?)`)), timeout);
      });
    });
  } finally {
    clearTimeout(timer);
    server?.close();
    server?.closeAllConnections();
    if (chrome && chrome.exitCode === null) { const gone = new Promise(r => chrome.on('exit', r)); chrome.kill(); await gone; }
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* still locked: the system cleans its temp folder */ }
  }
}

const PAGE = `
  const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const loadImage = async src => { const i = new Image(); i.src = src; await i.decode(); return i; };
  async function loadModel(base64) {
    const THREE = await import('three');
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0, 0);
    const scene = new THREE.Scene();
    ${VIEWER.match(/<lights>.*\n([\s\S]*?)\n.*<\/lights>/)[1]}
    const gltf = await new GLTFLoader().parseAsync(Uint8Array.from(atob(base64), c => c.charCodeAt(0)).buffer, '');
    scene.add(gltf.scene);
    const mixer = new THREE.AnimationMixer(gltf.scene), clips = Object.fromEntries(gltf.animations.map(a => [a.name, a.duration]));
    const camera = new THREE.OrthographicCamera();
    let playing = null;
    return { clips, draw(ctx, v, x, y, w, h) {
      const { clip = 'idle', yaw = 0, pitch = 0, ppu, ox = w / 2, oy = h * 0.9, ss = 3, turn, hide = [] } = v;
      if (!(clip in clips)) throw new Error('no clip "' + clip + '" (has: ' + Object.keys(clips).join(', ') + ')');
      if (playing !== clip) { mixer.stopAllAction(); mixer.clipAction(gltf.animations.find(a => a.name === clip)).play(); playing = clip; }
      mixer.setTime(Math.min(v.t ?? (v.u || 0) * clips[clip], clips[clip] - 1e-4));
      // The mixer only writes what changed since its last frame, so the turned joint is put back after the picture.
      const o = turn && gltf.scene.getObjectByName(turn.joint), was = o && [o.position.clone(), o.quaternion.clone()];
      if (turn && !o) throw new Error('no joint "' + turn.joint + '" to turn');
      if (o) { const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion().setFromAxisAngle(up, turn.deg * Math.PI / 180); o.quaternion.premultiply(q); o.position.applyQuaternion(q); }
      gltf.scene.rotation.y = -yaw * Math.PI / 180;
      Object.assign(camera, { left: -ox / ppu, right: (w - ox) / ppu, top: oy / ppu, bottom: -(h - oy) / ppu, near: 0.1, far: 100 });
      const p = pitch * Math.PI / 180;
      camera.position.set(0, Math.sin(p) * 50, Math.cos(p) * 50);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      renderer.setSize(w * ss, h * ss, false);
      const hidden = hide.map(name => { const j = gltf.scene.getObjectByName(name); if (!j) throw new Error('no joint "' + name + '" to hide'); return j; }).filter(j => j.visible);
      for (const j of hidden) j.visible = false;
      renderer.render(scene, camera);
      for (const j of hidden) j.visible = true;
      if (o) { o.position.copy(was[0]); o.quaternion.copy(was[1]); }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(renderer.domElement, x, y, w, h);
    } };
  }
`;
