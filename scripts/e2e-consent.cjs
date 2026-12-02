// E2E for the consent check and the extension checkup screen.
// Google's host name is mapped to localhost, so no real Google page is contacted.
// Usage: NODE_PATH=$(npm root -g) node scripts/e2e-consent.cjs
const { chromium } = require('playwright');
const http = require('http'), path = require('path'), fs = require('fs'), os = require('os');
const ext = path.join(__dirname, '..', 'extension');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail = 1; };
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<h1 style="font:24px sans-serif">Choose an account</h1><p>Sign in to continue to the app.</p>'); }).listen(0);
  const port = srv.address().port;
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'cs-')), { headless: false, viewport: { width: 1000, height: 760 },
    args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--host-resolver-rules=MAP accounts.google.com 127.0.0.1, MAP login.microsoftonline.com 127.0.0.1, MAP github.com 127.0.0.1'] });
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  await sw.evaluate(() => chrome.storage.local.set({ settings: { onboarded: true, monitoring: 'auto', tipFrequencyMinutes: 0 } }));
  const G = (scope, extra = '') => `http://accounts.google.com:${port}/o/oauth2/v2/auth?client_id=x&response_type=code&scope=${encodeURIComponent(scope)}${extra}`;
  const seen = async (pg, id) => { await pg.waitForFunction((i) => !!document.getElementById(i), id, { timeout: 4000 }).catch(() => {}); return pg.evaluate((i) => !!document.getElementById(i), id); };
  const open = async (u) => { const pg = await ctx.newPage(); await pg.goto(u); await pg.waitForTimeout(500); return pg; };

  let pg = await open(G('openid email https://mail.google.com/'));
  ok(await seen(pg, 'kiko-center-host'), 'Google asks for full mailbox access: centered warning');
  const text = await pg.evaluate(() => document.getElementById('kiko-center-host').shadowRoot ? 'closed' : 'open');
  await pg.screenshot({ path: path.join(os.tmpdir(), 'consent-danger.png') }); await pg.close();

  pg = await open(G('https://www.googleapis.com/auth/gmail.readonly'));
  ok(await seen(pg, 'kiko-corner-host') && !(await pg.evaluate(() => !!document.getElementById('kiko-center-host'))), 'Google asks to read all email: small corner card, no pop-up'); await pg.close();

  // The plain-http test server also trips KIKO's ordinary "not private" card, so check the consent finding itself.
  pg = await open(G('openid email profile', '&access_type=offline')); await pg.waitForTimeout(1500);
  const quiet = await sw.evaluate(async () => Object.values(await chrome.storage.session.get(null)).filter((v) => v && v.url && /openid/.test(v.url)).every((a) => !a.consent && !a.findings.some((f) => /^consent/.test(f.id))));
  ok(quiet, 'plain "sign in with Google" (even staying signed in): no consent warning'); await pg.close();

  pg = await open(`http://login.microsoftonline.com:${port}/common/oauth2/v2.0/authorize?client_id=x&scope=${encodeURIComponent('Mail.ReadWrite offline_access')}`);
  ok(await seen(pg, 'kiko-center-host'), 'Microsoft asks to change your email: centered warning'); await pg.close();

  pg = await open(`http://github.com:${port}/login/oauth/authorize?client_id=x&scope=${encodeURIComponent('repo workflow')}`);
  ok(await seen(pg, 'kiko-center-host'), 'GitHub asks for full code access: centered warning'); await pg.close();

  // Two consent screens in a row: the second must still warn (a warning on one app must not silence the next).
  pg = await open(G('https://www.googleapis.com/auth/gmail.readonly')); await seen(pg, 'kiko-corner-host'); await pg.goto(G('https://www.googleapis.com/auth/drive.readonly')); await pg.waitForTimeout(800);
  ok(await seen(pg, 'kiko-corner-host'), 'a second, different consent screen still gets its own card'); await pg.close();

  // Extension checkup: without the optional permission the audit asks first instead of failing.
  const id = sw.url().split('/')[2]; const pop = await ctx.newPage(); await pop.goto(`chrome-extension://${id}/ui/popup.html`);
  const r = await pop.evaluate(() => new Promise((res) => chrome.runtime.sendMessage({ type: 'audit-extensions' }, res)));
  ok(r && r.granted === false, 'extension audit without permission: asks first, reads nothing');
  const w = await ctx.newPage(); await w.goto(`http://127.0.0.1:${port}/`);
  const denied = await w.evaluate(() => new Promise((res) => { try { chrome.runtime.sendMessage({ type: 'audit-extensions' }, () => res('reachable')); } catch { res('page cannot reach the extension'); } }));
  ok(denied === 'page cannot reach the extension', 'ordinary web page cannot request the audit');
  await ctx.close(); srv.close(); process.exit(fail);
})();
