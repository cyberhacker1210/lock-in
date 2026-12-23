import { useState, type FormEvent } from 'react';
import { DEFAULT_TARGET, ZERO_HEX, initHexState, memberHex, type HexScores } from '../lib/hex';
import { LOCAL_DEMO_CODE, store } from '../lib/store';
import type { Session } from '../types';

const EMOJIS = ['🔥', '🐺', '🚀', '🦍', '👑', '🐍', '⚡', '🥷', '🧠', '🐉', '💎', '🦅'];
const STEPS_TOTAL = 3;

type Step = 'welcome' | 'account' | 'create' | 'join' | 'recover';

type Props = {
  onDone: (session: Session) => void;
  /** Code de groupe déjà connu (lien d'invitation). */
  initialJoinCode?: string;
  /** Bouton mis en avant à l'écran d'accueil : « Créer mon groupe » ou « Rejoindre un groupe ». */
  initialMode?: 'create' | 'join';
  /** Étape de départ : « recover » ouvre directement la récupération d'un compte. */
  initialStep?: 'welcome' | 'recover';
  /** Retour à la page d'accueil publique. */
  onExit?: () => void;
};

function StepHead({ step, label, onBack }: { step?: number; label: string; onBack?: () => void }) {
  return (
    <div className="ob-progress">
      <div className="ob-progress-row">
        <span>{step ? `Étape ${step} sur ${STEPS_TOTAL} · ${label}` : label}</span>
        {onBack && (
          <button type="button" className="ob-back" onClick={onBack}>
            Retour
          </button>
        )}
      </div>
      {step && (
        <div className="ob-dots" aria-hidden="true">
          {Array.from({ length: STEPS_TOTAL }, (_, i) => i + 1).map((n) => (
            <span key={n} className={`ob-dot${n <= step ? ' on' : ''}`} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Onboarding({ onDone, initialJoinCode, initialMode, initialStep, onExit }: Props) {
  const [step, setStep] = useState<Step>(initialStep ?? 'welcome');
  const [flow, setFlow] = useState<'create' | 'join'>(initialMode ?? 'create');
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [groupName, setGroupName] = useState('');
  const [code, setCode] = useState(initialJoinCode ?? '');
  // Code de secours : retrouver son profil sur un autre appareil.
  const [recoverCode, setRecoverCode] = useState('');
  const [recovering, setRecovering] = useState(false);
  // Connexion par e-mail + mot de passe (alternative au code de secours).
  const [recoverMode, setRecoverMode] = useState<'code' | 'email'>('code');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  // Création du compte (e-mail + mot de passe) avant de créer ou rejoindre un groupe.
  const [accEmail, setAccEmail] = useState('');
  const [accPassword, setAccPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cleanName = name.trim();
  const canGo = cleanName.length >= 2;

  // Fin d'inscription : on enregistre l'hexagone de départ, puis on entre dans l'app.
  const finish = async (session: Session) => {
    let startScores: HexScores = { ...ZERO_HEX };
    try {
      const data = await store.fetchAll(session.group.id);
      startScores = memberHex(data, session.member.id);
    } catch {
      // Données illisibles : on part de zéro.
    }
    initHexState(session.member.id, startScores, { ...DEFAULT_TARGET });
    onDone(session);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGo || groupName.trim().length < 2 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await store.createGroup({ groupName, name: cleanName, emoji });
      await finish(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.');
      setBusy(false);
    }
  };

  const joinWith = async (joinCode: string) => {
    if (!canGo || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await store.joinGroup({ code: joinCode, name: cleanName, emoji });
      await finish(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.');
      setBusy(false);
    }
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!canGo || code.trim().length < 4 || busy) return;
    void joinWith(code);
  };

  const recoverProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (recovering || recoverCode.trim().length < 6) return;
    setRecovering(true);
    setError(null);
    try {
      const session = await store.recover(recoverCode);
      onDone(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code de secours introuvable.');
      setRecovering(false);
    }
  };

  // Compte créé avant l'inscription : e-mail + mot de passe ajoutés au compte de cet appareil.
  const createAccountAndContinue = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (accEmail.trim().length < 5 || accPassword.length < 8) return;
    setBusy(true);
    setError(null);
    try {
      await store.createAccount(accEmail, accPassword);
      setAccPassword('');
      setStep(flow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compte non créé. Réessaie ou continue sans compte.');
    } finally {
      setBusy(false);
    }
  };

  const recoverWithEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (recovering || loginEmail.trim().length < 5 || loginPassword.length < 1) return;
    setRecovering(true);
    setError(null);
    try {
      const session = await store.signInWithPassword(loginEmail, loginPassword);
      onDone(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connexion impossible.');
      setRecovering(false);
    }
  };

  const stepNumber = step === 'account' ? 2 : 3;
  const stepLabel =
    step === 'account'
      ? 'Ton compte'
      : step === 'create'
        ? 'Ton groupe'
        : step === 'join'
          ? 'Ton groupe'
          : 'Retrouver mon profil';

  const backFromGroup = () => {
    setError(null);
    setBusy(false);
    setRecoverCode('');
    if (step === 'recover' && initialStep !== 'recover') {
      setStep('welcome');
      return;
    }
    setStep('account');
  };

  return (
    <div className={`onboarding${step === 'welcome' ? '' : ' ob-flow'}`}>
      {onExit && (step === 'welcome' || (step === 'recover' && initialStep === 'recover')) && (
        <button type="button" className="ob-exit" onClick={onExit}>
          {step === 'welcome' ? '← Découvrir Lock In' : '← Retour à l’accueil'}
        </button>
      )}

      <div className="brand">
        <div className="brand-logo">L</div>
        <h1>LOCK IN</h1>
        <p>Étude, sport, objectifs. Ensemble, chaque jour.</p>
      </div>

      {step !== 'welcome' && (
        <StepHead
          step={step === 'recover' ? undefined : stepNumber}
          label={stepLabel}
          onBack={
            step === 'recover' && initialStep === 'recover'
              ? undefined
              : step === 'account'
                ? () => {
                    setError(null);
                    setBusy(false);
                    setStep('welcome');
                  }
                : backFromGroup
          }
        />
      )}

      {step === 'welcome' && (
        <div className="stack">
          {initialJoinCode ? (
            <p className="note success">
              Tu es invité à rejoindre un groupe. Entre ton pseudo et ton emoji, puis touche « Rejoindre le groupe » : le
              code {initialJoinCode} est déjà rempli.
            </p>
          ) : (
            <p className="hint center">Crée ton groupe ou rejoins tes potes. Tout se règle ensuite dans l’app, en un geste.</p>
          )}
          <label className="field">
            <span>Ton pseudo</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex : Léo"
              maxLength={16}
              autoComplete="nickname"
              enterKeyHint="next"
            />
          </label>
          <div className="field">
            <span>Ton emoji</span>
            <div className="emoji-grid">
              {EMOJIS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`emoji-btn${emoji === item ? ' active' : ''}`}
                  onClick={() => setEmoji(item)}
                  aria-label={`Emoji ${item}`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="stack">
            {initialJoinCode && (
              <button
                type="button"
                className="btn primary"
                disabled={!canGo}
                onClick={() => {
                  setError(null);
                  setFlow('join');
                  setStep('account');
                }}
              >
                Rejoindre le groupe
              </button>
            )}
            {!initialJoinCode && initialMode === 'join' && (
              <button
                type="button"
                className="btn primary"
                disabled={!canGo}
                onClick={() => {
                  setError(null);
                  setFlow('join');
                  setStep('account');
                }}
              >
                Rejoindre un groupe
              </button>
            )}
            <button
              type="button"
              className={initialJoinCode || initialMode === 'join' ? 'btn' : 'btn primary'}
              disabled={!canGo}
              onClick={() => {
                setError(null);
                setFlow('create');
                setStep('account');
              }}
            >
              Créer un groupe
            </button>
            {!initialJoinCode && initialMode !== 'join' && (
              <button
                type="button"
                className="btn"
                disabled={!canGo}
                onClick={() => {
                  setError(null);
                  setFlow('join');
                  setStep('account');
                }}
              >
                Rejoindre un groupe
              </button>
            )}
          </div>
          {!canGo && cleanName.length > 0 && <p className="hint">2 lettres minimum.</p>}
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setError(null);
              setRecoverCode('');
              setStep('recover');
            }}
          >
            J’ai déjà un compte · Retrouver mon profil
          </button>
        </div>
      )}

      {step === 'account' && (
        <form className="stack" onSubmit={(e) => void createAccountAndContinue(e)}>
          <p className="hint">
            Optionnel : ajoute un e-mail pour retrouver ton profil sur un autre téléphone. Sinon, tu peux continuer sans
            compte.
          </p>
          <label className="field">
            <span>E-mail</span>
            <input
              type="email"
              value={accEmail}
              onChange={(e) => setAccEmail(e.target.value)}
              placeholder="prenom@exemple.fr"
              autoComplete="email"
              inputMode="email"
              autoFocus
            />
          </label>
          <label className="field">
            <span>Mot de passe</span>
            <input
              type="password"
              value={accPassword}
              onChange={(e) => setAccPassword(e.target.value)}
              placeholder="8 caractères minimum"
              autoComplete="new-password"
            />
          </label>
          {error && <p className="note error">{error}</p>}
          <button
            type="submit"
            className="btn primary"
            disabled={busy || accEmail.trim().length < 5 || accPassword.length < 8}
          >
            {busy ? 'Création…' : 'Créer mon compte'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setError(null);
              setAccPassword('');
              setStep(flow);
            }}
          >
            Continuer sans compte
          </button>
        </form>
      )}

      {step === 'create' && (
        <form className="stack" onSubmit={(e) => void handleCreate(e)}>
          <p className="hint">
            Tu seras le premier membre ({emoji} {cleanName}). Tes potes rejoindront le groupe avec son code.
          </p>
          <label className="field">
            <span>Nom du groupe</span>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Ex : Les 3 lockés"
              maxLength={24}
              autoFocus
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button type="submit" className="btn primary" disabled={groupName.trim().length < 2 || busy}>
            {busy ? 'Création…' : 'Créer mon groupe'}
          </button>
        </form>
      )}

      {step === 'recover' && (
        <form
          className="stack"
          onSubmit={(e) => void (recoverMode === 'code' ? recoverProfile(e) : recoverWithEmail(e))}
        >
          <p className="hint">
            {initialStep === 'recover'
              ? 'Content de te revoir. Retrouve ton profil, ta série et tes points sur ce téléphone.'
              : 'Retrouve ton profil, ta série et tes points sur ce téléphone.'}
          </p>
          <div className="row" role="group" aria-label="Moyen de connexion">
            <button
              type="button"
              className={`btn small ${recoverMode === 'code' ? 'primary' : 'ghost'}`}
              aria-pressed={recoverMode === 'code'}
              onClick={() => {
                setRecoverMode('code');
                setError(null);
              }}
            >
              Code de secours
            </button>
            <button
              type="button"
              className={`btn small ${recoverMode === 'email' ? 'primary' : 'ghost'}`}
              aria-pressed={recoverMode === 'email'}
              onClick={() => {
                setRecoverMode('email');
                setError(null);
              }}
            >
              E-mail et mot de passe
            </button>
          </div>
          {recoverMode === 'code' ? (
            <>
              <label className="field">
                <span>Code de secours</span>
                <input
                  type="text"
                  className="code-input"
                  value={recoverCode}
                  onChange={(e) => setRecoverCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="ABCDE23456"
                  maxLength={12}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  autoFocus
                />
              </label>
              <p className="hint">Code à retrouver dans Profil → Code de secours.</p>
              {error && <p className="error">{error}</p>}
              <button type="submit" className="btn primary" disabled={recoverCode.trim().length < 6 || recovering}>
                {recovering ? 'Recherche…' : 'Retrouver mon profil'}
              </button>
            </>
          ) : (
            <>
              <label className="field">
                <span>E-mail</span>
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="prenom@exemple.fr"
                  autoComplete="email"
                  inputMode="email"
                  autoFocus
                />
              </label>
              <label className="field">
                <span>Mot de passe</span>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </label>
              <p className="hint">À activer d’abord dans Profil → Connexion e-mail sur ton téléphone habituel.</p>
              {error && <p className="error">{error}</p>}
              <button
                type="submit"
                className="btn primary"
                disabled={loginEmail.trim().length < 5 || loginPassword.length < 1 || recovering}
              >
                {recovering ? 'Connexion…' : 'Se connecter'}
              </button>
            </>
          )}
        </form>
      )}

      {step === 'join' && (
        <form className="stack" onSubmit={handleJoin}>
          <p className="hint">
            Entre le code que ton pote t’a partagé ({emoji} {cleanName}).
          </p>
          <label className="field">
            <span>Code du groupe</span>
            <input
              type="text"
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="ABCDE"
              maxLength={6}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button type="submit" className="btn primary" disabled={code.trim().length < 4 || busy}>
            {busy ? 'Connexion…' : 'Rejoindre le groupe'}
          </button>
          {store.mode === 'local' && (
            <button type="button" className="btn" disabled={busy} onClick={() => void joinWith(LOCAL_DEMO_CODE)}>
              Essayer le groupe de démo
            </button>
          )}
        </form>
      )}

      {store.mode === 'local' && step !== 'welcome' && step !== 'account' && (
        <p className="mode-note">
          Mode démo local : les données restent sur ce téléphone. Pour partager avec tes potes, branche Supabase.
        </p>
      )}
    </div>
  );
}
