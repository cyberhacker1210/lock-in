# Lock In

Application web (PWA) pour tenir ses révisions et ses objectifs **entre potes**, en internat.
Chaque lock in rapporte des points au groupe. Le groupe grimpe les rangs E → S, remplit un
hexagone à six axes, tient une série commune et se compare aux autres groupes dans un
classement hebdomadaire. Le dimanche, un récap façon « Wrapped » résume la semaine.

**En ligne** : https://lock-in-navy-theta.vercel.app
**Code source** : https://github.com/cyberhacker1210/lock-in (licence MIT).

## Ce que contient l'app

- **Page d'accueil publique** (`/`) : présentation, classement live des groupes, FAQ. Elle
  ne s'affiche que pour les nouveaux visiteurs : un appareil qui a déjà créé un compte ouvre
  directement l'app, ou l'écran « Retrouver mon profil » si la session a expiré.
- **Inscription en 3 étapes** : pseudo et emoji, compte facultatif (e-mail + mot de passe, ou
  « Continuer sans compte »), puis créer un groupe ou rejoindre un groupe avec un code ou un
  lien `/?join=CODE`. On entre ensuite directement dans l'app. Un groupe n'a pas de limite de
  membres. Pour retrouver un profil existant : « J'ai déjà un compte » (code de secours à
  10 caractères, ou e-mail et mot de passe).
- **5 onglets** : Lock in, Objectifs, Groupe, Stats, Profil. On passe d'un onglet au suivant en
  glissant le doigt sur l'écran (ou avec la barre du bas). L'accueil Lock in est épuré : salut,
  points de la semaine, les 3 piliers (Étude, Sport, Objectifs) et l'activité du jour.
- **Objectifs** : onglet dédié. Liste Groupe / Perso, proposition d'objectif avec idées prêtes,
  vote « Je suis partant », ajout de sa part, historique et modification. Le bouton
  « Séances › » en haut ouvre l'écran « Séances ensemble » (proposer, voter, compter pour un
  objectif).
- **Groupe** : membres classés par points de la semaine, invitation (code, lien, QR). Les
  sections repliées regroupent l'activité du groupe, les rappels et les réglages.
- **Stats** : onglet dédié. Récap de la semaine (pastille « Nouveau » tant qu'il n'a pas été
  vu), statistiques du groupe (activité sur 12 semaines, points par semaine, cette semaine,
  par sport, records), défi de la semaine avec son historique, et accès au classement des
  groupes.
- **Profil** : rang et hexagone en tête ; détail par axe, cible, badges et évolution en
  sections repliées ; sauvegarde (connexion e-mail, code de secours), installation de l'app et
  données personnelles.
- **Compétition** : classement des groupes (points de la semaine, remise à zéro le lundi),
  podium, mouvement par rapport à la semaine précédente, et onglets Général / Étude / Sport.
- **Récap du dimanche** : 7 slides (semaine, groupe, toi, objectifs, moments forts, classement),
  historique des semaines passées, partage en texte ou en image PNG (canvas), glisser vers le
  bas pour fermer. Il s'ouvre depuis l'onglet Stats (ou depuis la notification du dimanche).
- **Défi de la semaine** : un défi collectif tiré au sort chaque lundi (calculé sur les données
  du groupe), avec barre de progression et historique des semaines passées, dans l'onglet
  Stats. Badges personnels avec progression visible dans Profil → Mes badges.
- **Invitations** : code du groupe, lien `/?join=CODE`, partage natif, QR code généré sur
  l'appareil.
- **Hors ligne** : les actions faites sans réseau (lock in, objectifs, parts, séances, votes)
  sont gardées dans une file locale et envoyées automatiquement au retour du réseau.
- **Confort mobile** : glissement entre onglets, glissement vers le bas pour fermer le récap,
  le classement et le profil d'un pote, petite vibration au changement d'onglet, aide à
  l'installation sur l'écran d'accueil.
- **Connexion e-mail** : proposée au début de l'inscription (facultative) et dans
  Profil → Retrouver mon profil → Connexion e-mail, ajouter un e-mail et un mot de passe pour
  retrouver son profil sur n'importe quel téléphone (même profil Supabase, sans code de secours).
- **Réglages** : dans Groupe → Réglages : pseudo/emoji, renommer le groupe, retirer un membre
  (hors créateur), supprimer le groupe. Un objectif se modifie depuis son détail.
- **Données** : export JSON, page Confidentialité, code de secours. « Supprimer mes données » efface le profil, les lock ins, les groupes devenus vides et le compte de connexion (e-mail libéré pour recréer un compte).
- **PWA** : installable (Android/desktop via le prompt, iOS via Partager → Écran d'accueil),
  précache de l'app et bannière hors ligne.
- **Notifications push (app fermée)** : rappel quotidien à l'heure choisie (seulement si rien
  n'a été fait ce jour-là) et alerte « récap prêt » le dimanche à 18 h, envoyés par une Edge
  Function Supabase planifiée.

## Stack

React 19 + TypeScript + Vite 7, Supabase (Postgres + Auth anonyme + RLS + Edge Function
`send-push` pour les notifications app fermée). Sans variables Supabase, l'app bascule en
**mode local** (localStorage).

## Lancer en local

```bash
npm install
cp .env.example .env   # puis remplir les 2 variables Supabase (facultatif : mode local sinon)
npm run dev            # http://127.0.0.1:5173
```

Variables (Project Settings → API dans Supabase) :

| Variable | Rôle |
| --- | --- |
| `VITE_SUPABASE_URL` | URL du projet |
| `VITE_SUPABASE_ANON_KEY` | Clé publique `anon` |
| `VITE_VAPID_PUBLIC_KEY` | Clé publique VAPID pour les notifications push (facultatif : sans elle, pas de push) |

Ne jamais mettre la clé `service_role` ni la clé privée VAPID dans le front.

## Base de données Supabase

Les fichiers SQL sont dans `supabase/` :

1. **Installation neuve** : exécuter `schema.sql` (schéma complet, v13 incluse).
2. **Base existante** : appliquer les migrations dans l'ordre (`upgrade_v9.sql`, `upgrade_v10.sql`,
   `upgrade_v11.sql`, `upgrade_v12_push.sql`, `upgrade_v13_email_login.sql`) ; si la base est
   déjà plus récente, lancer seulement les suivantes.
   - v9 : classement des groupes, code de secours, retrait d'un membre.
   - v10 : codes d'invitation privés (RPC `create_group` et `join_group_by_code`), objectifs
     modifiables par leur auteur seulement.
   - v11 : plus de limite de 3 membres par groupe (triggers `members_trio_limit*` supprimés,
     `join_group_by_code` sans plafond).
   - v12 : notifications push (`push_subscriptions`, colonnes `notify_enabled`, `reminder_hour`,
     `tz_offset_min`, `last_reminder_on`, `last_recap_on` sur `members`, planification pg_cron
     toutes les 10 minutes si pg_cron et pg_net sont actifs).
   - v13 : connexion par e-mail + mot de passe (RPC `set_login_email` et `my_login_email`).
   - v14 : classement des groupes par catégorie (`group_leaderboard` renvoie aussi les points
     d'étude et de sport, semaine en cours et précédente).
   - v15 : suppression complète du compte (`delete_my_account` : profil, groupes vides,
     identités et compte de connexion ; l'e-mail redevient libre).
3. **Démo (facultatif)** : `demo_seed.sql` ajoute le groupe DEMO1 (3 mois d'historique),
   deux groupes rivaux (FORCE, PREPA) et le groupe vide `goat`.

Dans Supabase → Authentication → URL Configuration, ajouter l'URL de production dans
**Site URL** et **Redirect URLs** (l'app n'utilise que l'auth anonyme et la connexion
mot de passe ; aucun e-mail n'est envoyé par Supabase).

### Notifications push (app fermée)

- Edge Function : `supabase/functions/send-push/index.ts` (slug `send-push`,
  `verify_jwt = false`, importe `npm:web-push`). Elle lit `push_subscriptions` et `members` avec
  la clé service role injectée par Supabase.
- Secrets à créer dans Edge Functions → Secrets : `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT` (ex. `mailto:contact@lock-in.app`). La clé publique doit aussi être dans
  `VITE_VAPID_PUBLIC_KEY` au build.
- Planification : job pg_cron `lockin-push`, toutes les 10 minutes (`net.http_post` vers
  `https://<ref>.supabase.co/functions/v1/send-push`). Les extensions `pg_cron` et `pg_net`
  doivent être actives.
- Côté app : quand les notifications sont activées dans Groupe → Rappels, l'appareil
  s'abonne au push (service worker `public/sw.js`) et enregistre l'abonnement et le fuseau
  dans `push_subscriptions`. Sans permission, les alertes app ouverte continuent de marcher.

## Build et déploiement

```bash
npm run typecheck
npm run build          # génère dist/
npm run preview        # tester le build sur http://127.0.0.1:4173
```

Le site est une SPA servie par Vite : toutes les routes (`/`, `/?join=CODE`) retombent sur
`index.html`. Trois fichiers de config sont fournis :

- **Vercel** : importer le dépôt GitHub, `vercel.json` gère le rewrites SPA. Ajouter les 3
  variables d'environnement (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`,
  `VITE_VAPID_PUBLIC_KEY`) dans Project → Settings → Environment Variables, puis redéployer.
- **Netlify** : `netlify.toml` + `public/_redirects` (copié dans `dist/`). Variables dans
  Site configuration → Environment variables.
- **Autre hébergeur statique** : publier `dist/` avec une règle de fallback sur `index.html`.

La PWA exige **HTTPS** en production (service worker et installation). En local,
`127.0.0.1` est accepté par le navigateur.

## Limites connues

- **Notifications app fermée** : le rappel quotidien et le récap du dimanche passent par le
  push (permission du navigateur requise, appareil abonné, Edge Function et pg_cron actifs).
  Les relances « un pote vient de lock in » restent limitées à l'app ouverte.
- **Connexion e-mail** : facultative, sans vérification d'adresse ni réinitialisation par
  e-mail (pas de SMTP). Un mot de passe perdu se récupère avec le **code de secours**.
  Sans connexion e-mail, l'identité reste un utilisateur anonyme Supabase lié à l'appareil.
  « Supprimer mes données » supprime aussi le compte de connexion : le même e-mail peut
  resservir pour un nouveau compte.
- **Code de secours** : ne pas l'afficher sur un écran partagé ; il n'expire pas. Toute
  personne qui possède le code peut reprendre le profil.
- **Hors ligne** : les actions sont mises en file et rejouées au retour du réseau ; elles ne
  s'affichent pas en avance avant l'envoi.
- **Classement** : basé sur les points gagnés dans la semaine en cours (fuseau Europe/Paris),
  par catégorie (général, étude, sport) ; pas de saison ni d'historique archivé. Les parts
  d'objectifs comptent dans le général, pas dans étude ni sport.
- Pas de modération du nom de groupe dans le classement public (RPC `group_leaderboard` :
  nom, points, nombre de membres uniquement).

## Structure

```
src/
  App.tsx              vues publiques, overlays, handlers
  components/          Landing, Privacy, WeeklyRecap, GroupLeague, Onboarding, Home, Goals, Meetups, Group, Stats, WeeklyChallenge, Profile, GroupStats, InstallButton…
  lib/store.ts         couche de données (local + Supabase), connexion e-mail, push
  lib/recap.ts         calcul du récap hebdomadaire (+ semaines passées)
  lib/recapImage.ts    génération de l'image PNG du récap
  lib/qr.ts            générateur de QR code (SVG, sans dépendance)
  lib/challenge.ts     défi hebdomadaire du groupe + historique
  lib/badges.ts        progression des badges
  lib/offline.ts       file d'attente hors ligne
  lib/push.ts          abonnement aux notifications push
  lib/pwa.ts           installation, hors ligne
supabase/              schema.sql, upgrade_v9..v15, demo_seed.sql, functions/send-push/index.ts
public/                sw.js, manifest.webmanifest, icônes, _redirects
```
