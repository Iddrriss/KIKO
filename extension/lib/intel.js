// Threat list: bundled entries plus feeds cached on the device. Matching never leaves the browser.

import { parseUrl } from './url-checks.js';

export const BUNDLED_LIST = [
  { domain: 'kiko-phish-demo.example', category: 'phishing', source: 'KIKO demo list' },
  { domain: 'free-prize-claim.test', category: 'scam', source: 'KIKO demo list' },
  { domain: 'secure-paypa1-login.example', category: 'phishing', source: 'KIKO demo list' },
  { domain: 'malware-download-demo.example', category: 'malware', source: 'KIKO demo list' },

  // Industry Standard Test Targets (AMTSO & WICAR)
  { domain: 'amtso.org', path: 'check-desktop-phishing-page', category: 'phishing', source: 'AMTSO Phishing Standard Test' },
  { domain: 'amtso.org', path: 'feature-settings-check-phishing-page', category: 'phishing', source: 'AMTSO Phishing Standard Test' },
  { domain: 'check-phishing.amtso.org', category: 'phishing', source: 'AMTSO Phishing Standard Test' },
  { domain: 'wicar.org', category: 'malware', source: 'WICAR Security Test' },
  { domain: 'malware.wicar.org', category: 'malware', source: 'WICAR Security Test' }
];

export const INTEL_SOURCES = [
  { name: 'OpenPhish', url: 'https://openphish.com/feed.txt', category: 'phishing' },
  { name: 'PhishUnt', url: 'https://phishunt.io/feed.txt', category: 'phishing' }
];

const MAX_FEED_BYTES = 8_000_000;   // refuse oversized responses
const MAX_FEED_LINES = 200_000;
const MAX_CACHED = 5000;            // entries kept on the device

let activeIntelList = [...BUNDLED_LIST];
let activeMeta = {
  count: BUNDLED_LIST.length,
  lastSyncAt: null,
  lastAttemptAt: null,
  syncStatus: 'never',
  failedSources: [],
  sources: ['KIKO demo list']
};

export function parseFeed(text, sourceName, category = 'phishing') {
  if (!text || typeof text !== 'string') return [];
  const items = [];
  const seen = new Set();
  const lines = text.split('\n', MAX_FEED_LINES);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    try {
      const u = new URL(line);
      const host = u.hostname.toLowerCase();
      const normUrl = u.origin + u.pathname.replace(/\/+$/, '');
      if (seen.has(normUrl)) continue;
      seen.add(normUrl);
      items.push({
        domain: host,
        url: normUrl,
        category,
        source: sourceName
      });
    } catch {
      // No scheme, e.g. "evil.example/steal.php": keep the path so only that page is matched.
      if (/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?\/\S+/i.test(line)) {
        try {
          const u2 = new URL('http://' + line);
          const norm = u2.origin + u2.pathname.replace(/\/+$/, '');
          if (!seen.has(norm)) { seen.add(norm); items.push({ domain: u2.hostname.toLowerCase(), url: norm, category, source: sourceName }); }
          continue;
        } catch { /* fall through to bare-domain handling */ }
      }
      const cleaned = line.replace(/^[a-z]+:\/\//i, '').split('/')[0].toLowerCase();
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        items.push({ domain: cleaned, category, source: sourceName });
      }
    }
  }
  return items;
}

export function setActiveIntel(list, meta = {}) {
  if (Array.isArray(list) && list.length > 0) {
    activeIntelList = list;
    activeMeta = {
      count: list.length,
      lastSyncAt: meta.lastSyncAt ?? Date.now(),
      lastAttemptAt: meta.lastAttemptAt ?? meta.lastSyncAt ?? null,
      syncStatus: meta.syncStatus || (meta.lastSyncAt ? 'ok' : 'never'),
      failedSources: Array.isArray(meta.failedSources) ? meta.failedSources : [],
      sources: meta.sources || [...new Set(list.map(e => e.source).filter(Boolean))]
    };
  }
}

export function getThreatIntelMeta() {
  return { ...activeMeta };
}

export async function loadCachedIntel(storageArea = null) {
  try {
    const storage = storageArea || (typeof chrome !== 'undefined' && chrome?.storage?.local);
    if (!storage) return activeMeta;
    const data = await storage.get('kiko_threat_intel');
    const cached = data?.kiko_threat_intel;
    if (cached && Array.isArray(cached.items)) {
      const combined = [...BUNDLED_LIST, ...cached.items];
      setActiveIntel(combined, {
        lastSyncAt: cached.lastSyncAt,
        lastAttemptAt: cached.lastAttemptAt,
        syncStatus: cached.syncStatus,
        failedSources: cached.failedSources,
        sources: cached.sources
      });
    }
  } catch {
    // Unreadable cache: keep the bundled list.
  }
  return activeMeta;
}

export async function syncRemoteIntel({ fetchFn = fetch, timeoutMs = 7000, storageArea = null } = {}) {
  const allFetched = [];
  const successfulSources = [];
  const failedSources = [];

  for (const src of INTEL_SOURCES) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(src.url, { signal: controller.signal, credentials: 'omit', cache: 'no-store' });
      if (!res.ok || Number(res.headers?.get?.('content-length') || 0) > MAX_FEED_BYTES) {
        failedSources.push(src.name);
        continue;
      }
      const text = (await res.text()).slice(0, MAX_FEED_BYTES);
      const items = parseFeed(text, src.name, src.category);
      if (items.length > 0) {
        allFetched.push(...items);
        successfulSources.push(src.name);
      } else {
        failedSources.push(src.name);
      }
    } catch {
      // This source failed or timed out; the others still count.
      failedSources.push(src.name);
    } finally {
      clearTimeout(timer);
    }
  }

  if (allFetched.length > 0) {
    const seen = new Set();
    const deduped = [];
    for (const item of allFetched) {
      const key = (item.url || item.domain).toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(item);
      }
    }

    const attemptedAt = Date.now();
    const payload = {
      items: deduped.slice(0, MAX_CACHED),
      lastSyncAt: attemptedAt,
      lastAttemptAt: attemptedAt,
      syncStatus: failedSources.length ? 'partial' : 'ok',
      failedSources,
      sources: successfulSources
    };

    try {
      const storage = storageArea || (typeof chrome !== 'undefined' && chrome?.storage?.local);
      if (storage) {
        await storage.set({ kiko_threat_intel: payload });
      }
    } catch {
      // Storage full or unavailable: the in-memory list still works until the worker stops.
    }

    const combined = [...BUNDLED_LIST, ...payload.items];
    setActiveIntel(combined, {
      lastSyncAt: payload.lastSyncAt,
      lastAttemptAt: payload.lastAttemptAt,
      syncStatus: payload.syncStatus,
      failedSources: payload.failedSources,
      sources: ['KIKO demo list', ...successfulSources]
    });
  } else {
    const attemptedAt = Date.now();
    const failed = failedSources.length ? failedSources : INTEL_SOURCES.map((src) => src.name);
    activeMeta = { ...activeMeta, lastAttemptAt: attemptedAt, syncStatus: 'failed', failedSources: failed };
    try {
      const storage = storageArea || (typeof chrome !== 'undefined' && chrome?.storage?.local);
      if (storage) {
        const data = await storage.get('kiko_threat_intel');
        const previous = data?.kiko_threat_intel || {};
        await storage.set({
          kiko_threat_intel: {
            ...previous,
            items: Array.isArray(previous.items) ? previous.items : [],
            lastSyncAt: previous.lastSyncAt ?? activeMeta.lastSyncAt,
            lastAttemptAt: attemptedAt,
            syncStatus: 'failed',
            failedSources: failed
          }
        });
      }
    } catch {
      // Status remains available in memory until the worker stops.
    }
  }

  return getThreatIntelMeta();
}

// Index by host so a lookup touches a few entries instead of scanning the whole list.
const indexes = new WeakMap();
function indexFor(list) {
  let idx = indexes.get(list);
  if (idx) return idx;
  idx = new Map();
  const add = (key, entry) => { const a = idx.get(key); if (a) a.push(entry); else idx.set(key, [entry]); };
  for (const e of list) {
    if (e.url) {
      try {
        const eu = new URL(e.url);
        add(eu.hostname.toLowerCase(), { e, hp: (eu.hostname + eu.pathname).replace(/\/+$/, '').toLowerCase() });
      } catch { /* skip malformed entry */ }
    } else if (e.domain) {
      add(e.domain.toLowerCase(), { e, hp: null });
    }
  }
  indexes.set(list, idx);
  return idx;
}

export function lookup(rawUrl, list = null) {
  const u = parseUrl(rawUrl);
  if (!u) return { status: 'unavailable' };
  const targetList = list || activeIntelList;
  if (!Array.isArray(targetList) || targetList.length === 0) return { status: 'unavailable' };

  const host = u.hostname.toLowerCase();
  const hostPath = (host + u.pathname).replace(/\/+$/, '').toLowerCase();
  const pathLower = u.pathname.toLowerCase();
  const idx = indexFor(targetList);

  // Feed entries are specific URLs: match that URL (or pages beneath it), never the whole host, so one
  // listed page on a shared host (docs.google.com, github.io) does not flag every page there.
  // Bundled entries are domain-level (optionally narrowed by path) and also cover subdomains.
  const labels = host.split('.');
  for (let i = 0; i < labels.length; i++) {
    const key = labels.slice(i).join('.');
    for (const { e, hp } of idx.get(key) || []) {
      const hit = hp !== null
        ? i === 0 && (hostPath === hp || hostPath.startsWith(hp + '/'))
        : !e.path || pathLower.includes(e.path.toLowerCase());
      if (hit) return { status: 'match', category: e.category || 'phishing', source: e.source || 'Threat list' };
    }
  }
  return { status: 'none' };
}
