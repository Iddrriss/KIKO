// Public Suffix List (PSL) engine. Classic script in an IIFE; exposes globalThis.KikoSite.
// Runs in the background worker only (never loaded in content scripts).
// Fails toward caution: without a loaded, verified list, every distinct hostname is its own site.
(function (root) {
  const MIN_RULES = 5000;
  const MAX_RULES = 40000;
  const ASCII_HOST = /^[a-z0-9._-]+$/i;

  let active = null; // { normal: Set, wildcard: Set, exception: Set, privateRules: Set }

  function toAscii(raw) {
    const s = String(raw || '').trim().replace(/\.+$/, '');
    if (!s || /\s|[/?#@\\]/.test(s)) return '';
    if (ASCII_HOST.test(s)) return s.toLowerCase();
    try {
      return new URL('http://' + s).hostname.toLowerCase().replace(/\.+$/, '');
    } catch {
      return '';
    }
  }

  function isIpOrLocal(host) {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || /^\[.*\]$/.test(host)) return true;
    return host === 'localhost' || host.endsWith('.localhost');
  }

  function compile(text, date) {
    if (typeof text !== 'string') return null;
    const normal = new Set();
    const wildcard = new Set();
    const exception = new Set();
    const privateRules = new Set();
    let inPrivate = false;

    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('//')) {
        if (/===\s*BEGIN PRIVATE DOMAINS\s*===/i.test(line)) inPrivate = true;
        else if (/===\s*(END PRIVATE DOMAINS|BEGIN ICANN DOMAINS|END ICANN DOMAINS)\s*===/i.test(line)) inPrivate = false;
        continue;
      }
      const token = line.split(/\s+/)[0];
      if (!token) continue;

      if (token.startsWith('!')) {
        const body = toAscii(token.slice(1));
        if (!body) continue;
        exception.add(body);
        if (inPrivate) privateRules.add('!' + body);
      } else if (token.startsWith('*.')) {
        const body = toAscii(token.slice(2));
        if (!body) continue;
        wildcard.add(body);
        if (inPrivate) privateRules.add('*.' + body);
      } else {
        const body = toAscii(token);
        if (!body) continue;
        normal.add(body);
        if (inPrivate) privateRules.add(body);
      }
    }

    const count = normal.size + wildcard.size + exception.size;
    if (count < MIN_RULES || count > MAX_RULES) return null;

    return {
      date: date ? String(date) : null,
      count,
      normal: [...normal],
      wildcard: [...wildcard],
      exception: [...exception],
      privateRules: [...privateRules]
    };
  }

  function resolveWith(host, rules) {
    if (!host) return { host: '', suffix: '', site: '', shared: false, known: false };
    const labels = host.split('.');
    if (isIpOrLocal(host) || labels.length <= 1) {
      return { host, suffix: host, site: host, shared: false, known: !!rules };
    }
    if (!rules) {
      return { host, suffix: host, site: host, shared: false, known: false };
    }

    const n = labels.length;
    // 1. Exception rules win over all others; suffix is the exception minus its first label.
    for (let i = 0; i < n; i++) {
      const cand = labels.slice(i).join('.');
      if (rules.exception.has(cand)) {
        const suffix = labels.slice(i + 1).join('.');
        return {
          host,
          suffix,
          site: cand,
          shared: rules.privateRules.has('!' + cand),
          known: true
        };
      }
    }

    // 2. Longest matching normal or wildcard rule.
    for (let k = n; k >= 1; k--) {
      const sub = labels.slice(n - k).join('.');
      if (rules.normal.has(sub)) {
        return {
          host,
          suffix: sub,
          site: labels.slice(Math.max(0, n - k - 1)).join('.'),
          shared: rules.privateRules.has(sub),
          known: true
        };
      }
      if (k >= 2) {
        const rest = labels.slice(n - k + 1).join('.');
        if (rules.wildcard.has(rest)) {
          return {
            host,
            suffix: sub,
            site: labels.slice(Math.max(0, n - k - 1)).join('.'),
            shared: rules.privateRules.has('*.' + rest),
            known: true
          };
        }
      }
    }

    // 3. Prevailing "*" default rule (last label is the suffix).
    return {
      host,
      suffix: labels[n - 1],
      site: labels.slice(Math.max(0, n - 2)).join('.'),
      shared: false,
      known: true
    };
  }

  function toSet(v) {
    if (v instanceof Set) return v;
    if (!Array.isArray(v)) return null;
    const s = new Set();
    for (const item of v) {
      if (typeof item === 'string' && item) s.add(item.toLowerCase());
    }
    return s;
  }

  function passesKnownAnswers(cand) {
    const ex = resolveWith('www.example.com', cand);
    const uk = resolveWith('a.b.example.co.uk', cand);
    const gh = resolveWith('x.github.io', cand);
    const vc = resolveWith('x.vercel.app', cand);
    return (
      ex.site === 'example.com' &&
      uk.site === 'example.co.uk' &&
      gh.site === 'x.github.io' && gh.shared === true &&
      vc.site === 'x.vercel.app' && vc.shared === true
    );
  }

  function load(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const normal = toSet(snapshot.normal);
    const wildcard = toSet(snapshot.wildcard);
    const exception = toSet(snapshot.exception);
    const privateRules = toSet(snapshot.privateRules || []);
    if (!normal || !wildcard || !exception || !privateRules) return false;
    const total = normal.size + wildcard.size + exception.size;
    if (total < MIN_RULES || total > MAX_RULES) return false;

    const cand = { normal, wildcard, exception, privateRules };
    if (!passesKnownAnswers(cand)) return false;
    active = cand;
    return true;
  }

  function info(rawHost) {
    const host = toAscii(rawHost);
    return resolveWith(host, active);
  }

  function siteOf(rawHost) {
    return info(rawHost).site;
  }

  function sameSite(a, b) {
    const ia = info(a);
    const ib = info(b);
    if (!ia.site || !ib.site) return false;
    if (!ia.known || !ib.known) return ia.host === ib.host;
    return ia.site === ib.site;
  }

  if (root.KIKO_PSL) load(root.KIKO_PSL);

  root.KikoSite = { compile, load, info, siteOf, sameSite };
})(typeof globalThis !== 'undefined' ? globalThis : window);
