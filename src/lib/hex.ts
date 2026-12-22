import { isoWeekKey, keyOfIso } from './logic';
import type { GroupData } from './store';

/** Les 6 branches de l'hexagone de profil. */
export type HexAxis = 'regularite' | 'etude' | 'sport' | 'objectifs' | 'equipe' | 'equilibre';
export type HexScores = Record<HexAxis, number>;
/** Rangs façon animé : de E (débutant) à S (élite). */
export type Rank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';

export const HEX_AXES: { key: HexAxis; label: string; hint: string }[] = [
  { key: 'regularite', label: 'Régularité', hint: 'Jours actifs sur les 2 dernières semaines. 10 jours = 100.' },
  { key: 'etude', label: 'Étude', hint: 'Minutes de révision sur 2 semaines. 5 h = 100.' },
  { key: 'sport', label: 'Sport', hint: 'Points de sport sur 2 semaines. 300 pts = 100.' },
  { key: 'objectifs', label: 'Objectifs', hint: 'Parts d’objectifs ajoutées en 2 semaines. 8 parts = 100.' },
  { key: 'equipe', label: 'Équipe', hint: 'Séances ensemble faites et votes « Je viens » sur 2 semaines. 1 séance = 30, 1 vote = 10.' },
  { key: 'equilibre', label: 'Équilibre', hint: 'Équilibre entre l’étude et le sport sur 2 semaines.' },
];

export const ZERO_HEX: HexScores = { regularite: 0, etude: 0, sport: 0, objectifs: 0, equipe: 0, equilibre: 0 };

/** Cible proposée au départ (rang A, « Confirmé »). */
export const DEFAULT_TARGET: HexScores = { regularite: 85, etude: 80, sport: 75, objectifs: 75, equipe: 80, equilibre: 85 };

export const RANK_ORDER: Rank[] = ['E', 'D', 'C', 'B', 'A', 'S'];
export const RANK_LABELS: Record<Rank, string> = {
  E: 'Débutant',
  D: 'Apprenti',
  C: 'Régulier',
  B: 'Solide',
  A: 'Confirmé',
  S: 'Élite',
};
const RANK_MIN: Record<Rank, number> = { E: 0, D: 25, C: 40, B: 55, A: 70, S: 85 };

function clampScore(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function rankOf(score: number): Rank {
  const s = clampScore(score);
  if (s >= RANK_MIN.S) return 'S';
  if (s >= RANK_MIN.A) return 'A';
  if (s >= RANK_MIN.B) return 'B';
  if (s >= RANK_MIN.C) return 'C';
  if (s >= RANK_MIN.D) return 'D';
  return 'E';
}

/** Rang suivant et points qu'il reste à prendre pour l'atteindre. */
export function nextRank(score: number): { rank: Rank; need: number } | null {
  const s = clampScore(score);
  const next = RANK_ORDER.find((rank) => RANK_MIN[rank] > s);
  return next ? { rank: next, need: Math.ceil(RANK_MIN[next] - s) } : null;
}

export function averageScore(scores: HexScores): number {
  const total = HEX_AXES.reduce((sum, axis) => sum + clampScore(scores[axis.key]), 0);
  return Math.round(total / HEX_AXES.length);
}

/** « 1 pt », « 12 pts » : accord simple pour les compteurs. */
export function pts(n: number): string {
  return `${n} pt${Math.abs(n) > 1 ? 's' : ''}`;
}

export function cleanScores(value: unknown, fallback: HexScores): HexScores {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<Record<HexAxis, unknown>>;
  const out = { ...fallback };
  for (const axis of HEX_AXES) {
    const v = raw[axis.key];
    if (typeof v === 'number' && Number.isFinite(v)) out[axis.key] = clampScore(v);
  }
  return out;
}

/* ---------- calcul de l'hexagone d'un membre ---------- */

/** Hexagone d'un membre, calculé sur les 2 dernières semaines d'activité. */
export function memberHex(data: GroupData, memberId: string, now = Date.now()): HexScores {
  const DAY = 86400000;
  const since = now - 14 * DAY;
  const inWindow = (iso: string | null | undefined): boolean => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return t >= since && t <= now;
  };

  const mine = data.checkins.filter((c) => c.member_id === memberId && inWindow(c.created_at));
  const contribs = data.contributions.filter((c) => c.member_id === memberId && inWindow(c.created_at));

  // Régularité : jours distincts avec au moins un lock in.
  const days = new Set<string>();
  for (const c of mine) days.add(keyOfIso(c.created_at));
  for (const c of contribs) days.add(keyOfIso(c.created_at));
  const regularite = clampScore((days.size / 10) * 100);

  // Étude : minutes de révision (5 h sur 2 semaines = 100).
  const studyMinutes = mine.filter((c) => c.pillar === 'study').reduce((sum, c) => sum + (c.minutes ?? 0), 0);
  const etude = clampScore((studyMinutes / 300) * 100);

  // Sport : points de sport (300 pts sur 2 semaines = 100).
  const sportPts = mine.filter((c) => c.pillar === 'sport').reduce((sum, c) => sum + c.points, 0);
  const sport = clampScore((sportPts / 300) * 100);

  // Objectifs : parts d'objectifs ajoutées (8 parts sur 2 semaines = 100).
  const objectifs = clampScore((contribs.length / 8) * 100);

  // Équipe : présence aux séances (votes « Je viens ») et séances ensemble faites (dans la fenêtre).
  const myYes = new Set(
    data.votes.filter((v) => v.member_id === memberId && v.answer === 'yes').map((v) => v.meetup_id),
  );
  const meetupsInWindow = data.meetups.filter((m) => inWindow(m.done_at ?? m.starts_at));
  const yesVotes = meetupsInWindow.filter((m) => myYes.has(m.id)).length;
  // Une séance faite compte pour ceux qui ont répondu oui, et pour l'organisateur.
  const meetupsDone = meetupsInWindow.filter((m) => m.done_at && (myYes.has(m.id) || m.member_id === memberId)).length;
  const equipe = clampScore((meetupsDone * 3 + yesVotes) * 10);

  // Équilibre : étude et sport à parts égales (100) ; un seul pilier = 0.
  const studyPts = mine.filter((c) => c.pillar === 'study').reduce((sum, c) => sum + c.points, 0);
  const maxSide = Math.max(studyPts, sportPts);
  const equilibre = maxSide > 0 ? clampScore((Math.min(studyPts, sportPts) / maxSide) * 100) : 0;

  return { regularite, etude, sport, objectifs, equipe, equilibre };
}

/* ---------- défi hebdomadaire du groupe ---------- */

const TEAM_TIERS: { rank: Rank; min: number }[] = [
  { rank: 'E', min: 0 },
  { rank: 'D', min: 150 },
  { rank: 'C', min: 300 },
  { rank: 'B', min: 500 },
  { rank: 'A', min: 800 },
  { rank: 'S', min: 1150 },
];

/** Rang du groupe pour la semaine en cours, d'après son total de points. */
export function teamTier(total: number): {
  rank: Rank;
  min: number;
  next: { rank: Rank; min: number } | null;
  progress: number;
} {
  let current = TEAM_TIERS[0];
  for (const tier of TEAM_TIERS) if (total >= tier.min) current = tier;
  const next = TEAM_TIERS.find((tier) => tier.min > total) ?? null;
  const span = next ? next.min - current.min : 1;
  const progress = next ? Math.min(1, Math.max(0, (total - current.min) / span)) : 1;
  return { rank: current.rank, min: current.min, next, progress };
}

/* ---------- stockage local : départ, cible, historique ---------- */

const KEY = 'lockin_hex_v1';

export type HexMoment = { at: number; score: number; rank: Rank; scores: HexScores };
export type HexWeek = { week: string; at: number; scores: HexScores };

export type HexState = {
  /** Hexagone de départ, figé le jour de l'onboarding. */
  start: HexMoment;
  /** Hexagone cible choisi par le membre. */
  target: HexScores;
  /** Score de l'hexagone noté chaque semaine. */
  history: HexWeek[];
};

type HexStore = Record<string, HexState>;

function loadAll(): HexStore {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as HexStore;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveAll(store: HexStore): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // stockage indisponible : l'hexagone reste calculable à l'écran
  }
}

function momentOf(scores: HexScores, at = Date.now()): HexMoment {
  const score = averageScore(scores);
  return { at, score, rank: rankOf(score), scores: { ...scores } };
}

export function loadHexState(memberId: string): HexState | null {
  const state = loadAll()[memberId];
  if (!state || !state.start || !state.target) return null;
  return {
    start: { ...state.start, scores: cleanScores(state.start.scores, ZERO_HEX) },
    target: cleanScores(state.target, DEFAULT_TARGET),
    history: Array.isArray(state.history) ? state.history : [],
  };
}

/** Crée l'état si besoin (membres déjà inscrits avant l'hexagone) : départ = hexagone actuel. */
export function ensureHexState(memberId: string, currentScores: HexScores): HexState {
  const existing = loadHexState(memberId);
  if (existing) return existing;
  const all = loadAll();
  const state: HexState = {
    start: momentOf(currentScores),
    target: { ...DEFAULT_TARGET },
    history: [{ week: isoWeekKey(new Date()), at: Date.now(), scores: { ...currentScores } }],
  };
  all[memberId] = state;
  saveAll(all);
  return state;
}

/** Enregistre le départ et la cible à la fin de l'onboarding. */
export function initHexState(memberId: string, startScores: HexScores, target: HexScores, at = Date.now()): HexState {
  const all = loadAll();
  const cleanStart = cleanScores(startScores, ZERO_HEX);
  const state: HexState = {
    start: momentOf(cleanStart, at),
    target: cleanScores(target, DEFAULT_TARGET),
    history: [{ week: isoWeekKey(new Date(at)), at, scores: cleanStart }],
  };
  all[memberId] = state;
  saveAll(all);
  return state;
}

export function saveHexTarget(memberId: string, target: HexScores): void {
  const all = loadAll();
  const existing = all[memberId];
  if (!existing) return;
  all[memberId] = { ...existing, target: cleanScores(target, DEFAULT_TARGET) };
  saveAll(all);
}

/** Note l'hexagone de la semaine en cours (une seule fois par semaine, sans écraser si rien n'a changé). */
export function recordHexWeek(memberId: string, scores: HexScores, now = new Date()): void {
  const clean = cleanScores(scores, ZERO_HEX);
  const all = loadAll();
  const state = loadHexState(memberId);
  const week = isoWeekKey(now);
  if (!state) {
    all[memberId] = {
      start: momentOf(clean, now.getTime()),
      target: { ...DEFAULT_TARGET },
      history: [{ week, at: now.getTime(), scores: clean }],
    };
    saveAll(all);
    return;
  }
  const existing = state.history.find((h) => h.week === week);
  if (existing && HEX_AXES.every((axis) => existing.scores[axis.key] === clean[axis.key])) return;
  const history = [...state.history.filter((h) => h.week !== week), { week, at: now.getTime(), scores: clean }]
    .sort((a, b) => a.week.localeCompare(b.week))
    .slice(-12);
  all[memberId] = { ...state, history };
  saveAll(all);
}
