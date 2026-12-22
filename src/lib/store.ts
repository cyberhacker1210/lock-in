import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  dateKey,
  goalPoints,
  goalPeriodProgress,
  goalSummary,
  inferGoalPeriod,
  isPersonalGoal,
  startOfWeek,
} from './logic';
import type {
  Checkin,
  CheckinDetail,
  CheckinKind,
  Goal,
  GoalCommitment,
  GoalContribution,
  GoalPatch,
  Group,
  GroupStanding,
  Member,
  MemberPatch,
  Meetup,
  MeetupVote,
  NewCheckin,
  NewContribution,
  NewGoal,
  Session,
} from '../types';

export type GroupData = {
  members: Member[];
  checkins: Checkin[];
  goals: Goal[];
  contributions: GoalContribution[];
  commitments: GoalCommitment[];
  meetups: Meetup[];
  votes: MeetupVote[];
};

export type RestoreResult = {
  session: Session | null;
  /** Vrai si la base n'a pas pu être jointe (hors ligne) : la session n'a pas pu être vérifiée. */
  offline?: boolean;
  /** Vrai si la session existe mais que le profil a disparu (membre retiré, groupe supprimé). */
  profileMissing?: boolean;
};

export type NotifyState = {
  enabled: boolean;
  reminderHour: number;
  tzOffsetMin: number;
};

export type PushSubscriptionInput = {
  memberId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  tzOffsetMin: number;
};

export interface Store {
  mode: 'local' | 'supabase';
  restore(): Promise<RestoreResult>;
  createGroup(input: { groupName: string; name: string; emoji: string }): Promise<Session>;
  joinGroup(input: { code: string; name: string; emoji: string }): Promise<Session>;
  leave(memberId: string): Promise<void>;
  /** Supprime le profil et le compte de connexion (e-mail libéré pour un nouveau compte). */
  deleteAccount(): Promise<void>;
  fetchAll(groupId: string): Promise<GroupData>;
  addCheckin(input: NewCheckin): Promise<void>;
  addGoal(input: NewGoal): Promise<void>;
  /** Crée plusieurs objectifs d'un coup (onboarding). */
  addGoals(inputs: NewGoal[]): Promise<void>;
  /** Supprime un objectif perso (son propriétaire) ou retire une proposition de groupe (son auteur). */
  deleteGoal(goalId: string, memberId: string): Promise<void>;
  toggleCommitment(goalId: string, memberId: string): Promise<void>;
  addContribution(input: NewContribution): Promise<void>;
  addMeetup(input: { group_id: string; member_id: string; title: string; starts_at: string; goal_id?: string | null }): Promise<void>;
  /** Marque une séance ensemble comme faite et la compte pour son objectif lié. */
  completeMeetup(meetupId: string, memberId: string): Promise<void>;
  setMeetupVote(groupId: string, meetupId: string, memberId: string, answer: 'yes' | 'no'): Promise<void>;
  /** Classement des groupes : points de la semaine en cours et de la précédente. */
  leaderboard(): Promise<GroupStanding[]>;
  /** Code de secours du profil (créé à la première demande) pour retrouver son compte ailleurs. */
  getRecoveryCode(memberId: string): Promise<string>;
  /** Retrouve un profil à partir de son code de secours (nouveau téléphone). */
  recover(code: string): Promise<Session>;
  /** Adresse e-mail de connexion du compte (null si aucune). */
  myLoginEmail(): Promise<string | null>;
  /** Active ou modifie la connexion par e-mail + mot de passe (même profil). */
  setLoginEmail(email: string, password: string): Promise<string>;
  /** Crée le compte e-mail + mot de passe avant l'onboarding (aucun membre requis). */
  createAccount(email: string, password: string): Promise<string>;
  /** Connexion sur un autre téléphone avec l'e-mail et le mot de passe du profil. */
  signInWithPassword(email: string, password: string): Promise<Session>;
  /** Enregistre les réglages de notifications pour les envois app fermée. */
  updateNotifyState(memberId: string, state: NotifyState): Promise<void>;
  /** Enregistre ou met à jour l'abonnement push de cet appareil. */
  savePushSubscription(input: PushSubscriptionInput): Promise<void>;
  /** Retire l'abonnement push de cet appareil. */
  deletePushSubscription(endpoint: string): Promise<void>;
  /** Modifie le pseudo et l'emoji du membre connecté. */
  updateMember(memberId: string, patch: MemberPatch): Promise<Member>;
  /** Renomme le groupe. */
  renameGroup(groupId: string, name: string): Promise<Group>;
  /** Retire un autre membre du groupe. */
  removeMember(memberId: string): Promise<void>;
  /** Supprime le groupe et tout son contenu. */
  deleteGroup(groupId: string): Promise<void>;
  /** Modifie un objectif (titre, cible, unité, rythme) : son auteur ou son propriétaire seulement. */
  updateGoal(goalId: string, memberId: string, patch: GoalPatch): Promise<void>;
  subscribe(groupId: string, onChange: () => void): () => void;
}

/* ---------- outils ---------- */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MEMBER_KEY = 'lockin_member_id_v1';

function randomCode(length = 5): string {
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  let out = '';
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[values[i] % CODE_ALPHABET.length];
  return out;
}

function uid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/* ---------- mode local (démo sur ce téléphone) ---------- */

const LOCAL_STATE_KEY = 'lockin_local_state_v4';
const LOCAL_SESSION_KEY = 'lockin_local_session_v1';
export const LOCAL_DEMO_CODE = 'DEMO1';

type LocalState = {
  groups: Group[];
  members: Member[];
  checkins: Checkin[];
  goals: Goal[];
  contributions: GoalContribution[];
  commitments: GoalCommitment[];
  meetups: Meetup[];
  votes: MeetupVote[];
  /** Codes de secours des membres (mode local uniquement). */
  recoveries: Record<string, string>;
};

/** Remplit un groupe avec l'activité de deux membres d'exemple (Max et Yanis) pour la démo locale. */
function addSampleActivity(state: LocalState, group: Group, max: Member, yanis: Member, withGoals: boolean): void {
  const groupId = group.id;
  const now = Date.now();
  const past = (daysAgo: number, hour: number, minute = 0): string => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  const recent = (hoursAgo: number): string => new Date(now - hoursAgo * 3600000).toISOString();
  const addDays = (days: number): Date => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d;
  };

  const addCheckin = (
    member: Member,
    createdAt: string,
    pillar: 'study' | 'sport',
    kind: CheckinKind,
    label: string,
    minutes: number | null,
    km: number | null,
    points: number,
    detail: CheckinDetail | null = null,
  ): void => {
    state.checkins.push({ id: uid(), group_id: groupId, member_id: member.id, pillar, kind, label, minutes, km, points, detail, created_at: createdAt });
  };

  // Max
  addCheckin(max, past(5, 18, 30), 'sport', 'session', 'Séance · Musculation', 45, null, 30, { topic: 'Musculation' });
  addCheckin(max, past(4, 20, 0), 'study', 'timer', 'Révision', 25, null, 25);
  addCheckin(max, past(3, 18, 10), 'sport', 'gps', 'Course à pied', 27, 4.8, 49, {
    activity: 'run',
    topic: 'Course à pied',
  });
  addCheckin(max, past(2, 20, 0), 'study', 'timer', 'Révision', 25, null, 25);
  addCheckin(max, past(1, 20, 15), 'study', 'timer', 'Révision', 50, null, 50);
  addCheckin(max, recent(4), 'study', 'timer', 'Révision', 25, null, 25);

  // Yanis
  addCheckin(yanis, past(5, 19, 0), 'study', 'timer', 'Révision', 50, null, 50);
  addCheckin(yanis, past(4, 17, 30), 'sport', 'session', 'Séance · Foot', 60, null, 30, { topic: 'Foot' });
  addCheckin(yanis, past(2, 19, 0), 'study', 'timer', 'Révision', 25, null, 25);
  addCheckin(yanis, past(1, 9, 0), 'sport', 'gps', 'Course à pied', 33, 6.3, 58, {
    activity: 'run',
    topic: 'Course à pied',
  });
  addCheckin(yanis, recent(1), 'sport', 'gps', 'Vélo', 32, 12.4, 94, {
    activity: 'bike',
    topic: 'Vélo',
  });
  addCheckin(yanis, recent(2.5), 'study', 'timer', 'Révision', 25, null, 25);

  if (withGoals) {
    state.goals.push(
      { id: 'demo-g1', group_id: groupId, title: 'Lire 3 livres', target: 3, unit: 'livres', domain: 'study', period: 'month', deadline: dateKey(addDays(30)), created_by: max.id, created_at: past(5, 12, 0) },
      { id: 'demo-g2', group_id: groupId, title: 'Faire 3 séances de sport', target: 3, unit: 'séances', domain: 'sport', period: 'week', deadline: dateKey(addDays(7)), created_by: yanis.id, created_at: past(7, 12, 0) },
      { id: 'demo-g3', group_id: groupId, title: 'Voir 2 films ensemble', target: 2, unit: 'films', domain: 'group', period: 'month', deadline: dateKey(addDays(30)), created_by: max.id, created_at: past(6, 12, 0) },
      { id: 'demo-g4', group_id: groupId, title: 'Courir ensemble 2 fois', target: 2, unit: 'séances', domain: 'group', period: 'month', deadline: dateKey(addDays(30)), created_by: max.id, created_at: past(5, 13, 0) },
    );
    for (const goal of state.goals.filter((g) => g.group_id === groupId)) {
      state.commitments.push(
        { id: uid(), group_id: groupId, goal_id: goal.id, member_id: max.id, created_at: goal.created_at },
        { id: uid(), group_id: groupId, goal_id: goal.id, member_id: yanis.id, created_at: goal.created_at },
      );
    }
    const addContribution = (goalId: string, member: Member, amount: number, createdAt: string, note: string | null = null) => {
      const goal = state.goals.find((g) => g.id === goalId);
      if (!goal) return;
      // Les points se calculent sur la période de la part : chaque période peut rapporter jusqu'à 60 pts.
      const summary = goalSummary(goal, state.contributions, new Date(createdAt));
      state.contributions.push({
        id: uid(),
        group_id: groupId,
        goal_id: goalId,
        member_id: member.id,
        amount,
        note,
        points: goalPoints(amount, summary.target, summary.progress),
        created_at: createdAt,
      });
    };
    addContribution('demo-g1', max, 1, past(4, 21, 0), 'Fini hier soir');
    addContribution('demo-g1', max, 1, past(2, 21, 30));
    addContribution('demo-g1', yanis, 1, past(1, 21, 0), 'Pas mal du tout');
    addContribution('demo-g2', max, 2, past(6, 19, 0));
    addContribution('demo-g2', yanis, 2, past(2, 22, 0));
    addContribution('demo-g2', yanis, 1, recent(2.2));
    addContribution('demo-g3', max, 1, past(6, 15, 0));
    addContribution('demo-g3', yanis, 1, past(6, 16, 0));
    addContribution('demo-g4', max, 1, past(2, 18, 30), 'Première sortie à deux');
  }

  // Séance ensemble de demain
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(10, 0, 0, 0);
  const meetupId = uid();
  state.meetups.push({
    id: meetupId,
    group_id: groupId,
    member_id: max.id,
    title: 'Course au parc',
    starts_at: tomorrow.toISOString(),
    goal_id: withGoals ? 'demo-g4' : null,
    done_at: null,
    created_at: new Date(now).toISOString(),
  });
  state.votes.push(
    { id: uid(), group_id: groupId, meetup_id: meetupId, member_id: max.id, answer: 'yes' },
    { id: uid(), group_id: groupId, meetup_id: meetupId, member_id: yanis.id, answer: 'yes' },
  );
}

function seedState(): LocalState {
  const now = Date.now();
  const groupId = 'demo-group';
  const group: Group = { id: groupId, code: LOCAL_DEMO_CODE, name: 'Les 3 lockés', created_at: new Date(now - 7 * 86400000).toISOString() };
  const max: Member = { id: 'demo-max', group_id: groupId, name: 'Max', emoji: '🐺', created_at: new Date(now - 7 * 86400000).toISOString() };
  const yanis: Member = { id: 'demo-yanis', group_id: groupId, name: 'Yanis', emoji: '🚀', created_at: new Date(now - 7 * 86400000).toISOString() };
  const state: LocalState = {
    groups: [group],
    members: [max, yanis],
    checkins: [],
    goals: [],
    contributions: [],
    commitments: [],
    meetups: [],
    votes: [],
    recoveries: {},
  };
  addSampleActivity(state, group, max, yanis, true);
  return state;
}

function loadLocalState(): LocalState {
  try {
    const raw = localStorage.getItem(LOCAL_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalState>;
      const keys: (keyof LocalState)[] = ['groups', 'members', 'checkins', 'goals', 'contributions', 'commitments', 'meetups', 'votes'];
      if (keys.every((key) => Array.isArray(parsed[key]))) {
        // On ne garde que les clés utiles : les anciennes données (kudos, commentaires) sont abandonnées.
        return {
          groups: parsed.groups as Group[],
          members: parsed.members as Member[],
          checkins: parsed.checkins as Checkin[],
          // Anciens objectifs sans rythme : on déduit leur période de leur durée (1 semaine, 1 mois…).
          goals: (parsed.goals as Goal[]).map((goal) => (goal.period ? goal : { ...goal, period: inferGoalPeriod(goal) })),
          contributions: parsed.contributions as GoalContribution[],
          commitments: parsed.commitments as GoalCommitment[],
          meetups: parsed.meetups as Meetup[],
          votes: parsed.votes as MeetupVote[],
          recoveries: (parsed.recoveries && typeof parsed.recoveries === 'object' ? parsed.recoveries : {}) as Record<string, string>,
        };
      }
    }
  } catch {
    // état illisible : on repart du jeu de démo
  }
  const seeded = seedState();
  localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(seeded));
  return seeded;
}

function saveLocalState(state: LocalState): void {
  localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(state));
}

function addLocalGoals(state: LocalState, inputs: NewGoal[]): void {
  const nowIso = new Date().toISOString();
  for (const input of inputs) {
    const scope = input.scope ?? 'group';
    const goal: Goal = {
      ...input,
      period: input.period ?? 'month',
      scope,
      member_id: scope === 'personal' ? (input.member_id ?? input.created_by) : null,
      id: uid(),
      created_at: nowIso,
    };
    state.goals.push(goal);
    if (scope === 'personal') continue;
    // Chacun dit oui de son côté : le créateur est le premier partant, les autres valident dans l'app.
    state.commitments.push({ id: uid(), group_id: goal.group_id, goal_id: goal.id, member_id: goal.created_by, created_at: nowIso });
  }
}

/** Retire un membre et tout ce qui lui appartient (départ ou retrait par un pote). */
function removeLocalMember(state: LocalState, memberId: string): void {
  const myMeetups = new Set(state.meetups.filter((m) => m.member_id === memberId).map((m) => m.id));
  // Les objectifs perso du partant disparaissent avec lui.
  const myGoals = new Set(state.goals.filter((g) => isPersonalGoal(g) && g.member_id === memberId).map((g) => g.id));
  state.goals = state.goals.filter((g) => !myGoals.has(g.id));
  state.members = state.members.filter((m) => m.id !== memberId);
  state.checkins = state.checkins.filter((c) => c.member_id !== memberId);
  state.contributions = state.contributions.filter((c) => c.member_id !== memberId && !myGoals.has(c.goal_id));
  state.commitments = state.commitments.filter((c) => c.member_id !== memberId && !myGoals.has(c.goal_id));
  state.meetups = state.meetups.filter((m) => m.member_id !== memberId);
  state.votes = state.votes.filter((v) => v.member_id !== memberId && !myMeetups.has(v.meetup_id));
  delete state.recoveries[memberId];
}

function createLocalStore(): Store {
  const bus = new EventTarget();
  const notify = () => bus.dispatchEvent(new Event('change'));

  const saveSession = (session: Session | null) => {
    if (session) localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify({ memberId: session.member.id, groupId: session.group.id }));
    else localStorage.removeItem(LOCAL_SESSION_KEY);
  };

  return {
    mode: 'local',

    async restore() {
      try {
        const raw = localStorage.getItem(LOCAL_SESSION_KEY);
        if (!raw) return { session: null };
        const saved = JSON.parse(raw) as { memberId: string; groupId: string };
        const state = loadLocalState();
        const member = state.members.find((m) => m.id === saved.memberId);
        const group = state.groups.find((g) => g.id === saved.groupId);
        if (!member || !group) return { session: null, profileMissing: true };
        return { session: { group, member } };
      } catch {
        return { session: null };
      }
    },

    async createGroup({ groupName, name, emoji }) {
      const state = loadLocalState();
      let code = '';
      do {
        code = randomCode();
      } while (state.groups.some((g) => g.code === code) || code === LOCAL_DEMO_CODE);
      const group: Group = { id: uid(), code, name: groupName.trim(), created_at: new Date().toISOString() };
      const member: Member = { id: uid(), group_id: group.id, name: name.trim(), emoji, created_at: new Date().toISOString() };
      state.groups.push(group);
      state.members.push(member);
      // Profils d'exemple (mode démo local) pour voir le fil, le classement et les records vivants.
      const nowIso = new Date().toISOString();
      const max: Member = { id: uid(), group_id: group.id, name: 'Max', emoji: '🐺', created_at: nowIso };
      const yanis: Member = { id: uid(), group_id: group.id, name: 'Yanis', emoji: '🚀', created_at: nowIso };
      state.members.push(max, yanis);
      addSampleActivity(state, group, max, yanis, false);
      saveLocalState(state);
      const session = { group, member };
      saveSession(session);
      notify();
      return session;
    },

    async joinGroup({ code, name, emoji }) {
      const state = loadLocalState();
      const clean = code.trim().toUpperCase();
      const group = state.groups.find((g) => g.code === clean);
      if (!group) throw new Error('Code introuvable. Vérifie le code du groupe.');
      const cleanName = name.trim();

      // Un téléphone = un seul profil par groupe : si ce pseudo existe déjà dans le groupe, on le retrouve.
      const existing = state.members.find(
        (m) => m.group_id === group.id && m.name.trim().toLowerCase() === cleanName.toLowerCase(),
      );
      let member: Member;
      if (existing) {
        existing.name = cleanName;
        existing.emoji = emoji;
        member = existing;
      } else {
        member = { id: uid(), group_id: group.id, name: cleanName, emoji, created_at: new Date().toISOString() };
        state.members.push(member);
      }
      saveLocalState(state);
      const session = { group, member };
      saveSession(session);
      notify();
      return session;
    },

    async leave(memberId) {
      const state = loadLocalState();
      removeLocalMember(state, memberId);
      saveLocalState(state);
      saveSession(null);
      notify();
    },

    async deleteAccount() {
      // mode local : le profil est déjà retiré par leave(), rien d'autre à supprimer.
      saveSession(null);
      notify();
    },

    async leaderboard() {
      const state = loadLocalState();
      const now = new Date();
      const start = startOfWeek(now).getTime();
      const prevStart = start - 7 * 24 * 60 * 60 * 1000;
      const rows: GroupStanding[] = state.groups.map((group) => {
        const ids = state.members.filter((m) => m.group_id === group.id).map((m) => m.id);
        const inRange = (iso: string, from: number, to: number) => {
          const t = new Date(iso).getTime();
          return t >= from && t < to;
        };
        const checkinSum = (from: number, to: number, pillar?: 'study' | 'sport') =>
          state.checkins
            .filter((c) => ids.includes(c.member_id) && inRange(c.created_at, from, to) && (!pillar || c.pillar === pillar))
            .reduce((sum, c) => sum + c.points, 0);
        const goalSum = (from: number, to: number) =>
          state.contributions
            .filter((c) => ids.includes(c.member_id) && inRange(c.created_at, from, to))
            .reduce((sum, c) => sum + c.points, 0);
        return {
          group_id: group.id,
          name: group.name,
          points: checkinSum(start, Infinity) + goalSum(start, Infinity),
          prev_points: checkinSum(prevStart, start) + goalSum(prevStart, start),
          members: ids.length,
          study_points: checkinSum(start, Infinity, 'study'),
          prev_study_points: checkinSum(prevStart, start, 'study'),
          sport_points: checkinSum(start, Infinity, 'sport'),
          prev_sport_points: checkinSum(prevStart, start, 'sport'),
        };
      });
      return rows
        .filter((row) => row.members > 0)
        .sort((a, b) => b.points - a.points || b.prev_points - a.prev_points);
    },

    async getRecoveryCode(memberId) {
      const state = loadLocalState();
      if (!state.members.some((m) => m.id === memberId)) throw new Error('Profil introuvable.');
      const existing = state.recoveries[memberId];
      if (existing) return existing;
      let code = '';
      do {
        code = randomCode(10);
      } while (Object.values(state.recoveries).includes(code));
      state.recoveries[memberId] = code;
      saveLocalState(state);
      return code;
    },

    async recover(code) {
      const state = loadLocalState();
      const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const entry = Object.entries(state.recoveries).find(([, value]) => value === clean);
      if (!entry) throw new Error('Code de secours introuvable. Vérifie les lettres et les chiffres.');
      const member = state.members.find((m) => m.id === entry[0]);
      const group = member ? state.groups.find((g) => g.id === member.group_id) : undefined;
      if (!member || !group) throw new Error('Code de secours introuvable. Vérifie les lettres et les chiffres.');
      const session = { group, member };
      saveSession(session);
      notify();
      return session;
    },

    async myLoginEmail() {
      return null;
    },

    async setLoginEmail() {
      throw new Error('La connexion par e-mail n’est pas disponible en mode local.');
    },

    async createAccount(email) {
      // mode local : pas de vrai compte, on continue simplement l'onboarding
      return email.trim().toLowerCase();
    },

    async signInWithPassword() {
      throw new Error('La connexion par e-mail n’est pas disponible en mode local.');
    },

    async updateNotifyState() {
      // mode local : les notifications app fermée n'existent pas
    },

    async savePushSubscription() {
      // mode local : pas d'abonnement push
    },

    async deletePushSubscription() {
      // mode local : pas d'abonnement push
    },

    async updateMember(memberId, patch) {
      const state = loadLocalState();
      const member = state.members.find((m) => m.id === memberId);
      if (!member) throw new Error('Profil introuvable.');
      member.name = patch.name.trim();
      member.emoji = patch.emoji;
      saveLocalState(state);
      notify();
      return member;
    },

    async renameGroup(groupId, name) {
      const state = loadLocalState();
      const group = state.groups.find((g) => g.id === groupId);
      if (!group) throw new Error('Groupe introuvable.');
      group.name = name.trim();
      saveLocalState(state);
      notify();
      return group;
    },

    async removeMember(memberId) {
      const state = loadLocalState();
      const target = state.members.find((m) => m.id === memberId);
      if (!target) throw new Error('Membre introuvable.');
      const sameGroup = state.members.filter((m) => m.group_id === target.group_id).sort((a, b) => a.created_at.localeCompare(b.created_at));
      if (sameGroup[0]?.id === memberId) throw new Error('Le créateur du groupe ne peut pas être retiré.');
      removeLocalMember(state, memberId);
      saveLocalState(state);
      notify();
    },

    async deleteGroup(groupId) {
      const state = loadLocalState();
      const goalIds = new Set(state.goals.filter((g) => g.group_id === groupId).map((g) => g.id));
      state.groups = state.groups.filter((g) => g.id !== groupId);
      state.members = state.members.filter((m) => m.group_id !== groupId);
      state.checkins = state.checkins.filter((c) => c.group_id !== groupId);
      state.goals = state.goals.filter((g) => g.group_id !== groupId);
      state.contributions = state.contributions.filter((c) => c.group_id !== groupId && !goalIds.has(c.goal_id));
      state.commitments = state.commitments.filter((c) => c.group_id !== groupId && !goalIds.has(c.goal_id));
      state.meetups = state.meetups.filter((m) => m.group_id !== groupId);
      state.votes = state.votes.filter((v) => v.group_id !== groupId);
      saveLocalState(state);
      saveSession(null);
      notify();
    },

    async updateGoal(goalId, memberId, patch) {
      const state = loadLocalState();
      const goal = state.goals.find((g) => g.id === goalId);
      if (!goal) throw new Error('Objectif introuvable.');
      const owner = isPersonalGoal(goal) ? goal.member_id : goal.created_by;
      if (owner !== memberId) throw new Error('Seul celui qui l’a proposé peut modifier cet objectif.');
      goal.title = patch.title.trim();
      goal.target = patch.target;
      goal.unit = patch.unit;
      goal.period = patch.period;
      goal.deadline = patch.deadline;
      saveLocalState(state);
      notify();
    },

    async fetchAll(groupId) {
      const state = loadLocalState();
      const members = state.members.filter((m) => m.group_id === groupId).sort((a, b) => a.created_at.localeCompare(b.created_at));
      const checkins = state.checkins.filter((c) => c.group_id === groupId).sort((a, b) => b.created_at.localeCompare(a.created_at));
      return {
        members,
        checkins,
        goals: state.goals.filter((g) => g.group_id === groupId).sort((a, b) => a.created_at.localeCompare(b.created_at)),
        contributions: state.contributions.filter((c) => c.group_id === groupId).sort((a, b) => b.created_at.localeCompare(a.created_at)),
        commitments: state.commitments.filter((c) => c.group_id === groupId),
        meetups: state.meetups.filter((m) => m.group_id === groupId).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
        votes: state.votes.filter((v) => v.group_id === groupId),
      };
    },

    async addCheckin(input) {
      const state = loadLocalState();
      state.checkins.push({
        ...input,
        id: uid(),
        minutes: input.minutes ?? null,
        km: input.km ?? null,
        detail: input.detail ?? null,
        created_at: new Date().toISOString(),
      });
      saveLocalState(state);
      notify();
    },


    async addGoal(input) {
      const state = loadLocalState();
      addLocalGoals(state, [input]);
      saveLocalState(state);
      notify();
    },

    async addGoals(inputs) {
      if (inputs.length === 0) return;
      const state = loadLocalState();
      addLocalGoals(state, inputs);
      saveLocalState(state);
      notify();
    },

    async deleteGoal(goalId, memberId) {
      const state = loadLocalState();
      const goal = state.goals.find((g) => g.id === goalId);
      if (!goal) throw new Error('Objectif introuvable.');
      const owner = isPersonalGoal(goal) ? goal.member_id : goal.created_by;
      if (owner !== memberId) {
        throw new Error(isPersonalGoal(goal) ? 'Seul son propriétaire peut supprimer cet objectif.' : 'Seul celui qui l’a proposé peut le retirer.');
      }
      state.goals = state.goals.filter((g) => g.id !== goalId);
      state.contributions = state.contributions.filter((c) => c.goal_id !== goalId);
      state.commitments = state.commitments.filter((c) => c.goal_id !== goalId);
      // Comme en Supabase (on delete set null) : les séances liées restent, sans objectif.
      for (const meetup of state.meetups) {
        if (meetup.goal_id === goalId) meetup.goal_id = null;
      }
      saveLocalState(state);
      notify();
    },

    async toggleCommitment(goalId, memberId) {
      const state = loadLocalState();
      const existing = state.commitments.find((c) => c.goal_id === goalId && c.member_id === memberId);
      if (existing) {
        state.commitments = state.commitments.filter((c) => c.id !== existing.id);
      } else {
        const goal = state.goals.find((g) => g.id === goalId);
        if (!goal) throw new Error('Objectif introuvable.');
        state.commitments.push({ id: uid(), group_id: goal.group_id, goal_id: goalId, member_id: memberId, created_at: new Date().toISOString() });
      }
      saveLocalState(state);
      notify();
    },

    async addContribution(input) {
      const state = loadLocalState();
      state.contributions.push({
        ...input,
        note: input.note ?? null,
        id: uid(),
        created_at: new Date().toISOString(),
      });
      saveLocalState(state);
      notify();
    },

    async addMeetup(input) {
      const state = loadLocalState();
      state.meetups.push({ ...input, goal_id: input.goal_id ?? null, done_at: null, id: uid(), created_at: new Date().toISOString() });
      saveLocalState(state);
      notify();
    },

    async completeMeetup(meetupId, memberId) {
      const state = loadLocalState();
      const meetup = state.meetups.find((m) => m.id === meetupId);
      if (!meetup || meetup.done_at) return;
      const nowIso = new Date().toISOString();
      const goal = meetup.goal_id ? state.goals.find((g) => g.id === meetup.goal_id) : undefined;
      if (goal) {
        const summary = goalSummary(goal, state.contributions);
        if (!summary.done && summary.remaining > 0) {
          const amount = Math.min(1, summary.remaining);
          state.contributions.push({
            id: uid(),
            group_id: goal.group_id,
            goal_id: goal.id,
            member_id: memberId,
            amount,
            note: `Séance ensemble · ${meetup.title}`,
            points: goalPoints(amount, summary.target, summary.progress),
            created_at: nowIso,
          });
        }
      }
      meetup.done_at = nowIso;
      saveLocalState(state);
      notify();
    },

    async setMeetupVote(groupId, meetupId, memberId, answer) {
      const state = loadLocalState();
      const existing = state.votes.find((v) => v.meetup_id === meetupId && v.member_id === memberId);
      if (existing && existing.answer === answer) {
        state.votes = state.votes.filter((v) => v.id !== existing.id);
      } else if (existing) {
        existing.answer = answer;
      } else {
        state.votes.push({ id: uid(), group_id: groupId, meetup_id: meetupId, member_id: memberId, answer });
      }
      saveLocalState(state);
      notify();
    },

    subscribe(_groupId, onChange) {
      const handler = () => onChange();
      bus.addEventListener('change', handler);
      window.addEventListener('storage', handler);
      return () => {
        bus.removeEventListener('change', handler);
        window.removeEventListener('storage', handler);
      };
    },
  };
}

/* ---------- mode Supabase (données partagées entre les téléphones) ---------- */

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const supabase: SupabaseClient | null = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

function createSupabaseStore(client: SupabaseClient): Store {
  const ensureUser = async () => {
    const { data } = await client.auth.getSession();
    if (data.session?.user) return data.session.user;
    const { data: anon, error } = await client.auth.signInAnonymously();
    if (error || !anon.user) {
      throw new Error('Connexion impossible. Active « Anonymous sign-ins » dans Supabase (Authentication).');
    }
    return anon.user;
  };

  return {
    mode: 'supabase',

    async restore() {
      const { data } = await client.auth.getSession();
      const user = data.session?.user;
      if (!user) return { session: null };
      const { data: members, error: membersError } = await client
        .from('members')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1);
      if (membersError) return { session: null, offline: true };
      const member = ((members ?? [])[0] as Member | undefined) ?? null;
      if (!member) return { session: null, profileMissing: true };
      const { data: group, error: groupError } = await client
        .from('groups')
        .select('*')
        .eq('id', member.group_id)
        .maybeSingle();
      if (groupError) return { session: null, offline: true };
      if (!group) return { session: null, profileMissing: true };
      localStorage.setItem(MEMBER_KEY, member.id);
      return { session: { group: group as Group, member } };
    },

    async createGroup({ groupName, name, emoji }) {
      await ensureUser();
      // RPC « security definer » : la table groups n'est plus lisible ni modifiable directement.
      const { data, error } = await client.rpc('create_group', {
        p_group_name: groupName.trim(),
        p_name: name.trim(),
        p_emoji: emoji,
      });
      if (error || !data) {
        const message = error?.message ?? '';
        throw new Error(
          message.includes('pseudo') || message.includes('nom du groupe')
            ? message
            : 'Création du groupe impossible. Réessaie.',
        );
      }
      const payload = data as { group: Group; member: Member };
      localStorage.setItem(MEMBER_KEY, payload.member.id);
      return { group: payload.group, member: payload.member };
    },

    async joinGroup({ code, name, emoji }) {
      await ensureUser();
      const clean = code.trim().toUpperCase();
      // RPC « security definer » : le code est vérifié côté serveur (les codes des autres groupes restent privés).
      const { data, error } = await client.rpc('join_group_by_code', {
        p_code: clean,
        p_name: name.trim(),
        p_emoji: emoji,
      });
      if (error || !data) {
        const message = error?.message ?? '';
        if (message.includes('introuvable')) throw new Error('Code introuvable. Vérifie le code du groupe.');
        if (message.includes('pseudo')) throw new Error(message);
        throw new Error('Connexion au groupe impossible. Vérifie ta connexion.');
      }
      const payload = data as { group: Group; member: Member };
      localStorage.setItem(MEMBER_KEY, payload.member.id);
      return { group: payload.group, member: payload.member };
    },

    async leave(memberId) {
      await client.from('members').delete().eq('id', memberId);
      localStorage.removeItem(MEMBER_KEY);
    },

    async fetchAll(groupId) {
      // Les lock ins et les contributions sont lus page par page : l'historique complet
      // reste disponible pour les barres de 6 semaines et le calendrier de 12 semaines.
      const PAGE = 1000;
      const fetchAllPages = async <T,>(
        table: 'checkins' | 'goal_contributions',
      ): Promise<{ data: T[] | null; error: { message: string } | null }> => {
        const rows: T[] = [];
        for (let from = 0; from <= 40000; from += PAGE) {
          const { data, error } = await client
            .from(table)
            .select('*')
            .eq('group_id', groupId)
            .order('created_at', { ascending: false })
            .range(from, from + PAGE - 1);
          if (error) return { data: null, error };
          const page = (data ?? []) as T[];
          rows.push(...page);
          if (page.length < PAGE) break;
        }
        return { data: rows, error: null };
      };

      const [membersRes, goalsRes, commitRes, meetupsRes, votesRes, checkinsRes, contribRes] = await Promise.all([
        client.from('members').select('*').eq('group_id', groupId).order('created_at', { ascending: true }),
        client.from('goals').select('*').eq('group_id', groupId).order('created_at', { ascending: true }).limit(200),
        client.from('goal_commitments').select('*').eq('group_id', groupId).limit(800),
        client.from('meetups').select('*').eq('group_id', groupId).order('starts_at', { ascending: true }).limit(100),
        client.from('meetup_votes').select('*').eq('group_id', groupId).limit(500),
        fetchAllPages<Checkin>('checkins'),
        fetchAllPages<GoalContribution>('goal_contributions'),
      ]);

      const firstError =
        membersRes.error ?? goalsRes.error ?? commitRes.error ?? meetupsRes.error ?? votesRes.error ?? checkinsRes.error ?? contribRes.error;
      if (firstError) throw new Error(firstError.message);

      return {
        members: (membersRes.data ?? []) as Member[],
        checkins: checkinsRes.data ?? [],
        goals: (goalsRes.data ?? []) as Goal[],
        contributions: contribRes.data ?? [],
        commitments: (commitRes.data ?? []) as GoalCommitment[],
        meetups: (meetupsRes.data ?? []) as Meetup[],
        votes: (votesRes.data ?? []) as MeetupVote[],
      };
    },

    async addCheckin(input) {
      const { error } = await client.from('checkins').insert({
        group_id: input.group_id,
        member_id: input.member_id,
        pillar: input.pillar,
        kind: input.kind,
        label: input.label,
        minutes: input.minutes ?? null,
        km: input.km ?? null,
        points: input.points,
        detail: input.detail ?? null,
      });
      if (error) throw new Error(`Enregistrement impossible : ${error.message}`);
    },

    async addGoal(input) {
      const scope = input.scope ?? 'group';
      const { data, error } = await client
        .from('goals')
        .insert({
          group_id: input.group_id,
          title: input.title,
          target: input.target,
          unit: input.unit,
          domain: input.domain,
          deadline: input.deadline,
          period: input.period ?? 'month',
          scope,
          member_id: scope === 'personal' ? (input.member_id ?? input.created_by) : null,
          created_by: input.created_by,
        })
        .select('*')
        .single();
      if (error || !data) throw new Error(`Création de l’objectif impossible : ${error?.message ?? ''}`);
      if (scope === 'personal') return;
      const goal = data as Goal;
      // Celui qui propose un objectif de groupe dit oui le premier.
      const { error: commitError } = await client
        .from('goal_commitments')
        .insert({ group_id: goal.group_id, goal_id: goal.id, member_id: input.created_by });
      if (commitError) throw new Error(`Engagement impossible : ${commitError.message}`);
    },

    async addGoals(inputs) {
      if (inputs.length === 0) return;
      const { data, error } = await client
        .from('goals')
        .insert(
          inputs.map((input) => ({
            group_id: input.group_id,
            title: input.title,
            target: input.target,
            unit: input.unit,
            domain: input.domain,
            deadline: input.deadline,
            period: input.period ?? 'month',
            scope: input.scope ?? 'group',
            member_id: input.scope === 'personal' ? (input.member_id ?? input.created_by) : null,
            created_by: input.created_by,
          })),
        )
        .select('*');
      if (error || !data || data.length !== inputs.length) {
        throw new Error(`Création des objectifs impossible : ${error?.message ?? ''}`);
      }
      const goals = (data as Goal[]).filter((goal) => goal.scope !== 'personal');
      if (goals.length === 0) return;
      const { error: commitError } = await client
        .from('goal_commitments')
        .insert(goals.map((goal) => ({ group_id: goal.group_id, goal_id: goal.id, member_id: goal.created_by })));
      if (commitError) throw new Error(`Engagement impossible : ${commitError.message}`);
    },

    async deleteGoal(goalId, memberId) {
      const { data, error: readError } = await client
        .from('goals')
        .select('scope, member_id, created_by')
        .eq('id', goalId)
        .maybeSingle();
      if (readError || !data) throw new Error('Objectif introuvable.');
      const row = data as { scope?: string; member_id?: string | null; created_by: string };
      const personal = row.scope === 'personal';
      const owner = personal ? row.member_id : row.created_by;
      if (owner !== memberId) {
        throw new Error(personal ? 'Seul son propriétaire peut supprimer cet objectif.' : 'Seul celui qui l’a proposé peut le retirer.');
      }
      // Les parts, accords et liens de séances suivent la suppression (cascade / set null).
      const { error } = await client.from('goals').delete().eq('id', goalId);
      if (error) throw new Error(`Suppression impossible : ${error.message}`);
    },

    async toggleCommitment(goalId, memberId) {
      const { data: existing } = await client
        .from('goal_commitments')
        .select('id')
        .eq('goal_id', goalId)
        .eq('member_id', memberId)
        .maybeSingle();
      if (existing) {
        await client.from('goal_commitments').delete().eq('id', (existing as { id: string }).id);
        return;
      }
      const { data: goal } = await client.from('goals').select('group_id').eq('id', goalId).maybeSingle();
      if (!goal) throw new Error('Objectif introuvable.');
      const { error } = await client
        .from('goal_commitments')
        .insert({ group_id: (goal as { group_id: string }).group_id, goal_id: goalId, member_id: memberId });
      if (error && error.code !== '23505') throw new Error(`Engagement non enregistré : ${error.message}`);
    },

    async addContribution(input) {
      const { error } = await client.from('goal_contributions').insert({
        group_id: input.group_id,
        goal_id: input.goal_id,
        member_id: input.member_id,
        amount: input.amount,
        note: input.note ?? null,
        points: input.points,
      });
      if (error) throw new Error(`Enregistrement impossible : ${error.message}`);
    },

    async addMeetup(input) {
      const { error } = await client.from('meetups').insert({
        group_id: input.group_id,
        member_id: input.member_id,
        title: input.title,
        starts_at: input.starts_at,
        goal_id: input.goal_id ?? null,
      });
      if (error) throw new Error(`Proposition non envoyée : ${error.message}`);
    },

    async completeMeetup(meetupId, memberId) {
      const { data: meetupData, error: meetupError } = await client.from('meetups').select('*').eq('id', meetupId).maybeSingle();
      if (meetupError || !meetupData) throw new Error(`Séance introuvable : ${meetupError?.message ?? ''}`);
      const meetup = meetupData as Meetup;
      if (meetup.done_at) return;
      const { error: updateError } = await client.from('meetups').update({ done_at: new Date().toISOString() }).eq('id', meetupId);
      if (updateError) throw new Error(`Séance non validée : ${updateError.message}`);
      if (!meetup.goal_id) return;
      const [goalRes, contribRes] = await Promise.all([
        client.from('goals').select('*').eq('id', meetup.goal_id).maybeSingle(),
        client.from('goal_contributions').select('amount, created_at').eq('goal_id', meetup.goal_id),
      ]);
      const goal = goalRes.data as Goal | null;
      if (!goal) return;
      const target = Number(goal.target);
      const rows = (contribRes.data ?? []) as { amount: number; created_at: string }[];
      // Seules les parts de la période en cours comptent pour un objectif récurrent.
      const progress = goalPeriodProgress(
        goal,
        rows.map((row) => ({ goal_id: goal.id, amount: row.amount, created_at: row.created_at })),
      );
      if (progress >= target - 1e-9) return;
      const amount = Math.min(1, target - progress);
      const { error } = await client.from('goal_contributions').insert({
        group_id: goal.group_id,
        goal_id: goal.id,
        member_id: memberId,
        amount,
        note: `Séance ensemble · ${meetup.title}`,
        points: goalPoints(amount, target, progress),
      });
      if (error) throw new Error(`Contribution non enregistrée : ${error.message}`);
    },

    async setMeetupVote(groupId, meetupId, memberId, answer) {
      const { data: existing } = await client
        .from('meetup_votes')
        .select('*')
        .eq('meetup_id', meetupId)
        .eq('member_id', memberId)
        .maybeSingle();
      if (existing) {
        const vote = existing as MeetupVote;
        if (vote.answer === answer) await client.from('meetup_votes').delete().eq('id', vote.id);
        else await client.from('meetup_votes').update({ answer }).eq('id', vote.id);
      } else {
        const { error } = await client.from('meetup_votes').insert({
          group_id: groupId,
          meetup_id: meetupId,
          member_id: memberId,
          answer,
        });
        if (error) throw new Error(`Réponse non enregistrée : ${error.message}`);
      }
    },

    async leaderboard() {
      const { data, error } = await client.rpc('group_leaderboard');
      if (error) throw new Error('Classement indisponible pour le moment.');
      const rows = (data ?? []) as {
        group_id: string;
        name: string;
        points: number | string;
        prev_points: number | string;
        members: number | string;
        study_points?: number | string;
        prev_study_points?: number | string;
        sport_points?: number | string;
        prev_sport_points?: number | string;
      }[];
      return rows.map((row) => ({
        group_id: row.group_id,
        name: row.name,
        points: Number(row.points),
        prev_points: Number(row.prev_points),
        members: Number(row.members),
        study_points: Number(row.study_points ?? 0),
        prev_study_points: Number(row.prev_study_points ?? 0),
        sport_points: Number(row.sport_points ?? 0),
        prev_sport_points: Number(row.prev_sport_points ?? 0),
      }));
    },

    async getRecoveryCode(memberId) {
      await ensureUser();
      const { data, error } = await client.rpc('get_recovery_code', { p_member_id: memberId });
      if (error || typeof data !== 'string') throw new Error('Code de secours indisponible pour le moment.');
      return data;
    },

    async recover(code) {
      await ensureUser();
      const { data, error } = await client.rpc('redeem_recovery_code', { p_code: code });
      if (error || !data) {
        const message = error?.message ?? '';
        const known =
          message.includes('introuvable') || message.includes('incomplet') || message.includes('déjà membre');
        throw new Error(known ? message : 'Code de secours introuvable. Vérifie les lettres et les chiffres.');
      }
      const payload = data as { group: Group; member: Member };
      localStorage.setItem(MEMBER_KEY, payload.member.id);
      return { group: payload.group, member: payload.member };
    },

    async myLoginEmail() {
      const { data, error } = await client.rpc('my_login_email');
      if (error) return null;
      return typeof data === 'string' && data.length > 0 ? data : null;
    },

    async setLoginEmail(email, password) {
      const { data, error } = await client.rpc('set_login_email', {
        p_email: email.trim(),
        p_password: password,
      });
      if (error) {
        const message = error.message ?? '';
        const known =
          message.includes('valide') ||
          message.includes('caractères') ||
          message.includes('utilisée') ||
          message.includes('requise') ||
          message.includes('introuvable');
        throw new Error(known ? message : 'Connexion e-mail non enregistrée. Réessaie.');
      }
      const payload = data as { email?: string } | null;
      return payload?.email ?? email.trim().toLowerCase();
    },

    async createAccount(email, password) {
      // Un utilisateur anonyme existe déjà pour cet appareil : on lui ajoute e-mail + mot de passe.
      await ensureUser();
      const { data, error } = await client.rpc('set_login_email', {
        p_email: email.trim(),
        p_password: password,
      });
      if (error) {
        const message = error.message ?? '';
        const known =
          message.includes('valide') ||
          message.includes('caractères') ||
          message.includes('utilisée') ||
          message.includes('requise');
        throw new Error(known ? message : 'Compte non créé. Réessaie ou continue sans compte.');
      }
      const payload = data as { email?: string } | null;
      return payload?.email ?? email.trim().toLowerCase();
    },

    async deleteAccount() {
      const { error } = await client.rpc('delete_my_account');
      if (error) {
        const message = error.message ?? '';
        throw new Error(message.includes('requise') ? message : 'Suppression du compte impossible pour le moment. Réessaie.');
      }
      try {
        await client.auth.signOut();
      } catch {
        // déjà déconnecté : sans conséquence
      }
      localStorage.removeItem(MEMBER_KEY);
    },

    async signInWithPassword(email, password) {
      const { data: signIn, error } = await client.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error || !signIn.user) {
        const message = (error?.message ?? '').toLowerCase();
        if (message.includes('invalid') || message.includes('credentials')) {
          throw new Error('E-mail ou mot de passe incorrect.');
        }
        throw new Error('Connexion impossible pour le moment. Vérifie ta connexion.');
      }
      const { data: members, error: membersError } = await client
        .from('members')
        .select('*')
        .eq('user_id', signIn.user.id)
        .order('created_at', { ascending: false })
        .limit(1);
      if (membersError) throw new Error('Connexion impossible pour le moment. Vérifie ta connexion.');
      const member = ((members ?? [])[0] as Member | undefined) ?? null;
      const { data: group, error: groupError } = member
        ? await client.from('groups').select('*').eq('id', member.group_id).maybeSingle()
        : { data: null, error: null };
      if (!member || groupError || !group) {
        await client.auth.signOut();
        throw new Error('Aucun profil Lock In n’est lié à ce compte.');
      }
      localStorage.setItem(MEMBER_KEY, member.id);
      return { group: group as Group, member };
    },

    async updateNotifyState(memberId, state) {
      const { error } = await client
        .from('members')
        .update({
          notify_enabled: state.enabled,
          reminder_hour: state.reminderHour,
          tz_offset_min: state.tzOffsetMin,
        })
        .eq('id', memberId);
      if (error) throw new Error('Réglage des notifications non enregistré.');
    },

    async savePushSubscription(input) {
      const { error } = await client.from('push_subscriptions').upsert(
        {
          member_id: input.memberId,
          endpoint: input.endpoint,
          p256dh: input.p256dh,
          auth: input.auth,
          tz_offset_min: input.tzOffsetMin,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' },
      );
      if (error) throw new Error('Abonnement aux notifications non enregistré.');
    },

    async deletePushSubscription(endpoint) {
      const { error } = await client.from('push_subscriptions').delete().eq('endpoint', endpoint);
      if (error) throw new Error('Désabonnement impossible pour le moment.');
    },

    async updateMember(memberId, patch) {
      const { data, error } = await client
        .from('members')
        .update({ name: patch.name.trim(), emoji: patch.emoji })
        .eq('id', memberId)
        .select('*')
        .single();
      if (error || !data) throw new Error('Profil non enregistré. Réessaie.');
      return data as Member;
    },

    async renameGroup(groupId, name) {
      const { data, error } = await client.from('groups').update({ name: name.trim() }).eq('id', groupId).select('*').single();
      if (error || !data) throw new Error('Nom non enregistré. Réessaie.');
      return data as Group;
    },

    async removeMember(memberId) {
      const { error } = await client.rpc('remove_member', { p_member_id: memberId });
      if (error) {
        const message = error.message ?? '';
        const known = message.includes('créateur') || message.includes('introuvable') || message.includes('membre');
        throw new Error(known ? message : 'Retrait impossible pour le moment.');
      }
    },

    async deleteGroup(groupId) {
      const { error } = await client.from('groups').delete().eq('id', groupId);
      if (error) throw new Error('Suppression impossible pour le moment.');
      localStorage.removeItem(MEMBER_KEY);
    },

    async updateGoal(goalId, memberId, patch) {
      const { data, error: readError } = await client
        .from('goals')
        .select('scope, member_id, created_by')
        .eq('id', goalId)
        .maybeSingle();
      if (readError || !data) throw new Error('Objectif introuvable.');
      const row = data as { scope?: string; member_id?: string | null; created_by: string };
      const owner = row.scope === 'personal' ? row.member_id : row.created_by;
      if (owner !== memberId) throw new Error('Seul celui qui l’a proposé peut modifier cet objectif.');
      const { error } = await client
        .from('goals')
        .update({
          title: patch.title.trim(),
          target: patch.target,
          unit: patch.unit,
          period: patch.period,
          deadline: patch.deadline,
        })
        .eq('id', goalId);
      if (error) throw new Error(`Modification impossible : ${error.message}`);
    },

    subscribe(groupId, onChange) {
      const channel = client
        .channel(`lockin-${groupId}-${Math.random().toString(36).slice(2, 8)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'checkins', filter: `group_id=eq.${groupId}` }, () => onChange())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: `group_id=eq.${groupId}` }, () => onChange())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'goals', filter: `group_id=eq.${groupId}` }, () => onChange())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'goal_contributions', filter: `group_id=eq.${groupId}` }, () => onChange())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'goal_commitments', filter: `group_id=eq.${groupId}` }, () => onChange())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'meetups', filter: `group_id=eq.${groupId}` }, () => onChange())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'meetup_votes', filter: `group_id=eq.${groupId}` }, () => onChange())
        .subscribe();
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

export const store: Store = supabase ? createSupabaseStore(supabase) : createLocalStore();
