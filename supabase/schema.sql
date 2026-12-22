-- Lock In — schéma Supabase complet (v13 : groupes sans limite de membres, objectifs récurrents par période, fil sans kudos ni commentaires, notifications push app fermée, connexion e-mail)
--
-- 1. Crée un projet gratuit sur supabase.com
-- 2. Dans Authentication > Sign In / Providers, active « Anonymous sign-ins »
-- 3. Dans SQL Editor > New query, colle tout ce script et clique sur Run
-- 4. Dans Project Settings > API, copie Project URL et la clé anon public
--    dans le fichier .env du projet (voir .env.example)

create extension if not exists pgcrypto;

-- La photo du jour a été retirée : on supprime l'ancienne table si elle existe.
-- (Le bucket « photos », s'il existe encore, se supprime depuis Storage dans le tableau de bord.)
drop table if exists public.photos cascade;

-- Les kudos et les commentaires ont été retirés : le fil montre seulement les lock ins.
-- Les tables d'abord : leurs règles d'accès dépendent de la fonction can_see_checkin.
drop table if exists public.kudos cascade;
drop table if exists public.comments cascade;
drop function if exists public.can_see_checkin(uuid);

-- ---------- tables ----------

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null,
  emoji text not null default '🔥',
  created_at timestamptz not null default now()
);

create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  pillar text not null check (pillar in ('study', 'sport')),
  kind text not null check (kind in ('timer', 'session', 'gps')),
  label text not null,
  minutes int,
  km numeric,
  points int not null default 0,
  detail jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null,
  target numeric not null check (target > 0),
  unit text not null,
  domain text not null default 'group' check (domain in ('study', 'sport', 'group')),
  deadline date not null,
  period text not null default 'month' check (period in ('week', '2weeks', 'month', '2months')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  scope text not null default 'group' check (scope in ('group', 'personal')),
  member_id uuid references public.members(id) on delete set null
);

-- Migration depuis la version 3 : ajoute le domaine aux objectifs existants.
alter table public.goals add column if not exists domain text not null default 'group';
alter table public.goals drop constraint if exists goals_domain_check;
alter table public.goals add constraint goals_domain_check check (domain in ('study', 'sport', 'group'));

-- Migration depuis la version 5 : objectifs perso (scope = 'personal', member_id = propriétaire).
alter table public.goals add column if not exists scope text not null default 'group';
alter table public.goals add column if not exists member_id uuid references public.members(id) on delete set null;
alter table public.goals drop constraint if exists goals_scope_check;
alter table public.goals add constraint goals_scope_check check (scope in ('group', 'personal'));

-- Migration depuis la version 7 : objectifs récurrents (période : week, 2weeks, month, 2months).
-- Un objectif revient à chaque période ; sa progression repart à zéro au début de chaque période.
alter table public.goals add column if not exists period text;
update public.goals set period = case
  when (deadline - created_at::date) <= 10 then 'week'
  when (deadline - created_at::date) <= 20 then '2weeks'
  when (deadline - created_at::date) <= 45 then 'month'
  else '2months'
end
where period is null;
alter table public.goals alter column period set default 'month';
alter table public.goals alter column period set not null;
alter table public.goals drop constraint if exists goals_period_check;
alter table public.goals add constraint goals_period_check check (period in ('week', '2weeks', 'month', '2months'));

create table if not exists public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  amount numeric not null check (amount > 0),
  note text,
  points int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.goal_commitments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (goal_id, member_id)
);

create table if not exists public.meetups (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  goal_id uuid references public.goals(id) on delete set null,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- Migration depuis la version 4 : séance ensemble liée à un objectif.
alter table public.meetups add column if not exists goal_id uuid references public.goals(id) on delete set null;
alter table public.meetups add column if not exists done_at timestamptz;

create table if not exists public.meetup_votes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  meetup_id uuid not null references public.meetups(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  answer text not null check (answer in ('yes', 'no')),
  created_at timestamptz not null default now(),
  unique (meetup_id, member_id)
);

-- ---------- index et règles d'unicité ----------

create index if not exists members_group_idx on public.members(group_id);
create index if not exists members_user_idx on public.members(user_id);

-- Un même téléphone (même compte anonyme) ne peut être membre qu'une fois par groupe.
-- Si des doublons existent déjà, on garde le profil le plus ancien de chaque téléphone.
delete from public.members m
using public.members keep
where m.group_id = keep.group_id
  and m.user_id = keep.user_id
  and (m.created_at > keep.created_at or (m.created_at = keep.created_at and m.id > keep.id));
create unique index if not exists members_group_user_uidx on public.members(group_id, user_id);

create index if not exists checkins_group_idx on public.checkins(group_id, created_at desc);
create index if not exists checkins_member_idx on public.checkins(member_id);
create index if not exists goals_group_idx on public.goals(group_id);
create index if not exists goal_contributions_group_idx on public.goal_contributions(group_id, created_at desc);
create index if not exists goal_contributions_goal_idx on public.goal_contributions(goal_id);
create index if not exists goal_commitments_group_idx on public.goal_commitments(group_id);
create index if not exists goal_commitments_goal_idx on public.goal_commitments(goal_id);
create index if not exists meetups_group_idx on public.meetups(group_id, starts_at);
create index if not exists meetup_votes_group_idx on public.meetup_votes(group_id);

-- ---------- sécurité ----------
-- Chaque compte connecté ne voit et ne modifie que les données des groupes dont il est membre.
-- Seule la table groups reste lisible par tout compte connecté : c'est elle qui permet de rejoindre un groupe avec son code.

alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.checkins enable row level security;
alter table public.goals enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.goal_commitments enable row level security;
alter table public.meetups enable row level security;
alter table public.meetup_votes enable row level security;

-- Vrai si le compte connecté est membre du groupe.
create or replace function public.is_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.members m
    where m.group_id = gid and m.user_id = auth.uid()
  );
$$;
revoke all on function public.is_member(uuid) from public;
grant execute on function public.is_member(uuid) to authenticated;

-- groups : lecture par tout compte connecté (recherche par code), création libre,
-- modification et suppression réservées aux membres.
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups for select to authenticated using (true);
drop policy if exists groups_insert on public.groups;
create policy groups_insert on public.groups for insert to authenticated with check (true);
drop policy if exists groups_update on public.groups;
create policy groups_update on public.groups for update to authenticated
  using (public.is_member(id)) with check (public.is_member(id));
drop policy if exists groups_delete on public.groups;
create policy groups_delete on public.groups for delete to authenticated using (public.is_member(id));

-- members : chacun voit les membres de ses groupes et ne gère que son propre profil.
drop policy if exists members_select on public.members;
create policy members_select on public.members for select to authenticated
  using (user_id = auth.uid() or public.is_member(group_id));
drop policy if exists members_insert on public.members;
create policy members_insert on public.members for insert to authenticated with check (user_id = auth.uid());
drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists members_delete on public.members;
create policy members_delete on public.members for delete to authenticated using (user_id = auth.uid());

-- Tables liées à un groupe : accès réservé aux membres du groupe.
do $$
declare
  t text;
begin
  foreach t in array array[
    'checkins', 'goals', 'goal_contributions', 'goal_commitments', 'meetups', 'meetup_votes'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_member(group_id))', t || '_select', t);

    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_member(group_id))', t || '_insert', t);

    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_member(group_id)) with check (public.is_member(group_id))', t || '_update', t);

    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_member(group_id))', t || '_delete', t);
  end loop;
end $$;

-- ---------- temps réel ----------

do $$
declare
  t text;
begin
  foreach t in array array[
    'members', 'checkins', 'goals', 'goal_contributions', 'goal_commitments',
    'meetups', 'meetup_votes'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception
      when duplicate_object then null;
      when undefined_object then null;
    end;
  end loop;
end $$;


-- Lock In — bloc v9 : compétition entre groupes, codes de secours, retrait d'un membre.
-- (La limite de 3 membres de la v9 a été retirée : les groupes n'ont pas de limite.)

-- ---------- 1. classement des groupes ----------
-- Points de la semaine en cours (lundi 00:00 heure de Paris → dimanche) et de la semaine précédente.
-- Aucun nom de membre n'est exposé : seulement le nom du groupe, ses points et son nombre de membres.
-- v14 : classement par catégorie (général, étude, sport), voir upgrade_v14_leaderboard_categories.sql.
drop function if exists public.group_leaderboard();
create function public.group_leaderboard()
returns table (
  group_id uuid,
  name text,
  points bigint,
  prev_points bigint,
  members bigint,
  study_points bigint,
  prev_study_points bigint,
  sport_points bigint,
  prev_sport_points bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with bounds as (
    select (date_trunc('week', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris') as week_start
  ),
  mem as (
    select m.group_id, count(*) as n from public.members m group by m.group_id
  ),
  pts as (
    select x.group_id,
      sum(case when x.created_at >= b.week_start then x.points else 0 end) as points,
      sum(case when x.created_at >= b.week_start - interval '7 days' and x.created_at < b.week_start then x.points else 0 end) as prev_points,
      sum(case when x.created_at >= b.week_start then x.study_points else 0 end) as study_points,
      sum(case when x.created_at >= b.week_start - interval '7 days' and x.created_at < b.week_start then x.study_points else 0 end) as prev_study_points,
      sum(case when x.created_at >= b.week_start then x.sport_points else 0 end) as sport_points,
      sum(case when x.created_at >= b.week_start - interval '7 days' and x.created_at < b.week_start then x.sport_points else 0 end) as prev_sport_points
    from (
      select group_id, points, created_at,
        case when pillar = 'study' then points else 0 end as study_points,
        case when pillar = 'sport' then points else 0 end as sport_points
      from public.checkins
      union all
      select group_id, points, created_at, 0, 0 from public.goal_contributions
    ) x
    cross join bounds b
    where x.created_at >= b.week_start - interval '7 days'
    group by x.group_id
  )
  select g.id, g.name,
    coalesce(p.points, 0)::bigint,
    coalesce(p.prev_points, 0)::bigint,
    coalesce(mem.n, 0)::bigint,
    coalesce(p.study_points, 0)::bigint,
    coalesce(p.prev_study_points, 0)::bigint,
    coalesce(p.sport_points, 0)::bigint,
    coalesce(p.prev_sport_points, 0)::bigint
  from public.groups g
  left join pts p on p.group_id = g.id
  left join mem on mem.group_id = g.id
  where coalesce(mem.n, 0) > 0
  order by coalesce(p.points, 0) desc, coalesce(p.prev_points, 0) desc, g.created_at asc
  limit 100;
$$;
revoke all on function public.group_leaderboard() from public;
grant execute on function public.group_leaderboard() to anon, authenticated;

-- ---------- 2. codes de secours ----------
create table if not exists public.member_recovery (
  member_id uuid primary key references public.members(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.member_recovery enable row level security;
-- Aucune policy : la table n'est lue et écrite que par les fonctions security definer ci-dessous.

create or replace function public.get_recovery_code(p_member_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  i int;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.user_id = v_uid) then
    raise exception 'Profil introuvable.';
  end if;
  select code into v_code from public.member_recovery where member_id = p_member_id;
  if v_code is not null then
    return v_code;
  end if;
  loop
    v_code := '';
    for i in 1..10 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    begin
      insert into public.member_recovery (member_id, code) values (p_member_id, v_code);
      return v_code;
    exception
      when unique_violation then
        -- code déjà pris : on en tire un autre
    end;
  end loop;
end $$;
revoke all on function public.get_recovery_code(uuid) from public;
grant execute on function public.get_recovery_code(uuid) to authenticated;

create or replace function public.redeem_recovery_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_member public.members;
  v_group public.groups;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;
  if length(v_clean) < 6 then
    raise exception 'Code de secours incomplet.';
  end if;
  select m.* into v_member
  from public.member_recovery r
  join public.members m on m.id = r.member_id
  where r.code = v_clean;
  if v_member.id is null then
    raise exception 'Code de secours introuvable. Vérifie les lettres et les chiffres.';
  end if;
  if v_member.user_id <> v_uid then
    if exists (select 1 from public.members m where m.group_id = v_member.group_id and m.user_id = v_uid) then
      raise exception 'Ce téléphone est déjà membre de ce groupe.';
    end if;
    update public.members set user_id = v_uid where id = v_member.id;
    v_member.user_id := v_uid;
  end if;
  select * into v_group from public.groups where id = v_member.group_id;
  return jsonb_build_object('group', to_jsonb(v_group), 'member', to_jsonb(v_member));
end $$;
revoke all on function public.redeem_recovery_code(text) from public;
grant execute on function public.redeem_recovery_code(text) to authenticated;

-- ---------- 3. retirer un membre (libère une place) ----------
-- Tout membre du groupe peut retirer un autre membre, sauf le créateur (le membre le plus ancien).
create or replace function public.remove_member(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.members;
  v_creator uuid;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;
  select * into v_target from public.members where id = p_member_id;
  if v_target.id is null then
    raise exception 'Membre introuvable.';
  end if;
  if not exists (select 1 from public.members m where m.group_id = v_target.group_id and m.user_id = v_uid) then
    raise exception 'Tu n’es pas membre de ce groupe.';
  end if;
  if v_target.user_id = v_uid then
    raise exception 'Utilise « Quitter le groupe » pour partir toi-même.';
  end if;
  select m.id into v_creator
  from public.members m
  where m.group_id = v_target.group_id
  order by m.created_at asc, m.id asc
  limit 1;
  if v_creator = v_target.id then
    raise exception 'Le créateur du groupe ne peut pas être retiré.';
  end if;
  delete from public.goals
  where group_id = v_target.group_id and scope = 'personal' and member_id = v_target.id;
  delete from public.members where id = v_target.id;
end $$;
revoke all on function public.remove_member(uuid) from public;
grant execute on function public.remove_member(uuid) to authenticated;


-- ---------- version 10 : codes d'invitation privés, groupes sans limite de membres, objectifs protégés ----------

-- ---------- 1. les groupes ne sont lisibles que par leurs membres ----------
-- Avant : tout compte connecté lisait la table groups, donc tous les codes d'invitation.
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups for select to authenticated using (public.is_member(id));
-- Plus d'insertion directe non plus : on passe par create_group() ci-dessous.
drop policy if exists groups_insert on public.groups;

-- ---------- 2. créer un groupe (groupe + premier membre) ----------
create or replace function public.create_group(p_group_name text, p_name text, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_group public.groups;
  v_member public.members;
  v_ok boolean := false;
  i int;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;
  if length(trim(coalesce(p_group_name, ''))) < 2 then
    raise exception 'Le nom du groupe doit faire au moins 2 caractères.';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Le pseudo doit faire au moins 2 caractères.';
  end if;
  for attempt in 1..8 loop
    v_code := '';
    for i in 1..5 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    begin
      insert into public.groups (code, name) values (v_code, trim(p_group_name)) returning * into v_group;
      v_ok := true;
      exit;
    exception
      when unique_violation then
        -- code déjà pris : on en tire un autre
    end;
  end loop;
  if not v_ok then
    raise exception 'Création du groupe impossible. Réessaie.';
  end if;
  insert into public.members (group_id, user_id, name, emoji)
  values (v_group.id, v_uid, trim(p_name), coalesce(nullif(trim(p_emoji), ''), '🔥'))
  returning * into v_member;
  return jsonb_build_object('group', to_jsonb(v_group), 'member', to_jsonb(v_member));
end $$;
revoke all on function public.create_group(text, text, text) from public;
revoke all on function public.create_group(text, text, text) from anon;
grant execute on function public.create_group(text, text, text) to authenticated;

-- ---------- 3. rejoindre un groupe avec son code ----------
-- Remplace la lecture directe de la table groups : seul le serveur vérifie le code.
create or replace function public.join_group_by_code(p_code text, p_name text, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_group public.groups;
  v_member public.members;
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Le pseudo doit faire au moins 2 caractères.';
  end if;
  if length(v_clean) < 4 then
    raise exception 'Code introuvable. Vérifie le code du groupe.';
  end if;
  select * into v_group from public.groups where code = v_clean;
  if v_group.id is null then
    raise exception 'Code introuvable. Vérifie le code du groupe.';
  end if;

  -- Ce téléphone est déjà membre de ce groupe : on met juste à jour pseudo et emoji.
  select * into v_member from public.members where group_id = v_group.id and user_id = v_uid;
  if v_member.id is not null then
    update public.members
    set name = trim(p_name), emoji = coalesce(nullif(trim(p_emoji), ''), emoji)
    where id = v_member.id
    returning * into v_member;
    return jsonb_build_object('group', to_jsonb(v_group), 'member', to_jsonb(v_member));
  end if;

  begin
    insert into public.members (group_id, user_id, name, emoji)
    values (v_group.id, v_uid, trim(p_name), coalesce(nullif(trim(p_emoji), ''), '🔥'))
    returning * into v_member;
  exception
    when unique_violation then
      -- Deux demandes simultanées : le profil vient d'être créé, on le récupère.
      select * into v_member from public.members where group_id = v_group.id and user_id = v_uid;
      if v_member.id is null then
        raise;
      end if;
  end;
  return jsonb_build_object('group', to_jsonb(v_group), 'member', to_jsonb(v_member));
end $$;
revoke all on function public.join_group_by_code(text, text, text) from public;
revoke all on function public.join_group_by_code(text, text, text) from anon;
grant execute on function public.join_group_by_code(text, text, text) to authenticated;

-- ---------- 4. membre : pas de déplacement vers un autre groupe ----------
drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_member(group_id));

-- ---------- 5. objectifs : seul l'auteur (groupe) ou le propriétaire (perso) modifie ou supprime ----------
drop policy if exists goals_update on public.goals;
create policy goals_update on public.goals for update to authenticated
  using (
    public.is_member(group_id)
    and (
      (scope = 'personal' and member_id in (
        select m.id from public.members m where m.user_id = auth.uid() and m.group_id = goals.group_id
      ))
      or (scope <> 'personal' and created_by in (
        select m.id from public.members m where m.user_id = auth.uid() and m.group_id = goals.group_id
      ))
    )
  )
  with check (
    public.is_member(group_id)
    and (
      (scope = 'personal' and member_id in (
        select m.id from public.members m where m.user_id = auth.uid() and m.group_id = goals.group_id
      ))
      or (scope <> 'personal' and created_by in (
        select m.id from public.members m where m.user_id = auth.uid() and m.group_id = goals.group_id
      ))
    )
  );

drop policy if exists goals_delete on public.goals;
create policy goals_delete on public.goals for delete to authenticated
  using (
    public.is_member(group_id)
    and (
      (scope = 'personal' and member_id in (
        select m.id from public.members m where m.user_id = auth.uid() and m.group_id = goals.group_id
      ))
      or (scope <> 'personal' and created_by in (
        select m.id from public.members m where m.user_id = auth.uid() and m.group_id = goals.group_id
      ))
    )
  );

-- ---------- 6. les RPC réservées aux membres ne sont plus appelables sans session ----------
revoke all on function public.get_recovery_code(uuid) from anon;
revoke all on function public.redeem_recovery_code(text) from anon;
revoke all on function public.remove_member(uuid) from anon;

-- ---------- version 12 : notifications push (app fermée) ----------
-- L'Edge Function « send-push » (supabase/functions/send-push/index.ts) envoie le rappel
-- quotidien et le récap du dimanche aux appareils abonnés.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  tz_offset_min int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_member_idx on public.push_subscriptions(member_id);

alter table public.push_subscriptions enable row level security;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (exists (select 1 from public.members m where m.id = push_subscriptions.member_id and m.user_id = auth.uid()));
drop policy if exists push_subscriptions_insert on public.push_subscriptions;
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check (exists (select 1 from public.members m where m.id = push_subscriptions.member_id and m.user_id = auth.uid()));
drop policy if exists push_subscriptions_update on public.push_subscriptions;
create policy push_subscriptions_update on public.push_subscriptions for update to authenticated
  using (exists (select 1 from public.members m where m.id = push_subscriptions.member_id and m.user_id = auth.uid()))
  with check (exists (select 1 from public.members m where m.id = push_subscriptions.member_id and m.user_id = auth.uid()));
drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using (exists (select 1 from public.members m where m.id = push_subscriptions.member_id and m.user_id = auth.uid()));

alter table public.members add column if not exists notify_enabled boolean not null default false;
alter table public.members add column if not exists reminder_hour int not null default 20;
alter table public.members add column if not exists tz_offset_min int not null default 0;
alter table public.members add column if not exists last_reminder_on date;
alter table public.members add column if not exists last_recap_on text;

-- Planification toutes les 10 minutes (si pg_cron et pg_net sont disponibles).
do $v12$
declare
  v_jobid bigint;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    begin
      select jobid into v_jobid from cron.job where jobname = 'lockin-push' limit 1;
      if v_jobid is not null then
        perform cron.unschedule(v_jobid);
      end if;
      perform cron.schedule(
        'lockin-push',
        '*/10 * * * *',
        $cron$
          select net.http_post(
            url := 'https://xsmfvfppjnrueasstgce.supabase.co/functions/v1/send-push',
            headers := '{"Content-Type": "application/json"}'::jsonb,
            body := '{}'::jsonb,
            timeout_milliseconds := 20000
          );
        $cron$
      );
    exception when others then
      null;
    end;
  end if;
end $v12$;

-- ---------- version 13 : connexion par e-mail et mot de passe ----------
create or replace function public.my_login_email()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select u.email::text from auth.users u where u.id = auth.uid();
$$;
revoke all on function public.my_login_email() from public;
revoke all on function public.my_login_email() from anon;
grant execute on function public.my_login_email() to authenticated;

create or replace function public.set_login_email(p_email text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(trim(coalesce(p_email, '')));
  v_pw text := coalesce(p_password, '');
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;
  if length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Adresse e-mail invalide.';
  end if;
  if length(v_pw) < 8 then
    raise exception 'Le mot de passe doit faire au moins 8 caractères.';
  end if;
  if exists (select 1 from auth.users u where lower(u.email::text) = v_email and u.id <> v_uid) then
    raise exception 'Cette adresse e-mail est déjà utilisée par un autre compte.';
  end if;
  if exists (select 1 from auth.identities i where i.email = v_email and i.user_id <> v_uid) then
    raise exception 'Cette adresse e-mail est déjà utilisée par un autre compte.';
  end if;
  update auth.users
  set email = v_email,
      encrypted_password = extensions.crypt(v_pw, extensions.gen_salt('bf', 10)),
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      is_anonymous = false,
      raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"provider":"email","providers":["email"]}'::jsonb,
      updated_at = now()
  where id = v_uid;
  delete from auth.identities where user_id = v_uid and provider = 'email';
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    gen_random_uuid(),
    v_uid::text,
    v_uid,
    jsonb_build_object('sub', v_uid::text, 'email', v_email, 'email_verified', true, 'phone_verified', false),
    'email',
    now(),
    now(),
    now()
  );
  return jsonb_build_object('email', v_email);
end $$;
revoke all on function public.set_login_email(text, text) from public;
revoke all on function public.set_login_email(text, text) from anon;
grant execute on function public.set_login_email(text, text) to authenticated;

-- Lock In — bloc v15 : suppression complète du compte (« Supprimer mes données »).
-- Supprime le profil (membre), les groupes devenus vides, et le compte de connexion
-- (e-mail + mot de passe ou anonyme). L'adresse e-mail redevient libre pour un nouveau compte.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Connexion requise.';
  end if;
  delete from public.members where user_id = v_uid;
  delete from public.groups g where not exists (select 1 from public.members m where m.group_id = g.id);
  delete from auth.identities where user_id = v_uid;
  delete from auth.users where id = v_uid;
end $$;
revoke all on function public.delete_my_account() from public;
revoke all on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;
