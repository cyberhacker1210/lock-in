import { useState, type FormEvent } from 'react';
import {
  GOAL_PERIOD_CURRENT,
  formatAmount,
  formatMeetupTime,
  goalSummary,
  groupGoals,
} from '../lib/logic';
import type { GroupData } from '../lib/store';
import type { Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  onAddMeetup: (title: string, startsAtIso: string, goalId: string | null) => Promise<void>;
  onCompleteMeetup: (meetupId: string) => Promise<void>;
  onSetVote: (meetupId: string, answer: 'yes' | 'no') => Promise<void>;
};

function defaultMeetupWhen(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Séances ensemble : proposer une séance, voter « Je viens » ou « Pas dispo », la compter pour un objectif. */
export default function Meetups({ session, data, onAddMeetup, onCompleteMeetup, onSetVote }: Props) {
  const me = session.member;
  const { members, contributions, goals, meetups, votes } = data;

  const [showMeetupForm, setShowMeetupForm] = useState(false);
  const [meetupTitle, setMeetupTitle] = useState('');
  const [meetupWhen, setMeetupWhen] = useState(defaultMeetupWhen);
  const [meetupGoalId, setMeetupGoalId] = useState('');
  const [meetupError, setMeetupError] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const memberOf = (id: string) => members.find((m) => m.id === id);

  // Objectifs « Ensemble » encore ouverts : une séance peut en faire avancer un.
  const openGroupGoals = groupGoals(goals).filter(
    (goal) => (goal.domain ?? 'group') === 'group' && !goalSummary(goal, contributions).done,
  );

  // Séances à venir, plus celles liées à un objectif encore ouvert et pas encore marquées faites.
  const goalIds = new Set(goals.map((g) => g.id));
  const upcoming = meetups
    .filter(
      (m) =>
        new Date(m.starts_at).getTime() >= Date.now() - 2 * 3600000 ||
        (m.goal_id && !m.done_at && goalIds.has(m.goal_id)),
    )
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const proposeMeetup = async (e: FormEvent) => {
    e.preventDefault();
    if (proposing) return;
    const when = new Date(meetupWhen);
    if (meetupTitle.trim().length < 2) {
      setMeetupError('Donne un nom à la séance.');
      return;
    }
    if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
      setMeetupError('Choisis une date et une heure à venir.');
      return;
    }
    setProposing(true);
    setMeetupError(null);
    try {
      await onAddMeetup(meetupTitle.trim(), when.toISOString(), meetupGoalId || null);
      setMeetupTitle('');
      setMeetupWhen(defaultMeetupWhen());
      setMeetupGoalId('');
      setShowMeetupForm(false);
    } catch (err) {
      setMeetupError(err instanceof Error ? err.message : 'Proposition non envoyée.');
    } finally {
      setProposing(false);
    }
  };

  const markDone = async (meetupId: string) => {
    if (completingId) return;
    setCompletingId(meetupId);
    setMeetupError(null);
    try {
      await onCompleteMeetup(meetupId);
    } catch (err) {
      setMeetupError(err instanceof Error ? err.message : 'Séance non validée.');
    } finally {
      setCompletingId(null);
    }
  };

  const vote = async (meetupId: string, answer: 'yes' | 'no') => {
    if (votingId) return;
    setVotingId(meetupId);
    setMeetupError(null);
    try {
      await onSetVote(meetupId, answer);
    } catch (err) {
      setMeetupError(err instanceof Error ? err.message : 'Réponse non enregistrée.');
    } finally {
      setVotingId(null);
    }
  };

  return (
    <div className="stack meetups-panel">
      <p className="hint">Course, muscu, CDI… Propose une séance. Chacun répond « Je viens » ou « Pas dispo ».</p>

      {upcoming.length > 0 && (
        <ul className="meetups">
          {upcoming.map((meetup) => {
            const creator = memberOf(meetup.member_id);
            const list = votes.filter((v) => v.meetup_id === meetup.id);
            const yes = list
              .filter((v) => v.answer === 'yes')
              .map((v) => memberOf(v.member_id)?.name ?? 'Membre');
            const no = list
              .filter((v) => v.answer === 'no')
              .map((v) => memberOf(v.member_id)?.name ?? 'Membre');
            const myVote = list.find((v) => v.member_id === me.id)?.answer ?? null;
            const linkedGoal = meetup.goal_id ? goals.find((g) => g.id === meetup.goal_id) : undefined;
            const linkedSummary = linkedGoal ? goalSummary(linkedGoal, contributions) : null;
            const linkedDone = linkedSummary?.done ?? false;
            return (
              <li key={meetup.id} className="meetup">
                <div className="meetup-head">
                  <strong>{meetup.title}</strong>
                  <span>{formatMeetupTime(meetup.starts_at)}</span>
                </div>
                <p className="meetup-who">
                  Proposé par {creator ? `${creator.emoji} ${creator.name}` : 'un membre'}
                </p>
                <p className="meetup-votes">
                  {yes.length > 0 ? `Présents : ${yes.join(', ')}` : 'Personne pour l’instant'}
                  {no.length > 0 ? ` · Absents : ${no.join(', ')}` : ''}
                </p>
                {linkedGoal && linkedSummary && (
                  <p className="meetup-goal">
                    {meetup.done_at
                      ? `Séance faite · comptée pour « ${linkedGoal.title} »`
                      : linkedDone
                        ? `Objectif « ${linkedGoal.title} » déjà atteint${linkedGoal.period ? ` ${GOAL_PERIOD_CURRENT[linkedGoal.period]}` : ''}`
                        : `Compte pour « ${linkedGoal.title} » · ${formatAmount(linkedSummary.progress)}/${formatAmount(linkedSummary.target)} ${linkedGoal.unit}`}
                  </p>
                )}
                {meetup.done_at && !linkedGoal && <p className="meetup-goal">Séance faite ✓</p>}
                {linkedGoal && !meetup.done_at && !linkedDone && (
                  <button
                    type="button"
                    className="meetup-done"
                    onClick={() => void markDone(meetup.id)}
                    disabled={completingId === meetup.id}
                  >
                    {completingId === meetup.id ? 'Validation…' : '＋ Séance faite · +1 objectif'}
                  </button>
                )}
                {!meetup.done_at && (
                  <div className="meetup-actions">
                    <button
                      type="button"
                      className={`pill-btn${myVote === 'yes' ? '' : ' ghost'}`}
                      aria-pressed={myVote === 'yes'}
                      onClick={() => void vote(meetup.id, 'yes')}
                      disabled={votingId === meetup.id}
                    >
                      {myVote === 'yes' ? 'Je viens ✓' : 'Je viens'}
                    </button>
                    <button
                      type="button"
                      className={`pill-btn${myVote === 'no' ? '' : ' ghost'}`}
                      aria-pressed={myVote === 'no'}
                      onClick={() => void vote(meetup.id, 'no')}
                      disabled={votingId === meetup.id}
                    >
                      {myVote === 'no' ? 'Pas dispo ✓' : 'Pas dispo'}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {showMeetupForm ? (
        <form className="meetup-form" onSubmit={(e) => void proposeMeetup(e)}>
          <label className="field">
            <span>Quoi</span>
            <input
              type="text"
              value={meetupTitle}
              onChange={(e) => setMeetupTitle(e.target.value)}
              placeholder="Ex : Course au parc"
              maxLength={40}
              autoFocus
            />
          </label>
          <label className="field">
            <span>Quand</span>
            <input type="datetime-local" value={meetupWhen} onChange={(e) => setMeetupWhen(e.target.value)} />
          </label>
          {openGroupGoals.length > 0 && (
            <label className="field">
              <span>Compter pour un objectif</span>
              <select value={meetupGoalId} onChange={(e) => setMeetupGoalId(e.target.value)}>
                <option value="">Aucun</option>
                {openGroupGoals.map((goal) => {
                  const summary = goalSummary(goal, contributions);
                  return (
                    <option key={goal.id} value={goal.id}>
                      {goal.title} · {formatAmount(summary.progress)}/{formatAmount(summary.target)} {goal.unit}
                    </option>
                  );
                })}
              </select>
            </label>
          )}
          {meetupError && <p className="error">{meetupError}</p>}
          <div className="row">
            <button type="submit" className="btn primary" disabled={proposing}>
              {proposing ? 'Envoi…' : 'Proposer'}
            </button>
            <button type="button" className="btn ghost" onClick={() => setShowMeetupForm(false)} disabled={proposing}>
              Annuler
            </button>
          </div>
        </form>
      ) : (
        <>
          {meetupError && <p className="error">{meetupError}</p>}
          <button type="button" className="add-row" onClick={() => setShowMeetupForm(true)}>
            <span className="add-plus" aria-hidden="true">
              ＋
            </span>
            Proposer une séance
          </button>
        </>
      )}
    </div>
  );
}
