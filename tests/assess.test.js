import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/site-data.js';
import '../extension/site.js';
import '../extension/party.js';
import { assess, isSerious } from '../extension/lib/assess.js';
import { lookup, parseFeed } from '../extension/lib/intel.js';
import { checkUrl } from '../extension/lib/url-checks.js';
import '../extension/tracker-domains.js';

const run = (url, page = null, list) => assess({ url, intel: lookup(url, list), page });

test('known phishing URL -> danger, panic, interrupting warning', () => {
  const a = run('https://kiko-phish-demo.example/login');
  assert.equal(a.level, 'danger');
  assert.equal(a.expression, 'panic');
  assert.ok(isSerious(a));
  assert.equal(a.findings[0].kind, 'confirmed');
});

test('subdomain of a listed domain still matches', () => {
  assert.equal(run('https://a.b.kiko-phish-demo.example/').level, 'danger');
});

test('legit site with trackers -> info, never called malicious', () => {
  const a = run('https://example.org/', { trackers: ['Google Analytics', 'Meta Pixel'], iframes: [], externalScripts: [] });
  assert.equal(a.level, 'info');
  assert.equal(a.expression, 'curious');
  assert.ok(!isSerious(a));
});

test('tracker labels match specific vendor domains, not broad social domains', () => {
  const identify = globalThis.KikoTrackerDomains.trackerFor;
  assert.equal(identify('region1.google-analytics.com'), 'Google Analytics');
  assert.equal(identify('analytics.tiktok.com'), 'TikTok Pixel');
  assert.equal(identify('www.tiktok.com'), null);
  assert.equal(identify('www.googletagmanager.com'), null);
  const a = run('https://example.org/', { trackerCandidates: [
    { host: 'region1.google-analytics.com', name: identify('region1.google-analytics.com') },
    { host: 'analytics.tiktok.com', name: identify('analytics.tiktok.com') }
  ], iframes: [], externalScripts: [] });
  const finding = a.findings.find((f) => f.id === 'trackers');
  assert.match(finding.text, /Google Analytics \(region1\.google-analytics\.com\)/);
  assert.match(finding.text, /TikTok Pixel \(analytics\.tiktok\.com\)/);
});

test('clean site -> clear, never claims safe, no manufactured warning', () => {
  const a = run('https://example.org/', { trackers: [], iframes: [], externalScripts: [] });
  assert.equal(a.level, 'clear');
  assert.equal(a.canClaimSafe, false);
  assert.equal(a.findings.length, 0);
});

test('threat list unavailable -> honest "unknown"', () => {
  const a = run('https://example.org/', { trackers: [], iframes: [], externalScripts: [] }, []);
  assert.equal(a.intelStatus, 'unavailable');
  assert.equal(a.level, 'unknown');
});

test('a lone hidden cross-site iframe is only a note (ad tech uses them everywhere)', () => {
  const a = run('https://example.org/', { trackers: [], iframes: [{ host: 'evil-cdn.net', hidden: true }], externalScripts: [] });
  assert.equal(a.level, 'info');
  assert.ok(!isSerious(a));
});

test('hidden iframe plus another warning sign -> caution, not danger', () => {
  const a = run('http://example.org/', { trackers: [], iframes: [{ host: 'evil-cdn.net', hidden: true }], externalScripts: [] });
  assert.equal(a.level, 'caution');
  assert.ok(!isSerious(a));
});

test('visible video embed is informational only', () => {
  const a = run('https://example.org/', { trackers: [], iframes: [{ host: 'youtube.com', hidden: false }], externalScripts: [] });
  assert.equal(a.level, 'info');
});

test('password form posting to another site -> caution', () => {
  const a = run('https://example.org/', { passwordForm: true, formPostsElsewhere: true, formHost: 'collector.net', trackers: [], iframes: [], externalScripts: [] });
  assert.equal(a.level, 'caution');
});

test('lookalike domain detection', () => {
  assert.ok(checkUrl('https://paypa1.com/login').some(f => f.id === 'lookalike'));
  assert.ok(checkUrl('https://paypal-secure-login.com/').some(f => f.id === 'lookalike'));
  assert.ok(checkUrl('https://login.paypal.com/').every(f => f.id !== 'lookalike'));
  assert.ok(checkUrl('https://www.google.com/').every(f => f.id !== 'lookalike'));
  assert.ok(checkUrl('https://metamask-claim-airdrop.xyz/').some(f => f.id === 'lookalike'));
});

test('excessive hyphens and unusual port are flagged', () => {
  const hyphens = checkUrl('https://secure-account-verification-login-portal.com/');
  assert.ok(hyphens.some(f => f.id === 'excessive-hyphens'));

  const port = checkUrl('https://example.com:8443/login');
  assert.ok(port.some(f => f.id === 'unusual-port'));
});

test('plain http and raw IP are flagged', () => {
  const ids = checkUrl('http://192.168.1.5/login').map(f => f.id);
  assert.ok(ids.includes('insecure-http') && ids.includes('ip-host'));
});

test('non-web URLs are ignored', () => {
  assert.equal(assess({ url: 'chrome://settings' }), null);
});

test('parseFeed parses external threat feeds correctly', () => {
  const raw = '# OpenPhish feed\nhttps://evil-phish.net/login\nhttp://malware.org/download/\n';
  const parsed = parseFeed(raw, 'OpenPhish', 'phishing');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].domain, 'evil-phish.net');
  assert.equal(parsed[0].source, 'OpenPhish');
});

test('external threat feed matches trigger danger', () => {
  const feedList = [{ domain: 'live-phish-source.com', category: 'phishing', source: 'OpenPhish' }];
  const a = run('https://live-phish-source.com/account', null, feedList);
  assert.equal(a.level, 'danger');
  assert.ok(a.findings.some(f => f.id === 'intel-match' && f.source === 'OpenPhish'));
});

test('scary-pressure page that posts to a chat/form service is a likely fake -> center pop-up', () => {
  const a = run('https://example.org/', { trackers: [], iframes: [], externalScripts: [], suspiciousFormEndpoint: true, urgentScamSignal: true });
  assert.equal(a.level, 'danger');
  assert.equal(a.confidence, 'likely');
  assert.equal(a.tier, 'center');
});

test('single mild signals stay in the corner, not a pop-up', () => {
  const quiet = { trackers: [], iframes: [], externalScripts: [] };
  const urgent = run('https://example.org/', { ...quiet, urgentScamSignal: true });
  assert.equal(urgent.level, 'caution'); assert.equal(urgent.tier, 'corner');
  const hook = run('https://example.org/', { ...quiet, suspiciousFormEndpoint: true });
  assert.equal(hook.tier, 'corner');
  assert.ok(!isSerious(urgent));
});

test('severity tiers: reported = center, lookalike + password form = center, trackers = quiet', () => {
  assert.equal(run('https://kiko-phish-demo.example/').tier, 'center');
  assert.equal(run('https://kiko-phish-demo.example/').confidence, 'reported');
  const fake = run('https://paypa1.com/login', { passwordForm: true, trackers: [], iframes: [], externalScripts: [] });
  assert.equal(fake.tier, 'center'); assert.equal(fake.confidence, 'likely');
  assert.equal(run('https://example.org/', { trackers: ['Meta Pixel'], iframes: [], externalScripts: [] }).tier, 'quiet');
});

test('user-facing text avoids jargon', () => {
  const a = run('https://kiko-phish-demo.example/', { trackers: ['Meta Pixel'], iframes: [{ host: 'x.net', hidden: true }], externalScripts: [], passwordForm: true, formPostsElsewhere: true, formHost: 'c.net' });
  const text = [a.headline, a.summary, ...a.actions, ...a.findings.map(f => f.text)].join(' ');
  for (const bad of [/phish/i, /iframe/i, /heuristic/i, /threat (list|intel)/i, /\bDNS\b/, /\bHTTP/, /\bscript/i, /OpenPhish|KIKO demo/])
    assert.ok(!bad.test(text), `jargon found: ${bad}`);
});

test('AMTSO phishing test page and WICAR are detected as danger', () => {
  const amtsoPhish = run('https://www.amtso.org/feature-settings-check-phishing-page/');
  assert.equal(amtsoPhish.level, 'danger');
  assert.ok(amtsoPhish.findings.some(f => f.source && f.source.includes('AMTSO')));

  const wicar = run('http://wicar.org/test-malware.html');
  assert.equal(wicar.level, 'danger');
  assert.ok(wicar.findings.some(f => f.source && f.source.includes('WICAR')));

  // Non-test pages on amtso.org should not be falsely flagged as threats
  const normalAmtso = run('https://www.amtso.org/about-amtso/');
  assert.notEqual(normalAmtso.level, 'danger');
});

test('a listed page on a shared host does not flag the whole host', async () => {
  const { parseFeed, lookup } = await import('../extension/lib/intel.js');
  const list = parseFeed('https://docs.google.com/forms/d/e/BAD123/viewform\nhttps://evil-site.com/login.php\n', 'OpenPhish');
  assert.equal(lookup('https://docs.google.com/forms/d/e/BAD123/viewform', list).status, 'match');
  assert.equal(lookup('http://docs.google.com/forms/d/e/BAD123/viewform', list).status, 'match', 'http/https variant');
  assert.equal(lookup('https://docs.google.com/document/d/mydoc/edit', list).status, 'none');
  assert.equal(lookup('https://evil-site.com/login.php?x=1', list).status, 'match');
  assert.equal(lookup('https://evil-site.com/other', list).status, 'none');
});

test('downloads: disguised program = center, plain installer = corner, pdf = quiet', async () => {
  const { assessDownload } = await import('../extension/lib/downloads.js');
  const disguised = assessDownload({ url: 'https://x.org/f', filename: '/Users/a/Downloads/invoice.pdf.exe' });
  assert.equal(disguised.tier, 'center');
  const setup = assessDownload({ url: 'https://example.org/setup.exe', filename: 'setup.exe' });
  assert.equal(setup.tier, 'corner');
  assert.equal(assessDownload({ url: 'https://example.org/a.pdf', filename: 'a.pdf' }).tier, 'quiet');
  assert.equal(assessDownload({ url: 'https://example.org/photo.jpg', filename: 'photo.jpg' }).tier, 'quiet');
  const bad = assessDownload({ url: 'https://kiko-phish-demo.example/a.zip', filename: 'a.zip', intel: { status: 'match', source: 'x' } });
  assert.equal(bad.tier, 'center');
  const http = assessDownload({ url: 'http://1.2.3.4/tool.exe', filename: 'tool.exe' });
  assert.ok(http.findings.some(f => f.id === 'insecure-source') && http.findings.some(f => f.id === 'ip-source'));
});

test('schemeless feed lines keep their path; bare hosts stay domain-level', async () => {
  const { parseFeed, lookup } = await import('../extension/lib/intel.js');
  const list = parseFeed('evil.example/steal.php\nbare-bad-host.example\n', 'T');
  assert.equal(lookup('https://evil.example/steal.php', list).status, 'match');
  assert.equal(lookup('https://evil.example/about', list).status, 'none');
  assert.equal(lookup('https://bare-bad-host.example/anything', list).status, 'match');
});

test('localhost test servers are not called "not private"; other plain-http and IP hosts still are', () => {
  for (const u of ['http://localhost:8080/', 'http://127.0.0.1:3000/x', 'http://app.localhost/']) assert.deepEqual(checkUrl(u).map((f) => f.id), [], u);
  assert.ok(checkUrl('http://192.168.1.5/').some((f) => f.id === 'insecure-http'));
  assert.ok(checkUrl('http://example.org/').some((f) => f.id === 'insecure-http'));
});
