/* KKC core — layout, model, .kbd generator/parser, home-row-mod builder, SVG renderer.
   Pure functions, no DOM: used by the browser UI (js/app.js) and the Node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KKC = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ───────── layouts ───────── */
  const row = (s) => s.trim().split(/\s+/).map((t) => { const r = /^(.+?)(?:=(\d+(?:\.\d+)?))?$/.exec(t); return { code: r[1], w: +(r[2] || 1) }; });
  const ROWS = {
    fn: row('esc f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12'),
    r1: row('grv 1 2 3 4 5 6 7 8 9 0 - = bspc=2'),
    r2: row('tab=1.5 q w e r t y u i o p [ ] \\=1.5'),
    r3: row("caps=1.75 a s d f g h j k l ; ' ret=2.25"),
    r4: row('lsft=2.25 z x c v b n m , . / rsft=2.75'),
    r5: row('lctl=1.25 lmet=1.25 lalt=1.25 spc=6.25 ralt=1.25 rmet=1.25 rctl=1.25'),
  };
  const LAYOUTS = {
    '60': { name: '60% ANSI', rows: [ROWS.r1, ROWS.r2, ROWS.r3, ROWS.r4, ROWS.r5] },
    fn60: { name: '60% ANSI + function row', rows: [ROWS.fn, ROWS.r1, ROWS.r2, ROWS.r3, ROWS.r4, ROWS.r5] },
  };
  const layoutRows = (m) => (LAYOUTS[m.layout] || LAYOUTS['60']).rows;
  const keyCodes = (m) => layoutRows(m).flat().map((k) => k.code);

  const LEFT = 'q w e r t a s d f g z x c v b 1 2 3 4 5'.split(' ');
  const RIGHT = "y u i o p h j k l ; n m , . / 6 7 8 9 0 '".split(' ');
  const MODS = ['lctl', 'lsft', 'lalt', 'lmet', 'rctl', 'rsft', 'ralt', 'rmet'];
  const TH = ['tap-hold', 'tap-hold-press', 'tap-hold-release', 'tap-hold-release-keys', 'tap-hold-except-keys'];
  const TH_LIST = ['tap-hold-release-keys', 'tap-hold-except-keys'];

  /* ───────── model ───────── */
  function newModel(name) {
    return { name: name || 'My layout', layout: '60', cfg: { processUnmapped: true, linuxDev: '', extra: '' }, layers: [{ name: 'base', keys: {} }] };
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const actionOf = (m, li, code) => { const a = m.layers[li].keys[code]; return a != null && a !== '' ? a : li === 0 ? code : '_'; };
  function setAction(m, li, code, a) {
    const def = li === 0 ? code : '_';
    if (!a || a.trim() === def) delete m.layers[li].keys[code]; else m.layers[li].keys[code] = a.trim();
  }

  /* ───────── s-expressions ───────── */
  function tokenize(src) {
    const t = []; let i = 0; const n = src.length;
    while (i < n) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === ';' && src[i + 1] === ';') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '#' && src[i + 1] === '|') { const e = src.indexOf('|#', i + 2); i = e < 0 ? n : e + 2; continue; }
      if (c === '(' || c === ')') { t.push(c); i++; continue; }
      if (c === '"') { let j = i + 1; while (j < n && src[j] !== '"') { if (src[j] === '\\') j++; j++; } t.push(src.slice(i, j + 1)); i = j + 1; continue; }
      let j = i; while (j < n && !/[\s()]/.test(src[j])) j++;
      t.push(src.slice(i, j)); i = j;
    }
    return t;
  }
  function parseSexprs(src) {
    const st = [[]];
    for (const tok of tokenize(src)) {
      if (tok === '(') st.push([]);
      else if (tok === ')') { if (st.length < 2) throw new Error('Unexpected ")"'); const l = st.pop(); st[st.length - 1].push(l); }
      else st[st.length - 1].push(tok);
    }
    if (st.length !== 1) throw new Error('Unclosed "("');
    return st[0];
  }
  const show = (x) => (Array.isArray(x) ? '(' + x.map(show).join(' ') + ')' : x);

  /* ───────── tap-hold helpers ───────── */
  function parseTapHold(a) {
    if (!a || a[0] !== '(') return null;
    let x; try { x = parseSexprs(a)[0]; } catch (e) { return null; }
    if (!Array.isArray(x) || !TH.includes(x[0]) || x.length < 5) return null;
    return { variant: x[0], tapMs: +x[1], holdMs: +x[2], tap: show(x[3]), hold: show(x[4]), keys: Array.isArray(x[5]) ? x[5].map(show) : [] };
  }
  const buildTapHold = (o) =>
    `(${o.variant} ${o.tapMs} ${o.holdMs} ${o.tap} ${o.hold}` + (TH_LIST.includes(o.variant) ? ` (${(o.keys || []).join(' ')})` : '') + ')';

  /* ───────── home-row mods ───────── */
  const HRM_ORDERS = { gacs: ['lmet', 'lalt', 'lctl', 'lsft'], cags: ['lctl', 'lalt', 'lmet', 'lsft'], scag: ['lsft', 'lctl', 'lalt', 'lmet'] };
  const HRM_DEFAULTS = { variant: 'tap-hold-release-keys', order: 'gacs', tapMs: 200, holdMs: 150, pinkyExtra: 25, sameHand: true };
  const mirror = (k) => 'r' + k.slice(1);
  function hrmPlan(o) {
    o = Object.assign({}, HRM_DEFAULTS, o);
    const mods = o.mods || HRM_ORDERS[o.order] || HRM_ORDERS.gacs;
    const plan = [];
    'a s d f'.split(' ').forEach((k, i) => plan.push({ code: k, mod: mods[i], hand: 'L', pinky: i === 0 }));
    'j k l ;'.split(' ').forEach((k, i) => plan.push({ code: k, mod: mirror(mods[3 - i]), hand: 'R', pinky: i === 3 }));
    return { o, plan };
  }
  function hrmApply(m, li, opts) {
    const { o, plan } = hrmPlan(opts);
    for (const p of plan) {
      const keys = !TH_LIST.includes(o.variant) ? [] : o.sameHand ? (p.hand === 'L' ? LEFT : RIGHT).filter((k) => k !== p.code) : [];
      setAction(m, li, p.code, buildTapHold({ variant: o.variant, tapMs: o.tapMs, holdMs: o.holdMs + (p.pinky ? o.pinkyExtra : 0), tap: p.code, hold: p.mod, keys }));
    }
    return m;
  }
  function hrmRemove(m, li) {
    for (const code of Object.keys(m.layers[li].keys)) {
      const th = parseTapHold(m.layers[li].keys[code]);
      if (th && MODS.includes(th.hold) && !/[()]/.test(th.tap)) setAction(m, li, code, th.tap);
    }
    return m;
  }

  /* ───────── generator ───────── */
  const ABBR = { 'tap-hold': 'th', 'tap-hold-press': 'thp', 'tap-hold-release': 'thr', 'tap-hold-release-keys': 'thrk', 'tap-hold-except-keys': 'thek', 'layer-while-held': 'hold', 'layer-switch': 'go', 'one-shot': 'os', macro: 'mac' };
  const SAN = { ';': 'semi', ',': 'comma', '.': 'dot', '/': 'slash', "'": 'apos', '\\': 'bslash', '-': 'dash', '=': 'eq', '[': 'lbr', ']': 'rbr', '`': 'grv' };
  const san = (s) => (SAN[s] || s).replace(/[^A-Za-z0-9_]/g, '');
  function aliasName(expr, used) {
    const x = parseSexprs(expr)[0]; const flat = [];
    (function w(n) { if (Array.isArray(n)) n.forEach(w); else if (!/^\d+$/.test(n)) flat.push(n); })(x);
    const head = Array.isArray(x) ? x[0] : 'x', th = parseTapHold(expr);
    let base;
    if (th) {
      const lay = /^\(layer-[a-z-]+ (.+)\)$/.exec(th.hold);
      base = san(th.tap) + '_' + (lay ? san(lay[1]) : san(th.hold));
    } else base = (ABBR[head] || san(head)) + '_' + flat.slice(1, 3).map(san).filter(Boolean).join('_');
    base = base.replace(/_$/, '');
    let name = base, i = 2;
    while (used.has(name)) name = base + i++;
    used.add(name); return name;
  }
  function generate(m) {
    const codes = keyCodes(m), rows = layoutRows(m);
    const aliases = new Map(), used = new Set();
    const tok = (li, c) => { const a = actionOf(m, li, c); if (a[0] !== '(') return a; if (!aliases.has(a)) aliases.set(a, aliasName(a, used)); return '@' + aliases.get(a); };
    const toks = m.layers.map((_, li) => Object.fromEntries(codes.map((c) => [c, tok(li, c)])));
    const colW = []; rows.forEach((r) => r.forEach((k, i) => { colW[i] = Math.max(colW[i] || 0, k.code.length, ...toks.map((t) => t[k.code].length)); }));
    const grid = (f) => rows.map((r) => '  ' + r.map((k, i) => f(k.code).padEnd(colW[i] + 1)).join('').trimEnd()).join('\n');
    const out = [`;; Generated by KKC — Kanata Keyboard Configurator`, `;; layout: ${m.name}`, ''];
    const cfg = [];
    if (m.cfg.processUnmapped) cfg.push('  process-unmapped-keys yes');
    if (m.cfg.linuxDev) cfg.push(`  linux-dev ${m.cfg.linuxDev}`);
    (m.cfg.extra || '').split('\n').map((l) => l.trim()).filter(Boolean).forEach((l) => cfg.push('  ' + l));
    if (cfg.length) out.push('(defcfg', ...cfg, ')', '');
    out.push('(defsrc', grid((c) => c), ')', '');
    if (aliases.size) {
      const nw = Math.max(...[...aliases.values()].map((n) => n.length));
      out.push('(defalias', ...[...aliases].map(([e, n]) => `  ${n.padEnd(nw)} ${e}`), ')', '');
    }
    m.layers.forEach((l, li) => out.push(`(deflayer ${l.name}`, grid((c) => toks[li][c]), ')', ''));
    return out.join('\n');
  }

  /* ───────── parser (.kbd → model) ───────── */
  function parseKbd(text) {
    const forms = parseSexprs(text), warnings = [];
    const m = newModel('Imported layout'); m.layers = []; m.cfg = { processUnmapped: false, linuxDev: '', extra: '' };
    let src = null; const alias = {}; const layerForms = []; const skipped = new Set(); const extra = [];
    for (const f of forms) {
      if (!Array.isArray(f)) continue;
      const h = f[0];
      if (h === 'defcfg') {
        for (let i = 1; i < f.length; i += 2) {
          const k = f[i], v = f[i + 1];
          if (k === 'process-unmapped-keys') m.cfg.processUnmapped = v === 'yes' || v === 'true';
          else if (k === 'linux-dev') m.cfg.linuxDev = show(v);
          else extra.push(show(k) + (v !== undefined ? ' ' + show(v) : ''));
        }
      } else if (h === 'defsrc') src = f.slice(1);
      else if (h === 'defalias') for (let i = 1; i < f.length; i += 2) alias[f[i]] = f[i + 1];
      else if (h === 'deflayer') layerForms.push(f);
      else skipped.add(h);
    }
    m.cfg.extra = extra.join('\n');
    if (!src) throw new Error('No (defsrc …) found');
    if (!layerForms.length) throw new Error('No (deflayer …) found');
    const has = (lay) => src.every((c) => LAYOUTS[lay].rows.flat().some((k) => k.code === c));
    m.layout = has('60') ? '60' : 'fn60';
    const known = new Set(keyCodes(m));
    const unknown = src.filter((c) => !known.has(c));
    if (unknown.length) warnings.push(`Keys outside the built-in layouts were ignored: ${unknown.join(' ')}`);
    const resolve = (x, d = 0) => {
      if (d > 20) throw new Error('Alias loop');
      if (Array.isArray(x)) return x.map((y) => resolve(y, d + 1));
      if (typeof x === 'string' && x[0] === '@' && alias[x.slice(1)] !== undefined) return resolve(alias[x.slice(1)], d + 1);
      return x;
    };
    for (const f of layerForms) {
      const acts = f.slice(2);
      if (acts.length !== src.length) warnings.push(`Layer "${f[1]}" has ${acts.length} entries but defsrc has ${src.length}`);
      m.layers.push({ name: f[1], keys: {} });
    }
    layerForms.forEach((f, li) => src.forEach((c, i) => { if (known.has(c) && f[2 + i] !== undefined) setAction(m, li, c, show(resolve(f[2 + i]))); }));
    const missing = keyCodes(m).filter((c) => !src.includes(c));
    if (missing.length) warnings.push(`${missing.length} keys are not in your defsrc; KKC treats them as pass-through.`);
    if (skipped.size) warnings.push(`Not imported (unsupported by the visual editor): ${[...skipped].join(', ')}`);
    return { model: m, warnings };
  }

  /* ───────── validation ───────── */
  function validate(m) {
    const out = [], names = m.layers.map((l) => l.name);
    names.forEach((n, i) => {
      if (!/^[A-Za-z0-9_-]+$/.test(n)) out.push({ level: 'error', msg: `Layer name "${n}" may only contain letters, digits, - and _` });
      if (names.indexOf(n) !== i) out.push({ level: 'error', msg: `Duplicate layer name "${n}"` });
    });
    m.layers.forEach((l) => Object.entries(l.keys).forEach(([c, a]) => {
      try {
        const refs = [];
        (function w(x) { if (Array.isArray(x)) { if (/^(layer-while-held|layer-switch|layer-toggle)$/.test(x[0]) && typeof x[1] === 'string') refs.push(x[1]); x.forEach(w); } })(parseSexprs(a));
        refs.filter((r) => !names.includes(r)).forEach((r) => out.push({ level: 'error', msg: `${l.name}/${c}: unknown layer "${r}"` }));
      } catch (e) { out.push({ level: 'error', msg: `${l.name}/${c}: ${e.message}` }); }
    }));
    return out;
  }

  /* ───────── labels ───────── */
  const PRETTY = { spc: 'Space', ret: '⏎', bspc: '⌫', tab: 'Tab', caps: 'Caps', esc: 'Esc', lsft: 'Shift', rsft: 'Shift', lctl: 'Ctrl', rctl: 'Ctrl', lmet: 'Meta', rmet: 'Meta', lalt: 'Alt', ralt: 'AltGr', rght: '→', left: '←', up: '↑', down: '↓', grv: '`', del: 'Del', ins: 'Ins', pgup: 'PgUp', pgdn: 'PgDn', home: 'Home', end: 'End', volu: 'Vol+', vold: 'Vol−', mute: 'Mute', pp: '⏯', next: '⏭', prev: '⏮', brup: 'Bri+', brdn: 'Bri−' };
  const SHORT = { lsft: 'Sft', rsft: 'Sft', lctl: 'Ctl', rctl: 'Ctl', lalt: 'Alt', ralt: 'Alt', lmet: 'Gui', rmet: 'Gui' };
  const PFX = { 'C-': 'Ctrl+', 'A-': 'Alt+', 'S-': '⇧', 'M-': 'Meta+' };
  function keyLabel(k) {
    let p = ''; while (/^[CASM]-./.test(k)) { p += PFX[k.slice(0, 2)]; k = k.slice(2); }
    return p + (PRETTY[k] || (k.length === 1 ? k.toUpperCase() : k));
  }
  function labelOf(a) {
    if (a === '_') return { main: '▽', sub: '', kind: 'trans' };
    if (a === 'XX') return { main: '✕', sub: '', kind: 'none' };
    if (a[0] !== '(') return { main: keyLabel(a), sub: '', kind: MODS.includes(a) ? 'mod' : 'key' };
    const th = parseTapHold(a);
    if (th) {
      const lay = /^\(layer-(while-held|toggle) (.+)\)$/.exec(th.hold);
      const isMod = MODS.includes(th.hold);
      return { main: keyLabel(th.tap), sub: lay ? '▤ ' + lay[2] : (SHORT[th.hold] || keyLabel(th.hold)), kind: isMod ? 'hrm' : lay ? 'layer' : 'taphold' };
    }
    let x; try { x = parseSexprs(a)[0]; } catch (e) { return { main: '?', sub: 'invalid', kind: 'none' }; }
    const h = x[0], arg = x.slice(1).map(show);
    if (h === 'layer-while-held' || h === 'layer-toggle') return { main: arg[0], sub: 'hold', kind: 'layer' };
    if (h === 'layer-switch') return { main: '→ ' + arg[0], sub: 'switch', kind: 'layer' };
    if (h === 'one-shot') return { main: 'OS', sub: keyLabel(arg[1] || ''), kind: 'taphold' };
    if (h === 'macro') return { main: 'Macro', sub: arg.join(' '), kind: 'macro' };
    if (h === 'unicode') return { main: arg[0], sub: 'unicode', kind: 'macro' };
    if (h === 'multi') return { main: arg.map(keyLabel).join('+'), sub: 'multi', kind: 'macro' };
    return { main: h, sub: arg.join(' '), kind: 'other' };
  }

  /* ───────── SVG rendering ───────── */
  const U = 56, GAP = 5;
  const PALETTES = {
    mocha: { bg: '#1e1e2e', key: '#313244', text: '#cdd6f4', dim: '#6c7086', accent: '#cba6f7', kinds: { key: null, mod: '#f9e2af', hrm: '#fab387', taphold: '#cba6f7', layer: '#89b4fa', trans: null, none: '#f38ba8', macro: '#a6e3a1', other: '#94e2d5' } },
    latte: { bg: '#eff1f5', key: '#ccd0da', text: '#4c4f69', dim: '#9ca0b0', accent: '#8839ef', kinds: { key: null, mod: '#df8e1d', hrm: '#fe640b', taphold: '#8839ef', layer: '#1e66f5', trans: null, none: '#d20f39', macro: '#40a02b', other: '#179299' } },
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fit = (s, w) => { const max = Math.max(2, Math.floor(w / 7.2)); return s.length > max ? s.slice(0, max - 1) + '…' : s; };
  function boardSvg(m, li, pal, sel) {
    let y = 0, g = '', maxW = 0;
    for (const r of layoutRows(m)) {
      let x = 0;
      for (const k of r) {
        const w = k.w * U - GAP, h = U - GAP, a = actionOf(m, li, k.code), L = labelOf(a), col = pal.kinds[L.kind];
        const dim = L.kind === 'trans';
        g += `<g class="key${sel === k.code ? ' sel' : ''}" data-code="${esc(k.code)}" transform="translate(${x},${y})"><title>${esc(k.code + ' → ' + a)}</title>` +
          `<rect width="${w}" height="${h}" rx="8" fill="${pal.key}" stroke="${sel === k.code ? pal.accent : col || 'none'}" stroke-width="${sel === k.code ? 3 : 2}"/>` +
          (col ? `<rect width="${w}" height="${h}" rx="8" fill="${col}" fill-opacity=".18"/>` : '') +
          `<text x="${w / 2}" y="${L.sub ? 24 : 33}" text-anchor="middle" font-size="${L.main.length > 4 ? 12 : 16}" font-weight="600" fill="${dim ? pal.dim : pal.text}">${esc(fit(L.main, w))}</text>` +
          (L.sub ? `<text x="${w / 2}" y="${h - 9}" text-anchor="middle" font-size="10" fill="${col || pal.dim}">${esc(fit(L.sub, w))}</text>` : '') + '</g>';
        x += k.w * U;
      }
      maxW = Math.max(maxW, x); y += U;
    }
    return { g, w: maxW - GAP, h: y - GAP };
  }
  function renderSVG(m, li, opts) {
    opts = opts || {}; const pal = PALETTES[opts.theme] || PALETTES.mocha, P = 16;
    const b = boardSvg(m, li, pal, opts.selected);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.w + 2 * P} ${b.h + 2 * P}" font-family="Inter,Segoe UI,system-ui,sans-serif"><rect width="100%" height="100%" rx="12" fill="${pal.bg}"/><g transform="translate(${P},${P})">${b.g}</g></svg>`;
  }
  function renderSheet(m, opts) {
    opts = opts || {}; const pal = PALETTES[opts.theme] || PALETTES.mocha, P = 20, T = 34;
    let y = P + 30, body = '', W = 0;
    m.layers.forEach((l, li) => {
      const b = boardSvg(m, li, pal);
      body += `<text x="${P}" y="${y + 18}" font-size="18" font-weight="700" fill="${pal.accent}">Layer ${li}: ${esc(l.name)}</text><g transform="translate(${P},${y + T})">${b.g}</g>`;
      y += T + b.h + 28; W = Math.max(W, b.w);
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W + 2 * P} ${y}" font-family="Inter,Segoe UI,system-ui,sans-serif"><rect width="100%" height="100%" fill="${pal.bg}"/><text x="${P}" y="${P + 12}" font-size="20" font-weight="700" fill="${pal.text}">${esc(m.name)}</text>${body}</svg>`;
  }

  /* ───────── physical key → kanata name ───────── */
  const CODE_MAP = { Backquote: 'grv', Minus: '-', Equal: '=', Backspace: 'bspc', Tab: 'tab', BracketLeft: '[', BracketRight: ']', Backslash: '\\', CapsLock: 'caps', Semicolon: ';', Quote: "'", Enter: 'ret', ShiftLeft: 'lsft', ShiftRight: 'rsft', Comma: ',', Period: '.', Slash: '/', ControlLeft: 'lctl', ControlRight: 'rctl', MetaLeft: 'lmet', MetaRight: 'rmet', AltLeft: 'lalt', AltRight: 'ralt', Space: 'spc', Escape: 'esc', Delete: 'del', Insert: 'ins', Home: 'home', End: 'end', PageUp: 'pgup', PageDown: 'pgdn', ArrowLeft: 'left', ArrowRight: 'rght', ArrowUp: 'up', ArrowDown: 'down' };
  function codeToKey(code) {
    if (CODE_MAP[code]) return CODE_MAP[code];
    let r; if ((r = /^Key([A-Z])$/.exec(code))) return r[1].toLowerCase();
    if ((r = /^Digit(\d)$/.exec(code))) return r[1];
    if ((r = /^F(\d{1,2})$/.exec(code))) return 'f' + r[1];
    return null;
  }

  /* ───────── example ───────── */
  function exampleModel() {
    const m = newModel('Home-row mods + nav');
    m.layers.push({ name: 'nav', keys: {} }, { name: 'sym', keys: {} });
    hrmApply(m, 0, {});
    setAction(m, 0, 'caps', '(tap-hold-release 200 200 esc lctl)');
    setAction(m, 0, 'spc', '(tap-hold 200 200 spc (layer-while-held nav))');
    setAction(m, 0, 'ralt', '(layer-while-held sym)');
    Object.entries({ h: 'left', j: 'down', k: 'up', l: 'rght', y: 'home', o: 'end' }).forEach(([k, v]) => setAction(m, 1, k, v));
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].forEach((d) => setAction(m, 2, d, 'S-' + d));
    return m;
  }

  return { LAYOUTS, ROWS, LEFT, RIGHT, MODS, TH, HRM_ORDERS, HRM_DEFAULTS, PALETTES, keyCodes, layoutRows, newModel, clone, actionOf, setAction, tokenize, parseSexprs, show, parseTapHold, buildTapHold, hrmPlan, hrmApply, hrmRemove, generate, parseKbd, validate, labelOf, keyLabel, renderSVG, renderSheet, codeToKey, exampleModel };
});
