import { BADGES, bestStreak, earnedBadgeIds, goalReachedOnce, groupGoals } from './logic';
import type { GroupData } from './store';

/** Badge personnel avec sa progression (mêmes badges que BADGES dans logic.ts). */
export type Badge = {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
  /** Valeur actuelle, plafonnée à `target` (pour une barre de progression). */
  current: number;
  target: number;
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Badges d'un membre, dans un ordre fixe (facile → difficile), avec la progression vers chacun. */
export function memberBadges(data: GroupData, memberId: string, _now = new Date()): Badge[] {
  const earned = earnedBadgeIds(memberId, data);
  const mine = data.checkins.filter((c) => c.member_id === memberId);
  const myContribs = data.contributions.filter((c) => c.member_id === memberId);
  const gps = mine.filter((c) => c.kind === 'gps');

  const totalKm = gps.reduce((sum, c) => sum + Number(c.km ?? 0), 0);
  const bestKm = gps.reduce((max, c) => Math.max(max, Number(c.km ?? 0)), 0);
  const studyMinutes = mine.filter((c) => c.pillar === 'study').reduce((sum, c) => sum + (c.minutes ?? 0), 0);
  const sportCount = mine.filter((c) => c.pillar === 'sport').length;
  const streak = bestStreak(data.checkins, data.contributions, memberId);

  const teamGoals = groupGoals(data.goals);
  const goalReached = teamGoals.some((g) => goalReachedOnce(g, data.contributions));
  const built = teamGoals.filter((g) => g.created_by === memberId).length;

  const progress: Record<string, { current: number; target: number }> = {
    first: { current: Math.min(1, mine.length + myContribs.length), target: 1 },
    streak7: { current: Math.min(7, streak), target: 7 },
    streak30: { current: Math.min(30, streak), target: 30 },
    run10: { current: Math.min(10, round1(bestKm)), target: 10 },
    km50: { current: Math.min(50, round1(totalKm)), target: 50 },
    study10: { current: Math.min(600, Math.round(studyMinutes)), target: 600 },
    study50: { current: Math.min(3000, Math.round(studyMinutes)), target: 3000 },
    sport10: { current: Math.min(10, sportCount), target: 10 },
    goal1: { current: goalReached ? 1 : 0, target: 1 },
    builder: { current: Math.min(2, built), target: 2 },
  };

  return BADGES.map((badge) => {
    const p = progress[badge.id] ?? { current: earned.has(badge.id) ? 1 : 0, target: 1 };
    return {
      id: badge.id,
      name: badge.label,
      description: badge.desc,
      unlocked: earned.has(badge.id),
      current: p.current,
      target: p.target,
    };
  });
}
