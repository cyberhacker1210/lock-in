import { DEFAULT_TARGET, ZERO_HEX, cleanScores, type HexScores } from './hex';
import type { Goal, Session } from '../types';

/** Brouillon d'onboarding : permet de reprendre après un rechargement de la page. */
const KEY = 'lockin_onboarding_v1';

export type OnboardingStep = 'baseline' | 'hex' | 'goals' | 'commit';
export type JoinGoal = { goal: Goal; progress: number };

export type OnboardingDraft = {
  step: OnboardingStep;
  flow: 'create' | 'join';
  session: Session;
  studyPerDay: string;
  sportPerWeek: string;
  mySports: string[];
  /** Hexagone actuel du membre (non vide si un membre existant se reconnecte). */
  hexCurrent: HexScores;
  targetScores: HexScores;
  presetTitles: string[];
  joinGoals: JoinGoal[];
  alreadyCommitted: string[];
  commitIds: string[];
};

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function hasOnboardingDraft(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

export function loadOnboardingDraft(): OnboardingDraft | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<OnboardingDraft>;
    const steps: OnboardingStep[] = ['baseline', 'hex', 'goals', 'commit'];
    if (!value.session || !value.step || !steps.includes(value.step)) return null;
    if (value.flow !== 'create' && value.flow !== 'join') return null;
    return {
      step: value.step,
      flow: value.flow,
      session: value.session,
      studyPerDay: typeof value.studyPerDay === 'string' ? value.studyPerDay : '',
      sportPerWeek: typeof value.sportPerWeek === 'string' ? value.sportPerWeek : '',
      mySports: strings(value.mySports),
      hexCurrent: cleanScores(value.hexCurrent, ZERO_HEX),
      targetScores: cleanScores(value.targetScores, DEFAULT_TARGET),
      presetTitles: strings(value.presetTitles),
      joinGoals: Array.isArray(value.joinGoals) ? value.joinGoals : [],
      alreadyCommitted: strings(value.alreadyCommitted),
      commitIds: strings(value.commitIds),
    };
  } catch {
    return null;
  }
}

export function saveOnboardingDraft(draft: OnboardingDraft): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // stockage indisponible : l'onboarding marche sans reprise
  }
}

export function clearOnboardingDraft(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // rien à faire
  }
}
