import { useEffect, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import { PILLARS } from '../lib/logic';
import { buildRecapAtOffset, recapHistoryLimit, recapShareText, trioPlace, type RecapData, type RecapGoal } from '../lib/recap';
import { renderRecapImage } from '../lib/recapImage';
import type { GroupData } from '../lib/store';
import '../recap.css';
import '../recap-extra.css';

type Props = {
  recap: RecapData;
  groupName: string;
  onClose: () => void;
  onOpenLeague?: () => void;
  /** Données du groupe et membre courant : si fournis, le récap permet de revoir les semaines passées. */
  data?: GroupData;
  memberId?: string;
};

const SLIDE_COUNT = 7;
const SLIDE_TITLES = [
  'Couverture',
  'Le groupe',
  'Toi',
  'Les objectifs',
  'Les moments forts',
  'Le classement des groupes',
  'À la semaine prochaine',
];

const DOMAIN_CLASS: Record<RecapGoal['domain'], string> = {
  study: 'recap-d-study',
  sport: 'recap-d-sport',
  group: 'recap-d-group',
};

const DOMAIN_LABELS: Record<RecapGoal['domain'], string> = {
  study: 'Étude',
  sport: 'Sport',
  group: 'Ensemble',
};

function fmtPts(n: number): string {
  return `${n} pt${Math.abs(n) > 1 ? 's' : ''}`;
}

function fmtAmount(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
}

function fmtKm(km: number): string {
  return `${km.toFixed(1).replace('.', ',')} km`;
}

function fmtMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} h` : `${h} h ${rest}`;
}

function placeLabel(n: number): string {
  return trioPlace(n);
}

/** Récap de la semaine, façon Spotify Wrapped : slides plein écran en dégradés, à faire défiler. */
export default function WeeklyRecap({ recap: baseRecap, groupName, onClose, onOpenLeague, data, memberId }: Props) {
  const [index, setIndex] = useState(0);
  const [shareState, setShareState] = useState<'idle' | 'done' | 'copied'>('idle');
  const [imageState, setImageState] = useState<'idle' | 'busy' | 'shared' | 'saved'>('idle');
  const [weekOffset, setWeekOffset] = useState(0);
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const shareTimer = useRef<number | null>(null);
  const imageTimer = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  // Semaines passées : uniquement quand les données du groupe sont fournies.
  const maxOffset = data && memberId ? recapHistoryLimit(data) : 0;
  const offset = Math.min(weekOffset, maxOffset);
  const recap = data && memberId && offset > 0 ? buildRecapAtOffset(data, memberId, offset) : baseRecap;

  const go = (delta: number) => setIndex((i) => Math.min(SLIDE_COUNT - 1, Math.max(0, i + delta)));
  const goTo = (n: number) => setIndex(Math.min(SLIDE_COUNT - 1, Math.max(0, n)));

  // Le focus entre dans le récap, Tab y reste, Échap ferme, flèches pour changer de slide.
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setIndex((i) => Math.min(SLIDE_COUNT - 1, i + 1));
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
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
      document.body.style.overflow = previousOverflow;
      if (shareTimer.current !== null) window.clearTimeout(shareTimer.current);
      if (imageTimer.current !== null) window.clearTimeout(imageTimer.current);
      if (previousFocus && document.contains(previousFocus)) previousFocus.focus({ preventScroll: true });
    };
  }, [onClose]);

  const copyText = async () => {
    const text = recapShareText(recap, groupName);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        setShareState('copied');
        if (shareTimer.current !== null) window.clearTimeout(shareTimer.current);
        shareTimer.current = window.setTimeout(() => setShareState('idle'), 2200);
        return;
      }
    } catch {
      // presse-papiers refusé : on propose la copie manuelle
    }
    window.prompt('Copie ton récap :', text);
  };

  // Partage de l'image du récap (fichier PNG) ; téléchargement si le partage de fichiers n'est pas disponible.
  // En cas d'échec de l'image, on retombe sur la copie du texte.
  const shareImage = async () => {
    if (imageState === 'busy') return;
    setImageState('busy');
    try {
      const blob = await renderRecapImage(recap, groupName);
      const text = recapShareText(recap, groupName);
      const weekKey = new Date(recap.weekStart).toISOString().slice(0, 10);
      const fileName = `lockin-recap-${weekKey}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });
      let canShareFile = false;
      try {
        canShareFile =
          typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [file] });
      } catch {
        canShareFile = false;
      }
      if (canShareFile) {
        await navigator.share({ files: [file], title: 'Mon récap Lock In', text });
        setImageState('shared');
        if (imageTimer.current !== null) window.clearTimeout(imageTimer.current);
        imageTimer.current = window.setTimeout(() => setImageState('idle'), 2600);
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setImageState('saved');
        if (imageTimer.current !== null) window.clearTimeout(imageTimer.current);
        imageTimer.current = window.setTimeout(() => setImageState('idle'), 2600);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setImageState('idle');
        return;
      }
      setImageState('idle');
      await copyText();
    }
  };

  const onTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1) {
      touchStart.current = null;
      return;
    }
    const t = event.touches[0];
    if (t) touchStart.current = { x: t.clientX, y: t.clientY };
  };

  const onTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const t = event.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    // Glisser vers le bas ferme le récap.
    if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) {
      onClose();
      return;
    }
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) go(1);
    else go(-1);
  };

  const me = recap.me;
  const maxPoints = Math.max(1, ...recap.members.map((m) => m.points));
  const hasMoment = Boolean(recap.bestTrip || recap.longestStudy || recap.meetupsDone > 0);
  const imageLabel =
    imageState === 'busy'
      ? 'Préparation de l’image…'
      : imageState === 'shared'
        ? 'Partagé ✓'
        : imageState === 'saved'
          ? 'Image enregistrée ✓'
          : 'Partager mon récap';
  const textLabel = shareState === 'copied' ? 'Texte copié ✓' : 'Copier le texte';

  return (
    <div
      className="recap-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Récap de la semaine"
      ref={overlayRef}
    >
      <div
        className={`recap-story recap-g${index}`}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <span className="recap-blob recap-blob-a" aria-hidden="true" />
        <span className="recap-blob recap-blob-b" aria-hidden="true" />

        <header className="recap-top">
          <div className="recap-progress" aria-hidden="true">
            {Array.from({ length: SLIDE_COUNT }, (_, i) => (
              <span key={i} className={`recap-seg${i <= index ? ' filled' : ''}`} />
            ))}
          </div>
          <button
            type="button"
            className="recap-close"
            ref={closeRef}
            onClick={onClose}
            aria-label="Fermer le récap"
          >
            ✕
          </button>
        </header>

        {maxOffset > 0 && (
          <div className="recap-weeknav">
            <button
              type="button"
              className="recap-weekbtn"
              onClick={() => setWeekOffset(Math.min(maxOffset, offset + 1))}
              disabled={offset >= maxOffset}
              aria-label="Voir la semaine précédente"
            >
              ‹
            </button>
            <span className="recap-weekcurrent" aria-live="polite">
              {offset === 0 ? 'Semaine affichée' : offset === 1 ? 'Il y a 1 semaine' : `Il y a ${offset} semaines`}
            </span>
            <button
              type="button"
              className="recap-weekbtn"
              onClick={() => setWeekOffset(Math.max(0, offset - 1))}
              disabled={offset <= 0}
              aria-label="Voir la semaine suivante"
            >
              ›
            </button>
          </div>
        )}

        <p className="recap-sr" aria-live="polite">
          Slide {index + 1} sur {SLIDE_COUNT} : {SLIDE_TITLES[index]}
        </p>

        <section
          className="recap-stage"
          key={index}
          aria-label={`Slide ${index + 1} sur ${SLIDE_COUNT} : ${SLIDE_TITLES[index]}`}
        >
          <div className={`recap-inner${index === 0 || index === 2 || index === 6 ? ' recap-center' : ''}`}>
            {index === 0 && (
              <>
                <p className="recap-kicker">Ton récap · {recap.isCurrentWeek ? 'semaine en cours' : 'semaine terminée'}</p>
                <h2 className="recap-title">TON RÉCAP</h2>
                <p className="recap-sub">La semaine de {groupName}</p>
                <p className="recap-period">{recap.weekLabel}</p>
                <p className="recap-big">{recap.totalPoints}</p>
                <p className="recap-big-label">pts du groupe</p>
                {recap.totalPoints === 0 ? (
                  <p className="recap-note">
                    {recap.isCurrentWeek
                      ? 'Semaine calme pour l’instant. Chaque lock in compte.'
                      : 'Semaine calme. On repart à zéro cette semaine.'}
                  </p>
                ) : recap.prevTotalPoints > 0 && recap.prevTotalPoints !== recap.totalPoints ? (
                  <p className="recap-compare">
                    {recap.totalPoints > recap.prevTotalPoints ? '↑' : '↓'}{' '}
                    {fmtPts(Math.abs(recap.totalPoints - recap.prevTotalPoints))}{' '}
                    {recap.totalPoints > recap.prevTotalPoints ? 'de plus' : 'de moins'} que la semaine d’avant (
                    {recap.prevTotalPoints} pts)
                  </p>
                ) : null}
              </>
            )}

            {index === 1 && (
              <>
                <p className="recap-kicker">Le groupe</p>
                <h2 className="recap-heading">La semaine du groupe</h2>
                <div className="recap-tags">
                  {recap.trioRank && (
                    <span className="recap-tag">
                      Rang {recap.trioRank.rank} · {recap.trioRank.label}
                    </span>
                  )}
                  <span className="recap-tag">
                    {recap.trioActiveDays} jour{recap.trioActiveDays > 1 ? 's' : ''} actif
                    {recap.trioActiveDays > 1 ? 's' : ''}
                  </span>
                </div>
                {recap.members.length > 0 ? (
                  <ul className="recap-members">
                    {recap.members.map((m, i) => {
                      const isMvp = recap.mvp?.id === m.id;
                      return (
                        <li key={m.id} className={`recap-member${isMvp ? ' is-mvp' : ''}`}>
                          <div className="recap-member-head">
                            <span className="recap-member-name">
                              {m.emoji} {m.name}
                              {isMvp && <span className="recap-mvp">MVP</span>}
                            </span>
                            <strong>{fmtPts(m.points)}</strong>
                          </div>
                          <div className="recap-bar" aria-hidden="true">
                            <span style={{ width: `${Math.round((m.points / maxPoints) * 100)}%` }} />
                          </div>
                          <small>
                            {placeLabel(i + 1)} · {m.lockins} lock in{m.lockins > 1 ? 's' : ''} · {m.activeDays} j actif
                            {m.activeDays > 1 ? 's' : ''}
                          </small>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="recap-note">Aucun membre pour l’instant.</p>
                )}
                {recap.totalPoints === 0 && (
                  <p className="recap-note">
                    Personne n’a lock in {recap.isCurrentWeek ? 'cette semaine' : 'la semaine dernière'}. Le groupe repart à zéro,
                    à vous de jouer.
                  </p>
                )}
              </>
            )}

            {index === 2 && (
              <>
                <p className="recap-kicker">Toi</p>
                <h2 className="recap-heading">
                  {me.emoji} {me.name}
                </h2>
                {me.points > 0 ? (
                  <>
                    <p className="recap-big">{me.points}</p>
                    <p className="recap-big-label">
                      pts {recap.isCurrentWeek ? 'cette semaine' : 'la semaine dernière'} · {placeLabel(me.rankInTrio)} du groupe
                    </p>
                    <div className="recap-stats">
                      <div>
                        <strong>{me.lockins}</strong>
                        <span>lock ins</span>
                      </div>
                      <div>
                        <strong>{me.activeDays}</strong>
                        <span>jours actifs</span>
                      </div>
                      <div>
                        <strong>{placeLabel(me.rankInTrio)}</strong>
                        <span>du groupe</span>
                      </div>
                    </div>
                    {me.strongest && (
                      <p className="recap-highlight">
                        Ton pilier fort : <strong>{PILLARS[me.strongest.pillar].label}</strong>
                        <br />
                        <span>{me.strongest.value}</span>
                      </p>
                    )}
                    {me.bestDay && (
                      <p className="recap-note">
                        Ton meilleur jour : {me.bestDay.label} ({me.bestDay.count} lock in
                        {me.bestDay.count > 1 ? 's' : ''}).
                      </p>
                    )}
                  </>
                ) : (
                  <p className="recap-lead recap-lead-soft">
                    Cette semaine, tu as regardé les autres briller. À toi de jouer.
                  </p>
                )}
              </>
            )}

            {index === 3 && (
              <>
                <p className="recap-kicker">Les objectifs</p>
                <h2 className="recap-heading">
                  {recap.goalsReached > 0
                    ? `${recap.goalsReached} objectif${recap.goalsReached > 1 ? 's' : ''} atteint${recap.goalsReached > 1 ? 's' : ''}`
                    : 'Les objectifs du groupe'}
                </h2>
                {recap.goals.length === 0 ? (
                  <p className="recap-lead recap-lead-soft">
                    Aucun objectif n’a bougé {recap.isCurrentWeek ? 'cette semaine' : 'la semaine dernière'}. Un petit effort et ça
                    repart.
                  </p>
                ) : (
                  <>
                    {recap.starGoal && (
                      <div className="recap-star">
                        <p className="recap-star-label">L’objectif star de la semaine</p>
                        <strong className="recap-star-title">{recap.starGoal.title}</strong>
                        <p className="recap-star-value">
                          +{fmtAmount(recap.starGoal.amount)} sur {fmtAmount(recap.starGoal.target)} {recap.starGoal.unit} · +
                          {fmtPts(recap.starGoal.points)}
                        </p>
                      </div>
                    )}
                    <ul className="recap-goals">
                      {recap.goals.map((g) => (
                        <li key={g.id}>
                          <span className={`recap-dot-domain ${DOMAIN_CLASS[g.domain]}`} aria-hidden="true" />
                          <span className="recap-goal-main">
                            <strong>{g.title}</strong>
                            <small>
                              {DOMAIN_LABELS[g.domain]} · {fmtAmount(g.amount)}/{fmtAmount(g.target)} {g.unit}
                            </small>
                          </span>
                          <span className="recap-goal-pts">+{g.points} pts</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}

            {index === 4 && (
              <>
                <p className="recap-kicker">Les moments forts</p>
                <h2 className="recap-heading">Vos moments de la semaine</h2>
                {hasMoment ? (
                  <div className="recap-moments">
                    {recap.bestTrip && (
                      <div className="recap-moment">
                        <span className="recap-moment-label">Plus longue sortie</span>
                        <strong>{fmtKm(recap.bestTrip.km)}</strong>
                        <span>
                          {recap.bestTrip.topic} · {recap.bestTrip.memberEmoji} {recap.bestTrip.memberName}
                        </span>
                      </div>
                    )}
                    {recap.longestStudy && (
                      <div className="recap-moment">
                        <span className="recap-moment-label">Plus longue session de révision</span>
                        <strong>{fmtMinutes(recap.longestStudy.minutes)}</strong>
                        <span>
                          {recap.longestStudy.memberEmoji} {recap.longestStudy.memberName}
                        </span>
                      </div>
                    )}
                    {recap.meetupsDone > 0 && (
                      <div className="recap-moment">
                        <span className="recap-moment-label">Séances ensemble</span>
                        <strong>{recap.meetupsDone}</strong>
                        <span>
                          faite{recap.meetupsDone > 1 ? 's' : ''} {recap.isCurrentWeek ? 'cette semaine' : 'la semaine dernière'}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="recap-lead recap-lead-soft">
                    Pas de moment fort {recap.isCurrentWeek ? 'cette semaine' : 'la semaine dernière'}.{' '}
                    {recap.isCurrentWeek ? 'Il reste du temps.' : 'La prochaine est à vous.'}
                  </p>
                )}
              </>
            )}

            {index === 5 && (
              <>
                <p className="recap-kicker">Le classement des groupes</p>
                <h2 className="recap-heading">Et face aux autres groupes ?</h2>
                {recap.totalPoints > 0 ? (
                  <p className="recap-lead">
                    Votre groupe a marqué {fmtPts(recap.totalPoints)} {recap.isCurrentWeek ? 'cette semaine' : 'la semaine dernière'}.
                    Regardez où il se situe face aux autres groupes.
                  </p>
                ) : (
                  <p className="recap-lead">
                    {recap.isCurrentWeek
                      ? 'Cette semaine, le groupe n’a pas encore marqué de points. Chaque lock in compte pour le classement des groupes.'
                      : 'La semaine dernière, le groupe n’a pas marqué de points. Chaque lock in compte pour le classement des groupes.'}
                  </p>
                )}
                {onOpenLeague && (
                  <div className="recap-actions">
                    <button type="button" className="recap-cta" onClick={onOpenLeague}>
                      Voir le classement des groupes
                    </button>
                  </div>
                )}
                <p className="recap-note">
                  Le classement des groupes remet les compteurs à zéro chaque lundi. Les points de la semaine sont comptés
                  pour ton groupe.
                </p>
              </>
            )}

            {index === 6 && (
              <>
                <p className="recap-kicker">À la semaine prochaine</p>
                <h2 className="recap-title">ON REMET ÇA ?</h2>
                <p className="recap-lead">
                  Même groupe, mêmes objectifs : {groupName} repart lundi. Un lock in, et la machine est relancée.
                </p>
                <div className="recap-actions">
                  <button
                    type="button"
                    className="recap-cta"
                    onClick={() => void shareImage()}
                    disabled={imageState === 'busy'}
                  >
                    {imageLabel}
                  </button>
                  <button type="button" className="recap-cta recap-cta-ghost" onClick={() => void copyText()}>
                    {textLabel}
                  </button>
                  <button type="button" className="recap-cta recap-cta-ghost" onClick={onClose}>
                    Fermer le récap
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        <footer className="recap-footer">
          <button type="button" className="recap-nav" onClick={() => go(-1)} disabled={index === 0}>
            ← Précédent
          </button>
          <div className="recap-dots" role="tablist" aria-label="Slides du récap">
            {Array.from({ length: SLIDE_COUNT }, (_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Aller au slide ${i + 1} : ${SLIDE_TITLES[i]}`}
                className={`recap-dot-btn${i === index ? ' active' : ''}`}
                onClick={() => goTo(i)}
              />
            ))}
          </div>
          {index < SLIDE_COUNT - 1 ? (
            <button type="button" className="recap-nav recap-nav-next" onClick={() => go(1)}>
              Suivant →
            </button>
          ) : (
            <button type="button" className="recap-nav recap-nav-next" onClick={onClose}>
              Fermer
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
