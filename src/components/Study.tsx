import { useEffect, useRef, useState } from 'react';
import { formatClock, hasLockedToday, studyPoints } from '../lib/logic';
import type { Checkin, NewCheckin, Session } from '../types';

type Props = {
  session: Session;
  myCheckins: Checkin[];
  onAdd: (input: NewCheckin) => Promise<void>;
  onClose: () => void;
};

type TimerState = {
  durationMin: number;
  endsAt: number | null;
  remainingMs: number;
  running: boolean;
};

const TIMER_KEY = 'lockin_study_timer_v1';
const DURATIONS = [15, 25, 45];
const RING_R = 84;
const RING_C = 2 * Math.PI * RING_R;

function loadTimer(): TimerState | null {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as TimerState;
    if (!value || !Number.isFinite(value.durationMin) || value.durationMin <= 0) return null;
    return value;
  } catch {
    return null;
  }
}

export default function Study({ session, myCheckins, onAdd, onClose }: Props) {
  const [durationMin, setDurationMin] = useState(25);
  const [customMin, setCustomMin] = useState('');
  const [timer, setTimer] = useState<TimerState | null>(() => loadTimer());
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState<{ minutes: number } | null>(null);
  const completingRef = useRef(false);

  const alreadyDone = hasLockedToday(myCheckins, [], session.member.id, 'study');

  const persist = (next: TimerState | null) => {
    setTimer(next);
    if (next) localStorage.setItem(TIMER_KEY, JSON.stringify(next));
    else localStorage.removeItem(TIMER_KEY);
  };

  const submit = async (minutes: number) => {
    setBusy(true);
    setError(null);
    try {
      await onAdd({
        group_id: session.group.id,
        member_id: session.member.id,
        pillar: 'study',
        kind: 'timer',
        label: 'Session de révision',
        minutes,
        points: studyPoints(minutes),
        detail: null,
      });
      setUnsaved(null);
      onClose();
    } catch (e) {
      setUnsaved({ minutes });
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const complete = (t: TimerState) => {
    if (completingRef.current) return;
    completingRef.current = true;
    persist(null);
    void submit(t.durationMin).finally(() => {
      completingRef.current = false;
    });
  };

  // Horloge du minuteur + validation automatique à la fin.
  useEffect(() => {
    if (!timer || !timer.running || timer.endsAt === null) return;
    const endsAt = timer.endsAt;
    const check = () => {
      if (Date.now() >= endsAt) complete(timer);
      else setTick((n) => n + 1);
    };
    check();
    const id = window.setInterval(check, 250);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer]);

  const start = (minutes: number) => {
    setError(null);
    persist({
      durationMin: minutes,
      endsAt: Date.now() + minutes * 60000,
      remainingMs: minutes * 60000,
      running: true,
    });
  };

  const pause = () => {
    if (!timer || !timer.running || timer.endsAt === null) return;
    persist({ ...timer, endsAt: null, remainingMs: Math.max(0, timer.endsAt - Date.now()), running: false });
  };

  const resume = () => {
    if (!timer || timer.running) return;
    persist({ ...timer, endsAt: Date.now() + timer.remainingMs, running: true });
  };

  const abandon = () => {
    if (window.confirm('Abandonner cette session ? Aucun point ne sera compté.')) persist(null);
  };

  const parsedCustom = Number(customMin.replace(',', '.'));
  const customEmpty = customMin.trim() === '';
  const customInvalid = !customEmpty && (!Number.isFinite(parsedCustom) || parsedCustom < 5 || parsedCustom > 240);
  const effectiveMin = customEmpty || customInvalid ? durationMin : Math.round(parsedCustom);

  if (unsaved) {
    return (
      <div className="stack">
        <div className="card stack">
          <p className="lead">Session terminée, mais elle n’a pas pu être enregistrée.</p>
          {error && <p className="error">{error}</p>}
          <button type="button" className="btn primary" disabled={busy} onClick={() => void submit(unsaved.minutes)}>
            {busy ? 'Enregistrement…' : 'Réessayer l’enregistrement'}
          </button>
          <button type="button" className="btn ghost" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    );
  }

  if (timer) {
    const total = timer.durationMin * 60000;
    const remaining = timer.running && timer.endsAt !== null ? Math.max(0, timer.endsAt - Date.now()) : timer.remainingMs;
    const progress = Math.min(1, Math.max(0, 1 - remaining / total));

    return (
      <div className="stack">
        <div className="card stack center">
          <p className="pill-label">Session de révision</p>
          <div className="ring-wrap">
            <svg viewBox="0 0 200 200" className="ring" aria-hidden="true">
              <circle cx="100" cy="100" r={RING_R} className="ring-bg" />
              <circle
                cx="100"
                cy="100"
                r={RING_R}
                className="ring-fg"
                strokeDasharray={RING_C}
                strokeDashoffset={RING_C * (1 - progress)}
                transform="rotate(-90 100 100)"
              />
            </svg>
            <div className="ring-label">
              <strong>{formatClock(remaining / 1000)}</strong>
              <span>{timer.running ? 'Concentration…' : 'En pause'}</span>
            </div>
          </div>
          <p className="hint">
            {timer.running
              ? 'Tu peux verrouiller ton téléphone : la session se valide toute seule à la fin.'
              : 'Reprends quand tu es prêt.'}
          </p>
        </div>

        <div className="row">
          {timer.running ? (
            <button type="button" className="btn" onClick={pause}>
              Pause
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={resume}>
              Reprendre
            </button>
          )}
          <button type="button" className="btn ghost danger" onClick={abandon} disabled={busy}>
            Abandonner
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      {alreadyDone && (
        <p className="note success">Tu as déjà lock in en étude aujourd’hui. Tu peux enchaîner une autre session pour plus de points.</p>
      )}

      <div className="card stack">
        <p className="lead">Choisis ta durée et lance-toi. Un point par minute de révision.</p>
        <div className="field">
          <span>Durée</span>
          <div className="chips">
            {DURATIONS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className={`chip${customEmpty && durationMin === minutes ? ' active' : ''}`}
                onClick={() => {
                  setDurationMin(minutes);
                  setCustomMin('');
                }}
              >
                {minutes} min
              </button>
            ))}
          </div>
          <input
            type="number"
            inputMode="numeric"
            min="5"
            max="240"
            step="1"
            value={customMin}
            onChange={(e) => setCustomMin(e.target.value)}
            placeholder="Durée personnalisée (5 à 240 min)"
            aria-label="Durée personnalisée en minutes"
          />
          {customInvalid && <p className="hint">Entre 5 et 240 minutes.</p>}
        </div>
        <button type="button" className="btn primary big" disabled={customInvalid} onClick={() => start(effectiveMin)}>
          Lancer {effectiveMin} min · +{studyPoints(effectiveMin)} pts
        </button>
      </div>
    </div>
  );
}
