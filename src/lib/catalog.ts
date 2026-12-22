import type { GoalDomain, GoalPeriod } from '../types';

/** Sports proposés pour les séances. */
export const SPORT_TYPES = ['Musculation', 'Course à pied', 'Vélo', 'Foot', 'Basket', 'Natation', 'Yoga', 'Randonnée', 'Marche'];

export const GOAL_DOMAINS: Record<GoalDomain, { label: string; hint: string }> = {
  study: { label: 'Étude', hint: 'Révisions, lectures, CDI…' },
  sport: { label: 'Sport', hint: 'Séances, course, vélo…' },
  group: { label: 'Ensemble', hint: 'À faire tous ensemble' },
};

export const GOAL_DOMAIN_ORDER: GoalDomain[] = ['study', 'sport', 'group'];

/** Classe CSS de couleur d'un domaine (`.group` est déjà pris par la page Groupe). */
export function domainClass(domain: GoalDomain): string {
  return domain === 'group' ? 'domain-group' : domain;
}

export type GoalPreset = { domain: GoalDomain; title: string; target: number; unit: string; period: GoalPeriod; hint: string };

/** Idées d'objectifs récurrents prêtes à l'emploi, par domaine. */
export const GOAL_PRESETS: GoalPreset[] = [
  { domain: 'study', title: 'Lire 6 livres', target: 6, unit: 'livres', period: '2months', hint: 'Tous les 2 mois' },
  { domain: 'study', title: 'Réviser 30 heures', target: 30, unit: 'heures', period: 'month', hint: 'Chaque mois' },
  { domain: 'study', title: 'Faire 20 sessions de révision', target: 20, unit: 'sessions', period: 'month', hint: 'Chaque mois' },
  { domain: 'sport', title: 'Faire 10 séances de sport', target: 10, unit: 'séances', period: '2weeks', hint: 'Toutes les 2 semaines' },
  { domain: 'sport', title: 'Courir 50 km', target: 50, unit: 'km', period: 'month', hint: 'Chaque mois' },
  { domain: 'sport', title: 'Faire 5 sorties vélo', target: 5, unit: 'sorties', period: 'month', hint: 'Chaque mois' },
  { domain: 'group', title: 'Aller au CDI ensemble 8 fois', target: 8, unit: 'séances', period: 'month', hint: 'Chaque mois, tous les 3' },
  { domain: 'group', title: 'Courir ensemble 6 fois', target: 6, unit: 'séances', period: 'month', hint: 'Chaque mois, tous les 3' },
  { domain: 'group', title: 'Faire 3 séances de sport ensemble', target: 3, unit: 'séances', period: '2weeks', hint: 'Toutes les 2 semaines, tous les 3' },
];

export const STUDY_RHYTHMS = [
  { value: '<30', label: 'Moins de 30 min' },
  { value: '30-60', label: '30 min – 1 h' },
  { value: '60-120', label: '1 – 2 h' },
  { value: '120+', label: 'Plus de 2 h' },
];

export const SPORT_RHYTHMS = [
  { value: '0', label: '0 fois' },
  { value: '1-2', label: '1 à 2 fois' },
  { value: '3-4', label: '3 à 4 fois' },
  { value: '5+', label: '5 fois et plus' },
];
