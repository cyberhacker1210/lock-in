import { useEffect, useState, type CSSProperties } from 'react';
import {
  averageScore,
  loadHexState,
  memberHex,
  nextRank,
  pts,
  rankOf,
  RANK_LABELS,
  RANK_ORDER,
  teamTier,
  type Rank,
} from '../lib/hex';
import {
  PILLARS,
  PILLAR_ORDER,
  currentStreak,
  formatAmount,
  formatKm,
  formatMinutes,
  goalDueAt,
  goalSummary,
  groupGoals,
  groupStreak,
  hasActivityToday,
  hasLockedToday,
  isAfterHour,
  isGoalDone,
  isoWeekKey,
  keyOfIso,
  todayKey,
  weekPoints,
} from '../lib/logic';
import { challengeHistory, weeklyChallenge } from '../lib/challenge';
import { promptInstall, useInstallState } from '../lib/pwa';
import type { GroupData } from '../lib/store';
import type { Goal, Member, Pillar, Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  reminderHour: string;
  onOpen: (panel: 'study' | 'sport' | 'goals') => void;
  onProfile: () => void;
  onOpenMember: (memberId: string) => void;
  /** Récap de la semaine façon Wrapped. */
  onOpenRecap: () => void;
  /** Vrai quand le récap de la semaine n'a pas encore été regardé. */
  recapNew: boolean;
  /** Classement des groupes. */
  onOpenLeague: () => void;
};

/** Dernier rang vu (membre et groupe) pour féliciter une montée de rang une seule fois. */
const CELEBRATE_KEY = 'lockin_celebrate_v1';
type SeenRanks = Record<string, { rank: Rank; week: string; tier: Rank }>;

export default function Home({ session, data, reminderHour, onOpen, onProfile, onOpenMember, onOpenRecap, recapNew, onOpenLeague }: Props) {
  const me = session.member;
  const [celebration, setCelebration] = useState<string[]>([]);
  const { members, checkins, contributions, goals } = data;

  const now = new Date();
  const today = todayKey();
  const challenge = weeklyChallenge(data, now);
  const pastChallenges = challengeHistory(data, 6, now);
  const install = useInstallState();
  const [installBusy, setInstallBusy] = useState(false);
  const streak = currentStreak(checkins, contributions, me.id);
  const points = weekPoints(checkins, contributions, me.id);
  const gStreak = groupStreak(members, checkins, contributions, now);
  const activeToday = members.filter((m) => hasActivityToday(checkins, contributions, m.id)).length;
  const lockedToday = hasActivityToday(checkins, contributions, me.id);
  const danger = isAfterHour(reminderHour, now) && !lockedToday && streak > 0;

  // Hexagone et rang du membre.
  const currentHex = memberHex(data, me.id, now.getTime());
  const overall = averageScore(currentHex);
  const rank = rankOf(overall);
  const next = nextRank(overall);
  const stored = loadHexState(me.id);
  const startScore = stored ? averageScore(stored.start.scores) : overall;
  const delta = overall - startScore;

  // Défi du groupe : total de la semaine et rang collectif.
  const weekRows = members
    .map((member) => ({ member, pts: weekPoints(checkins, contributions, member.id, now) }))
    .sort((a, b) => b.pts - a.pts);
  const groupWeek = weekRows.reduce((sum, row) => sum + row.pts, 0);
  const tier = teamTier(groupWeek);
  const dayIndex = (now.getDay() + 6) % 7; // lundi = 0
  const daysLeft = 6 - dayIndex;

  // Le coup de pouce du jour : une phrase qui pousse, selon le classement de la semaine.
  const rival = weekRows.find((row) => row.member.id !== me.id);
  let coach: string;
  if (groupWeek === 0) {
    coach = 'Aucun point cette semaine. Sois le premier à lock in et lance le groupe.';
  } else if (!rival) {
    coach =
      points > 0
        ? `Déjà ${pts(points)} cette semaine. Continue sur ta lancée.`
        : 'Sois le premier à lock in cette semaine.';
  } else if (points > rival.pts) {
    coach = `Tu mènes la semaine avec ${pts(points)}. ${rival.member.name} est à ${pts(points - rival.pts)} derrière : ne lâche rien.`;
  } else if (points === rival.pts) {
    coach = `Égalité avec ${rival.member.name} à ${pts(points)}. Un lock in de plus et tu passes devant.`;
  } else if (points === 0) {
    coach = `${rival.member.name} mène avec ${pts(rival.pts)}. Un lock in et tu entres dans la course.`;
  } else {
    coach = `${rival.member.name} mène avec ${pts(rival.pts)}. Il te manque ${pts(rival.pts - points + 1)} pour passer devant.`;
  }

  // Félicite une montée de rang (perso) ou de palier du groupe (dans la semaine), une seule fois.
  useEffect(() => {
    if (members.length === 0) return;
    try {
      const raw = localStorage.getItem(CELEBRATE_KEY);
      const all: SeenRanks = raw ? (JSON.parse(raw) as SeenRanks) : {};
      const prev = all[me.id];
      const week = isoWeekKey(now);
      const rankIdx = RANK_ORDER.indexOf(rank);
      const tierIdx = RANK_ORDER.indexOf(tier.rank);
      const messages: string[] = [];
      let bestRank = rank;
      if (prev?.rank) {
        if (rankIdx > RANK_ORDER.indexOf(prev.rank)) {
          messages.push(`Nouveau rang : ${rank} · ${RANK_LABELS[rank]} ! Tu es passé de ${prev.rank} à ${rank}.`);
        } else if (RANK_ORDER.indexOf(prev.rank) > rankIdx) {
          bestRank = prev.rank;
        }
      }
      if (prev && prev.week === week && prev.tier && tierIdx > RANK_ORDER.indexOf(prev.tier)) {
        messages.push(`Le groupe passe rang ${tier.rank} · ${RANK_LABELS[tier.rank]} ! Gardez ce rythme.`);
      }
      all[me.id] = { rank: bestRank, week, tier: tier.rank };
      localStorage.setItem(CELEBRATE_KEY, JSON.stringify(all));
      if (messages.length > 0) setCelebration(messages);
    } catch {
      // stockage indisponible : pas de célébration, le reste marche
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id, rank, tier.rank, members.length]);

  const mineToday = checkins.filter((c) => c.member_id === me.id && keyOfIso(c.created_at) === today);
  const lastOf = (pillar: 'study' | 'sport') => mineToday.find((c) => c.pillar === pillar);

  const subtitle = (pillar: 'study' | 'sport'): string => {
    const last = lastOf(pillar);
    if (pillar === 'study') {
      return last ? `${last.label} · ${formatMinutes(last.minutes ?? 0)}` : 'Révision chronométrée · 1 pt/min';
    }
    if (!last) return 'Séance ou sortie';
    if (last.kind === 'gps') return `${last.label} · ${formatKm(Number(last.km ?? 0))}`;
    return `${last.label} · ${formatMinutes(last.minutes ?? 0)}`;
  };

  // Objectifs du groupe (les objectifs perso restent dans l’onglet Objectifs).
  const teamGoals = groupGoals(goals);
  const activeGoals = teamGoals
    .filter((g: Goal) => !isGoalDone(g, contributions))
    .sort((a, b) => goalDueAt(a) - goalDueAt(b));
  const goalsDone = teamGoals.length > 0 && activeGoals.length === 0;
  let goalsSubtitle = 'Proposez-en un au groupe';
  if (activeGoals.length > 0) {
    const g = activeGoals[0];
    const summary = goalSummary(g, contributions);
    goalsSubtitle = `${g.title} · ${formatAmount(summary.progress)}/${formatAmount(summary.target)} ${g.unit}`;
  } else if (goalsDone) {
    goalsSubtitle = 'Objectif du groupe atteint';
  }
  const goalsState = activeGoals.length > 0 ? `${activeGoals.length} en cours` : goalsDone ? 'Atteint' : 'Aucun';

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{session.group.name}</p>
          <h1>Salut {me.name}</h1>
        </div>
        <div className="streak" title="Jours consécutifs avec au moins un lock in">
          <small>Série</small>
          <strong>{streak} j</strong>
        </div>
      </header>

      <p className="stats-line">
        <span>
          <strong>{points}</strong> pts cette semaine
        </span>
        <span>
          <strong>
            {activeToday}/{members.length || 1}
          </strong>{' '}
          ont lock in
        </span>
        <span title="Jours consécutifs où tous les membres ont lock in. Un jour raté par semaine peut être couvert par le joker.">
          <strong>{gStreak.days} j</strong> de série de groupe{gStreak.jokerUsedThisWeek ? ' · joker utilisé' : ''}
        </span>
      </p>

      {recapNew && (
        <button type="button" className="recap-banner new" onClick={onOpenRecap}>
          <span className="recap-banner-ico" aria-hidden="true">
            ▶
          </span>
          <span className="recap-banner-body">
            <strong>Le récap de la semaine est prêt</strong>
            <small>Tes chiffres, le MVP du groupe et les objectifs, façon Wrapped</small>
          </span>
          <span className="chev" aria-hidden="true">
            ›
          </span>
        </button>
      )}

      {celebration.length > 0 && (
        <section className="celebrate">
          {celebration.map((message) => (
            <p key={message}>{message}</p>
          ))}
          <button type="button" className="btn small" onClick={() => setCelebration([])}>
            Continuer comme ça
          </button>
        </section>
      )}

      {danger && (
        <p className="note warn">
          Ta série de {streak} jour{streak > 1 ? 's' : ''} est en danger : rien de fait aujourd’hui. Une session d’étude, de
          sport ou une part d’objectif suffit.
        </p>
      )}

      {members.length === 1 && (
        <p className="note">
          Tu es seul dans le groupe pour l’instant. Partage le code{' '}
          <strong className="inline-code">{session.group.code}</strong> à tes potes.
        </p>
      )}

      <section className="pump">
        <p className="pump-line">{coach}</p>
        <div className="pump-foot">
          <button type="button" className="pump-rank" onClick={onProfile}>
            <span className={`rank-badge sm rank-${rank.toLowerCase()}`}>{rank}</span>
            <span>
              Rang {rank} · {RANK_LABELS[rank]} · {overall}/100
              {delta !== 0 ? ` (${delta > 0 ? '+' : ''}${delta})` : ''}
            </span>
          </button>
          <button type="button" className="pump-link" onClick={onProfile}>
            Mon hexagone ›
          </button>
        </div>
        <p className="hint">
          {next ? `Encore ${pts(next.need)} pour le rang ${next.rank} (${RANK_LABELS[next.rank]}). ` : 'Rang maximum atteint. '}
          {daysLeft > 0
            ? `Reset dimanche minuit · il reste ${daysLeft} jour${daysLeft > 1 ? 's' : ''}.`
            : 'Dernier jour avant le reset de minuit.'}
        </p>
      </section>

      <div className="pillars">
        {PILLAR_ORDER.map((pillar: Pillar) => {
          if (pillar === 'goals') {
            return (
              <button key={pillar} type="button" className="pillar-row goals" onClick={() => onOpen('goals')}>
                <span className="pillar-dot" />
                <span className="pillar-body">
                  <strong>{PILLARS.goals.label}</strong>
                  <small>{goalsSubtitle}</small>
                </span>
                <span className={`pillar-state${goalsDone ? ' done' : ''}`}>{goalsState}</span>
                <span className="chev" aria-hidden="true">
                  ›
                </span>
              </button>
            );
          }
          const done = hasLockedToday(checkins, contributions, me.id, pillar);
          return (
            <button key={pillar} type="button" className={`pillar-row ${pillar}`} onClick={() => onOpen(pillar)}>
              <span className="pillar-dot" />
              <span className="pillar-body">
                <strong>{PILLARS[pillar].label}</strong>
                <small>{subtitle(pillar)}</small>
              </span>
              <span className={`pillar-state${done ? ' done' : ''}`}>{done ? 'Fait' : 'À faire'}</span>
              <span className="chev" aria-hidden="true">
                ›
              </span>
            </button>
          );
        })}
      </div>

      <section className="weekly-challenge">
        <div className="section-head">
          <h3>Défi de la semaine</h3>
          <span>
            {challenge.done
              ? 'Atteint'
              : `${Math.min(challenge.current, challenge.target)}/${challenge.target} ${challenge.unit}`}
          </span>
        </div>
        <div className="card stack">
          <strong>{challenge.title}</strong>
          <p className="hint">{challenge.detail}</p>
          <div className="team-bar" aria-hidden="true">
            <span
              style={{
                width: `${Math.min(100, Math.round((challenge.current / Math.max(1, challenge.target)) * 100))}%`,
              }}
            />
          </div>
          <small className="hint">
            {challenge.done
              ? 'Défi atteint. Bravo au groupe.'
              : `Encore ${Math.max(0, challenge.target - challenge.current)} ${challenge.unit} pour le valider.`}
          </small>
        </div>
        {pastChallenges.length > 0 && (
          <details className="challenge-history">
            <summary>Défis des semaines passées</summary>
            <ul>
              {pastChallenges.map((item) => (
                <li key={item.windowStart}>
                  <span className="ch-week">
                    {new Date(item.windowStart).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                  </span>
                  <span className="ch-title">{item.title}</span>
                  <span className={`ch-state${item.done ? ' done' : ''}`}>
                    {item.done ? 'Atteint' : `${Math.min(item.current, item.target)}/${item.target}`}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="team-challenge">
        <div className="section-head">
          <h3>Défi du groupe</h3>
          <span>cette semaine</span>
        </div>
        <div className="team-top">
          <span className={`rank-badge rank-${tier.rank.toLowerCase()}`}>{tier.rank}</span>
          <div>
            <strong className="team-total">{groupWeek} pts</strong>
            <small>
              Rang {tier.rank} · {RANK_LABELS[tier.rank]}
            </small>
          </div>
          <span className="team-to-next">{tier.next ? `→ ${tier.next.rank}` : 'MAX'}</span>
        </div>
        <div className="team-bar" aria-hidden="true">
          <span style={{ width: `${Math.min(tier.next ? 99 : 100, Math.round(tier.progress * 100))}%` }} />
        </div>
        <p className="hint">
          {tier.next
            ? `Encore ${pts(tier.next.min - groupWeek)} pour atteindre le rang ${tier.next.rank} (${RANK_LABELS[tier.next.rank]}) tous ensemble.`
            : 'Rang S atteint : semaine d’élite. Le groupe est au sommet.'}
        </p>
        <div className="team-parts">
          {weekRows.map((row) => (
            <span key={row.member.id} className={row.member.id === me.id ? 'me' : ''}>
              {row.member.emoji} {row.member.name} <strong>{row.pts}</strong>
            </span>
          ))}
        </div>
        <div className="team-links">
          <button type="button" className="section-link" onClick={onOpenRecap}>
            Récap de la semaine ›
          </button>
          <button type="button" className="section-link" onClick={onOpenLeague}>
            Classement des groupes ›
          </button>
        </div>
      </section>

      <section className="group-today">
        <div className="section-head">
          <h3>Aujourd’hui</h3>
          <span>{members.length > 0 ? `${PILLAR_ORDER.length} piliers par membre` : ''}</span>
        </div>
        <ul className="member-dots">
          {members.map((member: Member) => (
            <li key={member.id}>
              <button
                type="button"
                className="member-dot-btn"
                onClick={() => onOpenMember(member.id)}
                aria-label={`Voir le profil de ${member.name}`}
              >
                <span className="member-dot-name">
                  {member.emoji} {member.name}
                  {member.id === me.id ? ' · toi' : ''}
                </span>
                <span className="dots">
                  {PILLAR_ORDER.map((pillar) => (
                    <span
                      key={pillar}
                      className={`dot${hasLockedToday(checkins, contributions, member.id, pillar) ? ' on' : ''}`}
                      style={{ '--dot': PILLARS[pillar].color } as CSSProperties}
                      title={PILLARS[pillar].label}
                    />
                  ))}
                </span>
                <span className="chev" aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
        {members.length === 0 && <p className="hint">Chargement des membres…</p>}
      </section>

      {!install.standalone && (install.canInstall || install.ios) && (
        <section className="install-card">
          <div className="section-head">
            <h3>Installer Lock In</h3>
            <span>écran d’accueil</span>
          </div>
          <div className="card stack">
            {install.canInstall ? (
              <>
                <p className="hint">Ajoute l’app à ton écran d’accueil pour l’ouvrir en un geste, en plein écran.</p>
                <button
                  type="button"
                  className="btn ghost"
                  disabled={installBusy}
                  onClick={() => {
                    setInstallBusy(true);
                    void promptInstall().finally(() => setInstallBusy(false));
                  }}
                >
                  Installer l’application
                </button>
              </>
            ) : (
              <p className="hint">Sur iPhone : touche Partager puis « Sur l’écran d’accueil » pour installer l’app.</p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
