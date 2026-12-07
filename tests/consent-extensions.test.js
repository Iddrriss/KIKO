import test from 'node:test';
import assert from 'node:assert/strict';
import { checkConsentUrl, consentCarryOver } from '../extension/lib/consent.js';
import { auditExtension, diffExtensionSnapshots } from '../extension/lib/extensions.js';

const G = (scope, extra = '') => `https://accounts.google.com/o/oauth2/v2/auth?client_id=x&response_type=code&scope=${encodeURIComponent(scope)}${extra}`;
const MS = (scope) => `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=x&scope=${encodeURIComponent(scope)}`;

test('consent: full-mailbox access on Google is danger', () => {
  const r = checkConsentUrl(G('openid email https://mail.google.com/'));
  assert.equal(r.level, 'danger'); assert.match(r.findings[0].plain, /ALL your email/);
});
test('consent: plain sign-in stays quiet, even with "stay signed in"', () => {
  assert.equal(checkConsentUrl(G('openid email profile')), null);
  assert.equal(checkConsentUrl(G('openid email profile', '&access_type=offline')), null);
  assert.equal(checkConsentUrl(MS('openid profile email offline_access User.Read')), null);
});
test('consent: staying signed in is mentioned only next to real access', () => {
  const r = checkConsentUrl(G('https://www.googleapis.com/auth/gmail.readonly', '&access_type=offline'));
  assert.equal(r.level, 'caution'); assert.ok(r.findings.some((f) => f.scope === 'offline_access'));
});
test('consent: Microsoft mail and file scopes', () => {
  assert.equal(checkConsentUrl(MS('Mail.ReadWrite offline_access')).level, 'danger');
  assert.equal(checkConsentUrl(MS('https://graph.microsoft.com/Files.Read.All')).level, 'caution');
});
test('consent: other pages, junk and huge input are handled', () => {
  assert.equal(checkConsentUrl('https://example.com/o/oauth2/auth?scope=https://mail.google.com/'), null);
  assert.equal(checkConsentUrl('not a url'), null);
  assert.equal(checkConsentUrl(G('x '.repeat(5000) + 'https://mail.google.com/')), null, 'scopes past the cap are ignored');
});

const store = (permissions, hostPermissions = [], extra = {}) => ({ id: 'a', name: 'X', type: 'extension', enabled: true, installType: 'normal', updateUrl: 'https://clients2.google.com/service/update2/crx', permissions, hostPermissions, ...extra });
const ALL = ['<all_urls>'];

test('extensions: everyday powerful extensions are cautioned, never called dangerous', () => {
  const everyday = {
    'password manager': store(['storage', 'tabs', 'cookies', 'scripting', 'activeTab', 'clipboardWrite'], ALL),
    'ad blocker': store(['declarativeNetRequest', 'storage', 'webRequest'], ALL),
    'dark mode': store(['storage', 'scripting'], ALL),
    'translator': store(['storage', 'contextMenus', 'scripting'], ALL),
    'vpn helper': store(['proxy', 'storage'], ['https://*/*'])
  };
  for (const [name, e] of Object.entries(everyday)) assert.equal(auditExtension(e, 'self').level, 'caution', name);
});
test('extensions: small extensions are clear or info', () => {
  assert.equal(auditExtension(store(['storage']), 'self').level, 'clear');
  assert.equal(auditExtension(store(['storage', 'tabs']), 'self').level, 'info');
});
test('extensions: wide access from an unreviewed source is danger', () => {
  assert.equal(auditExtension(store(['storage'], ALL, { installType: 'sideload' }), 'self').level, 'danger');
  assert.equal(auditExtension(store(['storage'], ALL, { installType: 'development' }), 'self').level, 'danger');
  assert.equal(auditExtension(store(['debugger']), 'self').level, 'danger');
});
test('extensions: skips itself and themes, notes managed ones calmly, flags outside updates', () => {
  assert.equal(auditExtension(store(['storage']), 'a'), null);
  assert.equal(auditExtension({ id: 't', type: 'theme' }, 'self'), null);
  assert.equal(auditExtension(store(['storage'], ALL, { installType: 'admin' }), 'self').level, 'info');
  assert.equal(auditExtension(store(['storage'], [], { updateUrl: 'https://updates.example.test/x.xml' }), 'self').level, 'caution');
});

test('extensions: a new install alerts when it has wide access plus another strong power', () => {
  const alerts = (e) => auditExtension(e, 'self').alert;
  assert.equal(alerts(store(['storage', 'cookies'], ALL)), true, 'all sites + cookies, even from the store');
  assert.equal(alerts(store(['storage', 'scripting'], ALL)), true);
  assert.equal(alerts(store(['storage', 'webRequest'], ALL)), true);
  assert.equal(alerts(store(['storage'], ALL, { installType: 'sideload' })), true);
  assert.equal(alerts(store(['storage'], ALL)), false, 'wide access alone stays quiet');
  assert.equal(alerts(store(['storage', 'cookies'], ['https://example.com/*'])), false, 'one site is not wide access');
  assert.equal(alerts(store(['storage', 'tabs'])), false);
  assert.equal(alerts(store(['storage', 'cookies'], ALL, { installType: 'admin' })), false, 'set up by an employer or school');
});

test('consent: the warning is kept across the redirect to the real Allow page, briefly', () => {
  const stored = { consent: checkConsentUrl(G('https://mail.google.com/')), at: 1_000_000 };
  const later = 1_000_000 + 60_000;
  assert.ok(consentCarryOver(stored, 'https://accounts.google.com/signin/oauth/consent?authuser=0&part=AJi8hAOpaque', later));
  assert.equal(consentCarryOver(stored, 'https://accounts.google.com/signin/oauth/consent?part=x', 1_000_000 + 16 * 60_000), null, 'expires');
  assert.equal(consentCarryOver(stored, 'https://accounts.google.com/signin/v2/identifier', later), null, 'an ordinary sign-in page is not covered');
  assert.equal(consentCarryOver(stored, 'https://example.com/signin/oauth/consent', later), null, 'other sites are not covered');
  assert.equal(consentCarryOver(null, 'https://accounts.google.com/signin/oauth/consent', later), null);
});

test('GitHub consent: powerful scopes explained, routine ones silent, other github pages ignored', async () => {
  const { checkConsentUrl } = await import('../extension/lib/consent.js');
  const r = checkConsentUrl('https://github.com/login/oauth/authorize?client_id=abc&scope=repo%2Cworkflow%20read%3Auser');
  assert.equal(r.provider, 'GitHub'); assert.equal(r.level, 'danger');
  assert.deepEqual(r.findings.map((f) => f.scope).sort(), ['repo', 'workflow']);
  assert.equal(checkConsentUrl('https://github.com/login/oauth/authorize?client_id=abc&scope=read:user%20user:email'), null);
  assert.equal(checkConsentUrl('https://github.com/login/oauth/authorize?client_id=abc'), null);
  assert.equal(checkConsentUrl('https://github.com/anthropics/repo?scope=repo'), null);
  assert.equal(checkConsentUrl('https://github.com.evil.test/login/oauth/authorize?scope=repo'), null);
});

test('extensions: detects when an existing extension gains powerful permissions or all-site access', () => {
  const base = [store(['storage'], ['https://example.com/*'], { id: 'ext1', name: 'Helper' })];
  const { nextMap, alerts: initialAlerts } = diffExtensionSnapshots({}, base, 'self');
  assert.deepEqual(initialAlerts, [], 'initial baseline produces no change alerts');
  assert.ok(nextMap.ext1 && Array.isArray(nextMap.ext1.permissions));

  // Unchanged extension produces no alert
  assert.deepEqual(diffExtensionSnapshots(nextMap, base, 'self').alerts, []);

  // Gains all-sites + cookies -> alerts
  const upgraded = [store(['storage', 'cookies'], ALL, { id: 'ext1', name: 'Helper' })];
  const { alerts } = diffExtensionSnapshots(nextMap, upgraded, 'self');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].id, 'ext1');
  assert.equal(alerts[0].gainedAllSites, true);
  assert.ok(alerts[0].gainedPermissions.includes('cookies'));
  assert.ok(alerts[0].reasons.length >= 2);
});
