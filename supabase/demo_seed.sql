-- Données de démo pour voir l'app utilisée depuis ~3 mois.
-- Groupe « Les 3 lockés » (code DEMO1) avec Max (🐺) et Yanis (🚀) comme membres :
-- 95 jours de lock ins (révisions, séances, sorties GPS), 5 objectifs récurrents
-- avec leur historique sur 3 mois, et des séances ensemble passées et à venir.
-- Pour compléter le groupe DEMO1 : le rejoindre avec le code DEMO1.
--
-- Relançable : efface le groupe DEMO1 existant puis le recrée.
-- À coller dans l'éditeur SQL de Supabase (ou exécuter via l'outil SQL).

do $$
declare
  gid uuid;
  max_id uuid := 'd3a00000-0000-4000-8000-000000000001';
  yanis_id uuid := 'd3a00000-0000-4000-8000-000000000002';
  g_rev uuid;
  g_sport uuid;
  g_lire uuid;
  g_courir uuid;
  g_cdi uuid;
  m0 timestamptz := date_trunc('month', now());
  m1 timestamptz := date_trunc('month', now()) - interval '1 month';
  m2 timestamptz := date_trunc('month', now()) - interval '2 months';
  m3 timestamptz := date_trunc('month', now()) - interval '3 months';
  d int;
  w int;
  ts timestamptz;
  ws timestamptz;
  dow int;
  max_active boolean;
  yanis_active boolean;
  mins int;
  km numeric;
  meet uuid;
begin
  delete from public.groups where code = 'DEMO1';

  insert into public.groups (code, name, created_at)
  values ('DEMO1', 'Les 3 lockés', now() - interval '100 days')
  returning id into gid;

  insert into public.members (id, user_id, group_id, name, emoji, created_at) values
    (max_id, 'a0000000-0000-4000-8000-000000000001', gid, 'Max', '🐺', now() - interval '100 days'),
    (yanis_id, 'a0000000-0000-4000-8000-000000000002', gid, 'Yanis', '🚀', now() - interval '99 days');

  -- Objectifs récurrents, créés il y a ~3 mois.
  insert into public.goals (group_id, title, target, unit, domain, deadline, period, scope, member_id, created_by, created_at)
  values (gid, 'Réviser 20 heures', 20, 'heures', 'study', (m0 + interval '1 month - 1 day')::date, 'month', 'group', null, max_id, m3 + interval '20 days')
  returning id into g_rev;
  insert into public.goals (group_id, title, target, unit, domain, deadline, period, scope, member_id, created_by, created_at)
  values (gid, 'Faire 3 séances de sport', 3, 'séances', 'sport', (date_trunc('week', now()) + interval '6 days')::date, 'week', 'group', null, yanis_id, m3 + interval '20 days')
  returning id into g_sport;
  insert into public.goals (group_id, title, target, unit, domain, deadline, period, scope, member_id, created_by, created_at)
  values (gid, 'Lire 2 livres', 2, 'livres', 'study', (m0 + interval '1 month - 1 day')::date, 'month', 'group', null, max_id, m3 + interval '21 days')
  returning id into g_lire;
  insert into public.goals (group_id, title, target, unit, domain, deadline, period, scope, member_id, created_by, created_at)
  values (gid, 'Courir ensemble 2 fois', 2, 'séances', 'group', (m0 + interval '1 month - 1 day')::date, 'month', 'group', null, max_id, m3 + interval '21 days')
  returning id into g_courir;
  insert into public.goals (group_id, title, target, unit, domain, deadline, period, scope, member_id, created_by, created_at)
  values (gid, 'Aller au CDI ensemble 4 fois', 4, 'séances', 'group', (m0 + interval '1 month - 1 day')::date, 'month', 'group', null, yanis_id, m3 + interval '22 days')
  returning id into g_cdi;

  -- Les deux membres se sont engagés sur les 5 objectifs.
  insert into public.goal_commitments (group_id, goal_id, member_id, created_at)
  select gid, x.goal_id, x.member_id, m3 + interval '10 days'
  from (values
    (g_rev, max_id), (g_rev, yanis_id),
    (g_sport, max_id), (g_sport, yanis_id),
    (g_lire, max_id), (g_lire, yanis_id),
    (g_courir, max_id), (g_courir, yanis_id),
    (g_cdi, max_id), (g_cdi, yanis_id)
  ) as x(goal_id, member_id);

  -- ---------- 95 jours de lock ins ----------
  -- Max : lundi, mardi, jeudi, vendredi, samedi + 12 jours d'affilée il y a ~6 semaines.
  -- Yanis : lundi, mercredi, jeudi, vendredi, dimanche + 29 jours d'affilée (badge 30 jours).
  for d in 0..95 loop
    ts := date_trunc('day', now()) - make_interval(days => d);
    dow := extract(isodow from ts)::int;
    max_active := dow in (1, 2, 4, 5, 6) or d between 40 and 51;
    yanis_active := dow in (1, 3, 4, 5, 7) or d between 60 and 88;

    if max_active then
      mins := 30 + ((d * 7) % 26);
      insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, created_at)
      values (gid, max_id, 'study', 'timer', 'Session de révision', mins, greatest(5, mins), least(ts + interval '16 hours', now() - interval '10 minutes'));

      if dow = 2 then
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, detail, created_at)
        values (gid, max_id, 'sport', 'session', 'Séance · Musculation', 45, 30, '{"topic":"Musculation"}'::jsonb, least(ts + interval '17 hours', now() - interval '10 minutes'));
      elsif dow = 4 then
        km := round((5.0 + (d % 5) * 0.4)::numeric, 2);
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, km, points, detail, created_at)
        values (gid, max_id, 'sport', 'gps', 'Course à pied', 27 + (d % 6), km, 20 + round(km * 6)::int, '{"activity":"run","topic":"Course à pied"}'::jsonb, least(ts + interval '18 hours', now() - interval '10 minutes'));
      elsif dow = 6 then
        km := round((6.5 + (d % 4) * 0.5)::numeric, 2);
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, km, points, detail, created_at)
        values (gid, max_id, 'sport', 'gps', 'Course à pied', 30 + (d % 8), km, 20 + round(km * 6)::int, '{"activity":"run","topic":"Course à pied"}'::jsonb, least(ts + interval '10 hours', now() - interval '10 minutes'));
      elsif dow = 5 and d % 2 = 0 then
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, detail, created_at)
        values (gid, max_id, 'sport', 'session', 'Séance · Foot', 60, 30, '{"topic":"Foot"}'::jsonb, least(ts + interval '17 hours', now() - interval '10 minutes'));
      end if;
    end if;

    if yanis_active then
      mins := 25 + ((d * 5) % 31);
      insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, created_at)
      values (gid, yanis_id, 'study', 'timer', 'Session de révision', mins, greatest(5, mins), least(ts + interval '15 hours', now() - interval '10 minutes'));

      if dow = 1 then
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, detail, created_at)
        values (gid, yanis_id, 'sport', 'session', 'Séance · Foot', 60, 30, '{"topic":"Foot"}'::jsonb, least(ts + interval '17 hours', now() - interval '10 minutes'));
      elsif dow = 3 then
        km := round((9.0 + (d % 6) * 0.8)::numeric, 2);
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, km, points, detail, created_at)
        values (gid, yanis_id, 'sport', 'gps', 'Vélo', 24 + (d % 10), km, 20 + round(km * 6)::int, '{"activity":"bike","topic":"Vélo"}'::jsonb, least(ts + interval '17 hours', now() - interval '10 minutes'));
      elsif dow = 5 then
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, detail, created_at)
        values (gid, yanis_id, 'sport', 'session', 'Séance · Musculation', 40, 30, '{"topic":"Musculation"}'::jsonb, least(ts + interval '17 hours', now() - interval '10 minutes'));
      elsif dow = 7 then
        km := round((4.5 + (d % 4) * 0.6)::numeric, 2);
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, km, points, detail, created_at)
        values (gid, yanis_id, 'sport', 'gps', 'Course à pied', 25 + (d % 5), km, 20 + round(km * 6)::int, '{"activity":"run","topic":"Course à pied"}'::jsonb, least(ts + interval '10 hours', now() - interval '10 minutes'));
      end if;
    end if;
  end loop;

  -- ---------- parts d'objectifs sur 3 mois (60 pts par objectif et par période) ----------

  -- Réviser 20 heures (mensuel) : sep 21 h atteint, oct 18 h manqué, nov 20 h atteint, ce mois 14 h en cours.
  insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at) values
    (gid, g_rev, max_id,   4, null, 12, m3 + interval '23 days 16 hours'),
    (gid, g_rev, yanis_id, 6, null, 18, m3 + interval '26 days 15 hours'),
    (gid, g_rev, max_id,   5, null, 15, m3 + interval '28 days 17 hours'),
    (gid, g_rev, yanis_id, 5, null, 15, m3 + interval '29 days 16 hours'),
    (gid, g_rev, max_id,   4, null, 12, m2 + interval '2 days 16 hours'),
    (gid, g_rev, yanis_id, 5, null, 15, m2 + interval '8 days 15 hours'),
    (gid, g_rev, max_id,   4, null, 12, m2 + interval '13 days 17 hours'),
    (gid, g_rev, yanis_id, 5, null, 15, m2 + interval '20 days 15 hours'),
    (gid, g_rev, max_id,   5, null, 15, m1 + interval '1 day 16 hours'),
    (gid, g_rev, yanis_id, 5, null, 15, m1 + interval '7 days 15 hours'),
    (gid, g_rev, max_id,   4, null, 12, m1 + interval '14 days 17 hours'),
    (gid, g_rev, yanis_id, 6, null, 18, m1 + interval '21 days 15 hours'),
    (gid, g_rev, max_id,   4, null, 12, m0 + interval '1 day 16 hours'),
    (gid, g_rev, yanis_id, 4, null, 12, m0 + interval '5 days 15 hours'),
    (gid, g_rev, max_id,   3, null,  9, m0 + interval '10 days 17 hours'),
    (gid, g_rev, yanis_id, 3, null,  9, m0 + interval '15 days 15 hours');

  -- Lire 2 livres (mensuel) : sep 2 ✓, oct 1 manqué, nov 2 ✓, ce mois 1 en cours.
  insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at) values
    (gid, g_lire, max_id,   1, 'Un roman court',     30, m3 + interval '25 days 17 hours'),
    (gid, g_lire, yanis_id, 1, null,                 30, m3 + interval '27 days 15 hours'),
    (gid, g_lire, max_id,   1, null,                 30, m2 + interval '11 days 17 hours'),
    (gid, g_lire, max_id,   1, null,                 30, m1 + interval '6 days 17 hours'),
    (gid, g_lire, yanis_id, 1, 'Une BD',             30, m1 + interval '18 days 15 hours'),
    (gid, g_lire, max_id,   1, null,                 30, m0 + interval '8 days 17 hours');

  -- Courir ensemble 2 fois (mensuel, ensemble) : sep 2 ✓, oct 1 manqué, nov 2 ✓, ce mois 1 en cours.
  insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at) values
    (gid, g_courir, max_id,   1, 'Course au parc', 30, m3 + interval '24 days 17 hours'),
    (gid, g_courir, yanis_id, 1, null,             30, m3 + interval '24 days 18 hours'),
    (gid, g_courir, max_id,   1, null,             30, m2 + interval '17 days 17 hours'),
    (gid, g_courir, max_id,   1, 'Course au parc', 30, m1 + interval '7 days 17 hours'),
    (gid, g_courir, yanis_id, 1, null,             30, m1 + interval '7 days 18 hours'),
    (gid, g_courir, max_id,   1, null,             30, m0 + interval '5 days 17 hours');

  -- Aller au CDI ensemble 4 fois (mensuel, ensemble) : sep 2/4 manqué, oct 4 ✓, nov 3 manqué, ce mois 2 en cours.
  insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at) values
    (gid, g_cdi, max_id,   1, null, 15, m3 + interval '23 days 17 hours'),
    (gid, g_cdi, yanis_id, 1, null, 15, m3 + interval '28 days 15 hours'),
    (gid, g_cdi, max_id,   1, null, 15, m2 + interval '4 days 17 hours'),
    (gid, g_cdi, yanis_id, 1, null, 15, m2 + interval '6 days 15 hours'),
    (gid, g_cdi, max_id,   1, null, 15, m2 + interval '18 days 17 hours'),
    (gid, g_cdi, yanis_id, 1, null, 15, m2 + interval '20 days 15 hours'),
    (gid, g_cdi, max_id,   1, null, 15, m1 + interval '3 days 17 hours'),
    (gid, g_cdi, yanis_id, 1, null, 15, m1 + interval '9 days 15 hours'),
    (gid, g_cdi, yanis_id, 1, null, 15, m1 + interval '23 days 15 hours'),
    (gid, g_cdi, max_id,   1, null, 15, m0 + interval '3 days 17 hours'),
    (gid, g_cdi, yanis_id, 1, null, 15, m0 + interval '14 days 15 hours');

  -- Faire 3 séances de sport (hebdomadaire) : 3 séances la plupart des semaines, 2 les semaines -3 et -8.
  for w in 0..12 loop
    ws := date_trunc('week', now()) - make_interval(weeks => w);

    if ws + interval '16 hours' <= now() - interval '10 minutes' then
      insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at)
      values (gid, g_sport, max_id, 1, null, 20, ws + interval '16 hours');
    end if;
    if w not in (3, 8) and ws + interval '1 day 15 hours' <= now() - interval '10 minutes' then
      insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at)
      values (gid, g_sport, yanis_id, 1, null, 20, ws + interval '1 day 15 hours');
    end if;
    if ws + interval '3 days 16 hours' <= now() - interval '10 minutes' then
      insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at)
      values (gid, g_sport, max_id, 1, null, 20, ws + interval '3 days 16 hours');
    end if;
  end loop;

  -- ---------- séances ensemble : 3 passées et 1 à venir ----------
  insert into public.meetups (group_id, member_id, title, starts_at, goal_id, done_at, created_at)
  values (gid, max_id, 'Foot au city', now() - interval '40 days', null, now() - interval '40 days' + interval '1 hour', now() - interval '43 days')
  returning id into meet;
  insert into public.meetup_votes (group_id, meetup_id, member_id, answer) values
    (gid, meet, max_id, 'yes'), (gid, meet, yanis_id, 'yes');

  insert into public.meetups (group_id, member_id, title, starts_at, goal_id, done_at, created_at)
  values (gid, yanis_id, 'Course au parc', now() - interval '21 days', g_courir, now() - interval '21 days' + interval '45 minutes', now() - interval '24 days')
  returning id into meet;
  insert into public.meetup_votes (group_id, meetup_id, member_id, answer) values
    (gid, meet, max_id, 'yes'), (gid, meet, yanis_id, 'yes');

  insert into public.meetups (group_id, member_id, title, starts_at, goal_id, done_at, created_at)
  values (gid, max_id, 'Session CDI', now() - interval '9 days', g_cdi, now() - interval '9 days' + interval '2 hours', now() - interval '11 days')
  returning id into meet;
  insert into public.meetup_votes (group_id, meetup_id, member_id, answer) values
    (gid, meet, max_id, 'yes'), (gid, meet, yanis_id, 'yes');

  insert into public.meetups (group_id, member_id, title, starts_at, goal_id, done_at, created_at)
  values (gid, max_id, 'Course au parc', now() + interval '2 days', g_courir, null, now() - interval '1 day')
  returning id into meet;
  insert into public.meetup_votes (group_id, meetup_id, member_id, answer) values
    (gid, meet, max_id, 'yes'), (gid, meet, yanis_id, 'yes');
end $$;

-- ---------- groupes rivaux pour le classement des groupes ----------
-- « BTS Force » (code FORCE) et « Team Prépa » (code PREPA) : 2 semaines d'activité et 3 membres chacun.
do $$
declare
  g1 uuid;
  g2 uuid;
  d int;
  ts timestamptz;
  dow int;
  mins int;
  km numeric;
  i int;
  v_id uuid;
  mid uuid[];
  goal uuid;
  names1 text[] := array['Sarah', 'Nour', 'Théo'];
  emojis1 text[] := array['🦅', '💎', '🐉'];
  names2 text[] := array['Inès', 'Malik', 'Hugo'];
  emojis2 text[] := array['👑', '🦍', '🥷'];
begin
  delete from public.groups where code in ('FORCE', 'PREPA');
  insert into public.groups (code, name, created_at) values ('FORCE', 'BTS Force', now() - interval '38 days') returning id into g1;
  insert into public.groups (code, name, created_at) values ('PREPA', 'Team Prépa', now() - interval '33 days') returning id into g2;

  -- BTS Force : 3 membres très réguliers.
  mid := array[]::uuid[];
  for i in 1..3 loop
    insert into public.members (user_id, group_id, name, emoji, created_at)
    values (gen_random_uuid(), g1, names1[i], emojis1[i], now() - interval '38 days' + make_interval(hours => i))
    returning id into v_id;
    mid := array_append(mid, v_id);
  end loop;
  insert into public.goals (group_id, title, target, unit, domain, deadline, period, scope, member_id, created_by, created_at)
  values (g1, 'Faire 3 séances de sport', 3, 'séances', 'sport', (date_trunc('week', now()) + interval '6 days')::date, 'week', 'group', null, mid[1], now() - interval '30 days')
  returning id into goal;
  for i in 1..3 loop
    insert into public.goal_commitments (group_id, goal_id, member_id) values (g1, goal, mid[i]);
  end loop;

  for i in 1..3 loop
    for d in 0..13 loop
      ts := date_trunc('day', now()) - make_interval(days => d);
      dow := extract(isodow from ts)::int;
      if i = 1 or (i = 2 and dow in (1, 2, 4, 5, 7)) or (i = 3 and dow in (1, 3, 4, 6, 7)) then
        mins := 30 + ((d * 5 + i * 7) % 26);
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, created_at)
        values (g1, mid[i], 'study', 'timer', 'Session de révision', mins, greatest(5, mins), least(ts + interval '16 hours', now() - interval '10 minutes'));
        if (i + dow) % 3 = 0 then
          insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, detail, created_at)
          values (g1, mid[i], 'sport', 'session', 'Séance · Musculation', 45, 30, '{"topic":"Musculation"}'::jsonb, least(ts + interval '17 hours', now() - interval '10 minutes'));
        elsif (i + dow) % 3 = 1 then
          km := round((4.5 + ((d + i) % 5) * 0.6)::numeric, 2);
          insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, km, points, detail, created_at)
          values (g1, mid[i], 'sport', 'gps', 'Course à pied', 28, km, 20 + round(km * 6)::int, '{"activity":"run","topic":"Course à pied"}'::jsonb, least(ts + interval '18 hours', now() - interval '10 minutes'));
        end if;
      end if;
    end loop;
  end loop;
  insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at) values
    (g1, goal, mid[1], 1, null, 20, least(date_trunc('week', now()) + interval '16 hours', now() - interval '30 minutes')),
    (g1, goal, mid[2], 1, null, 20, least(date_trunc('week', now()) + interval '1 day 15 hours', now() - interval '30 minutes')),
    (g1, goal, mid[3], 1, null, 20, least(date_trunc('week', now()) + interval '2 days 15 hours', now() - interval '30 minutes')),
    (g1, goal, mid[1], 1, null, 20, date_trunc('week', now()) - interval '7 days' + interval '16 hours'),
    (g1, goal, mid[2], 1, null, 20, date_trunc('week', now()) - interval '7 days' + interval '1 day 15 hours'),
    (g1, goal, mid[3], 1, null, 20, date_trunc('week', now()) - interval '7 days' + interval '2 days 15 hours');

  -- Team Prépa : 3 membres, rythme plus léger.
  mid := array[]::uuid[];
  for i in 1..3 loop
    insert into public.members (user_id, group_id, name, emoji, created_at)
    values (gen_random_uuid(), g2, names2[i], emojis2[i], now() - interval '33 days' + make_interval(hours => i))
    returning id into v_id;
    mid := array_append(mid, v_id);
  end loop;
  insert into public.goals (group_id, title, target, unit, domain, deadline, period, scope, member_id, created_by, created_at)
  values (g2, 'Réviser 20 heures', 20, 'heures', 'study', (date_trunc('month', now()) + interval '1 month - 1 day')::date, 'month', 'group', null, mid[1], now() - interval '25 days')
  returning id into goal;
  for i in 1..3 loop
    insert into public.goal_commitments (group_id, goal_id, member_id) values (g2, goal, mid[i]);
  end loop;

  for i in 1..3 loop
    for d in 0..13 loop
      ts := date_trunc('day', now()) - make_interval(days => d);
      dow := extract(isodow from ts)::int;
      if (i = 1 and dow in (1, 2, 4, 6)) or (i = 2 and dow in (1, 3, 5, 7)) or (i = 3 and dow in (2, 4, 6)) then
        mins := 25 + ((d * 3 + i * 11) % 21);
        insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, created_at)
        values (g2, mid[i], 'study', 'timer', 'Session de révision', mins, greatest(5, mins), least(ts + interval '16 hours', now() - interval '10 minutes'));
        if (i + dow) % 2 = 0 then
          insert into public.checkins (group_id, member_id, pillar, kind, label, minutes, points, detail, created_at)
          values (g2, mid[i], 'sport', 'session', 'Séance · Foot', 60, 30, '{"topic":"Foot"}'::jsonb, least(ts + interval '17 hours', now() - interval '10 minutes'));
        end if;
      end if;
    end loop;
  end loop;
  insert into public.goal_contributions (group_id, goal_id, member_id, amount, note, points, created_at) values
    (g2, goal, mid[1], 3, null, 9, least(date_trunc('week', now()) + interval '16 hours', now() - interval '30 minutes')),
    (g2, goal, mid[2], 2, null, 6, date_trunc('week', now()) - interval '7 days' + interval '1 day 15 hours'),
    (g2, goal, mid[3], 2, null, 6, date_trunc('week', now()) - interval '7 days' + interval '2 days 15 hours'),
    (g2, goal, mid[1], 3, null, 9, date_trunc('week', now()) - interval '7 days' + interval '16 hours');
end $$;
