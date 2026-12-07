// KIKO background service worker: event orchestration, assessments, notifications, and alarms.

import './site-data.js';
import './site.js';
import './party.js';

import { assess, isSerious, isNotable } from './lib/assess.js';
import { lookup, syncRemoteIntel, loadCachedIntel, getThreatIntelMeta } from './lib/intel.js';
import { syncSuffixList, loadCachedSuffixList } from './lib/suffix-sync.js';
import { shouldShowTip, pickTip } from './lib/tips.js';
import { awardXp, DEFAULT_PROGRESS } from './lib/progress.js';
import { parseUrl, checkUrl } from './lib/url-checks.js';
import { assessDownload } from './lib/downloads.js';
import { isAdultSite } from './lib/adult-site.js';
import { checkConsentUrl, consentCarryOver } from './lib/consent.js';
import { auditExtension, snapshotExtension, detectPermissionIncrease, diffExtensionSnapshots } from './lib/extensions.js';

const DEFAULT_SETTINGS = {
  onboarded: false,
  monitoring: 'auto',         // 'auto' | 'manual'
  tipFrequencyMinutes: 30,    // 0 = only when I ask
  tipTopic: 'everyday',       // everyday | developer | both
  quietStart: 22, quietEnd: 7,
  animations: true, sound: false,
  protectClipboard: true,     // swap a dangerous copied command for a harmless note
  coverEyes: false            // optional "eyes-closed mode", off unless the user turns it on
};

// Remembered in memory only (never saved): tabs where the eyes-closed message already showed for a site.
const peeked = new Set();

const get = async (area, key, fallback) => {
  const r = await chrome.storage[area].get(key);
  return r[key] ?? fallback;
};
const settings = async () => ({ ...DEFAULT_SETTINGS, ...(await get('local', 'settings', {})) });

// Toolbar state
const ICON_FOR = { danger: 'panic', caution: 'worried', info: 'curious', unknown: 'curious', clear: 'idle' };
const BADGE = {
  danger: { text: '!', color: '#d92d20' },
  caution: { text: '?', color: '#f79009' },
  info: { text: '', color: '#2f6bff' },
  unknown: { text: '', color: '#667085' },
  clear: { text: '', color: '#2f6bff' }
};

async function setToolbar(tabId, level) {
  const name = ICON_FOR[level] || 'idle';
  const b = BADGE[level] || BADGE.clear;
  try {
    await chrome.action.setIcon({ tabId, path: { 16: `icons/${name}-16.png`, 32: `icons/${name}-32.png` } });
    await chrome.action.setBadgeText({ tabId, text: b.text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: b.color });
  } catch { /* tab closed */ }
}

async function saveAssessment(tabId, a) { await chrome.storage.session.set({ [`tab:${tabId}`]: a }); }
const loadAssessment = async (tabId) => get('session', `tab:${tabId}`, null);

// A host the user chose to continue to is not re-interrupted this session.
const isDismissed = async (host) => (await get('session', 'dismissed', [])).includes(host);

// Mild corner cards show at most once per site every 30 minutes, so browsing stays calm.
async function cornerAllowed(host) {
  const seen = await get('session', 'cornerSeen', {});
  if (seen[host] && Date.now() - seen[host] < 30 * 60_000) return false;
  const now = Date.now();
  for (const h of Object.keys(seen)) if (now - seen[h] >= 30 * 60_000) delete seen[h];
  seen[host] = now;
  await chrome.storage.session.set({ cornerSeen: seen });
  return true;
}

async function handleAssessment(tabId, a) {
  await saveAssessment(tabId, a);
  await setToolbar(tabId, a.level);
  if (!a.consent && await isDismissed(a.host)) return;
  if (a.tier === 'center') {
    try { await chrome.tabs.sendMessage(tabId, { type: 'show-warning', mode: 'center', assessment: a }); } catch { /* script not ready */ }
    chrome.notifications.create(`kiko-warn-${tabId}`, {
      type: 'basic', iconUrl: 'icons/panic-128.png',
      title: 'KIKO: hold on!', message: `${a.domain}: ${a.summary}`, priority: 2
    });
  } else if (a.tier === 'corner' && (a.consent || await cornerAllowed(a.host))) {
    try { await chrome.tabs.sendMessage(tabId, { type: 'show-warning', mode: 'corner', assessment: a }); } catch { /* script not ready */ }
  }
}

// Consent warnings survive the redirect from the first OAuth address to the page that draws "Allow".
async function consentFor(tabId, url) {
  const key = `consent:${tabId}`;
  const direct = checkConsentUrl(url);
  if (direct) { await chrome.storage.session.set({ [key]: { consent: direct, at: Date.now() } }); return direct; }
  const stored = await get('session', key, null);
  const carried = consentCarryOver(stored, url);
  if (stored && !carried) await chrome.storage.session.remove(key);
  return carried;
}

// Check many links at once (all on-device). Only worrying ones are returned.
function checkLinkBatch(urls) {
  const results = {};
  for (const url of (urls || []).slice(0, 300)) {
    if (!parseUrl(url)) continue;
    // A plain http link on its own isn't worth a warning, so it's ignored here.
    const a = assess({ url, intel: lookup(url), urlFindings: checkUrl(url).filter(f => f.id !== 'insecure-http') });
    if (a && (a.tier === 'center' || a.tier === 'corner')) results[url] = a;
  }
  return results;
}

let intelReady = loadCachedIntel().catch(() => {});
let pslReady = loadCachedSuffixList().catch(() => {});

// Downloads
chrome.downloads.onCreated.addListener(async (item) => {
  await intelReady;
  const url = item.finalUrl || item.url;
  const r = assessDownload({ url, finalUrl: item.finalUrl, filename: item.filename, intel: parseUrl(url) ? lookup(url) : undefined });
  if (r.tier === 'quiet') return;
  await rememberFlaggedDownload(item.id);
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const payload = { type: 'show-download', id: item.id, mode: r.tier, headline: r.headline, summary: r.summary, expression: r.expression, findings: r.findings, name: r.name };
  let delivered = false;
  if (tab?.id) { try { await chrome.tabs.sendMessage(tab.id, payload); delivered = true; } catch { /* no content script on this page */ } }
  if (!delivered || r.tier === 'center') {
    chrome.notifications.create(`kiko-dl-${item.id}`, { type: 'basic', iconUrl: 'icons/worried-128.png', title: r.headline, message: r.summary, priority: 2 });
  }
});

// Quick URL-only check at navigation start (before the page loads)
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'loading' || !tab.url || !parseUrl(tab.url)) return;
  await intelReady;
  await pslReady;
  const s = await settings();
  if (s.monitoring !== 'auto') { await setToolbar(tabId, 'clear'); return; }
  const consent = await consentFor(tabId, tab.url);
  const a = assess({ url: tab.url, intel: lookup(tab.url), page: consent ? { consent } : null });
  if (a) { await saveAssessment(tabId, a); await setToolbar(tabId, a.level); }
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove([`tab:${tabId}`, `consent:${tabId}`]));

// Messages
// Privileged requests (settings, progress, sync) are accepted only from KIKO's own pages. Content
// scripts run next to untrusted page code, so they get a short list of narrow requests and the
// page address always comes from the browser (sender.tab.url), never from the message.
const EXT_ORIGIN = chrome.runtime.getURL('');
const fromOwnPage = (s) => s.id === chrome.runtime.id && typeof s.url === 'string' && s.url.startsWith(EXT_ORIGIN);
const fromPageScript = (s) => s.id === chrome.runtime.id && !!s.tab && s.frameId === 0;

const isHour = (v) => v === null || (Number.isInteger(v) && v >= 0 && v < 24);
const SETTING_RULES = {
  onboarded: (v) => typeof v === 'boolean',
  monitoring: (v) => v === 'auto' || v === 'manual',
  tipFrequencyMinutes: (v) => [0, 15, 30, 60, 1440].includes(v),
  tipTopic: (v) => ['everyday', 'developer', 'both'].includes(v),
  quietStart: isHour, quietEnd: isHour,
  animations: (v) => typeof v === 'boolean',
  sound: (v) => typeof v === 'boolean',
  coverEyes: (v) => typeof v === 'boolean',
  protectClipboard: (v) => typeof v === 'boolean'
};
function cleanSettings(patch) {
  const out = {};
  if (patch && typeof patch === 'object') {
    for (const [k, ok] of Object.entries(SETTING_RULES)) if (k in patch && ok(patch[k])) out[k] = patch[k];
  }
  return out;
}

const AWARD_KINDS = new Set(['tip', 'investigation', 'wentBack']);
const MAX_LINKS = 300, MAX_URL_LENGTH = 2048, MAX_DISMISSED = 200, MIN_SYNC_GAP_MS = 60_000;
let lastManualSync = 0;

// Only downloads KIKO itself warned about can be deleted from a page's "Delete the file" button.
async function rememberFlaggedDownload(id) {
  const list = await get('session', 'flaggedDownloads', []);
  await chrome.storage.session.set({ flaggedDownloads: [...list, id].slice(-20) });
}

const handlers = {
  async 'page-report'(msg, sender) {
    if (!fromPageScript(sender) || !parseUrl(sender.tab.url)) return {};
    await intelReady;
    await pslReady;
    const s = await settings();
    if (s.monitoring !== 'auto' && !msg.manual) return { skipped: true };
    const url = sender.tab.url;
    const consent = await consentFor(sender.tab.id, url);
    const reported = msg.page && typeof msg.page === 'object' ? msg.page : null;
    const page = consent ? { ...reported, consent } : reported;
    const a = assess({ url, intel: lookup(url), page });
    if (a) await handleAssessment(sender.tab.id, a);
    if (s.coverEyes) {
      const u = parseUrl(url);
      const key = `${sender.tab.id}|${u.hostname}`;
      if (!peeked.has(key) && isAdultSite({ url, rta: !!(page && page.adultLabel) }).adult) {
        if (peeked.size >= 200) peeked.clear();
        peeked.add(key);
        try { await chrome.tabs.sendMessage(sender.tab.id, { type: 'show-peek' }); } catch { /* page not ready */ }
      }
    }
    return { ok: true };
  },

  async 'page-config'(msg, sender) {
    if (!fromPageScript(sender)) return {};
    await pslReady;
    const u = parseUrl(sender.tab.url);
    const host = u ? u.hostname : '';
    return {
      protectClipboard: (await settings()).protectClipboard,
      site: host ? globalThis.KikoSite.siteOf(host) : '',
      quotesText: host ? globalThis.KikoParty.quotesText(host) : false
    };
  },

  async 'site-info'(msg, sender) {
    if (!fromPageScript(sender) || !parseUrl(sender.tab.url)) return { sites: {} };
    await pslReady;
    const pageHost = parseUrl(sender.tab.url).hostname;
    const raw = Array.isArray(msg.hosts) ? msg.hosts : [];
    const hosts = [];
    for (const h of raw) {
      if (typeof h === 'string' && h.length > 0 && h.length < 256) hosts.push(h.toLowerCase());
      if (hosts.length >= 300) break;
    }
    const sites = {};
    for (const h of [...new Set(hosts)]) {
      sites[h] = { site: globalThis.KikoSite.siteOf(h), same: globalThis.KikoSite.sameSite(h, pageHost) };
    }
    return { sites };
  },

  async 'check-links'(msg, sender) {
    if (!fromPageScript(sender) || !Array.isArray(msg.urls)) return { results: {}, redirects: {} };
    await intelReady;
    await pslReady;
    const urls = msg.urls.filter((u) => typeof u === 'string' && u.length <= MAX_URL_LENGTH).slice(0, MAX_LINKS);
    if ((await settings()).monitoring !== 'auto') return { results: {}, redirects: {} };
    const pageHost = parseUrl(sender.tab.url)?.hostname || '';
    const redirects = {};
    if (pageHost) {
      for (const url of urls) {
        const rd = globalThis.KikoParty.redirectTarget(url, pageHost);
        if (rd) redirects[url] = rd;
      }
    }
    return { results: checkLinkBatch(urls), redirects };
  },

  async 'cancel-download'(msg, sender) {
    if (!fromPageScript(sender) || !Number.isInteger(msg.id)) return {};
    if (!(await get('session', 'flaggedDownloads', [])).includes(msg.id)) return {};
    try { await chrome.downloads.cancel(msg.id); } catch { /* already finished */ }
    try { await chrome.downloads.removeFile(msg.id); } catch { /* nothing to remove */ }
    try { await chrome.downloads.erase({ id: msg.id }); } catch { /* already gone */ }
    return { ok: true };
  },

  async 'continued-anyway'(msg, sender) {
    const u = fromPageScript(sender) ? parseUrl(sender.tab.url) : null;
    if (u) {
      const list = await get('session', 'dismissed', []);
      await chrome.storage.session.set({ dismissed: [...new Set([...list, u.hostname])].slice(-MAX_DISMISSED) });
    }
    return { ok: true };
  },

  // The eyes-closed card's "Turn this off" button: may switch that one setting off, nothing else.
  async 'eyes-off'(msg, sender) {
    if (!fromPageScript(sender)) return {};
    await chrome.storage.local.set({ settings: { ...(await settings()), coverEyes: false } });
    return { ok: true };
  },

  async 'get-state'(msg, sender) {
    if (!fromOwnPage(sender)) return {};
    await intelReady;
    await pslReady;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    let a = tab ? await loadAssessment(tab.id) : null;
    if (!a && tab?.url && parseUrl(tab.url)) a = assess({ url: tab.url, intel: lookup(tab.url) });
    return {
      assessment: a,
      settings: await settings(),
      progress: await get('local', 'progress', DEFAULT_PROGRESS),
      pendingTip: await get('local', 'pendingTip', null),
      tabId: tab?.id ?? null,
      intelMeta: getThreatIntelMeta()
    };
  },

  async 'sync-intel'(msg, sender) {
    if (!fromOwnPage(sender)) return {};
    if (Date.now() - lastManualSync < MIN_SYNC_GAP_MS) return { ok: true, meta: getThreatIntelMeta() };
    lastManualSync = Date.now();
    intelReady = syncRemoteIntel();
    return { ok: true, meta: await intelReady };
  },

  async 'scan-now'(msg, sender) {
    if (!fromOwnPage(sender)) return {};
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return { ok: false };
    try { await chrome.tabs.sendMessage(tab.id, { type: 'rescan', manual: true }); } catch { return { ok: false }; }
    return { ok: true };
  },

  async 'save-settings'(msg, sender) {
    if (!fromOwnPage(sender)) return {};
    const merged = { ...(await settings()), ...cleanSettings(msg.settings) };
    await chrome.storage.local.set({ settings: merged });
    await syncGuard();
    await scheduleTips();
    if (cleanSettings(msg.settings).onboarded && merged.tipFrequencyMinutes) chrome.alarms.create('kiko-tip-first', { delayInMinutes: 3 });
    return { settings: merged };
  },

  async 'award'(msg, sender) {
    if (!fromOwnPage(sender) || !AWARD_KINDS.has(msg.kind)) return {};
    const r = awardXp(await get('local', 'progress', DEFAULT_PROGRESS), msg.kind);
    await chrome.storage.local.set({ progress: r.progress });
    return r;
  },

  async 'audit-extensions'(msg, sender) {
    if (!fromOwnPage(sender)) return {};
    if (!chrome.management?.getAll) return { granted: false };
    const all = await chrome.management.getAll();
    const { alerts } = await checkExtensionPermissions(all);
    const rank = { danger: 0, caution: 1, info: 2, clear: 3 };
    const results = all.filter((e) => e.enabled)
      .map((e) => auditExtension(e, chrome.runtime.id)).filter(Boolean)
      .sort((x, y) => rank[x.level] - rank[y.level]).slice(0, 100);
    return { granted: true, results, alerts };
  },

  // Marks the waiting tip as read. XP is given here, when the person has actually seen it.
  async 'read-tip'(msg, sender) {
    if (!fromOwnPage(sender)) return {};
    const pending = await get('local', 'pendingTip', null);
    await chrome.storage.local.remove('pendingTip');
    chrome.action.setBadgeText({ text: '' });
    if (!pending) return {};
    const r = awardXp(await get('local', 'progress', DEFAULT_PROGRESS), 'tip');
    await chrome.storage.local.set({ progress: r.progress });
    return r;
  },

  // Settings screen: sends a tip right now so the person can check that notifications reach them.
  async 'test-tip'(msg, sender) {
    if (!fromOwnPage(sender)) return {};
    const level = await new Promise((res) => chrome.notifications.getPermissionLevel(res));
    await deliverTip({ force: true });
    return { level };
  },

  async 'next-tip'(msg, sender) {
    if (!fromOwnPage(sender)) return {};
    const p = await get('local', 'progress', DEFAULT_PROGRESS);
    return { tip: pickTip(p.tipsSeen, (await settings()).tipTopic) };
  }
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handle = msg && typeof msg.type === 'string' && Object.hasOwn(handlers, msg.type) ? handlers[msg.type] : null;
  if (!handle) return false;
  handle(msg, sender).then(sendResponse, () => sendResponse({}));
  return true;
});

// Tips & Threat Sync Alarms
// Alarms are only (re)created when missing or changed. This runs on every worker start, and recreating an
// alarm restarts its timer, so a busy browser would otherwise keep pushing the next tip back.
async function ensureAlarm(name, periodInMinutes) {
  const have = await chrome.alarms.get(name);
  if (!periodInMinutes) { if (have) await chrome.alarms.clear(name); return; }
  if (!have || have.periodInMinutes !== periodInMinutes) chrome.alarms.create(name, { periodInMinutes });
}

async function scheduleTips() {
  const s = await settings();
  await ensureAlarm('kiko-tip', s.tipFrequencyMinutes ? Math.min(s.tipFrequencyMinutes, 15) : 0);
}

async function scheduleThreatSync() {
  await ensureAlarm('kiko-sync-intel', 360); // every 6 hours
}

// A tip is kept inside KIKO (badge plus a card in the popup) as well as sent as a notification, because
// the operating system can hide notifications (Focus Assist, Do Not Disturb, blocked in system settings).
async function deliverTip({ force = false } = {}) {
  const s = await settings();
  const lastTipAt = await get('local', 'lastTipAt', 0);
  if (!force && !shouldShowTip({ now: new Date(), lastTipAt, frequencyMinutes: s.tipFrequencyMinutes, quietStart: s.quietStart, quietEnd: s.quietEnd })) return false;
  const p = await get('local', 'progress', DEFAULT_PROGRESS);
  const text = pickTip(p.tipsSeen, s.tipTopic);
  if (!force) {
    await chrome.storage.local.set({ lastTipAt: Date.now(), pendingTip: { text, at: Date.now() } });
    chrome.action.setBadgeText({ text: 'TIP' });
    chrome.action.setBadgeBackgroundColor({ color: '#1d4ed8' });
  }
  // A new id each time: reusing one makes Chrome update the old notification silently instead of showing a new one.
  const old = await get('session', 'tipNotificationId', null);
  if (old) chrome.notifications.clear(old);
  const id = `kiko-tip-${Date.now()}`;
  await chrome.storage.session.set({ tipNotificationId: id });
  chrome.notifications.create(id, { type: 'basic', iconUrl: 'icons/happy-128.png', title: 'KIKO tip', message: text, priority: 0 });
  return true;
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'kiko-sync-intel') {
    intelReady = syncRemoteIntel();
    await intelReady;
    pslReady = syncSuffixList().catch(() => {});
    await pslReady;
    if (chrome.management?.getAll) await checkExtensionPermissions().catch(() => {});
    return;
  }
  if (alarm.name === 'kiko-tip' || alarm.name === 'kiko-tip-first') await deliverTip();
});

// Extension permission-change alerts (only runs when optional 'management' permission was granted).
async function checkExtensionPermissions(list = null) {
  if (!chrome.management?.getAll) return { alerts: [] };
  const all = list || await chrome.management.getAll();
  const prev = await get('local', 'extSnapshots', {});
  const storedAlerts = await get('local', 'extAlerts', []);
  const { nextMap, alerts: fresh } = diffExtensionSnapshots(prev, all, chrome.runtime.id);
  const now = Date.now();
  const tagged = fresh.map((a) => ({ ...a, at: now }));
  const combined = [...tagged, ...storedAlerts].slice(0, 20);
  // Skip the write when nothing changed: this runs on every worker start.
  if (tagged.length || JSON.stringify(nextMap) !== JSON.stringify(prev)) await chrome.storage.local.set({ extSnapshots: nextMap, extAlerts: combined });
  for (const a of tagged) {
    chrome.notifications.create(`kiko-ext-upd-${a.id}-${now}`, {
      type: 'basic', iconUrl: 'icons/worried-128.png', priority: 2,
      title: 'KIKO: an extension gained new access',
      message: `${a.name}: ${a.reasons[0]}. Make sure you expected this change.`
    });
  }
  return { alerts: combined };
}

// Warn when a newly added extension is powerful and unreviewed, or when an existing extension gains
// powerful access. Only works once the person has allowed KIKO to see their extensions.
let watchingExtensions = false;
function watchExtensions() {
  if (watchingExtensions || !chrome.management?.onInstalled) return;
  watchingExtensions = true;
  chrome.management.onInstalled.addListener(async (info) => {
    const snap = snapshotExtension(info, chrome.runtime.id);
    if (snap) {
      const prev = await get('local', 'extSnapshots', {});
      prev[snap.id] = snap;
      await chrome.storage.local.set({ extSnapshots: prev });
    }
    const r = auditExtension(info, chrome.runtime.id);
    if (!r || !r.alert) return;
    chrome.notifications.create(`kiko-ext-${r.id}`, {
      type: 'basic', iconUrl: 'icons/worried-128.png', priority: 2,
      title: 'KIKO: a new extension has wide access', message: `${r.name}: ${r.reasons[0].text}. Make sure you meant to add it.`
    });
  });
  if (chrome.management.onUpdated) {
    chrome.management.onUpdated.addListener(async (info) => {
      const prev = await get('local', 'extSnapshots', {});
      const inc = detectPermissionIncrease(prev[info.id], info, chrome.runtime.id);
      const snap = snapshotExtension(info, chrome.runtime.id);
      if (snap) prev[snap.id] = snap;
      else delete prev[info.id];
      if (inc) {
        const storedAlerts = await get('local', 'extAlerts', []);
        const entry = { ...inc, at: Date.now() };
        await chrome.storage.local.set({ extSnapshots: prev, extAlerts: [entry, ...storedAlerts].slice(0, 20) });
        chrome.notifications.create(`kiko-ext-upd-${inc.id}-${Date.now()}`, {
          type: 'basic', iconUrl: 'icons/worried-128.png', priority: 2,
          title: 'KIKO: an extension gained new access',
          message: `${inc.name}: ${inc.reasons[0]}. Make sure you expected this change.`
        });
      } else {
        await chrome.storage.local.set({ extSnapshots: prev });
      }
    });
  }
}
watchExtensions();
chrome.permissions.onAdded.addListener(watchExtensions);

chrome.notifications.onClicked.addListener((id) => chrome.notifications.clear(id));

// The clipboard guard is registered for every page and frame. Which file is registered (protect or
// watch) is the on/off switch, so no page script can change it.
const GUARD_ID = 'kiko-clipboard-guard';
async function syncGuard() {
  const mode = (await settings()).protectClipboard ? 'guard-protect.js' : 'guard-watch.js';
  const js = ['clickfix.js', 'guard-core.js', mode];
  try {
    const [have] = await chrome.scripting.getRegisteredContentScripts({ ids: [GUARD_ID] });
    if (have && JSON.stringify(have.js) === JSON.stringify(js)) return;
    if (have) await chrome.scripting.unregisterContentScripts({ ids: [GUARD_ID] });
    await chrome.scripting.registerContentScripts([{
      id: GUARD_ID, js, matches: ['http://*/*', 'https://*/*'], runAt: 'document_start',
      world: 'MAIN', allFrames: true, matchOriginAsFallback: true, persistAcrossSessions: true
    }]);
  } catch { /* retried on the next start or settings change */ }
}

async function initExtension() {
  await syncGuard();
  await intelReady;
  await pslReady;
  await scheduleTips();
  await scheduleThreatSync();
  const meta = getThreatIntelMeta();
  if (!meta.lastSyncAt || Date.now() - meta.lastSyncAt > 6 * 3600_000) {
    intelReady = syncRemoteIntel().catch(() => {});
  }
}

// Automatically initialize extension and cache on every service worker start/wake-up
initExtension().catch(() => {});

chrome.runtime.onInstalled.addListener(async (d) => {
  if (d.reason === 'install') await chrome.storage.local.set({ settings: DEFAULT_SETTINGS, progress: DEFAULT_PROGRESS });
  await initExtension();
});
chrome.runtime.onStartup.addListener(initExtension);
