import ActivityCalendar from './ActivityCalendar';
import {
  activityCalendar,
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
  weekPoints,
  weeklyRecap,
} from '../lib/logic';
import type { GroupData } from '../lib/store';

type Props = {
  data: GroupData;
};

/** Statistiques du groupe, affichées dans l’onglet Stats. */
export default function GroupStats({ data }: Props) {
  const { members, checkins, contributions, goals } = data;
  const now = new Date();

  const recap = weeklyRecap(checkins, contributions, now);
  const since = startOfWeek(now).getTime();
  const sportTopics = pillarTopics(checkins, 'sport', since);
  const records = groupRecords(members, checkins, contributions);
  const weeks = activityCalendar(checkins, contributions, 12, now);
  const groupDays = weeks.flat().filter((cell) => !cell.isFuture && cell.count > 0).length;
  const gStreak = groupStreak(members, checkins, contributions, now);

  const groupWeek = members.reduce((sum, member) => sum + weekPoints(checkins, contributions, member.id, now), 0);
  const groupLast = members.reduce((sum, member) => sum + lastWeekPoints(checkins, contributions, member.id, now), 0);
  const delta = groupWeek - groupLast;

  const teamGoals = groupGoals(goals);
  const goalsDone = teamGoals.filter((goal) => isGoalDone(goal, contributions)).length;
  const goalsLeft = teamGoals.length - goalsDone;

  const nameOf = (id: string) => {
    const m = members.find((member) => member.id === id);
    return m ? `${m.emoji} ${m.name}` : 'Membre';
  };

  // Comparaison honnête : en début de semaine, on ne compare pas 1 ou 2 jours à une semaine complète.
  const daysElapsed = ((now.getDay() + 6) % 7) + 1;
  let deltaText: string;
  if (groupLast === 0) deltaText = 'Première semaine de points : chaque lock in compte.';
  else if (daysElapsed <= 2) {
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
    <div className="stack gs">
      <div className="gs-block">
        <h4 className="gs-title">Activité</h4>
        <ActivityCalendar checkins={checkins} contributions={contributions} weeks={12} label="Calendrier d’activité du groupe" />
        <p className="hint">Un carré = un jour actif. Plus il est clair, plus le groupe avance.</p>
        <div className="streaks">
          <div>
            <strong>{groupDays}</strong>
            <span>jours actifs</span>
          </div>
          <div>
            <strong>{gStreak.days} j</strong>
            <span>série de groupe{gStreak.jokerUsedThisWeek ? ' · joker' : ''}</span>
          </div>
        </div>
      </div>

      <div className="gs-block">
        <h4 className="gs-title">Points par semaine</h4>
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
        <p className="hint">{deltaText}</p>
      </div>

      <div className="gs-block">
        <h4 className="gs-title">Cette semaine</h4>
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

      <div className="gs-block">
        <h4 className="gs-title">Par sport</h4>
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

      <div className="gs-block">
        <h4 className="gs-title">Records du groupe</h4>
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
      </div>
    </div>
  );
}
