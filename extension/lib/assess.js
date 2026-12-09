// Assessment engine. Deterministic rules only; KIKO's personality never decides a verdict.
//
// Input:  { url, intel, urlFindings, page }
//   intel: { status: 'match' | 'none' | 'unavailable', source?, category? }
//   page:  { trackers[], iframes[{host,hidden}], externalScripts[], passwordForm, formPostsElsewhere,
//            formHost?, suspiciousFormEndpoint?, urgentScamSignal?, fakeSecurityAlert?,
//            clickfix?: { kind, reasons[], neutralised }, consent?: { provider, level, findings[] } } | null
// Output: { level, tier, confidence, expression, headline, summary, findings[], actions[], canClaimSafe:false }
//
// level:  danger > caution > info > clear   (+ unknown when the threat check was unavailable)
// tier:   how loudly to speak. 'center' = interrupting pop-up (critical/high), 'corner' = small card (mild), 'quiet' = toolbar only.
// confidence (danger only): 'reported' = on a security-group list, 'likely' = strong warning signs, never proof.

import { checkUrl, parseUrl, registrableDomain } from './url-checks.js';

const CATEGORY_TEXT = {
  phishing: 'a fake login or scam page',
  scam: 'a scam',
  malware: 'a site that spreads harmful software'
};

// Plain-language reasons for the ClickFix detector's rule names (clickfix.js). Unknown names are ignored.
export const CLICKFIX_TEXT = {
  'hidden-window': 'The command runs in a hidden window, so you could not see what it does.',
  'encoded-command': 'The command is scrambled so nobody can read what it does.',
  'hidden-payload': 'The command hides a second command inside scrambled text.',
  'mshta': 'The command uses a built-in Windows tool to run a program from the internet.',
  'system-tool-download': 'The command uses a built-in Windows tool to fetch and run a file from the internet.',
  'cmd-start-hidden': 'The command starts something in the background without showing a window.',
  'chmod-and-run': 'The command downloads a file, makes it runnable and starts it.',
  'base64-to-shell': 'The command unscrambles hidden text and runs it.',
  'pipe-to-shell': 'The command downloads something and runs it straight away.',
  'download-and-run': 'The command downloads something from the internet and runs it straight away.',
  'download-file': 'The command downloads a file and starts it.',
  'fetch-then-run': 'The command downloads a file and then runs it.',
  'cmd-runs-url': 'The command fetches something from the internet and runs it.',
  'relay-into-shell': 'The command feeds text from the internet straight into a command window.',
  'webdav-share': 'The command connects to a remote folder and runs a file from it.',
  'python-remote-exec': 'The command downloads code and runs it straight away.',
  'osascript': 'The command runs a hidden script on your Mac.',
  'disguised-comment': 'The command is dressed up with a fake "I\'m not a robot" label.',
  'padded-command': 'The command is padded with blank space to hide the dangerous part.',
  'file-path-trick': 'The text looks like a file name but hides a command.',
  'verification-lure': 'The page uses a fake "verify you are human" or "fix this error" step to get you to paste it.',
  'run-instructions': 'The page tells you to open the Run box, Terminal or File Explorer and paste something. Real websites never ask for that.',
  'ssh-key-implant': 'The command adds a key that would let someone else log in to your computer.',
  'profile-persistence': 'The command changes your shell start-up file so it runs again every time you open a terminal.',
  'hidden-characters': 'The command contains invisible characters, which can hide what it really does.',
  'powershell-command': 'The text is a command meant for a command window.',
  'policy-bypass': 'The command switches off a Windows safety setting.'
};

const CONSENT_COPY = {
  actions: ['Only click Allow if you started this yourself and trust the app', 'Not sure? Close this page', 'Already allowed it? Remove the app in your account\'s security settings']
};

const COPY = {
  clickfix: {
    expression: 'no',
    headline: 'Stop! This page wants you to run a command.',
    summary: 'Websites never need you to paste something into the Run box or Terminal. This is a known trick that installs harmful software.',
    note: 'Already pasted and run it? Disconnect from the internet, run a security scan, and change your passwords from a different device, starting with your email. On a work computer, tell your IT team now.',
    actions: ['Close this page without pasting anything', 'Never paste commands a website gives you', 'Already did? Disconnect from the internet and change your passwords from another device']
  },
  reported: {
    expression: 'panic',
    headline: 'Hold on! This website has been reported as harmful.',
    summary: 'Other people have been scammed or infected here. Please don\'t enter any details.',
    actions: ['Go back to safety', 'Don\'t type passwords, card numbers or personal details', 'Already did? Change that password now']
  },
  likely: {
    expression: 'panic',
    headline: 'Hold on! This looks like a fake page.',
    summary: 'It seems to copy a trusted website and asks for your details. I can\'t be 100% sure, but it has the signs of a scam.',
    actions: ['Go back to safety', 'Open the real website yourself instead', 'Don\'t type passwords or card details here']
  },
  caution: {
    expression: 'worried',
    headline: 'I\'d be careful with this website.',
    summary: 'I spotted a few things that don\'t feel right. It may be fine, but take a second look.',
    actions: ['Check the website name in the address bar', 'Don\'t enter passwords or card details unless you\'re sure', 'Open the real site yourself instead of this one']
  },
  info: {
    expression: 'curious',
    headline: 'Nothing harmful, just so you know...',
    summary: 'Known ad or analytics services were detected on this page. Their presence alone does not show what information they collected.',
    actions: ['Review the site\'s privacy choices if you want to limit tracking']
  },
  clear: {
    expression: 'idle',
    headline: 'All quiet here.',
    summary: 'No suspicious indicators detected on this page.',
    actions: ['Watch out for surprise requests for passwords or money']
  },
  unknown: {
    expression: 'curious',
    headline: 'I couldn\'t check this one fully.',
    summary: 'I only looked at the address and the page, not my list of reported sites.',
    actions: ['Take extra care with logins and payments']
  }
};

function sameSite(a, b) {
  if (globalThis.KikoSite) return globalThis.KikoSite.sameSite(a, b);
  const ha = String(a || '').toLowerCase().replace(/\.+$/, '');
  const hb = String(b || '').toLowerCase().replace(/\.+$/, '');
  return !!ha && ha === hb;
}

function sameOwner(a, b) {
  return sameSite(a, b) || !!(globalThis.KikoParty && globalThis.KikoParty.same(a, b));
}

function pageFindings(page, host) {
  const out = [];
  if (!page) return out;
  const quotes = !!(globalThis.KikoParty && globalThis.KikoParty.quotesText(host));
  const add = (id, kind, severity, text) => out.push({ id, kind, severity, text });

  if (page.passwordForm) {
    const hosts = Array.isArray(page.formHosts)
      ? page.formHosts.filter((h) => typeof h === 'string' && h)
      : (page.formHost ? [page.formHost] : []);
    const foreignHost = hosts.find((h) => !sameSite(host, h));
    if (foreignHost || (!hosts.length && page.formPostsElsewhere)) {
      const shown = foreignHost || page.formHost;
      add('form-elsewhere', 'heuristic', 'medium',
        `This page asks for your password but sends it to a different website${shown ? ` (${shown})` : ''}.`);
    }
    const siteInfo = globalThis.KikoSite ? globalThis.KikoSite.info(host) : null;
    if (siteInfo && siteInfo.shared && siteInfo.suffix) {
      add('shared-host-login', 'info', 'info',
        `This sign-in page is on ${siteInfo.suffix}, a free hosting service where anyone can publish a site. Make sure it is the one you expect.`);
    }
  }
  if (page.suspiciousFormEndpoint) {
    add('form-webhook', 'heuristic', 'medium', 'What you type here would be sent to a chat or form service, not to a real company.');
  }
  if (page.urgentScamSignal && !quotes) {
    add('urgent-scam', 'heuristic', 'medium', 'The page uses scary pressure (like "your account will be deleted"), a common scam trick.');
  }
  if (page.fakeSecurityAlert && !quotes) {
    add('fake-security-alert', 'heuristic', 'medium', 'This page shows a fake-looking security alert to frighten you.');
  }
  if (page.clickfix && typeof page.clickfix === 'object') {
    const why = (Array.isArray(page.clickfix.reasons) ? page.clickfix.reasons : []).filter((r) => Object.hasOwn(CLICKFIX_TEXT, r)).slice(0, 6);
    add('clickfix', 'heuristic', 'high', page.clickfix.neutralised
      ? 'This page tried to copy a dangerous command to your clipboard. I swapped it for a harmless note.'
      : 'This page tells you to paste a command into your computer, a trick used to install harmful software.');
    for (const r of why) add(`clickfix-${r}`, 'heuristic', 'high', CLICKFIX_TEXT[r]);
  }
  if (page.consent && typeof page.consent === 'object' && ['Google', 'Microsoft', 'GitHub'].includes(page.consent.provider)) {
    const items = (Array.isArray(page.consent.findings) ? page.consent.findings : []).filter((f) => f && typeof f.plain === 'string').slice(0, 6);
    if (items.length) {
      const hard = items.some((f) => f.level === 'danger');
      add('consent', 'heuristic', hard ? 'high' : 'medium', `${page.consent.provider} is asking you to give an app access to your account.`);
      items.forEach((f, i) => add(`consent-${i}`, 'heuristic', f.level === 'danger' ? 'high' : 'medium',
        `This app wants to ${f.plain.charAt(0).toLowerCase()}${f.plain.slice(1, 120)}.`));
    }
  }
  const foreign = (page.iframes || []).filter(f => !sameOwner(host, f.host || ''));
  const hidden = foreign.filter(f => f.hidden);
  if (hidden.length) {
    add('hidden-iframe', 'heuristic', 'low', 'Hidden content from another website is loading on this page.');
  } else if (foreign.length) {
    add('iframes', 'info', 'info', `${foreign.length} thing${foreign.length > 1 ? 's' : ''} from other websites ${foreign.length > 1 ? 'are' : 'is'} shown here (like videos or maps). That's normal.`);
  }
  const trackerServices = new Map();
  for (const name of Array.isArray(page.trackers) ? page.trackers : []) {
    if (typeof name === 'string' && name) trackerServices.set(name, new Set());
  }
  if (Array.isArray(page.trackerCandidates)) {
    for (const c of page.trackerCandidates) {
      if (!c || typeof c.name !== 'string' || !c.name || typeof c.host !== 'string' || !c.host || sameOwner(host, c.host)) continue;
      if (!trackerServices.has(c.name)) trackerServices.set(c.name, new Set());
      trackerServices.get(c.name).add(c.host);
    }
  }
  if (trackerServices.size) {
    const details = [...trackerServices].slice(0, 4).map(([name, hosts]) =>
      hosts.size ? `${name} (${[...hosts].slice(0, 2).join(', ')}${hosts.size > 2 ? ', …' : ''})` : name);
    add('trackers', 'info', 'info', `Known ad or analytics services detected by resource domain: ${details.join('; ')}${trackerServices.size > 4 ? '; and more' : ''}. KIKO did not inspect what data they sent.`);
  }
  const n = (page.externalScripts || []).filter((h) => typeof h === 'string' && !sameOwner(host, h)).length;
  if (n >= 15) add('many-scripts', 'info', 'info', `This page loads extras from ${n} other websites.`);
  return out;
}

// Combinations of signals that together strongly suggest a fake page.
function likelyFake(ids, page) {
  const has = (...x) => x.some(i => ids.has(i));
  return (
    (has('lookalike') && !!page?.passwordForm) ||
    (has('form-elsewhere') && has('lookalike', 'punycode', 'ip-host', 'urgent-scam')) ||
    (has('lookalike') && has('risky-tld-login')) ||
    (has('urgent-scam') && has('fake-security-alert')) ||
    (has('urgent-scam') && has('form-webhook', 'form-elsewhere'))
  );
}

export function assess({ url, intel = { status: 'unavailable' }, urlFindings, page = null }) {
  const u = parseUrl(url);
  if (!u) return null;
  const host = u.hostname;
  const findings = [];

  if (intel.status === 'match') {
    const what = CATEGORY_TEXT[intel.category] || 'a harmful site';
    findings.push({ id: 'intel-match', kind: 'confirmed', severity: 'high', source: intel.source,
      text: `Security groups have reported this website as ${what}.` });
  }
  findings.push(...(urlFindings ?? checkUrl(url)));
  findings.push(...pageFindings(page, host));

  const ids = new Set(findings.map(f => f.id));
  const lows = findings.filter(f => f.severity === 'low').length;
  const mediums = findings.filter(f => f.severity === 'medium').length;

  let level, tier, confidence = null, copyKey;
  if (intel.status === 'match') { level = 'danger'; tier = 'center'; confidence = 'reported'; copyKey = 'reported'; }
  else if (ids.has('consent') && page.consent.level === 'danger') { level = 'danger'; tier = 'center'; confidence = 'likely'; copyKey = 'consent-danger'; }
  else if (ids.has('consent')) { level = 'caution'; tier = 'corner'; copyKey = 'consent-caution'; }
  else if (ids.has('clickfix')) { level = 'danger'; tier = 'center'; confidence = 'likely'; copyKey = 'clickfix'; }
  else if (likelyFake(ids, page)) { level = 'danger'; tier = 'center'; confidence = 'likely'; copyKey = 'likely'; }
  else if (mediums > 0 || lows >= 2) { level = 'caution'; tier = 'corner'; copyKey = 'caution'; }
  else if (findings.length) { level = 'info'; tier = 'quiet'; copyKey = 'info'; }
  else { level = 'clear'; tier = 'quiet'; copyKey = 'clear'; }

  // Never imply a full check happened if the threat list was unavailable.
  if (intel.status === 'unavailable' && level === 'clear') { level = 'unknown'; copyKey = 'unknown'; }

  const copy = copyKey.startsWith('consent') ? {
    expression: copyKey === 'consent-danger' ? 'worried' : 'curious',
    headline: `An app is asking to do more than sign you in with ${page.consent.provider}.`,
    summary: `Scammers use real-looking "Sign in with ${page.consent.provider}" screens to take over email and files without ever knowing your password.`,
    ...CONSENT_COPY
  } : (copyKey === 'info' && !ids.has('trackers')) ? {
    ...COPY.info,
    summary: ids.has('shared-host-login')
      ? 'This sign-in page is on a shared hosting service where anyone can publish a site. Check the address before you sign in.'
      : 'This page loads content from other websites. That\'s common and not dangerous on its own.'
  } : COPY[copyKey];
  const order = { confirmed: 0, heuristic: 1, info: 2 };
  const weight = { high: 0, medium: 1, low: 2, info: 3 };
  findings.sort((a, b) => order[a.kind] - order[b.kind] || (weight[a.severity] ?? 3) - (weight[b.severity] ?? 3));

  return {
    url, host, domain: registrableDomain(host),
    level, tier, confidence,
    expression: copy.expression,
    headline: copy.headline,
    summary: copy.summary,
    findings,
    actions: copy.actions,
    note: copy.note,
    consent: ids.has('consent') || undefined,
    intelStatus: intel.status,
    canClaimSafe: false // by design: absence of findings is never "verified safe"
  };
}

// Center pop-up = interrupt. Corner card = mild heads-up.
export const isSerious = (a) => !!a && a.tier === 'center';
export const isNotable = (a) => !!a && (a.tier === 'center' || a.tier === 'corner');
