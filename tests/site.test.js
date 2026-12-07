import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Load site.js WITHOUT site-data.js first so we can verify fail-toward-caution behavior before load().
import '../extension/site.js';
import '../extension/party.js';
import { assess } from '../extension/lib/assess.js';
import { syncSuffixList, loadCachedSuffixList, PSL_WEEK_MS } from '../extension/lib/suffix-sync.js';

const S = globalThis.KikoSite;
const P = globalThis.KikoParty;
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

function makeSyntheticPsl(extraRules = 5050) {
  const lines = [
    '// ===BEGIN ICANN DOMAINS===',
    'com',
    'org',
    'co.uk',
    '*.ck',
    '!www.ck',
    '*.wildtest',
    '!keep.wildtest',
    'xn--fiqs8s',
    '// ===END ICANN DOMAINS===',
    '// ===BEGIN PRIVATE DOMAINS===',
    'github.io',
    'vercel.app',
    '*.compute.example',
    '// ===END PRIVATE DOMAINS==='
  ];
  for (let i = 0; i < extraRules; i++) lines.push(`tld${i}.example`);
  return lines.join('\n');
}

function makeStorage(initial = {}) {
  const map = { ...initial };
  return {
    data: map,
    async get(keys) {
      if (keys == null) return { ...map };
      if (typeof keys === 'string') return keys in map ? { [keys]: map[keys] } : {};
      const out = {};
      for (const k of keys) if (k in map) out[k] = map[k];
      return out;
    },
    async set(obj) {
      Object.assign(map, obj);
    }
  };
}

test('PSL: before a list is loaded, every distinct host is its own site (fails toward caution)', () => {
  const info = S.info('www.example.com');
  assert.equal(info.known, false);
  assert.equal(info.site, 'www.example.com');
  assert.equal(S.sameSite('a.example.com', 'b.example.com'), false);
  assert.equal(S.sameSite('a.example.com', 'a.example.com'), true);
});

test('PSL: synthetic list resolves normal, co.uk, wildcard, exception, IDN, localhost, IP, and shared hosts', () => {
  const snap = S.compile(makeSyntheticPsl(), '2026-12-01');
  assert.ok(snap && snap.count >= 5000);
  assert.equal(S.load(snap), true);

  assert.equal(S.siteOf('www.example.com'), 'example.com');
  assert.equal(S.siteOf('a.b.example.co.uk'), 'example.co.uk');
  assert.equal(S.siteOf('foo.bar.wildtest'), 'foo.bar.wildtest');
  assert.equal(S.siteOf('sub.keep.wildtest'), 'keep.wildtest');
  assert.equal(S.siteOf('sub.www.ck'), 'www.ck');
  assert.equal(S.siteOf('sub.other.ck'), 'sub.other.ck');
  assert.equal(S.siteOf('example.中国'), 'example.xn--fiqs8s');
  assert.equal(S.siteOf('127.0.0.1'), '127.0.0.1');
  assert.equal(S.siteOf('localhost'), 'localhost');
  assert.equal(S.siteOf('intranet'), 'intranet');

  const gh = S.info('x.github.io');
  assert.equal(gh.site, 'x.github.io');
  assert.equal(gh.shared, true);
  assert.equal(gh.known, true);

  assert.equal(S.siteOf('paypal-fake.vercel.app'), 'paypal-fake.vercel.app');
  assert.equal(S.siteOf('readiness-ten.vercel.app'), 'readiness-ten.vercel.app');
  assert.equal(S.sameSite('paypal-fake.vercel.app', 'readiness-ten.vercel.app'), false);
  assert.equal(S.sameSite('sub.readiness-ten.vercel.app', 'readiness-ten.vercel.app'), true);
});

test('PSL: damaged or tiny lists are refused and the previous list keeps working', () => {
  assert.equal(S.compile('com\norg\nco.uk\n', '2026-12-01'), null, 'tiny list rejected by compile');
  assert.equal(S.load({ normal: ['com'], wildcard: [], exception: [], privateRules: [] }), false, 'tiny snapshot rejected by load');

  // > 40,000 rules rejected
  const huge = Array.from({ length: 40005 }, (_, i) => `r${i}.test`).join('\n');
  assert.equal(S.compile(huge, '2026-12-01'), null);

  // List >= 5000 rules that fails known-answer checks (missing vercel.app private entry) is rejected
  const badKat = Array.from({ length: 5050 }, (_, i) => `kat${i}.test`).concat(['com', 'co.uk']).join('\n');
  const badSnap = S.compile(badKat, '2026-12-01');
  assert.ok(badSnap, 'compile accepts valid count');
  assert.equal(S.load(badSnap), false, 'load rejects failed known-answer checks');

  // Previous working list still answers accurately
  assert.equal(S.siteOf('readiness-ten.vercel.app'), 'readiness-ten.vercel.app');
  assert.equal(S.info('x.github.io').shared, true);
});

test('PSL: bundled real site-data.js loads and separates shared hosting tenants', async () => {
  await import('../extension/site-data.js');
  assert.equal(S.load(globalThis.KIKO_PSL), true);
  assert.equal(S.sameSite('paypal-fake.vercel.app', 'readiness-ten.vercel.app'), false);
  assert.equal(S.siteOf('readiness-ten.vercel.app'), 'readiness-ten.vercel.app');
  assert.equal(S.info('x.github.io').site, 'x.github.io');
  assert.equal(S.info('x.github.io').shared, true);
  assert.equal(S.info('a.b.example.co.uk').site, 'example.co.uk');
  assert.equal(S.info('a.b.example.co.uk').shared, false);
});

test('assess: www.example.com posting to login.example.com raises no warning; different site still does', () => {
  const sameSiteForm = assess({
    url: 'https://www.example.com/signin',
    intel: { status: 'none' },
    page: { passwordForm: true, formHost: 'login.example.com', trackers: [], iframes: [], externalScripts: [] }
  });
  assert.equal(sameSiteForm.level, 'clear');
  assert.ok(!sameSiteForm.findings.some((f) => f.id === 'form-elsewhere'));

  const diffSiteForm = assess({
    url: 'https://www.example.com/signin',
    intel: { status: 'none' },
    page: { passwordForm: true, formHost: 'collector.example.net', trackers: [], iframes: [], externalScripts: [] }
  });
  assert.equal(diffSiteForm.level, 'caution');
  assert.ok(diffSiteForm.findings.some((f) => f.id === 'form-elsewhere'));

  const vercelCross = assess({
    url: 'https://app-one-demo.vercel.app/signin',
    intel: { status: 'none' },
    page: { passwordForm: true, formHost: 'readiness-ten.vercel.app', trackers: [], iframes: [], externalScripts: [] }
  });
  assert.equal(vercelCross.level, 'caution');
  assert.ok(vercelCross.findings.some((f) => f.id === 'form-elsewhere'));
});

test('party: forwarding link between two vercel.app apps is noted', () => {
  const rd = P.redirectTarget('https://app-one.vercel.app/go?url=https%3A%2F%2Fapp-two.vercel.app%2Flogin', 'blog.example.org');
  assert.deepEqual(rd, { via: 'app-one.vercel.app', to: 'app-two.vercel.app' });
});

test('assess: shared-host-login is info severity and stays quiet beside another low finding', () => {
  const a = assess({
    url: 'https://my-login-app-demo-portal.vercel.app/',
    intel: { status: 'none' },
    page: { passwordForm: true, formHost: 'my-login-app-demo-portal.vercel.app', trackers: [], iframes: [], externalScripts: [] }
  });
  const shared = a.findings.find((f) => f.id === 'shared-host-login');
  assert.ok(shared, 'shared-host-login finding added');
  assert.equal(shared.severity, 'info');
  assert.match(shared.text, /vercel\.app/);
  // Also has 1 low finding (excessive-hyphens); total lows is 1, so it must stay info/quiet.
  assert.ok(a.findings.some((f) => f.id === 'excessive-hyphens' && f.severity === 'low'));
  assert.equal(a.level, 'info');
  assert.equal(a.tier, 'quiet');
  assert.equal(a.domain, 'my-login-app-demo-portal.vercel.app');
});

test('suffix-sync: refreshes with valid list, enforces weekly limit, and keeps current list on failure', async () => {
  const storage = makeStorage();
  let t = 1_000_000_000;
  let calls = 0;

  const res1 = await syncSuffixList({
    area: storage,
    now: () => t,
    fetchFn: async () => {
      calls++;
      return { ok: true, headers: { get: () => '100000' }, async text() { return makeSyntheticPsl(5100); } };
    }
  });
  assert.equal(res1.ok, true);
  assert.equal(res1.skipped, false);
  assert.equal(calls, 1);
  assert.ok(storage.data.psl && storage.data.pslMeta.lastSyncAt === t);

  // Within a week: skipped without fetching
  t += PSL_WEEK_MS - 60_000;
  const res2 = await syncSuffixList({
    area: storage,
    now: () => t,
    fetchFn: async () => { calls++; throw new Error('should not fetch'); }
  });
  assert.equal(res2.ok, true);
  assert.equal(res2.skipped, true);
  assert.equal(calls, 1);

  // Past a week, failed fetch keeps current list & metadata intact
  t += 120_000;
  const prevDate = storage.data.pslMeta.date;
  const res3 = await syncSuffixList({
    area: storage,
    now: () => t,
    fetchFn: async () => { calls++; return { ok: false }; }
  });
  assert.equal(res3.ok, false);
  assert.equal(calls, 2);
  assert.equal(storage.data.pslMeta.date, prevDate);
  assert.equal(S.siteOf('sub.keep.wildtest'), 'keep.wildtest', 'previous list still active');

  // Tiny/damaged payload keeps current list
  const res4 = await syncSuffixList({
    area: storage,
    now: () => t,
    fetchFn: async () => ({ ok: true, headers: { get: () => '20' }, async text() { return 'com\norg\n'; } })
  });
  assert.equal(res4.ok, false);
  assert.equal(S.siteOf('sub.keep.wildtest'), 'keep.wildtest');

  // Restores real bundled list for cache test
  S.load(globalThis.KIKO_PSL);
  await loadCachedSuffixList(storage);
});

test('manifest content scripts do not include site.js, site-data.js, or party.js', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'extension', 'manifest.json'), 'utf8'));
  const allJs = (manifest.content_scripts || []).flatMap((cs) => cs.js || []);
  for (const forbidden of ['site.js', 'site-data.js', 'party.js']) {
    assert.ok(!allJs.includes(forbidden), `${forbidden} must not be in manifest content_scripts`);
  }
});

test('background worker uses ensureAlarm and does not unconditionally clear/recreate alarms on start', () => {
  const bg = fs.readFileSync(path.join(root, 'extension', 'background.js'), 'utf8');
  assert.match(bg, /async function ensureAlarm\(/);
  assert.match(bg, /ensureAlarm\('kiko-tip'/);
  assert.match(bg, /ensureAlarm\('kiko-sync-intel'/);
});
