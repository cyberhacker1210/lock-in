import ActivityCalendar from './ActivityCalendar';
import { memberBadges } from '../lib/badges';
import Hexagon from './Hexagon';
import {
  BADGES,
  bestStreak,
  currentStreak,
  earnedBadgeIds,
  formatKm,
  formatMinutes,
  plural,
  startOfWeek,
  totalPoints,
  weekPoints,
} from '../lib/logic';
import { HEX_AXES, RANK_LABELS, averageScore, memberHex, rankOf } from '../lib/hex';
import type { GroupData } from '../lib/store';
import type { Member } from '../types';

type Props = {
  member: Member;
  data: GroupData;
  meId: string;
};

/** Date courte d'un lock in : « Aujourd’hui · 14:05 », « Hier · 18:30 », « lun. 21 déc. · 09:12 ». */
function whenLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((today - day) / 86400000);
  const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (diff === 0) return `Aujourd’hui · ${time}`;
  if (diff === 1) return `Hier · ${time}`;
  if (diff > 1 && diff < 7) return `${date.toLocaleDateString('fr-FR', { weekday: 'long' })} · ${time}`;
  return `${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · ${time}`;
}

/** Profil public d'un membre du groupe : rang, hexagone, badges, activité et derniers lock ins. */
export default function MemberProfile({ member, data, meId }: Props) {
  const now = new Date();
  const { checkins, contributions, goals } = data;
  const mine = member.id === meId;

  const hex = memberHex(data, member.id, now.getTime());
  const overall = averageScore(hex);
  const rank = rankOf(overall);
  const week = weekPoints(checkins, contributions, member.id, now);
  const total = totalPoints(checkins, contributions, member.id);
  const streak = currentStreak(checkins, contributions, member.id);
  const record = bestStreak(checkins, contributions, member.id);
  const earned = earnedBadgeIds(member.id, { checkins, contributions, goals });

  const myCheckins = checkins.filter((c) => c.member_id === member.id);
  const myContribs = contributions.filter((c) => c.member_id === member.id);

  // Les 2 dernières semaines, comme l'hexagone.
  const since = now.getTime() - 14 * 86400000;
  const recent = myCheckins.filter((c) => new Date(c.created_at).getTime() >= since);
  const recentStudy = recent.filter((c) => c.pillar === 'study');
  const recentSport = recent.filter((c) => c.pillar === 'sport');
  const recentParts = myContribs.filter((c) => new Date(c.created_at).getTime() >= since).length;
  const studyMinutes = recentStudy.reduce((sum, c) => sum + (c.minutes ?? 0), 0);
  const sportMinutes = recentSport.reduce((sum, c) => sum + (c.minutes ?? 0), 0);
  const sportKm = recentSport.reduce((sum, c) => sum + Number(c.km ?? 0), 0);
  const thisWeek = myCheckins.filter((c) => new Date(c.created_at).getTime() >= startOfWeek(now).getTime()).length;

  const latest = [...myCheckins].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
  const who = mine ? 'Toi' : member.name;

  return (
    <>
      <section className="card mp-hero">
        <span className="mp-avatar" aria-hidden="true">
          {member.emoji}
        </span>
        <div className="mp-hero-body">
          <h2 className="mp-name">
            {member.name}
            {mine ? ' · toi' : ''}
          </h2>
          <p className="mp-rank">
            <span className={`rank-pill rank-${rank.toLowerCase()}`}>{rank}</span>
            <span>
              {RANK_LABELS[rank]} · {overall}/100
            </span>
          </p>
        </div>
      </section>

      <div className="mp-stats">
        <div>
          <strong>{week}</strong>
          <span>pts cette semaine</span>
        </div>
        <div>
          <strong>{total}</strong>
          <span>pts au total</span>
        </div>
        <div>
          <strong>{streak} j</strong>
          <span>série · record {record} j</span>
        </div>
      </div>

      <section className="card stack hex-card">
        <Hexagon current={hex} ranks />
        <p className="hint center">Hexagone des 2 dernières semaines.</p>
      </section>

      <details className="disclosure">
        <summary>
          <span>Détail par axe</span>
          <small>2 dernières semaines</small>
        </summary>
        <div className="disclosure-body">
        <ul className="hex-axes">
          {HEX_AXES.map((axis) => {
            const value = hex[axis.key];
            const axisRank = rankOf(value);
            return (
              <li key={axis.key}>
                <div className="hex-axis-head">
                  <strong>{axis.label}</strong>
                  <span className={`rank-pill rank-${axisRank.toLowerCase()}`}>{axisRank}</span>
                </div>
                <div className="hex-bar" aria-hidden="true">
                  <span style={{ width: `${value}%` }} />
                </div>
                <small>
                  {axis.hint} {who} : {value}/100.
                </small>
              </li>
            );
          })}
        </ul>
        </div>
      </details>

      <details className="disclosure">
        <summary>
          <span>En chiffres</span>
          <small>2 dernières semaines</small>
        </summary>
        <div className="disclosure-body">
        <div className="card">
          <ul className="rows">
            <li>
              <span className="rows-label">Étude</span>
              <span className="rows-value">
                {formatMinutes(studyMinutes)}
                <small>{plural(recentStudy.length, 'session')}</small>
              </span>
            </li>
            <li>
              <span className="rows-label">Sport</span>
              <span className="rows-value">
                {formatMinutes(sportMinutes)}
                <small>{sportKm > 0 ? formatKm(sportKm) : plural(recentSport.length, 'séance')}</small>
              </span>
            </li>
            <li>
              <span className="rows-label">Objectifs</span>
              <span className="rows-value">
                {plural(recentParts, 'part')}
                <small>{recentParts > 1 ? 'ajoutées' : 'ajoutée'}</small>
              </span>
            </li>
            <li>
              <span className="rows-label">Cette semaine</span>
              <span className="rows-value">
                {plural(thisWeek, 'lock in')}
                <small>{week} pts</small>
              </span>
            </li>
          </ul>
        </div>
        </div>
      </details>

      <details className="disclosure">
        <summary>
          <span>Badges</span>
          <small>
            {earned.size}/{BADGES.length}
          </small>
        </summary>
        <div className="badges">
          {memberBadges(data, member.id, now).map((badge) => (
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
          <span>Activité</span>
          <small>10 dernières semaines</small>
        </summary>
        <div className="disclosure-body">
          <ActivityCalendar checkins={myCheckins} contributions={myContribs} label={`Activité de ${member.name} sur 10 semaines`} />
          <p className="hint">Un carré = un jour actif (lock in ou part d’objectif).</p>
        </div>
      </details>

      <section className="block">
        <div className="section-head">
          <h3>Derniers lock ins</h3>
          <span>{latest.length > 0 ? `${latest.length} dernier${latest.length > 1 ? 's' : ''}` : 'aucun'}</span>
        </div>
        {latest.length === 0 ? (
          <p className="hint">{mine ? 'Tu n’as' : `${member.name} n’a`} pas encore lock in.</p>
        ) : (
          <div className="card">
            <ul className="rows">
              {latest.map((checkin) => (
                <li key={checkin.id}>
                  <span className="rows-label mp-checkin">
                    {checkin.label}
                    <small>{whenLabel(checkin.created_at, now)}</small>
                  </span>
                  <span className="rows-value">+{checkin.points} pts</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}
