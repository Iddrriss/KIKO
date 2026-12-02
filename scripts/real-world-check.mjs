// Real-world check for KIKO's threat matching. Run on YOUR computer (needs Node 18+ and internet):
//
//   node scripts/real-world-check.mjs                 # downloads the live feeds
//   node scripts/real-world-check.mjs --file feed.txt # or test against a saved feed file
//
// Safety: this only READS lists of addresses. It never opens, requests or prints a live phishing URL
// (samples are defanged: hxxp / [.]). Nothing is sent anywhere except the feed download itself.

import { readFileSync } from 'node:fs';
import { INTEL_SOURCES, parseFeed, lookup } from '../extension/lib/intel.js';
import { assess } from '../extension/lib/assess.js';

const defang = (s) => String(s).replace(/^http/i, 'hxxp').replace(/\./g, '[.]');
const fileArg = process.argv.indexOf('--file') > -1 ? process.argv[process.argv.indexOf('--file') + 1] : null;
let failures = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failures++; };

// Everyday pages real people open. None of these should ever be flagged.
const LEGIT = [
  'https://www.google.com/', 'https://mail.google.com/mail/u/0/#inbox', 'https://docs.google.com/document/d/1AbC/edit',
  'https://drive.google.com/drive/my-drive', 'https://sites.google.com/view/my-school-project', 'https://forms.gle/abc123',
  'https://accounts.google.com/signin', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.facebook.com/',
  'https://www.instagram.com/', 'https://x.com/home', 'https://www.linkedin.com/feed/', 'https://web.whatsapp.com/',
  'https://github.com/anthropics/claude-code', 'https://someone.github.io/portfolio/', 'https://pages.dev/',
  'https://www.wikipedia.org/', 'https://en.wikipedia.org/wiki/Phishing', 'https://www.bbc.com/news',
  'https://www.amazon.com/', 'https://www.jumia.com.ng/', 'https://paystack.com/', 'https://flutterwave.com/',
  'https://www.paypal.com/signin', 'https://login.microsoftonline.com/', 'https://outlook.live.com/mail/',
  'https://www.netflix.com/login', 'https://www.apple.com/', 'https://www.dropbox.com/login', 'https://www.canva.com/',
  'https://devpost.com/software/kiko', 'https://www.notion.so/', 'https://wordpress.com/', 'https://medium.com/@someone/post',
  'https://stackoverflow.com/questions/1', 'https://www.gtbank.com/', 'https://www.zenithbank.com/', 'https://opay.com/',
  'https://www.cloudflare.com/', 'https://t.me/somechannel', 'https://www.reddit.com/r/privacy/'
];

async function getFeed(src) {
  if (fileArg) return { text: readFileSync(fileArg, 'utf8'), how: `file ${fileArg}` };
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(src.url, { signal: ctl.signal, headers: { 'user-agent': 'KIKO-extension-check/0.3' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return { text: await r.text(), how: src.url };
  } finally { clearTimeout(t); }
}

const all = [];
console.log('\n1) Feeds');
for (const src of fileArg ? [{ name: 'local file', url: fileArg }] : INTEL_SOURCES) {
  try {
    const { text } = await getFeed(src);
    const items = parseFeed(text, src.name);
    ok(items.length > 0, `${src.name}: downloaded and parsed ${items.length.toLocaleString()} entries`);
    if (items.length) console.log('       sample: ' + items.slice(0, 3).map(i => defang(i.url || i.domain)).join('  '));
    all.push(...items);
  } catch (e) { ok(false, `${src.name}: could not download (${e.message}). Check the address or your connection.`); }
}
if (!all.length) { console.log('\nNo feed data, cannot continue.'); process.exit(1); }

console.log('\n2) Self-consistency: every entry KIKO parsed should be matched by KIKO');
const sample = all.filter(e => e.url).sort(() => Math.random() - 0.5).slice(0, 500);
const missed = sample.filter(e => lookup(e.url, all).status !== 'match');
ok(missed.length === 0, `${sample.length - missed.length}/${sample.length} sampled entries matched` + (missed.length ? `, missed e.g. ${defang(missed[0].url)}` : ''));
const variants = sample.slice(0, 200).filter(e => { try { const u = new URL(e.url); return lookup((u.protocol === 'https:' ? 'http:' : 'https:') + '//' + u.host + u.pathname + '?utm=1#x', all).status !== 'match'; } catch { return false; } });
ok(variants.length === 0, `http/https, query and fragment variants still match (${200 - variants.length}/200)`);

console.log('\n3) False alarms: ' + LEGIT.length + ' everyday pages must NOT be flagged by the live list');
const flagged = LEGIT.filter(u => lookup(u, all).status === 'match');
ok(flagged.length === 0, flagged.length ? `flagged by live list: ${flagged.join(', ')}` : 'none matched the live threat list');

console.log('\n4) False alarms in KIKO\'s own rules (address + wording checks, no page data)');
const noisy = LEGIT.map(u => assess({ url: u, intel: { status: 'none' }, page: null })).filter(a => a && (a.level === 'danger' || a.level === 'caution'));
ok(noisy.length === 0, noisy.length ? `wrongly raised: ${noisy.map(a => a.domain + ' (' + a.level + ')').join(', ')}` : 'none raised a warning');

console.log('\n5) Shared platforms: one listed page must not flag other pages or other users');
const PLATFORM = /^(docs\.google\.com|sites\.google\.com|drive\.google\.com|forms\.gle|github\.com|raw\.githubusercontent\.com|storage\.googleapis\.com|firebasestorage\.googleapis\.com|[a-z0-9-]+\.s3\.amazonaws\.com|www\.dropbox\.com|onedrive\.live\.com|1drv\.ms|bit\.ly|t\.me)$/;
const onPlatform = all.filter(e => e.url && PLATFORM.test(e.domain)).slice(0, 40);
const over = onPlatform.filter(e => { try { const u = new URL(e.url); return u.pathname.replace(/\/+$/, '') === '' ? false : lookup(u.origin + '/__kiko-innocent-page__', all).status === 'match'; } catch { return false; } });
ok(over.length === 0, `${onPlatform.length} listed pages on big platforms; ${over.length} wrongly flagged a different page on the same platform`);
const TENANT = /\.(github\.io|weebly\.com|wixsite\.com|netlify\.app|vercel\.app|pages\.dev|blogspot\.com|firebaseapp\.com|web\.app)$/;
const tenants = all.filter(e => e.url && TENANT.test(e.domain)).slice(0, 40);
const sib = tenants.filter(e => lookup('https://kiko-innocent-sibling' + e.domain.match(TENANT)[0] + '/', all).status === 'match');
ok(sib.length === 0, `${tenants.length} listed sites on free-hosting platforms; ${sib.length} wrongly flagged a different user on the same platform`);

console.log('\n' + (failures ? `${failures} check(s) failed. Copy this output back to me.` : 'All checks passed.'));
process.exit(failures ? 1 : 0);
