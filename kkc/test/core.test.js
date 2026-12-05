'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const K = require('../js/core.js');

const kanataBin = process.env.KANATA || ['kanata', 'kanata_linux_x64'].find((b) => spawnSync(b, ['--version']).status === 0);
const kanataCheck = (kbd) => {
  const f = path.join(os.tmpdir(), `kkc-${process.pid}-${Math.random().toString(36).slice(2)}.kbd`);
  fs.writeFileSync(f, kbd); const r = spawnSync(kanataBin, ['--cfg', f, '--check'], { encoding: 'utf8' }); fs.unlinkSync(f);
  return { ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '') };
};

test('layouts: unique key codes, includes = and \\', () => {
  for (const id of Object.keys(K.LAYOUTS)) {
    const codes = K.keyCodes({ layout: id });
    assert.equal(new Set(codes).size, codes.length);
    for (const c of ['=', '\\', ';', "'", 'spc', 'bspc']) assert.ok(codes.includes(c), c);
  }
  assert.equal(K.keyCodes({ layout: "60" }).length, 60); assert.equal(K.keyCodes({ layout: "fn60" }).length, 73);
});

test('tokenizer ignores ;; and #| |# comments but keeps lone ; as a key', () => {
  assert.deepEqual(K.tokenize('(a ; ;; c\n #| x y |# b)'), ['(', 'a', ';', 'b', ')']);
  assert.throws(() => K.parseSexprs('(a (b)'), /Unclosed/);
  assert.throws(() => K.parseSexprs('a)'), /Unexpected/);
});

test('default model generates a pass-through config', () => {
  const m = K.newModel(); const out = K.generate(m);
  assert.match(out, /\(deflayer base/); assert.doesNotMatch(out, /defalias/);
  const back = K.parseKbd(out).model;
  assert.deepEqual(back.layers[0].keys, {});
});

test('home-row mods: applies 8 tap-holds with mirrored modifiers + same-hand lists', () => {
  const m = K.newModel(); K.hrmApply(m, 0, { order: 'gacs' });
  const t = (c) => K.parseTapHold(m.layers[0].keys[c]);
  assert.deepEqual(['a', 's', 'd', 'f', 'j', 'k', 'l', ';'].map((c) => t(c).hold), ['lmet', 'lalt', 'lctl', 'lsft', 'rsft', 'rctl', 'ralt', 'rmet']);
  assert.ok(t('a').keys.includes('s') && !t('a').keys.includes('a') && !t('a').keys.includes('j'));
  assert.ok(t('j').keys.includes('k') && !t('j').keys.includes('f'));
  assert.equal(t('a').holdMs, K.HRM_DEFAULTS.holdMs + K.HRM_DEFAULTS.pinkyExtra);
  assert.equal(t('s').holdMs, K.HRM_DEFAULTS.holdMs);
  K.hrmRemove(m, 0); assert.deepEqual(m.layers[0].keys, {});
});

test('home-row mods: each variant & order generates a config kanata accepts', { skip: !kanataBin && 'kanata binary not found (set KANATA=…)' }, () => {
  for (const variant of ['tap-hold', 'tap-hold-press', 'tap-hold-release', 'tap-hold-release-keys', 'tap-hold-except-keys'])
    for (const order of Object.keys(K.HRM_ORDERS))
      for (const layout of ['60', 'fn60']) {
        const m = K.newModel(); m.layout = layout; K.hrmApply(m, 0, { variant, order, sameHand: variant !== 'tap-hold' });
        const r = kanataCheck(K.generate(m)); assert.ok(r.ok, `${variant}/${order}/${layout}\n${r.out}`);
      }
});

test('round trip: generate → parse → generate is stable (example + layers + macros)', () => {
  const m = K.exampleModel(); K.setAction(m, 2, 'q', '(macro C-c h i)'); K.setAction(m, 1, 'a', 'XX'); m.cfg.extra = 'danger-enable-cmd no'; m.cfg.linuxDev = '/dev/input/event3';
  const a = K.generate(m), { model, warnings } = K.parseKbd(a), b = K.generate(model);
  assert.deepEqual(warnings, []); assert.equal(b.split('\n').slice(2).join('\n'), a.split('\n').slice(2).join('\n'));
  assert.deepEqual(model.layers.map((l) => l.keys), m.layers.map((l) => l.keys));
});

test('parser resolves aliases (incl. nested), comments, partial defsrc and reports unsupported forms', () => {
  const src = `;; my cfg\n#| block |#\n(defcfg process-unmapped-keys yes log-layer-changes no)\n(defsrc a s d f)\n(defalias\n h (tap-hold 200 200 a lmet)\n n (layer-while-held nav)\n both (multi @h @n))\n(defchords c 100 (a s) x)\n(deflayer base @h s @n f)\n(deflayer nav _ _ @both _)`;
  const { model, warnings } = K.parseKbd(src);
  assert.equal(model.cfg.processUnmapped, true); assert.equal(model.cfg.extra, 'log-layer-changes no');
  assert.equal(model.layers[0].keys.a, '(tap-hold 200 200 a lmet)');
  assert.equal(model.layers[0].keys.d, '(layer-while-held nav)');
  assert.equal(model.layers[1].keys.d, '(multi (tap-hold 200 200 a lmet) (layer-while-held nav))');
  assert.ok(warnings.some((w) => /defchords/.test(w)) && warnings.some((w) => /not in your defsrc/.test(w)));
  assert.throws(() => K.parseKbd('(defsrc a)'), /deflayer/); assert.throws(() => K.parseKbd('(deflayer x a)'), /defsrc/);
});

test('validation flags bad names, duplicates and unknown layer references', () => {
  const m = K.newModel(); m.layers.push({ name: 'nav', keys: {} }); K.setAction(m, 0, 'a', '(layer-while-held nope)');
  assert.match(K.validate(m)[0].msg, /unknown layer "nope"/);
  m.layers.push({ name: 'nav', keys: {} }); m.layers.push({ name: 'bad name', keys: {} });
  const msgs = K.validate(m).map((i) => i.msg).join('|'); assert.match(msgs, /Duplicate/); assert.match(msgs, /may only contain/);
  K.setAction(m, 0, 'b', '(oops'); assert.match(K.validate(m).map((i) => i.msg).join('|'), /Unclosed/);
});

test('labels describe every kind of action for the keycaps', () => {
  const L = K.labelOf;
  assert.deepEqual(L('a'), { main: 'A', sub: '', kind: 'key' }); assert.equal(L('_').kind, 'trans'); assert.equal(L('XX').kind, 'none');
  assert.deepEqual(L('(tap-hold 200 200 a lmet)'), { main: 'A', sub: 'Gui', kind: 'hrm' });
  assert.deepEqual(L('(tap-hold 200 200 spc (layer-while-held nav))'), { main: 'Space', sub: '▤ nav', kind: 'layer' });
  assert.deepEqual(L('(layer-while-held sym)'), { main: 'sym', sub: 'hold', kind: 'layer' });
  assert.equal(L('(layer-switch x)').main, '→ x'); assert.equal(L('S-1').main, '⇧1'); assert.equal(L('C-S-a').main, 'Ctrl+⇧A');
  assert.equal(L('(macro h i)').kind, 'macro'); assert.equal(L('(fork a b ())').kind, 'other'); assert.equal(L('lsft').kind, 'mod'); assert.equal(L('(oops').kind, 'none');
});

test('SVG: every key of the layer is drawn with the customised label; sheet has all layers; XML is well-formed', () => {
  const m = K.exampleModel();
  for (const theme of ['mocha', 'latte']) {
    const svg = K.renderSVG(m, 0, { theme, selected: 'a' });
    for (const c of K.keyCodes(m)) assert.ok(svg.includes(`data-code="${c.replace(/"/g, '&quot;')}"`), c);
    assert.match(svg, /Gui/); assert.match(svg, /▤ nav/); assert.equal((svg.match(/<g class="key/g) || []).length, 60);
    const sheet = K.renderSheet(m, { theme });
    ['Layer 0: base', 'Layer 1: nav', 'Layer 2: sym'].forEach((t) => assert.ok(sheet.includes(t), t));
    assert.match(sheet, /←/); assert.match(sheet, /⇧1/);
    assert.equal(sheet.split('<svg').length, 2);
  }
  m.name = 'A & <B>'; assert.ok(K.renderSheet(m).includes('A &amp; &lt;B&gt;'));
  const opens = (K.renderSVG(m, 0).match(/<(g|text|rect|title)[ >]/g) || []).length, closes = (K.renderSVG(m, 0).match(/<\/(g|text|title)>|\/>/g) || []).length;
  assert.equal(opens, closes);
});

test('codeToKey maps browser event.code to kanata names', () => {
  const t = { KeyA: 'a', Digit7: '7', F5: 'f5', Semicolon: ';', ArrowRight: 'rght', Space: 'spc', AltRight: 'ralt', Backslash: '\\' };
  for (const [k, v] of Object.entries(t)) assert.equal(K.codeToKey(k), v);
  assert.equal(K.codeToKey('Nope'), null);
});

test('generated example config is accepted by kanata --check', { skip: !kanataBin && 'kanata binary not found (set KANATA=…)' }, () => {
  const m = K.exampleModel(); K.setAction(m, 2, 'q', '(macro C-c h i)'); K.setAction(m, 1, 'a', 'XX'); K.setAction(m, 2, 'w', '(one-shot 500 (layer-while-held nav))');
  K.setAction(m, 2, 'e', '(layer-switch base)'); K.setAction(m, 2, 'r', '(tap-hold-press 200 200 r (layer-while-held nav))'); K.setAction(m, 1, 'z', 'C-S-z');
  const r = kanataCheck(K.generate(m)); assert.ok(r.ok, r.out);
  const bad = K.newModel(); K.setAction(bad, 0, 'a', '(layer-while-held ghost)');
  assert.ok(!kanataCheck(K.generate(bad)).ok, 'kanata should reject unknown layer (our validator flags it too)');
});

test('sample configs in sample-configs/ parse, round-trip and pass kanata', { skip: !kanataBin && 'kanata binary not found (set KANATA=…)' }, () => {
  const dir = path.join(__dirname, '..', 'sample-configs');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.kbd'))) {
    const txt = fs.readFileSync(path.join(dir, f), 'utf8'); assert.ok(kanataCheck(txt).ok, f);
    const { model } = K.parseKbd(txt); assert.ok(kanataCheck(K.generate(model)).ok, 'regenerated ' + f);
  }
});
