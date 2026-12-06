// Weekly Public Suffix List refresh, cached in chrome.storage.local ('psl', 'pslMeta').
// Treats the downloaded file strictly as data; any failure keeps the active list untouched.

export const PSL_URL = 'https://publicsuffix.org/list/public_suffix_list.dat';
export const PSL_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PSL_BYTES = 1_500_000; // 1.5 MB cap
const TIMEOUT_MS = 10_000;

export async function loadCachedSuffixList(area = null) {
  try {
    const storage = area || (typeof chrome !== 'undefined' && chrome?.storage?.local);
    if (!storage || !globalThis.KikoSite) return null;
    const data = await storage.get(['psl', 'pslMeta']);
    const psl = data?.psl;
    const meta = data?.pslMeta || null;
    const bundledDate = globalThis.KIKO_PSL?.date || '';
    if (psl && (!bundledDate || !psl.date || psl.date >= bundledDate)) {
      globalThis.KikoSite.load(psl);
    }
    return meta;
  } catch {
    return null;
  }
}

export async function syncSuffixList({ fetchFn = fetch, area = null, now = Date.now, timeoutMs = TIMEOUT_MS } = {}) {
  const storage = area || (typeof chrome !== 'undefined' && chrome?.storage?.local) || null;
  const ts = now();

  if (storage) {
    try {
      const cur = await storage.get('pslMeta');
      if (cur?.pslMeta?.lastSyncAt && ts - cur.pslMeta.lastSyncAt < PSL_WEEK_MS) {
        return { ok: true, skipped: true, meta: cur.pslMeta };
      }
    } catch { /* proceed */ }
  }

  if (!globalThis.KikoSite) return { ok: false, reason: 'no-engine' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(PSL_URL, { signal: controller.signal, credentials: 'omit', cache: 'no-store' });
    if (!res || !res.ok) return { ok: false, reason: 'http-error' };
    const len = Number(res.headers?.get?.('content-length') || 0);
    if (len > MAX_PSL_BYTES) return { ok: false, reason: 'too-large' };

    const text = await res.text();
    if (typeof text !== 'string' || text.length > MAX_PSL_BYTES) return { ok: false, reason: 'too-large' };

    const date = new Date(ts).toISOString().slice(0, 10);
    const snapshot = globalThis.KikoSite.compile(text, date);
    if (!snapshot || !globalThis.KikoSite.load(snapshot)) {
      return { ok: false, reason: 'invalid-list' };
    }

    const meta = { lastSyncAt: ts, count: snapshot.count, date: snapshot.date };
    if (storage) {
      try {
        await storage.set({ psl: snapshot, pslMeta: meta });
      } catch {
        // Storage quota/unavailable: in-memory list is already updated.
      }
    }
    return { ok: true, skipped: false, meta };
  } catch {
    return { ok: false, reason: 'fetch-failed' };
  } finally {
    clearTimeout(timer);
  }
}
