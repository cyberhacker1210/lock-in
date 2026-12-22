import { useState, type FormEvent } from 'react';
import Hexagon from './Hexagon';
import HexTargetEditor from './HexTargetEditor';
import {
  GOAL_DOMAINS,
  GOAL_DOMAIN_ORDER,
  GOAL_PRESETS,
  SPORT_RHYTHMS,
  SPORT_TYPES,
  STUDY_RHYTHMS,
  domainClass,
} from '../lib/catalog';
import { clearOnboardingDraft, loadOnboardingDraft, saveOnboardingDraft, type JoinGoal, type OnboardingStep } from '../lib/draft';
import {
  DEFAULT_TARGET,
  RANK_LABELS,
  ZERO_HEX,
  averageScore,
  cleanScores,
  initHexState,
  memberHex,
  rankOf,
  type HexAxis,
  type HexScores,
} from '../lib/hex';
import {
  GOAL_PERIOD_LABELS,
  dateKeyPlus,
  formatAmount,
  goalPeriodDays,
  goalSummary,
  groupGoals,
  isGoalFinished,
} from '../lib/logic';
import { saveProfile } from '../lib/profile';
import { LOCAL_DEMO_CODE, store } from '../lib/store';
import type { Session } from '../types';

const EMOJIS = ['🔥', '🐺', '🚀', '🦍', '👑', '🐍', '⚡', '🥷', '🧠', '🐉', '💎', '🦅'];
const STEPS_TOTAL = 6;

type Step = 'welcome' | 'account' | 'create' | 'join' | 'recover' | 'baseline' | 'hex' | 'goals' | 'commit';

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

function StepHead({ step, label, onBack }: { step: number; label: string; onBack?: () => void }) {
  return (
    <div className="ob-progress">
      <div className="ob-progress-row">
        <span>
          Étape {step} sur {STEPS_TOTAL} · {label}
        </span>
        {onBack && (
          <button type="button" className="ob-back" onClick={onBack}>
            Retour
          </button>
        )}
      </div>
      <div className="ob-dots" aria-hidden="true">
        {Array.from({ length: STEPS_TOTAL }, (_, i) => i + 1).map((n) => (
          <span key={n} className={`ob-dot${n <= step ? ' on' : ''}`} />
        ))}
      </div>
    </div>
  );
}

export default function Onboarding({ onDone, initialJoinCode, initialMode, initialStep, onExit }: Props) {
  // Brouillon éventuel : on reprend l'onboarding là où il s'était arrêté après un rechargement.
  const [draft] = useState(() => loadOnboardingDraft());
  const [step, setStep] = useState<Step>(draft?.step ?? initialStep ?? 'welcome');
  const [flow, setFlow] = useState<'create' | 'join'>(draft?.flow ?? 'create');
  const [name, setName] = useState(draft?.session.member.name ?? '');
  const [emoji, setEmoji] = useState(draft?.session.member.emoji ?? EMOJIS[0]);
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
  const [pending, setPending] = useState<Session | null>(draft?.session ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Étape 3 : point de départ.
  const [studyPerDay, setStudyPerDay] = useState(draft?.studyPerDay ?? '');
  const [sportPerWeek, setSportPerWeek] = useState(draft?.sportPerWeek ?? '');
  const [mySports, setMySports] = useState<string[]>(draft?.mySports ?? []);

  // Étape 4 : hexagone (départ réel pour un membre qui revient, cible à régler).
  const [currentHex, setCurrentHex] = useState<HexScores>(draft?.hexCurrent ?? { ...ZERO_HEX });
  const [targetScores, setTargetScores] = useState<HexScores>(draft?.targetScores ?? { ...DEFAULT_TARGET });

  // Étape 5 : objectifs à créer (création) ou engagement sur ceux du groupe (rejoindre).
  const [presetTitles, setPresetTitles] = useState<string[]>(draft?.presetTitles ?? []);
  const [joinGoals, setJoinGoals] = useState<JoinGoal[]>(draft?.joinGoals ?? []);
  const [alreadyCommitted, setAlreadyCommitted] = useState<string[]>(draft?.alreadyCommitted ?? []);
  const [commitIds, setCommitIds] = useState<string[]>(draft?.commitIds ?? []);

  const cleanName = name.trim();
  const canGo = cleanName.length >= 2;

  const toggle = (list: string[], value: string, update: (next: string[]) => void) => {
    update(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  };

  // Enregistre le brouillon pour reprendre l'onboarding après un rechargement de la page.
  const persist = (next: {
    step: OnboardingStep;
    flow?: 'create' | 'join';
    session: Session;
    hexCurrent?: HexScores;
    targetScores?: HexScores;
    presetTitles?: string[];
    joinGoals?: JoinGoal[];
    alreadyCommitted?: string[];
    commitIds?: string[];
  }) => {
    saveOnboardingDraft({
      step: next.step,
      flow: next.flow ?? flow,
      session: next.session,
      studyPerDay,
      sportPerWeek,
      mySports,
      hexCurrent: next.hexCurrent ?? currentHex,
      targetScores: next.targetScores ?? targetScores,
      presetTitles: next.presetTitles ?? presetTitles,
      joinGoals: next.joinGoals ?? joinGoals,
      alreadyCommitted: next.alreadyCommitted ?? alreadyCommitted,
      commitIds: next.commitIds ?? commitIds,
    });
  };

  // Fin d'onboarding : on fige l'hexagone de départ (l'hexagone actuel) et la cible choisie.
  const finish = async (session: Session) => {
    setBusy(true);
    let startScores: HexScores = { ...ZERO_HEX };
    try {
      const data = await store.fetchAll(session.group.id);
      startScores = memberHex(data, session.member.id);
    } catch {
      // Données illisibles : on part de zéro.
    }
    initHexState(session.member.id, startScores, targetScores);
    clearOnboardingDraft();
    onDone(session);
  };

  const togglePreset = (title: string) => {
    const next = presetTitles.includes(title) ? presetTitles.filter((item) => item !== title) : [...presetTitles, title];
    setPresetTitles(next);
    if (pending) persist({ step: 'goals', session: pending, presetTitles: next });
  };

  const toggleCommit = (id: string) => {
    const next = commitIds.includes(id) ? commitIds.filter((item) => item !== id) : [...commitIds, id];
    setCommitIds(next);
    if (pending) persist({ step: 'commit', session: pending, commitIds: next });
  };

  const updateTarget = (axis: HexAxis, value: number) => {
    const next = cleanScores({ ...targetScores, [axis]: value }, DEFAULT_TARGET);
    setTargetScores(next);
    if (pending) persist({ step: 'hex', session: pending, targetScores: next });
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canGo || groupName.trim().length < 2 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await store.createGroup({ groupName, name: cleanName, emoji });
      setPending(session);
      setFlow('create');
      setPresetTitles([]);
      persist({ step: 'baseline', flow: 'create', session, presetTitles: [] });
      setStep('baseline');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
      setBusy(false);
    }
  };

  const joinWith = async (joinCode: string) => {
    if (!canGo || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await store.joinGroup({ code: joinCode, name: cleanName, emoji });
      setPending(session);
      setFlow('join');
      let active: JoinGoal[] = [];
      let committed: string[] = [];
      let currentHexValue: HexScores = { ...ZERO_HEX };
      try {
        const data = await store.fetchAll(session.group.id);
        currentHexValue = memberHex(data, session.member.id);
        setCurrentHex(currentHexValue);
        // Seuls les objectifs du groupe sont proposés : les objectifs perso des autres restent privés.
        // Les objectifs récurrents restent ouverts à chaque période : on les propose toujours.
        active = groupGoals(data.goals)
          .filter((goal) => !isGoalFinished(goal, data.contributions))
          .map((goal) => ({ goal, progress: goalSummary(goal, data.contributions).progress }));
        const mine = new Set(data.commitments.filter((c) => c.member_id === session.member.id).map((c) => c.goal_id));
        committed = active.filter((row) => mine.has(row.goal.id)).map((row) => row.goal.id);
      } catch {
        // Objectifs illisibles : on laisse le membre entrer sans étape d'engagement.
      }
      const ids = active.map((row) => row.goal.id).filter((id) => !committed.includes(id));
      setJoinGoals(active);
      setAlreadyCommitted(committed);
      setCommitIds(ids);
      persist({ step: 'baseline', flow: 'join', session, hexCurrent: currentHexValue, joinGoals: active, alreadyCommitted: committed, commitIds: ids });
      setStep('baseline');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.');
    } finally {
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
      clearOnboardingDraft();
      onDone(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code de secours introuvable.');
      setRecovering(false);
    }
  };

  // Compte créé avant l'onboarding : e-mail + mot de passe ajoutés au compte de cet appareil.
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
      clearOnboardingDraft();
      onDone(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connexion impossible.');
      setRecovering(false);
    }
  };

  const finishBaseline = () => {
    if (!pending) return;
    saveProfile({ sports: mySports, studyPerDay, sportPerWeek });
    if (flow === 'create') {
      // Trois propositions de départ, une par domaine, adaptées au point de départ déclaré.
      const heavyStudy = studyPerDay === '60-120' || studyPerDay === '120+';
      const regularSport = sportPerWeek === '3-4' || sportPerWeek === '5+';
      const picks = [
        heavyStudy ? 'Réviser 30 heures' : 'Lire 6 livres',
        mySports.includes('Vélo')
          ? 'Faire 5 sorties vélo'
          : mySports.includes('Course à pied') || regularSport
            ? 'Courir 50 km'
            : 'Faire 10 séances de sport',
        'Aller au CDI ensemble 8 fois',
      ];
      setPresetTitles(picks);
      persist({ step: 'hex', session: pending, presetTitles: picks });
      setStep('hex');
      return;
    }
    persist({ step: 'hex', session: pending });
    setStep('hex');
  };

  const finishHex = () => {
    if (!pending) return;
    if (flow === 'create') {
      persist({ step: 'goals', session: pending });
      setStep('goals');
      return;
    }
    if (joinGoals.length > 0) {
      persist({ step: 'commit', session: pending });
      setStep('commit');
      return;
    }
    void finish(pending);
  };

  const createGoals = async () => {
    if (!pending || busy) return;
    const chosen = GOAL_PRESETS.filter((preset) => presetTitles.includes(preset.title));
    if (chosen.length === 0) {
      await finish(pending);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Tout est créé d'un coup : pas d'objectifs à moitié enregistrés.
      await store.addGoals(
        chosen.map((preset) => ({
          group_id: pending.group.id,
          title: preset.title,
          target: preset.target,
          unit: preset.unit,
          domain: preset.domain,
          deadline: dateKeyPlus(goalPeriodDays(preset.period)),
          period: preset.period,
          created_by: pending.member.id,
        })),
      );
      await finish(pending);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Objectifs non enregistrés. Tu pourras les créer depuis l’app.');
      setBusy(false);
    }
  };

  const commitGoals = async () => {
    if (!pending || busy) return;
    const toCommit = commitIds.filter((id) => !alreadyCommitted.includes(id));
    if (toCommit.length === 0) {
      await finish(pending);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      for (const goalId of toCommit) await store.toggleCommitment(goalId, pending.member.id);
      await finish(pending);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Réponse non enregistrée. Tu pourras le faire depuis l’app.');
      setBusy(false);
    }
  };

  const stepNumber =
    step === 'welcome'
      ? 1
      : step === 'account'
        ? 2
        : step === 'create' || step === 'join' || step === 'recover'
          ? 3
          : step === 'baseline'
            ? 4
            : step === 'hex'
              ? 5
              : 6;
  const stepLabel =
    step === 'welcome'
      ? 'Ton profil'
      : step === 'account'
        ? 'Ton compte'
        : step === 'recover'
          ? 'Retrouver mon profil'
          : step === 'create' || step === 'join'
            ? 'Ton groupe'
            : step === 'baseline'
              ? 'Ton point de départ'
              : step === 'hex'
                ? 'Ton hexagone'
                : 'Objectifs';

  const targetAvg = averageScore(targetScores);
  const targetRank = rankOf(targetAvg);
  const currentAvg = averageScore(currentHex);
  const currentRank = rankOf(currentAvg);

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
          step={stepNumber}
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
                : step === 'create' || step === 'join' || step === 'recover'
                  ? () => {
                      setError(null);
                      setRecoverCode('');
                      setBusy(false);
                      setStep(step === 'recover' ? 'welcome' : 'account');
                    }
                  : undefined
          }
        />
      )}

      {step === 'welcome' && (
        <div className="stack">
          {initialJoinCode ? (
            <p className="note success">
              Tu es invité à rejoindre un groupe. Entre ton pseudo et ton emoji, puis touche « Rejoindre un groupe » : le code{' '}
              {initialJoinCode} est déjà rempli.
            </p>
          ) : (
            <p className="hint center">Crée ton groupe ou rejoins tes potes. On fixe le point de départ et les objectifs ensemble.</p>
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
            Crée ton compte avec un e-mail et un mot de passe pour retrouver ton profil sur n’importe quel téléphone.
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
            className="link-btn"
            onClick={() => {
              setError(null);
              setAccPassword('');
              setStep(flow);
            }}
          >
            Continuer sans compte
          </button>
          <p className="hint">
            Sans compte, ton profil reste lié à ce téléphone. Tu pourras ajouter un e-mail plus tard dans Profil →
            Connexion e-mail.
          </p>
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
              <p className="hint">Code à retrouver dans Profil → Sauvegarde.</p>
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

      {step === 'baseline' && (
        <div className="stack">
          <div className="ob-title">
            <h2>Ton point de départ</h2>
            <p className="lead">Dis-nous où tu en es. On t’aide à fixer de bons objectifs.</p>
          </div>

          <div className="field">
            <span>Étude · temps de révision par jour</span>
            <div className="chips">
              {STUDY_RHYTHMS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`chip${studyPerDay === item.value ? ' active' : ''}`}
                  onClick={() => setStudyPerDay(studyPerDay === item.value ? '' : item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span>Sport · séances par semaine</span>
            <div className="chips">
              {SPORT_RHYTHMS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`chip${sportPerWeek === item.value ? ' active' : ''}`}
                  onClick={() => setSportPerWeek(sportPerWeek === item.value ? '' : item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Tes sports</span>
            <div className="chips">
              {SPORT_TYPES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`chip${mySports.includes(item) ? ' active' : ''}`}
                  onClick={() => toggle(mySports, item, setMySports)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <p className="hint">Rien d’obligatoire.</p>
          <button type="button" className="btn primary big" onClick={finishBaseline}>
            Continuer
          </button>
        </div>
      )}

      {step === 'hex' && pending && (
        <div className="stack">
          <div className="ob-title">
            <h2>Ton hexagone</h2>
            <p className="lead">
              Ton profil en un coup d’œil, avec un rang de E à S. Règle ta cible : où tu veux arriver. L’hexagone évolue
              tout seul avec tes lock ins.
            </p>
          </div>

          <div className="card stack hex-card">
            <Hexagon current={currentHex} target={targetScores} ranks />
            <div className="hex-legend">
              <span>
                <i className="lg current" />
                Aujourd’hui
              </span>
              <span>
                <i className="lg target" />
                Cible
              </span>
            </div>
            <p className="hint center">
              {currentAvg === 0
                ? `Ton hexagone de départ est vierge : chaque lock in le fera grandir. Cible : rang ${targetRank} · ${RANK_LABELS[targetRank]} (${targetAvg}/100)`
                : `Aujourd’hui : rang ${currentRank} · ${RANK_LABELS[currentRank]} (${currentAvg}/100) · Cible : rang ${targetRank} · ${RANK_LABELS[targetRank]} (${targetAvg}/100)`}
            </p>
          </div>

          <div className="field">
            <span>Ton hexagone cible</span>
            <HexTargetEditor scores={targetScores} onChange={updateTarget} />
          </div>

          <p className="hint">
            E Débutant · D Apprenti · C Régulier · B Solide · A Confirmé · S Élite. Ton départ est enregistré ; tu pourras
            régler ta cible dans Profil.
          </p>
          {error && <p className="error">{error}</p>}
          <button type="button" className="btn primary big" disabled={busy} onClick={finishHex}>
            {busy ? 'Enregistrement…' : 'Continuer'}
          </button>
        </div>
      )}

      {step === 'goals' && pending && (
        <div className="stack">
          <div className="ob-title">
            <h2>Vos objectifs</h2>
            <p className="lead">
              Choisissez ce que vous voulez accomplir ensemble, à refaire à chaque période. Chacun dit oui, et le groupe
              avance. Vous pourrez en ajouter ou en changer plus tard.
            </p>
          </div>

          {GOAL_DOMAIN_ORDER.map((domain) => (
            <div key={domain} className="stack">
              <div className="section-head">
                <h3>{GOAL_DOMAINS[domain].label}</h3>
                <span>{GOAL_DOMAINS[domain].hint}</span>
              </div>
              <div className="choices">
                {GOAL_PRESETS.filter((preset) => preset.domain === domain).map((preset) => {
                  const picked = presetTitles.includes(preset.title);
                  return (
                    <button
                      key={preset.title}
                      type="button"
                      className={`choice${picked ? ' picked' : ''}`}
                      aria-pressed={picked}
                      disabled={busy}
                      onClick={() => togglePreset(preset.title)}
                    >
                      <span className="choice-text">
                        <strong>{preset.title}</strong>
                        <small>{preset.hint}</small>
                      </span>
                      <span className="choice-check" aria-hidden="true">
                        {picked ? '✓' : '+'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {error && <p className="error">{error}</p>}
          <button type="button" className="btn primary big" disabled={busy} onClick={() => void createGoals()}>
            {busy
              ? 'Création…'
              : presetTitles.length > 0
                ? `Créer le groupe · ${presetTitles.length} objectif${presetTitles.length > 1 ? 's' : ''}`
                : 'Créer le groupe'}
          </button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void finish(pending)}>
            Plus tard
          </button>
        </div>
      )}

      {step === 'commit' && pending && (
        <div className="stack">
          <div className="ob-title">
            <h2>Les objectifs du groupe</h2>
            <p className="lead">
              Tes potes ont proposé ces objectifs. Dis oui à ceux que tu veux porter avec eux : ils sont validés quand tout
              le monde dit oui.
            </p>
          </div>

          <div className="choices">
            {joinGoals.map((row) => {
              const id = row.goal.id;
              const locked = alreadyCommitted.includes(id);
              const checked = locked || commitIds.includes(id);
              const domain = row.goal.domain ?? 'group';
              return (
                <button
                  key={id}
                  type="button"
                  className={`choice${checked ? ' picked' : ''}`}
                  aria-pressed={checked}
                  disabled={busy || locked}
                  onClick={() => toggleCommit(id)}
                >
                  <span className="choice-text">
                    <strong>
                      <span className={`pillar-dot ${domainClass(domain)}`} /> {row.goal.title}
                    </strong>
                    <small>
                      {GOAL_DOMAINS[domain].label} · {formatAmount(row.progress)} / {formatAmount(Number(row.goal.target))}{' '}
                      {row.goal.unit}
                      {row.goal.period ? ` · ${GOAL_PERIOD_LABELS[row.goal.period]}` : ''}
                      {locked ? ' · déjà partant' : ''}
                    </small>
                  </span>
                  <span className="choice-check" aria-hidden="true">
                    {checked ? '✓' : '+'}
                  </span>
                </button>
              );
            })}
          </div>

          {error && <p className="error">{error}</p>}
          <button type="button" className="btn primary big" disabled={busy} onClick={() => void commitGoals()}>
            {busy
              ? 'Enregistrement…'
              : commitIds.length > 0
                ? `Je suis partant · ${commitIds.length}`
                : 'Entrer dans le groupe'}
          </button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void finish(pending)}>
            Plus tard
          </button>
        </div>
      )}

      {store.mode === 'local' && step !== 'baseline' && step !== 'hex' && step !== 'goals' && step !== 'commit' && (
        <p className="mode-note">
          Mode démo local : les données restent sur ce téléphone. Max et Yanis sont des profils d’exemple pour voir le fil.
          Pour partager avec tes potes, branche Supabase.
        </p>
      )}
    </div>
  );
}
