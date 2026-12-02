// Runs the judge demo pages through the real extension. Usage: NODE_PATH=$(npm root -g) node scripts/e2e-demo.cjs
const { chromium } = require('playwright'); const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), os = require('os');
const ext = path.join(__dirname, '..', 'extension'); let fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail = 1; };
(async () => {
  const srv = spawn('node', [path.join(__dirname, '..', 'demo', 'serve.cjs')], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 800));
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'dm-')), { headless: false, viewport: { width: 900, height: 700 },
    args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8080' });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  await sw.evaluate(() => chrome.storage.local.set({ settings: { onboarded: true, monitoring: 'auto', tipFrequencyMinutes: 0, protectClipboard: true } }));
  await new Promise((r) => setTimeout(r, 800));
  const has = (pg, id) => pg.evaluate((i) => !!document.getElementById(i), id);
  const anyCard = async (pg) => (await has(pg, 'kiko-center-host')) || (await has(pg, 'kiko-corner-host'));
  const open = async (f) => { const pg = await ctx.newPage(); await pg.goto('http://localhost:8080/' + f); await pg.waitForTimeout(1500); return pg; };

  let pg = await open('docs.html'); await pg.click('#copy'); await pg.waitForTimeout(700);
  ok(!(await anyCard(pg)), 'scene 1: KIKO says nothing on a normal page or copy (localhost is not "not private")');
  // Checked second: this test's own clipboard read would itself raise KIKO's "site wants to read your clipboard" note.
  ok(await pg.evaluate(() => navigator.clipboard.readText()) === 'npm install express', 'scene 1: normal copy works untouched'); await pg.close();

  pg = await open('verify.html'); await pg.click('#go'); await pg.waitForTimeout(1200);
  const clip = await pg.evaluate(() => navigator.clipboard.readText());
  ok(!/powershell/i.test(clip) && /KIKO/.test(clip), 'scene 2: the command never reaches the clipboard; a harmless note does: ' + JSON.stringify(clip));
  ok(await has(pg, 'kiko-center-host'), 'scene 2: KIKO explains in a centred card');
  ok(!(await has(pg, 'kiko-corner-host')), 'scene 2: only one warning is on screen, not two'); await pg.screenshot({ path: path.join(os.tmpdir(), 'demo-verify.png') }); await pg.close();

  pg = await open('links.html');
  const names = ['paypal.com', 'Claim your reward', 'Read the report', 'Sign in', 'Documentation'];
  for (const n of names) {
    await pg.mouse.move(5, 5); await pg.waitForTimeout(400);
    await pg.getByRole('link', { name: new RegExp(n.replace('.', '\\.')) }).hover(); await pg.waitForTimeout(900);
    ok(await has(pg, 'kiko-chip-host'), `scene 3: hovering "${n}" shows a note`);
    if (n === 'Claim your reward') await pg.screenshot({ path: path.join(os.tmpdir(), 'demo-redirect.png') });
  }
  await pg.close();
  srv.kill(); await ctx.close(); process.exit(fail);
})();
