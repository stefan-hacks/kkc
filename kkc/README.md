# KKC — Kanata Keyboard Configurator

A VIA/QMK-style, in-browser editor for [Kanata](https://github.com/jtroo/kanata) configs. Click a key, choose what it does, and see the result on the keycap itself — on every layer. No build step, no dependencies, works offline.

## What you get

- **Live keyboard** (SVG) that shows each layer's customisations: tap/hold labels, home-row mods, layer keys, macros, disabled keys, transparent keys — colour-coded.
- **Layer sidebar**: add, rename (references are updated), duplicate, reorder, delete.
- **All layers** overview: every layer side by side; click one to edit it.
- **Key inspector**: key palette (letters, numbers, symbols, nav, modifiers, F-keys, media) with `C- A- S- M-` wrappers, *Capture* (press a physical key), layer actions (hold / switch / one-shot), tap-hold builder (all five variants), macros, and a raw box for anything else kanata supports. Copy / paste / transparent / disable / reset.
- **Home-row mods wizard**: one click turns `a s d f` / `j k l ;` into mods. Choose behaviour (`tap-hold-release-keys`, `-except-keys`, `-release`, `-press`, plain), GACS / CAGS / SCAG order, timings, extra pinky delay, and same-hand "early tap" lists that stop misfires while typing.
- **Import** an existing `.kbd` (drag & drop or *Open…*): aliases are resolved, comments ignored; anything the editor can't represent is reported, never silently dropped.
- **Export**: `.kbd`, copy to clipboard, SVG / PNG of **all layers**, **Print / PDF** of all layers, and a project `.json`.
- Undo / redo (Ctrl+Z / Ctrl+Y), autosave to the browser, Catppuccin Mocha / Latte themes.
- Live validation (unknown layer references, bad names, unbalanced parens).

## Run it

```bash
python3 -m http.server 8765     # or: npm run serve
# open http://localhost:8765
```
`index.html` also works straight from disk (`xdg-open index.html`); clipboard copy needs https or localhost.

## Test it

```bash
npm install          # only needed for the UI test (jsdom); the core tests are dependency-free
npm test             # core + UI tests
KANATA=/path/to/kanata npm test   # also validates every generated config with `kanata --check`
KANATA=/path/to/kanata npm run check   # validate sample-configs/*.kbd
```
The suite covers the generator, parser round-trips, aliases, home-row-mod plan (every variant × order × layout against real kanata), validation, labels, SVG output, and a full click-through of the UI in jsdom.

## Layout

```
index.html            page
css/style.css         themes + layout + print rules
js/core.js            pure logic: layouts, generator, parser, HRM, validator, SVG (browser + Node)
js/app.js             UI controller
test/                 node:test suites
tools/                build-samples.js, check-kanata.sh
sample-configs/       generated examples (npm run samples)
```

## Scope / known limits

- Layouts: 60 % ANSI and 60 % + function row. Other defsrc keys are ignored on import (with a warning).
- Not visualised yet: `deflayermap`, `defchords`, `defseq`, `deftemplate`, `defvar`, `deflocalkeys-*`. On import they are listed as "not imported"; add actions like `fork`/`switch`/`cmd` through the **Raw** box (they render as generic keycaps and survive round-trips).
- Aliases are regenerated with readable names (`a_lmet`, `spc_nav`); your original alias names aren't preserved.

MIT
