import test from 'node:test';
import assert from 'node:assert/strict';
import { inQuietHours, shouldShowTip, pickTip, TIPS } from '../extension/lib/tips.js';
import { awardXp, levelFor, DEFAULT_PROGRESS } from '../extension/lib/progress.js';

const at = (h) => { const d = new Date(2026, 10, 5, h, 0, 0); return d; };

test('quiet hours wrap past midnight', () => {
  assert.ok(inQuietHours(at(23), 22, 7));
  assert.ok(inQuietHours(at(3), 22, 7));
  assert.ok(!inQuietHours(at(12), 22, 7));
  assert.ok(!inQuietHours(at(3), null, null));
});

test('tips respect frequency, quiet hours and "off"', () => {
  const base = { frequencyMinutes: 30, quietStart: 22, quietEnd: 7 };
  assert.ok(shouldShowTip({ ...base, now: at(12), lastTipAt: null }));
  assert.ok(!shouldShowTip({ ...base, now: at(12), lastTipAt: at(12).getTime() - 10 * 60_000 }));
  assert.ok(shouldShowTip({ ...base, now: at(12), lastTipAt: at(12).getTime() - 31 * 60_000 }));
  assert.ok(!shouldShowTip({ ...base, now: at(23), lastTipAt: null }));
  assert.ok(!shouldShowTip({ ...base, frequencyMinutes: 0, now: at(12), lastTipAt: null }));
});

test('tips rotate', () => { assert.notEqual(pickTip(0), pickTip(1)); assert.equal(pickTip(TIPS.length), pickTip(0)); });

test('XP, badges, level up and streak', () => {
  let r = awardXp(DEFAULT_PROGRESS, 'tip', new Date('2026-11-05T10:00:00Z'));
  assert.equal(r.progress.xp, 10);
  assert.deepEqual(r.unlocked, ['first-tip']);
  r = awardXp(r.progress, 'wentBack', new Date('2026-11-06T10:00:00Z'));
  assert.equal(r.progress.streak, 2);
  assert.ok(r.unlocked.includes('safe-choice'));
  r = awardXp(r.progress, 'investigation', new Date('2026-11-07T10:00:00Z'));
  assert.equal(r.progress.streak, 3);
  assert.ok(r.unlocked.includes('streak-3'));
  assert.equal(levelFor(r.progress.xp), 1);
});

test('streak resets after a missed day', () => {
  let r = awardXp(DEFAULT_PROGRESS, 'tip', new Date('2026-11-05T10:00:00Z'));
  r = awardXp(r.progress, 'tip', new Date('2026-11-08T10:00:00Z'));
  assert.equal(r.progress.streak, 1);
});

test('tip library: unique, plain, generalized, and the rotation shows each tip once before repeating', () => {
  assert.ok(TIPS.length >= 40);
  assert.equal(new Set(TIPS).size, TIPS.length);
  const seen = new Set(Array.from({ length: TIPS.length }, (_, i) => pickTip(i)));
  assert.equal(seen.size, TIPS.length);
  for (const t of TIPS) {
    assert.ok(t.length < 190, `too long: ${t}`);
    assert.ok(!/nigeria|naira|ghana|kenya|india|uk\b|usa|\bus\b|america|\bBVN\b|\bNIN\b|rupee|dollar|£|₦|\$/i.test(t), `country/currency context: ${t}`);
  }
});

test('developer tips: plain, generalized, full rotation in every topic, and topics differ', async () => {
  const { DEV_TIPS } = await import('../extension/lib/tips.js');
  assert.ok(DEV_TIPS.length >= 24);
  assert.equal(new Set(DEV_TIPS).size, DEV_TIPS.length);
  for (const t of DEV_TIPS) {
    assert.ok(t.length < 190, `too long: ${t}`);
    assert.ok(!/nigeria|naira|ghana|kenya|india|\buk\b|usa|america|rupee|£|₦|\$/i.test(t), t);
  }
  for (const [topic, n] of [['everyday', TIPS.length], ['developer', DEV_TIPS.length], ['both', TIPS.length + DEV_TIPS.length]]) {
    assert.equal(new Set(Array.from({ length: n }, (_, i) => pickTip(i, topic))).size, n, topic);
  }
  assert.ok(DEV_TIPS.includes(pickTip(0, 'developer')));
  assert.ok(TIPS.includes(pickTip(0, 'everyday')) && TIPS.includes(pickTip(0)));
  const mixed = new Set(Array.from({ length: 10 }, (_, i) => DEV_TIPS.includes(pickTip(i, 'both'))));
  assert.equal(mixed.size, 2, 'both mixes the two sets');
});
