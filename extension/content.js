// KIKO content script: inspects page structure, external scripts, iframes, and link targets.
// (Classic script, not a module: MV3 content scripts can't use import.)

(() => {
  if (window.top !== window) return; // inspect the top page only
  if (window.__kikoLoaded) return;
  window.__kikoLoaded = true;

  const TRACKERS = {
    'google-analytics.com': 'Google Analytics', 'googletagmanager.com': 'Google Tag Manager',
    'doubleclick.net': 'Google Ads', 'googlesyndication.com': 'Google Ads',
    'facebook.net': 'Meta Pixel', 'connect.facebook.net': 'Meta Pixel',
    'hotjar.com': 'Hotjar', 'clarity.ms': 'Microsoft Clarity', 'segment.com': 'Segment',
    'mixpanel.com': 'Mixpanel', 'tiktok.com': 'TikTok Pixel', 'ads-twitter.com': 'X Ads',
    'criteo.com': 'Criteo', 'taboola.com': 'Taboola', 'outbrain.com': 'Outbrain',
    'scorecardresearch.com': 'Scorecard Research', 'adnxs.com': 'Xandr Ads'
  };

  const hostOf = (u) => { try { return new URL(u, location.href).hostname.toLowerCase(); } catch { return ''; } };
  const trackerFor = (h) => {
    for (const k in TRACKERS) if (h === k || h.endsWith('.' + k)) return TRACKERS[k];
    return null;
  };

  function isHidden(el) {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width < 3 || r.height < 3 || s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0';
  }

  // A big fixed overlay (covering most of the screen) with scary "virus / call now" wording.
  function detectFakeAlert() {
    const ALERT = /(virus|malware|infected|trojan|security (alert|warning)|call (us|now|toll)|do not (close|restart)|your (pc|computer|device|phone) (is|has been))/i;
    const vw = innerWidth * innerHeight;
    const cands = [...document.body ? document.body.children : []].slice(0, 60);
    for (const el of cands.slice()) cands.push(...[...el.children].slice(0, 20));
    for (const el of cands) {
      try {
        const s = getComputedStyle(el);
        if (s.position !== 'fixed' && s.position !== 'absolute') continue;
        const r = el.getBoundingClientRect();
        if (r.width * r.height < vw * 0.45) continue;
        if (ALERT.test((el.innerText || '').slice(0, 600))) return true;
      } catch { /* ignore */ }
    }
    return false;
  }

  // Only the site's own declared age rating (<meta name="rating">), never page text.
  function hasAdultLabel() {
    const m = document.querySelector('meta[name="rating" i]');
    return !!m && /RTA-5042-1996-1400-1577-RTA|\badult\b/i.test(m.content || '');
  }
  // ClickFix: a page tried to copy a dangerous command, or tells the person to paste one.
  let clickfixSignal = null, protectOn = true;
  const CF = window.KikoClickFix;
  function signalClickfix(kind, reasons, neutralised) {
    if (clickfixSignal) return;
    clickfixSignal = { kind, reasons: (Array.isArray(reasons) ? reasons : []).filter((r) => typeof r === 'string').slice(0, 6), neutralised: !!neutralised };
    report(true);
  }
  const bodyText = () => (document.body ? document.body.innerText : '');
  function selectedText() {
    const el = document.activeElement;
    if (el && typeof el.value === 'string' && el.selectionStart != null && el.selectionEnd > el.selectionStart) return el.value.slice(el.selectionStart, el.selectionEnd);
    return String(getSelection());
  }
  // The person copies a command that is shown on the page (no script involved).
  document.addEventListener('copy', (e) => {
    if (!CF) return;
    const v = CF.analyze({ clip: selectedText(), pageText: bodyText });
    if (v.action !== 'block') return;
    if (protectOn && e.clipboardData) { e.preventDefault(); e.clipboardData.setData('text/plain', CF.SAFE_TEXT); }
    signalClickfix('copy-stopped', v.reasons, protectOn);
  }, true);

  let pageQuotesText = false;
  const siteCache = new Map();
  async function sitesFor(hosts) {
    const uniq = [];
    const seen = new Set();
    for (const raw of hosts || []) {
      const h = String(raw || '').toLowerCase().replace(/\.+$/, '');
      if (!h || h.length >= 256 || seen.has(h)) continue;
      seen.add(h);
      uniq.push(h);
    }
    const missing = uniq.filter((h) => !siteCache.has(h)).slice(0, 300);
    if (missing.length) {
      try {
        const r = await chrome.runtime.sendMessage({ type: 'site-info', hosts: missing });
        const map = (r && r.sites) || {};
        if (siteCache.size + missing.length > 500) siteCache.clear();
        for (const h of missing) {
          const entry = map[h];
          if (entry && typeof entry.site === 'string') siteCache.set(h, { site: entry.site, same: !!entry.same });
        }
      } catch { /* extension reloaded */ }
    }
    const here = location.hostname.toLowerCase();
    const out = {};
    for (const h of uniq) out[h] = siteCache.get(h) || { site: h, same: h === here };
    return out;
  }

  function inspect() {
    const here = location.hostname.toLowerCase();
    const trackerCandidates = [];
    const seenTrackers = new Set();
    const scripts = new Set();
    for (const s of document.querySelectorAll('script[src]')) {
      const h = hostOf(s.src);
      if (!h || h === here) continue;
      scripts.add(h);
      const t = trackerFor(h);
      if (t && !seenTrackers.has(`${h}|${t}`)) {
        seenTrackers.add(`${h}|${t}`);
        trackerCandidates.push({ host: h, name: t });
      }
    }
    for (const img of document.querySelectorAll('img[src],iframe[src]')) {
      const h = hostOf(img.src);
      const t = h && h !== here ? trackerFor(h) : null;
      if (t && !seenTrackers.has(`${h}|${t}`)) {
        seenTrackers.add(`${h}|${t}`);
        trackerCandidates.push({ host: h, name: t });
      }
    }
    const iframes = [];
    for (const f of document.querySelectorAll('iframe[src]')) {
      const h = hostOf(f.src);
      if (h && h !== here) iframes.push({ host: h, hidden: isHidden(f) });
    }

    const SUSPICIOUS_FORM_SERVICES = [
      'formspree.io', 'web3forms.com', 'formsubmit.co', 'sheetdb.io',
      'discord.com/api/webhooks', 'api.telegram.org/bot'
    ];

    let passwordForm = false, formHost = '';
    const formHosts = new Set();
    let suspiciousFormEndpoint = false;

    for (const form of document.querySelectorAll('form')) {
      const act = form.getAttribute('action') || '';
      const actLower = act.toLowerCase();
      if (SUSPICIOUS_FORM_SERVICES.some(s => actLower.includes(s))) {
        suspiciousFormEndpoint = true;
      }
      if (!form.querySelector('input[type="password"]')) continue;
      passwordForm = true;
      const h = hostOf(act || location.href);
      if (h && h !== here) {
        if (!formHost) formHost = h;
        formHosts.add(h);
      }
    }

    // Check for urgent pressure / tech support scam language in titles and main headings
    const SCAM_PATTERNS = /(your computer is (locked|infected)|virus detected|call toll-free|microsoft support alert|windows defender alert|apple security alert|unauthorized (transaction|access|transfer) detected|account (will be|has been) (suspended|terminated|deleted|locked))/i;
    let urgentScamSignal = false;
    const titleText = document.title || '';
    const headingText = Array.from(document.querySelectorAll('h1, h2, h3')).slice(0, 5).map(el => el.textContent).join(' ');
    if (!pageQuotesText && (SCAM_PATTERNS.test(titleText) || SCAM_PATTERNS.test(headingText))) {
      urgentScamSignal = true;
    }

    return {
      trackerCandidates: trackerCandidates.slice(0, 60),
      iframes: iframes.slice(0, 30),
      externalScripts: [...scripts].slice(0, 50),
      passwordForm, formHost, formHosts: [...formHosts].slice(0, 10),
      suspiciousFormEndpoint, urgentScamSignal, fakeSecurityAlert: pageQuotesText ? false : detectFakeAlert(),
      adultLabel: hasAdultLabel(),
      clickfix: clickfixSignal || pageClickfix()
    };
  }

  // The full page text is read only when the title, headings or buttons look like a verification prompt.
  function pageClickfix() {
    if (!CF) return null;
    const label = (el) => (el.textContent || '').slice(0, 80);
    const head = [document.title, ...Array.from(document.querySelectorAll('h1,h2,h3'), label).slice(0, 8),
      ...Array.from(document.querySelectorAll('button,[role=button]'), label).slice(0, 10)].join(' ');
    if (!CF.looksLikePrompt(head)) return null;
    const v = CF.scanPage(bodyText());
    return v && v.action === 'warn' ? { kind: 'page-instructions', reasons: v.reasons, neutralised: false } : null;
  }

  let timer, reports = 0, observer = null;
  function report(manual) {
    if (!manual && ++reports > 5) { if (observer) { observer.disconnect(); observer = null; } return; } // busy page: stop watching
    try {
      chrome.runtime.sendMessage({ type: 'page-report', page: inspect(), manual: !!manual });
    } catch { /* extension reloaded; ignore */ }
  }
  function schedule(delay = 1200) { clearTimeout(timer); timer = setTimeout(report, delay); }

  // Warnings: center pop-up for high/critical, small corner card for mild ----------
  const shown = { center: false, corner: false };
  const goBack = () => { if (history.length > 1) history.back(); else location.href = 'about:blank'; };

  function onWarning(a, mode) {
    if (mode === 'center') {
      if (shown.center) return;
      shown.center = true;
      const small = document.getElementById('kiko-corner-host'); if (small) small.remove(); // one warning at a time: the serious one replaces the mild one
      KikoUI.center({
        assessment: a,
        onBack: goBack,
        onContinue: () => chrome.runtime.sendMessage({ type: 'continued-anyway' })
      });
    } else if (!shown.corner && !shown.center) {
      shown.corner = true;
      KikoUI.corner({
        headline: a.headline, summary: a.summary, expression: a.expression, findings: a.findings,
        buttons: [{ label: 'Take me back', primary: true, onClick: goBack }, { label: 'Got it' }]
      });
    }
  }

  // Links: check before the click
  const linkInfo = new Map();          // href -> assessment, worrying links only, capped
  const redirectInfo = new Map();      // href -> { via, to }, forwarding links only, capped
  const asked = new Set();
  const LOOKS_LIKE_URL = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i;

  const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'ow.ly', 'cutt.ly', 'rebrand.ly']);

  function parseMismatch(a) {
    const t = (a.textContent || '').trim();
    if (t.length > 80 || !LOOKS_LIKE_URL.test(t)) return null;
    try {
      const shownHost = new URL(/^https?:/i.test(t) ? t : 'https://' + t).hostname.toLowerCase();
      const realHost = new URL(a.href).hostname.toLowerCase();
      return { shownHost, realHost };
    } catch { return null; }
  }

  function mismatchWithSites(cand, sites) {
    if (!cand) return null;
    const { shownHost, realHost } = cand;
    const hasBoth = siteCache.has(shownHost) && siteCache.has(realHost);
    const sShown = sites[shownHost]?.site || shownHost;
    const sReal = sites[realHost]?.site || realHost;
    const diff = hasBoth ? sShown !== sReal : shownHost !== realHost;
    return diff ? { shownHost: sShown, realHost: sReal } : null;
  }

  async function checkLinks(urls) {
    const fresh = urls.filter(u => !asked.has(u)).slice(0, 300);
    if (!fresh.length) return;
    if (asked.size > 2000) asked.clear();
    fresh.forEach(u => asked.add(u));
    try {
      const r = await chrome.runtime.sendMessage({ type: 'check-links', urls: fresh });
      for (const [u, a] of Object.entries((r && r.results) || {})) {
        if (linkInfo.size >= 500) linkInfo.clear();
        linkInfo.set(u, a);
      }
      for (const [u, rd] of Object.entries((r && r.redirects) || {})) {
        if (redirectInfo.size >= 500) redirectInfo.clear();
        redirectInfo.set(u, rd);
      }
    } catch { /* extension reloaded */ }
  }
  function externalLinks(scope) {
    const out = [];
    for (const a of (scope || document).querySelectorAll('a[href]')) {
      if (/^https?:/i.test(a.href) && new URL(a.href).hostname !== location.hostname) out.push(a.href);
    }
    return out;
  }

  let chipHandle = null, hoverTimer = null, hoverSeq = 0;
  const clearChip = () => { hoverSeq++; clearTimeout(hoverTimer); if (chipHandle) { chipHandle.close(); chipHandle = null; } };
  const anchorOf = (t) => t && t.closest ? t.closest('a[href]') : null;

  document.addEventListener('mouseover', (e) => {
    const a = anchorOf(e.target); if (!a || !/^https?:/i.test(a.href)) return;
    const seq = ++hoverSeq;
    const linksP = checkLinks([a.href]);
    let destHost = '';
    try { destHost = new URL(a.href).hostname.toLowerCase(); } catch { /* ignore */ }
    const cand = parseMismatch(a);
    const sitesP = sitesFor([destHost, cand?.shownHost, cand?.realHost].filter(Boolean));
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(async () => {
      const [sites] = await Promise.all([sitesP, linksP]);
      if (seq !== hoverSeq) return;
      const bad = linkInfo.get(a.href), mm = mismatchWithSites(cand, sites), rd = redirectInfo.get(a.href);
      let text = null, level = 'caution', expr = 'worried';
      if (bad && bad.tier === 'center') { text = 'Careful! This link leads to a risky website.'; level = 'danger'; expr = 'panic'; }
      else if (mm) { text = `This link says "${mm.shownHost}" but really goes to ${mm.realHost}.`; }
      else if (bad) { text = `This link looks suspicious. It leads to ${bad.domain}.`; }
      else if (rd) { text = `This link goes through ${rd.via} first and ends up at ${rd.to}, so the address shown is not where you land.`; level = 'info'; expr = 'curious'; }
      else if (destHost) {
        const info = siteCache.has(destHost) ? sites[destHost] : { site: destHost, same: false };
        if (info.site && SHORTENERS.has(info.site)) { text = 'This is a shortened link, so the real website is hidden until you open it.'; }
        else if (info.site && !info.same) { text = `Goes to ${info.site}, a different website from this one.`; level = 'info'; expr = 'curious'; }
      }
      if (text) { clearChip(); chipHandle = KikoUI.chip({ text, level, expression: expr, rect: a.getBoundingClientRect() }); }
    }, 220);
  }, true);
  document.addEventListener('mouseout', (e) => { if (anchorOf(e.target)) clearChip(); }, true);
  window.addEventListener('scroll', clearChip, { passive: true });
  document.addEventListener('mousedown', (e) => { const a = anchorOf(e.target); if (a && /^https?:/i.test(a.href)) checkLinks([a.href]); }, true);

  // Stop the click on a risky link and ask first. The user can still continue.
  function interceptClick(e) {
    const a = anchorOf(e.target); if (!a) return;
    const bad = linkInfo.get(a.href);
    if (!bad || bad.tier !== 'center' || a.dataset.kikoOk === '1') return;
    e.preventDefault(); e.stopImmediatePropagation();
    clearChip();
    const newTab = e.ctrlKey || e.metaKey || e.button === 1 || a.target === '_blank';
    KikoUI.center({
      assessment: bad,
      headline: 'Wait! Before you go there...',
      summary: 'That link leads to a website that looks risky. Opening it could put your accounts or device at risk.',
      expression: 'no', primaryLabel: 'Stay here', secondaryLabel: 'Open the link anyway',
      onBack: () => {},
      onContinue: () => { if (newTab) window.open(a.href, '_blank', 'noopener'); else location.href = a.href; }
    });
  }
  document.addEventListener('click', interceptClick, true);
  document.addEventListener('auxclick', interceptClick, true);

  // Permission requests (relayed from page-hooks.js running in the page) ----------
  const PERM_COPY = {
    notifications: ['This site wants to send you notifications.', 'Scam sites use these to flood you with fake alerts. Only allow it for sites you trust, like your email or news app.'],
    location: ['This site wants to know where you are.', 'Only allow this if the site really needs it, like a map or a delivery app.'],
    camera: ['This site wants to use your camera or microphone.', 'Only allow this for calls or video you started yourself.'],
    clipboard: ['This site wants to read what you copied.', 'That can include passwords. It\'s rarely needed. If you didn\'t expect it, say no.']
  };
  const permSeen = new Set();
  window.addEventListener('message', (e) => {
    if (!e.data) return;
    let fromFrame = false; try { fromFrame = !!e.source && e.source.top === window; } catch { /* cross-origin */ }
    if (e.data.__kiko === 'clickfix' && fromFrame) return signalClickfix('copy-stopped', e.data.reasons, e.data.neutralised);
    if (e.source !== window || e.data.__kiko !== 'permission') return;
    const kind = e.data.kind, c = PERM_COPY[kind];
    if (!c || permSeen.has(kind) || shown.center) return;
    permSeen.add(kind);
    const sudden = e.data.noGesture;
    KikoUI.corner({
      headline: c[0],
      summary: (sudden ? 'It asked the moment you arrived, which is a bit pushy. ' : '') + c[1],
      expression: sudden ? 'worried' : 'curious',
      buttons: [{ label: 'Got it', primary: true }], autoHideMs: 20000
    });
  });

  chrome.runtime.onMessage.addListener((msg, _s, send) => {
    if (msg.type === 'show-warning') onWarning(msg.assessment, msg.mode || 'center');
    if (msg.type === 'show-download') {
      const del = () => chrome.runtime.sendMessage({ type: 'cancel-download', id: msg.id });
      if (msg.mode === 'center') {
        KikoUI.center({ assessment: { domain: msg.name, findings: msg.findings }, headline: msg.headline, summary: msg.summary, expression: msg.expression,
          primaryLabel: 'Delete the file', secondaryLabel: 'Keep it anyway', onBack: del, onContinue: () => {} });
      } else {
        KikoUI.corner({ headline: msg.headline, summary: msg.summary, expression: msg.expression, findings: msg.findings,
          buttons: [{ label: 'Delete the file', primary: true, onClick: del }, { label: 'Keep it' }] });
      }
    }
    if (msg.type === 'show-peek') {
      // A real warning always wins: never replace one with the eyes-closed message.
      if (document.getElementById('kiko-center-host') || document.getElementById('kiko-corner-host')) return;
      KikoUI.corner({ expression: 'covering', headline: 'Eek! Eyes closed!', summary: 'I\'m not looking. Sites like this often have tricky ads and fake download buttons, so be careful what you click.', autoHideMs: 6500,
        buttons: [{ label: 'Turn this off', onClick: () => chrome.runtime.sendMessage({ type: 'eyes-off' }) }] });
    }
    if (msg.type === 'rescan') { report(true); send({ ok: true }); }
  });

  try {
    chrome.runtime.sendMessage({ type: 'page-config' }, (r) => {
      void chrome.runtime.lastError;
      protectOn = !r || r.protectClipboard !== false;
      pageQuotesText = !!(r && r.quotesText);
    });
  } catch { /* extension reloaded */ }

  // Report at load, then again after late-loading scripts (SPAs, ads).
  schedule(800);
  window.addEventListener('load', () => { schedule(1500); setTimeout(() => checkLinks(externalLinks()), 600); });
  observer = new MutationObserver(() => schedule(2500));
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
