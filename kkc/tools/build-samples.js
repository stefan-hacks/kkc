#!/usr/bin/env node
/* Regenerates sample-configs/*.kbd from the core so samples can never drift from the generator. */
'use strict';
const fs = require('fs'), path = require('path'), K = require('../js/core.js');
const dir = path.join(__dirname, '..', 'sample-configs');
const out = (n, m) => fs.writeFileSync(path.join(dir, n), K.generate(m));

const hrm = K.newModel('Home-row mods'); K.hrmApply(hrm, 0, {}); out('home-row-mods.kbd', hrm);
out('home-row-mods-nav-sym.kbd', K.exampleModel());
const caps = K.newModel('Caps as Esc/Ctrl'); K.setAction(caps, 0, 'caps', '(tap-hold-release 200 200 esc lctl)'); out('caps-esc-ctrl.kbd', caps);
const fn = K.newModel('Function row + HRM'); fn.layout = 'fn60'; K.hrmApply(fn, 0, { order: 'cags', variant: 'tap-hold-except-keys' }); out('fn-row-hrm-cags.kbd', fn);
console.log('samples written to', dir);
