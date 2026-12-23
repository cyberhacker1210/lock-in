import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type TouchEvent as ReactTouchEvent } from 'react';
import Goals from './components/Goals';
import Group from './components/Group';
import GroupLeague from './components/GroupLeague';
import Home from './components/Home';
import Landing from './components/Landing';
import Meetups from './components/Meetups';
import MemberSheet from './components/MemberSheet';
import Onboarding from './components/Onboarding';
import Privacy from './components/Privacy';
import Profile from './components/Profile';
import Sport from './components/Sport';
import Stats from './components/Stats';
import Study from './components/Study';
import WeeklyRecap from './components/WeeklyRecap';
import { buildWeeklyRecap, recapWeekKey, recapWeekRange } from './lib/recap';
import { useOnline } from './lib/pwa';
import { currentStreak, hasActivityToday, isAfterHour, isGoalDone, isPersonalGoal, studyPoints, todayKey } from './lib/logic';
import {
  currentPermission,
  loadNotifyPrefs,
  notificationSupported,
  requestNotificationPermission,
  saveNotifyPrefs,
  showNotification,
  type NotifyPrefs,
} from './lib/notify';
import { memberHex, recordHexWeek } from './lib/hex';
import {
  enqueuePending,
  getPendingSnapshot,
  isNetworkError,
  loadPending,
  removePending,
  subscribePending,
  type PendingAction,
  type PendingKind,
} from './lib/offline';
import { syncPush } from './lib/push';
import { store, type GroupData } from './lib/store';
import type { GoalPatch, GroupStanding, NewCheckin, NewContribution, NewGoal, Session } from './types';

type Tab = 'home' | 'goals' | 'group' | 'stats' | 'profile';
type Panel = 'study' | 'sport' | 'meetups' | null;

// Ordre des onglets : il sert aussi au glissement gauche/droite entre les onglets.
const TABS: Tab[] = ['home', 'goals', 'group', 'stats', 'profile'];
const TAB_LABELS: Record<Tab, string> = {
  home: 'Lock in',
  goals: 'Objectifs',
  group: 'Groupe',
  stats: 'Stats',
  profile: 'Profil',
};

function TabIcon({ tab }: { tab: Tab }) {
  const common = {
    viewBox: '0 0 24 24',
    width: 24,
    height: 24,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (tab) {
    case 'home':
      return (
        <svg {...common}>
          <path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1h-4.5v-6h-6v6H4.5a1 1 0 0 1-1-1z" />
        </svg>
      );
    case 'goals':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="4.8" />
          <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'group':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M2.8 20c.3-3.3 2.9-5.4 6.2-5.4s5.9 2.1 6.2 5.4M16 5.2a3 3 0 0 1 0 5.6M17.8 14.9c2 .7 3.3 2.4 3.5 5.1" />
        </svg>
      );
    case 'stats':
      return (
        <svg {...common}>
          <path d="M5 20v-7M12 20V5M19 20v-4" />
        </svg>
      );
    case 'profile':
      return (
        <svg {...common}>
          <circle cx="12" cy="8.2" r="3.6" />
          <path d="M4.5 20.4c.4-3.9 3.4-6.1 7.5-6.1s7.1 2.2 7.5 6.1" />
        </svg>
      );
  }
}

const PANEL_TITLES: Record<Exclude<Panel, null>, string> = {
  study: 'Étude',
  sport: 'Sport',
  meetups: 'Séances ensemble',
};

const STUDY_TIMER_KEY = 'lockin_study_timer_v1';
const RECAP_SEEN_KEY = 'lockin_recap_seen_v1';
const KNOWN_ACCOUNT_KEY = 'lockin_known_account_v1';

/** Vrai si un compte a déjà été créé sur cet appareil (pour ne pas renvoyer la page de vente). */
function hasKnownAccount(): boolean {
  try {
    return localStorage.getItem(KNOWN_ACCOUNT_KEY) === '1';
  } catch {
    return false;
  }
}

function markKnownAccount(on: boolean): void {
  try {
    if (on) localStorage.setItem(KNOWN_ACCOUNT_KEY, '1');
    else localStorage.removeItem(KNOWN_ACCOUNT_KEY);
  } catch {
    // stockage indisponible : sans conséquence
  }
}

const EMPTY_DATA: GroupData = {
  members: [],
  checkins: [],
  goals: [],
  contributions: [],
  commitments: [],
  meetups: [],
  votes: [],
};

function freshSeen() {
  return {
    ready: false,
    checkins: new Set<string>(),
    goalsDone: new Set<string>(),
  };
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  /** Sans session : page d'accueil publique ou onboarding. */
  const [publicView, setPublicView] = useState<'landing' | 'onboarding'>('landing');
  const [obMode, setObMode] = useState<'create' | 'join' | null>(null);
  /** Écran d'entrée de l'onboarding : accueil classique ou récupération d'un compte connu. */
  const [obStart, setObStart] = useState<'welcome' | 'recover'>('welcome');
  /** Code d'invitation lu dans le lien (?join=CODE). */
  const [inviteCode, setInviteCode] = useState<string | null>(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('join');
      const clean = raw ? raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : '';
      return clean.length >= 4 ? clean : null;
    } catch {
      return null;
    }
  });
  // Classement des groupes (page d'accueil publique et superposition dans l'app).
  const [standings, setStandings] = useState<GroupStanding[] | null>(null);
  const [standingsError, setStandingsError] = useState(false);
  const [leagueOpen, setLeagueOpen] = useState(false);
  const [leagueLoading, setLeagueLoading] = useState(false);
  const [leagueError, setLeagueError] = useState<string | null>(null);
  // Récap de la semaine façon Wrapped.
  const [recapOpen, setRecapOpen] = useState(false);
  const [recapSeen, setRecapSeen] = useState<string | null>(() => {
    try {
      return localStorage.getItem(RECAP_SEEN_KEY);
    } catch {
      return null;
    }
  });
  /** Lien de notification « récap prêt » : ouvre le récap dès que les données sont chargées. */
  const [pendingRecap, setPendingRecap] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const online = useOnline();
  const [tab, setTab] = useState<Tab>('home');
  const [panel, setPanel] = useState<Panel>(null);
  /** Membre dont le profil public est ouvert (superposé à l'écran en cours). */
  const [memberView, setMemberView] = useState<string | null>(null);
  const [data, setData] = useState<GroupData>(EMPTY_DATA);
  const [loaded, setLoaded] = useState(false);

  const [prefs, setPrefs] = useState<NotifyPrefs>(() => loadNotifyPrefs());
  const [permission, setPermission] = useState<NotificationPermission>(() => currentPermission());
  const supported = notificationSupported();
  const notifyActive = prefs.enabled && permission === 'granted';

  const seenRef = useRef(freshSeen());
  const alertRef = useRef<{ reminderDate: string | null }>({ reminderDate: null });
  /** Début du geste tactile en cours dans l'onglet (pour changer d'onglet au glissement). */
  const swipeRef = useRef<{ x: number; y: number; skip: boolean } | null>(null);
  /** Actions faites hors ligne, en attente d'envoi au retour du réseau. */
  const pending = useSyncExternalStore(subscribePending, getPendingSnapshot, getPendingSnapshot);
  const flushingRef = useRef(false);

  // Récap de la semaine : coché comme vu dès qu'on l'ouvre (la pastille « Nouveau » de Stats disparaît).
  const recapKey = recapWeekKey(recapWeekRange(new Date()));
  const recapNew = recapSeen !== recapKey;
  const openRecap = () => {
    setRecapOpen(true);
    setRecapSeen(recapKey);
    try {
      localStorage.setItem(RECAP_SEEN_KEY, recapKey);
    } catch {
      // stockage indisponible : sans conséquence
    }
  };

  useEffect(() => {
    // Ancien brouillon d'inscription (étapes supprimées) : on le nettoie une fois pour toutes.
    try {
      localStorage.removeItem('lockin_onboarding_v1');
    } catch {
      // stockage indisponible : sans conséquence
    }
    store
      .restore()
      .then(({ session: saved, offline, profileMissing }) => {
        setSession(saved);
        if (saved) {
          try {
            const params = new URLSearchParams(window.location.search);
            if (params.get('recap') === '1') {
              setPendingRecap(true);
              params.delete('recap');
              const query = params.toString();
              window.history.replaceState(
                {},
                '',
                `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
              );
            }
          } catch {
            // URL illisible : sans conséquence
          }
          return;
        }
        if (profileMissing) {
          // Le profil n'existe plus (membre retiré, groupe supprimé) : on oublie le compte de cet appareil.
          markKnownAccount(false);
          return;
        }
        if (inviteCode) {
          setPublicView('onboarding');
        } else if (!offline && hasKnownAccount()) {
          // Compte déjà créé sur cet appareil : on propose directement de le retrouver.
          setObStart('recover');
          setPublicView('onboarding');
        }
      })
      .catch(() => setSession(null))
      .finally(() => setBooting(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ouvre le récap demandé par une notification dès que les données du groupe sont là.
  useEffect(() => {
    if (!pendingRecap || !loaded) return;
    openRecap();
    setPendingRecap(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRecap, loaded]);

  const loadStandings = useCallback(async () => {
    setStandingsError(false);
    try {
      setStandings(await store.leaderboard());
    } catch {
      setStandingsError(true);
      setStandings(null);
    }
  }, []);

  // Page d'accueil publique : classement des groupes en direct.
  useEffect(() => {
    if (session || publicView !== 'landing') return;
    setStandings(null);
    void loadStandings();
  }, [session, publicView, loadStandings]);

  const openLeague = useCallback(() => {
    setLeagueOpen(true);
    setLeagueLoading(true);
    setLeagueError(null);
    store
      .leaderboard()
      .then((rows) => setStandings(rows))
      .catch(() => setLeagueError('Classement indisponible pour le moment. Vérifie ta connexion.'))
      .finally(() => setLeagueLoading(false));
  }, []);

  const groupId = session?.group.id;
  const memberId = session?.member.id;

  const reload = useCallback(async () => {
    if (!groupId) return;
    try {
      const next = await store.fetchAll(groupId);
      // Note l'hexagone de la semaine pour suivre l'évolution du profil.
      if (memberId) recordHexWeek(memberId, memberHex(next, memberId));
      setData(next);
      setLoaded(true);
    } catch (error) {
      console.error('Chargement impossible', error);
    }
  }, [groupId, memberId]);

  // Une session d'étude finie pendant que l'app était fermée est validée dès le retour.
  const finishPendingStudy = useCallback(async () => {
    if (!session) return;
    try {
      const raw = localStorage.getItem(STUDY_TIMER_KEY);
      if (!raw) return;
      const timer = JSON.parse(raw) as { durationMin: number; endsAt: number | null; running: boolean };
      if (!timer.running || timer.endsAt === null || Date.now() < timer.endsAt) return;
      const minutes = Math.max(1, Math.round(timer.durationMin));
      localStorage.removeItem(STUDY_TIMER_KEY);
      try {
        await store.addCheckin({
          group_id: session.group.id,
          member_id: session.member.id,
          pillar: 'study',
          kind: 'timer',
          label: 'Session de révision',
          minutes,
          points: studyPoints(minutes),
          detail: null,
        });
      } catch (error) {
        localStorage.setItem(STUDY_TIMER_KEY, raw);
        throw error;
      }
      await reload();
    } catch (error) {
      console.error('Validation de la session d’étude impossible', error);
    }
  }, [session, reload]);

  useEffect(() => {
    if (!groupId) return;
    void finishPendingStudy();
    void reload();
    const unsubscribe = store.subscribe(groupId, () => void reload());
    const onFocus = () => {
      if (document.visibilityState === 'visible') {
        void finishPendingStudy();
        void reload();
      }
    };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    const polling = window.setInterval(onFocus, 20000);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(polling);
    };
  }, [groupId, reload, finishPendingStudy]);

  // Alertes sur les nouveautés du groupe (lock ins des potes, objectif atteint).
  useEffect(() => {
    if (!session || !loaded) return;
    const me = session.member.id;
    const seen = seenRef.current;
    const memberName = (id: string) => data.members.find((m) => m.id === id)?.name ?? 'Un membre';

    if (!seen.ready) {
      seen.checkins = new Set(data.checkins.map((c) => c.id));
      seen.goalsDone = new Set(data.goals.filter((g) => isGoalDone(g, data.contributions)).map((g) => g.id));
      seen.ready = true;
      return;
    }

    const fresh: { title: string; body: string }[] = [];

    for (const c of data.checkins) {
      if (seen.checkins.has(c.id)) continue;
      seen.checkins.add(c.id);
      if (notifyActive && c.member_id !== me && Date.now() - new Date(c.created_at).getTime() < 120000) {
        fresh.push({ title: `${memberName(c.member_id)} vient de lock in`, body: `${c.label} · +${c.points} pts` });
      }
    }

    for (const g of data.goals) {
      // Les objectifs perso des autres membres ne regardent que leur propriétaire.
      if (isPersonalGoal(g) && g.member_id !== me) continue;
      const done = isGoalDone(g, data.contributions);
      if (done && !seen.goalsDone.has(g.id)) {
        seen.goalsDone.add(g.id);
        if (notifyActive) {
          fresh.push({
            title: 'Objectif atteint',
            body: isPersonalGoal(g) ? `« ${g.title} » est atteint. Bravo !` : `« ${g.title} » est atteint. Bravo au groupe !`,
          });
        }
      } else if (!done) {
        seen.goalsDone.delete(g.id);
      }
    }

    for (const item of fresh) void showNotification(item.title, item.body);
  }, [data, session, loaded, notifyActive]);

  // Rappel du soir : série en danger quand l'app est ouverte.
  useEffect(() => {
    if (!session || !loaded || !notifyActive) return;
    const me = session.member.id;

    const check = () => {
      const now = new Date();
      const today = todayKey();
      const marks = alertRef.current;

      if (!hasActivityToday(data.checkins, data.contributions, me) && isAfterHour(prefs.reminderHour, now)) {
        const streak = currentStreak(data.checkins, data.contributions, me);
        if (streak > 0 && marks.reminderDate !== today) {
          marks.reminderDate = today;
          void showNotification(
            'Série en danger',
            `Rien de fait aujourd’hui. Une session d’étude, de sport ou une part d’objectif pour garder ta série de ${streak} j.`,
          );
        }
      }
    };

    check();
    const id = window.setInterval(check, 20000);
    return () => window.clearInterval(id);
  }, [session, loaded, notifyActive, prefs.reminderHour, data.checkins, data.contributions]);

  // Hors ligne (ou panne réseau passagère) : l'action part dans la file locale et sera rejouée au retour du réseau.
  const queueOrRun = useCallback(
    async (kind: PendingKind, payload: unknown, label: string, run: () => Promise<void>) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueuePending(kind, payload, label);
        return;
      }
      try {
        await run();
      } catch (error) {
        if (isNetworkError(error)) {
          enqueuePending(kind, payload, label);
          return;
        }
        throw error;
      }
    },
    [],
  );

  const addCheckin = useCallback(
    async (input: NewCheckin) => {
      await queueOrRun('checkin', input, input.label, async () => {
        await store.addCheckin(input);
        await reload();
      });
    },
    [reload, queueOrRun],
  );

  const addGoal = useCallback(
    async (input: NewGoal) => {
      await queueOrRun('goal', input, `Objectif « ${input.title} »`, async () => {
        await store.addGoal(input);
        await reload();
      });
    },
    [reload, queueOrRun],
  );

  const toggleCommitment = useCallback(
    async (goalId: string) => {
      if (!session) return;
      const memberId = session.member.id;
      await queueOrRun('toggleCommitment', { goalId, memberId }, 'Engagement sur un objectif', async () => {
        await store.toggleCommitment(goalId, memberId);
        await reload();
      });
    },
    [reload, session, queueOrRun],
  );

  const deleteGoal = useCallback(
    async (goalId: string) => {
      if (!session) return;
      const memberId = session.member.id;
      await queueOrRun('deleteGoal', { goalId, memberId }, 'Suppression d’un objectif', async () => {
        await store.deleteGoal(goalId, memberId);
        await reload();
      });
    },
    [reload, session, queueOrRun],
  );

  const updateGoal = useCallback(
    async (goalId: string, patch: GoalPatch) => {
      if (!session) return;
      await store.updateGoal(goalId, session.member.id, patch);
      await reload();
    },
    [reload, session],
  );

  const addContribution = useCallback(
    async (input: NewContribution) => {
      await queueOrRun('contribution', input, 'Part d’objectif', async () => {
        await store.addContribution(input);
        await reload();
      });
    },
    [reload, queueOrRun],
  );

  const addMeetup = useCallback(
    async (title: string, startsAtIso: string, goalId: string | null) => {
      if (!session) return;
      const payload = { group_id: session.group.id, member_id: session.member.id, title, starts_at: startsAtIso, goal_id: goalId };
      await queueOrRun('meetup', payload, `Séance « ${title} »`, async () => {
        await store.addMeetup(payload);
        await reload();
      });
    },
    [reload, session, queueOrRun],
  );

  const completeMeetup = useCallback(
    async (meetupId: string) => {
      if (!session) return;
      const memberId = session.member.id;
      await queueOrRun('completeMeetup', { meetupId, memberId }, 'Séance faite', async () => {
        await store.completeMeetup(meetupId, memberId);
        await reload();
      });
    },
    [reload, session, queueOrRun],
  );

  const setVote = useCallback(
    async (meetupId: string, answer: 'yes' | 'no') => {
      if (!session) return;
      const payload = { groupId: session.group.id, meetupId, memberId: session.member.id, answer };
      await queueOrRun('vote', payload, 'Vote pour une séance', async () => {
        await store.setMeetupVote(session.group.id, meetupId, session.member.id, answer);
        await reload();
      });
    },
    [reload, session, queueOrRun],
  );

  const replayPending = useCallback(async (action: PendingAction) => {
    switch (action.kind) {
      case 'checkin':
        return store.addCheckin(action.payload as NewCheckin);
      case 'goal':
        return store.addGoal(action.payload as NewGoal);
      case 'deleteGoal': {
        const p = action.payload as { goalId: string; memberId: string };
        return store.deleteGoal(p.goalId, p.memberId);
      }
      case 'toggleCommitment': {
        const p = action.payload as { goalId: string; memberId: string };
        return store.toggleCommitment(p.goalId, p.memberId);
      }
      case 'contribution':
        return store.addContribution(action.payload as NewContribution);
      case 'meetup': {
        const p = action.payload as { group_id: string; member_id: string; title: string; starts_at: string; goal_id: string | null };
        return store.addMeetup(p);
      }
      case 'completeMeetup': {
        const p = action.payload as { meetupId: string; memberId: string };
        return store.completeMeetup(p.meetupId, p.memberId);
      }
      case 'vote': {
        const p = action.payload as { groupId: string; meetupId: string; memberId: string; answer: 'yes' | 'no' };
        return store.setMeetupVote(p.groupId, p.meetupId, p.memberId, p.answer);
      }
    }
  }, []);

  // File d'attente hors ligne : rejoue les actions dans l'ordre dès que le réseau revient.
  useEffect(() => {
    if (!session || !online || pending.length === 0 || flushingRef.current) return;
    flushingRef.current = true;
    (async () => {
      let changed = false;
      for (const action of loadPending()) {
        try {
          await replayPending(action);
          removePending(action.id);
          changed = true;
        } catch (error) {
          if (isNetworkError(error)) break; // toujours hors ligne : on réessaiera plus tard
          removePending(action.id); // action impossible : on passe à la suivante
          changed = true;
        }
      }
      flushingRef.current = false;
      if (changed) await reload();
    })();
  }, [session, online, pending.length, reload, replayPending]);

  // Notifications app fermée : abonnement push de cet appareil et heure de rappel synchronisés côté serveur.
  useEffect(() => {
    if (!session || !loaded) return;
    const hour = Number(prefs.reminderHour.split(':')[0]);
    void syncPush(store, {
      memberId: session.member.id,
      enabled: prefs.enabled && permission === 'granted',
      reminderHour: Number.isFinite(hour) ? hour : 20,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.member.id, session?.group.id, loaded, prefs.enabled, prefs.reminderHour, permission]);

  const updatePrefs = (next: NotifyPrefs) => {
    setPrefs(next);
    saveNotifyPrefs(next);
  };

  const enableNotifications = async () => {
    const ok = await requestNotificationPermission();
    setPermission(currentPermission());
    if (ok) updatePrefs({ ...prefs, enabled: true });
  };

  const disableNotifications = () => updatePrefs({ ...prefs, enabled: false });

  const changeReminderHour = (hour: string) => {
    if (/^\d{2}:\d{2}$/.test(hour)) updatePrefs({ ...prefs, reminderHour: hour });
  };

  const resetClientState = () => {
    setData(EMPTY_DATA);
    setLoaded(false);
    seenRef.current = freshSeen();
    alertRef.current = { reminderDate: null };
  };

  // Retour à la page d'accueil publique : le compte de cet appareil est oublié.
  const resetToLanding = () => {
    resetClientState();
    markKnownAccount(false);
    setObMode(null);
    setObStart('welcome');
    setSession(null);
    setTab('home');
    setPanel(null);
    setMemberView(null);
    setLeagueOpen(false);
    setRecapOpen(false);
    setPendingRecap(false);
    // Le récap « vu » appartient à l'appareil : on l'oublie quand on quitte le compte ou le groupe.
    setRecapSeen(null);
    try {
      localStorage.removeItem(RECAP_SEEN_KEY);
    } catch {
      // stockage indisponible : sans conséquence
    }
    setPublicView('landing');
  };

  const handleOnboarded = (next: Session) => {
    resetClientState();
    markKnownAccount(true);
    setObMode(null);
    setObStart('welcome');
    setSession(next);
    setTab('home');
    setMemberView(null);
    setPublicView('landing');
    if (inviteCode) {
      setInviteCode(null);
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // adresse non modifiable : sans conséquence
      }
    }
  };

  const handleLeave = async () => {
    if (!session) return;
    await store.leave(session.member.id);
    resetToLanding();
  };

  // Réglages du profil et du groupe (onglet Groupe).
  const updateMemberSettings = async (patch: { name: string; emoji: string }) => {
    if (!session) return;
    const updated = await store.updateMember(session.member.id, patch);
    setSession((current) => (current ? { ...current, member: updated } : current));
    await reload();
  };

  const renameGroup = async (name: string) => {
    if (!session) return;
    const updated = await store.renameGroup(session.group.id, name);
    setSession((current) => (current ? { ...current, group: updated } : current));
  };

  const removeMember = async (memberId: string) => {
    await store.removeMember(memberId);
    await reload();
  };

  const deleteGroup = async () => {
    if (!session) return;
    await store.deleteGroup(session.group.id);
    resetToLanding();
  };

  // Export des données personnelles (fichier JSON téléchargé).
  const exportMyData = () => {
    if (!session) return;
    const meId = session.member.id;
    const payload = {
      exported_at: new Date().toISOString(),
      group: session.group,
      member: session.member,
      checkins: data.checkins.filter((c) => c.member_id === meId),
      goals_created: data.goals.filter((g) => g.created_by === meId),
      personal_goals: data.goals.filter((g) => isPersonalGoal(g) && g.member_id === meId),
      goal_contributions: data.contributions.filter((c) => c.member_id === meId),
      commitments: data.commitments.filter((c) => c.member_id === meId),
      meetups: data.meetups.filter((m) => m.member_id === meId),
      votes: data.votes.filter((v) => v.member_id === meId),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lockin-mes-donnees-${todayKey()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // Suppression de mes données : profil + compte de connexion (e-mail réutilisable) + nettoyage local.
  const deleteMyData = async () => {
    if (!session) return;
    const meId = session.member.id;
    await store.deleteAccount();
    resetToLanding();
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.includes(meId)) keys.push(key);
      }
      for (const key of keys) localStorage.removeItem(key);
    } catch {
      // stockage indisponible : sans conséquence
    }
  };

  const closeRecap = useCallback(() => setRecapOpen(false), []);
  const closeLeague = useCallback(() => setLeagueOpen(false), []);

  const goTab = (next: Tab) => {
    if (next !== tab) {
      try {
        navigator.vibrate?.(8);
      } catch {
        // vibration indisponible : sans conséquence
      }
    }
    setTab(next);
    setMemberView(null);
    window.scrollTo(0, 0);
  };

  // Glisser vers la gauche = onglet suivant, vers la droite = onglet précédent.
  const onMainTouchStart = (event: ReactTouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) {
      swipeRef.current = null;
      return;
    }
    const touch = event.touches[0];
    const target = event.target as HTMLElement | null;
    // Un geste parti d'une zone qui défile à l'horizontale ou d'un champ reste à cet élément.
    let ownGesture = false;
    for (let el: HTMLElement | null = target; el && el !== event.currentTarget; el = el.parentElement) {
      if (el.dataset.noswipe !== undefined) {
        ownGesture = true;
        break;
      }
      const style = getComputedStyle(el);
      if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2) {
        ownGesture = true;
        break;
      }
    }
    const skip =
      ownGesture ||
      touch.clientX < 24 || // bord gauche : laisse le geste « retour » du navigateur
      !!target?.closest('input, textarea, select, [contenteditable="true"]');
    swipeRef.current = { x: touch.clientX, y: touch.clientY, skip };
  };

  const onMainTouchEnd = (event: ReactTouchEvent<HTMLElement>) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || start.skip) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const index = TABS.indexOf(tab);
    const next = TABS[index + (dx < 0 ? 1 : -1)];
    if (next) goTab(next);
  };

  const closeMember = useCallback(() => setMemberView(null), []);

  // Un membre = son profil public. Pour soi-même, on ouvre l'onglet Profil (cible et évolution).
  const openMember = (id: string) => {
    if (id === session?.member.id) {
      setPanel(null);
      goTab('profile');
      return;
    }
    setMemberView(id);
  };

  if (booting) {
    return (
      <div className="splash">
        <div className="brand-logo">L</div>
      </div>
    );
  }

  if (privacyOpen) {
    return <Privacy onBack={() => setPrivacyOpen(false)} />;
  }

  if (!session) {
    if (publicView === 'onboarding') {
      return (
        <Onboarding
          onDone={handleOnboarded}
          initialJoinCode={inviteCode ?? undefined}
          initialMode={obMode ?? undefined}
          initialStep={obStart}
          onExit={() => {
            setObMode(null);
            setObStart('welcome');
            setPublicView('landing');
          }}
        />
      );
    }
    return (
      <Landing
        standings={standings}
        standingsError={standingsError}
        joinCode={inviteCode ?? undefined}
        onStart={(mode) => {
          setObMode(mode);
          setObStart('welcome');
          setPublicView('onboarding');
        }}
        onRecover={() => {
          setObMode(null);
          setObStart('recover');
          setPublicView('onboarding');
        }}
      />
    );
  }

  const me = session.member;
  const myCheckins = data.checkins.filter((c) => c.member_id === me.id);

  return (
    <div className="app">
      {!online && (
        <p className="offline-banner" role="status">
          Hors ligne : les données déjà chargées restent visibles. Tes actions sont gardées et seront envoyées au retour du réseau.
          {pending.length > 0 ? ` (${pending.length} en attente)` : ''}
        </p>
      )}
      {online && pending.length > 0 && (
        <p className="offline-banner" role="status">
          Envoi de {pending.length} action{pending.length > 1 ? 's' : ''} en attente…
        </p>
      )}
      {panel ? (
        <div className="sheet">
          <header className="sheet-head">
            <button type="button" className="back" onClick={() => setPanel(null)}>
              ← Retour
            </button>
            <strong className="sheet-title">{PANEL_TITLES[panel]}</strong>
            <span className="sheet-spacer" />
          </header>
          <div className="sheet-body">
            {panel === 'study' && (
              <Study session={session} myCheckins={myCheckins} onAdd={addCheckin} onClose={() => setPanel(null)} />
            )}
            {panel === 'sport' && <Sport session={session} onAdd={addCheckin} onClose={() => setPanel(null)} />}
            {panel === 'meetups' && (
              <Meetups
                session={session}
                data={data}
                onAddMeetup={addMeetup}
                onCompleteMeetup={completeMeetup}
                onSetVote={setVote}
              />
            )}
          </div>
        </div>
      ) : (
        <>
          <main
            className="main"
            onTouchStart={onMainTouchStart}
            onTouchEnd={onMainTouchEnd}
            onTouchCancel={() => {
              swipeRef.current = null;
            }}
          >
            {tab === 'home' && (
              <Home
                session={session}
                data={data}
                reminderHour={prefs.reminderHour}
                onOpen={(next) => (next === 'goals' ? goTab('goals') : setPanel(next))}
                onOpenMember={openMember}
              />
            )}
            {tab === 'goals' && (
              <Goals
                session={session}
                data={data}
                onOpenMember={openMember}
                onAddGoal={addGoal}
                onAddContribution={addContribution}
                onToggleCommitment={toggleCommitment}
                onDeleteGoal={deleteGoal}
                onUpdateGoal={updateGoal}
                onOpenMeetups={() => setPanel('meetups')}
              />
            )}
            {tab === 'group' && (
              <Group
                session={session}
                data={data}
                onLeave={handleLeave}
                onOpenMember={openMember}
                prefs={prefs}
                permission={permission}
                supported={supported}
                onEnable={enableNotifications}
                onDisable={disableNotifications}
                onChangeHour={changeReminderHour}
                onUpdateMember={updateMemberSettings}
                onRenameGroup={renameGroup}
                onRemoveMember={removeMember}
                onDeleteGroup={deleteGroup}
              />
            )}
            {tab === 'stats' && (
              <Stats
                session={session}
                data={data}
                recapNew={recapNew}
                onOpenRecap={openRecap}
                onOpenLeague={openLeague}
              />
            )}
            {tab === 'profile' && (
              <Profile
                session={session}
                data={data}
                onExportData={exportMyData}
                onDeleteData={deleteMyData}
                onOpenPrivacy={() => setPrivacyOpen(true)}
              />
            )}
          </main>
          <nav className="bottom-nav">
            {TABS.map((key) => (
              <button
                key={key}
                type="button"
                className={tab === key ? 'active' : ''}
                aria-current={tab === key ? 'page' : undefined}
                onClick={() => goTab(key)}
              >
                <TabIcon tab={key} />
                <span>{TAB_LABELS[key]}</span>
              </button>
            ))}
          </nav>
        </>
      )}

      {memberView &&
        (() => {
          const member = data.members.find((m) => m.id === memberView);
          if (!member) return null;
          return <MemberSheet member={member} data={data} meId={me.id} onClose={closeMember} />;
        })()}

      {leagueOpen && (
        <GroupLeague
          standings={standings ?? []}
          loading={leagueLoading}
          error={leagueError}
          myGroupId={session.group.id}
          onClose={closeLeague}
          onRetry={openLeague}
        />
      )}

      {recapOpen && (
        <WeeklyRecap
          recap={buildWeeklyRecap(data, me.id)}
          data={data}
          memberId={me.id}
          groupName={session.group.name}
          onClose={closeRecap}
          onOpenLeague={() => {
            setRecapOpen(false);
            openLeague();
          }}
        />
      )}
    </div>
  );
}
