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

const MAX_EXT_SNAPSHOTS = 150;

// Stores only extension id, name, permission names, and all-site flag (never code or page data).
export function snapshotExtension(ext, selfId) {
  if (!ext || !ext.enabled || ext.type === 'theme' || ext.id === selfId || ext.installType === 'admin') return null;
  const permissions = [...new Set((ext.permissions || []).filter((p) => typeof p === 'string'))].sort().slice(0, 60);
  const allSites = (ext.hostPermissions || []).some((h) => ALL_SITES.test(h));
  return { id: String(ext.id), name: String(ext.name || ext.id).slice(0, 80), permissions, allSites };
}

function powerReason(perm, allSites) {
  if (perm === 'cookies') return allSites ? 'Can now read your login cookies on every site' : 'Can now read cookies on sites it accesses';
  if (perm === 'scripting') return allSites ? 'Can now inject its own code into any page' : 'Can now run scripts on allowed pages';
  if (POWERS[perm] && POWERS[perm][0] !== 'info') return POWERS[perm][1];
  return null;
}

export function detectPermissionIncrease(prevSnap, currExt, selfId) {
  if (!prevSnap) return null;
  const curr = snapshotExtension(currExt, selfId);
  if (!curr) return null;
  const prevPerms = new Set(Array.isArray(prevSnap.permissions) ? prevSnap.permissions : []);
  const gainedAllSites = !prevSnap.allSites && curr.allSites;
  const gainedPowerful = [];
  const reasons = [];
  if (gainedAllSites) reasons.push('Can now read and change every site you visit');
  for (const p of curr.permissions) {
    if (prevPerms.has(p)) continue;
    const isStrong = STRONG.includes(p) || (POWERS[p] && POWERS[p][0] !== 'info');
    if (isStrong) {
      gainedPowerful.push(p);
      const r = powerReason(p, curr.allSites);
      if (r) reasons.push(r);
    }
  }
  if (!gainedAllSites && !gainedPowerful.length) return null;
  return {
    id: curr.id,
    name: curr.name,
    gainedAllSites,
    gainedPermissions: gainedPowerful,
    reasons
  };
}

export function diffExtensionSnapshots(prevMap, extensions, selfId) {
  const prev = prevMap && typeof prevMap === 'object' ? prevMap : {};
  const nextMap = {};
  const alerts = [];
  for (const ext of (extensions || []).slice(0, MAX_EXT_SNAPSHOTS)) {
    const snap = snapshotExtension(ext, selfId);
    if (!snap) continue;
    nextMap[snap.id] = snap;
    const inc = detectPermissionIncrease(prev[snap.id], ext, selfId);
    if (inc) alerts.push(inc);
  }
  return { nextMap, alerts };
}
