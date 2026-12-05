/* KKC UI — VIA/QMK-style visual editor on top of KKC core. */
(function () {
  'use strict';
  const K = window.KKC, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const H = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STORE = 'kkc.project.v2';

  const GROUPS = [
    ['Letters', 'a b c d e f g h i j k l m n o p q r s t u v w x y z'],
    ['Numbers', '1 2 3 4 5 6 7 8 9 0'],
    ['Symbols', "grv - = [ ] \\ ; ' , . /"],
    ['Edit / Nav', 'esc tab ret bspc del ins spc home end pgup pgdn left down up rght'],
    ['Modifiers', 'lctl lsft lalt lmet rctl rsft ralt rmet caps'],
    ['Function', 'f1 f2 f3 f4 f5 f6 f7 f8 f9 f10 f11 f12'],
    ['Media', 'volu vold mute pp next prev brup brdn'],
  ].map(([n, k]) => [n, k.split(' ')]);
  const ALL_KEYS = GROUPS.flatMap((g) => g[1]);

  let S = { m: null, li: 0, sel: null, tab: 'key', sub: 'key', view: 'edit', theme: 'mocha', hist: [], fut: [], clip: null, capture: false };

  /* ── state ── */
  function load() {
    try { const j = JSON.parse(localStorage.getItem(STORE)); if (j && j.m) { S.m = j.m; S.theme = j.theme || 'mocha'; return; } } catch (e) { /* ignore */ }
    S.m = K.exampleModel();
  }
  function persist() { try { localStorage.setItem(STORE, JSON.stringify({ m: S.m, theme: S.theme })); } catch (e) { /* ignore */ } }
  function commit(fn) {
    S.hist.push(JSON.stringify(S.m)); if (S.hist.length > 100) S.hist.shift(); S.fut = [];
    fn(S.m); S.li = Math.min(S.li, S.m.layers.length - 1); render();
  }
  function undo() { if (!S.hist.length) return; S.fut.push(JSON.stringify(S.m)); S.m = JSON.parse(S.hist.pop()); S.li = Math.min(S.li, S.m.layers.length - 1); render(); }
  function redo() { if (!S.fut.length) return; S.hist.push(JSON.stringify(S.m)); S.m = JSON.parse(S.fut.pop()); render(); }
  function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 3200); }
  const setKey = (a) => { if (S.sel) commit((m) => K.setAction(m, S.li, S.sel, a)); };

  /* ── render ── */
  function render() {
    document.documentElement.dataset.theme = S.theme;
    $('#name').value = S.m.name;
    $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === S.view));
    renderLayers(); renderBoard(); renderPanel(); renderOutput(); persist();
    $('#undo').disabled = !S.hist.length; $('#redo').disabled = !S.fut.length;
  }
  function renderLayers() {
    $('#layers').innerHTML = S.m.layers.map((l, i) =>
      `<li class="${i === S.li ? 'on' : ''}" data-i="${i}"><span class="n">${i}</span><span class="nm">${H(l.name)}</span><span class="cnt">${Object.keys(l.keys).length}</span></li>`).join('');
    const bar = $('#layer-tools'); bar.dataset.i = S.li;
    $('#l-del').disabled = S.m.layers.length < 2; $('#l-up').disabled = S.li === 0; $('#l-down').disabled = S.li === S.m.layers.length - 1;
  }
  function renderBoard() {
    const o = { theme: S.theme };
    if (S.view === 'all') {
      $('#board').innerHTML = '<div class="grid">' + S.m.layers.map((l, i) => `<figure data-i="${i}"><figcaption>Layer ${i}: ${H(l.name)}</figcaption>${K.renderSVG(S.m, i, o)}</figure>`).join('') + '</div>';
    } else {
      $('#board').innerHTML = K.renderSVG(S.m, S.li, Object.assign({ selected: S.sel }, o));
    }
  }
  function renderOutput() {
    const issues = K.validate(S.m); let kbd = '';
    try { kbd = K.generate(S.m); } catch (e) { issues.push({ level: 'error', msg: e.message }); }
    $('#kbd').textContent = kbd;
    $('#status').className = issues.length ? 'bad' : 'ok';
    $('#status').innerHTML = issues.length ? issues.map((i) => '⚠ ' + H(i.msg)).join('<br>') : '✓ Config looks valid';
  }

  /* ── inspector ── */
  const opt = (v, cur, label) => `<option value="${H(v)}"${v === cur ? ' selected' : ''}>${H(label || v)}</option>`;
  function renderPanel() {
    $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
    const p = $('#panel');
    if (S.tab === 'hrm') p.innerHTML = hrmPanel();
    else if (S.tab === 'cfg') p.innerHTML = cfgPanel();
    else p.innerHTML = keyPanel();
  }
  function keyPanel() {
    if (!S.sel) return '<p class="hint">Click a key on the keyboard to edit it on layer <b>' + H(S.m.layers[S.li].name) + '</b>.<br><br>Colours: <span class="dot hrm"></span>home-row mod <span class="dot layer"></span>layer <span class="dot taphold"></span>tap-hold <span class="dot macro"></span>macro <span class="dot none"></span>disabled</p>';
    const a = K.actionOf(S.m, S.li, S.sel), L = K.labelOf(a);
    const subs = [['key', 'Keys'], ['layer', 'Layers'], ['th', 'Tap-Hold'], ['macro', 'Macro'], ['raw', 'Raw']];
    let body = '';
    if (S.sub === 'key') {
      body = '<div class="mods">Wrap with: ' + ['C-', 'A-', 'S-', 'M-'].map((p) => `<label><input type="checkbox" class="wrap" value="${p}"> ${p.replace('-', '')}</label>`).join('') + `<button data-act="capture" class="${S.capture ? 'on' : ''}">⌨ ${S.capture ? 'Press a key…' : 'Capture'}</button></div>` +
        GROUPS.map(([n, ks]) => `<h4>${n}</h4><div class="pal">${ks.map((k) => `<button data-act="pick" data-v="${H(k)}" title="${H(k)}">${H(K.keyLabel(k))}</button>`).join('')}</div>`).join('');
    } else if (S.sub === 'layer') {
      body = '<label>Target layer <select id="lay-target">' + S.m.layers.map((l) => opt(l.name, '', l.name)).join('') + '</select></label><div class="pal wide">' +
        [['hold', 'Hold to activate', 'layer-while-held'], ['go', 'Switch to layer', 'layer-switch'], ['os', 'One-shot layer', 'one-shot']].map(([, t, f]) => `<button data-act="layer" data-f="${f}">${t}</button>`).join('') + '</div>';
    } else if (S.sub === 'th') {
      const t = K.parseTapHold(a) || { variant: 'tap-hold-release', tapMs: 200, holdMs: 200, tap: S.sel, hold: 'lctl', keys: [] };
      const layers = S.m.layers.map((l) => `(layer-while-held ${l.name})`);
      body = `<label>Behaviour <select id="th-v">${K.TH.map((v) => opt(v, t.variant)).join('')}</select></label>
        <label>Tap (quick press) <input id="th-tap" list="dl-keys" value="${H(t.tap)}"></label>
        <label>Hold <input id="th-hold" list="dl-hold" value="${H(t.hold)}"></label>
        <div class="row"><label>Tap ms <input id="th-t" type="number" value="${t.tapMs}"></label><label>Hold ms <input id="th-h" type="number" value="${t.holdMs}"></label></div>
        <label>Early-tap keys <small>(for -keys variants)</small><input id="th-keys" value="${H(t.keys.join(' '))}"></label>
        <div class="pal wide"><button data-act="thkeys" data-v="L">Left hand</button><button data-act="thkeys" data-v="R">Right hand</button><button data-act="thkeys" data-v="">None</button></div>
        <button class="primary" data-act="th-apply">Apply tap-hold</button>
        <datalist id="dl-keys">${ALL_KEYS.map((k) => `<option value="${H(k)}">`).join('')}</datalist>
        <datalist id="dl-hold">${K.MODS.concat(layers).map((k) => `<option value="${H(k)}">`).join('')}</datalist>`;
    } else if (S.sub === 'macro') {
      body = '<label>Keys to type, space-separated<input id="mac" placeholder="e.g. C-c  or  h e l l o"></label><button class="primary" data-act="macro">Apply macro</button><p class="hint">Uses kanata <code>(macro …)</code>. Prefix keys with C- A- S- M- for modifiers.</p>';
    } else {
      body = `<label>Any kanata action<textarea id="raw" rows="4" spellcheck="false">${H(a)}</textarea></label><button class="primary" data-act="raw">Apply</button><p class="hint">Escape hatch for fork, switch, chords, cmd… anything kanata supports.</p>`;
    }
    return `<div class="khead"><span class="kb">${H(S.sel)}</span><div><b>${H(L.main)}</b> ${L.sub ? '<small>' + H(L.sub) + '</small>' : ''}<code>${H(a)}</code></div></div>
      <div class="quick"><button data-act="set" data-v="_">▽ Transparent</button><button data-act="set" data-v="XX">✕ Disable</button><button data-act="set" data-v="">↺ Default</button><button data-act="copy">Copy</button><button data-act="paste"${S.clip ? '' : ' disabled'}>Paste</button></div>
      <nav class="subs">${subs.map(([id, t]) => `<button data-act="sub" data-v="${id}" class="${S.sub === id ? 'on' : ''}">${t}</button>`).join('')}</nav>${body}`;
  }
  function hrmPanel() {
    const o = Object.assign({}, K.HRM_DEFAULTS, S.hrm || {});
    return `<h3>Home-row mods</h3><p class="hint">Turn <code>a s d f</code> and <code>j k l ;</code> into modifiers when held, letters when tapped. Applies to layer <b>${H(S.m.layers[S.li].name)}</b>.</p>
      <label>Behaviour <select id="h-v">${['tap-hold-release-keys', 'tap-hold-except-keys', 'tap-hold-release', 'tap-hold-press', 'tap-hold'].map((v) => opt(v, o.variant)).join('')}</select></label>
      <label>Modifier order (pinky → index) <select id="h-o">${[['gacs', 'GUI · Alt · Ctrl · Shift'], ['cags', 'Ctrl · Alt · GUI · Shift'], ['scag', 'Shift · Ctrl · Alt · GUI']].map(([v, t]) => opt(v, o.order, t)).join('')}</select></label>
      <div class="row"><label>Tap ms <input id="h-t" type="number" value="${o.tapMs}"></label><label>Hold ms <input id="h-h" type="number" value="${o.holdMs}"></label><label>Pinky +ms <input id="h-p" type="number" value="${o.pinkyExtra}"></label></div>
      <label class="chk"><input id="h-s" type="checkbox"${o.sameHand ? ' checked' : ''}> Same-hand keys resolve as taps (prevents misfires while typing)</label>
      <div class="quick"><button class="primary" data-act="hrm-apply">Apply to layer</button><button data-act="hrm-remove">Remove from layer</button></div>`;
  }
  function cfgPanel() {
    const c = S.m.cfg;
    return `<h3>Project</h3><label>Keyboard layout <select id="c-l">${Object.entries(K.LAYOUTS).map(([k, v]) => opt(k, S.m.layout, v.name)).join('')}</select></label>
      <label class="chk"><input id="c-p" type="checkbox"${c.processUnmapped ? ' checked' : ''}> process-unmapped-keys</label>
      <label>linux-dev <input id="c-d" value="${H(c.linuxDev)}" placeholder="/dev/input/by-id/…-event-kbd"></label>
      <label>Extra defcfg lines <textarea id="c-x" rows="3" spellcheck="false" placeholder="danger-enable-cmd yes">${H(c.extra)}</textarea></label>
      <button class="primary" data-act="cfg-apply">Apply</button>`;
  }
  const num = (id, d) => { const v = parseInt($(id).value, 10); return Number.isFinite(v) && v > 0 ? v : d; };

  /* ── actions ── */
  function onPanelClick(e) {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const act = b.dataset.act, v = b.dataset.v;
    if (act === 'pick') { const w = $$('.wrap:checked').map((x) => x.value).join(''); setKey(w + v); }
    else if (act === 'set') setKey(v);
    else if (act === 'sub') { S.sub = v; renderPanel(); }
    else if (act === 'capture') { S.capture = !S.capture; renderPanel(); }
    else if (act === 'copy') { S.clip = K.actionOf(S.m, S.li, S.sel); toast('Copied ' + S.clip); renderPanel(); }
    else if (act === 'paste') setKey(S.clip);
    else if (act === 'layer') { const t = $('#lay-target').value; setKey(b.dataset.f === 'one-shot' ? `(one-shot 500 (layer-while-held ${t}))` : `(${b.dataset.f} ${t})`); }
    else if (act === 'thkeys') $('#th-keys').value = (v === 'L' ? K.LEFT : v === 'R' ? K.RIGHT : []).filter((k) => k !== $('#th-tap').value).join(' ');
    else if (act === 'th-apply') setKey(K.buildTapHold({ variant: $('#th-v').value, tapMs: num('#th-t', 200), holdMs: num('#th-h', 200), tap: $('#th-tap').value.trim() || S.sel, hold: $('#th-hold').value.trim() || 'lctl', keys: $('#th-keys').value.trim().split(/\s+/).filter(Boolean) }));
    else if (act === 'macro') { const t = $('#mac').value.trim(); if (t) setKey(`(macro ${t})`); }
    else if (act === 'raw') { const t = $('#raw').value.trim(); try { K.parseSexprs(t); setKey(t); } catch (err) { toast(err.message, true); } }
    else if (act === 'hrm-apply' || act === 'hrm-remove') {
      S.hrm = { variant: $('#h-v').value, order: $('#h-o').value, tapMs: num('#h-t', 200), holdMs: num('#h-h', 150), pinkyExtra: parseInt($('#h-p').value, 10) || 0, sameHand: $('#h-s').checked };
      commit((m) => (act === 'hrm-apply' ? K.hrmApply(m, S.li, S.hrm) : K.hrmRemove(m, S.li)));
      toast(act === 'hrm-apply' ? 'Home-row mods applied to ' + S.m.layers[S.li].name : 'Home-row mods removed');
    } else if (act === 'cfg-apply') commit((m) => { m.layout = $('#c-l').value; m.cfg.processUnmapped = $('#c-p').checked; m.cfg.linuxDev = $('#c-d').value.trim(); m.cfg.extra = $('#c-x').value; });
  }

  /* ── files ── */
  function download(name, text, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const slug = () => (S.m.name || 'layout').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'layout';
  function exportPng() {
    const svg = K.renderSheet(S.m, { theme: S.theme }), vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg), sc = 2, img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = vb[1] * sc; c.height = vb[2] * sc; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = slug() + '.png'; a.click(); }); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function importText(name, text) {
    try {
      let r;
      if (/\.json$/i.test(name) || /^\s*\{/.test(text)) { const j = JSON.parse(text); r = { model: j.m || j, warnings: [] }; if (!r.model.layers) throw new Error('Not a KKC project file'); }
      else r = K.parseKbd(text);
      S.hist.push(JSON.stringify(S.m)); S.m = r.model; S.li = 0; S.sel = null; render();
      toast(r.warnings.length ? 'Loaded with notes: ' + r.warnings.join(' · ') : 'Loaded ' + name, !!r.warnings.length);
    } catch (e) { toast('Could not load: ' + e.message, true); }
  }
  function readFile(f) { if (f) { const r = new FileReader(); r.onload = () => importText(f.name, String(r.result)); r.readAsText(f); } }

  /* ── wiring ── */
  function init() {
    load();
    $('#board').addEventListener('click', (e) => {
      const fig = e.target.closest('figure[data-i]'); if (fig && S.view === 'all') { S.li = +fig.dataset.i; S.view = 'edit'; render(); return; }
      const g = e.target.closest('.key'); if (!g) return;
      S.sel = g.dataset.code; S.tab = 'key'; if (S.capture) S.capture = false; render();
    });
    $('#layers').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) { S.li = +li.dataset.i; render(); } });
    $('#layers').addEventListener('dblclick', (e) => { if (e.target.closest('li')) $('#l-ren').click(); });
    $('#panel').addEventListener('click', onPanelClick);
    $$('[data-tab]').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.tab; renderPanel(); render(); }));
    $$('[data-view]').forEach((b) => b.addEventListener('click', () => { S.view = b.dataset.view; render(); }));
    $('#name').addEventListener('change', (e) => commit((m) => (m.name = e.target.value.trim() || 'My layout')));
    $('#l-add').addEventListener('click', () => { const n = prompt('New layer name (letters, digits, - _)', 'layer' + S.m.layers.length); if (n) { commit((m) => m.layers.push({ name: n.trim(), keys: {} })); S.li = S.m.layers.length - 1; render(); } });
    $('#l-ren').addEventListener('click', () => { const n = prompt('Rename layer', S.m.layers[S.li].name); if (n) commit((m) => { const old = m.layers[S.li].name, nw = n.trim(); m.layers.forEach((l) => Object.keys(l.keys).forEach((k) => { l.keys[k] = l.keys[k].replace(new RegExp('(layer-(?:while-held|switch|toggle) )' + old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[\\s)])', 'g'), '$1' + nw); })); m.layers[S.li].name = nw; }); });
    $('#l-dup').addEventListener('click', () => { commit((m) => m.layers.splice(S.li + 1, 0, { name: m.layers[S.li].name + '-copy', keys: K.clone(m.layers[S.li].keys) })); S.li++; render(); });
    $('#l-del').addEventListener('click', () => { if (confirm('Delete layer "' + S.m.layers[S.li].name + '"?')) commit((m) => m.layers.splice(S.li, 1)); });
    const mv = (d) => commit((m) => { const j = S.li + d; [m.layers[S.li], m.layers[j]] = [m.layers[j], m.layers[S.li]]; S.li = j; });
    $('#l-up').addEventListener('click', () => mv(-1)); $('#l-down').addEventListener('click', () => mv(1));
    $('#undo').addEventListener('click', undo); $('#redo').addEventListener('click', redo);
    $('#theme').addEventListener('click', () => { S.theme = S.theme === 'mocha' ? 'latte' : 'mocha'; render(); });
    $('#example').addEventListener('click', () => { if (confirm('Replace the current project with the example?')) commit((m) => Object.assign(m, K.exampleModel())); S.li = 0; render(); });
    $('#new').addEventListener('click', () => { if (confirm('Start an empty project?')) { commit((m) => Object.assign(m, K.newModel())); S.li = 0; S.sel = null; render(); } });
    $('#open').addEventListener('click', () => $('#file').click());
    $('#file').addEventListener('change', (e) => { readFile(e.target.files[0]); e.target.value = ''; });
    $('#ex-kbd').addEventListener('click', () => download(slug() + '.kbd', K.generate(S.m)));
    $('#ex-json').addEventListener('click', () => download(slug() + '.kkc.json', JSON.stringify({ kkc: 2, m: S.m }, null, 2), 'application/json'));
    $('#ex-svg').addEventListener('click', () => download(slug() + '.svg', K.renderSheet(S.m, { theme: S.theme }), 'image/svg+xml'));
    $('#ex-png').addEventListener('click', exportPng);
    $('#ex-copy').addEventListener('click', () => navigator.clipboard.writeText(K.generate(S.m)).then(() => toast('Copied .kbd'), () => toast('Clipboard blocked — use Download', true)));
    $('#ex-print').addEventListener('click', () => { $('#sheet').innerHTML = K.renderSheet(S.m, { theme: 'latte' }); window.print(); });
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => { e.preventDefault(); readFile(e.dataTransfer.files[0]); });
    document.addEventListener('keydown', (e) => {
      if (S.capture) { e.preventDefault(); const k = K.codeToKey(e.code); if (k) { S.capture = false; setKey(k); } return; }
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); redo(); }
      else if (e.key === 'Escape') { S.sel = null; render(); }
    });
    render();
  }
  window.KKCApp = { state: () => S, render, importText };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
