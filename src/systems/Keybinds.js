// Rebindable gameplay keys. Skill keys stay fixed on Q / W / E and the ultimate on R, and the native jetpack on D;
// everything else the menu's Controls screen can change. Bindings are event.code values, so they ignore keyboard layout.

const Keybinds = {
  // One row per editable action, in the order the Controls screen shows them.
  actions: [
    { id: 'attackMove', name: 'Atacar ao mover', def: 'KeyA' },
    { id: 'stop', name: 'Parar', def: 'KeyS' },
    { id: 'build', name: 'Painel de construção', def: 'KeyV' },
    { id: 'upgradeKeep', name: 'Melhorar Base', def: 'KeyU' },
    { id: 'camLock', name: 'Travar câmera', def: 'Space' },
    { id: 'pause', name: 'Pausar', def: 'KeyP' },
    { id: 'mute', name: 'Silenciar som', def: 'KeyM' },
  ],
  // Keys the game already uses for something that is not editable on this screen.
  reserved: {
    KeyQ: 'Habilidades ficam fixas em Q / W / E / R',
    KeyW: 'Habilidades ficam fixas em Q / W / E / R',
    KeyE: 'Habilidades ficam fixas em Q / W / E / R',
    KeyR: 'O supremo fica fixo em R',
    KeyD: 'A Mochila a Jato fica fixa em D',
    Digit1: '1-4 constroem estruturas',
    Digit2: '1-4 constroem estruturas',
    Digit3: '1-4 constroem estruturas',
    Digit4: '1-4 constroem estruturas',
    Escape: 'Esc cancela e pausa',
    Enter: 'Enter é reservado',
    Tab: 'Tab é reservado',
  },
  modifiers: { ShiftLeft: 1, ShiftRight: 1, ControlLeft: 1, ControlRight: 1, AltLeft: 1, AltRight: 1, MetaLeft: 1, MetaRight: 1 },
  binds: {},

  has(action) { return this.actions.some(a => a.id === action); },
  name(action) { const a = this.actions.find(a => a.id === action); return a ? a.name : action; },
  defaultBinds() { const m = {}; for (const a of this.actions) m[a.id] = a.def; return m; },

  load() {
    this.binds = this.defaultBinds();
    try {
      const saved = JSON.parse(localStorage.getItem('cd_keybinds') || '{}');
      for (const a of this.actions) if (this.bindable(saved[a.id])) this.binds[a.id] = saved[a.id];
    } catch (e) { /* ignore */ }
    // Hand-edited storage could leave two actions on the same key; drop the whole save if so.
    const used = Object.values(this.binds);
    if (new Set(used).size !== used.length) this.binds = this.defaultBinds();
  },

  save() {
    try { localStorage.setItem('cd_keybinds', JSON.stringify(this.binds)); } catch (e) { /* ignore */ }
  },

  // A key can be chosen for an editable action unless it is a modifier, an F-key or already reserved.
  bindable(code) {
    return typeof code === 'string' && !!code && !this.isModifier(code) && !/^F\d+$/.test(code) && !this.reserved[code];
  },

  // Action id ('build') -> the key currently bound to it, for display.
  label(action) { return this.labelOf(this.binds[action]); },

  labelOf(code) {
    if (!code) return '';
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'NUM' + code.slice(6);
    return {
      Space: 'ESPAÇO', Escape: 'ESC', Enter: 'ENTER', Tab: 'TAB',
      ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
      Backspace: 'BKSP', Delete: 'DEL', Insert: 'INS',
      Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN',
      Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
      Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
      CapsLock: 'CAPS', NumLock: 'NUM', ScrollLock: 'SCRL',
    }[code] || code;
  },

  actionFor(code) {
    for (const a of this.actions) if (this.binds[a.id] === code) return a.id;
    return null;
  },

  isModifier(code) { return !!this.modifiers[code]; },

  // Returns { ok: true } or { ok: false, msg } so the Controls screen can explain a refusal.
  set(action, code) {
    if (!this.has(action)) return { ok: false, msg: 'Ação desconhecida' };
    const why = this.reserved[code];
    if (why) return { ok: false, msg: why };
    if (!this.bindable(code)) return { ok: false, msg: 'Use uma letra, número, símbolo ou seta' };
    for (const a of this.actions) {
      if (a.id !== action && this.binds[a.id] === code) return { ok: false, msg: this.name(a.id) + ' já usa essa tecla' };
    }
    this.binds[action] = code;
    this.save();
    return { ok: true };
  },

  reset() {
    this.binds = this.defaultBinds();
    this.save();
  },
};

Keybinds.load();
