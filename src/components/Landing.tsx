import { useState } from 'react';
import InstallButton from './InstallButton';
import Privacy from './Privacy';
import type { GroupStanding } from '../types';
import '../landing.css';

type Props = {
  standings: GroupStanding[] | null;
  standingsError?: boolean;
  onStart: (mode: 'create' | 'join') => void;
  /** Ouvre l'écran « Retrouver mon profil » (code de secours). */
  onRecover: () => void;
  joinCode?: string;
};

const REPO_URL = 'https://github.com/leodaniel12102010-png/lock-in';

const NAV_LINKS: { href: string; label: string }[] = [
  { href: '#outil', label: 'Ce que ça fait' },
  { href: '#recap', label: 'Récap' },
  { href: '#classement', label: 'Classement' },
  { href: '#faq', label: 'FAQ' },
];

const STEPS = [
  {
    title: 'Crée ton groupe',
    text: 'Choisis un pseudo et un emoji, donne un nom à ton groupe. Tu peux créer un compte avec e-mail et mot de passe, ou continuer sans compte.',
  },
  {
    title: 'Partage le code',
    text: 'Tes potes rejoignent le groupe avec le code, le lien ou le QR. Il n’y a pas de limite de membres.',
  },
  {
    title: 'Lock in chaque jour',
    text: 'Révision, sport, objectifs : chaque effort rapporte des points au groupe et fait grandir ton hexagone.',
  },
];

// Liste façon README : ce que l'outil sait faire, sans blabla.
const FEATURES: { title: string; text: string }[] = [
  {
    title: 'Un hexagone par personne',
    text: 'Six axes (régularité, étude, sport, objectifs, équipe, équilibre) et un rang de E à S. Ton profil évolue avec tes lock ins.',
  },
  {
    title: 'Lock in chronométré',
    text: 'Sessions d’étude, séances de sport, sorties running ou vélo : les points tombent tout seuls.',
  },
  {
    title: 'Objectifs à plusieurs',
    text: 'Objectifs hebdo, mensuels ou tous les deux mois, de groupe ou perso. Chacun ajoute sa part, le groupe valide.',
  },
  {
    title: 'Séances ensemble',
    text: 'Propose une course, une séance ou un passage au CDI. Chacun vote « Je viens » ou « Pas dispo ».',
  },
  {
    title: 'Défi de la semaine',
    text: 'Un défi commun tiré au sort chaque lundi, avec la progression du groupe et l’historique des semaines passées.',
  },
  {
    title: 'Badges et records',
    text: 'Sept jours de suite, 30 jours de suite, 50 km cumulés, 50 heures de révision, objectif atteint… et les records du groupe.',
  },
  {
    title: 'Classement des groupes',
    text: 'Général, étude ou sport : le classement remet les compteurs à zéro chaque lundi.',
  },
  {
    title: 'Récap du dimanche',
    text: 'Points du groupe, MVP, pilier fort, objectifs atteints : un bilan plein écran, à partager en image.',
  },
  {
    title: 'Hors ligne et notifications',
    text: 'Une action faite sans réseau part au retour de la connexion. Rappel du soir et récap du dimanche arrivent en notification.',
  },
  {
    title: 'Code de secours ou e-mail',
    text: 'Sans compte, un code de secours retrouve ton profil sur un autre appareil. Tu peux aussi ajouter un e-mail et un mot de passe.',
  },
];

const FAQ = [
  {
    q: 'C’est gratuit ?',
    a: 'Oui, et ça le restera. Pas d’abonnement, pas de publicité, pas de version payante.',
  },
  {
    q: 'C’est open source ?',
    a: `Oui. Le code est public sous licence MIT : ${REPO_URL}. Tu peux le lire, le déployer pour tes potes ou proposer des changements.`,
  },
  {
    q: 'Faut-il créer un compte ?',
    a: 'Non, c’est facultatif. Au début de l’inscription, tu peux créer un compte avec un e-mail et un mot de passe pour retrouver ton profil sur n’importe quel téléphone. Tu peux aussi continuer sans compte : le profil reste alors lié à ce téléphone, et le code de secours (onglet Profil) permet de le retrouver ailleurs.',
  },
  {
    q: 'Où sont mes données ?',
    a: 'Dans une base Supabase hébergée en Europe, à Paris. Ton groupe est privé : personne d’autre ne voit tes lock ins ni tes objectifs. Pas de pub, pas de pistage, pas de revente. La page « Confidentialité et données » détaille tout.',
  },
  {
    q: 'Est-ce que je peux l’installer sur mon téléphone ?',
    a: 'Oui. Depuis le navigateur, touche « Installer » (ou « Sur l’écran d’accueil » sur iPhone). Lock In s’ouvre alors comme une app, en plein écran.',
  },
];

function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={`lp-brand${small ? ' lp-brand-sm' : ''}`}>
      <span className="lp-brand-mark" aria-hidden="true">
        L
      </span>
      <span className="lp-brand-name">LOCK IN</span>
    </span>
  );
}

function hexPoints(radii: number[], maxR: number): string {
  return radii
    .map((value, i) => {
      const angle = (Math.PI / 180) * (60 * i - 90);
      const r = (Math.max(0, Math.min(100, value)) / 100) * maxR;
      return `${(100 + r * Math.cos(angle)).toFixed(1)},${(100 + r * Math.sin(angle)).toFixed(1)}`;
    })
    .join(' ');
}

function PhoneMockup() {
  return (
    <div className="lp-phone" aria-hidden="true">
      <div className="lp-phone-screen">
        <p className="lp-m-eyebrow">LES 3 LOCKÉS</p>
        <p className="lp-m-hi">Salut Léo</p>

        <div className="lp-m-card lp-m-rank">
          <div className="lp-m-rank-row">
            <span className="lp-m-badge">D</span>
            <div>
              <strong>Rang D · Apprenti</strong>
              <small>54/100 · encore 16 pts pour le rang C</small>
            </div>
          </div>
          <svg viewBox="0 0 200 200" className="lp-m-hex">
            {[78, 56, 34].map((r) => (
              <polygon
                key={r}
                points={hexPoints([100, 100, 100, 100, 100, 100], r)}
                fill="none"
                stroke="rgba(255,255,255,0.10)"
                strokeWidth="1.2"
              />
            ))}
            <polygon
              points={hexPoints([68, 74, 62, 52, 66, 70], 78)}
              fill="rgba(230,200,120,0.16)"
              stroke="#e6c878"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <circle cx="100" cy="100" r="3" fill="#e6c878" />
          </svg>
        </div>

        <div className="lp-m-card">
          <div className="lp-m-card-head">
            <strong>Défi du groupe</strong>
            <span>cette semaine</span>
          </div>
          <p className="lp-m-total">
            1 064 <small>pts</small>
          </p>
          <div className="lp-m-trio">
            <div className="lp-m-trio-row">
              <span className="lp-m-avatar">🐺</span>
              <span className="lp-m-name">Max</span>
              <span className="lp-m-bar">
                <i style={{ width: '100%' }} />
              </span>
              <span className="lp-m-pts">412</span>
            </div>
            <div className="lp-m-trio-row">
              <span className="lp-m-avatar">🚀</span>
              <span className="lp-m-name">Yanis</span>
              <span className="lp-m-bar">
                <i style={{ width: '84%' }} />
              </span>
              <span className="lp-m-pts">358</span>
            </div>
            <div className="lp-m-trio-row lp-m-me">
              <span className="lp-m-avatar">🔥</span>
              <span className="lp-m-name">Léo</span>
              <span className="lp-m-bar">
                <i style={{ width: '70%' }} />
              </span>
              <span className="lp-m-pts">294</span>
            </div>
          </div>
        </div>

        <div className="lp-m-card">
          <div className="lp-m-goal-head">
            <strong>Réviser 20 heures</strong>
            <span>14/20 h</span>
          </div>
          <div className="lp-m-goal-bar">
            <i style={{ width: '70%' }} />
          </div>
          <p className="lp-m-goal-foot">Chaque mois · validé par le groupe</p>
        </div>

        <div className="lp-m-nav">
          <span className="on" />
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}

function StandingsBlock({ standings, standingsError }: { standings: GroupStanding[] | null; standingsError?: boolean }) {
  if (standings === null) {
    if (standingsError) {
      return (
        <div className="lp-standings-state">
          Le classement n’est pas disponible pour le moment. Reviens dans un instant.
        </div>
      );
    }
    return (
      <div className="lp-standings-state lp-standings-loading" aria-live="polite">
        Chargement du classement des groupes…
      </div>
    );
  }

  if (standings.length === 0) {
    return (
      <div className="lp-standings-state">
        Le classement arrive dès que les premiers groupes marquent des points.
      </div>
    );
  }

  const podium = standings.slice(0, 3);
  const rest = standings.slice(3, 6);
  const order: { item: GroupStanding; place: number }[] = [];
  if (podium[1]) order.push({ item: podium[1], place: 2 });
  if (podium[0]) order.push({ item: podium[0], place: 1 });
  if (podium[2]) order.push({ item: podium[2], place: 3 });

  return (
    <div className="lp-standings">
      <div className="lp-podium">
        {order.map(({ item, place }) => (
          <div key={item.group_id} className={`lp-podium-col lp-podium-${place}`}>
            <span className="lp-podium-place">{place}</span>
            <strong className="lp-podium-name">{item.name}</strong>
            <span className="lp-podium-pts">
              {item.points} <small>pts</small>
            </span>
            <span className="lp-podium-members">
              {item.members} membre{item.members > 1 ? 's' : ''}
            </span>
          </div>
        ))}
      </div>

      {rest.length > 0 && (
        <ul className="lp-standings-list">
          {rest.map((item, index) => (
            <li key={item.group_id} className="lp-standing">
              <span className="lp-standing-rank">{index + 4}</span>
              <span className="lp-standing-main">
                <strong className="lp-standing-name">{item.name}</strong>
                <small className="lp-standing-meta">
                  {item.members} membre{item.members > 1 ? 's' : ''}
                  {item.prev_points > 0 ? ` · ${item.prev_points} pts la semaine dernière` : ''}
                </small>
              </span>
              <span className="lp-standing-pts">
                {item.points} <small>pts</small>
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="lp-standings-note">
        Points de la semaine en cours, tous groupes confondus. Remise à zéro chaque lundi.
      </p>
    </div>
  );
}

export default function Landing({ standings, standingsError, onStart, onRecover, joinCode }: Props) {
  const [view, setView] = useState<'home' | 'privacy'>('home');

  if (view === 'privacy') {
    return <Privacy onBack={() => setView('home')} />;
  }

  return (
    <div className="lp">
      {joinCode && (
        <div className="lp-invite" role="region" aria-label="Invitation à rejoindre un groupe">
          <div className="lp-invite-inner">
            <span>
              Tu es invité à rejoindre un groupe <span className="lp-invite-code">{joinCode}</span>
            </span>
            <button type="button" className="lp-btn lp-btn-primary lp-btn-sm" onClick={() => onStart('join')}>
              Rejoindre
            </button>
          </div>
        </div>
      )}

      <header className="lp-nav">
        <div className="lp-wrap lp-nav-inner">
          <a href="#top" className="lp-brand-link" aria-label="Lock In, haut de page">
            <Logo />
          </a>
          <nav className="lp-nav-links" aria-label="Sections de la page">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              GitHub ↗
            </a>
          </nav>
          <div className="lp-nav-cta">
            <button type="button" className="lp-nav-return" onClick={onRecover}>
              J’ai déjà un compte
            </button>
            <button type="button" className="lp-btn lp-btn-primary lp-btn-sm" onClick={() => onStart('create')}>
              Créer mon groupe
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ---------- héros ---------- */}
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-inner">
            <div className="lp-hero-copy">
              <p className="lp-pill">
                <span className="lp-pill-dot" aria-hidden="true" />
                Outil gratuit · open source · entre potes
              </p>
              <h1 className="lp-h1">L’outil pour lock in entre potes.</h1>
              <p className="lp-lead">
                Révisions, sport, objectifs : tout le monde voit qui tient le rythme. Gratuit, open source, sans pub, sans
                abonnement. Le compte est facultatif.
              </p>
              <div className="lp-cta-row">
                <button type="button" className="lp-btn lp-btn-primary lp-btn-lg" onClick={() => onStart('create')}>
                  Créer mon groupe
                </button>
                <button type="button" className="lp-btn lp-btn-ghost lp-btn-lg" onClick={() => onStart('join')}>
                  Rejoindre un groupe
                </button>
                <InstallButton className="lp-btn lp-btn-ghost lp-btn-lg" />
                <a className="lp-btn lp-btn-ghost lp-btn-lg" href={REPO_URL} target="_blank" rel="noreferrer">
                  Code source ↗
                </a>
              </div>
              <p className="lp-trust">
                Gratuit · Open source · Sans pub · Sans abonnement · Sans compte obligatoire
              </p>
              <p className="lp-return">
                Déjà un compte sur un autre appareil ?{' '}
                <button type="button" className="lp-text-link" onClick={onRecover}>
                  J’ai déjà un compte
                </button>
              </p>
            </div>
            <div className="lp-hero-visual">
              <div className="lp-glow" aria-hidden="true" />
              <PhoneMockup />
            </div>
          </div>
        </section>

        {/* ---------- comment ça marche ---------- */}
        <section className="lp-section" id="comment">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <p className="lp-eyebrow">Comment ça marche</p>
              <h2 className="lp-h2">Trois étapes, et c’est parti.</h2>
            </div>
            <ol className="lp-steps">
              {STEPS.map((step, index) => (
                <li key={step.title} className="lp-step">
                  <span className="lp-step-num" aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------- ce que ça fait, façon README ---------- */}
        <section className="lp-section" id="outil">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <p className="lp-eyebrow">Ce que ça fait</p>
              <h2 className="lp-h2">Sans blabla, voilà la liste.</h2>
              <p className="lp-sub">
                Pas de fil d’actualité interminable ni de likes. Des chiffres, un groupe, et le code sur GitHub si tu veux
                voir comment c’est fait.
              </p>
            </div>
            <ul className="lp-readme">
              {FEATURES.map((feature) => (
                <li key={feature.title}>
                  <strong>{feature.title}</strong>
                  <span>{feature.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- récap du dimanche ---------- */}
        <section className="lp-section lp-section-recap" id="recap">
          <div className="lp-wrap lp-recap-grid">
            <div className="lp-recap-copy">
              <p className="lp-eyebrow">Le dimanche</p>
              <h2 className="lp-h2">Un récap de la semaine.</h2>
              <p className="lp-sub">
                Chaque dimanche, Lock In prépare un bilan plein écran : les points du groupe, le MVP, ton pilier fort,
                ton meilleur jour et les objectifs atteints. À partager en image si tu veux frimer.
              </p>
              <ul className="lp-recap-list">
                <li>Des slides à faire défiler, à partager en message ou en image.</li>
                <li>Les chiffres de la semaine : points, heures de révision, kilomètres, parts d’objectifs.</li>
                <li>Les semaines passées restent consultables.</li>
              </ul>
            </div>

            <div className="lp-wrapped" aria-hidden="true">
              <span className="lp-wrapped-glow lp-wrapped-glow-a" />
              <span className="lp-wrapped-glow lp-wrapped-glow-b" />
              <div className="lp-wrapped-body">
                <div className="lp-wrapped-top">
                  <span>Récap de la semaine</span>
                  <span>1/6</span>
                </div>
                <p className="lp-wrapped-title">Le groupe n’a rien lâché.</p>
                <p className="lp-wrapped-big">
                  1 064 <small>pts</small>
                </p>
                <div className="lp-wrapped-stats">
                  <div className="lp-wrapped-stat">
                    <strong>🐺 Max</strong>
                    <span>MVP · 412 pts</span>
                  </div>
                  <div className="lp-wrapped-stat">
                    <strong>3 objectifs</strong>
                    <span>atteints cette semaine</span>
                  </div>
                  <div className="lp-wrapped-stat">
                    <strong>6 jours</strong>
                    <span>avec au moins un lock in</span>
                  </div>
                </div>
                <div className="lp-wrapped-dots">
                  <i className="on" />
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------- classement des groupes ---------- */}
        <section className="lp-section" id="classement">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <p className="lp-eyebrow">Classement des groupes</p>
              <h2 className="lp-h2">Ton groupe contre les autres groupes.</h2>
              <p className="lp-sub">
                Chaque lock in rapporte des points à ton groupe. Le lundi, les compteurs repartent de zéro et tout le
                monde peut prendre la tête.
              </p>
            </div>
            <StandingsBlock standings={standings} standingsError={standingsError} />
          </div>
        </section>

        {/* ---------- FAQ ---------- */}
        <section className="lp-section" id="faq">
          <div className="lp-wrap lp-faq-wrap">
            <div className="lp-section-head">
              <p className="lp-eyebrow">Questions fréquentes</p>
              <h2 className="lp-h2">Les questions qu’on nous pose.</h2>
            </div>
            <div className="lp-faq">
              {FAQ.map((item) => (
                <details key={item.q} className="lp-faq-item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ---------- appel final ---------- */}
        <section className="lp-final">
          <div className="lp-wrap">
            <div className="lp-final-card">
              <div className="lp-final-glow" aria-hidden="true" />
              <p className="lp-eyebrow">Open source</p>
              <h2 className="lp-h2">Teste, c’est gratuit.</h2>
              <p className="lp-sub">
                Crée ton groupe, envoie le code à tes potes. Le code est sur GitHub si tu veux voir comment c’est fait, le
                déployer pour toi ou proposer des changements.
              </p>
              <div className="lp-cta-row lp-cta-center">
                <button type="button" className="lp-btn lp-btn-primary lp-btn-lg" onClick={() => onStart('create')}>
                  Créer mon groupe
                </button>
                <button type="button" className="lp-btn lp-btn-ghost lp-btn-lg" onClick={() => onStart('join')}>
                  J’ai un code
                </button>
                <button type="button" className="lp-btn lp-btn-ghost lp-btn-lg" onClick={onRecover}>
                  J’ai déjà un compte
                </button>
                <InstallButton className="lp-btn lp-btn-ghost lp-btn-lg" />
                <a className="lp-btn lp-btn-ghost lp-btn-lg" href={REPO_URL} target="_blank" rel="noreferrer">
                  Voir sur GitHub ↗
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <div className="lp-footer-brand">
            <Logo small />
            <p>Étude, sport, objectifs. Entre potes. Code source sous licence MIT.</p>
          </div>
          <nav className="lp-footer-links" aria-label="Liens de pied de page">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              GitHub ↗
            </a>
            <button type="button" className="lp-link-btn" onClick={() => setView('privacy')}>
              Confidentialité et données
            </button>
          </nav>
        </div>
        <div className="lp-wrap lp-footer-bottom">
          <span>Lock In</span>
          <span>Fait par des potes, pour des potes.</span>
        </div>
      </footer>
    </div>
  );
}
