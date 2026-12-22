export type Pillar = 'study' | 'sport' | 'goals';
export type LockPillar = 'study' | 'sport';
export type Activity = 'run' | 'bike' | 'walk' | 'hike';

export type Group = {
  id: string;
  code: string;
  name: string;
  created_at: string;
};

export type Member = {
  id: string;
  group_id: string;
  name: string;
  emoji: string;
  created_at: string;
};

export type CheckinKind = 'timer' | 'session' | 'gps';

export type CheckinDetail = {
  activity?: Activity;
  /** Sport précis (sport) : Course à pied, Vélo, Musculation… */
  topic?: string;
};

export type Checkin = {
  id: string;
  group_id: string;
  member_id: string;
  pillar: LockPillar;
  kind: CheckinKind;
  label: string;
  minutes: number | null;
  km: number | null;
  points: number;
  detail: CheckinDetail | null;
  created_at: string;
};

export type GoalDomain = 'study' | 'sport' | 'group';
/** 'group' = objectif du groupe, 'personal' = objectif perso d'un seul membre. */
export type GoalScope = 'group' | 'personal';
/** Rythme d'un objectif : il revient à chaque période (semaine, 2 semaines, mois, 2 mois). */
export type GoalPeriod = 'week' | '2weeks' | 'month' | '2months';

export type Goal = {
  id: string;
  group_id: string;
  title: string;
  target: number;
  unit: string;
  domain: GoalDomain;
  /** Date locale au format YYYY-MM-DD. Conservée pour les objectifs sans rythme. */
  deadline: string;
  /** Rythme : l'objectif revient à chaque période et la progression repart à zéro. Absent sur les anciennes données. */
  period?: GoalPeriod | null;
  /** Absent sur les anciennes données locales : traité comme 'group'. */
  scope?: GoalScope;
  /** Propriétaire d'un objectif perso (null pour un objectif de groupe). */
  member_id?: string | null;
  created_by: string;
  created_at: string;
};

/** Un membre s'engage sur un objectif du groupe. */
export type GoalCommitment = {
  id: string;
  group_id: string;
  goal_id: string;
  member_id: string;
  created_at: string;
};

export type GoalContribution = {
  id: string;
  group_id: string;
  goal_id: string;
  member_id: string;
  amount: number;
  note: string | null;
  points: number;
  created_at: string;
};

export type Meetup = {
  id: string;
  group_id: string;
  member_id: string;
  title: string;
  starts_at: string;
  /** Objectif « Ensemble » que la séance fait avancer quand elle est faite. */
  goal_id: string | null;
  /** Date à laquelle la séance a été marquée faite (et comptée). */
  done_at: string | null;
  created_at: string;
};

export type MeetupVote = {
  id: string;
  group_id: string;
  meetup_id: string;
  member_id: string;
  answer: 'yes' | 'no';
};

export type Session = {
  group: Group;
  member: Member;
};

export type NewCheckin = {
  group_id: string;
  member_id: string;
  pillar: LockPillar;
  kind: CheckinKind;
  label: string;
  minutes?: number | null;
  km?: number | null;
  points: number;
  detail?: CheckinDetail | null;
};

export type NewGoal = {
  group_id: string;
  title: string;
  target: number;
  unit: string;
  domain: GoalDomain;
  deadline: string;
  period?: GoalPeriod | null;
  scope?: GoalScope;
  member_id?: string | null;
  created_by: string;
};

export type NewContribution = {
  group_id: string;
  goal_id: string;
  member_id: string;
  amount: number;
  note?: string | null;
  points: number;
};

/** Ligne du classement des groupes : points de la semaine en cours et de la semaine précédente, général et par catégorie. */
export type GroupStanding = {
  group_id: string;
  name: string;
  points: number;
  prev_points: number;
  members: number;
  study_points: number;
  prev_study_points: number;
  sport_points: number;
  prev_sport_points: number;
};

/** Modification d'un objectif par son propriétaire (objectif perso) ou son auteur (objectif du groupe). */
export type GoalPatch = {
  title: string;
  target: number;
  unit: string;
  period: GoalPeriod;
  deadline: string;
};

/** Ce que le téléphone garde pour retrouver un profil sur un autre appareil (code de secours). */
export type MemberPatch = {
  name: string;
  emoji: string;
};
