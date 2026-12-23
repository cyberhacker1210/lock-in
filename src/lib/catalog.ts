import type { GoalDomain, GoalPeriod } from '../types';

/** Sports proposés pour les séances. */
export const SPORT_TYPES = ['Musculation', 'Course à pied', 'Vélo', 'Foot', 'Basket', 'Natation', 'Yoga', 'Randonnée', 'Marche'];

export const GOAL_DOMAINS: Record<GoalDomain, { label: string }> = {
  study: { label: 'Étude' },
  sport: { label: 'Sport' },
  group: { label: 'Ensemble' },
};

export const GOAL_DOMAIN_ORDER: GoalDomain[] = ['study', 'sport', 'group'];

/** Classe CSS de couleur d'un domaine (`.group` est déjà pris par la page Groupe). */
export function domainClass(domain: GoalDomain): string {
  return domain === 'group' ? 'domain-group' : domain;
}

export type GoalPreset = { domain: GoalDomain; title: string; target: number; unit: string; period: GoalPeriod };

/** Idées d'objectifs récurrents prêtes à l'emploi, par domaine. */
export const GOAL_PRESETS: GoalPreset[] = [
  { domain: 'study', title: 'Lire 6 livres', target: 6, unit: 'livres', period: '2months' },
  { domain: 'study', title: 'Réviser 30 heures', target: 30, unit: 'heures', period: 'month' },
  { domain: 'study', title: 'Faire 20 sessions de révision', target: 20, unit: 'sessions', period: 'month' },
  { domain: 'sport', title: 'Faire 10 séances de sport', target: 10, unit: 'séances', period: '2weeks' },
  { domain: 'sport', title: 'Courir 50 km', target: 50, unit: 'km', period: 'month' },
  { domain: 'sport', title: 'Faire 5 sorties vélo', target: 5, unit: 'sorties', period: 'month' },
  { domain: 'group', title: 'Aller au CDI ensemble 8 fois', target: 8, unit: 'séances', period: 'month' },
  { domain: 'group', title: 'Courir ensemble 6 fois', target: 6, unit: 'séances', period: 'month' },
  { domain: 'group', title: 'Faire 3 séances de sport ensemble', target: 3, unit: 'séances', period: '2weeks' },
];
