import { RANK_LABELS, teamTier, type Rank } from './hex';
import { dateKey, formatMinutes, goalPeriodHistory, isPersonalGoal, keyOfIso, plural, startOfWeek, topicOf } from './logic';
import type { GroupData } from './store';
import type { GoalDomain, Pillar } from '../types';

/** Semaine racontée par le récap : la semaine en cours le dimanche, sinon la semaine précédente (terminée). */
export type RecapWeek = { start: Date; end: Date };

export function recapWeekRange(now = new Date()): RecapWeek {
  const monday = startOfWeek(now);
  if (now.getDay() === 0) {
    const end = new Date(monday);
    end.setDate(monday.getDate() + 7);
    return { start: monday, end };
  }
  const start = new Date(monday);
  start.setDate(monday.getDate() - 7);
  return { start, end: new Date(monday) };
}

/** Clé locale de la semaine racontée (AAAA-MM-JJ du lundi), pour mémoriser si le récap a déjà été vu. */
export function recapWeekKey(range: RecapWeek): string {
  return dateKey(range.start);
}

/** Même date, décalée d'un nombre de semaines (négatif = dans le passé). */
function shiftWeeks(now: Date, weeks: number): Date {
  const d = new Date(now);
  d.setDate(d.getDate() - 7 * weeks);
  return d;
}

/**
 * Récap d'une semaine passée : `weeksBack` = 0 donne le récap par défaut (celui de `buildWeeklyRecap`),
 * 1 la semaine d'avant, 2 celle d'avant encore, etc. Une semaine passée n'est jamais « en cours ».
 */
export function buildRecapAtOffset(data: GroupData, memberId: string, weeksBack: number, now = new Date()): RecapData {
  const weeks = Math.max(0, Math.floor(weeksBack));
  const recap = buildWeeklyRecap(data, memberId, shiftWeeks(now, weeks));
  if (weeks === 0) return recap;
  return { ...recap, isCurrentWeek: false };
}

/**
 * Nombre de semaines en arrière consultables (0 = rien de plus ancien que le récap par défaut).
 * Se limite à la semaine de la plus ancienne activité, et à 12 semaines en arrière au maximum.
 */
export function recapHistoryLimit(data: GroupData, now = new Date()): number {
  const stamps: number[] = [];
  for (const c of data.checkins) stamps.push(new Date(c.created_at).getTime());
  for (const c of data.contributions) stamps.push(new Date(c.created_at).getTime());
  for (const g of data.goals) stamps.push(new Date(g.created_at).getTime());
  const valid = stamps.filter((t) => Number.isFinite(t));
  if (valid.length === 0) return 0;
  const earliest = Math.min(...valid);
  const currentStart = recapWeekRange(now).start.getTime();
  // Lundi de la semaine qui contient la plus ancienne activité.
  const earliestStart = startOfWeek(new Date(earliest)).getTime();
  const weeks = Math.round((currentStart - earliestStart) / (7 * DAY));
  return Math.max(0, Math.min(12, weeks));
}

export type RecapMember = {
  id: string;
  name: string;
  emoji: string;
  points: number;
  lockins: number;
  activeDays: number;
};

export type RecapGoal = {
  id: string;
  title: string;
  domain: GoalDomain;
  unit: string;
  target: number;
  amount: number;
  points: number;
};

export type RecapData = {
  /** « du 14 au 20 décembre » */
  weekLabel: string;
  weekStart: number;
  weekEnd: number;
  isCurrentWeek: boolean;
  totalPoints: number;
  prevTotalPoints: number;
  members: RecapMember[];
  mvp: RecapMember | null;
  trioRank: { rank: Rank; label: string } | null;
  trioActiveDays: number;
  goalsReached: number;
  goals: RecapGoal[];
  starGoal: RecapGoal | null;
  bestTrip: { km: number; topic: string; memberName: string; memberEmoji: string } | null;
  longestStudy: { minutes: number; memberName: string; memberEmoji: string } | null;
  meetupsDone: number;
  me: {
    id: string;
    name: string;
    emoji: string;
    points: number;
    rankInTrio: number;
    lockins: number;
    activeDays: number;
    studyMinutes: number;
    studySessions: number;
    sportSessions: number;
    sportKm: number;
    goalParts: number;
    strongest: { pillar: Pillar; value: string } | null;
    bestDay: { label: string; count: number } | null;
  };
};

const DAY = 86400000;

export function buildWeeklyRecap(data: GroupData, memberId: string, now = new Date()): RecapData {
  const range = recapWeekRange(now);
  const fromMs = range.start.getTime();
  const toMs = range.end.getTime();
  const prevFrom = fromMs - 7 * DAY;
  const inRange = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= fromMs && t < toMs;
  };
  const { members, checkins, contributions, goals, meetups } = data;

  const rows = members
    .map((member) => {
      const myCheckins = checkins.filter((c) => c.member_id === member.id && inRange(c.created_at));
      const myContribs = contributions.filter((c) => c.member_id === member.id && inRange(c.created_at));
      const days = new Set<string>();
      for (const c of myCheckins) days.add(keyOfIso(c.created_at));
      for (const c of myContribs) days.add(keyOfIso(c.created_at));
      const points =
        myCheckins.reduce((sum, c) => sum + c.points, 0) + myContribs.reduce((sum, c) => sum + c.points, 0);
      return {
        member,
        points,
        lockins: myCheckins.length + myContribs.length,
        activeDays: days.size,
        myCheckins,
        myContribs,
      };
    })
    .sort((a, b) => b.points - a.points);

  const recapMembers: RecapMember[] = rows.map((row) => ({
    id: row.member.id,
    name: row.member.name,
    emoji: row.member.emoji,
    points: row.points,
    lockins: row.lockins,
    activeDays: row.activeDays,
  }));

  const totalPoints = recapMembers.reduce((sum, m) => sum + m.points, 0);
  const prevTotalPoints = [...checkins, ...contributions].reduce((sum, row) => {
    const t = new Date(row.created_at).getTime();
    return t >= prevFrom && t < fromMs ? sum + row.points : sum;
  }, 0);

  const trioDays = new Set<string>();
  for (const c of checkins) if (inRange(c.created_at)) trioDays.add(keyOfIso(c.created_at));
  for (const c of contributions) if (inRange(c.created_at)) trioDays.add(keyOfIso(c.created_at));

  const trioRank =
    totalPoints > 0 ? { rank: teamTier(totalPoints).rank, label: RANK_LABELS[teamTier(totalPoints).rank] } : null;

  // Objectifs du groupe : ce qui a avancé pendant la semaine et ceux atteints à la fin de la semaine.
  const asOf = new Date(Math.min(now.getTime(), toMs - 1));
  const upToEnd = contributions.filter((c) => new Date(c.created_at).getTime() <= asOf.getTime());
  const groupGoalList = goals.filter((g) => !isPersonalGoal(g));
  let goalsReached = 0;
  const goalRows: RecapGoal[] = [];
  for (const goal of groupGoalList) {
    const mine = contributions.filter((c) => c.goal_id === goal.id && inRange(c.created_at));
    const amount = mine.reduce((sum, c) => sum + Number(c.amount), 0);
    if (amount > 0) {
      goalRows.push({
        id: goal.id,
        title: goal.title,
        domain: goal.domain ?? 'group',
        unit: goal.unit,
        target: Number(goal.target),
        amount,
        points: mine.reduce((sum, c) => sum + c.points, 0),
      });
    }
    const history = goalPeriodHistory(goal, upToEnd, asOf);
    if (history.length > 0 && history[history.length - 1].done) goalsReached += 1;
  }
  goalRows.sort((a, b) => b.amount / b.target - a.amount / a.target || b.points - a.points);
  const starGoal = goalRows[0] ?? null;

  const memberOf = (id: string) => members.find((m) => m.id === id);

  let bestTrip: RecapData['bestTrip'] = null;
  for (const c of checkins) {
    if (c.kind !== 'gps' || !inRange(c.created_at) || Number(c.km ?? 0) <= 0) continue;
    const km = Number(c.km ?? 0);
    if (bestTrip && km <= bestTrip.km) continue;
    const m = memberOf(c.member_id);
    bestTrip = {
      km,
      topic: topicOf(c),
      memberName: m?.name ?? 'Un membre',
      memberEmoji: m?.emoji ?? '🔥',
    };
  }

  let longestStudy: RecapData['longestStudy'] = null;
  for (const c of checkins) {
    if (c.pillar !== 'study' || !inRange(c.created_at)) continue;
    const minutes = c.minutes ?? 0;
    if (longestStudy && minutes <= longestStudy.minutes) continue;
    const m = memberOf(c.member_id);
    longestStudy = {
      minutes,
      memberName: m?.name ?? 'Un membre',
      memberEmoji: m?.emoji ?? '🔥',
    };
  }

  const meetupsDone = meetups.filter((m) => m.done_at && inRange(m.done_at)).length;

  // Moi.
  const meRow = rows.find((row) => row.member.id === memberId);
  const myCheckins = meRow?.myCheckins ?? [];
  const myContribs = meRow?.myContribs ?? [];
  const study = myCheckins.filter((c) => c.pillar === 'study');
  const sport = myCheckins.filter((c) => c.pillar === 'sport');
  const studyMinutes = study.reduce((sum, c) => sum + (c.minutes ?? 0), 0);
  const sportMinutes = sport.reduce((sum, c) => sum + (c.minutes ?? 0), 0);
  const sportKm = sport.reduce((sum, c) => sum + Number(c.km ?? 0), 0);
  const sportPoints = sport.reduce((sum, c) => sum + c.points, 0);
  const goalParts = myContribs.length;

  // Pilier le plus fort de la semaine : comparaison simple de trois repères (minutes d'étude, points de sport, parts × 20).
  const candidates: { pillar: Pillar; score: number; value: string }[] = [
    { pillar: 'study', score: studyMinutes, value: `${formatMinutes(studyMinutes)} de révision` },
    {
      pillar: 'sport',
      score: sportPoints + Math.round(sportMinutes / 10),
      value: sportKm > 0 ? `${plural(sport.length, 'séance')} · ${formatKmShort(sportKm)}` : plural(sport.length, 'séance'),
    },
    { pillar: 'goals', score: goalParts * 20, value: plural(goalParts, 'part') + ' d’objectifs' },
  ];
  const best = [...candidates].sort((a, b) => b.score - a.score)[0];
  const strongest = best && best.score > 0 ? { pillar: best.pillar, value: best.value } : null;

  let bestDay: RecapData['me']['bestDay'] = null;
  const dayCounts = new Map<string, number>();
  for (const c of myCheckins) {
    const key = keyOfIso(c.created_at);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
  }
  for (const c of myContribs) {
    const key = keyOfIso(c.created_at);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of dayCounts) {
    if (bestDay && count <= bestDay.count) continue;
    const label = new Date(`${key}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long' });
    bestDay = { label: label.charAt(0).toUpperCase() + label.slice(1), count };
  }

  const d1 = range.start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  const d2 = new Date(toMs - 1).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

  const me = meRow?.member;

  return {
    weekLabel: `du ${d1} au ${d2}`,
    weekStart: fromMs,
    weekEnd: toMs,
    isCurrentWeek: now.getDay() === 0,
    totalPoints,
    prevTotalPoints,
    members: recapMembers,
    mvp: recapMembers.find((m) => m.points > 0) ?? null,
    trioRank,
    trioActiveDays: trioDays.size,
    goalsReached,
    goals: goalRows,
    starGoal,
    bestTrip,
    longestStudy,
    meetupsDone,
    me: {
      id: memberId,
      name: me?.name ?? 'Toi',
      emoji: me?.emoji ?? '🔥',
      points: meRow?.points ?? 0,
      rankInTrio: Math.max(1, recapMembers.findIndex((m) => m.id === memberId) + 1),
      lockins: meRow?.lockins ?? 0,
      activeDays: meRow?.activeDays ?? 0,
      studyMinutes,
      studySessions: study.length,
      sportSessions: sport.length,
      sportKm,
      goalParts,
      strongest,
      bestDay,
    },
  };
}

function formatKmShort(km: number): string {
  return `${km.toFixed(1).replace('.', ',')} km`;
}

/** Rang « 1er », « 2e », « 3e ». */
export function trioPlace(n: number): string {
  return n === 1 ? '1er' : `${n}e`;
}

/** Texte court à partager (récap du dimanche). */
export function recapShareText(recap: RecapData, groupName: string): string {
  const parts: string[] = [];
  parts.push(`Récap de la semaine ${recap.weekLabel} avec ${groupName} : ${recap.totalPoints} pts pour le groupe.`);
  if (recap.mvp) {
    parts.push(`MVP : ${recap.mvp.emoji} ${recap.mvp.name} avec ${recap.mvp.points} pts.`);
  }
  if (recap.goalsReached > 0) {
    parts.push(`${plural(recap.goalsReached, 'objectif')} atteint${recap.goalsReached > 1 ? 's' : ''}.`);
  }
  parts.push('#LockIn');
  return parts.join(' ');
}

