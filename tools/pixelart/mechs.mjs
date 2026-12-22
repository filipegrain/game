// 2.5D top-down chunky retro pixel-art allied mechs (64x64 -> 128x128). The heroes come from tools/models/.
// Rows: 0=S, 1=SE, 2=E, 3=NE, 4=N. SW/W/NW mirror SE/E/NE via flipX.

import { buildSheet, DIR_VECS } from './canvas.mjs';

// ---------------------------------------------------------------------------
// Allied Patrol Mechs and Stone Golem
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
  };
}
