// Adult-site detection for the OPTIONAL "eyes-closed mode". Pure function, on-device, stores nothing.
// Deliberately conservative: a missed site is better than KIKO covering its eyes on a health or news page.

import { parseUrl, registrableDomain } from './url-checks.js';

// Widely known adult sites (registrable domains; subdomains such as www. and m. are covered).
const KNOWN = new Set([
  'pornhub.com', 'xvideos.com', 'xnxx.com', 'xhamster.com', 'redtube.com', 'youporn.com', 'spankbang.com',
  'chaturbate.com', 'stripchat.com', 'brazzers.com', 'eporner.com', 'tube8.com', 'porn.com', 'livejasmin.com'
]);
const ADULT_TLDS = new Set(['xxx', 'porn', 'adult', 'sex']);
// Words that, inside a site NAME, are an unambiguous signal. ("sex" alone is NOT used: Essex, Sussex, sextant.)
const NAME_WORDS = /(porn|xvideos|xnxx|xhamster)/;

/** @param {{url:string, rta?:boolean}} d  rta = page declares the standard adult "RTA" rating label */
export function isAdultSite({ url, rta = false } = {}) {
  const u = parseUrl(url);
  if (!u) return { adult: false };
  const host = u.hostname.toLowerCase();
  const reg = registrableDomain(host);
  if (KNOWN.has(reg)) return { adult: true, reason: 'known' };
  if (ADULT_TLDS.has(host.split('.').pop())) return { adult: true, reason: 'tld' };
  if (NAME_WORDS.test(reg.split('.')[0])) return { adult: true, reason: 'name' };
  if (rta) return { adult: true, reason: 'label' };
  return { adult: false };
}
