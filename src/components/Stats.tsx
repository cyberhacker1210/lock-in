import GroupStats from './GroupStats';
import WeeklyChallenge from './WeeklyChallenge';
import { weeklyChallenge } from '../lib/challenge';
import type { GroupData } from '../lib/store';
import type { Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  /** Vrai quand le récap de la semaine n'a pas encore été regardé. */
  recapNew: boolean;
  /** Récap de la semaine façon Wrapped. */
  onOpenRecap: () => void;
  /** Classement des groupes. */
  onOpenLeague: () => void;
};

/** Onglet Stats : récap de la semaine, chiffres du groupe, défi hebdomadaire et classement. */
export default function Stats({ session, data, recapNew, onOpenRecap, onOpenLeague }: Props) {
  const challenge = weeklyChallenge(data);

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{session.group.name}</p>
          <h1>Stats</h1>
        </div>
        <button type="button" className="pill-btn ghost" aria-label="Classement des groupes" onClick={onOpenLeague}>
          Classement ›
        </button>
      </header>

      <button type="button" className={`recap-card${recapNew ? ' new' : ''}`} onClick={onOpenRecap}>
        <span className="recap-card-ico" aria-hidden="true">
          ▶
        </span>
        <span className="recap-card-body">
          <strong>{recapNew ? 'Nouveau · Récap de la semaine' : 'Récap de la semaine'}</strong>
          <small>Tes chiffres, le MVP du groupe et les objectifs</small>
        </span>
        <span className="chev" aria-hidden="true">
          ›
        </span>
      </button>

      <section className="block">
        <div className="section-head">
          <h3>Stats du groupe</h3>
          <span>12 dernières semaines</span>
        </div>
        <GroupStats data={data} />
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Défi de la semaine</h3>
          <span>
            {challenge.done
              ? 'Atteint'
              : `${Math.min(challenge.current, challenge.target)}/${challenge.target} ${challenge.unit}`}
          </span>
        </div>
        <WeeklyChallenge data={data} challenge={challenge} />
      </section>
    </>
  );
}
