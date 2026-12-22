import { PILLARS, formatEffort, formatKm, formatMinutes, timeAgo } from '../lib/logic';
import type { GroupData } from '../lib/store';
import type { Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  onOpenMember: (memberId: string) => void;
};

/** Le fil : juste ce que chacun a fait. Pas de commentaires, pas de kudos. */
export default function Feed({ session, data, onOpenMember }: Props) {
  const me = session.member;
  const { members, checkins } = data;
  const memberMap = new Map(members.map((m) => [m.id, m]));

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{session.group.name}</p>
          <h1>Fil</h1>
        </div>
      </header>

      {checkins.length === 0 && (
        <div className="empty">
          <p className="lead">Rien pour l’instant.</p>
          <p className="hint">Lance ton premier lock in : il s’affichera ici pour tout le groupe.</p>
        </div>
      )}

      <div className="feed">
        {checkins.map((checkin) => {
          const member = memberMap.get(checkin.member_id);
          const pillar = PILLARS[checkin.pillar];
          const mine = checkin.member_id === me.id;

          const stats: string[] = [];
          if (checkin.minutes) stats.push(formatMinutes(checkin.minutes));
          if (checkin.km) stats.push(formatKm(Number(checkin.km)));
          if (checkin.km && checkin.minutes) stats.push(formatEffort(checkin.detail?.activity, checkin.minutes, Number(checkin.km)));

          return (
            <article key={checkin.id} className={`feed-item ${checkin.pillar}`}>
              <div className="feed-head">
                <button
                  type="button"
                  className="feed-who-btn"
                  onClick={() => onOpenMember(checkin.member_id)}
                  aria-label={`Voir le profil de ${member?.name ?? 'ce membre'}`}
                >
                  <span className="avatar">{member?.emoji ?? '🔥'}</span>
                  <span className="feed-who">
                    <strong>
                      {member?.name ?? 'Membre'}
                      {mine ? ' · toi' : ''}
                    </strong>
                    <span>{timeAgo(checkin.created_at)}</span>
                  </span>
                </button>
                <span className="badge">
                  <span className="badge-dot" />
                  {pillar.label}
                </span>
              </div>

              <div className="feed-body">
                <p className="feed-label">{checkin.label}</p>
                {stats.length > 0 && <p className="feed-stats">{stats.join(' · ')}</p>}
              </div>

              <p className="pts feed-pts">+{checkin.points} pts</p>
            </article>
          );
        })}
      </div>
    </>
  );
}
