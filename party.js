// Which websites belong to the same company, and which pages only quote text from others.
// Classic script (loaded before content.js). A page's own companion domains (for Google: gstatic.com,
// googletagmanager.com, accounts.google.com...) are not "other websites", and search or AI answer pages
// quote scam wording all the time, so that wording says nothing about the page itself.
(function (root) {
  const SECOND = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac']);
  function registrable(host) {
    const p = String(host || '').toLowerCase().replace(/\.$/, '').split('.');
    const n = p.length;
    if (n <= 2) return p.join('.');
    return SECOND.has(p[n - 2]) && p[n - 1].length === 2 ? p.slice(-3).join('.') : p.slice(-2).join('.');
  }

  // Exact registrable domains only, so a look-alike such as "google.evil.com" never counts.
  const FAMILIES = {
    google: /^(?:google\.(?:com?(?:\.[a-z]{2})?|[a-z]{2})|gstatic\.com|googleusercontent\.com|googleapis\.com|ggpht\.com|youtube\.com|youtube-nocookie\.com|ytimg\.com|googletagmanager\.com|google-analytics\.com|doubleclick\.net|googlesyndication\.com|googleadservices\.com|gvt[12]\.com|withgoogle\.com|goo\.gle)$/,
    microsoft: /^(?:microsoft\.com|live\.com|msn\.com|bing\.com|microsoftonline\.com|office\.com|office365\.com|sharepoint\.com|msecnd\.net|azureedge\.net|xbox\.com|skype\.com|clarity\.ms|bing\.net)$/,
    linkedin: /^(?:linkedin\.com|licdn\.com)$/,
    meta: /^(?:facebook\.com|facebook\.net|fbcdn\.net|instagram\.com|cdninstagram\.com|whatsapp\.com|whatsapp\.net|meta\.com)$/,
    apple: /^(?:apple\.com|icloud\.com|cdn-apple\.com|mzstatic\.com)$/,
    amazon: /^(?:amazon\.(?:com?(?:\.[a-z]{2})?|[a-z]{2})|media-amazon\.com|ssl-images-amazon\.com|amazon-adsystem\.com)$/,
    github: /^(?:github\.com|githubassets\.com|githubusercontent\.com)$/,
    x: /^(?:x\.com|twitter\.com|twimg\.com|t\.co)$/,
    reddit: /^(?:reddit\.com|redditstatic\.com|redditmedia\.com|redd\.it)$/,
    yahoo: /^(?:yahoo\.com|yimg\.com|yahooapis\.com)$/,
    wikimedia: /^(?:wikipedia\.org|wikimedia\.org|wikidata\.org)$/
  };
  const familyOf = (reg) => { for (const k in FAMILIES) if (FAMILIES[k].test(reg)) return k; return null; };

  // Same site, or two domains of one well-known company.
  function same(a, b) {
    const ra = registrable(a), rb = registrable(b);
    if (!ra || !rb) return false;
    if (ra === rb) return true;
    const f = familyOf(ra);
    return !!f && f === familyOf(rb);
  }

  // Pages that show other people's or an AI's words: search results, AI answers, encyclopedias, forums.
  const QUOTING = new Set(['bing.com', 'duckduckgo.com', 'brave.com', 'chatgpt.com', 'openai.com', 'claude.ai', 'perplexity.ai', 'wikipedia.org', 'reddit.com', 'quora.com', 'stackoverflow.com', 'yahoo.com']);
  function quotesText(host) {
    const h = String(host || '').toLowerCase();
    return /^(?:www\.)?google\.[a-z.]+$/.test(h) && familyOf(registrable(h)) === 'google'
      || h === 'gemini.google.com' || h === 'copilot.microsoft.com' || QUOTING.has(registrable(h));
  }

  // A link that hands you on to a different website through a query value, such as
  // https://trusted.example/go?url=https://elsewhere.example. The address shown is not where you end up.
  const FORWARD = new Set(['url', 'u', 'q', 'link', 'redirect', 'redirect_uri', 'redirect_url', 'redirecturl', 'next', 'target', 'dest', 'destination', 'continue', 'goto', 'return', 'returnurl', 'return_to', 'returnto', 'r', 'to', 'out']);
  function redirectTarget(href, pageHost) {
    let u;
    try { u = new URL(href); } catch { return null; }
    if (!/^https?:$/.test(u.protocol) || same(u.hostname, pageHost)) return null; // the page's own links are not news
    for (const [k, v] of u.searchParams) {
      if (!FORWARD.has(k.toLowerCase()) || !/^https?:\/\//i.test(v) || v.length > 2048) continue;
      let t; try { t = new URL(v); } catch { continue; }
      if (!same(t.hostname, u.hostname) && !same(t.hostname, pageHost)) return { via: registrable(u.hostname), to: registrable(t.hostname) };
    }
    return null;
  }

  root.KikoParty = { same, quotesText, registrable, familyOf, redirectTarget };
})(typeof globalThis !== 'undefined' ? globalThis : window);
