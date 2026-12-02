import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/site-data.js';
import '../extension/site.js';
import { isAdultSite } from '../extension/lib/adult-site.js';

const adult = (url, rta) => isAdultSite({ url, rta }).adult;

test('known adult sites, subdomains and adult TLDs are recognised', () => {
  assert.ok(adult('https://www.pornhub.com/'));
  assert.ok(adult('https://m.xvideos.com/video123'));
  assert.ok(adult('https://some-site.xxx/'));
  assert.ok(adult('https://totally-new-porn-tube.example/'));
});

test('the standard RTA age label counts, even on an unknown site', () => {
  assert.ok(adult('https://unknown-site.example/', true));
  assert.ok(!adult('https://unknown-site.example/', false));
});

test('does NOT trigger on health, news, education or place names', () => {
  for (const u of ['https://www.essex.ac.uk/', 'https://sussex.ac.uk/', 'https://www.bbc.com/news/health', 'https://www.nhs.uk/live-well/sexual-health/',
    'https://www.plannedparenthood.org/', 'https://en.wikipedia.org/wiki/Pornography', 'https://www.google.com/search?q=porn', 'https://sextant-maps.example/', 'https://xxxl-clothing.example/', 'https://www.paypal.com/'])
    assert.ok(!adult(u), u);
});

test('non-web and junk input is safe', () => {
  assert.ok(!adult('chrome://settings'));
  assert.ok(!isAdultSite().adult);
});
