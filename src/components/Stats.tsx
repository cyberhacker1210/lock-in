import ActivityCalendar from './ActivityCalendar';
import { memberBadges } from '../lib/badges';
import {
  BADGES,
  activityCalendar,
  bestStreak,
  currentStreak,
  earnedBadgeIds,
  formatKm,
  formatMinutes,
  groupGoals,
  groupRecords,
  groupStreak,
  isGoalDone,
  lastWeekPoints,
  pillarTopics,
  plural,
  startOfWeek,
  totalPoints,
  weekPoints,
  weeklyRecap,
} from '../lib/logic';
import { averageScore, memberHex, rankOf } from '../lib/hex';
import type { GroupData } from '../lib/store';
import type { Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  onOpenMember: (memberId: string) => void;
  onOpenRecap: () => void;
  onOpenLeague: () => void;
};

export default function Stats({ session, data, onOpenMember, onOpenRecap, onOpenLeague }: Props) {
  const me = session.member;
  const { members, checkins, contributions, goals } = data;
  const now = new Date();

  const recap = weeklyRecap(checkins, contributions, now);
  const since = startOfWeek(now).getTime();
  const sportTopics = pillarTopics(checkins, 'sport', since);
  const records = groupRecords(members, checkins, contributions);
  const weeks = activityCalendar(checkins, contributions, 12, now);
  const earned = earnedBadgeIds(me.id, data);

  const ranked = members
    .map((member) => {
      const score = averageScore(memberHex(data, member.id, now.getTime()));
      return {
        member,
        week: weekPoints(checkins, contributions, member.id, now),
        last: lastWeekPoints(checkins, contributions, member.id, now),
        total: totalPoints(checkins, contributions, member.id),
        score,
        rank: rankOf(score),
      };
    })
    .sort((a, b) => b.week - a.week || b.total - a.total);

  const myIndex = ranked.findIndex((row) => row.member.id === me.id);
  const myRow = myIndex >= 0 ? ranked[myIndex] : null;
  const groupWeek = ranked.reduce((sum, row) => sum + row.week, 0);
  const groupLast = ranked.reduce((sum, row) => sum + row.last, 0);
  const delta = groupWeek - groupLast;
  const topWeek = Math.max(1, ...ranked.map((row) => row.week));

  const myStreak = currentStreak(checkins, contributions, me.id);
  const myBest = bestStreak(checkins, contributions, me.id);
  const gStreak = groupStreak(members, checkins, contributions, now);
  const groupDays = weeks.flat().filter((cell) => !cell.isFuture && cell.count > 0).length;
  const teamGoals = groupGoals(goals);
  const goalsDone = teamGoals.filter((goal) => isGoalDone(goal, contributions)).length;
  const goalsLeft = teamGoals.length - goalsDone;

  const memberOf = (id: string) => members.find((m) => m.id === id);
  const nameOf = (id: string) => {
    const m = memberOf(id);
    return m ? `${m.emoji} ${m.name}` : 'Membre';
  };

  // Comparaison honnête : en début de semaine, on ne compare pas 1 ou 2 jours à une semaine complète.
  const daysElapsed = ((now.getDay() + 6) % 7) + 1;
  let deltaText: string;
  if (groupLast === 0) deltaText = 'Première semaine de points : chaque lock in compte.';
  else if (daysElapsed <= 2 && groupLast > 0) {
    deltaText = `Semaine en cours : ${groupWeek} pts en ${plural(daysElapsed, 'jour')}. La semaine dernière : ${groupLast} pts sur 7 jours.`;
  } else if (delta > 0) deltaText = `+${delta} pts de plus que la semaine dernière. Continuez !`;
  else if (delta === 0) deltaText = 'Même total que la semaine dernière.';
  else deltaText = `${delta} pts par rapport à la semaine dernière. Il reste du temps pour remonter.`;

  // Points du groupe sur les 6 dernières semaines (semaine en cours à droite).
  const weekBars = Array.from({ length: 6 }, (_, index) => {
    const back = 5 - index;
    const start = startOfWeek(now);
    start.setDate(start.getDate() - back * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    const from = start.getTime();
    const to = back === 0 ? Infinity : end.getTime();
    const pts = [...checkins, ...contributions]
      .filter((row) => {
        const t = new Date(row.created_at).getTime();
        return t >= from && t < to;
      })
      .reduce((sum, row) => sum + row.points, 0);
    return {
      key: start.toISOString(),
      label: back === 0 ? 'Cette sem.' : start.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', ''),
      pts,
      current: back === 0,
    };
  });
  const maxWeek = Math.max(1, ...weekBars.map((bar) => bar.pts));

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{session.group.name}</p>
          <h1>Stats</h1>
        </div>
      </header>

      <section className="block">
        <div className="section-head">
          <h3>Activité</h3>
          <span>12 dernières semaines</span>
        </div>
        <ActivityCalendar checkins={checkins} contributions={contributions} weeks={12} label="Calendrier d’activité du groupe" />
        <p className="hint">Un carré = un jour actif. Plus il est clair, plus le groupe avance.</p>
        <div className="stats-links">
          <button type="button" className="pill-btn" onClick={onOpenRecap}>
            ▶ Récap de la semaine
          </button>
          <button type="button" className="pill-btn ghost" onClick={onOpenLeague}>
            Classement des groupes
          </button>
        </div>
        <div className="streaks">
          <div>
            <strong>{groupDays}</strong>
            <span>jours actifs</span>
          </div>
          <div>
            <strong>{gStreak.days} j</strong>
            <span>série de groupe{gStreak.jokerUsedThisWeek ? ' · joker' : ''}</span>
          </div>
          <div>
            <strong>{myStreak} j</strong>
            <span>ta série · record {myBest} j</span>
          </div>
        </div>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Dernières semaines</h3>
          <span>points du groupe</span>
        </div>
        <div className="card">
          <div className="week-bars" role="img" aria-label="Points du groupe sur les 6 dernières semaines">
            {weekBars.map((bar) => (
              <div key={bar.key} className={`week-bar${bar.current ? ' current' : ''}`}>
                <span className="week-bar-value">{bar.pts}</span>
                <span className="week-bar-track">
                  <span style={{ height: `${Math.max(4, Math.round((bar.pts / maxWeek) * 100))}%` }} />
                </span>
                <span className="week-bar-label">{bar.label}</span>
              </div>
            ))}
          </div>
          <p className="hint">Chaque barre = les points du groupe sur une semaine. La dernière est en cours.</p>
        </div>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Classement</h3>
          <span>cette semaine · {groupWeek} pts</span>
        </div>
        <div className="card stack">
          {ranked.length === 0 ? (
            <p className="hint">Le classement arrive avec les premiers membres.</p>
          ) : (
            <ol className="lb">
              {ranked.map((row, index) => {
                const mine = row.member.id === me.id;
                const pct = Math.round((row.week / topWeek) * 100);
                return (
                  <li key={row.member.id} className={mine ? 'me' : ''}>
                    <button
                      type="button"
                      className="lb-btn"
                      onClick={() => onOpenMember(row.member.id)}
                      aria-label={`Voir le profil de ${row.member.name}`}
                    >
                      <span className="lb-rank">{index + 1}</span>
                      <span className="lb-main">
                        <span className="lb-top">
                          <span className="lb-who">
                            <span className={`rank-badge sm rank-${row.rank.toLowerCase()}`} title={`Rang ${row.rank} · ${row.score}/100`}>
                              {row.rank}
                            </span>
                            <span className="lb-name">
                              {row.member.emoji} {row.member.name}
                              {mine ? ' · toi' : ''}
                            </span>
                          </span>
                          <span className="lb-pts">{row.week} pts</span>
                        </span>
                        <span className="lb-bar" aria-hidden="true">
                          <span style={{ width: `${pct}%` }} />
                        </span>
                      </span>
                      <span className="chev" aria-hidden="true">
                        ›
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="hint">
            {deltaText}
            {myRow ? ` Toi : ${myIndex + 1}${myIndex === 0 ? 'er' : 'e'} avec ${myRow.week} pts.` : ''}
          </p>
        </div>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Cette semaine</h3>
          <span>depuis lundi</span>
        </div>
        <div className="card stack">
          <div className="week-pillars">
            <div className="week-pillar study">
              <span className="pillar-dot" />
              <div>
                <small>Étude</small>
                <strong>{formatMinutes(recap.studyMinutes)}</strong>
              </div>
              <span className="week-pillar-sub">{plural(recap.studySessions, 'session')}</span>
            </div>
            <div className="week-pillar sport">
              <span className="pillar-dot" />
              <div>
                <small>Sport</small>
                <strong>{formatKm(recap.km).replace(' km', '')} km</strong>
              </div>
              <span className="week-pillar-sub">
                {plural(recap.sportSessions, 'séance')} · {plural(recap.gpsCount, 'sortie')}
              </span>
            </div>
            <div className="week-pillar goals">
              <span className="pillar-dot" />
              <div>
                <small>Objectifs</small>
                <strong>{plural(recap.goalParts, 'part')}</strong>
              </div>
              <span className="week-pillar-sub">
                {teamGoals.length === 0
                  ? 'Aucun objectif'
                  : goalsLeft === 0
                    ? `${goalsDone}/${teamGoals.length} atteint${goalsDone > 1 ? 's' : ''}`
                    : `${goalsDone}/${teamGoals.length} atteint${goalsDone > 1 ? 's' : ''} · ${goalsLeft} en cours`}
              </span>
            </div>
          </div>
          <p className="hint">
            {recap.bestTrip
              ? `Meilleure sortie : ${nameOf(recap.bestTrip.memberId)} · ${formatKm(recap.bestTrip.km)}.`
              : 'Pas encore de sortie cette semaine.'}
          </p>
        </div>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Par sport</h3>
          <span>cette semaine</span>
        </div>
        <div className="card stack">
          {sportTopics.length === 0 ? (
            <p className="hint">Aucune séance cette semaine.</p>
          ) : (
            <ul className="rows">
              {sportTopics.map((row) => {
                const details: string[] = [];
                if (row.sessions > 0) details.push(plural(row.sessions, 'séance'));
                if (row.outings > 0) details.push(plural(row.outings, 'sortie'));
                return (
                  <li key={row.topic}>
                    <span className="rows-label">{row.topic}</span>
                    <span className="rows-value">
                      {row.km > 0 ? formatKm(row.km) : formatMinutes(row.minutes)}
                      <small>{details.join(' · ')}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <details className="disclosure">
        <summary>
          <span>Badges</span>
          <small>
            {earned.size}/{BADGES.length}
          </small>
        </summary>
        <div className="badges">
          {memberBadges(data, me.id, now).map((badge) => (
            <div key={badge.id} className={`badge-item${badge.unlocked ? ' earned' : ''}`}>
              <strong>{badge.name}</strong>
              <small>{badge.description}</small>
              {!badge.unlocked && (
                <span className="badge-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.min(100, Math.round((badge.current / Math.max(1, badge.target)) * 100))}%`,
                    }}
                  />
                </span>
              )}
            </div>
          ))}
        </div>
      </details>

      <details className="disclosure">
        <summary>
          <span>Records du groupe</span>
          <small>tous les temps</small>
        </summary>
        {records.length === 0 ? (
          <p className="hint">Les records arrivent avec les premiers lock ins.</p>
        ) : (
          <ul className="rows">
            {records.map((record) => (
              <li key={record.label}>
                <span className="rows-label">{record.label}</span>
                <span className="rows-value">
                  {record.value}
                  <small>
                    {nameOf(record.memberId)}
                    {record.detail ? ` · ${record.detail}` : ''}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </details>

    </>
  );
}
