import { useEffect, useState, type CSSProperties } from 'react';
import {
  averageScore,
  memberHex,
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
  hasActivityToday,
  hasLockedToday,
  isAfterHour,
  isGoalDone,
  isoWeekKey,
  keyOfIso,
  todayKey,
  weekPoints,
} from '../lib/logic';
import type { GroupData } from '../lib/store';
import type { Goal, Member, Pillar, Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  reminderHour: string;
  onOpen: (panel: 'study' | 'sport' | 'goals') => void;
  onOpenMember: (memberId: string) => void;
};

/** Dernier rang vu (membre et groupe) pour féliciter une montée de rang une seule fois. */
const CELEBRATE_KEY = 'lockin_celebrate_v1';
type SeenRanks = Record<string, { rank: Rank; week: string; tier: Rank }>;

export default function Home({ session, data, reminderHour, onOpen, onOpenMember }: Props) {
  const me = session.member;
  const [celebration, setCelebration] = useState<string[]>([]);
  const { members, checkins, contributions, goals } = data;

  const now = new Date();
  const today = todayKey();
  const streak = currentStreak(checkins, contributions, me.id);
  const points = weekPoints(checkins, contributions, me.id);
  const lockedToday = hasActivityToday(checkins, contributions, me.id);
  const danger = isAfterHour(reminderHour, now) && !lockedToday && streak > 0;

  // Rang du membre et palier du groupe (servent seulement aux félicitations de montée de rang).
  const rank = rankOf(averageScore(memberHex(data, me.id, now.getTime())));
  const groupWeek = members.reduce((sum, member) => sum + weekPoints(checkins, contributions, member.id, now), 0);
  const tier = teamTier(groupWeek);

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

  // Objectifs du groupe (les objectifs perso restent dans Objectifs).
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
      </p>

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

      <section className="group-today">
        <div className="section-head">
          <h3>Aujourd’hui</h3>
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
    </>
  );
}
