'use strict';
/* End-to-end UI test in jsdom (skipped when jsdom isn't installed: `npm i` to enable). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
let JSDOM; try { ({ JSDOM } = require('jsdom')); } catch (e) { /* optional */ }
const root = path.join(__dirname, '..');

async function boot() {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window; w.prompt = () => 'extra'; w.confirm = () => true; w.print = () => { w.__printed = true; };
  w.eval(fs.readFileSync(path.join(root, 'js/core.js'), 'utf8')); w.eval(fs.readFileSync(path.join(root, 'js/app.js'), 'utf8'));
  if (w.document.readyState === 'loading') await new Promise((r) => w.document.addEventListener('DOMContentLoaded', r));
  return w;
}
const click = (w, el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const $ = (w, s) => w.document.querySelector(s);
const keyEl = (w, c) => w.document.querySelector(`#board .key[data-code="${c.replace(/\\/g, '\\\\')}"]`);

test('UI end-to-end', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const w = await boot(), S = () => w.KKCApp.state();
  assert.equal(w.document.querySelectorAll('#board .key').length, 60, 'keyboard drawn');
  assert.match($(w, '#kbd').textContent, /\(deflayer base/); assert.match($(w, '#status').textContent, /valid/);
  assert.equal(w.document.querySelectorAll('#layers li').length, 3, 'example has 3 layers');

  // select key + pick a plain key
  click(w, keyEl(w, 'q')); assert.equal(S().sel, 'q'); assert.match($(w, '#panel').textContent, /Capture/);
  click(w, [...w.document.querySelectorAll('#panel [data-act=pick]')].find((b) => b.dataset.v === 'esc'));
  assert.match($(w, '#kbd').textContent, /^\s+tab\s+esc\s/m);
  assert.match(keyEl(w, 'q').textContent, /Esc/);

  // wrap with modifier
  click(w, keyEl(w, 'w')); w.document.querySelector('.wrap[value="C-"]').checked = true;
  click(w, [...w.document.querySelectorAll('#panel [data-act=pick]')].find((b) => b.dataset.v === 'c'));
  assert.match(keyEl(w, 'w').textContent, /Ctrl\+C/);

  // tap-hold form
  click(w, keyEl(w, 'e')); click(w, [...w.document.querySelectorAll('[data-act=sub]')].find((b) => b.dataset.v === 'th'));
  $(w, '#th-tap').value = 'e'; $(w, '#th-hold').value = '(layer-while-held nav)'; click(w, $(w, '[data-act=th-apply]'));
  assert.match($(w, '#kbd').textContent, /e_nav\s+\(tap-hold-release 200 200 e \(layer-while-held nav\)\)/);
  assert.match(keyEl(w, 'e').textContent, /▤ nav/);

  // invalid raw action shows an error and doesn't change the key
  click(w, [...w.document.querySelectorAll('[data-act=sub]')].find((b) => b.dataset.v === 'raw'));
  $(w, '#raw').value = '(oops'; const before = $(w, '#kbd').textContent; click(w, $(w, '[data-act=raw]'));
  assert.equal($(w, '#kbd').textContent, before); assert.match($(w, '#toast').className, /bad/);

  // home-row mods wizard on nav layer then remove
  click(w, w.document.querySelectorAll('#layers li')[1]); click(w, $(w, '[data-tab=hrm]'));
  $(w, '#h-o').value = 'cags'; click(w, $(w, '[data-act=hrm-apply]'));
  assert.match(keyEl(w, 'a').textContent, /Ctl/); assert.match(keyEl(w, 'f').textContent, /Sft/); assert.match($(w, '#kbd').textContent, /\(deflayer nav[\s\S]*@a_lctl/);
  click(w, $(w, '[data-act=hrm-remove]')); assert.doesNotMatch($(w, '#kbd').textContent.split('(deflayer nav')[1].split('(deflayer sym')[0], /@a_lctl/);

  // layers: add (prompt stub), referencing it makes config valid, delete it makes invalid
  click(w, $(w, '#l-add')); assert.equal(S().m.layers.length, 4); assert.equal(S().m.layers[3].name, 'extra');
  click(w, w.document.querySelectorAll('#layers li')[0]); click(w, keyEl(w, 'z')); click(w, [...w.document.querySelectorAll('[data-act=sub]')].find((b) => b.dataset.v === 'layer'));
  $(w, '#lay-target').value = 'extra'; click(w, $(w, '[data-act=layer][data-f="layer-switch"]'));
  assert.match($(w, '#kbd').textContent, /go_extra|z_extra|layer-switch extra/); assert.match($(w, '#status').textContent, /valid/);
  click(w, w.document.querySelectorAll('#layers li')[3]); click(w, $(w, '#l-del')); assert.match($(w, '#status').textContent, /unknown layer "extra"/);

  // undo restores
  click(w, $(w, '#undo')); assert.equal(S().m.layers.length, 4); assert.match($(w, '#status').textContent, /valid/);

  // overview + print
  click(w, $(w, '[data-view=all]')); assert.equal(w.document.querySelectorAll('#board figure').length, 4);
  click(w, $(w, '#ex-print')); assert.ok(w.__printed); assert.match($(w, '#sheet').innerHTML, /Layer 3: extra/);

  // import .kbd text (as dropped file)
  w.KKCApp.importText('x.kbd', fs.readFileSync(path.join(root, 'sample-configs/home-row-mods.kbd'), 'utf8'));
  assert.equal(S().m.layers.length, 1); assert.match(keyEl(w, 'j').textContent, /Sft/);
  w.KKCApp.importText('bad.kbd', '(defsrc a'); assert.match($(w, '#toast').className, /bad/);

  // theme + persistence
  click(w, $(w, '#theme')); assert.equal(w.document.documentElement.dataset.theme, 'latte');
  assert.ok(JSON.parse(w.localStorage.getItem('kkc.project.v2')).m.layers.length === 1);
});
