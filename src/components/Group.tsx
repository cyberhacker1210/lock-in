import { useState } from 'react';
import Feed from './Feed';
import { RANK_LABELS, averageScore, memberHex, rankOf } from '../lib/hex';
import { plural, weekPoints } from '../lib/logic';
import type { NotifyPrefs } from '../lib/notify';
import { qrSvg } from '../lib/qr';
import { store, type GroupData } from '../lib/store';
import type { Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  onLeave: () => Promise<void>;
  onOpenMember: (memberId: string) => void;
  prefs: NotifyPrefs;
  permission: NotificationPermission;
  supported: boolean;
  onEnable: () => Promise<void>;
  onDisable: () => void;
  onChangeHour: (hour: string) => void;
  /** Réglages du profil et du groupe. */
  onUpdateMember: (patch: { name: string; emoji: string }) => Promise<void>;
  onRenameGroup: (name: string) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onDeleteGroup: () => Promise<void>;
};

const PROFILE_EMOJIS = ['🔥', '🐺', '🚀', '🦍', '👑', '🐍', '⚡', '🥷', '🧠', '🐉', '💎', '🦅'];

/** Page Groupe : membres, invitation, puis activité, rappels et réglages repliés. */
export default function Group({
  session,
  data,
  onLeave,
  onOpenMember,
  prefs,
  permission,
  supported,
  onEnable,
  onDisable,
  onChangeHour,
  onUpdateMember,
  onRenameGroup,
  onRemoveMember,
  onDeleteGroup,
}: Props) {
  const me = session.member;
  const { members, checkins, contributions } = data;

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

  // Membres classés par points de la semaine (le premier du groupe en tête).
  const rankedMembers = members
    .map((member) => {
      const score = averageScore(memberHex(data, member.id));
      return {
        member,
        rank: rankOf(score),
        week: weekPoints(checkins, contributions, member.id),
      };
    })
    .sort((a, b) => b.week - a.week || a.member.name.localeCompare(b.member.name));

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
        </div>
        <ul className="glist">
          {rankedMembers.map(({ member, rank, week }, index) => (
            <li key={member.id}>
              <button
                type="button"
                className="gmember gmember-btn"
                onClick={() => onOpenMember(member.id)}
                aria-label={`${index + 1}. ${member.name}${member.id === me.id ? ' (toi)' : ''} · rang ${rank} · ${week} pts cette semaine`}
              >
                <span className="gavatar" aria-hidden="true">
                  {member.emoji}
                </span>
                <span className="grow-main">
                  <strong className="grow-title">
                    {index + 1}. {member.name}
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
          ))}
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

      <details className="disclosure">
        <summary>
          <span>Activité du groupe</span>
          <small>{plural(checkins.length, 'lock in')}</small>
        </summary>
        <div className="disclosure-body">
          <Feed session={session} data={data} onOpenMember={onOpenMember} />
        </div>
      </details>

      <details className="disclosure">
        <summary>
          <span>Rappels</span>
          <small>{!supported ? 'indisponibles' : notifyActive ? 'activés' : 'désactivés'}</small>
        </summary>
        <div className="disclosure-body">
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
      </details>

      <details className="disclosure">
        <summary>
          <span>Réglages</span>
          <small>profil et groupe</small>
        </summary>
        <div className="disclosure-body">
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
      </details>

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
