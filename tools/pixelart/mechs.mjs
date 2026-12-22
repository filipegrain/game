// 2.5D top-down chunky retro pixel-art Stone Golem (64x64 -> 128x128). The heroes, lane mechs and Kaijus come from tools/models/.
// Rows: 0=S, 1=SE, 2=E, 3=NE, 4=N. SW/W/NW mirror SE/E/NE via flipX.

import { buildSheet, DIR_VECS } from './canvas.mjs';

function drawGolem(g, dir, col) {
  const cx = 32;
  const bob = col === 1 ? -1 : col === 2 ? 1 : 0;
  const atk = col === 3;
  const stride = col === 1 ? 2 : col === 2 ? -2 : 0;
  const cfg = { main: '#475569', hi: '#94a3b8', dk: '#1e293b', glow: '#fbbf24', w: 18, h: 15, legW: 6 };

  const ty = 19 + bob;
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

  // Heavy gauntlets
  const gx = cx + Math.floor(w / 2) + 1 + (atk ? dirVec[0] * 4 : 0);
  g.bevelRect(gx - 2, ty + 6 + (atk ? dirVec[1] * 3 : 0), 7, 9, cfg.hi, '#e2e8f0', cfg.dk);
  if (atk) g.ellipse(gx + 3, ty + 12, 3, 2, '#fbbf24');
}

export function buildGolem() {
  return buildSheet({ cols: 4, rows: 5, cellW: 64, cellH: 64, upscale: 2, ox: 64, oy: 112, scale: 0.58, outlineMaxY: 56, drawCell: drawGolem });
}
