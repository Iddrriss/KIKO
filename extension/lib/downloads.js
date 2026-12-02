// Download assessment. Pure function: decides how loudly KIKO should speak about a file.
// KIKO never cancels a download itself; it offers the choice (see background.js).

import { parseUrl, isIpHost } from './url-checks.js';

// Files that can run code on the computer.
const RUNNABLE = new Set(['exe', 'msi', 'bat', 'cmd', 'scr', 'com', 'pif', 'vbs', 'vbe', 'js', 'jse', 'wsf', 'ps1', 'hta', 'lnk', 'jar', 'apk', 'dmg', 'pkg', 'reg']);
// Documents/archives that are usually fine but are sometimes used to carry the above.
const CARRIER = new Set(['zip', 'rar', '7z', 'iso', 'img', 'docm', 'xlsm', 'pptm']);
const DOUBLE = /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|txt|mp3|mp4)\.(exe|scr|bat|cmd|js|vbs|lnk|jar|msi|hta|com|pif)$/i;

const extOf = (name) => (String(name || '').toLowerCase().match(/\.([a-z0-9]{1,5})$/) || [])[1] || '';
const baseName = (path) => String(path || '').split(/[\\/]/).pop();

/**
 * @param {{url?:string, finalUrl?:string, filename?:string, intel?:{status:string,source?:string}}} d
 * @returns {{tier:'center'|'corner'|'quiet', headline, summary, expression, findings[], name, ext}}
 */
export function assessDownload(d) {
  const name = baseName(d.filename) || baseName(parseUrl(d.finalUrl || d.url)?.pathname);
  const ext = extOf(name);
  const u = parseUrl(d.finalUrl || d.url);
  const findings = [];
  const add = (id, kind, text) => findings.push({ id, kind, severity: 'medium', text });

  const runnable = RUNNABLE.has(ext);
  const carrier = CARRIER.has(ext);
  const doubleExt = DOUBLE.test(name);

  if (d.intel && d.intel.status === 'match') {
    findings.push({ id: 'intel-match', kind: 'confirmed', severity: 'high', source: d.intel.source, text: 'This file comes from a website that has been reported as harmful.' });
  }
  if (doubleExt) add('double-extension', 'heuristic', `"${name}" is pretending to be a normal document or picture, but it's really a program.`);
  if (runnable && !doubleExt) add('runnable', 'info', 'This type of file can run programs on your computer.');
  if (runnable && u && u.protocol === 'http:') add('insecure-source', 'heuristic', 'It was downloaded over a connection that isn\'t private, so it could have been swapped on the way.');
  if (runnable && u && isIpHost(u.hostname)) add('ip-source', 'heuristic', 'It comes from a website with a numbers-only address, which real companies rarely use.');

  let tier = 'quiet', headline = '', summary = '', expression = 'curious';
  if ((runnable || carrier) && d.intel && d.intel.status === 'match') {
    tier = 'center'; expression = 'panic';
    headline = 'Stop! This file may harm your computer.';
    summary = 'It comes from a website reported as harmful. Please delete it and don\'t open it.';
  } else if (doubleExt) {
    tier = 'center'; expression = 'panic';
    headline = 'Stop! This file is not what it looks like.';
    summary = 'It\'s a program disguised as a normal file, a common way to infect computers. I\'d delete it.';
  } else if (runnable) {
    tier = 'corner'; expression = 'worried';
    headline = 'This file can run programs on your computer.';
    summary = 'Only keep it if you downloaded it from the company\'s official website and you were expecting it.';
  }
  return { tier, headline, summary, expression, findings, name, ext };
}
