// XP, levels, streaks and badges. Rewards learning and careful choices, never risk-taking.

export const XP = { tip: 10, investigation: 25, wentBack: 25, quizCorrect: 15 };
export const levelFor = (xp) => 1 + Math.floor(xp / 100);

export const BADGES = {
  'first-tip': { name: 'Good listener', text: 'Read your first tip' },
  'first-investigation': { name: 'Junior detective', text: 'Looked into a warning' },
  'safe-choice': { name: 'Turned back', text: 'Left a risky site when KIKO advised it' },
  'streak-3': { name: 'Three-day streak', text: 'Learned something 3 days in a row' },
  'level-3': { name: 'Level 3', text: 'Reached level 3' }
};

export const DEFAULT_PROGRESS = { xp: 0, streak: 0, lastActiveDay: null, badges: [], tipsSeen: 0, investigations: 0, wentBack: 0 };

const dayKey = (d) => d.toISOString().slice(0, 10);

export function awardXp(p, kind, now = new Date()) {
  const next = { ...DEFAULT_PROGRESS, ...p, badges: [...(p?.badges || [])] };
  const gained = XP[kind] || 0;
  const before = levelFor(next.xp);
  next.xp += gained;

  const today = dayKey(now);
  if (next.lastActiveDay !== today) {
    const y = new Date(now); y.setUTCDate(y.getUTCDate() - 1);
    next.streak = next.lastActiveDay === dayKey(y) ? next.streak + 1 : 1;
    next.lastActiveDay = today;
  }
  if (kind === 'tip') next.tipsSeen++;
  if (kind === 'investigation') next.investigations++;
  if (kind === 'wentBack') next.wentBack++;

  const unlock = [];
  const grant = (id, cond) => { if (cond && !next.badges.includes(id)) { next.badges.push(id); unlock.push(id); } };
  grant('first-tip', next.tipsSeen >= 1);
  grant('first-investigation', next.investigations >= 1);
  grant('safe-choice', next.wentBack >= 1);
  grant('streak-3', next.streak >= 3);
  grant('level-3', levelFor(next.xp) >= 3);

  return { progress: next, gained, unlocked: unlock, leveledUp: levelFor(next.xp) > before };
}
