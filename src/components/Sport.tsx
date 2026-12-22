import { useState } from 'react';
import { SPORT_TYPES } from '../lib/catalog';
import { ACTIVITY_LABELS, ACTIVITY_ORDER, POINTS, gpsPoints, isPlausibleOuting } from '../lib/logic';
import { loadProfile, sportsFor } from '../lib/profile';
import type { Activity, NewCheckin, Session } from '../types';

type Props = {
  session: Session;
  onAdd: (input: NewCheckin) => Promise<void>;
  onClose: () => void;
};

type Mode = 'choose' | 'session' | 'outing';

const DURATIONS = [20, 30, 45, 60, 90];

export default function Sport({ session, onAdd, onClose }: Props) {
  const [mode, setMode] = useState<Mode>('choose');
  const [types] = useState(() => sportsFor(loadProfile()));
  const [type, setType] = useState(() => types[0] ?? SPORT_TYPES[0]);
  const [duration, setDuration] = useState(45);
  const [activity, setActivity] = useState<Activity>('run');
  const [km, setKm] = useState('');
  const [outingMinutes, setOutingMinutes] = useState('30');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const kmValue = Number(km.replace(',', '.'));
  const kmRounded = Number.isFinite(kmValue) ? Math.round(kmValue * 100) / 100 : 0;
  const minutesValue = Math.round(Number(outingMinutes.replace(',', '.')));
  const outingFilled = km.trim() !== '' && outingMinutes.trim() !== '';
  const outingValid = outingFilled && isPlausibleOuting(kmRounded, minutesValue);
  const outingPoints = outingValid ? gpsPoints(kmRounded) : 0;

  const go = (next: Mode) => {
    setError(null);
    setMode(next);
  };

  const submitSession = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onAdd({
        group_id: session.group.id,
        member_id: session.member.id,
        pillar: 'sport',
        kind: 'session',
        label: `Séance · ${type}`,
        minutes: duration,
        points: POINTS.sportSession,
        detail: { topic: type },
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
      setBusy(false);
    }
  };

  const submitOuting = async () => {
    if (busy || !outingValid) return;
    setBusy(true);
    setError(null);
    try {
      await onAdd({
        group_id: session.group.id,
        member_id: session.member.id,
        pillar: 'sport',
        kind: 'gps',
        label: ACTIVITY_LABELS[activity],
        minutes: minutesValue,
        km: kmRounded,
        points: gpsPoints(kmRounded),
        detail: { activity, topic: ACTIVITY_LABELS[activity] },
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
      setBusy(false);
    }
  };

  if (mode === 'session') {
    return (
      <div className="stack">
        <div className="card stack">
          <div className="field">
            <span>Type de séance</span>
            <div className="chips">
              {types.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`chip${type === item ? ' active' : ''}`}
                  onClick={() => setType(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Durée</span>
            <div className="chips">
              {DURATIONS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  className={`chip${duration === minutes ? ' active' : ''}`}
                  onClick={() => setDuration(minutes)}
                >
                  {minutes} min
                </button>
              ))}
            </div>
          </div>
          {error && <p className="error">{error}</p>}
          <button type="button" className="btn primary big" onClick={() => void submitSession()} disabled={busy}>
            {busy ? 'Enregistrement…' : `Valider la séance · +${POINTS.sportSession} pts`}
          </button>
          <button type="button" className="btn ghost" onClick={() => go('choose')} disabled={busy}>
            Retour
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'outing') {
    return (
      <div className="stack">
        <div className="card stack">
          <div className="field">
            <span>Sport</span>
            <div className="chips">
              {ACTIVITY_ORDER.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`chip${activity === item ? ' active' : ''}`}
                  onClick={() => setActivity(item)}
                >
                  {ACTIVITY_LABELS[item]}
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>Distance (km)</span>
            <input
              type="number"
              inputMode="decimal"
              min="0.05"
              max="300"
              step="any"
              value={km}
              onChange={(e) => setKm(e.target.value)}
              placeholder="Ex : 5,2"
              autoFocus
            />
          </label>
          <div className="field">
            <span>Durée (min)</span>
            <div className="chips">
              {DURATIONS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  className={`chip${outingMinutes === String(minutes) ? ' active' : ''}`}
                  onClick={() => setOutingMinutes(String(minutes))}
                >
                  {minutes} min
                </button>
              ))}
            </div>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="1440"
              step="1"
              value={outingMinutes}
              onChange={(e) => setOutingMinutes(e.target.value)}
              aria-label="Durée en minutes"
            />
          </div>
          <p className="hint">
            Note ta sortie à la main après coup : distance et durée. +{POINTS.gpsBase} pts et +{POINTS.perGpsKm} pts par km.
          </p>
          {outingFilled && !outingValid && (
            <p className="hint">Vérifie la distance et la durée : 50 m minimum, et une vitesse moyenne entre 1 et 60 km/h.</p>
          )}
          {error && <p className="error">{error}</p>}
          <button
            type="button"
            className="btn primary big"
            onClick={() => void submitOuting()}
            disabled={busy || !outingValid}
          >
            {busy ? 'Enregistrement…' : outingValid ? `Valider la sortie · +${outingPoints} pts` : 'Valider la sortie'}
          </button>
          <button type="button" className="btn ghost" onClick={() => go('choose')} disabled={busy}>
            Retour
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="card stack">
        <p className="lead">Choisis ta séance du jour.</p>
        <div className="choices">
          <button type="button" className="choice" onClick={() => go('session')}>
            <span className="choice-text">
              <strong>Séance</strong>
              <small>Muscu, foot, natation, vélo… +{POINTS.sportSession} pts</small>
            </span>
            <span className="chev" aria-hidden="true">
              ›
            </span>
          </button>
          <button type="button" className="choice" onClick={() => go('outing')}>
            <span className="choice-text">
              <strong>Sortie</strong>
              <small>
                Course à pied, vélo, marche ou randonnée, notés à la main : distance et durée. +{POINTS.gpsBase} pts et +
                {POINTS.perGpsKm} pts par km
              </small>
            </span>
            <span className="chev" aria-hidden="true">
              ›
            </span>
          </button>
        </div>
        <p className="hint">
          Pas de Strava ni d’enregistrement en direct : un site web ne peut pas suivre ta course téléphone verrouillé.
          Note ta sortie à la main, elle compte pareil.
        </p>
      </div>
    </div>
  );
}
