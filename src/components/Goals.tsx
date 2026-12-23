import { useState, type FormEvent } from 'react';
import { GOAL_DOMAINS, GOAL_DOMAIN_ORDER, GOAL_PRESETS, domainClass, type GoalPreset } from '../lib/catalog';
import {
  GOAL_PERIOD_CURRENT,
  GOAL_PERIOD_LABELS,
  dateKeyPlus,
  formatAmount,
  goalApproval,
  goalDeadlineLabel,
  goalDueAt,
  goalPeriodContributions,
  goalPeriodDays,
  goalPeriodDaysLeft,
  goalPeriodHistory,
  goalPoints,
  goalStatusLabel,
  goalSummary,
  groupGoals,
  personalGoals,
} from '../lib/logic';
import type { GroupData } from '../lib/store';
import type { Goal, GoalDomain, GoalPatch, GoalPeriod, GoalScope, NewContribution, NewGoal, Session } from '../types';

type Props = {
  session: Session;
  data: GroupData;
  onOpenMember: (memberId: string) => void;
  onAddGoal: (input: NewGoal) => Promise<void>;
  onAddContribution: (input: NewContribution) => Promise<void>;
  onToggleCommitment: (goalId: string) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onUpdateGoal: (goalId: string, patch: GoalPatch) => Promise<void>;
  /** Ouvre l'écran Séances ensemble, rattaché aux objectifs du groupe. */
  onOpenMeetups: () => void;
};

const PERIODS: GoalPeriod[] = ['week', '2weeks', 'month', '2months'];

/** Nom lisible d'une période passée : « novembre 2026 » pour un mois, « du 7 au 20 déc. » sinon. */
function periodLabel(start: Date, end: Date): string {
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
  const nextMonth = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  if (start.getDate() === 1 && end.getTime() === nextMonth.getTime()) {
    return start.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  }
  const sameYear = start.getFullYear() === last.getFullYear();
  const day = (d: Date) =>
    d.toLocaleDateString('fr-FR', sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
  return `du ${day(start)} au ${day(last)}`;
}

function parseAmount(value: string): number {
  return Number(value.replace(',', '.'));
}

/** Montant exact pour le champ d’ajout : jusqu’à 2 décimales, sans arrondi gênant. */
function formatQuantity(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

/** « 1 séance », « 3 séances » : accord simple pour les unités saisies au pluriel. */
function unitFor(value: number, unit: string): string {
  const singular = Math.abs(value - 1) < 1e-9 && unit.length > 2 && unit.endsWith('s');
  return singular ? unit.slice(0, -1) : unit;
}

function withUnit(value: number, unit: string): string {
  return `${formatQuantity(value)} ${unitFor(value, unit)}`;
}

function inputValue(n: number): string {
  return formatQuantity(n).replace(',', '.');
}

/* ---------- formulaire de création ---------- */

type GoalFormProps = {
  scope: GoalScope;
  session: Session;
  onAddGoal: (input: NewGoal) => Promise<void>;
  onClose: () => void;
};

function GoalForm({ scope, session, onAddGoal, onClose }: GoalFormProps) {
  const firstStudy = GOAL_PRESETS.find((preset) => preset.domain === 'study') ?? GOAL_PRESETS[0];
  const [domain, setDomain] = useState<GoalDomain>(firstStudy.domain);
  const [title, setTitle] = useState(scope === 'group' ? firstStudy.title : '');
  const [target, setTarget] = useState(scope === 'group' ? String(firstStudy.target) : '10');
  const [unit, setUnit] = useState(scope === 'group' ? firstStudy.unit : 'unités');
  const [period, setPeriod] = useState<GoalPeriod>(scope === 'group' ? firstStudy.period : 'month');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetNumber = parseAmount(target);
  const canCreate = title.trim().length >= 2 && Number.isFinite(targetNumber) && targetNumber > 0 && !creating;

  const applyPreset = (preset: GoalPreset) => {
    setDomain(preset.domain);
    setTitle(preset.title);
    setTarget(String(preset.target));
    setUnit(preset.unit);
    setPeriod(preset.period);
  };

  const changeDomain = (next: GoalDomain) => {
    setDomain(next);
    const first = GOAL_PRESETS.find((preset) => preset.domain === next);
    if (first) applyPreset(first);
  };

  const presetActive = (preset: GoalPreset): boolean =>
    preset.domain === domain &&
    title.trim() === preset.title &&
    parseAmount(target) === preset.target &&
    unit.trim() === preset.unit &&
    period === preset.period;

  const createGoal = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setCreating(true);
    setError(null);
    try {
      await onAddGoal({
        group_id: session.group.id,
        title: title.trim(),
        target: Math.round(targetNumber * 100) / 100,
        unit: unit.trim() || 'unités',
        domain: scope === 'personal' ? 'group' : domain,
        deadline: dateKeyPlus(goalPeriodDays(period)),
        period,
        scope,
        member_id: scope === 'personal' ? session.member.id : null,
        created_by: session.member.id,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="stack goals-v2">
      <button type="button" className="goals-back" onClick={onClose}>
        ‹ Objectifs
      </button>
      <div className="ob-title">
        <h2>{scope === 'group' ? 'Proposer un objectif' : 'Nouvel objectif perso'}</h2>
        <p className="lead">
          {scope === 'group' ? 'Le groupe le valide quand chacun dit oui.' : 'Rien qu’à toi. Personne d’autre ne le compte.'}
        </p>
      </div>
      <form className="stack goal-form" onSubmit={(e) => void createGoal(e)}>
        {scope === 'group' && (
          <>
            <div className="field">
              <span>Type</span>
              <div className="chips">
                {GOAL_DOMAIN_ORDER.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={`chip${domain === item ? ' active' : ''}`}
                    onClick={() => changeDomain(item)}
                  >
                    {GOAL_DOMAINS[item].label}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span>Idées prêtes</span>
              <div className="chips">
                {GOAL_PRESETS.filter((preset) => preset.domain === domain).map((preset) => (
                  <button
                    key={preset.title}
                    type="button"
                    className={`chip${presetActive(preset) ? ' active' : ''}`}
                    onClick={() => applyPreset(preset)}
                  >
                    {preset.title}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <label className="field">
          <span>Objectif</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={scope === 'group' ? 'Ex : Lire 6 livres' : 'Ex : 30 pompes par jour'}
            maxLength={40}
          />
        </label>
        <div className="row">
          <label className="field">
            <span>Total</span>
            <input
              type="number"
              inputMode="decimal"
              min="0.01"
              step="any"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Unité</span>
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="km, séances…"
              maxLength={16}
            />
          </label>
        </div>
        <div className="field">
          <span>Rythme</span>
          <div className="chips">
            {PERIODS.map((value) => (
              <button
                key={value}
                type="button"
                className={`chip${period === value ? ' active' : ''}`}
                onClick={() => setPeriod(value)}
              >
                {GOAL_PERIOD_LABELS[value]}
              </button>
            ))}
          </div>
          <p className="hint">L’objectif revient à chaque période et repart à zéro.</p>
        </div>

        {error && <p className="error">{error}</p>}
        <button type="submit" className="btn primary" disabled={!canCreate}>
          {creating ? 'Création…' : scope === 'group' ? 'Proposer au groupe' : 'Créer mon objectif'}
        </button>
        <button type="button" className="btn ghost" onClick={onClose} disabled={creating}>
          Annuler
        </button>
      </form>
    </div>
  );
}

/* ---------- détail d'un objectif ---------- */

type GoalDetailProps = {
  goal: Goal;
  scope: GoalScope;
  session: Session;
  data: GroupData;
  onOpenMember: (memberId: string) => void;
  onAddContribution: (input: NewContribution) => Promise<void>;
  onToggleCommitment: (goalId: string) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onUpdateGoal: (goalId: string, patch: GoalPatch) => Promise<void>;
  onBack: () => void;
};

function GoalDetail({
  goal,
  scope,
  session,
  data,
  onOpenMember,
  onAddContribution,
  onToggleCommitment,
  onDeleteGoal,
  onUpdateGoal,
  onBack,
}: GoalDetailProps) {
  const me = session.member;
  const { members, contributions, commitments } = data;
  const summary = goalSummary(goal, contributions);
  const { target, progress, remaining, ratio, done } = summary;
  const goalDomain: GoalDomain = goal.domain ?? 'group';
  const pcClass = scope === 'personal' ? 'goal-perso' : domainClass(goalDomain);
  const approval = goalApproval(goal, members, commitments, me.id);
  const contributor = members.find((m) => m.id === goal.created_by);
  const errorId = `goal-error-${goal.id}`;
  const now = new Date();
  const period = goal.period ?? null;
  const resetDays = period ? goalPeriodDaysLeft(goal, now) : 0;
  const history = period ? goalPeriodHistory(goal, contributions, now) : [];
  const pastPeriods = history.slice(0, -1).reverse().slice(0, 6);

  const [amount, setAmount] = useState(() => inputValue(Math.min(1, remaining)));
  const [saving, setSaving] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modification par celui qui a proposé l'objectif du groupe (ou par son propriétaire pour un objectif perso).
  const isOwner = scope === 'personal' || goal.created_by === me.id;
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(goal.title);
  const [editTarget, setEditTarget] = useState(formatQuantity(target));
  const [editUnit, setEditUnit] = useState(goal.unit);
  const [editPeriod, setEditPeriod] = useState<GoalPeriod>(goal.period ?? 'month');
  const [savingEdit, setSavingEdit] = useState(false);
  const editTargetNumber = parseAmount(editTarget);
  const canSaveEdit =
    editTitle.trim().length >= 2 && Number.isFinite(editTargetNumber) && editTargetNumber > 0 && !savingEdit;

  const startEdit = () => {
    setEditTitle(goal.title);
    setEditTarget(formatQuantity(target));
    setEditUnit(goal.unit);
    setEditPeriod(goal.period ?? 'month');
    setEditing(true);
    setError(null);
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSaveEdit) return;
    setSavingEdit(true);
    setError(null);
    try {
      await onUpdateGoal(goal.id, {
        title: editTitle.trim(),
        target: editTargetNumber,
        unit: editUnit.trim() || 'unités',
        period: editPeriod,
        deadline: dateKeyPlus(goalPeriodDays(editPeriod)),
      });
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification impossible.');
    } finally {
      setSavingEdit(false);
    }
  };

  // Seules les parts de la période en cours comptent.
  const byMember = new Map<string, number>();
  for (const c of goalPeriodContributions(goal, contributions, now)) {
    byMember.set(c.member_id, (byMember.get(c.member_id) ?? 0) + Number(c.amount));
  }
  const parts = [...byMember.entries()]
    .map(([id, total]) => ({ id, member: members.find((m) => m.id === id), total }))
    .sort((a, b) => b.total - a.total);

  const rawAmount = parseAmount(amount);
  const applied = Number.isFinite(rawAmount) ? Math.max(0, Math.min(rawAmount, remaining)) : 0;
  const pendingPoints = applied > 0 ? goalPoints(applied, target, progress) : 0;
  const currentForStep = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 0;
  const defaultAmount = inputValue(Math.min(1, remaining));

  const nudge = (delta: number) => {
    const next = Math.min(remaining, Math.max(0, Math.round((currentForStep + delta) * 100) / 100));
    setAmount(next <= 0 ? '0' : inputValue(next));
    setError(null);
  };

  const clampAmount = () => {
    const raw = parseAmount(amount);
    if (!Number.isFinite(raw) || raw <= 0) setAmount(defaultAmount);
    else if (raw > remaining) setAmount(inputValue(remaining));
  };

  const submitContribution = async () => {
    if (saving || deleting || applied <= 0) return;
    setSaving(true);
    setError(null);
    try {
      await onAddContribution({
        group_id: session.group.id,
        goal_id: goal.id,
        member_id: me.id,
        amount: applied,
        note: null,
        points: pendingPoints,
      });
      const left = Math.max(0, remaining - applied);
      setAmount(inputValue(Math.min(1, left)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCommit = async () => {
    if (committing || saving || deleting) return;
    setCommitting(true);
    setError(null);
    try {
      await onToggleCommitment(goal.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Réponse non enregistrée.');
    } finally {
      setCommitting(false);
    }
  };

  const removeGoal = async () => {
    if (deleting || saving || committing) return;
    const ok = window.confirm(
      scope === 'personal'
        ? 'Supprimer cet objectif perso ?'
        : 'Retirer cet objectif du groupe ? Les parts déjà ajoutées seront perdues.',
    );
    if (!ok) return;
    setDeleting(true);
    setError(null);
    try {
      await onDeleteGoal(goal.id);
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="stack goals-v2">
      <button type="button" className="goals-back" onClick={onBack}>
        ‹ Objectifs
      </button>

      <div className={`goal-detail-head ${pcClass}`}>
        <div className="goal-detail-top">
          <span className="pillar-dot" />
          <span className="goal-detail-tag">
            {scope === 'personal' ? 'Objectif perso' : GOAL_DOMAINS[goalDomain].label}
            {period ? ` · ${GOAL_PERIOD_LABELS[period]}` : ''}
          </span>
          <span className={`goal-detail-when${done ? ' done' : ''}`}>{goalStatusLabel(goal, done, now)}</span>
        </div>
        <h2 className="goal-detail-title">{goal.title}</h2>
        <div className="goal-detail-bar" aria-hidden="true">
          <span style={{ width: `${Math.round(ratio * 100)}%` }} />
        </div>
        <p className="goal-detail-nums">
          <span>
            {formatQuantity(progress)} / {formatQuantity(target)} {goal.unit}
          </span>
          <span>{done ? 'Complet' : `Reste ${formatQuantity(remaining)}`}</span>
        </p>
      </div>

      {done && (
        <p className="note success" role="status">
          {period ? `Objectif atteint ${GOAL_PERIOD_CURRENT[period]}.` : 'Objectif atteint.'}
        </p>
      )}

      {done && period && (
        <p className="hint center">
          {resetDays <= 1 ? 'Nouveau départ demain.' : `Nouveau départ dans ${resetDays} j.`}
        </p>
      )}

      {scope === 'group' && (!done || Boolean(period)) && (
        <div className="vote-card">
          <div className="vote-people">
            <span className="faces" aria-hidden="true">
              {members.map((member) => (
                <span
                  key={member.id}
                  className={`face${approval.committedIds.has(member.id) ? ' on' : ''}`}
                  title={`${member.name}${approval.committedIds.has(member.id) ? ' · partant' : ' · pas encore répondu'}`}
                >
                  {member.emoji}
                </span>
              ))}
            </span>
            <span className={`vote-status${approval.allEngaged ? ' all' : ''}`}>{approval.label}</span>
          </div>
          <button
            type="button"
            className={`pill-btn${approval.iCommitted ? ' on' : ''}`}
            onClick={() => void toggleCommit()}
            disabled={committing || saving || deleting}
            aria-pressed={approval.iCommitted}
            title={approval.iCommitted ? 'Retirer mon accord' : 'Dire oui à cet objectif'}
          >
            {committing ? '…' : approval.iCommitted ? 'Partant ✓' : 'Je suis partant'}
          </button>
        </div>
      )}

      {!done && (
        <div className="card stack part-box">
          <span className="part-label">Ajouter ma part</span>
          <div className="stepper">
            <button
              type="button"
              className="step-btn"
              onClick={() => nudge(-1)}
              disabled={saving || currentForStep <= 0}
              aria-label="Diminuer"
            >
              −
            </button>
            <input
              className="step-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError(null);
              }}
              onBlur={clampAmount}
              aria-label={`Quantité en ${goal.unit}`}
              aria-describedby={error ? errorId : undefined}
            />
            <span className="step-unit">{goal.unit}</span>
            <button
              type="button"
              className="step-btn"
              onClick={() => nudge(1)}
              disabled={saving || currentForStep >= remaining}
              aria-label="Augmenter"
            >
              ＋
            </button>
          </div>
          <button type="button" className="btn primary" onClick={() => void submitContribution()} disabled={saving || applied <= 0}>
            {saving ? 'Enregistrement…' : `Ajouter · +${pendingPoints} pts`}
          </button>
          <p className="hint center" aria-live="polite">
            Reste {withUnit(remaining, goal.unit)} pour atteindre l’objectif.
          </p>
        </div>
      )}

      {error && (
        <p className="error" id={errorId} role="alert">
          {error}
        </p>
      )}

      {scope === 'group' && parts.length > 0 && (
        <div className="block">
          <div className="section-head">
            <h3>Parts de chacun{period ? ` ${GOAL_PERIOD_CURRENT[period]}` : ''}</h3>
          </div>
          <ul className="glist">
            {parts.map(({ id, member, total }) => (
              <li key={id}>
                <button
                  type="button"
                  className="gmember gmember-btn"
                  onClick={() => onOpenMember(id)}
                  aria-label={`Voir le profil de ${member ? member.name : 'ce membre'}`}
                >
                  <span className="gavatar" aria-hidden="true">
                    {member?.emoji ?? '🔥'}
                  </span>
                  <span className="grow-main">
                    <strong className="grow-title">
                      {member ? member.name : 'Membre'}
                      {id === me.id ? ' · toi' : ''}
                    </strong>
                  </span>
                  <span className="grow-side gmember-pts">
                    <strong>{formatQuantity(total)}</strong> {unitFor(total, goal.unit)}
                  </span>
                  <span className="chev" aria-hidden="true">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pastPeriods.length > 0 && period && (
        <div className="block">
          <div className="section-head">
            <h3>Historique</h3>
            <span>{GOAL_PERIOD_LABELS[period]}</span>
          </div>
          <ul className="glist">
            {pastPeriods.map((item) => (
              <li key={item.start.toISOString()}>
                <div className="gmember">
                  <span className="grow-main">
                    <strong className="grow-title hist-name">{periodLabel(item.start, item.end)}</strong>
                  </span>
                  <span className={`grow-side gmember-pts hist-res${item.done ? ' done' : ''}`}>
                    {formatQuantity(item.progress)}/{formatQuantity(target)} {item.done ? '✓' : ''}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing && (
        <form className="card stack goal-edit" onSubmit={(e) => void saveEdit(e)}>
          <span className="part-label">Modifier l’objectif</span>
          <label className="field">
            <span>Intitulé</span>
            <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} maxLength={60} />
          </label>
          <div className="row">
            <label className="field">
              <span>Cible</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={editTarget}
                onChange={(e) => setEditTarget(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Unité</span>
              <input type="text" value={editUnit} onChange={(e) => setEditUnit(e.target.value)} maxLength={20} />
            </label>
          </div>
          <label className="field">
            <span>Rythme</span>
            <select value={editPeriod} onChange={(e) => setEditPeriod(e.target.value as GoalPeriod)}>
              {PERIODS.map((p) => (
                <option key={p} value={p}>
                  {GOAL_PERIOD_LABELS[p]}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">Les points déjà gagnés restent acquis. Les périodes passées sont recalculées avec le nouveau rythme.</p>
          <div className="row">
            <button type="submit" className="btn primary" disabled={!canSaveEdit}>
              {savingEdit ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <button type="button" className="btn ghost" onClick={() => setEditing(false)} disabled={savingEdit}>
              Annuler
            </button>
          </div>
        </form>
      )}

      <div className="goal-detail-foot">
        <p className="goal-detail-by">
          <span className={`pillar-dot ${pcClass}`} />
          {scope === 'personal'
            ? 'Rien qu’à toi'
            : `${GOAL_DOMAINS[goalDomain].label}${contributor ? ` · proposé par ${contributor.name}` : ''}`}
        </p>
        {isOwner && (
          <div className="goal-detail-actions">
            {!editing && (
              <button
                type="button"
                className="pill-btn ghost"
                onClick={startEdit}
                disabled={deleting || saving || committing}
              >
                Modifier l’objectif
              </button>
            )}
            <button
              type="button"
              className="danger-row"
              onClick={() => void removeGoal()}
              disabled={deleting || saving || committing}
            >
              {deleting ? 'Suppression…' : scope === 'personal' ? 'Supprimer l’objectif' : 'Retirer l’objectif'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- écran Objectifs : liste, détail ou formulaire ---------- */

/** Fiche Objectifs : liste (Groupe | Perso), puis le détail d’un objectif, puis le formulaire. */
export default function Goals({
  session,
  data,
  onOpenMember,
  onAddGoal,
  onAddContribution,
  onToggleCommitment,
  onDeleteGoal,
  onUpdateGoal,
  onOpenMeetups,
}: Props) {
  const me = session.member;
  const { members, goals, contributions, commitments } = data;
  const myGoals = groupGoals(goals);
  const persoGoals = personalGoals(goals, me.id);

  const [tab, setTab] = useState<GoalScope>('group');
  /** Formulaire de création ouvert ('group' | 'personal'), sinon null. */
  const [form, setForm] = useState<GoalScope | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const sortGoals = (list: Goal[]): Goal[] =>
    [...list].sort((a, b) => {
      const da = goalSummary(a, contributions).done ? 1 : 0;
      const db = goalSummary(b, contributions).done ? 1 : 0;
      if (da !== db) return da - db;
      return goalDueAt(a) - goalDueAt(b);
    });

  if (form) {
    return <GoalForm scope={form} session={session} onAddGoal={onAddGoal} onClose={() => setForm(null)} />;
  }

  const selected =
    selectedId === null ? null : (tab === 'group' ? myGoals : persoGoals).find((goal) => goal.id === selectedId) ?? null;

  if (selected) {
    return (
      <GoalDetail
        key={selected.id}
        goal={selected}
        scope={tab}
        session={session}
        data={data}
        onOpenMember={onOpenMember}
        onAddContribution={onAddContribution}
        onToggleCommitment={onToggleCommitment}
        onDeleteGoal={onDeleteGoal}
        onUpdateGoal={onUpdateGoal}
        onBack={() => setSelectedId(null)}
      />
    );
  }

  const list = tab === 'group' ? sortGoals(myGoals) : sortGoals(persoGoals);

  const switchTab = (next: GoalScope) => {
    setTab(next);
    setForm(null);
    setSelectedId(null);
  };

  return (
    <>
      <header className="top">
        <div>
          <p className="eyebrow">{session.group.name}</p>
          <h1>Objectifs</h1>
        </div>
        <button type="button" className="pill-btn ghost" aria-label="Séances ensemble" onClick={onOpenMeetups}>
          Séances ›
        </button>
      </header>
      <div className="stack goals-v2">
        <div className="seg" role="group" aria-label="Objectifs du groupe ou perso">
          <button
            type="button"
            aria-pressed={tab === 'group'}
            className={tab === 'group' ? 'on' : ''}
            onClick={() => switchTab('group')}
          >
            Groupe
          </button>
          <button
            type="button"
            aria-pressed={tab === 'personal'}
            className={tab === 'personal' ? 'on' : ''}
            onClick={() => switchTab('personal')}
          >
            Perso
          </button>
        </div>

        <button type="button" className="add-row" onClick={() => setForm(tab)}>
          <span className="add-plus" aria-hidden="true">
            ＋
          </span>
          {tab === 'group' ? 'Proposer un objectif' : 'Nouvel objectif perso'}
        </button>

        {list.length === 0 && (
          <p className="hint center">
            {tab === 'group'
              ? 'Aucun objectif pour l’instant. Propose le premier : chacun dit oui, et le groupe avance.'
              : 'Un objectif rien qu’à toi : une lecture, un concours, une série de pompes…'}
          </p>
        )}

        {list.length > 0 && (
          <ul className="glist">
            {list.map((goal) => {
              const summary = goalSummary(goal, contributions);
              const goalDomain: GoalDomain = goal.domain ?? 'group';
              const pcClass = tab === 'personal' ? 'goal-perso' : domainClass(goalDomain);
              const cadence = goal.period ? GOAL_PERIOD_LABELS[goal.period] : null;
              const approval =
                tab === 'group' && (!summary.done || Boolean(goal.period))
                  ? goalApproval(goal, members, commitments, me.id)
                  : null;
              return (
                <li key={goal.id}>
                  <button type="button" className={`grow ${pcClass}`} onClick={() => setSelectedId(goal.id)}>
                    <span className="pillar-dot" />
                    <span className="grow-main">
                      <strong className="grow-title">{goal.title}</strong>
                      <span className="grow-bar" aria-hidden="true">
                        <span style={{ width: `${Math.round(summary.ratio * 100)}%` }} />
                      </span>
                      <small>
                        {formatAmount(summary.progress)}/{formatAmount(summary.target)} {goal.unit}
                        {cadence ? ` · ${cadence}` : ''}
                        {approval ? ` · ${approval.label}` : ''}
                        {approval && !approval.iCommitted && <span className="need"> · à toi de voter</span>}
                      </small>
                    </span>
                    <span className={`grow-side${summary.done ? ' done' : ''}`}>
                      {goalDeadlineLabel(goal, summary.done)}
                    </span>
                    <span className="chev" aria-hidden="true">
                      ›
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
