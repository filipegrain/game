// 2.5D top-down chunky retro pixel-art Kaijus & Bosses.
// Standard Kaijus: 64x64 -> 128x128; Wave Bosses: 96x96 -> 192x192; Final Boss (tyrant): 128x128 -> 256x256.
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
      if (cfg.core === 'cyan' || cfg.core === 'acid' || cfg.core === 'tyrant') {
        const cc = cfg.core === 'cyan' ? '#22d3ee' : cfg.core === 'acid' ? '#84cc16' : '#ff6b1a';
        const ch = cfg.core === 'cyan' ? '#ecfeff' : cfg.core === 'acid' ? '#ecfccb' : '#fef08a';
        g.ellipse(bx, ty + Math.round(ry * 0.85), Math.round(3 * S), Math.round(3.5 * S), cc);
        g.ellipse(bx, ty + Math.round(ry * 0.85), Math.round(1.5 * S), Math.round(2 * S), ch);
        if (cfg.core === 'cyan' || cfg.core === 'tyrant') {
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
    } else if (cfg.head === 'bull' || cfg.head === 'crown') {
      g.poly([[hx - Math.round(3 * S), hy - Math.round(2 * S)], [hx - Math.round(10 * S), hy - Math.round(10 * S)], [hx - Math.round(S), hy - Math.round(4 * S)]], cfg.spine);
      g.poly([[hx + Math.round(3 * S), hy - Math.round(2 * S)], [hx + Math.round(10 * S), hy - Math.round(10 * S)], [hx + Math.round(S), hy - Math.round(4 * S)]], cfg.spine);
      if (cfg.head === 'crown') {
        g.poly([[hx - Math.round(2 * S), hy - Math.round(4 * S)], [hx, hy - Math.round(11 * S)], [hx + Math.round(2 * S), hy - Math.round(4 * S)]], cfg.eye);
      }
    } else if (cfg.head === 'shark') {
      g.poly([[hx - Math.round(3 * S), hy - Math.round(3 * S)], [hx + Math.round(2 * S), hy - Math.round(3 * S)], [hx - Math.round(2 * S), hy - Math.round(10 * S)]], cfg.spine);
      if (dir <= 2) g.hline(hx - Math.round(2 * S), hx + Math.round(5 * S), hy + Math.round(3 * S), '#f8fafc');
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
      if (cfg.core === 'cyan' || cfg.core === 'tyrant') {
        g.hline(ex - Math.round(2 * S), ex + Math.round(3 * S), hy + Math.round(2.5 * S), cfg.eye);
      }
    }
  };

  const drawWings = () => {
    if (!cfg.wings) return;
    const wy = ty + Math.round(3 * S);
    const flap = col === 1 ? -Math.round(5 * S) : col === 2 ? Math.round(4 * S) : 0;
    if (dir === 0 || dir === 4) {
      for (const sgn of [-1, 1]) {
        g.poly([
          [cx + sgn * Math.round(5 * S), wy],
          [cx + sgn * Math.round(26 * S), wy - Math.round(14 * S) + flap],
          [cx + sgn * Math.round(22 * S), wy + Math.round(6 * S)],
          [cx + sgn * Math.round(15 * S), wy + Math.round(3 * S)],
          [cx + sgn * Math.round(11 * S), wy + Math.round(10 * S)],
          [cx + sgn * Math.round(6 * S), wy + Math.round(9 * S)],
        ], cfg.hi);
        g.poly([
          [cx + sgn * Math.round(7 * S), wy + Math.round(2 * S)],
          [cx + sgn * Math.round(23 * S), wy - Math.round(10 * S) + flap],
          [cx + sgn * Math.round(14 * S), wy + Math.round(6 * S)],
        ], cfg.dk);
        g.thickLine(cx + sgn * Math.round(5 * S), wy, cx + sgn * Math.round(26 * S), wy - Math.round(14 * S) + flap, 1.3 * S, cfg.spine);
      }
    } else {
      g.poly([
        [cx - Math.round(3 * S), wy],
        [cx - Math.round(23 * S), wy - Math.round(14 * S) + flap],
        [cx - Math.round(18 * S), wy + Math.round(6 * S)],
        [cx - Math.round(11 * S), wy + Math.round(3 * S)],
        [cx - Math.round(7 * S), wy + Math.round(9 * S)],
        [cx - Math.round(2 * S), wy + Math.round(8 * S)],
      ], cfg.hi);
      g.thickLine(cx - Math.round(3 * S), wy, cx - Math.round(23 * S), wy - Math.round(14 * S) + flap, 1.3 * S, cfg.spine);
    }
  };

  const drawArms = () => {
    const reach = atk ? Math.round(5 * S) : 0;
    const lax = dir === 0 ? cx - Math.round(tw * 0.5) - Math.round(2 * S) : cx - Math.round(4 * S);
    const rax = dir === 0 ? cx + Math.round(tw * 0.5) + Math.round(2 * S) : cx + Math.round(6 * S) + dirVec[0] * reach;
    const lay = ty + Math.round(5 * S);
    const ray = ty + Math.round(5 * S) + dirVec[1] * Math.round(reach * 0.6);

    if (cfg.arms === 'crab') {
      g.shadedEllipse(lax, lay + Math.round(5 * S), Math.round(6 * S), Math.round(7 * S), cfg.hi, cfg.spine, cfg.dk);
      g.shadedEllipse(rax + Math.round(2 * S), ray + Math.round(5 * S), Math.round(7 * S), Math.round(8 * S), cfg.hi, cfg.spine, cfg.dk);
      if (atk) g.ellipse(rax + Math.round(6 * S), ray + Math.round(5 * S), Math.round(4 * S), Math.round(3 * S), cfg.eye);
    } else {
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
        if (cfg.core === 'cyan' || cfg.core === 'tyrant') {
          const sx = rax + dirVec[0] * Math.round(6 * S), sy = ray + Math.round(6 * S) + dirVec[1] * Math.round(5 * S);
          g.poly([[sx - Math.round(4 * S), sy - Math.round(7 * S)], [sx + Math.round(7 * S), sy], [sx + Math.round(S), sy + Math.round(8 * S)], [sx + Math.round(3 * S), sy]], cfg.eye);
        } else if (cfg.core === 'acid') {
          g.ellipse(rax + dirVec[0] * Math.round(8 * S), ray + Math.round(4 * S), Math.round(4 * S), Math.round(3 * S), '#a3e635');
        }
      }
    }
  };

  if (dir <= 1) {
    drawTail(g, cx, legY + Math.round(2 * S), dir, cfg.dk, cfg.body, cfg.spine, Math.round(13 * S), 1.8 * S);
    drawWings();
    drawLegs();
    drawTorso();
    drawHead();
    drawArms();
  } else if (dir === 2) {
    drawTail(g, cx - Math.round(2 * S), legY + Math.round(2 * S), dir, cfg.dk, cfg.body, cfg.spine, Math.round(14 * S), 1.8 * S);
    drawWings();
    drawLegs();
    drawTorso();
    drawHead();
    drawArms();
  } else {
    drawArms();
    drawLegs();
    drawTorso();
    drawHead();
    drawWings();
    drawTail(g, cx, legY, dir, cfg.dk, cfg.body, cfg.spine, Math.round(14 * S), 1.8 * S);
  }
}

// KJ-03 Voidcrawler (96x96 -> 192x192): hunched subterranean horror with massive bone crown, multi-eyes & tentacles
function drawVoidcrawler(g, dir, col) {
  const cx = 48, footY = 82;
  const bob = col === 1 ? -1 : col === 2 ? 1 : 0;
  const atk = col === 3;
  const stride = col === 1 ? 4 : col === 2 ? -4 : 0;
  const dirVec = DIR_VECS[dir];

  // Organic hunched digging legs
  const ly = 57 + bob;
  if (dir === 0 || dir === 4) {
    for (const [lx, lift] of [[30, col === 1 ? -2 : 0], [66, col === 2 ? -2 : 0]]) {
      g.shadedEllipse(lx, ly + 8 + lift, 7, 11, '#3b2647', '#6d4c7d', '#1f1229');
      g.shadedEllipse(lx, footY - 3, 8, 4, '#2a1836', '#58386b', '#1a0f24');
      g.px(lx - 4, footY - 1, '#d6c2b4'); g.px(lx, footY - 1, '#d6c2b4'); g.px(lx + 4, footY - 1, '#d6c2b4');
    }
  } else {
    g.shadedEllipse(38 - stride, ly + 8, 7, 11, '#2a1836', '#58386b', '#1a0f24');
    g.shadedEllipse(57 + stride, ly + 10, 7, 11, '#3b2647', '#6d4c7d', '#1f1229');
  }

  // Hunched armored carapace dome
  const bodyX = cx + (dir === 2 ? -2 : 0);
  const bodyY = 44 + bob;
  g.shadedEllipse(bodyX, bodyY, dir === 2 ? 23 : 26, 20, '#4c355b', '#8e6f7e', '#261830');

  // Towering layered dorsal bone/chitin spikes
  const spikeCrown = [
    [-16, -8, -22, -26], [-8, -14, -10, -34], [0, -16, 0, -37], [8, -14, 10, -34], [16, -8, 22, -26],
  ];
  for (const [bx, by, tx, ty] of spikeCrown) {
    const sx = bodyX + Math.round(bx * (dir === 2 ? 0.7 : 1));
    const sy = bodyY + by;
    g.poly([[sx - 5, sy + 6], [sx + 5, sy + 6], [bodyX + Math.round(tx * (dir === 2 ? 0.7 : 1)), bodyY + ty]], '#a88c7d');
    g.line(sx, sy + 5, bodyX + Math.round(tx * (dir === 2 ? 0.7 : 1)), bodyY + ty, '#e2d5cc');
  }

  // Glowing purple flank pustules
  const pCount = dir === 4 ? 2 : 3;
  for (let i = 0; i < pCount; i++) {
    const px = bodyX + (dir === 0 ? (i - 1) * 14 : -10 + i * 9);
    const py = bodyY + 2 + (i % 2) * 5;
    g.ellipse(px, py, 3.5, 3.5, '#a855f7');
    g.px(px, py, '#f5d0fe');
  }

  // Multi-eye cluster + writhing facial tentacles on S / SE / E
  if (dir <= 2) {
    const fx = dir === 0 ? cx : dir === 1 ? cx + 8 : cx + 15;
    const fy = bodyY + 6;
    g.ellipse(fx, fy, 11, 8, '#3b1d4a');
    for (const [ex, ey] of [[-5, -3], [0, -4], [5, -3], [-3, 0], [3, 0]]) {
      g.ellipse(fx + ex, fy + ey, 2, 1.8, '#e879f9');
      g.px(fx + ex, fy + ey, '#fdf4ff');
    }
    for (const tx of [-7, -3, 1, 5]) {
      const sway = col === 1 ? -2 : col === 2 ? 2 : 0;
      g.thickLine(fx + tx, fy + 4, fx + tx + sway + (atk ? dirVec[0] * 6 : 0), fy + 16, 1.5, '#9d174d');
      g.px(fx + tx + sway + (atk ? dirVec[0] * 6 : 0), fy + 16, '#f472b6');
    }
  }

  // Organic armored digging fore-claws
  const drawDigClaw = (ax, sgn) => {
    g.shadedEllipse(ax, bodyY + 10, 6, 9, '#58386b', '#8e6f7e', '#1f1229');
    g.poly([[ax - 4, bodyY + 16], [ax + 4, bodyY + 16], [ax + sgn * 5, bodyY + 24], [ax, bodyY + 23]], '#d6c2b4');
  };
  drawDigClaw(cx + (dir === 0 ? 22 : dir === 1 ? 20 : dir === 2 ? 15 : 10), 1);
  if (dir === 0 || dir === 4) drawDigClaw(cx - 22, -1);

  // Corrupting purple spore cloud attack (col === 3)
  if (atk) {
    const sx = cx + dirVec[0] * 26, sy = bodyY + 6 + dirVec[1] * 14;
    g.ellipse(sx, sy, 9, 7, '#a855f7');
    g.ellipse(sx + dirVec[0] * 6, sy + dirVec[1] * 4, 6, 5, '#d946ef');
    g.ellipse(sx, sy, 3, 3, '#fae8ff');
  }
}

// KJ-02 Skyharbinger (96x96 -> 192x192, airborne): winged pterosaur/draconic flyer with sonic blast
function drawSkyharbinger(g, dir, col) {
  const cx = 48;
  const cy = 44 + (col === 1 ? -4 : col === 2 ? 4 : 0);
  const atk = col === 3;
  const wingY = col === 1 ? -16 : col === 2 ? 12 : -4;
  const dirVec = DIR_VECS[dir];

  drawTail(g, cx, cy + 12, dir, '#3f3440', '#785648', '#fb923c', 20, 2);

  // Scalloped bat/pterosaur wings (dark charcoal-slate + burnt-orange webbed membrane)
  if (dir === 0 || dir === 4) {
    for (const sgn of [-1, 1]) {
      g.poly([
        [cx + sgn * 4, cy - 2],
        [cx + sgn * 38, cy - 17 + wingY],
        [cx + sgn * 35, cy + 5 + Math.round(wingY * 0.4)],
        [cx + sgn * 26, cy + 2],
        [cx + sgn * 22, cy + 13],
        [cx + sgn * 14, cy + 7],
        [cx + sgn * 7, cy + 11],
      ], '#b45309');
      g.poly([
        [cx + sgn * 6, cy + 2],
        [cx + sgn * 34, cy - 12 + wingY],
        [cx + sgn * 20, cy + 10],
      ], '#ea580c');
      g.thickLine(cx + sgn * 4, cy - 2, cx + sgn * 38, cy - 17 + wingY, 2, '#334155');
      g.line(cx + sgn * 22, cy - 9 + Math.round(wingY * 0.5), cx + sgn * 22, cy + 13, '#475569');
      g.line(cx + sgn * 14, cy - 5 + Math.round(wingY * 0.3), cx + sgn * 14, cy + 7, '#475569');
    }
  } else {
    g.poly([
      [cx - 4, cy - 2], [cx - 35, cy - 19 + wingY], [cx - 30, cy + 5],
      [cx - 21, cy + 2], [cx - 17, cy + 11], [cx - 4, cy + 6],
    ], '#9a3412');
    g.poly([
      [cx + 2, cy - 4], [cx + 32, cy - 15 + wingY], [cx + 25, cy + 6],
      [cx + 16, cy + 2], [cx + 12, cy + 10], [cx + 2, cy + 4],
    ], '#ea580c');
    g.thickLine(cx - 4, cy - 2, cx - 35, cy - 19 + wingY, 2, '#334155');
    g.thickLine(cx + 2, cy - 4, cx + 32, cy - 15 + wingY, 2, '#475569');
  }

  g.shadedEllipse(cx, cy + 4, 8, 12, '#475569', '#94a3b8', '#1e293b');
  if (dir <= 2) g.ellipse(cx + dir * 2, cy + 4, 4, 7, '#fb923c');

  const hx = cx + dirVec[0] * 7, hy = cy - 10 + dirVec[1] * 3;
  g.shadedEllipse(hx, hy, 7, 5, '#475569', '#94a3b8', '#1e293b');
  g.poly([[hx, hy - 3], [hx - dirVec[0] * 10 - 3, hy - 14], [hx + 3, hy - 2]], '#fb923c');
  if (dir <= 2) {
    g.rect(hx + dirVec[0] * 2 - 2, hy - 1, 3, 2, '#fef08a');
    g.px(hx + dirVec[0] * 3, hy + 2, '#38bdf8');
  }

  g.line(cx - 4, cy + 15, cx - 6, cy + 23, '#94a3b8');
  g.line(cx + 4, cy + 15, cx + 6, cy + 23, '#94a3b8');

  if (atk) {
    for (let r = 1; r <= 3; r++) {
      const sx = hx + dirVec[0] * (r * 9);
      const sy = hy + 3 + dirVec[1] * (r * 7);
      g.ellipse(sx, sy, 3 + r, 2 + r, r % 2 ? '#fbbf24' : '#38bdf8');
      g.px(sx, sy, '#ecfeff');
    }
  }
}

export function buildKaijus() {
  const std = (scale, cfg) => buildSheet({
    cols: 4, rows: 5, cellW: 64, cellH: 64, upscale: 2, ox: 64, oy: 112, scale, outlineMaxY: 56,
    drawCell: (g, row, col) => drawBipedKaiju(g, 1, row, col, cfg),
  });

  const boss = (scale, cfg) => buildSheet({
    cols: 4, rows: 5, cellW: 96, cellH: 96, upscale: 2, ox: 96, oy: 170, scale, outlineMaxY: 85,
    drawCell: (g, row, col) => drawBipedKaiju(g, 1.5, row, col, cfg),
  });

  return {
    grunt: std(0.50, { body: '#7f1d1d', hi: '#dc2626', dk: '#450a0a', belly: '#334155', eye: '#fde047', spine: '#f97316', arms: 'claws' }),
    runner: std(0.44, { body: '#991b1b', hi: '#ef4444', dk: '#450a0a', belly: '#451a03', eye: '#fef08a', spine: '#fb923c', tall: 2, head: 'crest', arms: 'claws' }),
    brute: std(0.625, { body: '#334155', hi: '#926c52', dk: '#1e293b', belly: '#1e293b', eye: '#22d3ee', spine: '#cbd5e1', bulk: 3, tall: 2, head: 'plates', arms: 'claws', core: 'cyan' }),
    archer: std(0.48, { body: '#831843', hi: '#db2777', dk: '#500724', belly: '#3b0764', eye: '#bef264', spine: '#a3e635', head: 'crest', core: 'acid', arms: 'claws' }),
    sapper: std(0.52, { body: '#7c2d12', hi: '#ea580c', dk: '#431407', belly: '#292524', eye: '#fef08a', spine: '#fbbf24', bulk: 2, head: 'ram', arms: 'claws' }),
    shaman: std(0.52, { body: '#4c1d95', hi: '#7c3aed', dk: '#2e1065', belly: '#1e1b4b', eye: '#2dd4bf', spine: '#22d3ee', tall: 3, head: 'crest', core: 'cyan', arms: 'claws' }),
    carrier: std(0.54, { body: '#ca8a04', hi: '#facc15', dk: '#713f12', belly: '#854d0e', eye: '#ffffff', spine: '#fef08a', bulk: 1, tall: 1, head: 'crown', core: 'acid', arms: 'claws' }),

    warlord: boss(0.625, { body: '#7f1d1d', hi: '#dc2626', dk: '#3f0909', belly: '#1f2937', eye: '#fef08a', spine: '#fb923c', bulk: 4, tall: 2, head: 'bull', arms: 'claws', core: 'tyrant' }),
    necromancer: buildSheet({
      cols: 4, rows: 5, cellW: 96, cellH: 96, upscale: 2, ox: 96, oy: 170, scale: 0.625, outlineMaxY: 85,
      drawCell: (g, row, col) => drawVoidcrawler(g, row, col),
    }),
    stormcaller: buildSheet({
      cols: 4, rows: 5, cellW: 96, cellH: 96, upscale: 2, ox: 96, oy: 170, scale: 0.625, flyLift: 18, outlineMaxY: 85,
      drawCell: (g, row, col) => drawSkyharbinger(g, row, col),
    }),
    ravager: boss(0.625, { body: '#27272a', hi: '#c2410c', dk: '#18181b', belly: '#334155', eye: '#fde047', spine: '#f97316', bulk: 3, tall: 2, head: 'shark', arms: 'claws' }),
    siegebreaker: boss(0.625, { body: '#334155', hi: '#64748b', dk: '#1e293b', belly: '#0f172a', eye: '#fbbf24', spine: '#f59e0b', bulk: 5, tall: 1, head: 'ram', arms: 'crab', core: 'tyrant' }),

    tyrant: buildSheet({
      cols: 4, rows: 5, cellW: 128, cellH: 128, upscale: 2, ox: 128, oy: 228, scale: 0.625, outlineMaxY: 114,
      drawCell: (g, row, col) => drawBipedKaiju(g, 2.0, row, col, {
        body: '#3a2226', hi: '#b91c1c', dk: '#1c1013', belly: '#29171a',
        eye: '#fef08a', spine: '#fb923c', bulk: 4, tall: 3, head: 'crown', wings: true, arms: 'claws', core: 'tyrant',
      }),
    }),
  };
}
