import { dateKey, formatMinutes, plural, startOfWeek } from './logic';
import type { GroupData } from './store';

/** Défi hebdomadaire du groupe, calculé côté client (aucune donnée en base). */
export type WeeklyChallenge = {
  id: string;
  title: string;
  detail: string;
  /** Valeur réelle de la semaine (pas plafonnée : l'affichage peut plafonner à `target`). */
  current: number;
  target: number;
  unit: string;
  done: boolean;
  windowStart: number;
  windowEnd: number;
};

/** Fenêtre de la semaine en cours : lundi 00:00 local → lundi suivant 00:00 local. */
export function weekWindow(now = new Date()): { start: number; end: number } {
  const monday = startOfWeek(now);
  const next = new Date(monday);
  next.setDate(monday.getDate() + 7);
  return { start: monday.getTime(), end: next.getTime() };
}

type ChallengeSeed = {
  id: string;
  unit: string;
  title: (target: number) => string;
  detail: string;
  target: (memberCount: number) => number;
  current: (data: GroupData, fromMs: number, toMs: number) => number;
};

function inRange(iso: string | null | undefined, fromMs: number, toMs: number): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= fromMs && t < toMs;
}

const POOL: ChallengeSeed[] = [
  {
    id: 'lockins',
    unit: 'lock in',
    title: (target) => `${target} lock in dans la semaine`,
    detail: 'Sessions d’étude, séances de sport et parts d’objectifs comptent pour le groupe.',
    target: (n) => Math.max(8, n * 4),
    current: (data, fromMs, toMs) =>
      data.checkins.filter((c) => inRange(c.created_at, fromMs, toMs)).length +
      data.contributions.filter((c) => inRange(c.created_at, fromMs, toMs)).length,
  },
  {
    id: 'study',
    unit: 'min',
    title: (target) => `${formatMinutes(target)} de révision à plusieurs`,
    detail: 'Cumulez les minutes d’étude de la semaine, tous membres confondus.',
    target: (n) => Math.max(150, n * 60),
    current: (data, fromMs, toMs) =>
      data.checkins
        .filter((c) => c.pillar === 'study' && inRange(c.created_at, fromMs, toMs))
        .reduce((sum, c) => sum + (c.minutes ?? 0), 0),
  },
  {
    id: 'sport',
    unit: 'séances',
    title: (target) => `${target} séances de sport`,
    detail: 'Les séances et les sorties de sport de la semaine comptent toutes.',
    target: (n) => Math.max(4, n * 2),
    current: (data, fromMs, toMs) =>
      data.checkins.filter((c) => c.pillar === 'sport' && inRange(c.created_at, fromMs, toMs)).length,
  },
  {
    id: 'active-days',
    unit: 'jours',
    title: (target) => `${target} jours actifs dans le groupe`,
    detail: 'Un jour est actif dès qu’un membre a lock in ce jour-là.',
    target: (n) => Math.min(7, Math.max(4, n + 2)),
    current: (data, fromMs, toMs) => {
      const days = new Set<string>();
      for (const c of data.checkins) if (inRange(c.created_at, fromMs, toMs)) days.add(dateKey(new Date(c.created_at)));
      for (const c of data.contributions) if (inRange(c.created_at, fromMs, toMs)) days.add(dateKey(new Date(c.created_at)));
      return days.size;
    },
  },
  {
    id: 'goal-parts',
    unit: 'parts',
    title: (target) => `${target} parts d’objectifs`,
    detail: 'Ajoutez des parts sur les objectifs du groupe ou sur vos objectifs perso.',
    target: (n) => Math.max(4, n + 2),
    current: (data, fromMs, toMs) =>
      data.contributions.filter((c) => inRange(c.created_at, fromMs, toMs)).length,
  },
  {
    id: 'all-members',
    unit: 'membres',
    title: () => 'Tout le groupe a lock in',
    detail: 'Chaque membre doit avoir au moins une activité cette semaine.',
    target: (n) => Math.max(1, n),
    current: (data, fromMs, toMs) => {
      const active = new Set<string>();
      for (const c of data.checkins) if (inRange(c.created_at, fromMs, toMs)) active.add(c.member_id);
      for (const c of data.contributions) if (inRange(c.created_at, fromMs, toMs)) active.add(c.member_id);
      return data.members.filter((m) => active.has(m.id)).length;
    },
  },
  {
    id: 'long-study',
    unit: 'séances',
    title: (target) => `${plural(target, 'session')} d’étude de 30 min ou plus`,
    detail: 'Chaque session de révision d’au moins 30 minutes compte.',
    target: (n) => Math.max(2, n),
    current: (data, fromMs, toMs) =>
      data.checkins.filter(
        (c) => c.pillar === 'study' && (c.minutes ?? 0) >= 30 && inRange(c.created_at, fromMs, toMs),
      ).length,
  },
  {
    id: 'meetup',
    unit: 'séances',
    title: () => 'Une séance ensemble faite cette semaine',
    detail: 'Proposez une séance dans l’onglet Groupe et marquez-la faite.',
    target: () => 1,
    current: (data, fromMs, toMs) =>
      data.meetups.filter((m) => inRange(m.done_at, fromMs, toMs)).length,
  },
];

/** Hash simple et stable (FNV-1a) : même semaine → même défi pour tout le groupe. */
function hashKey(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Défis des semaines passées (la plus récente d'abord), calculés à partir des données du groupe. */
export function challengeHistory(data: GroupData, weeks = 6, now = new Date()): WeeklyChallenge[] {
  const first = Math.min(...data.members.map((m) => new Date(m.created_at).getTime()));
  const out: WeeklyChallenge[] = [];
  for (let i = 1; i <= weeks; i++) {
    const day = new Date(now);
    day.setDate(now.getDate() - 7 * i);
    const item = weeklyChallenge(data, day);
    // Semaine d'avant la création du groupe : rien à afficher.
    if (Number.isFinite(first) && item.windowEnd <= first) continue;
    out.push(item);
  }
  return out;
}

/** Défi de la semaine en cours, identique pour tous les membres du groupe. */
export function weeklyChallenge(data: GroupData, now = new Date()): WeeklyChallenge {
  const { start, end } = weekWindow(now);
  const key = dateKey(startOfWeek(now));
  const seed = POOL[hashKey(`lockin-challenge:${key}`) % POOL.length];
  const target = Math.max(1, Math.round(seed.target(data.members.length)));
  const raw = seed.current(data, start, end);
  const current = Number.isFinite(raw) && raw > 0 ? raw : 0;
  return {
    id: seed.id,
    title: seed.title(target),
    detail: seed.detail,
    current,
    target,
    unit: seed.unit,
    done: current >= target - 1e-9,
    windowStart: start,
    windowEnd: end,
  };
}
