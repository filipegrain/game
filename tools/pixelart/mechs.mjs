// 2.5D top-down chunky retro pixel-art Mechs (64x64 -> 128x128, 32x32 -> 64x64 turret).
// Rows: 0=S, 1=SE, 2=E, 3=NE, 4=N. SW/W/NW mirror SE/E/NE via flipX.

import { buildSheet, DIR_VECS } from './canvas.mjs';

const PALETTES = {
  warrior: {
    main: '#2563eb', hi: '#60a5fa', dk: '#1e3a8a',
    trim: '#ea580c', trimHi: '#fb923c',
    steel: '#64748b', steelHi: '#cbd5e1', joint: '#1e293b',
    core: '#ff6b1a', coreHi: '#ffd166', coreWhite: '#fff7ed',
    visor: '#ff7a1a', visorHi: '#fde047',
    stencil: '#f8fafc',
  },
  mage: {
    main: '#5b21b6', hi: '#8b5cf6', dk: '#3b0764',
    trim: '#475569', trimHi: '#94a3b8',
    steel: '#475569', steelHi: '#94a3b8', joint: '#1e293b',
    core: '#06b6d4', coreHi: '#67e8f9', coreWhite: '#ecfeff',
    visor: '#22d3ee', visorHi: '#cffafe',
    stencil: '#e2e8f0',
  },
  archer: {
    main: '#15803d', hi: '#4ade80', dk: '#14532d',
    trim: '#84cc16', trimHi: '#bef264',
    steel: '#334155', steelHi: '#94a3b8', joint: '#0f172a',
    core: '#eab308', coreHi: '#fef08a', coreWhite: '#fefce8',
    visor: '#facc15', visorHi: '#fef9c3',
    stencil: '#f8fafc',
  },
  engineer: {
    main: '#d97706', hi: '#fbbf24', dk: '#92400e',
    trim: '#f59e0b', trimHi: '#fde68a',
    steel: '#475569', steelHi: '#cbd5e1', joint: '#1e293b',
    core: '#06b6d4', coreHi: '#67e8f9', coreWhite: '#ecfeff',
    visor: '#22d3ee', visorHi: '#a5f3fc',
    stencil: '#f8fafc',
  },
};

function drawLeg(g, x, y, w, h, p, bootW) {
  g.bevelRect(x, y, w, h - 3, p.dk, p.main, p.joint);
  g.rect(x + 1, y + 2, Math.max(2, w - 2), 3, p.steelHi);
  g.rect(x + 1, y + 3, Math.max(1, w - 3), 1, p.trim);
  // Heavy mech boot (2.5D top highlight + dark sole)
  const bx = x - Math.floor((bootW - w) / 2);
  const by = y + h - 4;
  g.bevelRect(bx, by, bootW, 5, p.steel, p.steelHi, p.joint);
  g.hline(bx, bx + bootW - 1, by + 4, p.joint);
}

// Per-mech geometry and part renderers keyed by hero id; each part receives the frame context `f`.
const MECH_PARTS = {
  warrior: {
    torsoW: 20, torsoH: 14, baseTy: 19, baseHy: 11, heavy: true,
    head(f, cx, vc) {
      const { g, hy, dir, p } = f;
      // Bulwark collar & recessed dome helmet
      g.bevelRect(cx - 8, hy + 4, 16, 5, p.dk, p.steelHi, p.joint);
      const hx = dir === 2 ? cx - 4 : dir === 1 || dir === 3 ? cx - 5 : cx - 6;
      g.bevelRect(hx, hy - 2, 11, 9, p.steel, p.steelHi, p.dk);
      g.rect(hx + 2, hy - 3, 7, 2, p.hi);
      if (dir <= 1) {
        const vx = dir === 0 ? hx + 2 : hx + 4;
        g.rect(vx, hy + 2, 6, 3, p.joint);
        g.hline(vx + 1, vx + 4, hy + 3, vc);
      } else if (dir === 2) {
        g.rect(hx + 6, hy + 2, 5, 3, p.joint);
        g.hline(hx + 7, hx + 10, hy + 3, vc);
      } else {
        g.rect(hx + 2, hy + 2, 6, 3, p.dk);
      }
    },
    backpack(f, bx, bw, topY) {
      const { g, dir, p } = f;
      g.bevelRect(bx, topY, bw, 13, p.steel, p.steelHi, p.dk);
      if (dir >= 3) {
        g.rect(bx + 3, topY + 4, 4, 6, p.joint);
        g.rect(bx + bw - 7, topY + 4, 4, 6, p.joint);
        g.rect(bx + 4, topY + 5, 2, 4, p.core);
        g.rect(bx + bw - 6, topY + 5, 2, 4, p.core);
      }
    },
    shoulder(f, sx, sy, side) {
      const { g, dir, p } = f;
      g.bevelRect(sx, sy, 9, 9, p.main, p.hi, p.dk);
      g.hline(sx + 1, sx + 7, sy + 7, p.trim);
      if (side === 'near' && dir <= 2) g.rect(sx + 2, sy + 2, 4, 3, p.stencil);
    },
    weaponArm(f, ax, ay, dx, dy) {
      const { g, dir, p, atk } = f;
      // Right arm + Blazing Plasma Blade
      g.bevelRect(ax - 3, ay, 6, 9, p.steel, p.steelHi, p.dk);
      const hx = ax + dx * 3, hy = ay + 8 + dy * 2;
      const len = atk ? 17 : 13;
      const bx = hx + (dir === 0 ? 5 : dx * len), by = hy + (dir === 0 ? 7 : dy * Math.round(len * 0.75) - (atk ? 2 : 0));
      g.thickLine(hx, hy, bx, by, 1.4, p.core);
      g.line(hx, hy, bx, by, p.coreHi);
      g.line(hx + 1, hy, bx - dx, by - dy, p.coreWhite);
      if (atk) {
        // Sweeping crescent pixel slash
        g.poly([[bx - 3, by - 7], [bx + 6, by], [bx + 1, by + 9], [bx + 3, by]], p.coreHi);
        g.line(bx + 2, by - 5, bx + 6, by + 2, p.coreWhite);
      }
    },
    offHandArm(f, ax, ay) {
      const { g, p } = f;
      // Heavy cobalt & steel Riot Buckler Shield
      g.bevelRect(ax - 4, ay + 1, 7, 12, p.main, p.steelHi, p.dk);
      g.vline(ax - 2, ay + 3, ay + 10, p.hi);
      g.rect(ax - 1, ay + 5, 2, 3, p.trimHi);
    },
    skillFx(f) {
      const { g, cx, ty, p } = f;
      // Ciclone de Plasma ring around waist/legs so head stays clear
      for (let a = 0; a < 14; a++) {
        const ang = (a / 14) * Math.PI * 2;
        if (Math.sin(ang) < -0.55) continue;
        const rx = cx + Math.round(Math.cos(ang) * 21);
        const ry = ty + 14 + Math.round(Math.sin(ang) * 9);
        g.ellipse(rx, ry, 2.4, 1.5, a % 2 === 0 ? p.coreHi : p.core);
        g.px(rx, ry, p.coreWhite);
      }
    },
  },
  mage: {
    torsoW: 17, torsoH: 14, baseTy: 19, baseHy: 11, heavy: false,
    head(f, cx, vc) {
      const { g, hy, dir, p } = f;
      // Angular V-crest artillery head
      const ox = dir === 2 ? 2 : dir === 1 || dir === 3 ? 1 : 0;
      g.bevelRect(cx - 5 + ox, hy - 1, 10, 8, p.main, p.hi, p.dk);
      // V-crest swept horns
      if (dir === 0 || dir === 4) {
        g.poly([[cx - 5, hy + 1], [cx - 9, hy - 6], [cx - 4, hy - 1]], p.steelHi);
        g.poly([[cx + 5, hy + 1], [cx + 9, hy - 6], [cx + 4, hy - 1]], p.steelHi);
      } else {
        g.poly([[cx - 3 + ox, hy], [cx - 7 + ox, hy - 6], [cx - 1 + ox, hy - 1]], p.steelHi);
        g.poly([[cx + 3 + ox, hy], [cx + 6 + ox, hy - 5], [cx + 4 + ox, hy]], p.hi);
      }
      if (dir <= 2) {
        const vx = dir === 0 ? cx - 3 : dir === 1 ? cx - 1 : cx + 1;
        g.rect(vx, hy + 2, 6, 3, p.joint);
        g.hline(vx + 1, vx + 4, hy + 3, vc);
      }
    },
    backpack(f, bx, bw, topY) {
      const { g, cx, dir, p, pulse } = f;
      g.bevelRect(bx, topY + 1, bw, 12, p.steel, p.steelHi, p.joint);
      if (dir >= 3) {
        g.rect(cx - 3, topY + 4, 6, 5, p.core);
        g.rect(cx - 2, topY + 5, 4, 3, pulse ? p.coreWhite : p.coreHi);
      }
    },
    shoulder(f, sx, sy) {
      const { g, p, pulse, skill } = f;
      // Twin tall vertical ribbed Tesla coils
      g.bevelRect(sx, sy + 2, 7, 7, p.main, p.hi, p.dk);
      const cx = sx + 3;
      g.rect(cx - 2, sy - 9, 5, 11, p.steelHi);
      g.rect(cx - 1, sy - 9, 3, 10, p.core);
      for (let ry = sy - 8; ry <= sy; ry += 3) {
        g.hline(cx - 3, cx + 3, ry, pulse || skill ? p.coreWhite : p.coreHi);
      }
      g.px(cx, sy - 10, p.coreWhite);
    },
    weaponArm(f, ax, ay, dx, dy) {
      const { g, p, atk, skl } = f;
      // Forearm plasma/cryo emitter gauntlet
      g.bevelRect(ax - 3, ay, 6, 9, p.steel, p.steelHi, p.dk);
      g.rect(ax - 2 + dx * 2, ay + 6 + dy * 2, 5, 4, p.main);
      g.rect(ax - 1 + dx * 3, ay + 8 + dy * 2, 3, 3, atk || skl ? p.coreWhite : p.coreHi);
    },
    offHandArm(f, ax, ay) {
      const { g, p, col } = f;
      g.bevelRect(ax - 3, ay, 5, 8, p.steel, p.steelHi, p.dk);
      g.rect(ax - 2, ay + 7, 4, 3, col >= 4 ? p.coreWhite : p.coreHi);
    },
    skillFx(f) {
      const { g, cx, ty, hy, dir, p } = f;
      // Crackling Arco Tesla lightning + plasma orb
      g.line(cx - 10, hy - 6, cx - 19, hy - 2, p.coreWhite);
      g.line(cx - 19, hy - 2, cx - 14, hy + 6, p.coreHi);
      g.line(cx + 10, hy - 6, cx + 19, hy - 1, p.coreWhite);
      g.line(cx + 19, hy - 1, cx + 15, hy + 7, p.coreHi);
      g.ellipse(cx + (dir === 2 ? 14 : 0), ty + 10, 4, 4, p.core);
      g.ellipse(cx + (dir === 2 ? 14 : 0), ty + 10, 2, 2, p.coreWhite);
    },
  },
  archer: {
    torsoW: 16, torsoH: 14, baseTy: 19, baseHy: 11, heavy: false,
    head(f, cx, vc) {
      const { g, hy, dir, p } = f;
      // Sleek Longshot recon head with swept V-fins & tall radar antenna
      const ox = dir === 2 ? 2 : dir === 1 || dir === 3 ? 1 : 0;
      g.bevelRect(cx - 5 + ox, hy, 10, 7, p.main, p.hi, p.dk);
      // Swept V-fins
      if (dir === 0 || dir === 4) {
        g.poly([[cx - 4, hy + 1], [cx - 10, hy - 5], [cx - 2, hy]], p.trim);
        g.poly([[cx + 4, hy + 1], [cx + 10, hy - 5], [cx + 2, hy]], p.trim);
      } else {
        g.poly([[cx + ox, hy + 1], [cx - 9 + ox, hy - 5], [cx - 3 + ox, hy + 2]], p.trimHi);
        g.poly([[cx + 2 + ox, hy], [cx - 4 + ox, hy - 6], [cx + 3 + ox, hy + 1]], p.main);
      }
      // Tall comms antenna
      g.vline(cx + 3 + ox, hy - 8, hy, p.steelHi);
      g.px(cx + 3 + ox, hy - 8, p.visorHi);
      if (dir <= 2) {
        const vx = dir === 0 ? cx - 3 : dir === 1 ? cx - 1 : cx + 1;
        g.rect(vx, hy + 2, 6, 3, p.joint);
        g.hline(vx + 1, vx + 5, hy + 3, vc);
      }
    },
    backpack(f, bx, _bw, topY) {
      const { g, cx, dir, p } = f;
      // Twin angled neon-lime thruster wing-fins
      if (dir === 4 || dir === 3) {
        g.poly([[cx - 3, topY + 2], [cx - 14, topY - 4], [cx - 11, topY + 8], [cx - 3, topY + 10]], p.steel);
        g.poly([[cx + 3, topY + 2], [cx + 14, topY - 4], [cx + 11, topY + 8], [cx + 3, topY + 10]], p.steel);
        g.line(cx - 12, topY + 6, cx - 14, topY + 15, p.trimHi);
        g.line(cx - 11, topY + 6, cx - 13, topY + 14, p.coreWhite);
        g.line(cx + 12, topY + 6, cx + 14, topY + 15, p.trimHi);
        g.line(cx + 11, topY + 6, cx + 13, topY + 14, p.coreWhite);
        g.rect(cx - 3, topY + 3, 6, 7, p.trim);
      } else {
        g.poly([[bx + 2, topY + 2], [bx - 8, topY - 3], [bx - 5, topY + 9], [bx + 2, topY + 10]], p.steel);
        g.line(bx - 6, topY + 7, bx - 9, topY + 15, p.trimHi);
        g.line(bx - 5, topY + 7, bx - 8, topY + 14, p.coreWhite);
      }
    },
    shoulder(f, sx, sy) {
      const { g, p, skill } = f;
      // Angled shoulder + compact 4-tube micro-missile pod
      g.bevelRect(sx, sy + 1, 7, 6, p.main, p.hi, p.dk);
      g.bevelRect(sx + 1, sy - 5, 6, 6, p.steel, p.steelHi, p.joint);
      g.px(sx + 2, sy - 3, skill ? p.coreWhite : p.core);
      g.px(sx + 4, sy - 3, skill ? p.coreWhite : p.core);
      g.px(sx + 2, sy - 1, p.trimHi);
      g.px(sx + 4, sy - 1, p.trimHi);
    },
    weaponArm(f, ax, ay, dx, dy) {
      const { g, dir, p, atk, skl } = f;
      // Forearm Electromagnetic Railgun pod
      g.bevelRect(ax - 2, ay, 5, 7, p.steel, p.steelHi, p.dk);
      const gx = ax + dx * 2, gy = ay + 5 + dy;
      const tx = gx + dx * 10, ty = gy + Math.round(dy * 6) + (dir === 0 ? 6 : 0);
      g.thickLine(gx, gy, tx, ty, 1.3, p.steelHi);
      g.line(gx, gy, tx, ty, p.joint);
      g.px(tx, ty, atk || skl ? p.coreWhite : p.trimHi);
      if (atk) {
        const fx = tx + (dir === 0 ? 0 : dx * 7), fy = ty + (dir === 0 ? 6 : dy * 5);
        g.line(tx, ty, fx, fy, p.coreHi);
        g.px(fx, fy, p.coreWhite);
      }
    },
    offHandArm(f, ax, ay) {
      const { g, dir, p, col } = f;
      const dirVec = DIR_VECS[dir];
      g.bevelRect(ax - 2, ay, 5, 7, p.steel, p.steelHi, p.dk);
      const tx = ax + dirVec[0] * 10, ty = ay + 6 + Math.round(dirVec[1] * 6) + (dir === 0 ? 5 : 0);
      g.thickLine(ax, ay + 5, tx, ty, 1.2, p.steelHi);
      g.px(tx, ty, col >= 4 ? p.coreWhite : p.trimHi);
    },
    skillFx(f) {
      const { g, cx, ty, p } = f;
      // Micro-missile flares from shoulders
      g.line(cx - 10, ty - 6, cx - 18, ty - 13, p.coreHi);
      g.px(cx - 19, ty - 14, p.coreWhite);
      g.line(cx + 10, ty - 6, cx + 18, ty - 13, p.coreHi);
      g.px(cx + 19, ty - 14, p.coreWhite);
    },
  },
  engineer: {
    torsoW: 22, torsoH: 13, baseTy: 21, baseHy: 13, heavy: true,
    head(f, cx, vc) {
      const { g, hy, dir, p } = f;
      // Forja Naval armored welding dome
      const ox = dir === 2 ? 1 : 0;
      g.bevelRect(cx - 7 + ox, hy + 4, 14, 4, p.dk, p.hi, p.joint);
      g.shadedEllipse(cx + ox, hy + 2, 6, 5, p.main, p.hi, p.dk);
      g.rect(cx - 3 + ox, hy - 3, 6, 2, p.steelHi);
      if (dir <= 2) {
        const vx = dir === 0 ? cx - 4 : dir === 1 ? cx - 2 : cx;
        g.rect(vx, hy + 1, 7, 3, p.joint);
        g.hline(vx + 1, vx + 5, hy + 2, vc);
      }
    },
    backpack(f, bx, bw, topY) {
      const { g, dir, p, pulse, skill } = f;
      // Broadhorn/Forja Naval twin-vented orange furnace backpack + copper hoses
      g.bevelRect(bx, topY, bw, 14, p.dk, p.main, p.joint);
      if (dir >= 3) {
        g.rect(bx + 3, topY + 3, 5, 7, p.joint);
        g.rect(bx + bw - 8, topY + 3, 5, 7, p.joint);
        g.rect(bx + 4, topY + 4, 3, 5, pulse || skill ? p.trimHi : p.trim);
        g.rect(bx + bw - 7, topY + 4, 3, 5, pulse || skill ? p.trimHi : p.trim);
        g.thickLine(bx + 2, topY + 12, bx + 4, topY + 16, 1, p.trimHi);
        g.thickLine(bx + bw - 3, topY + 12, bx + bw - 5, topY + 16, 1, p.trimHi);
      } else {
        g.rect(bx + 1, topY + 4, 3, 6, p.trim);
        g.thickLine(bx + 2, topY + 12, bx + 8, topY + 15, 1, p.trimHi);
      }
    },
    shoulder(f, sx, sy, side) {
      const { g, dir, p, pulse, skill } = f;
      // Forja Naval: left-shoulder sensor/turret pod, right chunky copper pauldron
      if (side === 'left' || (dir >= 1 && dir <= 3 && side === 'far')) {
        g.bevelRect(sx, sy + 1, 8, 7, p.steel, p.steelHi, p.joint);
        g.bevelRect(sx + 1, sy - 6, 6, 7, p.steelHi, '#e2e8f0', p.steel);
        g.rect(sx + 2, sy - 4, 3, 3, pulse || skill ? p.coreWhite : p.core);
        g.vline(sx + 5, sy - 9, sy - 5, p.steelHi);
      } else {
        g.bevelRect(sx, sy, 9, 9, p.main, p.hi, p.dk);
        g.hline(sx + 1, sx + 7, sy + 7, p.core);
        if (dir <= 2) g.rect(sx + 2, sy + 2, 4, 3, p.stencil);
      }
    },
    weaponArm(f, ax, ay, dx, dy) {
      const { g, cx, dir, p, atk, skl } = f;
      // Forja Naval heavy two-handed / underslung Arc-Plasma Siege Launcher
      g.bevelRect(ax - 3, ay, 6, 8, p.steel, p.steelHi, p.dk);
      if (dir === 0) {
        // Wide underslung siege cannon across the front waist
        g.bevelRect(cx - 11, ay + 4, 24, 6, p.steel, p.steelHi, p.joint);
        g.rect(cx - 5, ay + 5, 11, 4, p.core);
        g.hline(cx - 4, cx + 4, ay + 6, atk || skl ? p.coreWhite : p.coreHi);
        g.rect(cx + 11, ay + 4, 4, 6, p.steelHi);
        g.rect(cx + 13, ay + 5, 2, 4, atk || skl ? p.coreWhite : p.coreHi);
        g.thickLine(cx - 12, ay + 5, cx - 10, ay - 2, 1.1, p.trimHi);
        if (atk) {
          g.ellipse(cx + 18, ay + 7, 4, 3, p.coreHi);
          g.ellipse(cx + 18, ay + 7, 2, 2, p.coreWhite);
        }
      } else {
        const gx = ax + dx * 1, gy = ay + 5 + dy;
        const tx = gx + dx * 14, ty = gy + Math.round(dy * 7);
        g.thickLine(gx - dx * 3, gy, tx, ty, 2.5, p.steel);
        g.thickLine(gx - dx * 2, gy - 1, tx - dx, ty - 1, 1.5, p.steelHi);
        g.line(gx, gy, tx - dx * 2, ty, p.coreHi);
        g.rect(tx - 1, ty - 1, 4, 4, atk || skl ? p.coreWhite : p.core);
        if (atk) {
          g.ellipse(tx + dx * 5, ty + dy * 3, 4, 3, p.coreHi);
          g.ellipse(tx + dx * 5, ty + dy * 3, 2, 2, p.coreWhite);
        }
      }
    },
    offHandArm(f, ax, ay) {
      const { g, p } = f;
      g.bevelRect(ax - 3, ay, 5, 8, p.steel, p.steelHi, p.dk);
      g.rect(ax - 2, ay + 6, 4, 3, p.main);
      g.px(ax, ay + 7, p.coreHi);
    },
    skillFx(f) {
      const { g, cx, ty, p } = f;
      // Forja Naval EMP / Solar surge halo
      g.ellipse(cx, ty + 6, 17, 9, '#22d3ee44');
      g.hline(cx - 16, cx + 16, ty + 12, p.coreHi);
      g.px(cx - 16, ty + 11, p.coreWhite);
      g.px(cx + 16, ty + 11, p.coreWhite);
    },
  },
};

function drawBackpack(parts, f) {
  if (f.dir === 0) return; // hidden behind chest on straight S
  const bx = f.dir === 1 ? f.cx - 12 : f.dir === 2 ? f.cx - 13 : f.dir === 3 ? f.cx - 10 : f.cx - 9;
  const bw = f.dir === 2 ? 8 : 18;
  parts.backpack(f, bx, bw, f.ty + 1);
}

function drawHeroFrame(g, key, dir, col) {
  const p = PALETTES[key];
  const parts = MECH_PARTS[key];
  const cx = 32;
  const bob = col === 1 ? 1 : col === 2 || col === 3 ? -1 : 0;
  const pulse = col === 1 || col === 5;
  const skill = col === 5;
  const vc = pulse ? p.visorHi : p.visor;

  const { torsoW, torsoH, heavy } = parts;
  const ty = parts.baseTy + bob;
  const hy = parts.baseHy + bob;
  const legY = ty + torsoH + 1;
  const legH = 54 - legY; // bottom of boots lands at ~53, outline at 54..55 -> 112px
  const f = { g, cx, dir, col, p, pulse, skill, atk: col === 4, skl: skill, ty, hy };
  const [dx, dy] = DIR_VECS[dir];

  const stride = col === 2 ? 3 : col === 3 ? -3 : 0;
  const lLegLift = col === 2 ? -2 : 0;
  const rLegLift = col === 3 ? -2 : 0;
  const legW = heavy ? 6 : 5;
  const bootW = heavy ? 8 : 7;

  const drawLegs = () => {
    if (dir === 0 || dir === 4) {
      drawLeg(g, cx - legW - 2, legY + lLegLift, legW, legH, p, bootW);
      drawLeg(g, cx + 2, legY + rLegLift, legW, legH, p, bootW);
    } else if (dir === 1 || dir === 3) {
      const fx = dir === 1 ? cx - 6 + Math.round(-stride * 0.6) : cx - 5 + Math.round(stride * 0.6);
      const nx = dir === 1 ? cx + 1 + Math.round(stride * 0.7) : cx + 1 + Math.round(-stride * 0.7);
      drawLeg(g, fx, legY - 1 + rLegLift, legW, legH, p, bootW);
      drawLeg(g, nx, legY + 1 + lLegLift, legW, legH, p, bootW);
    } else {
      // E profile
      drawLeg(g, cx - 3 - stride, legY - 1 + rLegLift, legW + 1, legH, p, bootW + 1);
      drawLeg(g, cx - 2 + stride, legY + 1 + lLegLift, legW + 1, legH, p, bootW + 1);
    }
  };

  const drawTorso = () => {
    const w = dir === 2 ? Math.round(torsoW * 0.72) : dir === 1 || dir === 3 ? Math.round(torsoW * 0.88) : torsoW;
    const x0 = cx - Math.floor(w / 2);
    // Waist / pelvis
    g.bevelRect(cx - Math.floor(w * 0.35), ty + torsoH - 2, Math.round(w * 0.7), 4, p.joint, p.steel, p.joint);
    // Main armored chest (2.5D top highlight + dark underside)
    g.bevelRect(x0, ty, w, torsoH, p.main, p.hi, p.dk);
    g.rect(x0 + 2, ty + 2, Math.max(4, w - 4), torsoH - 5, p.dk);
    g.hline(x0 + 2, x0 + w - 3, ty + 1, p.hi);
    // Glowing reactor core on front/3-4 front
    if (dir <= 2) {
      const coreX = dir === 0 ? cx - 2 : dir === 1 ? cx : cx + Math.floor(w * 0.2);
      const cw = dir === 2 ? 3 : 4;
      g.rect(coreX, ty + 4, cw, 4, p.core);
      g.rect(coreX + 1, ty + 5, Math.max(1, cw - 2), 2, pulse ? p.coreWhite : p.coreHi);
    }
  };

  // Directional depth order
  if (dir === 0) {
    drawLegs();
    drawTorso();
    parts.shoulder(f, cx - Math.floor(torsoW / 2) - 6, ty - 2, 'left');
    parts.shoulder(f, cx + Math.floor(torsoW / 2) - 1, ty - 2, 'near');
    parts.offHandArm(f, cx - Math.floor(torsoW / 2) - 4, ty + 6);
    parts.weaponArm(f, cx + Math.floor(torsoW / 2) + 2, ty + 6, dx, dy);
    parts.head(f, cx, vc);
  } else if (dir === 1) {
    drawBackpack(parts, f);
    parts.shoulder(f, cx - 12, ty - 2, 'far');
    parts.offHandArm(f, cx - 10, ty + 6);
    drawLegs();
    drawTorso();
    parts.head(f, cx + 1, vc);
    parts.shoulder(f, cx + 4, ty - 1, 'near');
    parts.weaponArm(f, cx + 8, ty + 7, dx, dy);
  } else if (dir === 2) {
    drawLegs();
    parts.shoulder(f, cx - 2, ty - 2, 'far');
    parts.offHandArm(f, cx + 5, ty + 6);
    drawBackpack(parts, f);
    drawTorso();
    parts.head(f, cx + 2, vc);
    parts.shoulder(f, cx - 5, ty - 1, 'near');
    parts.weaponArm(f, cx + 1, ty + 7, dx, dy);
  } else if (dir === 3) {
    parts.offHandArm(f, cx + 9, ty + 4);
    parts.weaponArm(f, cx + 7, ty + 6, dx, dy);
    drawLegs();
    drawTorso();
    parts.shoulder(f, cx + 4, ty - 2, 'far');
    parts.shoulder(f, cx - 12, ty - 1, 'near');
    parts.head(f, cx + 1, vc);
    drawBackpack(parts, f);
  } else {
    parts.offHandArm(f, cx - Math.floor(torsoW / 2) - 4, ty + 5);
    parts.weaponArm(f, cx + Math.floor(torsoW / 2) + 2, ty + 5, dx, dy);
    drawLegs();
    drawTorso();
    parts.shoulder(f, cx - Math.floor(torsoW / 2) - 6, ty - 2, 'left');
    parts.shoulder(f, cx + Math.floor(torsoW / 2) - 1, ty - 2, 'near');
    parts.head(f, cx, vc);
    drawBackpack(parts, f);
  }

  // Signature skill VFX overlay (col === 5)
  if (skill) parts.skillFx(f);
}

export function buildHeroMechs() {
  const out = {};
  for (const key of Object.keys(MECH_PARTS)) {
    out[key] = buildSheet({
      cols: 6, rows: 5, cellW: 64, cellH: 64, upscale: 2,
      ox: 64, oy: 112, outlineMaxY: 56,
      drawCell: (g, row, col) => drawHeroFrame(g, key, row, col),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Allied Patrol Mechs, Stone Golem, and 32x32->64x64 Autonomous Plasma Turret
// ---------------------------------------------------------------------------
function drawAllyUnit(g, kind, dir, col) {
  const cx = 32;
  const bob = col === 1 ? -1 : col === 2 ? 1 : 0;
  const atk = col === 3;
  const stride = col === 1 ? 2 : col === 2 ? -2 : 0;

  const cfg = kind === 'golem'
    ? { main: '#475569', hi: '#94a3b8', dk: '#1e293b', glow: '#fbbf24', w: 18, h: 15, legW: 6 }
    : kind === 'ally_archer'
      ? { main: '#0284c7', hi: '#7dd3fc', dk: '#0c4a6e', glow: '#38bdf8', w: 13, h: 12, legW: 4 }
      : { main: '#2563eb', hi: '#93c5fd', dk: '#1e3a8a', glow: '#22d3ee', w: 14, h: 12, legW: 4 };

  const ty = (kind === 'golem' ? 19 : 23) + bob;
  const legY = ty + cfg.h;
  const legH = 54 - legY;
  const dirVec = DIR_VECS[dir];

  // Legs
  if (dir === 0 || dir === 4) {
    g.bevelRect(cx - cfg.legW - 2, legY + (col === 1 ? -1 : 0), cfg.legW, legH, cfg.dk, cfg.main, '#0f172a');
    g.bevelRect(cx + 2, legY + (col === 2 ? -1 : 0), cfg.legW, legH, cfg.dk, cfg.main, '#0f172a');
  } else {
    g.bevelRect(cx - 4 - stride, legY - 1, cfg.legW, legH, cfg.dk, cfg.main, '#0f172a');
    g.bevelRect(cx + stride, legY + 1, cfg.legW, legH, cfg.dk, cfg.main, '#0f172a');
  }

  // Torso
  const w = dir === 2 ? Math.round(cfg.w * 0.72) : cfg.w;
  g.bevelRect(cx - Math.floor(w / 2), ty, w, cfg.h, cfg.main, cfg.hi, cfg.dk);
  if (dir <= 2) g.rect(cx - 2 + dir, ty + 4, 4, 3, cfg.glow);

  // Shoulders
  g.bevelRect(cx - Math.floor(w / 2) - 4, ty, 5, 6, cfg.main, cfg.hi, cfg.dk);
  g.bevelRect(cx + Math.floor(w / 2) - 1, ty, 5, 6, cfg.main, cfg.hi, cfg.dk);

  // Head
  g.bevelRect(cx - 4 + (dir === 2 ? 1 : 0), ty - 7, 8, 7, cfg.hi, '#e2e8f0', cfg.dk);
  if (dir <= 2) g.hline(cx - 2 + dir, cx + 2 + dir, ty - 4, cfg.glow);

  // Shield / Gun / Fist
  if (kind === 'ally_soldier') {
    const sx = dir <= 1 ? cx - Math.floor(w / 2) - 6 : cx - Math.floor(w / 2) - 2;
    g.bevelRect(sx, ty + 4, 6, 11, cfg.main, cfg.hi, cfg.dk);
    g.vline(sx + 2, ty + 6, ty + 12, '#f8fafc');
    const rx = cx + Math.floor(w / 2) + 1;
    g.thickLine(rx, ty + 8, rx + dirVec[0] * (atk ? 9 : 6), ty + 10 + dirVec[1] * 5, 1.2, cfg.glow);
  } else if (kind === 'ally_archer') {
    const rx = cx + Math.floor(w / 2);
    const tx = rx + dirVec[0] * 10, ty2 = ty + 7 + dirVec[1] * 5;
    g.thickLine(rx, ty + 6, tx, ty2, 1.3, '#1e293b');
    g.px(tx, ty2, atk ? '#fef08a' : cfg.glow);
  } else {
    // Golem heavy gauntlets
    const gx = cx + Math.floor(w / 2) + 1 + (atk ? dirVec[0] * 4 : 0);
    g.bevelRect(gx - 2, ty + 6 + (atk ? dirVec[1] * 3 : 0), 7, 9, cfg.hi, '#e2e8f0', cfg.dk);
    if (atk) g.ellipse(gx + 3, ty + 12, 3, 2, '#fbbf24');
  }
}

function drawTurret32(g, dir, col) {
  // 32x32 -> 64x64 autonomous copper-amber tripod plasma turret
  const cx = 16, cy = 20;
  const bob = col === 1 ? -1 : 0;
  const atk = col === 3;
  // Tripod legs
  g.line(cx, cy, cx - 7, 27, '#334155');
  g.line(cx, cy, cx + 7, 27, '#334155');
  g.vline(cx, cy, 27, '#475569');
  g.rect(cx - 8, 26, 3, 2, '#94a3b8');
  g.rect(cx + 5, 26, 3, 2, '#94a3b8');
  // Copper housing
  g.bevelRect(cx - 5, 12 + bob, 10, 7, '#d97706', '#fbbf24', '#92400e');
  g.rect(cx - 3, 10 + bob, 6, 3, '#fbbf24');
  const dirVec = DIR_VECS[dir];
  const bx = cx + dirVec[0] * 8, by = 14 + bob + dirVec[1] * 5;
  g.thickLine(cx, 14 + bob, bx, by, 1.3, '#64748b');
  g.px(bx, by, atk ? '#ecfeff' : '#22d3ee');
  if (atk) g.ellipse(bx + dirVec[0] * 2, by + dirVec[1] * 2, 2, 2, '#67e8f9');
  if (dir <= 2) g.rect(cx - 1, 14 + bob, 2, 2, '#a5f3fc');
}

export function buildAllyMechs() {
  return {
    ally_soldier: buildSheet({
      cols: 4, rows: 5, cellW: 64, cellH: 64, upscale: 2, ox: 64, oy: 112, scale: 0.45, outlineMaxY: 56,
      drawCell: (g, row, col) => drawAllyUnit(g, 'ally_soldier', row, col),
    }),
    ally_archer: buildSheet({
      cols: 4, rows: 5, cellW: 64, cellH: 64, upscale: 2, ox: 64, oy: 112, scale: 0.43, outlineMaxY: 56,
      drawCell: (g, row, col) => drawAllyUnit(g, 'ally_archer', row, col),
    }),
    golem: buildSheet({
      cols: 4, rows: 5, cellW: 64, cellH: 64, upscale: 2, ox: 64, oy: 112, scale: 0.58, outlineMaxY: 56,
      drawCell: (g, row, col) => drawAllyUnit(g, 'golem', row, col),
    }),
    turret: buildSheet({
      cols: 4, rows: 5, cellW: 32, cellH: 32, upscale: 2, ox: 32, oy: 56, scale: 0.625, outlineMaxY: 28,
      drawCell: (g, row, col) => drawTurret32(g, row, col),
    }),
  };
}
