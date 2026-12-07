// Level 1: URL and domain heuristics. Pure functions, no network, no DOM.
// These are HEURISTIC signals, never proof. Callers must label them as such.

const BRANDS = [
  'paypal', 'google', 'microsoft', 'apple', 'amazon', 'facebook', 'instagram',
  'netflix', 'whatsapp', 'dropbox', 'linkedin', 'github', 'binance', 'coinbase',
  'gtbank', 'zenithbank', 'accessbank', 'firstbank', 'opay', 'paystack', 'flutterwave',
  'chase', 'wellsfargo', 'bankofamerica', 'citibank', 'barclays', 'revolut',
  'metamask', 'ledger', 'trezor', 'trustwallet', 'telegram', 'discord', 'steam',
  'roblox', 'spotify', 'adobe', 'docusign', 'office365', 'outlook', 'yahoo'
];

// Words scammers glue onto a brand name ("paypalsecure", "secure-paypal"). Deliberately short and specific.
const WORDS = new Set(['secure', 'security', 'login', 'signin', 'verify', 'verification', 'support', 'account', 'accounts', 'update', 'wallet', 'help', 'billing', 'payment', 'auth', 'confirm', 'recovery', 'alert', 'official', 'customercare']);
// Real sites whose domain contains a brand name but are not imitations.
const OFFICIAL = new Set(['live.com', 'office.com', 'paypal-community.com', 'paypalobjects.com', 'googleapis.com', 'googleusercontent.com', 'googletagmanager.com', 'googlesyndication.com', 'microsoftonline.com', 'amazonaws.com', 'githubusercontent.com', 'githubassets.com', 'discordapp.com', 'discordapp.net', 'steampowered.com', 'steamcommunity.com', 'steamstatic.com', 'fbcdn.net', 'spotifycdn.com']);
// Big public platforms where people legitimately write about brands in page addresses.
const BIG_PLATFORMS = new Set(['github.com', 'reddit.com', 'medium.com', 'stackoverflow.com', 'wikipedia.org', 'youtube.com', 'x.com', 'twitter.com', 'quora.com', 'substack.com']);

const RISKY_TLDS = new Set(['zip', 'mov', 'tk', 'ml', 'ga', 'cf', 'gq', 'top', 'xyz', 'click', 'country', 'work', 'support']);
const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'ow.ly', 'cutt.ly', 'rebrand.ly']);
const LOGIN_WORDS = /(login|signin|sign-in|verify|secure|account|update|confirm|wallet|password|billing|authenticate)/i;

export function parseUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch {
    return null;
  }
}

// Registrable domain, approximate (handles common two-part suffixes only).
const TWO_PART = new Set(['co.uk', 'com.ng', 'org.ng', 'gov.ng', 'edu.ng', 'com.au', 'co.za', 'co.in', 'com.br']);
export function registrableDomain(hostname) {
  const parts = hostname.toLowerCase().replace(/\.$/, '').split('.');
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  return TWO_PART.has(lastTwo) ? parts.slice(-3).join('.') : lastTwo;
}

export function isIpHost(hostname) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':');
}

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length];
}

function normaliseLookalikes(s) {
  return s.replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e').replace(/5/g, 's').replace(/rn/g, 'm').replace(/vv/g, 'w');
}

/**
 * Returns an array of findings: { id, kind: 'heuristic', severity: 'info'|'low'|'medium', text }
 */
export function checkUrl(raw) {
  const u = parseUrl(raw);
  if (!u) return [];
  const findings = [];
  const host = u.hostname.toLowerCase();
  const reg = registrableDomain(host);
  const label = reg.split('.')[0];
  const tld = host.split('.').pop();

  // Your own computer (localhost) is not "the network": developers run test servers there all day.
  const loopback = host === 'localhost' || host.endsWith('.localhost') || /^127\./.test(host) || host === '[::1]';
  if (u.protocol === 'http:' && !loopback) {
    findings.push({ id: 'insecure-http', kind: 'heuristic', severity: 'medium',
      text: 'This page isn\'t private. Anything you type here could be seen by other people on the network.' });
  }
  if (isIpHost(host) && !loopback) {
    findings.push({ id: 'ip-host', kind: 'heuristic', severity: 'medium',
      text: 'This website\'s address is just numbers. Real companies almost never use those.' });
  }
  if (host.startsWith('xn--') || host.includes('.xn--')) {
    findings.push({ id: 'punycode', kind: 'heuristic', severity: 'medium',
      text: 'The name uses look-alike letters that can trick you into thinking it\'s a familiar site.' });
  }
  if (SHORTENERS.has(reg)) {
    findings.push({ id: 'shortener', kind: 'heuristic', severity: 'low',
      text: 'This is a shortened link, so you can\'t see where it really leads.' });
  }
  if (RISKY_TLDS.has(tld) && LOGIN_WORDS.test(u.pathname + host)) {
    findings.push({ id: 'risky-tld-login', kind: 'heuristic', severity: 'low',
      text: 'The address ending is popular with scam sites, and this page is about accounts or logging in.' });
  }
  if (host.split('.').length > 4) {
    findings.push({ id: 'many-subdomains', kind: 'heuristic', severity: 'low',
      text: 'The address is full of extra parts, a trick used to hide the real website name.' });
  }
  if ((label.match(/-/g) || []).length >= 4) {
    findings.push({ id: 'excessive-hyphens', kind: 'heuristic', severity: 'low',
      text: 'The name is stuffed with hyphens, a common trick on fake sites.' });
  }
  if (u.port && !['80', '443'].includes(u.port) && LOGIN_WORDS.test(u.pathname + host)) {
    findings.push({ id: 'unusual-port', kind: 'heuristic', severity: 'medium',
      text: 'This login page uses an unusual kind of connection, which real websites rarely do.' });
  }

  // Brand impersonation. Matches whole name parts only ("paypal-secure-login"), never loose substrings
  // (so pineapple.com is not "Apple" and purchase.com is not "Chase").
  const bare = host.endsWith(reg) ? host.slice(0, Math.max(0, host.length - reg.length - 1)) : '';
  const subTokens = bare.split(/[.\-_]/).filter(Boolean);
  const labelTokens = label.split('-');
  const pathParts = u.pathname.toLowerCase().split('/').filter(Boolean);
  for (const brand of BRANDS) {
    if (label === brand || OFFICIAL.has(reg)) continue;
    const Brand = brand[0].toUpperCase() + brand.slice(1);
    // A name part "is" the brand if, after undoing digit/letter swaps, it equals the brand,
    // "<brand>id", or the brand with a scam word glued on ("paypalsecure", "secure-paypal").
    const isBrand = (t) => { const n = normaliseLookalikes(t); return n === brand || n === brand + 'id' || [...WORDS].some(w => n === brand + w || n === w + brand); };
    const typo = normaliseLookalikes(label) === brand ||
      (brand.length >= 6 && Math.abs(label.length - brand.length) <= 1 && levenshtein(label, brand) === 1);
    if (typo || labelTokens.some(isBrand) || subTokens.some(isBrand)) {
      findings.push({ id: 'lookalike', kind: 'heuristic', severity: 'medium', brand,
        text: `This site\'s name looks like ${Brand}, but it isn\'t ${Brand}\'s real website.` });
      break;
    }
    if (pathParts[0] === brand && LOGIN_WORDS.test(u.pathname) && !BIG_PLATFORMS.has(reg)) {
      findings.push({ id: 'brand-in-path', kind: 'heuristic', severity: 'low', brand,
        text: `This is a login-style page that uses ${Brand}\'s name, but the website isn\'t ${Brand}\'s.` });
      break;
    }
  }
  return findings;
}
