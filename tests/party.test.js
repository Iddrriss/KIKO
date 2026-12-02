import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/site-data.js';
import '../extension/site.js';
import '../extension/party.js';

const P = globalThis.KikoParty;

test('party: a company\'s own companion domains are not "other websites"', () => {
  assert.ok(P.same('www.google.com', 'www.gstatic.com'));
  assert.ok(P.same('www.google.com.ng', 'www.googletagmanager.com'));
  assert.ok(P.same('accounts.google.co.uk', 'www.google.com'));
  assert.ok(P.same('www.youtube.com', 'i.ytimg.com'));
  assert.ok(P.same('login.microsoftonline.com', 'www.office.com'));
  assert.ok(P.same('www.amazon.de', 'm.media-amazon.com'));
});
test('party: look-alikes and unrelated sites never count as the same party', () => {
  assert.equal(P.same('www.google.com', 'google.com.evil.example'), false);
  assert.equal(P.same('www.google.com', 'gstatic.com.evil.example'), false);
  assert.equal(P.same('google.evil.com', 'www.gstatic.com'), false);
  assert.equal(P.same('www.google.com', 'doubleclick.net.attacker.test'), false);
  assert.equal(P.same('shop.example.com', 'www.googletagmanager.com'), false, 'a shop is not Google');
});
test('party: search, AI answer and encyclopedia pages are treated as quoting text', () => {
  for (const h of ['www.google.com', 'google.com.ng', 'gemini.google.com', 'www.bing.com', 'duckduckgo.com', 'chatgpt.com', 'claude.ai', 'en.wikipedia.org', 'www.reddit.com']) assert.ok(P.quotesText(h), h);
});
test('party: pages anyone can publish on are NOT treated as quoting', () => {
  for (const h of ['sites.google.com', 'docs.google.com', 'someone.github.io', 'google.evil.com', 'shop.example.com', 'login-google.example.test']) assert.equal(!!P.quotesText(h), false, h);
});

test('forwarding links: noticed when they hand you to another site, silent for ordinary and same-site links', () => {
  const r = P.redirectTarget('https://www.google.com/url?q=https%3A%2F%2Fshop.example.test%2Fa&sa=D', 'blog.other.net');
  assert.deepEqual(r, { via: 'google.com', to: 'example.test' });
  assert.deepEqual(P.redirectTarget('https://trusted.example.test/go?url=https://elsewhere.net/x', 'blog.other.net'), { via: 'example.test', to: 'elsewhere.net' });
  // not worth a word:
  assert.equal(P.redirectTarget('https://example.org/page?id=3', 'blog.example.test'), null);
  assert.equal(P.redirectTarget('https://example.org/go?url=/local/path', 'blog.example.test'), null, 'relative target');
  assert.equal(P.redirectTarget('https://login.example.org/?next=https://app.example.org/home', 'x.test'), null, 'same site');
  assert.equal(P.redirectTarget('https://accounts.google.com/ServiceLogin?continue=https://mail.google.com/', 'x.test'), null, 'same company');
  assert.equal(P.redirectTarget('https://www.facebook.com/sharer.php?u=https://blog.example.test/post', 'blog.example.test'), null, 'share button back to this page');
  assert.equal(P.redirectTarget('https://www.google.com/url?q=https://x.net', 'www.google.com'), null, "the page's own links");
  assert.equal(P.redirectTarget('https://example.org/?other=https://x.net', 'y.test'), null, 'unrelated parameter');
  assert.equal(P.redirectTarget('not a url', 'y.test'), null);
});
