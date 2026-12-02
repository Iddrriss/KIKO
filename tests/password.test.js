import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/lib/password.js';
const P = globalThis.KikoPassword;

test('common and patterned passwords are weak with a plain reason', () => {
  for (const pw of ['password', 'Password1', 'qwerty123', '12345678', 'P@ssw0rd', 'aaaaaaaaaaaa', 'abcabcabcabc', 'Summer2024!']) {
    const r = P.analyze(pw);
    assert.ok(r.score <= 1, `${pw} scored ${r.score}`);
    assert.ok(r.problems.length > 0, pw);
  }
});
test('long random passwords and passphrases score strong', () => {
  assert.ok(P.analyze('vK7#mQ2$xL9!pR4zW8').score >= 3);
  assert.ok(P.analyze('correct horse battery staple river').score >= 3);
});
test('longer is never scored lower for the same pattern', () => {
  assert.ok(P.analyze('Tr0ub4dor&3xyz9Q!').bits >= P.analyze('Tr0ub4dor&3').bits);
});
test('empty input and huge input are handled', () => {
  assert.equal(P.analyze('').empty, true);
  assert.ok(P.analyze('x'.repeat(100000)).bits < 1000);
});
test('generator: length, variety, no ambiguous characters, and different each time', () => {
  const a = P.generate({ length: 20 }), b = P.generate({ length: 20 });
  assert.equal(a.length, 20); assert.notEqual(a, b);
  assert.match(a, /[a-z]/); assert.match(a, /[A-Z]/); assert.match(a, /[0-9]/); assert.match(a, /[^A-Za-z0-9]/);
  assert.doesNotMatch(P.generate({ length: 64 }), /[Il1O0]/);
  assert.doesNotMatch(P.generate({ symbols: false }), /[^A-Za-z0-9]/);
  assert.ok(P.analyze(a).score >= 3);
});
test('leak check sends only a 5 character prefix and finds the right suffix', async () => {
  const hash = await P.sha1Hex('password'); // 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
  assert.equal(hash, '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
  let seen;
  const fake = async (url, opts) => { seen = { url, opts }; return { ok: true, text: async () => `0018A45C4D1DEF81644B54AB7F969B88D65:0\n${hash.slice(5)}:9545824\nFFFFF:3` }; };
  const r = await P.leakCheck('password', fake);
  assert.deepEqual(r, { found: true, count: 9545824 });
  assert.equal(seen.url, 'https://api.pwnedpasswords.com/range/5BAA6');
  assert.ok(!seen.url.includes(hash.slice(5)) && seen.opts.credentials === 'omit');
});
test('leak check: padded zero rows are not a match; failures say error, never "safe"', async () => {
  const hash = await P.sha1Hex('zzz-unique');
  assert.deepEqual(await P.leakCheck('zzz-unique', async () => ({ ok: true, text: async () => `${hash.slice(5)}:0` })), { found: false, count: 0 });
  assert.deepEqual(await P.leakCheck('x', async () => { throw new Error('offline'); }), { error: true });
  assert.deepEqual(await P.leakCheck('x', async () => ({ ok: false })), { error: true });
});
