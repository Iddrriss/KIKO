// Extension audit: one installed extension in, plain-language result out.
// Input is an object from chrome.management.getAll() or management.onInstalled.
// Reports what an extension COULD do, never what it does. KIKO cannot see its code.
//
// Levels are tuned so everyday extensions are not called dangerous: password managers, ad blockers and
// dark-mode tools legitimately need every site, so access alone is "powerful" (caution). "danger" is
// reserved for a very strong power, or broad access combined with an unreviewed source.

const ALL_SITES = /^(<all_urls>|\*:\/\/\*\/\*|https?:\/\/\*\/\*)$/;

const POWERS = {
  debugger: ['danger', 'Can take full control of the pages you browse'],
  nativeMessaging: ['caution', 'Can talk to programs on your computer'],
  proxy: ['caution', 'Can reroute your internet traffic'],
  management: ['caution', 'Can turn other extensions on, off or remove them'],
  webRequest: ['caution', 'Can watch the web requests your browser makes'],
  history: ['caution', 'Can read your browsing history'],
  tabs: ['info', 'Can see the addresses of your open tabs'],
  clipboardRead: ['caution', 'Can read what you copy'],
  downloads: ['info', 'Can start and manage downloads'],
  desktopCapture: ['caution', 'Can record your screen'],
  tabCapture: ['caution', 'Can record what is on your tabs']
};

// With wide access to every site, any one of these is worth a heads-up the moment the extension is added.
const STRONG = ['cookies', 'scripting', 'webRequest', 'history', 'clipboardRead', 'nativeMessaging', 'proxy', 'debugger', 'tabCapture', 'desktopCapture', 'management'];
const RANK = { info: 1, caution: 2, danger: 3 };
const STORE_UPDATE = /^https:\/\/(clients2\.google\.com|edge\.microsoft\.com)\//;

export function auditExtension(ext, selfId) {
  if (!ext || ext.type === 'theme' || ext.id === selfId) return null;
  const perms = new Set(ext.permissions || []);
  const allSites = (ext.hostPermissions || []).some((h) => ALL_SITES.test(h));
  const unreviewed = ext.installType === 'development' || ext.installType === 'sideload';
  const reasons = [];
  const add = (level, text) => reasons.push({ level, text });

  if (allSites) add('caution', 'Can read and change every site you visit');
  if (allSites && perms.has('cookies')) add('caution', 'Can read your login cookies on every site, enough to copy a signed-in session');
  else if (perms.has('cookies')) add('info', 'Can read cookies for the sites it has access to');
  if (allSites && perms.has('scripting')) add('caution', 'Can inject its own code into any page');

  for (const [p, [level, text]] of Object.entries(POWERS)) if (perms.has(p)) add(level, text);

  if (ext.installType === 'development') add('caution', 'Loaded from a folder, not an app store, so nobody has reviewed it');
  else if (ext.installType === 'sideload') add('caution', 'Added by another program on your computer, not by you in the store');
  else if (ext.installType === 'normal' && ext.updateUrl && !STORE_UPDATE.test(ext.updateUrl)) add('caution', 'Updates from outside the official store');
  if (allSites && unreviewed) add('danger', 'Wide access to every site, and nobody has reviewed where it came from');

  const managed = ext.installType === 'admin'; // set by an employer or school: note it, do not alarm
  const top = reasons.reduce((m, r) => Math.max(m, RANK[r.level]), 0);
  return {
    id: ext.id, name: ext.name, enabled: !!ext.enabled, managed,
    alert: !managed && (top === RANK.danger || (allSites && STRONG.some((p) => perms.has(p)))),
    level: managed ? 'info' : (['clear', 'info', 'caution', 'danger'][top] || 'clear'),
    reasons: reasons.sort((a, b) => RANK[b.level] - RANK[a.level]),
    caveat: 'This shows what the extension is able to do, not what it does. KIKO cannot see its code.'
  };
}
