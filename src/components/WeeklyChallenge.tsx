import { challengeHistory, weeklyChallenge, type WeeklyChallenge as WeeklyChallengeData } from '../lib/challenge';
import type { GroupData } from '../lib/store';

type Props = {
  data: GroupData;
  /** Défi déjà calculé par l'écran parent (facultatif). */
  challenge?: WeeklyChallengeData;
};

/** Défi collectif de la semaine : progression et historique des semaines passées. */
export default function WeeklyChallenge({ data, challenge: given }: Props) {
  const now = new Date();
  const challenge = given ?? weeklyChallenge(data, now);
  const pastChallenges = challengeHistory(data, 6, now);
  const remaining = Math.max(0, challenge.target - challenge.current);

  return (
    <div className="stack">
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
            : `Encore ${remaining} ${challenge.unit === 'membres' && remaining <= 1 ? 'membre' : challenge.unit} pour le valider.`}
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
    </div>
  );
}
