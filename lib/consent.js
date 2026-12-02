// Consent check: URL in, plain-language findings out.
// "Consent phishing" asks you to click Allow on a real Google or Microsoft screen, giving an app wide
// access to your email or files without ever learning your password. The address is genuine, so the
// request itself is what KIKO explains. Reads only the address, never page text.

const GOOGLE = {
  'https://mail.google.com/': ['danger', 'Read, send and delete ALL your email'],
  'https://www.googleapis.com/auth/gmail.modify': ['danger', 'Read, change and delete your email'],
  'https://www.googleapis.com/auth/gmail.send': ['danger', 'Send email as you'],
  'https://www.googleapis.com/auth/gmail.compose': ['danger', 'Write and send email as you'],
  'https://www.googleapis.com/auth/gmail.readonly': ['caution', 'Read all your email'],
  'https://www.googleapis.com/auth/drive': ['danger', 'See, edit and delete ALL your Drive files'],
  'https://www.googleapis.com/auth/drive.readonly': ['caution', 'See all your Drive files'],
  'https://www.googleapis.com/auth/contacts': ['caution', 'See and edit your contacts'],
  'https://www.googleapis.com/auth/calendar': ['caution', 'See and edit your calendar']
};
const MICROSOFT = {
  'mail.readwrite': ['danger', 'Read and change your email'],
  'mail.send': ['danger', 'Send email as you'],
  'files.readwrite.all': ['danger', 'See, edit and delete ALL your files'],
  'files.readwrite': ['danger', 'See, edit and delete your files'],
  'mail.read': ['caution', 'Read all your email'],
  'files.read.all': ['caution', 'See all your files'],
  'contacts.readwrite': ['caution', 'See and edit your contacts']
};
// GitHub names scopes plainly; several unrelated-looking ones are very powerful.
const GITHUB = {
  'repo': ['danger', 'Read and change all your code, including private repositories'],
  'delete_repo': ['danger', 'Delete your repositories'],
  'workflow': ['danger', 'Change the automated jobs that build and publish your code'],
  'admin:org': ['danger', 'Manage your organizations and their members'],
  'admin:repo_hook': ['danger', 'Add hooks that send your repository activity elsewhere'],
  'admin:public_key': ['danger', 'Add sign-in keys to your account'],
  'write:packages': ['danger', 'Publish packages under your name'],
  'delete:packages': ['danger', 'Delete your published packages'],
  'write:org': ['caution', 'Change your organization settings'],
  'gist': ['caution', 'Create and change your gists'],
  'user': ['caution', 'Read and change your profile'],
  'notifications': ['caution', 'Read your notifications'],
  'read:packages': ['caution', 'Download your private packages']
};
const KEEP_ACCESS = ['caution', 'Keep access after you close the page'];
const MAX_SCOPES = 40;

export function checkConsentUrl(href) {
  let u;
  try { u = new URL(href); } catch { return null; }
  const p = u.searchParams;
  let provider, table, scopes, offline = false;

  if (u.hostname === 'accounts.google.com' && u.pathname.startsWith('/o/oauth2')) {
    provider = 'Google'; table = GOOGLE;
    scopes = (p.get('scope') || '').split(/\s+/).filter(Boolean);
    offline = p.get('access_type') === 'offline';
  } else if (u.hostname === 'login.microsoftonline.com' && /\/oauth2\/(v2\.0\/)?authorize/.test(u.pathname)) {
    provider = 'Microsoft'; table = MICROSOFT;
    scopes = (p.get('scope') || '').toLowerCase().split(/\s+/).filter(Boolean)
      .map((s) => s.replace(/^https:\/\/graph\.microsoft\.com\//, ''));
    offline = scopes.includes('offline_access');
  } else if (u.hostname === 'github.com' && u.pathname === '/login/oauth/authorize') {
    provider = 'GitHub'; table = GITHUB;
    scopes = (p.get('scope') || '').toLowerCase().split(/[\s,]+/).filter(Boolean);
  } else return null;

  const findings = [];
  for (const s of scopes.slice(0, MAX_SCOPES)) {
    const hit = table[s];
    if (hit) findings.push({ scope: s, level: hit[0], plain: hit[1] });
  }
  // Almost every app asks to stay signed in, so that alone says nothing. It only matters alongside real access.
  if (!findings.length) return null;
  if (offline) findings.push({ scope: 'offline_access', level: KEEP_ACCESS[0], plain: KEEP_ACCESS[1] });

  const level = findings.some((f) => f.level === 'danger') ? 'danger' : 'caution';
  return {
    provider, level, findings,
    headline: `An app is asking to do more than sign you in with ${provider}.`,
    advice: `Only click Allow if you started this on purpose and trust the app. Scammers use real-looking "Sign in with ${provider}" screens to take over email without ever knowing your password.`
  };
}

// Google and Microsoft move you to a different page (with an opaque address that no longer lists the
// permissions) before the Allow screen is drawn. For a short time, and only on that provider's own sign-in
// and consent paths, the warning found on the first address is kept.
const CARRY_MS = 15 * 60_000;
const FLOW = {
  'accounts.google.com': /^\/(signin\/oauth|signin\/v2\/consent|o\/oauth2)/,
  'login.microsoftonline.com': /\/(oauth2|consent|reprocess|login)/
};
export function consentCarryOver(stored, href, now = Date.now()) {
  let u;
  try { u = new URL(href); } catch { return null; }
  if (!stored || !stored.consent || now - stored.at > CARRY_MS) return null;
  const flow = FLOW[u.hostname];
  return flow && flow.test(u.pathname) ? stored.consent : null;
}
