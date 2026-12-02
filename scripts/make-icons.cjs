// Rasterises KIKO's SVG expressions to PNG toolbar/notification icons.
// Usage: NODE_PATH=$(npm root -g) node scripts/make-icons.cjs   (needs playwright)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, '..', 'extension', 'icons');
const src = fs.readFileSync(path.join(__dirname, '..', 'extension', 'mascot.js'), 'utf8');
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage();
  await p.addScriptTag({ content: src }).catch(() => {});
  await p.setContent('<body style="margin:0;background:transparent"></body>');
  await p.addScriptTag({ content: src });
  const jobs = [];
  for (const e of ['idle', 'happy', 'curious', 'worried', 'panic']) for (const s of [16, 32, 128]) jobs.push([e, s, true]);
  for (const s of [48, 128]) jobs.push(['idle', s, true]);
  for (const [e, s, face] of jobs) {
    // Toolbar icons are square, so draw the face centred in an s x s box.
    const svg = await p.evaluate(([e, s]) => KikoMascot.svg(e, s, { face: true, static: true }), [e, s]);
    await p.setContent(`<body style="margin:0;background:transparent"><div style="width:${s}px;height:${s}px;display:flex;align-items:center;justify-content:center">${svg}</div></body>`);
    const el = await p.$('div');
    const name = (s === 48 || (e === 'idle' && s === 48)) ? `icon48.png` : `${e}-${s}.png`;
    await el.screenshot({ path: path.join(out, name), omitBackground: true });
  }
  await b.close();
})();
