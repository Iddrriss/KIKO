// End-to-end smoke test: loads the unpacked extension in Chromium against local demo pages.
// Usage: NODE_PATH=$(npm root -g) node scripts/e2e.cjs <screenshot-dir>
const { chromium } = require('playwright');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os');
const ext = path.join(__dirname, '..', 'extension'), shots = process.argv[2] || os.tmpdir();
const PAGES = {
  '/phish': '<title>Account login</title><h1>Sign in</h1><form action="http://collector.test/x"><input type=password></form>',
  '/clean': '<title>Clean</title><h1>Hello</h1><p>Nothing to see.</p>',
  '/tracked': '<title>Shop</title><h1>Shop</h1><script src="https://www.google-analytics.com/a.js"></script><script src="https://connect.facebook.net/x.js"></script>'
};
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail = 1; };
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(PAGES[q.url] || 'x'); }).listen(0);
  const port = srv.address().port;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'kiko-')), {
    headless: false, args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`,
      `--host-resolver-rules=MAP kiko-phish-demo.example 127.0.0.1, MAP clean-demo.test 127.0.0.1, MAP collector.test 127.0.0.1`] });
  let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  await sw.evaluate(() => chrome.storage.local.set({ settings: { onboarded: true, monitoring: 'auto', tipFrequencyMinutes: 30, quietStart: 22, quietEnd: 7, animations: true } }));

  // 1. Known phishing page -> full-page warning
  const p = await ctx.newPage();
  await p.goto(`http://kiko-phish-demo.example:${port}/phish`);
  await p.waitForFunction(() => !!document.getElementById('kiko-center-host'), null, { timeout: 8000 }).catch(() => {});
  ok(await p.evaluate(() => !!document.getElementById('kiko-center-host')), 'phishing page shows KIKO warning overlay');
  await p.screenshot({ path: path.join(shots, 'warning.png') });

  // 2. Service worker holds the verdict for that tab
  const tabId = await sw.evaluate(async (port) => { const [t] = await chrome.tabs.query({ url: '*://kiko-phish-demo.example/*' }); return t && t.id; }, port);
  ok(!!tabId, 'service worker tracks the phishing tab');
  const stored = await sw.evaluate(async (id) => (await chrome.storage.session.get(`tab:${id}`))[`tab:${id}`], tabId);
  ok(stored && stored.level === 'danger', 'assessment stored as danger');
  ok(stored && stored.findings.some(f => f.id === 'form-elsewhere'), 'cross-site password form noticed');

  // 3. Clean + tracked pages must not trigger the interrupting warning
  const c = await ctx.newPage();
  await c.goto(`http://127.0.0.1:${port}/tracked`); await c.waitForTimeout(2500);
  ok(!(await c.evaluate(() => !!document.getElementById('kiko-center-host'))), 'tracked page: no scary overlay');
  const tid = await sw.evaluate(async () => { const [t] = await chrome.tabs.query({ url: '*://127.0.0.1/*' }); return t.id; });
  const st = await sw.evaluate(async (id) => (await chrome.storage.session.get(`tab:${id}`))[`tab:${id}`], tid);
  ok(st && st.level !== 'danger' && st.findings.some(f => f.id === 'trackers'), `tracked page level=${st && st.level} with trackers listed`);

  await ctx.close(); srv.close(); process.exit(fail);
})();
