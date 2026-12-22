import type { ReactNode } from 'react';

type Props = {
  onBack: () => void;
};

/** Page « Confidentialité et données », ouverte depuis la page d'accueil publique ou le profil. */
export default function Privacy({ onBack }: Props) {
  return (
    <div className="lp lp-privacy">
      <div className="lp-privacy-inner">
        <button type="button" className="lp-btn lp-btn-ghost lp-btn-sm lp-privacy-back" onClick={onBack}>
          ← Retour
        </button>

        <p className="lp-eyebrow">LOCK IN</p>
        <h1>Confidentialité et données</h1>
        <p className="lp-lead">
          Lock In est pensé pour un petit groupe d’amis. Voici, en clair, ce qui est enregistré et ce que tu peux
          supprimer.
        </p>

        <Section title="Un groupe privé">
          <p>
            Ton groupe est privé : seuls ses membres voient les lock ins, les objectifs, les séances et les points. Rien
            n’est publié sur un réseau social, et il n’y a ni publicité ni revente de données.
          </p>
          <p>
            Le nom du groupe et ses points de la semaine apparaissent dans le classement des groupes, visible par les
            autres utilisateurs de l’app.
          </p>
        </Section>

        <Section title="Ce qui est enregistré">
          <ul>
            <li>ton pseudo et ton emoji ;</li>
            <li>tes lock ins : révisions (durée), séances de sport, sorties (distance, durée), parts d’objectifs ;</li>
            <li>les objectifs du groupe, les séances ensemble et les votes « Je viens » / « Pas dispo » ;</li>
            <li>le nom de ton groupe et son code d’invitation.</li>
          </ul>
          <p>
            Ces données sont stockées dans une base Supabase hébergée en Europe, dans la région de Paris. Aucun
            Cookie publicitaire, aucun outil de traçage, aucune e-mail n’est demandé.
          </p>
        </Section>

        <Section title="Ton compte et ton code de secours">
          <p>
            L’app crée un compte anonyme sur ton téléphone, sans adresse e-mail. Ton profil est lié à ce navigateur.
          </p>
          <p>
            Pour retrouver ton profil sur un autre appareil (ou après avoir vidé les données du navigateur), ouvre
            l’onglet Profil et note ton code de secours. Sur le nouvel appareil, choisis « J’ai déjà un compte » sur la
            page d’accueil et entre ce code. Ne le partage pas : il donne accès à ton profil.
          </p>
        </Section>

        <Section title="Supprimer tes données">
          <p>
            Dans l’app, tu peux exporter tes données à tout moment depuis l’onglet Profil (fichier JSON) et effacer ton
            profil avec « Supprimer mes données ».
          </p>
          <p>
            Quitter le groupe supprime ton profil, tes lock ins et tes parts d’objectifs. Le dernier membre peut
            supprimer le groupe depuis l’onglet Groupe : les objectifs, séances et votes du groupe sont effacés avec lui.
          </p>
        </Section>

        <Section title="Pas de pub, pas de pistage">
          <p>
            Aucune publicité, aucun partage à des tiers, aucun profilage. Les seuls enregistrements sur ton appareil
            servent au fonctionnement de l’app (session, préférences de rappel, code d’installation).
          </p>
        </Section>

        <div className="lp-privacy-foot">
          <button type="button" className="lp-btn lp-btn-ghost" onClick={onBack}>
            ← Retour
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="lp-privacy-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
