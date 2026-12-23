// The simple symbols of skills, modules, boss protocols and Kaiju wave effects: one bold shape in the entry's CONFIG
// colour (a skill's or passive's is its hero's) plus a white accent, drawn as SVG on a 32×32 grid (nothing is loaded from disk). Icons.info lists every id with
// its colour and category; a new CONFIG entry needs a drawing in Icons.draw and nothing else. Browser only.

const Icons = {
  images: {},   // id -> decoded HTMLImageElement

  // id -> { color, frame } (frame: a CONFIG.view.icons.frames key). Ids are unique across the categories.
  info: (() => {
    const info = {}, W = CONFIG.waves, E = CONFIG.elites;
    const add = (defs, frame) => { for (const id in defs) info[id] = { color: defs[id].color, frame: defs[id].ult ? 'ult' : frame }; };
    for (const h in CONFIG.skills) add(CONFIG.skills[h], 'skill');
    for (const h in CONFIG.passives) add({ [CONFIG.passives[h].id]: CONFIG.passives[h] }, 'skill');
    add({ jetpack: CONFIG.jetpack }, 'skill');
    add(CONFIG.items, 'module');
    add(CONFIG.relics, 'protocol');
    add(W.modifiers.types, 'wave');
    add(E.types, 'wave');
    add({ enrage: W.enrage, lieutenant: E.lieutenant }, 'wave');
    for (const id of ['arrow', 'cannon', 'frost', 'mine']) {
      const def = CONFIG.buildings[id];
      info[id] = { color: def.core != null ? def.core : def.color, frame: 'skill' };
    }
    return info;
  })(),

  // id -> (its colour) => SVG markup
  draw: (() => {
    const W = '#ffffff', K = '#0b0e14';
    // filled path, ellipse, stroked path, rectangle, transformed group, rotation, n copies around the centre
    const p = (d, f) => `<path d="${d}" fill="${f}"/>`;
    const o = (x, y, r, f, ry = r) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}" fill="${f}"/>`;
    const s = (d, c, w = 2.4) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const b = (x, y, w, h, f, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
    const at = (t, g) => `<g transform="${t}">${g}</g>`;
    const rot = (a, g, x = 16, y = 16) => at(`rotate(${a} ${x} ${y})`, g);
    const ring = (n, g, off = 0) => Array.from({ length: n }, (_, i) => rot(off + i * 360 / n, g)).join('');
    // a Kaiju's head, a bullet
    const head = (x, y, k, c, e = W) => at(`translate(${x} ${y}) scale(${k})`, p('M-8 -2 L-12 -12 L-4 -8 H4 L12 -12 L8 -2 L6 6 L0 11 L-6 6Z', c) + p('M-6 -3 L-1.2 0.5 L-5 3Z M6 -3 L1.2 0.5 L5 3Z', e));
    const shell = (x, c) => p(`M${x - 3.5} 20 V11 Q${x - 3.5} 6 ${x} 3 Q${x + 3.5} 6 ${x + 3.5} 11 V20Z`, c) + b(x - 3.5, 23, 7, 5, W);
    return {
      charge: c => p('M11 3 L30 16 L11 29 L16 16Z', c) + s('M3 11 H8 M3 21 H8', W, 3.4),   // Seta de investida
      taunt: c => p('M4 31 V22 C-1 15 1 1 11 1 C17 1 19.5 4 19.5 8 L22.5 12.5 L19.5 13.5 V16 L13 17 V21 L18.5 22 V25 Q18.5 27.5 15 27.5 H13.5 V31Z', c) + s('M12.5 7 L16.5 9', K, 2.4) + s('M24.5 16 L29 13 M24.5 20 H30.5 M24 24 L28.5 27', W, 3),   // Pessoa gritando
      banner: c => p('M10 4 H28 L23 11 L28 18 H10Z', c) + b(6, 3, 4, 26, W, 1),   // Bandeira
      whirlwind: c => ring(3, p('M16 15 C13 5 21 0 29 6 C23 8 21 12 20 18Z', c)) + o(16, 16, 4, W),   // Hélice girando
      missiles: c => { const m = (x, f) => p(`M${x - 3} 14 V6 L${x} 2 L${x + 3} 6 V14Z`, f) + b(x - 2, 14, 4, 4, W); return b(3, 19, 10, 10, c, 2) + b(19, 19, 10, 10, c, 2) + m(8, c) + m(24, c) + m(16, W); },   // Lançadores de mísseis nos ombros
      wall: c => [3, 12, 21].map((x, i) => p(`M${x} 23 V${i === 1 ? 8 : 12} L${x + 4} ${i === 1 ? 2 : 6} L${x + 8} ${i === 1 ? 8 : 12} V23Z`, c)).join('') + b(3, 25, 26, 4, W, 1),   // Muralha
      pool: c => p('M16 2 C20 8 22 11 22 14 A6 6 0 0 1 10 14 C10 11 12 8 16 2Z', c) + o(16, 26, 13, c, 4) + o(14, 14, 1.8, W),   // Gota sobre a poça
      meteor: c => p('M29 3 L23 22 L10 29 L3 22 L10 9Z', c) + o(12, 20, 6, W),   // Meteoro
      rapid: c => [6, 16, 26].map(x => shell(x, c)).join(''),   // Três balas
      rain: c => [6, 16, 26].map((x, i) => p(`M${x - 4} ${i === 1 ? 9 : 4} H${x + 4} L${x} ${i === 1 ? 22 : 17}Z`, c)).join('') + b(3, 25, 26, 4, W, 2),   // Estilhaços caindo
      trap: c => p('M5 21 A11 12 0 0 1 27 21Z', c) + b(2, 23, 28, 5, c, 2) + o(16, 16, 3, W),   // Mina
      turret: c => b(4, 21, 24, 7, c, 3) + o(8, 24.5, 2.2, K) + o(16, 24.5, 2.2, K) + o(24, 24.5, 2.2, K) + p('M7 21 L9 12 L11 6 L14 11 H18 L21 6 L23 12 L25 21Z', c) + b(10, 14, 12, 3.2, W, 1) + b(22, 13, 8, 2.4, W, 1) + b(22, 17, 8, 2.4, W, 1),   // Mini torreta onça-tanque
      jetpack: c => b(12, 7, 8, 8, c) + [4, 18].map(x => p('M' + x + ' 20 V9 Q' + x + ' 2 ' + (x + 5) + ' 2 Q' + (x + 10) + ' 2 ' + (x + 10) + ' 9 V20Z', c) + p('M' + (x + 1) + ' 20 H' + (x + 9) + ' Q' + (x + 9) + ' 26 ' + (x + 5) + ' 31 Q' + (x + 1) + ' 26 ' + (x + 1) + ' 20Z', W)).join(''),   // Mochila com dois jatos
      kineticWave: c => s('M8 5 Q0 16 8 27 M24 5 Q32 16 24 27', c, 4) + o(16, 16, 5.5, W),   // Onda de choque
      frostfire: c => p('M15 3 C10 10 6 14 6 20 A9.5 9.5 0 0 0 15 29Z', W) + p('M17 3 L26 13 V22 L17 29Z', c),   // Metade fogo, metade gelo
      tesla: c => b(13, 10, 6, 15, c) + b(7, 24, 18, 5, c, 1) + o(16, 8, 6, W) + s('M7 6 L3 11 L8 14 L4 19 M25 6 L29 11 L24 14 L28 19', c, 3),   // Bobina soltando raios

      sword: c => p('M29 3 L27 11 L14 24 L8 18 L21 5Z', c) + s('M5 17 L15 27 M9 23 L4 28', W, 3.6),   // Lâmina
      gloves: c => ring(8, b(12.8, 2, 6.4, 8, c, 1)) + o(16, 16, 10, c) + o(16, 16, 4.2, W),   // Engrenagem
      stalker: c => p('M8 3 H18 V14 L28 18 V23 H8Z', c) + b(7, 25, 22, 4, W, 1),   // Bota
      edge: c => s('M16 7 A9 9 0 1 0 16 25 A9 9 0 1 0 16 7', c, 3.6) + s('M16 2.5 V8 M16 24 V29.5 M2.5 16 H8 M24 16 H29.5', c, 3.6) + o(16, 16, 3, W),   // Mira
      aegis: c => p('M16 2 L28 6 V15 C28 23 22 28 16 30 C10 28 4 23 4 15 V6Z', c) + p('M16 9 L21 15 L16 22 L11 15Z', W),   // Escudo
      bloodstone: c => p('M16 29 L4 16 C-1 9 7 0 16 8 C25 0 33 9 28 16Z', c) + p('M14 9 H18 V13 H22 V17 H18 V21 H14 V17 H10 V13 H14Z', W),   // Coração com cruz
      hourglass: c => ring(3, s('M16 3 V29 M12 5 L16 9 L20 5 M12 27 L16 23 L20 27', c, 3)) + o(16, 16, 3, W),   // Floco de gelo
      fang: c => p('M4 3 H18 C18 14 15 22 9 28 C7 20 4 13 4 3Z', W) + p('M23 14 C27 19 28.5 21 28.5 23.5 A5.5 5.5 0 0 1 17.5 23.5 C17.5 21 19 19 23 14Z', c),   // Presa e gota
      spellblade: c => b(6, 6, 20, 24, c, 3) + b(12, 2, 8, 5, c, 1) + p('M18 9 L10 19 H15 L14 27 L22 16 H17Z', W),   // Bateria com raio
      sigil: c => o(16, 16, 13.5, c) + s('M9.5 18.5 L16 12 L22.5 18.5', W, 4.4),   // Esfera com seta para cima
      ward: c => s('M4 27 V18 A12 13 0 0 1 28 18 V27', c, 4.4) + o(16, 22, 5.5, W),   // Cúpula protetora

      overclock: c => p('M3 29 L6 16 H3 V5 H7.5 V9 H11.5 V5 H16 V16 H13 L16 29Z', c) + s('M20 14 L25 8 L30 14 M20 24 L25 18 L30 24', W, 3.4),   // Torre acelerada
      unstable: c => ring(3, p('M12.8 11 L8.8 4 A14 14 0 0 1 23.2 4 L19.2 11 A6 6 0 0 0 12.8 11Z', c)) + o(16, 16, 3.4, W),   // Radiação
      cryoShatter: c => p('M13 3 L5 12 L9 27 L14 29 L11 20 L16 14Z', c) + p('M18 3 L27 12 L23 27 L17 29 L15 21 L20 14Z', W),   // Cristal partido
      warEng: c => rot(45, p('M12.5 13 C6 10 7 2 12.5 0 V7 H19.5 V0 C25 2 26 10 19.5 13 V30 A3.5 3.5 0 0 1 12.5 30Z', c) + o(16, 28.5, 1.8, W)),   // Chave inglesa
      kaijuHarvest: c => o(16, 16, 14, c) + head(16, 16.5, .78, W, K),   // Moeda de kaiju
      kineticBarrier: c => p('M20 2 C27 9 27 23 20 30 L25 30 C33 22 33 10 25 2Z', c) + p('M3 13 H11 V7 L20 16 L11 25 V19 H3Z', W),   // Placa parando um golpe
      orbitalSalvo: c => s('M9 20 A13 5.5 0 1 0 23 20', c, 4) + p('M11.5 1 H20.5 V18 H24 L16 27 L8 18 H11.5Z', W),   // Raio caindo sobre o alvo
      vanguardLink: c => rot(-45, b(0, 10.5, 17, 11, c, 5.5) + b(4, 14.3, 9, 3.4, K, 1.7) + b(15, 10.5, 17, 11, W, 5.5) + b(19, 14.3, 9, 3.4, K, 1.7)),   // Elos de corrente

      frenzied: c => [0, 9, 18].map(x => p(`M${x + 11} 2 C${x + 11} 13 ${x + 8} 22 ${x + 1} 30 C${x} 19 ${x + 3} 9 ${x + 11} 2Z`, c)).join(''),   // Três garras
      armored: c => ring(6, p('M10.5 8 L16 0 L21.5 8Z', c)) + o(16, 16, 11, c) + p('M12.5 10 H19.5 L23 16 L19.5 22 H12.5 L9 16Z', W),   // Casco com espinhos
      swarm: c => head(16, 9, .6, c) + head(8, 23, .6, c) + head(24, 23, .6, c),   // Três kaijus
      enrage: c => p('M17 1 C19 8 28 10 28 20 A12 10.5 0 0 1 4 20 C4 14 8 12 9 7 C12 9 16 7 17 1Z', c) + o(16, 20, 7, W) + s('M16 16 V20 H19', K, 2.4),   // Chama com relógio
      hasted: c => p('M3 4 H10 L18 16 L10 28 H3 L10 16Z', c) + p('M15 4 H22 L30 16 L22 28 H15 L22 16Z', W),   // Setas de velocidade
      shielded: c => o(16, 16, 14.5, c) + o(16, 16, 11.2, K) + head(16, 16.5, .72, W, K),   // Kaiju na bolha
      vampiric: c => s('M10 13 L4 9 M9 19 H2 M10 24 L5 29 M22 13 L28 9 M23 19 H30 M22 24 L27 29', c, 3) + o(16, 18, 8, c, 11) + o(13, 12.5, 2, W) + o(19, 12.5, 2, W),   // Parasita
      explosive: c => o(14, 19, 11, c) + s('M21 10 L25 6', c, 4) + o(27, 5, 3.6, W),   // Bomba
      lieutenant: c => head(16, 13, .95, c) + s('M6 24 L16 29.5 L26 24', W, 3.6),   // Kaiju com divisa

      // Defesas aliadas (silhuetas mantendo a cor do núcleo/tipo)
      arrow: c => b(4, 23, 24, 6, c, 1.5) + p('M7 23 L10 17 H22 L25 23Z', c) + p('M10 17 L12 10 H20 L22 17Z', c) + b(12.2, 2, 3.1, 10, c, 0.8) + b(16.7, 2, 3.1, 10, c, 0.8) + b(12, 12.5, 8, 2.5, K, 0.6),   // Torre Balística: bunker + torre + canos duplos
      cannon: c => b(4, 23, 24, 6, c, 1.5) + b(11, 16, 10, 7, c, 1) + b(2, 6, 9, 13, c, 1.5) + b(21, 6, 9, 13, c, 1.5) + b(11, 10, 10, 5, c, 1) + o(4.6, 9.6, 1.4, K) + o(8.4, 9.6, 1.4, K) + o(4.6, 14.4, 1.4, K) + o(8.4, 14.4, 1.4, K) + o(23.6, 9.6, 1.4, K) + o(27.4, 9.6, 1.4, K) + o(23.6, 14.4, 1.4, K) + o(27.4, 14.4, 1.4, K) + b(14, 11.2, 4, 2.6, W, 0.6),   // Bateria de Mísseis: base larga + 2 pods 2x2
      frost: c => b(5, 24, 22, 5, c, 1.5) + b(12, 14, 8, 10, c, 1) + b(3, 15, 6, 9, c, 2.5) + b(23, 15, 6, 9, c, 2.5) + p('M16 1.5 L21.5 9 L18 15 H14 L10.5 9Z', c) + p('M16 3.5 L18.5 9 L16 13Z', W) + b(4.8, 17, 2.4, 5, W, 1) + b(24.8, 17, 2.4, 5, W, 1),   // Torre Criogênica: coluna + tanques laterais + cristal
      mine: c => b(3, 24, 26, 5, c, 1.5) + b(2, 11, 7, 13, c, 2.5) + b(23, 11, 7, 13, c, 2.5) + b(10, 9, 12, 15, c, 1.5) + b(12, 5, 8, 4, c, 1) + p('M17.5 11.5 L12.5 18 H16 L14.5 23 L19.5 16 H16Z', W) + b(4, 14, 3, 2, K, 0.6) + b(25, 14, 3, 2, K, 0.6),   // Usina de Energia: reator + tanques + raio
    };
  })(),

  svg(id) {
    const body = this.draw[id]('#' + this.info[id].color.toString(16).padStart(6, '0'));
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 34 34" width="136" height="136"><filter id="o" x="-10%" y="-10%" width="120%" height="120%">'
      + '<feMorphology in="SourceAlpha" operator="dilate" radius="1.1"/><feColorMatrix values="0 0 0 0 .043 0 0 0 0 .055 0 0 0 0 .078 0 0 0 1 0"/>'
      + '<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter><g filter="url(#o)">' + body + '</g></svg>';
  },

  // Decodes every icon; main.js boots the game when this resolves.
  preload(onProgress) {   // onProgress(done, total) after each one
    const ids = Object.keys(this.info);
    let done = 0;
    return Promise.all(ids.map(async id => {
      try {
        const img = new Image();
        img.src = 'data:image/svg+xml,' + encodeURIComponent(this.svg(id));
        await img.decode();
        this.images[id] = img;
      } catch (err) { console.error('[icons] could not draw', id, err); }
      finally { if (onProgress) onProgress(++done, ids.length); }
    }));
  },

  // The texture of an icon drawn at `px` canvas pixels, made on first use, so every size is as sharp as its slot.
  texture(scene, id, px) {
    const key = 'icon_' + id + '_' + px, tm = scene.textures;
    if (!tm.exists(key)) {
      const c = document.createElement('canvas');
      c.width = c.height = px;
      if (this.images[id]) c.getContext('2d').drawImage(this.images[id], 0, 0, px, px);
      tm.addCanvas(key, c);
      tm.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    return key;
  },

  // An Image of the icon, `size` layout px wide and centred on (x, y); set() shows another one in the same slot.
  add(scene, x, y, id, size) { return this.set(scene.add.image(x, y, '__DEFAULT'), id, size); },
  set(img, id, size) {
    const px = Math.round(size * Resolution.scale);
    return img.setTexture(this.texture(img.scene, id, px)).setScale(size / px);
  },

  // The frame that tells an icon's category (level-up cards and the wiki), drawn into Graphics g.
  frame(g, id, x, y, size) {
    const F = CONFIG.view.icons.frames[this.info[id].frame], r = size / 2, k = r * 0.7;
    g.fillStyle(F.fill, 1); g.lineStyle(2, F.rim, 1);
    if (F.shape === 'circle') { g.fillCircle(x, y, r); g.strokeCircle(x, y, r); return; }
    if (F.shape === 'round') { g.fillRoundedRect(x - r, y - r, size, size, size * 0.14); g.strokeRoundedRect(x - r, y - r, size, size, size * 0.14); return; }
    const h = r * 0.87, pts = (F.shape === 'hexagon'
      ? [[-r / 2, -h], [r / 2, -h], [r, 0], [r / 2, h], [-r / 2, h], [-r, 0]]
      : [[-k, -r], [k, -r], [r, -k], [r, k], [k, r], [-k, r], [-r, k], [-r, -k]]).map(q => ({ x: x + q[0], y: y + q[1] }));
    g.fillPoints(pts, true); g.strokePoints(pts, true);
  },
};
