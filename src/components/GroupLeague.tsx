import { useEffect, useMemo, useRef, useState } from 'react';
import { plural } from '../lib/logic';
import type { GroupStanding } from '../types';
import '../league.css';

type LeagueCategory = 'all' | 'study' | 'sport';

const LEAGUE_CATEGORIES: { id: LeagueCategory; label: string }[] = [
  { id: 'all', label: 'Général' },
  { id: 'study', label: 'Étude' },
  { id: 'sport', label: 'Sport' },
];

type Props = {
  standings: GroupStanding[];
  loading: boolean;
  error: string | null;
  myGroupId: string;
  onClose: () => void;
  onRetry: () => void;
};

function Crown() {
  return (
    <svg className="league-crown" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        d="M3.5 18.5h17M4 8l4.4 4L12 5l3.6 7L20 8l-1.4 8.5H5.4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Classement des groupes : chaque groupe marque des points en lock in, remis à zéro chaque lundi. */
export default function GroupLeague({ standings, loading, error, myGroupId, onClose, onRetry }: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const [category, setCategory] = useState<LeagueCategory>('all');

  // Le focus entre dans la superposition, Tab y reste, Échap ferme, et le focus revient au bouton d'origine.
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    backRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const root = overlayRef.current;
      if (!root) return;
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => !el.hasAttribute('disabled'));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      const inside = active !== null && root.contains(active);
      if (event.shiftKey) {
        if (active === first || !inside) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !inside) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [onClose]);

  // Classement de la catégorie choisie : chaque ligne est renotée avec les points de la catégorie.
  const rows = useMemo(() => {
    const pick = (row: GroupStanding) => {
      if (category === 'study') return { points: row.study_points, prev: row.prev_study_points };
      if (category === 'sport') return { points: row.sport_points, prev: row.prev_sport_points };
      return { points: row.points, prev: row.prev_points };
    };
    return standings
      .map((row) => {
        const { points, prev } = pick(row);
        return { ...row, points, prev_points: prev };
      })
      .sort(
        (a, b) =>
          b.points - a.points ||
          b.prev_points - a.prev_points ||
          a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }),
      );
  }, [standings, category]);

  const introText =
    category === 'study'
      ? 'Points gagnés en révision (sessions d’étude) cette semaine. Remise à zéro chaque lundi.'
      : category === 'sport'
        ? 'Points gagnés en sport cette semaine. Remise à zéro chaque lundi.'
        : 'Chaque groupe marque des points en lock in. Le classement remet les compteurs à zéro chaque lundi.';

  // Rang de la semaine précédente : tri par points d'avant, puis ordre alphabétique.
  const prevRanks = useMemo(() => {
    const ordered = [...rows].sort(
      (a, b) => b.prev_points - a.prev_points || a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }),
    );
    const map = new Map<string, number>();
    ordered.forEach((row, index) => map.set(row.group_id, index + 1));
    return map;
  }, [rows]);

  const movementLabel = (row: GroupStanding, currentRank: number): { text: string; tone: 'up' | 'down' | 'flat' | 'new' } => {
    if (row.prev_points <= 0) return { text: 'En forme', tone: 'new' };
    const before = prevRanks.get(row.group_id);
    if (!before) return { text: 'En forme', tone: 'new' };
    const diff = before - currentRank;
    if (diff > 0) return { text: `+${diff} place${diff > 1 ? 's' : ''}`, tone: 'up' };
    if (diff < 0) return { text: `−${Math.abs(diff)} place${Math.abs(diff) > 1 ? 's' : ''}`, tone: 'down' };
    return { text: '=', tone: 'flat' };
  };

  const podium = rows.length >= 3 ? rows.slice(0, 3) : [];
  const top5 = rows.slice(0, 5);
  const maxPoints = Math.max(1, ...top5.map((row) => row.points));
  const hasPoints = rows.some((row) => row.points > 0);
  const meInList = rows.some((row) => row.group_id === myGroupId);

  return (
    <div
      className="league-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Classement des groupes"
      ref={overlayRef}
      onTouchStart={(event) => {
        const t = event.touches[0];
        if (t) touchRef.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(event) => {
        const start = touchRef.current;
        touchRef.current = null;
        const t = event.changedTouches[0];
        if (!start || !t) return;
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        // Glisser vers le bas ferme le classement.
        if (dy > 80 && Math.abs(dy) > Math.abs(dx) * 1.5) onClose();
      }}
    >
      <div className="sheet">
        <header className="sheet-head">
          <button type="button" className="back" ref={backRef} onClick={onClose}>
            ← Retour
          </button>
          <strong className="sheet-title">Classement des groupes</strong>
          <span className="sheet-spacer" />
        </header>

        <div className="sheet-body league-body">
          <section className="league-intro">
            <p className="league-intro-text">{introText}</p>
            <span className="league-badge">Semaine en cours</span>
          </section>

          <div className="league-tabs" role="tablist" aria-label="Catégorie du classement">
            {LEAGUE_CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={category === item.id}
                className={`league-tab${category === item.id ? ' active' : ''}`}
                onClick={() => setCategory(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          {rows.length > 0 && !meInList && !loading && !error && (
            <p className="league-hint">Ton groupe n’a pas encore de points cette semaine.</p>
          )}

          {rows.length > 0 && !hasPoints && !loading && !error && (
            <p className="league-hint">Aucun point {category === 'study' ? 'en révision' : category === 'sport' ? 'en sport' : ''} cette semaine pour l’instant.</p>
          )}

          {loading && rows.length === 0 && (
            <div className="league-state" aria-live="polite">
              <div className="league-skel" aria-hidden="true" />
              <div className="league-skel short" aria-hidden="true" />
              <div className="league-skel" aria-hidden="true" />
              <p className="league-hint">Chargement du classement…</p>
            </div>
          )}

          {error && !loading && (
            <div className="league-state league-error" role="alert">
              <p>Classement indisponible pour l’instant.</p>
              <p className="league-hint">{error}</p>
              <button type="button" className="league-retry" onClick={onRetry}>
                Réessayer
              </button>
            </div>
          )}

          {!loading && !error && rows.length === 0 && (
            <div className="league-state league-empty">
              <p>Aucun groupe classé pour l’instant.</p>
              <p className="league-hint">Sois le premier groupe à marquer des points cette semaine.</p>
            </div>
          )}

          {rows.length > 0 && (
            <>
              {podium.length === 3 && (
                <section className="league-podium" aria-label="Podium de la semaine">
                  {[podium[1], podium[0], podium[2]].map((row, index) => {
                    const place = index === 1 ? 1 : index === 0 ? 2 : 3;
                    const mine = row.group_id === myGroupId;
                    return (
                      <div
                        key={row.group_id}
                        className={`league-pod place-${place}${mine ? ' is-me' : ''}`}
                      >
                        <div className="league-pod-head">
                          {place === 1 && <Crown />}
                          <span className="league-pod-rank">{place}</span>
                        </div>
                        <strong className="league-pod-name" title={row.name}>
                          {row.name}
                        </strong>
                        <span className="league-pod-pts">
                          {row.points.toLocaleString('fr-FR')} pts
                        </span>
                        {mine && <span className="league-pod-me">Ton groupe</span>}
                      </div>
                    );
                  })}
                </section>
              )}

              {hasPoints && (
                <section className="league-block" aria-label="Top 5 de la semaine">
                  <div className="league-block-head">
                    <h3>Top 5 de la semaine</h3>
                    <span>points</span>
                  </div>
                  <ul className="league-bars">
                    {top5.map((row) => {
                      const width = Math.max(3, Math.round((row.points / maxPoints) * 100));
                      return (
                        <li key={row.group_id} className={row.group_id === myGroupId ? 'is-me' : ''}>
                          <span className="league-bar-name">{row.name}</span>
                          <span className="league-bar-track" aria-hidden="true">
                            <span style={{ width: `${row.points > 0 ? width : 0}%` }} />
                          </span>
                          <span className="league-bar-pts">{row.points.toLocaleString('fr-FR')}</span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              <section className="league-block" aria-label="Classement complet">
                <div className="league-block-head">
                  <h3>Classement complet</h3>
                  <span>{plural(rows.length, 'groupe')}</span>
                </div>
                <ol className="league-list">
                  {rows.map((row, index) => {
                    const rank = index + 1;
                    const mine = row.group_id === myGroupId;
                    const move = movementLabel(row, rank);
                    return (
                      <li key={row.group_id} className={`league-row${mine ? ' is-me' : ''}`}>
                        <span className={`league-rank${rank <= 3 ? ` top-${rank}` : ''}`}>{rank}</span>
                        <span className="league-row-main">
                          <strong title={row.name}>{row.name}</strong>
                          <small>
                            {plural(row.members, 'membre')}
                            {mine ? ' · Ton groupe' : ''}
                          </small>
                        </span>
                        <span className={`league-move ${move.tone}`}>{move.text}</span>
                        <span className="league-pts">
                          {row.points.toLocaleString('fr-FR')}
                          <small> pts</small>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            </>
          )}

          <p className="league-foot-note">
            Marque des points pour ton groupe : sessions d’étude, sport et parts d’objectifs comptent pour le classement.
          </p>

          <button type="button" className="league-close" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
