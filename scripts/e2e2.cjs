// E2E for v0.3 features: center vs corner tiers, risky-link interception + hover chip, permission note, fake-alert signal.
// Usage: NODE_PATH=$(npm root -g) node scripts/e2e2.cjs <screenshot-dir>
const { chromium } = require('playwright');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os');
const ext = path.join(__dirname, '..', 'extension'), shots = process.argv[2] || os.tmpdir();
const PAGES = {
  '/phish': '<h1>Sign in</h1><form action="http://collector.test/x"><input type=password></form>',
  '/mild': '<h1>Hi</h1><p style="font:700 22px sans-serif">Warning: your account will be suspended soon</p>',
  '/links': '<h1>Links</h1><p><a id=bad href="http://kiko-phish-demo.example:PORT/phish">Claim your prize</a></p><p><a id=mm href="http://clean-demo.test:PORT/mild">paypal.com</a></p><p><a id=ok href="http://clean-demo.test:PORT/mild">A normal link</a></p>',
  '/perm': '<h1>Perm</h1><script>setTimeout(()=>Notification.requestPermission(),300)</script>',
  '/alert': '<h1>PC Alert</h1><div style="position:fixed;inset:0;background:#c00;color:#fff;font:30px sans-serif">Virus detected! Your computer is infected. Call toll-free now</div>'
};
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail = 1; };
(async () => {
  let port; const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end((PAGES[q.url.split('?')[0]] || 'x').replace(/PORT/g, port)); }).listen(0); port = srv.address().port;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'kiko-')), { headless: false, viewport: { width: 1100, height: 700 },
    args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP kiko-phish-demo.example 127.0.0.1, MAP clean-demo.test 127.0.0.1, MAP collector.test 127.0.0.1'] });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  await sw.evaluate(() => chrome.storage.local.set({ settings: { onboarded: true, monitoring: 'auto', tipFrequencyMinutes: 0, animations: true } }));
  const has = (p, id) => p.evaluate((id) => !!document.getElementById(id), id);
  const wait = (p, id) => p.waitForFunction((id) => !!document.getElementById(id), id, { timeout: 6000 }).catch(() => {});

  // 1 center for a reported site
  const p1 = await ctx.newPage(); await p1.goto(`http://kiko-phish-demo.example:${port}/phish`); await wait(p1, 'kiko-center-host');
  ok(await has(p1, 'kiko-center-host'), 'reported site -> CENTER pop-up'); await p1.waitForTimeout(900); await p1.screenshot({ path: path.join(shots, 'center.png') });

  // 2 corner for mild
  const p2 = await ctx.newPage(); await p2.goto(`http://clean-demo.test:${port}/mild`); await wait(p2, 'kiko-corner-host');
  ok(await has(p2, 'kiko-corner-host') && !(await has(p2, 'kiko-center-host')), 'mild signal -> CORNER card, no pop-up'); await p2.waitForTimeout(900); await p2.screenshot({ path: path.join(shots, 'corner.png') });

  // 3 link checks
  const p3 = await ctx.newPage(); await p3.goto(`http://clean-demo.test:${port}/links`); await p3.waitForTimeout(1500);
  await p3.hover('#mm'); await p3.waitForTimeout(600);
  ok(await has(p3, 'kiko-chip-host'), 'text/destination mismatch shows hover chip'); await p3.screenshot({ path: path.join(shots, 'chip.png') });
  await p3.mouse.move(5, 5); await p3.waitForTimeout(200);
  await p3.hover('#bad'); await p3.waitForTimeout(600);
  ok(await has(p3, 'kiko-chip-host'), 'risky link shows hover chip');
  await p3.click('#bad'); await p3.waitForTimeout(600);
  ok(await has(p3, 'kiko-center-host') && p3.url().includes('/links'), 'click on risky link is stopped with a pop-up');
  await p3.screenshot({ path: path.join(shots, 'linkstop.png') });
  await p3.evaluate(() => document.getElementById('kiko-center-host')?.remove());
  await p3.mouse.move(5, 5); await p3.waitForTimeout(200);
  const before = await has(p3, 'kiko-chip-host'); await p3.hover('#ok'); await p3.waitForTimeout(600);
  ok(!(await has(p3, 'kiko-chip-host')), 'normal link shows nothing');

  // 4 permission note
  const p4 = await ctx.newPage(); await p4.goto(`http://localhost:${port}/perm`); await wait(p4, 'kiko-corner-host');
  ok(await has(p4, 'kiko-corner-host'), 'notification request -> plain explanation card'); await p4.screenshot({ path: path.join(shots, 'perm.png') });

  // 5 fake alert
  const p5 = await ctx.newPage(); await p5.goto(`http://clean-demo.test:${port}/alert`); await p5.waitForTimeout(3500);
  const tid = await sw.evaluate(async () => { const [t] = await chrome.tabs.query({ url: '*://clean-demo.test/*' }); const all = await chrome.tabs.query({}); const m = all.find(x => x.url && x.url.includes('/alert')); return m.id; });
  const st = await sw.evaluate(async (id) => (await chrome.storage.session.get(`tab:${id}`))[`tab:${id}`], tid);
  ok(st && st.findings.some(f => f.id === 'fake-security-alert'), 'fake virus alert page is recognised');
  await ctx.close(); srv.close(); process.exit(fail);
})();
