// 2.5D top-down chunky retro pixel-art Kaijus: 64x64 -> 128x128. The bosses are rendered from 3D models (tools/models/render-boss.mjs).
// Rows: 0=S, 1=SE, 2=E, 3=NE, 4=N. SW/W/NW mirror SE/E/NE via flipX.

import { buildSheet, DIR_VECS } from './canvas.mjs';

function drawTail(g, cx, y, dir, col, segCol, spikeCol, len, thick) {
  if (dir === 0) {
    g.thickLine(cx - 4, y, cx - Math.round(len * 0.55), y + 4, thick * 0.7, col);
    return;
  }
  const dirX = dir === 1 ? -1 : dir === 2 ? -1 : dir === 3 ? -0.75 : 0;
  const dirY = dir === 1 ? -0.15 : dir === 2 ? 0.35 : dir === 3 ? 0.7 : 0.9;
  const mx = cx + Math.round(dirX * len * 0.55);
  const my = y + Math.round(dirY * len * 0.55) - Math.round(thick);
  const x1 = cx + Math.round(dirX * len);
  const y1 = y + Math.round(dirY * len);
  g.thickLine(cx, y, mx, my, thick, col);
  g.thickLine(mx, my, x1, y1, thick * 0.55, col);
  g.line(cx, y - 1, mx, my - 1, segCol);
  g.px(mx, my - Math.round(thick), spikeCol);
  g.px(x1, y1, spikeCol);
}

function drawKaijuLeg(g, x, y, footY, S, cfg, dark) {
  const th = Math.round((footY - y) * 0.55);
  const main = dark ? cfg.dk : cfg.body;
  const hi = dark ? cfg.body : cfg.hi;
  // Muscular thigh + tapered lower shin + clawed foot
  g.shadedEllipse(x, y + Math.round(th * 0.4), Math.round(3.6 * S), Math.round(th * 0.65), main, hi, cfg.dk);
  g.poly([
    [x - Math.round(2.5 * S), y + th - Math.round(S)],
    [x + Math.round(2.5 * S), y + th - Math.round(S)],
    [x + Math.round(2.2 * S), footY - Math.round(2 * S)],
    [x - Math.round(2.2 * S), footY - Math.round(2 * S)],
  ], main);
  g.shadedEllipse(x, footY - Math.round(1.5 * S), Math.round(3.8 * S), Math.round(2 * S), cfg.belly, main, cfg.dk);
  g.px(x - Math.round(2.5 * S), footY - Math.round(S), cfg.spine);
  g.px(x, footY - Math.round(S), cfg.spine);
  g.px(x + Math.round(2.5 * S), footY - Math.round(S), cfg.spine);
}

// Generic 2.5D bipedal Kaiju renderer parameterized by pixel scale `S` (1 for 64x64, 1.5 for 96x96, 2 for 128x128)
function drawBipedKaiju(g, S, dir, col, cfg) {
  const cx = Math.round(32 * S);
  const footY = Math.round(54 * S);
  const bob = col === 1 ? -Math.round(S) : col === 2 ? Math.round(S) : 0;
  const atk = col === 3;
  const stride = col === 1 ? Math.round(3 * S) : col === 2 ? -Math.round(3 * S) : 0;

  const bulk = (cfg.bulk || 0) * S;
  const tall = (cfg.tall || 0) * S;
  const ty = Math.round(17 * S - tall) + bob;
  const th = Math.round(20 * S + tall * 0.5);
  const tw = Math.round(17 * S + bulk * 2);
  const legY = ty + th - Math.round(3 * S);

  const dirVec = DIR_VECS[dir];

  const drawLegs = () => {
    if (dir === 0 || dir === 4) {
      drawKaijuLeg(g, cx - Math.round(6 * S + bulk * 0.3), legY + (col === 1 ? -Math.round(S) : 0), footY, S, cfg, false);
      drawKaijuLeg(g, cx + Math.round(6 * S + bulk * 0.3), legY + (col === 2 ? -Math.round(S) : 0), footY, S, cfg, false);
    } else {
      drawKaijuLeg(g, cx - Math.round(3.5 * S) - stride, legY - Math.round(S), footY - Math.round(S), S, cfg, true);
      drawKaijuLeg(g, cx + Math.round(3.5 * S) + stride, legY + Math.round(S), footY, S, cfg, false);
    }
  };

  const drawTorso = () => {
    const rx = Math.round((dir === 2 ? tw * 0.38 : dir === 1 || dir === 3 ? tw * 0.45 : tw * 0.5));
    const ry = Math.round(th * 0.52);
    g.shadedEllipse(cx, ty + ry, rx, ry, cfg.body, cfg.hi, cfg.dk);
    // Jagged osteoderm shoulder plates
    if (dir === 0 || dir === 4) {
      for (const sgn of [-1, 1]) {
        g.poly([
          [cx + sgn * (rx - Math.round(2 * S)), ty + Math.round(4 * S)],
          [cx + sgn * (rx + Math.round(5 * S)), ty + Math.round(S)],
          [cx + sgn * (rx + Math.round(3 * S)), ty + Math.round(9 * S)],
        ], cfg.hi);
        g.line(cx + sgn * (rx - Math.round(S)), ty + Math.round(4 * S), cx + sgn * (rx + Math.round(5 * S)), ty + Math.round(S), cfg.spine);
      }
    }
    if (dir <= 2) {
      const bx = dir === 0 ? cx : dir === 1 ? cx + Math.round(2 * S) : cx + Math.round(3 * S);
      g.shadedEllipse(bx, ty + ry + Math.round(S), Math.round(rx * 0.55), Math.round(ry * 0.72), cfg.belly, cfg.body, cfg.dk);
      if (cfg.core === 'cyan' || cfg.core === 'acid') {
        const cc = cfg.core === 'cyan' ? '#22d3ee' : '#84cc16';
        const ch = cfg.core === 'cyan' ? '#ecfeff' : '#ecfccb';
        g.ellipse(bx, ty + Math.round(ry * 0.85), Math.round(3 * S), Math.round(3.5 * S), cc);
        g.ellipse(bx, ty + Math.round(ry * 0.85), Math.round(1.5 * S), Math.round(2 * S), ch);
        if (cfg.core === 'cyan') {
          g.line(bx - Math.round(4.5 * S), ty + Math.round(3.5 * S), bx - Math.round(S), ty + Math.round(7 * S), cc);
          g.line(bx + Math.round(4.5 * S), ty + Math.round(3.5 * S), bx + Math.round(S), ty + Math.round(7 * S), cc);
          g.line(bx - Math.round(4 * S), ty + Math.round(10 * S), bx - Math.round(S), ty + Math.round(12 * S), cc);
          g.line(bx + Math.round(4 * S), ty + Math.round(10 * S), bx + Math.round(S), ty + Math.round(12 * S), cc);
        }
      }
    }
    // Dorsal spine ridge on profile / back views
    if (dir >= 1) {
      const sx = dir === 4 ? cx : cx - Math.round(4 * S);
      for (let i = 0; i < 4; i++) {
        const sy = ty + Math.round((2 + i * 3.8) * S);
        g.poly([[sx - Math.round(2 * S), sy], [sx + Math.round(2 * S), sy], [sx - (dir === 4 ? 0 : Math.round(2 * S)), sy - Math.round(4.5 * S)]], cfg.spine);
      }
    }
  };

  const drawHead = () => {
    const hx = cx + (dir === 2 ? Math.round(4 * S) : dir === 1 || dir === 3 ? Math.round(2 * S) : 0);
    const hy = ty - Math.round(2 * S);
    g.shadedEllipse(hx, hy, Math.round(6 * S + bulk * 0.25), Math.round(5 * S), cfg.hi, cfg.spine, cfg.dk);
    if (dir === 2 || dir === 1) {
      // Snout jaw projection
      g.poly([[hx + Math.round(2 * S), hy - Math.round(2 * S)], [hx + Math.round(9 * S), hy + Math.round(S)], [hx + Math.round(2 * S), hy + Math.round(4 * S)]], cfg.hi);
    }
    if (cfg.head === 'crest') {
      g.poly([[hx - Math.round(3 * S), hy - Math.round(2 * S)], [hx + Math.round(3 * S), hy - Math.round(2 * S)], [hx, hy - Math.round(9 * S)]], cfg.spine);
    } else if (cfg.head === 'crown') {
      g.poly([[hx - Math.round(3 * S), hy - Math.round(2 * S)], [hx - Math.round(10 * S), hy - Math.round(10 * S)], [hx - Math.round(S), hy - Math.round(4 * S)]], cfg.spine);
      g.poly([[hx + Math.round(3 * S), hy - Math.round(2 * S)], [hx + Math.round(10 * S), hy - Math.round(10 * S)], [hx + Math.round(S), hy - Math.round(4 * S)]], cfg.spine);
      g.poly([[hx - Math.round(2 * S), hy - Math.round(4 * S)], [hx, hy - Math.round(11 * S)], [hx + Math.round(2 * S), hy - Math.round(4 * S)]], cfg.eye);
    } else if (cfg.head === 'ram') {
      g.bevelRect(hx - Math.round(6 * S), hy - Math.round(3 * S), Math.round(12 * S), Math.round(4 * S), cfg.spine, cfg.eye, cfg.dk);
    } else if (cfg.head === 'plates') {
      g.poly([[hx - Math.round(5 * S), hy], [hx - Math.round(2 * S), hy - Math.round(8 * S)], [hx, hy - Math.round(2 * S)]], cfg.hi);
      g.poly([[hx + Math.round(5 * S), hy], [hx + Math.round(2 * S), hy - Math.round(8 * S)], [hx, hy - Math.round(2 * S)]], cfg.hi);
    }
    if (dir <= 2) {
      const ex = dir === 0 ? hx : hx + Math.round(2 * S);
      g.rect(ex - Math.round(3 * S), hy - Math.round(S), Math.round(2 * S), Math.round(1.5 * S), cfg.eye);
      if (dir < 2) g.rect(ex + Math.round(1.5 * S), hy - Math.round(S), Math.round(2 * S), Math.round(1.5 * S), cfg.eye);
      if (cfg.core === 'cyan') {
        g.hline(ex - Math.round(2 * S), ex + Math.round(3 * S), hy + Math.round(2.5 * S), cfg.eye);
      }
    }
  };

  const drawArms = () => {
    const reach = atk ? Math.round(5 * S) : 0;
    const lax = dir === 0 ? cx - Math.round(tw * 0.5) - Math.round(2 * S) : cx - Math.round(4 * S);
    const rax = dir === 0 ? cx + Math.round(tw * 0.5) + Math.round(2 * S) : cx + Math.round(6 * S) + dirVec[0] * reach;
    const lay = ty + Math.round(5 * S);
    const ray = ty + Math.round(5 * S) + dirVec[1] * Math.round(reach * 0.6);

    const drawOrganicArm = (ax, ay, sgn) => {
      g.shadedEllipse(ax, ay + Math.round(3 * S), Math.round(3.5 * S + bulk * 0.2), Math.round(5 * S), cfg.body, cfg.hi, cfg.dk);
      g.poly([
        [ax - Math.round(2.5 * S), ay + Math.round(6 * S)],
        [ax + Math.round(2.5 * S), ay + Math.round(6 * S)],
        [ax + sgn * Math.round(4 * S), ay + Math.round(12 * S)],
        [ax, ay + Math.round(11 * S)],
      ], cfg.spine);
    };
    if (dir === 0 || dir === 4) drawOrganicArm(lax, lay, -1);
    drawOrganicArm(rax, ray, 1);
    if (atk) {
      if (cfg.core === 'cyan') {
        const sx = rax + dirVec[0] * Math.round(6 * S), sy = ray + Math.round(6 * S) + dirVec[1] * Math.round(5 * S);
        g.poly([[sx - Math.round(4 * S), sy - Math.round(7 * S)], [sx + Math.round(7 * S), sy], [sx + Math.round(S), sy + Math.round(8 * S)], [sx + Math.round(3 * S), sy]], cfg.eye);
      } else if (cfg.core === 'acid') {
        g.ellipse(rax + dirVec[0] * Math.round(8 * S), ray + Math.round(4 * S), Math.round(4 * S), Math.round(3 * S), '#a3e635');
      }
    }
  };

  if (dir <= 1) {
    drawTail(g, cx, legY + Math.round(2 * S), dir, cfg.dk, cfg.body, cfg.spine, Math.round(13 * S), 1.8 * S);
    drawLegs();
    drawTorso();
    drawHead();
    drawArms();
  } else if (dir === 2) {
    drawTail(g, cx - Math.round(2 * S), legY + Math.round(2 * S), dir, cfg.dk, cfg.body, cfg.spine, Math.round(14 * S), 1.8 * S);
    drawLegs();
    drawTorso();
    drawHead();
    drawArms();
  } else {
    drawArms();
    drawLegs();
    drawTorso();
    drawHead();
    drawTail(g, cx, legY, dir, cfg.dk, cfg.body, cfg.spine, Math.round(14 * S), 1.8 * S);
  }
}

export function buildKaijus() {
  const std = (scale, cfg) => buildSheet({
    cols: 4, rows: 5, cellW: 64, cellH: 64, upscale: 2, ox: 64, oy: 112, scale, outlineMaxY: 56,
    drawCell: (g, row, col) => drawBipedKaiju(g, 1, row, col, cfg),
  });

  return {
    grunt: std(0.50, { body: '#7f1d1d', hi: '#dc2626', dk: '#450a0a', belly: '#334155', eye: '#fde047', spine: '#f97316' }),
    runner: std(0.44, { body: '#991b1b', hi: '#ef4444', dk: '#450a0a', belly: '#451a03', eye: '#fef08a', spine: '#fb923c', tall: 2, head: 'crest' }),
    brute: std(0.625, { body: '#334155', hi: '#926c52', dk: '#1e293b', belly: '#1e293b', eye: '#22d3ee', spine: '#cbd5e1', bulk: 3, tall: 2, head: 'plates', core: 'cyan' }),
    archer: std(0.48, { body: '#831843', hi: '#db2777', dk: '#500724', belly: '#3b0764', eye: '#bef264', spine: '#a3e635', head: 'crest', core: 'acid' }),
    sapper: std(0.52, { body: '#7c2d12', hi: '#ea580c', dk: '#431407', belly: '#292524', eye: '#fef08a', spine: '#fbbf24', bulk: 2, head: 'ram' }),
    shaman: std(0.52, { body: '#4c1d95', hi: '#7c3aed', dk: '#2e1065', belly: '#1e1b4b', eye: '#2dd4bf', spine: '#22d3ee', tall: 3, head: 'crest', core: 'cyan' }),
    carrier: std(0.54, { body: '#ca8a04', hi: '#facc15', dk: '#713f12', belly: '#854d0e', eye: '#ffffff', spine: '#fef08a', bulk: 1, tall: 1, head: 'crown', core: 'acid' }),
  };
}
