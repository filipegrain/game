// Shared CONTROLS screen: the editable key rows, the fixed rows, the error line and the footer. The menu and the
// pause overlay build it into their own modal container; title, dim, buttons and footer text stay with the host.

class ControlsUI {
  constructor(scene, layer, opts = {}) {
    this.scene = scene;
    this.layer = layer;
    this.bindingAction = null;
    this.error = '';
    this.rows = {};

    const bg = scene.add.graphics();
    bg.fillStyle(0x0f141c, 0.98); bg.fillRoundedRect(260, 80, 760, 560, 8);
    bg.lineStyle(2, 0xffd23f, 1); bg.strokeRoundedRect(260, 80, 760, 560, 8);
    layer.add(bg);
    this.text(640, 112, opts.title || 'CONTROLES', 26, '#ffd23f', { fontStyle: 'bold' }).setOrigin(0.5);
    this.text(640, 146, 'Clique em uma tecla para redefinir. Q / W / E / R e ' + CONFIG.jetpack.key + ' são fixas.', 13, '#9ca3af').setOrigin(0.5);
    this.text(300, 184, 'EDITÁVEIS', 14, '#9ca3af', { fontStyle: 'bold' });
    this.text(660, 184, 'FIXAS', 14, '#9ca3af', { fontStyle: 'bold' });

    Keybinds.actions.forEach(({ id: action, name }, i) => {
      const y = 214 + i * 36;
      this.text(300, y, name, 14, '#e5e7eb').setOrigin(0, 0.5);
      const r = scene.add.rectangle(480, y, 150, 30, 0x1f2937).setOrigin(0, 0.5).setStrokeStyle(2, 0x4b5563).setInteractive({ useHandCursor: true });
      const t = scene.add.text(555, y, '', { fontFamily: FONT, fontSize: '13px', color: '#ffffff', fontStyle: 'bold' }).setOrigin(0.5);
      r.on('pointerover', () => { if (this.bindingAction !== action) r.setFillStyle(0x2b3546); });
      r.on('pointerout', () => r.setFillStyle(0x1f2937));
      r.on('pointerdown', () => {
        Sfx.resume(); Sfx.play('click');
        this.bindingAction = action; this.error = '';
        this.refresh();
      });
      layer.add([r, t]);
      this.rows[action] = { r, t };
    });

    const fixed = [
      ['Habilidades / supremo', REGULAR_KEYS.join(' / ') + '  ·  ' + ULT_KEY],
      ['Mochila a Jato (nativa)', NATIVE_KEY],
      ['Escolher card / sortear', PICK_KEYS.join(' / ') + '  ·  ' + REROLL_KEY],
      ['Construir estrutura', '1 / 2 / 3 / 4'],
      ['Cancelar / pausar', 'Esc'],
      ['Mover / atacar', 'Botão direito'],
      ['Inspecionar / selecionar', 'Botão esquerdo'],
      ['Mover câmera', 'Botão do meio / bordas'],
    ];
    fixed.forEach(([label, val], i) => {
      const y = 214 + i * 36;
      this.text(660, y, label, 14, '#e5e7eb').setOrigin(0, 0.5);
      this.text(980, y, val, 13, '#9ca3af', { fontStyle: 'bold' }).setOrigin(1, 0.5);
    });

    this.msg = this.text(640, 492, '', 13, '#fca5a5').setOrigin(0.5);
    this.text(640, 596, opts.footer || 'Esc fecha esta tela. As teclas ficam salvas no navegador.', 12, '#6b7280').setOrigin(0.5);
    this.refresh();
  }

  text(x, y, str, size, color, opts = {}) {
    const t = this.scene.add.text(x, y, str, Object.assign({ fontFamily: FONT, fontSize: size + 'px', color }, opts));
    this.layer.add(t);
    return t;
  }

  refresh() {
    for (const action in this.rows) {
      const row = this.rows[action], active = this.bindingAction === action;
      row.t.setText(active ? 'PRESSIONE UMA TECLA…' : Keybinds.label(action));
      row.t.setColor(active ? '#ffd23f' : '#ffffff');
      row.r.setStrokeStyle(2, active ? 0xffd23f : 0x4b5563);
    }
    this.msg.setText(this.error || '');
  }

  // Keydown while this screen is open. Returns true when it consumed the event (a pending bind, or a finished one).
  key(e) {
    if (!this.bindingAction) return false;
    if (e.preventDefault) e.preventDefault();
    if (e.code === 'Escape') {
      this.bindingAction = null; this.error = '';
      this.refresh();
      return true;
    }
    const res = Keybinds.set(this.bindingAction, e.code);
    if (res.ok) {
      Sfx.play('click');
      this.bindingAction = null; this.error = '';
    } else {
      Sfx.play('error');
      this.error = res.msg;
    }
    this.refresh();
    return true;
  }

  reset() {
    Keybinds.reset();
    this.bindingAction = null;
    this.error = '';
    this.refresh();
  }

  cancel() {
    this.bindingAction = null;
    this.error = '';
    this.refresh();
  }

  destroy() { this.rows = {}; this.msg = null; }
}
