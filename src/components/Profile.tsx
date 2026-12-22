import { useEffect, useState, type FormEvent } from 'react';
import Hexagon from './Hexagon';
import HexTargetEditor from './HexTargetEditor';
import {
  DEFAULT_TARGET,
  HEX_AXES,
  RANK_LABELS,
  averageScore,
  cleanScores,
  loadHexState,
  memberHex,
  nextRank,
  pts,
  rankOf,
  saveHexTarget,
  type HexAxis,
  type HexScores,
} from '../lib/hex';
import { isoWeekKey } from '../lib/logic';
import { store, type GroupData } from '../lib/store';
import type { Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  onExportData: () => void;
  onDeleteData: () => Promise<void>;
  onOpenPrivacy: () => void;
};

function weekLabel(week: string, now: Date): string {
  if (week === isoWeekKey(now)) return 'Cette semaine';
  const [y, m, d] = week.split('-').map(Number);
  if (!y || !m || !d) return week;
  const date = new Date(y, m - 1, d);
  return `Semaine du ${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
}

export default function Profile({ session, data, onExportData, onDeleteData, onOpenPrivacy }: Props) {
  const me = session.member;
  const now = new Date();

  // Code de secours et données personnelles.
  const [recovery, setRecovery] = useState<string | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  // Connexion par e-mail + mot de passe (retrouver son profil sur un autre téléphone).
  const [loginEmail, setLoginEmail] = useState<string | null>(null);
  const [loginInputEmail, setLoginInputEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginSaved, setLoginSaved] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    store
      .myLoginEmail()
      .then((email) => {
        if (alive && email) {
          setLoginEmail(email);
          setLoginInputEmail(email);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const saveLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (loginBusy) return;
    setLoginError(null);
    setLoginSaved(null);
    setLoginBusy(true);
    try {
      const email = await store.setLoginEmail(loginInputEmail, loginPassword);
      setLoginEmail(email);
      setLoginInputEmail('');
      setLoginPassword('');
      setLoginSaved('Connexion e-mail active. Garde ton mot de passe secret.');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Connexion e-mail non enregistrée. Réessaie.');
    } finally {
      setLoginBusy(false);
    }
  };
  const [deletingData, setDeletingData] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const current = memberHex(data, me.id, now.getTime());

  // Petit état local pour rafraîchir l'écran quand on bouge la cible.
  const [, setTick] = useState(0);
  const overall = averageScore(current);
  const rank = rankOf(overall);
  const next = nextRank(overall);

  // Lecture seule : le départ et l'historique sont enregistrés par l'app au chargement des données.
  const state = loadHexState(me.id);
  const start = state?.start ?? { at: now.getTime(), score: overall, rank, scores: current };
  const target = state?.target ?? DEFAULT_TARGET;
  const history = state?.history ?? [];
  const startScore = averageScore(start.scores);
  const delta = overall - startScore;
  const targetScore = averageScore(target);
  const targetRank = rankOf(targetScore);

  const updateTarget = (axis: HexAxis, value: number) => {
    const nextTarget: HexScores = cleanScores({ ...target, [axis]: value }, DEFAULT_TARGET);
    saveHexTarget(me.id, nextTarget);
    setTick((n) => n + 1);
  };

  const resetTarget = () => {
    saveHexTarget(me.id, { ...DEFAULT_TARGET });
    setTick((n) => n + 1);
  };

  const showRecoveryCode = async () => {
    if (recoveryBusy) return;
    setRecoveryBusy(true);
    setRecoveryError(null);
    try {
      setRecovery(await store.getRecoveryCode(me.id));
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : 'Code de secours indisponible.');
    } finally {
      setRecoveryBusy(false);
    }
  };

  const copyRecoveryCode = async () => {
    if (!recovery) return;
    try {
      await navigator.clipboard.writeText(recovery);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      window.prompt('Copie ton code de secours :', recovery);
    }
  };

  const deleteMyData = async () => {
    if (deletingData) return;
    const ok = window.confirm(
      'Supprimer tes données ? Ton profil, tes lock ins et ton compte e-mail seront effacés définitivement. Tu pourras recréer un compte avec le même e-mail.',
    );
    if (!ok) return;
    setDeletingData(true);
    setDeleteError(null);
    try {
      await onDeleteData();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Suppression impossible pour le moment. Réessaie.');
    } finally {
      setDeletingData(false);
    }
  };

  const ordered = [...history].sort((a, b) => b.week.localeCompare(a.week));

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{session.group.name}</p>
          <h1>Profil</h1>
        </div>
      </header>

      <section className="card hex-hero">
        <span className={`rank-badge rank-${rank.toLowerCase()}`}>{rank}</span>
        <div className="hex-hero-body">
          <p className="pill-label">Ton rang</p>
          <strong className="hex-rank-title">{RANK_LABELS[rank]}</strong>
          <p className="hint">
            {overall}/100 · moyenne de l’hexagone
            {next ? ` · encore ${pts(next.need)} pour le rang ${next.rank} (${RANK_LABELS[next.rank]})` : ' · rang maximum atteint'}
          </p>
          <p className="hint">
            Départ {startScore} → aujourd’hui {overall} ({delta >= 0 ? '+' : ''}
            {delta})
          </p>
        </div>
      </section>

      <section className="card stack hex-card">
        <Hexagon current={current} target={target} start={start.scores} ranks />
        <div className="hex-legend">
          <span>
            <i className="lg current" />
            Aujourd’hui
          </span>
          <span>
            <i className="lg target" />
            Cible
          </span>
          <span>
            <i className="lg start" />
            Départ
          </span>
        </div>
        <p className="hint center">
          Cible : rang {targetRank} · {RANK_LABELS[targetRank]} ({targetScore}/100)
        </p>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Détail</h3>
          <span>2 dernières semaines</span>
        </div>
        <ul className="hex-axes">
          {HEX_AXES.map((axis) => {
            const value = current[axis.key];
            const axisRank = rankOf(value);
            const t = target[axis.key];
            return (
              <li key={axis.key}>
                <div className="hex-axis-head">
                  <strong>{axis.label}</strong>
                  <span className={`rank-pill rank-${axisRank.toLowerCase()}`}>{axisRank}</span>
                </div>
                <div className="hex-bar" aria-hidden="true">
                  <span style={{ width: `${value}%` }} />
                  <i className="hex-bar-target" style={{ left: `${t}%` }} />
                </div>
                <small>
                  {axis.hint} Toi : {value}/100 · cible : {t}/100 ({rankOf(t)}).
                </small>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Ta cible</h3>
          <span>bouge les curseurs</span>
        </div>
        <div className="card stack">
          <HexTargetEditor scores={target} onChange={updateTarget} />
          <p className="hint">
            L’hexagone en or montre où tu veux arriver : rang {targetRank} · {RANK_LABELS[targetRank]}. Il change tout de suite
            sur le graphique.
          </p>
          <button type="button" className="btn ghost small" onClick={resetTarget}>
            Remettre la cible par défaut
          </button>
        </div>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Sauvegarde</h3>
          <span>autre téléphone</span>
        </div>
        <div className="card stack">
          <p className="hint">
            Ton profil est lié à ce téléphone. Note ton code de secours : il te permet de retrouver ton profil, ta série et
            tes points si tu changes d’appareil ou vides les données du navigateur.
          </p>
          {recovery ? (
            <>
              <div className="recovery-code" aria-label="Code de secours">
                {recovery}
              </div>
              <div className="row">
                <button type="button" className="btn primary small" onClick={() => void copyRecoveryCode()}>
                  {codeCopied ? 'Copié ✓' : 'Copier le code'}
                </button>
              </div>
              <p className="hint">
                Garde-le secret : toute personne qui a ce code peut reprendre ton profil. Pour l’utiliser sur un autre
                appareil : « J’ai déjà un compte » sur la page d’accueil, puis entre ce code.
              </p>
            </>
          ) : (
            <button type="button" className="btn ghost" onClick={() => void showRecoveryCode()} disabled={recoveryBusy}>
              {recoveryBusy ? 'Préparation…' : 'Afficher mon code de secours'}
            </button>
          )}
          {recoveryError && (
            <p className="error" role="alert">
              {recoveryError}
            </p>
          )}
        </div>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Connexion e-mail</h3>
          <span>autre téléphone</span>
        </div>
        <div className="card stack">
          {loginEmail ? (
            <p className="hint">
              Connexion active avec <strong>{loginEmail}</strong>. Sur un autre téléphone : « J’ai déjà un compte » puis
              « E-mail et mot de passe » sur l’écran de connexion. Pour changer de mot de passe, saisis-en un nouveau
              ci-dessous. Mot de passe oublié : le code de secours permet de retrouver ton profil.
            </p>
          ) : (
            <p className="hint">
              Ajoute un e-mail et un mot de passe pour retrouver ton profil sur n’importe quel téléphone, sans code de
              secours.
            </p>
          )}
          <form className="stack" onSubmit={(e) => void saveLogin(e)}>
            <label className="field">
              <span>E-mail</span>
              <input
                type="email"
                value={loginInputEmail}
                onChange={(e) => setLoginInputEmail(e.target.value)}
                placeholder="prenom@exemple.fr"
                autoComplete="email"
                inputMode="email"
                maxLength={120}
              />
            </label>
            <label className="field">
              <span>{loginEmail ? 'Nouveau mot de passe' : 'Mot de passe'}</span>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="8 caractères minimum"
                autoComplete="new-password"
                maxLength={100}
              />
            </label>
            {loginError && (
              <p className="error" role="alert">
                {loginError}
              </p>
            )}
            {loginSaved && <p className="hint">{loginSaved}</p>}
            <button
              type="submit"
              className="btn ghost"
              disabled={loginBusy || loginInputEmail.trim().length < 5 || loginPassword.length < 8}
            >
              {loginBusy ? 'Enregistrement…' : loginEmail ? 'Modifier la connexion' : 'Activer la connexion e-mail'}
            </button>
          </form>
        </div>
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Données et confidentialité</h3>
          <span>tes choix</span>
        </div>
        <div className="card stack">
          <button type="button" className="settings-row" onClick={onExportData}>
            <span className="settings-main">
              <strong>Exporter mes données</strong>
              <small>Télécharge un fichier avec ton profil, tes lock ins et tes objectifs</small>
            </span>
            <span className="chev" aria-hidden="true">
              ›
            </span>
          </button>
          <hr className="settings-sep" />
          <button type="button" className="settings-row" onClick={onOpenPrivacy}>
            <span className="settings-main">
              <strong>Confidentialité et données</strong>
              <small>Ce qui est stocké, où, et comment tout effacer</small>
            </span>
            <span className="chev" aria-hidden="true">
              ›
            </span>
          </button>
        </div>
        <button type="button" className="danger-row" onClick={() => void deleteMyData()} disabled={deletingData}>
          {deletingData ? 'Suppression…' : 'Supprimer mes données'}
        </button>
        {deleteError && (
          <p className="error" role="alert">
            {deleteError}
          </p>
        )}
      </section>

      <section className="block">
        <div className="section-head">
          <h3>Évolution</h3>
          <span>chaque semaine</span>
        </div>
        {ordered.length <= 1 ? (
          <p className="hint">
            Ton hexagone se met à jour tout seul avec tes lock ins. Chaque semaine, ton score est noté ici pour voir le
            chemin parcouru depuis ton départ.
          </p>
        ) : (
          <ul className="hex-history">
            {ordered.map((entry, index) => {
              const score = averageScore(entry.scores);
              const r = rankOf(score);
              const prev = ordered[index + 1];
              const diff = prev ? score - averageScore(prev.scores) : 0;
              return (
                <li key={entry.week}>
                  <span className="h-week">{weekLabel(entry.week, now)}</span>
                  <span className={`rank-pill rank-${r.toLowerCase()}`}>{r}</span>
                  <span className="h-score">{score}</span>
                  <span className={`h-delta${diff > 0 ? ' up' : ''}`}>
                    {prev ? `${diff > 0 ? '+' : ''}${diff}` : 'départ'}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="hint">
          L’hexagone regarde les 2 dernières semaines : continue de lock in pour le faire grandir. Départ enregistré le{' '}
          {new Date(start.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} ({startScore}/100).
        </p>
      </section>
    </>
  );
}
