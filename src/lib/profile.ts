import { SPORT_TYPES } from './catalog';

/** Point de départ déclaré pendant l'onboarding (stocké sur ce téléphone). */
export type Profile = {
  /** Sports choisis. */
  sports: string[];
  /** Temps de révision par jour : '<30' | '30-60' | '60-120' | '120+' | ''. */
  studyPerDay: string;
  /** Séances de sport par semaine : '0' | '1-2' | '3-4' | '5+' | ''. */
  sportPerWeek: string;
};

const PROFILE_KEY = 'lockin_profile_v1';

const EMPTY: Profile = { sports: [], studyPerDay: '', sportPerWeek: '' };

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...EMPTY };
    const value = JSON.parse(raw) as Partial<Profile>;
    return {
      sports: Array.isArray(value.sports) ? value.sports.filter((item): item is string => typeof item === 'string') : [],
      studyPerDay: typeof value.studyPerDay === 'string' ? value.studyPerDay : '',
      sportPerWeek: typeof value.sportPerWeek === 'string' ? value.sportPerWeek : '',
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // stockage indisponible : le profil reste optionnel
  }
}

/** Mes sports en premier, puis le reste de la liste. */
export function sportsFor(profile: Profile): string[] {
  return Array.from(new Set([...profile.sports, ...SPORT_TYPES]));
}
