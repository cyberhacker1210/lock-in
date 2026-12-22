import type {
  Activity,
  Checkin,
  Goal,
  GoalCommitment,
  GoalContribution,
  GoalPeriod,
  LockPillar,
  Member,
  Pillar,
} from '../types';

export const PILLARS: Record<Pillar, { label: string; color: string }> = {
  study: { label: 'Étude', color: '#0a84ff' },
  sport: { label: 'Sport', color: '#30d158' },
  goals: { label: 'Objectifs', color: '#ffd60a' },
};

export const PILLAR_ORDER: Pillar[] = ['study', 'sport', 'goals'];

export const ACTIVITY_LABELS: Record<Activity, string> = {
  run: 'Course à pied',
  bike: 'Vélo',
  walk: 'Marche',
  hike: 'Randonnée',
};

export const ACTIVITY_ORDER: Activity[] = ['run', 'bike', 'walk', 'hike'];

export const POINTS = {
  perStudyMinute: 1,
  sportSession: 30,
  gpsBase: 20,
  perGpsKm: 6,
  goalTotal: 60,
};

export function studyPoints(minutes: number): number {
  return Math.max(5, Math.round(minutes));
}

export function gpsPoints(km: number): number {
  return POINTS.gpsBase + Math.round(km * POINTS.perGpsKm);
}

/** Sortie saisie à la main : 50 m à 300 km, 1 à 1 440 min, vitesse moyenne entre 1 et 60 km/h. */
export function isPlausibleOuting(km: number, minutes: number): boolean {
  if (!Number.isFinite(km) || !Number.isFinite(minutes)) return false;
  if (km < 0.05 || km > 300 || minutes < 1 || minutes > 1440) return false;
  const speed = km / (minutes / 60);
  return speed >= 1 && speed <= 60;
}

/** Points d'une part d'objectif : 60 pts par objectif, au prorata de la progression, sans jamais dépasser 60 au total. */
export function goalPoints(amount: number, target: number, progressBefore: number): number {
  if (target <= 0) return 0;
  const earned = (progress: number) =>
    Math.round((POINTS.goalTotal * Math.min(target, Math.max(0, progress))) / target);
  return Math.max(0, earned(progressBefore + amount) - earned(progressBefore));
}

/* ---------- dates ---------- */

export function dateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayKey(): string {
  return dateKey(new Date());
}

/** Clé de date dans `days` jours (négatif pour le passé). */
export function dateKeyPlus(days: number, from = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

export function keyOfIso(iso: string): string {
  return dateKey(new Date(iso));
}

export function startOfWeek(now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = (d.getDay() + 6) % 7; // lundi = 0
  d.setDate(d.getDate() - day);
  return d;
}

/** Clé de la semaine (lundi) pour le joker de série de groupe. */
export function isoWeekKey(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dateKey(d);
}

export function isAfterHour(hhmm: string, now = new Date()): boolean {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return false;
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
}

/* ---------- séries et points ---------- */

function activityDaySet(checkins: Checkin[], contributions: GoalContribution[], memberId: string): Set<string> {
  const days = new Set<string>();
  for (const c of checkins) if (c.member_id === memberId) days.add(keyOfIso(c.created_at));
  for (const c of contributions) if (c.member_id === memberId) days.add(keyOfIso(c.created_at));
  return days;
}

/** Jours consécutifs avec au moins un lock in. La série reste vivante si rien n'est fait aujourd'hui. */
export function currentStreak(checkins: Checkin[], contributions: GoalContribution[], memberId: string): number {
  const days = activityDaySet(checkins, contributions, memberId);
  if (days.size === 0) return 0;

  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (!days.has(dateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(dateKey(cursor))) return 0;
  }

  let streak = 0;
  while (days.has(dateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function bestStreak(checkins: Checkin[], contributions: GoalContribution[], memberId: string): number {
  const keys = [...activityDaySet(checkins, contributions, memberId)].sort();
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const key of keys) {
    const [y, m, d] = key.split('-').map(Number);
    const t = Date.UTC(y, m - 1, d);
    if (prev !== null && t - prev === 86400000) run += 1;
    else run = 1;
    if (run > best) best = run;
    prev = t;
  }
  return best;
}

/** Points d'un membre entre deux instants (bornes en millisecondes). */
export function pointsInRange(
  checkins: Checkin[],
  contributions: GoalContribution[],
  memberId: string,
  fromMs: number,
  toMs: number,
): number {
  const inRange = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= fromMs && t < toMs;
  };
  const fromCheckins = checkins.filter((c) => c.member_id === memberId && inRange(c.created_at)).reduce((sum, c) => sum + c.points, 0);
  const fromGoals = contributions.filter((c) => c.member_id === memberId && inRange(c.created_at)).reduce((sum, c) => sum + c.points, 0);
  return fromCheckins + fromGoals;
}

export function weekPoints(checkins: Checkin[], contributions: GoalContribution[], memberId: string, now = new Date()): number {
  return pointsInRange(checkins, contributions, memberId, startOfWeek(now).getTime(), Infinity);
}

/** Points de la semaine précédente (lundi → dimanche d'avant). */
export function lastWeekPoints(checkins: Checkin[], contributions: GoalContribution[], memberId: string, now = new Date()): number {
  const start = startOfWeek(now);
  const prevStart = new Date(start);
  prevStart.setDate(start.getDate() - 7);
  return pointsInRange(checkins, contributions, memberId, prevStart.getTime(), start.getTime());
}

export function totalPoints(checkins: Checkin[], contributions: GoalContribution[], memberId: string): number {
  const fromCheckins = checkins.filter((c) => c.member_id === memberId).reduce((sum, c) => sum + c.points, 0);
  const fromGoals = contributions.filter((c) => c.member_id === memberId).reduce((sum, c) => sum + c.points, 0);
  return fromCheckins + fromGoals;
}

export function hasLockedToday(checkins: Checkin[], contributions: GoalContribution[], memberId: string, pillar: Pillar): boolean {
  const today = todayKey();
  if (pillar === 'goals') {
    return contributions.some((c) => c.member_id === memberId && keyOfIso(c.created_at) === today);
  }
  return checkins.some((c) => c.member_id === memberId && c.pillar === pillar && keyOfIso(c.created_at) === today);
}

export function hasActivityToday(checkins: Checkin[], contributions: GoalContribution[], memberId: string): boolean {
  const today = todayKey();
  return (
    checkins.some((c) => c.member_id === memberId && keyOfIso(c.created_at) === today) ||
    contributions.some((c) => c.member_id === memberId && keyOfIso(c.created_at) === today)
  );
}

export function weekCountByPillar(
  checkins: Checkin[],
  contributions: GoalContribution[],
  memberId: string,
  pillar: Pillar,
  now = new Date(),
): number {
  const since = startOfWeek(now).getTime();
  if (pillar === 'goals') {
    return contributions.filter((c) => c.member_id === memberId && new Date(c.created_at).getTime() >= since).length;
  }
  return checkins.filter(
    (c) => c.member_id === memberId && c.pillar === pillar && new Date(c.created_at).getTime() >= since,
  ).length;
}

/* ---------- série de groupe avec joker ---------- */

export type GroupStreak = { days: number; jokerUsedThisWeek: boolean };

/**
 * Jours consécutifs où tous les membres du groupe ont lock in.
 * Un jour raté peut être couvert par le joker de la semaine (un seul par semaine, lundi → dimanche).
 * La journée en cours ne casse rien tant qu'elle n'est pas finie.
 */
export function groupStreak(
  members: Member[],
  checkins: Checkin[],
  contributions: GoalContribution[],
  now = new Date(),
): GroupStreak {
  if (members.length === 0) return { days: 0, jokerUsedThisWeek: false };

  const active = new Map<string, Set<string>>();
  for (const m of members) active.set(m.id, new Set());
  for (const c of checkins) active.get(c.member_id)?.add(keyOfIso(c.created_at));
  for (const c of contributions) active.get(c.member_id)?.add(keyOfIso(c.created_at));
  const allActive = (key: string) => members.every((m) => active.get(m.id)?.has(key));

  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const currentWeek = isoWeekKey(base);
  const usedWeeks = new Set<string>();
  const span: { real: boolean; week: string }[] = [];

  if (allActive(dateKey(base))) span.push({ real: true, week: currentWeek });

  const cursor = new Date(base);
  for (let i = 0; i < 366; i++) {
    cursor.setDate(cursor.getDate() - 1);
    const key = dateKey(cursor);
    const week = isoWeekKey(cursor);
    if (allActive(key)) {
      span.push({ real: true, week });
      continue;
    }
    if (usedWeeks.has(week)) break;
    usedWeeks.add(week);
    span.push({ real: false, week });
  }

  let lastReal = -1;
  for (let i = 0; i < span.length; i++) if (span[i].real) lastReal = i;
  if (lastReal < 0) return { days: 0, jokerUsedThisWeek: false };

  let jokerUsedThisWeek = false;
  for (let i = 0; i <= lastReal; i++) {
    if (!span[i].real && span[i].week === currentWeek) jokerUsedThisWeek = true;
  }
  return { days: lastReal + 1, jokerUsedThisWeek };
}

/** « 1 part », « 3 parts » : accord simple pour les compteurs (0 reste au singulier). */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n > 1 ? many : one}`;
}

/* ---------- objectifs ---------- */

export const GOAL_PERIOD_LABELS: Record<GoalPeriod, string> = {
  week: 'Chaque semaine',
  '2weeks': 'Toutes les 2 semaines',
  month: 'Chaque mois',
  '2months': 'Tous les 2 mois',
};

/** « cette semaine », « ce mois-ci »… pour parler de la période en cours. */
export const GOAL_PERIOD_CURRENT: Record<GoalPeriod, string> = {
  week: 'cette semaine',
  '2weeks': 'ces 2 semaines',
  month: 'ce mois-ci',
  '2months': 'ces 2 mois',
};

/** Durée indicative d'une période, pour l'ancienne colonne deadline (non utilisée par les objectifs récurrents). */
export function goalPeriodDays(period: GoalPeriod): number {
  return period === 'week' ? 7 : period === '2weeks' ? 14 : period === 'month' ? 30 : 60;
}

/** Jours entre la création et la date limite d'un ancien objectif sans rythme. */
function legacyDurationDays(goal: Goal): number {
  const created = new Date(goal.created_at);
  const [y, m, d] = goal.deadline.split('-').map(Number);
  const createdDay = Date.UTC(created.getFullYear(), created.getMonth(), created.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - createdDay) / 86400000);
}

/** Rythme d'un ancien objectif (sans période) déduit de sa durée : 7 j, 14 j, 30/31 j, 60 j et plus. */
export function inferGoalPeriod(goal: Goal): GoalPeriod {
  const days = legacyDurationDays(goal);
  if (days <= 10) return 'week';
  if (days <= 20) return '2weeks';
  if (days <= 45) return 'month';
  return '2months';
}

/**
 * Fenêtre de la période en cours d'un objectif récurrent.
 * Semaine : lundi → dimanche (comme le reset du défi). Mois : 1er → fin du mois.
 * 2 semaines / 2 mois : blocs réguliers à partir de la création de l'objectif.
 */
export function goalPeriodWindow(goal: Goal, now = new Date()): { start: Date; end: Date } {
  const created = new Date(goal.created_at);
  switch (goal.period) {
    case 'week': {
      const start = startOfWeek(now);
      const end = new Date(start);
      end.setDate(start.getDate() + 7);
      return { start, end };
    }
    case '2weeks': {
      const anchor = startOfWeek(created);
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const diffDays = Math.round((today.getTime() - anchor.getTime()) / 86400000);
      const index = Math.max(0, Math.floor(diffDays / 14));
      const start = new Date(anchor);
      start.setDate(anchor.getDate() + index * 14);
      const end = new Date(start);
      end.setDate(start.getDate() + 14);
      return { start, end };
    }
    case '2months': {
      const anchorYear = created.getFullYear();
      const anchorMonth = created.getMonth();
      const diffMonths = (now.getFullYear() - anchorYear) * 12 + (now.getMonth() - anchorMonth);
      const index = Math.max(0, Math.floor(diffMonths / 2));
      const start = new Date(anchorYear, anchorMonth + index * 2, 1);
      const end = new Date(anchorYear, anchorMonth + index * 2 + 2, 1);
      return { start, end };
    }
    case 'month':
    default: {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      return { start, end };
    }
  }
}

/** Toutes les périodes d'un objectif récurrent, de sa création jusqu'à celle en cours. */
function goalPeriodWindows(goal: Goal, now: Date): { start: Date; end: Date }[] {
  const period = goal.period;
  if (!period) return [];
  const created = new Date(goal.created_at);
  const current = goalPeriodWindow(goal, now);
  const windows: { start: Date; end: Date }[] = [];
  let start: Date;
  let end: Date;
  if (period === 'week' || period === '2weeks') {
    const step = period === 'week' ? 7 : 14;
    start = startOfWeek(created);
    end = new Date(start);
    end.setDate(start.getDate() + step);
    while (start.getTime() <= current.start.getTime() && windows.length < 520) {
      windows.push({ start: new Date(start), end: new Date(end) });
      start = new Date(end);
      end = new Date(start);
      end.setDate(start.getDate() + step);
    }
  } else {
    const step = period === 'month' ? 1 : 2;
    start = new Date(created.getFullYear(), created.getMonth(), 1);
    end = new Date(start.getFullYear(), start.getMonth() + step, 1);
    while (start.getTime() <= current.start.getTime() && windows.length < 520) {
      windows.push({ start: new Date(start), end: new Date(end) });
      start = new Date(end);
      end = new Date(start.getFullYear(), start.getMonth() + step, 1);
    }
  }
  if (windows.length === 0) windows.push(current);
  return windows;
}

type ContributionSlice = Pick<GoalContribution, 'goal_id' | 'amount' | 'created_at'>;

/** Parts d'un objectif qui comptent pour la période en cours (toutes pour un ancien objectif sans rythme). */
export function goalPeriodContributions<T extends ContributionSlice>(goal: Goal, contributions: T[], now = new Date()): T[] {
  const mine = contributions.filter((c) => c.goal_id === goal.id);
  if (!goal.period) return mine;
  const { start, end } = goalPeriodWindow(goal, now);
  const from = start.getTime();
  const to = end.getTime();
  return mine.filter((c) => {
    const t = new Date(c.created_at).getTime();
    return t >= from && t < to;
  });
}

/** Progression d'un objectif sur sa période en cours. */
export function goalPeriodProgress(goal: Goal, contributions: ContributionSlice[], now = new Date()): number {
  return goalPeriodContributions(goal, contributions, now).reduce((sum, c) => sum + Number(c.amount), 0);
}

/** Un objectif est atteint pour la période en cours (ou pour toujours s'il n'a pas de rythme). */
export function isGoalDone(goal: Goal, contributions: ContributionSlice[], now = new Date()): boolean {
  return goalPeriodProgress(goal, contributions, now) >= Number(goal.target) - 1e-9;
}

/** Un objectif sans rythme (ancien format) reste terminé une fois atteint ; un objectif récurrent jamais. */
export function isGoalFinished(goal: Goal, contributions: ContributionSlice[]): boolean {
  return !goal.period && isGoalDone(goal, contributions);
}

/** Un objectif perso n'appartient qu'à un membre : il ne se propose pas au groupe. */
export function isPersonalGoal(goal: Goal): boolean {
  return goal.scope === 'personal';
}

/** Objectifs du groupe (hors objectifs perso). */
export function groupGoals<T extends Goal>(goals: T[]): T[] {
  return goals.filter((goal) => !isPersonalGoal(goal));
}

/** Objectifs perso d'un membre. */
export function personalGoals<T extends Goal>(goals: T[], memberId: string): T[] {
  return goals.filter((goal) => isPersonalGoal(goal) && goal.member_id === memberId);
}

/** Jours calendaires restants avant l'échéance : 0 le jour J, -1 le lendemain. */
export function goalDaysLeft(goal: Goal, now = new Date()): number {
  const [y, m, d] = goal.deadline.split('-').map(Number);
  const end = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end - today) / 86400000);
}

/** Jours calendaires restants dans la période en cours (1 = dernier jour). */
export function goalPeriodDaysLeft(goal: Goal, now = new Date()): number {
  if (!goal.period) return goalDaysLeft(goal, now);
  const { end } = goalPeriodWindow(goal, now);
  const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((endDay - today) / 86400000));
}

/** Moment où l'objectif revient : fin de la période en cours, ou date limite pour un ancien objectif. */
export function goalDueAt(goal: Goal, now = new Date()): number {
  if (goal.period) return goalPeriodWindow(goal, now).end.getTime();
  const [y, m, d] = goal.deadline.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59).getTime();
}

export type GoalSummary = { target: number; progress: number; remaining: number; ratio: number; done: boolean };

/** Chiffres clés d'un objectif (période en cours) : cible, progression, reste, part accomplie et état atteint. */
export function goalSummary(goal: Goal, contributions: ContributionSlice[], now = new Date()): GoalSummary {
  const target = Number(goal.target);
  const progress = goalPeriodProgress(goal, contributions, now);
  return {
    target,
    progress,
    remaining: Math.max(0, target - progress),
    ratio: target > 0 ? Math.min(1, progress / target) : 0,
    done: progress >= target - 1e-9,
  };
}

/** Échéance courte pour les listes : « Dans 12 j », « Dernier jour », « Atteint »… */
export function goalDeadlineLabel(goal: Goal, done = false, now = new Date()): string {
  if (done) return 'Atteint';
  if (goal.period) {
    const left = goalPeriodDaysLeft(goal, now);
    return left <= 1 ? 'Dernier jour' : `Dans ${left} j`;
  }
  const left = goalDaysLeft(goal, now);
  if (left < 0) return `En retard de ${-left} j`;
  if (left === 0) return 'Aujourd’hui';
  return `Dans ${left} j`;
}

/** État lisible pour la fiche : « Atteint ce mois-ci », « Dans 5 j »… */
export function goalStatusLabel(goal: Goal, done: boolean, now = new Date()): string {
  if (!done) return goalDeadlineLabel(goal, false, now);
  return goal.period ? `Atteint ${GOAL_PERIOD_CURRENT[goal.period]}` : 'Atteint';
}

export type GoalPeriodResult = { start: Date; end: Date; progress: number; done: boolean };

/** Résultat de chaque période d'un objectif récurrent, de la création à la période en cours. */
export function goalPeriodHistory(goal: Goal, contributions: ContributionSlice[], now = new Date()): GoalPeriodResult[] {
  const target = Number(goal.target);
  const mine = contributions.filter((c) => c.goal_id === goal.id);
  return goalPeriodWindows(goal, now).map(({ start, end }) => {
    const from = start.getTime();
    const to = end.getTime();
    const progress = mine
      .filter((c) => {
        const t = new Date(c.created_at).getTime();
        return t >= from && t < to;
      })
      .reduce((sum, c) => sum + Number(c.amount), 0);
    return { start, end, progress, done: progress >= target - 1e-9 };
  });
}

/** Objectif atteint au moins une fois (période en cours ou passée). */
export function goalReachedOnce(goal: Goal, contributions: ContributionSlice[], now = new Date()): boolean {
  if (!goal.period) return isGoalDone(goal, contributions, now);
  return goalPeriodHistory(goal, contributions, now).some((p) => p.done);
}

export type GoalApproval = {
  committedIds: Set<string>;
  committedCount: number;
  total: number;
  allEngaged: boolean;
  iCommitted: boolean;
  label: string;
};

/** Qui est partant pour un objectif du groupe, et où en est la validation. */
export function goalApproval(goal: Goal, members: Member[], commitments: GoalCommitment[], memberId: string): GoalApproval {
  const committedIds = new Set(commitments.filter((c) => c.goal_id === goal.id).map((c) => c.member_id));
  const committedCount = members.filter((m) => committedIds.has(m.id)).length;
  const total = members.length;
  const allEngaged = total > 0 && committedCount === total;
  const label = allEngaged
    ? 'Validé par le groupe'
    : committedCount === 0
      ? 'Proposé au groupe'
      : `${committedCount}/${total} d’accord`;
  return { committedIds, committedCount, total, allEngaged, iCommitted: committedIds.has(memberId), label };
}

/* ---------- résumé, records, badges, calendrier ---------- */

export type WeeklyRecap = {
  km: number;
  gpsCount: number;
  sportSessions: number;
  sportMinutes: number;
  studySessions: number;
  studyMinutes: number;
  goalParts: number;
  bestTrip: { km: number; memberId: string } | null;
};

export function weeklyRecap(checkins: Checkin[], contributions: GoalContribution[] = [], now = new Date()): WeeklyRecap {
  const since = startOfWeek(now).getTime();
  const week = checkins.filter((c) => new Date(c.created_at).getTime() >= since);
  const gps = week.filter((c) => c.kind === 'gps');
  const study = week.filter((c) => c.pillar === 'study');
  const sport = week.filter((c) => c.pillar === 'sport' && c.kind === 'session');
  const parts = contributions.filter((c) => new Date(c.created_at).getTime() >= since);

  let bestTrip: { km: number; memberId: string } | null = null;
  for (const c of gps) {
    const km = Number(c.km ?? 0);
    if (!bestTrip || km > bestTrip.km) bestTrip = { km, memberId: c.member_id };
  }

  return {
    km: gps.reduce((sum, c) => sum + Number(c.km ?? 0), 0),
    gpsCount: gps.length,
    sportSessions: sport.length,
    sportMinutes: sport.reduce((sum, c) => sum + (c.minutes ?? 0), 0),
    studySessions: study.length,
    studyMinutes: study.reduce((sum, c) => sum + (c.minutes ?? 0), 0),
    goalParts: parts.length,
    bestTrip,
  };
}

/* ---------- détail par sport ---------- */

/** Sport précis d'un checkin. Déduit du libellé ou de l'activité pour les anciennes données. */
export function topicOf(c: Checkin): string {
  if (c.detail?.topic) return c.detail.topic;
  const sep = c.label.indexOf(' · ');
  if (c.kind === 'gps') return c.detail?.activity ? ACTIVITY_LABELS[c.detail.activity] : c.label;
  return sep >= 0 ? c.label.slice(sep + 3) : 'Sport';
}

export type TopicStat = { topic: string; minutes: number; sessions: number; outings: number; km: number };

/** Regroupe les checkins d'un pilier par sport depuis `sinceMs`. */
export function pillarTopics(checkins: Checkin[], pillar: LockPillar, sinceMs = 0): TopicStat[] {
  const map = new Map<string, TopicStat>();
  for (const c of checkins) {
    if (c.pillar !== pillar || new Date(c.created_at).getTime() < sinceMs) continue;
    const topic = topicOf(c);
    const row = map.get(topic) ?? { topic, minutes: 0, sessions: 0, outings: 0, km: 0 };
    row.minutes += c.minutes ?? 0;
    if (c.kind === 'gps') {
      row.outings += 1;
      row.km += Number(c.km ?? 0);
    } else {
      row.sessions += 1;
    }
    map.set(topic, row);
  }
  return [...map.values()].sort((a, b) => b.minutes + b.km * 6 - (a.minutes + a.km * 6));
}

export type RecordItem = { label: string; value: string; detail: string; memberId: string };

export function groupRecords(members: Member[], checkins: Checkin[], contributions: GoalContribution[]): RecordItem[] {
  const out: RecordItem[] = [];

  // Plus longue sortie
  let trip: Checkin | null = null;
  for (const c of checkins) {
    if (c.kind === 'gps' && Number(c.km ?? 0) > 0 && (!trip || Number(c.km) > Number(trip.km))) trip = c;
  }
  if (trip) out.push({ label: 'Plus longue sortie', value: formatKm(Number(trip.km)), detail: trip.label, memberId: trip.member_id });

  // Meilleure allure (course, marche, randonnée d'au moins 1 km ; le vélo s'exprime en km/h)
  let pace: Checkin | null = null;
  for (const c of checkins) {
    const km = Number(c.km ?? 0);
    if (c.kind === 'gps' && km >= 1 && c.minutes && c.detail?.activity !== 'bike') {
      if (!pace || Number(c.minutes) / km < Number(pace.minutes) / Number(pace.km)) pace = c;
    }
  }
  if (pace) {
    out.push({
      label: 'Meilleure allure',
      value: formatPace(Number(pace.minutes), Number(pace.km)),
      detail: `${pace.label} · ${formatKm(Number(pace.km))}`,
      memberId: pace.member_id,
    });
  }

  // Plus longue révision
  let study: Checkin | null = null;
  for (const c of checkins) {
    if (c.pillar === 'study' && c.minutes && (!study || c.minutes > (study.minutes ?? 0))) study = c;
  }
  if (study) out.push({ label: 'Plus longue révision', value: formatMinutes(study.minutes ?? 0), detail: study.label, memberId: study.member_id });

  // Plus longue séance de sport (les sorties GPS ont leur propre record)
  let session: Checkin | null = null;
  for (const c of checkins) {
    if (c.pillar === 'sport' && c.kind === 'session' && c.minutes && (!session || c.minutes > (session.minutes ?? 0))) session = c;
  }
  if (session) {
    out.push({ label: 'Plus longue séance', value: formatMinutes(session.minutes ?? 0), detail: session.label, memberId: session.member_id });
  }

  // Plus longue série personnelle
  let streak = 0;
  let streakMember: string | null = null;
  for (const m of members) {
    const best = bestStreak(checkins, contributions, m.id);
    if (best > streak) {
      streak = best;
      streakMember = m.id;
    }
  }
  if (streakMember && streak > 0) out.push({ label: 'Plus longue série', value: `${streak} j`, detail: '', memberId: streakMember });

  return out;
}

export type BadgeDef = { id: string; label: string; desc: string };

export const BADGES: BadgeDef[] = [
  { id: 'first', label: 'Premier lock in', desc: 'Une première activité.' },
  { id: 'streak7', label: '7 jours de suite', desc: 'Une semaine sans rater.' },
  { id: 'streak30', label: '30 jours de suite', desc: 'Un mois de régularité.' },
  { id: 'run10', label: '10 km', desc: 'Une sortie de 10 km ou plus.' },
  { id: 'km50', label: '50 km', desc: '50 km cumulés en sorties.' },
  { id: 'study10', label: '10 h de révision', desc: '600 minutes d’étude.' },
  { id: 'study50', label: '50 h de révision', desc: '3 000 minutes d’étude.' },
  { id: 'sport10', label: '10 séances', desc: '10 séances ou sorties de sport.' },
  { id: 'goal1', label: 'Objectif atteint', desc: 'Un objectif du groupe terminé.' },
  { id: 'builder', label: 'Bâtisseur', desc: '2 objectifs proposés au groupe.' },
];

export type BadgeData = {
  checkins: Checkin[];
  contributions: GoalContribution[];
  goals: Goal[];
};

export function earnedBadgeIds(memberId: string, data: BadgeData): Set<string> {
  const earned = new Set<string>();
  const mine = data.checkins.filter((c) => c.member_id === memberId);
  const myContribs = data.contributions.filter((c) => c.member_id === memberId);
  const gps = mine.filter((c) => c.kind === 'gps');

  if (mine.length + myContribs.length > 0) earned.add('first');

  const best = bestStreak(data.checkins, data.contributions, memberId);
  if (best >= 7) earned.add('streak7');
  if (best >= 30) earned.add('streak30');

  if (gps.some((c) => Number(c.km ?? 0) >= 10)) earned.add('run10');
  if (gps.reduce((sum, c) => sum + Number(c.km ?? 0), 0) >= 50) earned.add('km50');

  const studyMinutes = mine.filter((c) => c.pillar === 'study').reduce((sum, c) => sum + (c.minutes ?? 0), 0);
  if (studyMinutes >= 600) earned.add('study10');
  if (studyMinutes >= 3000) earned.add('study50');

  if (mine.filter((c) => c.pillar === 'sport').length >= 10) earned.add('sport10');

  // Badges d'objectifs : ceux du groupe uniquement (un objectif perso ne compte pas pour le groupe).
  const teamGoals = groupGoals(data.goals);
  if (teamGoals.some((g) => goalReachedOnce(g, data.contributions))) earned.add('goal1');
  if (teamGoals.filter((g) => g.created_by === memberId).length >= 2) earned.add('builder');

  return earned;
}

export type CalendarCell = { date: string; count: number; isFuture: boolean; isToday: boolean };

/** Grille d'activité style GitHub : colonnes = semaines (lundi → dimanche), de la plus ancienne à la semaine en cours. */
export function activityCalendar(
  checkins: Checkin[],
  contributions: GoalContribution[],
  weeks = 10,
  now = new Date(),
): CalendarCell[][] {
  const counts = new Map<string, number>();
  for (const c of checkins) {
    const key = keyOfIso(c.created_at);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const c of contributions) {
    const key = keyOfIso(c.created_at);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const monday = startOfWeek(now);
  const start = new Date(monday);
  start.setDate(start.getDate() - (weeks - 1) * 7);
  const today = todayKey();

  const cols: CalendarCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: CalendarCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start);
      date.setDate(start.getDate() + w * 7 + d);
      const key = dateKey(date);
      col.push({ date: key, count: counts.get(key) ?? 0, isFuture: key > today, isToday: key === today });
    }
    cols.push(col);
  }
  return cols;
}

/* ---------- formats ---------- */

export function formatKm(km: number): string {
  return `${km.toFixed(2).replace('.', ',')} km`;
}

export function formatAmount(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
}

export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function formatMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} h` : `${h} h ${rest}`;
}

/** Allure en min/km. */
export function formatPace(minutes: number, km: number): string {
  if (km <= 0) return '–';
  const pace = minutes / km;
  const min = Math.floor(pace);
  const sec = Math.round((pace - min) * 60);
  const adjMin = sec === 60 ? min + 1 : min;
  const adjSec = sec === 60 ? 0 : sec;
  return `${adjMin}’${String(adjSec).padStart(2, '0')}/km`;
}

/** Vitesse en km/h (pour le vélo). */
export function formatSpeed(km: number, minutes: number): string {
  if (minutes <= 0) return '–';
  const speed = km / (minutes / 60);
  return `${speed.toFixed(1).replace('.', ',')} km/h`;
}

/** Allure en min/km pour la course, la marche et la randonnée ; vitesse en km/h pour le vélo. */
export function formatEffort(activity: Activity | undefined, minutes: number, km: number): string {
  return activity === 'bike' ? formatSpeed(km, minutes) : formatPace(minutes, km);
}

export function timeAgo(iso: string, now = new Date()): string {
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const days = Math.floor(h / 24);
  if (days === 1) return 'hier';
  if (days < 7) return `il y a ${days} j`;
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function formatMeetupTime(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
  return `${day} · ${time}`;
}
