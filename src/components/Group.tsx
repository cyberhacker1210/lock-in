import { useState, type FormEvent } from 'react';
import { GOAL_DOMAINS, domainClass } from '../lib/catalog';
import { RANK_LABELS, averageScore, memberHex, rankOf } from '../lib/hex';
import {
  GOAL_PERIOD_CURRENT,
  GOAL_PERIOD_LABELS,
  formatAmount,
  formatMeetupTime,
  goalApproval,
  goalDeadlineLabel,
  goalDueAt,
  goalSummary,
  groupGoals,
  plural,
  weekPoints,
} from '../lib/logic';
import type { NotifyPrefs } from '../lib/notify';
import { qrSvg } from '../lib/qr';
import { store, type GroupData } from '../lib/store';
import type { Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  onLeave: () => Promise<void>;
  onAddMeetup: (title: string, startsAtIso: string, goalId: string | null) => Promise<void>;
  onCompleteMeetup: (meetupId: string) => Promise<void>;
  onSetVote: (meetupId: string, answer: 'yes' | 'no') => Promise<void>;
  onOpenGoals: () => void;
  onOpenMember: (memberId: string) => void;
  prefs: NotifyPrefs;
  permission: NotificationPermission;
  supported: boolean;
  onEnable: () => Promise<void>;
  onDisable: () => void;
  onChangeHour: (hour: string) => void;
  /** Compétition entre groupes. */
  onOpenLeague: () => void;
  /** Réglages du profil et du groupe. */
  onUpdateMember: (patch: { name: string; emoji: string }) => Promise<void>;
  onRenameGroup: (name: string) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onDeleteGroup: () => Promise<void>;
};

const PROFILE_EMOJIS = ['🔥', '🐺', '🚀', '🦍', '👑', '🐍', '⚡', '🥷', '🧠', '🐉', '💎', '🦅'];

function defaultMeetupWhen(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Page Groupe, façon réglages : membres, code d’invitation, prochains objectifs, séances ensemble, rappels. */
export default function Group({
  session,
  data,
  onLeave,
  onAddMeetup,
  onCompleteMeetup,
  onSetVote,
  onOpenGoals,
  onOpenMember,
  prefs,
  permission,
  supported,
  onEnable,
  onDisable,
  onChangeHour,
  onOpenLeague,
  onUpdateMember,
  onRenameGroup,
  onRemoveMember,
  onDeleteGroup,
}: Props) {
  const me = session.member;
  const { members, checkins, contributions, goals, commitments, meetups, votes } = data;

  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  // Réglages : profil, nom du groupe, retrait d'un membre, suppression du groupe.
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState(me.name);
  const [profileEmoji, setProfileEmoji] = useState(me.emoji);
  const [savingProfile, setSavingProfile] = useState(false);
  const [groupNameOpen, setGroupNameOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState(session.group.name);
  const [renamingGroup, setRenamingGroup] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [showMeetupForm, setShowMeetupForm] = useState(false);
  const [meetupTitle, setMeetupTitle] = useState('');
  const [meetupWhen, setMeetupWhen] = useState(defaultMeetupWhen);
  const [meetupGoalId, setMeetupGoalId] = useState('');
  const [meetupError, setMeetupError] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const memberOf = (id: string) => members.find((m) => m.id === id);

  // Les 3 objectifs du groupe à suivre : d'abord ceux à finir sur la période, puis ceux déjà atteints.
  const nextGoals = [...groupGoals(goals)]
    .sort((a, b) => {
      const da = goalSummary(a, contributions).done ? 1 : 0;
      const db = goalSummary(b, contributions).done ? 1 : 0;
      if (da !== db) return da - db;
      return goalDueAt(a) - goalDueAt(b);
    })
    .slice(0, 3);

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

  const notifyActive = prefs.enabled && permission === 'granted';

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.group.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copie le code du groupe :', session.group.code);
    }
  };

  // Lien d'invitation : ouvre la page d'accueil puis l'app avec le code déjà rempli.
  const shareInvite = async () => {
    const link = `${window.location.origin}/?join=${session.group.code}`;
    const text = `Rejoins mon groupe sur Lock In (étude, sport, objectifs) avec le code ${session.group.code}.`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'Lock In', text, url: link });
        return;
      }
    } catch {
      // partage annulé ou indisponible : on copie le lien
    }
    try {
      await navigator.clipboard.writeText(link);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      window.prompt('Copie le lien d’invitation :', link);
    }
  };

  const creatorId = [...members].sort((a, b) => a.created_at.localeCompare(b.created_at))[0]?.id;

  const saveProfile = async () => {
    if (savingProfile) return;
    if (profileName.trim().length < 2) {
      setSettingsError('Ton pseudo doit faire au moins 2 lettres.');
      return;
    }
    setSavingProfile(true);
    setSettingsError(null);
    try {
      await onUpdateMember({ name: profileName.trim(), emoji: profileEmoji });
      setProfileOpen(false);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Profil non enregistré.');
    } finally {
      setSavingProfile(false);
    }
  };

  const saveGroupName = async () => {
    if (renamingGroup) return;
    if (newGroupName.trim().length < 2) {
      setSettingsError('Le nom du groupe doit faire au moins 2 caractères.');
      return;
    }
    setRenamingGroup(true);
    setSettingsError(null);
    try {
      await onRenameGroup(newGroupName.trim());
      setGroupNameOpen(false);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Nom non enregistré.');
    } finally {
      setRenamingGroup(false);
    }
  };

  const removeMember = async (memberId: string, name: string) => {
    if (removingId) return;
    const ok = window.confirm(`Retirer ${name} du groupe ? Son profil et ses lock ins seront supprimés.`);
    if (!ok) return;
    setRemovingId(memberId);
    setSettingsError(null);
    try {
      await onRemoveMember(memberId);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Retrait impossible.');
    } finally {
      setRemovingId(null);
    }
  };

  const deleteGroup = async () => {
    if (deletingGroup) return;
    const ok = window.confirm(
      'Supprimer le groupe ? Tous les membres, lock ins, objectifs et séances seront effacés pour tout le monde. Cette action est définitive.',
    );
    if (!ok) return;
    setDeletingGroup(true);
    setSettingsError(null);
    try {
      await onDeleteGroup();
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Suppression impossible.');
      setDeletingGroup(false);
    }
  };

  const leave = async () => {
    if (busy) return;
    const ok = window.confirm(
      'Quitter le groupe ? Ton profil, tes lock ins et tes parts seront supprimés définitivement. Ton code de secours ne servira plus.',
    );
    if (!ok) return;
    setBusy(true);
    try {
      await onLeave();
    } finally {
      setBusy(false);
    }
  };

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
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{session.group.name}</p>
          <h1>Groupe</h1>
        </div>
      </header>

      <section className="block">
        <div className="section-head">
          <h3>Le groupe</h3>
          <span>pts cette semaine</span>
        </div>
        <ul className="glist">
          {members.map((member) => {
            const score = averageScore(memberHex(data, member.id));
            const rank = rankOf(score);
            const week = weekPoints(checkins, contributions, member.id);
            return (
              <li key={member.id}>
                <button
                  type="button"
                  className="gmember gmember-btn"
                  onClick={() => onOpenMember(member.id)}
                  aria-label={`Voir le profil de ${member.name}`}
                >
                  <span className="gavatar" aria-hidden="true">
                    {member.emoji}
                  </span>
                  <span className="grow-main">
                    <strong className="grow-title">
                      {member.name}
                      {member.id === me.id ? ' · toi' : ''}
                    </strong>
                    <small>
                      Rang {rank} · {RANK_LABELS[rank]}
                    </small>
                  </span>
                  <span className="grow-side gmember-pts">
                    <strong>{week}</strong> pts
                  </span>
                  <span className="chev" aria-hidden="true">
                    ›
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {members.length === 0 && <p className="hint">Chargement des membres…</p>}
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Inviter</h3>
          {members.length > 0 && <span>{plural(members.length, 'membre')}</span>}
        </div>
        <div className="glist gcode">
          <div className="gcode-row">
            <div className="gcode-main">
              <span className="gcode-label">Code du groupe</span>
              <strong className="gcode-value">{session.group.code}</strong>
            </div>
            <button
              type="button"
              className={`pill-btn${copied ? ' on' : ''}`}
              aria-live="polite"
              onClick={() => void copyCode()}
            >
              {copied ? 'Copié ✓' : 'Copier'}
            </button>
          </div>
        </div>
        <button type="button" className="btn ghost share-invite" onClick={() => void shareInvite()}>
          {linkCopied ? 'Lien copié ✓' : 'Partager le lien d’invitation'}
        </button>
        <details className="qr-details">
          <summary>Afficher le QR code du groupe</summary>
          <div className="qr-box">
            <div
              className="qr-svg"
              // QR code généré sur l’appareil (aucun service externe, aucune donnée envoyée).
              dangerouslySetInnerHTML={{
                __html: qrSvg(`${window.location.origin}/?join=${session.group.code}`, {
                  size: 200,
                  margin: 2,
                  dark: '#000000',
                  light: 'none',
                }),
              }}
            />
            <span className="qr-caption">Scanner pour rejoindre {session.group.name}</span>
          </div>
        </details>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Compétition</h3>
          <span>entre groupes</span>
        </div>
        <button type="button" className="gmember gmember-btn" onClick={onOpenLeague}>
          <span className="gavatar" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 4h8v4a4 4 0 0 1-8 0zM8 5H5.5a2.5 2.5 0 0 0 2.5 4M16 5h2.5a2.5 2.5 0 0 1-2.5 4M12 12v4M8.5 20h7M10 16h4" />
            </svg>
          </span>
          <span className="grow-main">
            <strong className="grow-title">Classement des groupes</strong>
            <small>Vois où en est le groupe face aux autres groupes cette semaine</small>
          </span>
          <span className="chev" aria-hidden="true">
            ›
          </span>
        </button>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Prochains objectifs</h3>
          {nextGoals.length > 0 && (
            <button type="button" className="section-link" onClick={onOpenGoals}>
              Tout voir ›
            </button>
          )}
        </div>
        {nextGoals.length > 0 ? (
          <ul className="glist">
            {nextGoals.map((goal) => {
              const summary = goalSummary(goal, contributions);
              const approval = goalApproval(goal, members, commitments, me.id);
              const domain = goal.domain ?? 'group';
              const cadence = goal.period ? GOAL_PERIOD_LABELS[goal.period] : null;
              return (
                <li key={goal.id}>
                  <button type="button" className={`grow ${domainClass(domain)}`} onClick={onOpenGoals}>
                    <span className="pillar-dot" />
                    <span className="grow-main">
                      <strong className="grow-title">{goal.title}</strong>
                      <span className="grow-bar" aria-hidden="true">
                        <span style={{ width: `${Math.round(summary.ratio * 100)}%` }} />
                      </span>
                      <small>
                        {formatAmount(summary.progress)}/{formatAmount(summary.target)} {goal.unit}
                        {approval.allEngaged ? (cadence ? ` · ${cadence}` : ` · ${GOAL_DOMAINS[domain].label}`) : ` · ${approval.label}`}
                        {!approval.allEngaged && !approval.iCommitted && <span className="need"> · à toi de voter</span>}
                      </small>
                    </span>
                    <span className={`grow-side${summary.done ? ' done' : ''}`}>{goalDeadlineLabel(goal, summary.done)}</span>
                    <span className="chev" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <button type="button" className="add-row" onClick={onOpenGoals}>
            <span className="add-plus" aria-hidden="true">
              ＋
            </span>
            Proposer un objectif
          </button>
        )}
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Séances ensemble</h3>
          <span>{upcoming.length > 0 ? `${upcoming.length} à venir` : 'à organiser'}</span>
        </div>

        {upcoming.length === 0 && !showMeetupForm && (
          <p className="hint">Course, muscu, CDI… Chacun répond oui ou non.</p>
        )}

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
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Réglages</h3>
          <span>profil et groupe</span>
        </div>
        <div className="card stack settings-card">
          {settingsError && (
            <p className="error" role="alert">
              {settingsError}
            </p>
          )}

          {profileOpen ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void saveProfile();
              }}
            >
              <span className="part-label">Mon pseudo et mon emoji</span>
              <label className="field">
                <span>Pseudo</span>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  maxLength={16}
                  autoFocus
                />
              </label>
              <div className="field">
                <span>Emoji</span>
                <div className="emoji-grid">
                  {PROFILE_EMOJIS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className={`emoji-btn${profileEmoji === item ? ' active' : ''}`}
                      onClick={() => setProfileEmoji(item)}
                      aria-label={`Emoji ${item}`}
                      aria-pressed={profileEmoji === item}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
              <div className="row">
                <button type="submit" className="btn primary" disabled={savingProfile}>
                  {savingProfile ? 'Enregistrement…' : 'Enregistrer'}
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setProfileOpen(false);
                    setProfileName(me.name);
                    setProfileEmoji(me.emoji);
                  }}
                  disabled={savingProfile}
                >
                  Annuler
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="settings-row"
              onClick={() => {
                setProfileName(me.name);
                setProfileEmoji(me.emoji);
                setProfileOpen(true);
                setSettingsError(null);
              }}
            >
              <span className="settings-main">
                <strong>Mon profil</strong>
                <small>
                  {me.emoji} {me.name} · modifier le pseudo et l’emoji
                </small>
              </span>
              <span className="chev" aria-hidden="true">
                ›
              </span>
            </button>
          )}

          <hr className="settings-sep" />

          {groupNameOpen ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void saveGroupName();
              }}
            >
              <span className="part-label">Nom du groupe</span>
              <label className="field">
                <span>Nom du groupe</span>
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  maxLength={24}
                  autoFocus
                />
              </label>
              <div className="row">
                <button type="submit" className="btn primary" disabled={renamingGroup}>
                  {renamingGroup ? 'Enregistrement…' : 'Renommer'}
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setGroupNameOpen(false);
                    setNewGroupName(session.group.name);
                  }}
                  disabled={renamingGroup}
                >
                  Annuler
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="settings-row"
              onClick={() => {
                setNewGroupName(session.group.name);
                setGroupNameOpen(true);
                setSettingsError(null);
              }}
            >
              <span className="settings-main">
                <strong>Nom du groupe</strong>
                <small>{session.group.name} · renommer le groupe</small>
              </span>
              <span className="chev" aria-hidden="true">
                ›
              </span>
            </button>
          )}

          {members.filter((m) => m.id !== me.id).length > 0 && (
            <>
              <hr className="settings-sep" />
              <div className="stack settings-members">
                <span className="part-label">Membres</span>
                <ul className="settings-members-list">
                  {members
                    .filter((m) => m.id !== me.id)
                    .map((member) => (
                      <li key={member.id}>
                        <span className="settings-member-name">
                          {member.emoji} {member.name}
                        </span>
                        {member.id === creatorId ? (
                          <span className="hint">créateur</span>
                        ) : (
                          <button
                            type="button"
                            className="pill-btn ghost"
                            onClick={() => void removeMember(member.id, member.name)}
                            disabled={removingId === member.id}
                          >
                            {removingId === member.id ? 'Retrait…' : 'Retirer'}
                          </button>
                        )}
                      </li>
                    ))}
                </ul>
                <p className="hint">Retirer un membre supprime son profil et ses lock ins.</p>
              </div>
            </>
          )}
        </div>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Rappels</h3>
          <span>alertes</span>
        </div>
        <div className="card stack">
          {!supported ? (
            <p className="hint">Ce navigateur ne propose pas les notifications. Les rappels restent visibles dans l’app.</p>
          ) : notifyActive ? (
            <>
              <p className="note success">Notifications activées.</p>
              <label className="field reminder-field">
                <span>Rappel du soir</span>
                <input type="time" value={prefs.reminderHour} onChange={(e) => onChangeHour(e.target.value)} />
              </label>
              <p className="hint">
                Tu reçois une alerte pour les lock ins des potes, les objectifs atteints et le rappel du soir, même app
                fermée.
              </p>
              <button type="button" className="btn ghost" onClick={onDisable}>
                Désactiver les notifications
              </button>
            </>
          ) : (
            <>
              {permission === 'denied' && (
                <p className="hint">
                  Les notifications sont bloquées pour ce site. Autorise-les dans les réglages du navigateur, puis reviens
                  ici.
                </p>
              )}
              {permission !== 'denied' && (
                <button type="button" className="btn primary" onClick={() => void onEnable()}>
                  Activer les notifications
                </button>
              )}
              <p className="hint">
                Lock ins des potes, objectifs atteints et rappel du soir (par défaut à 20 h), même app fermée.
              </p>
            </>
          )}
        </div>
      </section>

      {me.id === creatorId && (
        <>
          <button type="button" className="danger-row" onClick={() => void deleteGroup()} disabled={deletingGroup}>
            {deletingGroup ? 'Suppression…' : 'Supprimer le groupe'}
          </button>
          <p className="hint center">Supprimer le groupe efface tout pour tout le monde. Pour partir seul, utilise « Quitter le groupe ».</p>
        </>
      )}

      <button type="button" className="danger-row" onClick={() => void leave()} disabled={busy}>
        {busy ? 'Départ…' : 'Quitter le groupe'}
      </button>

      {store.mode === 'local' && (
        <p className="mode-note">Mode démo local : les données restent sur ce téléphone.</p>
      )}
    </>
  );
}
