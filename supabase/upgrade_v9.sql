-- Lock In — mise à niveau v9 :
--   1. compétition entre groupes (classement des groupes) ;
--   2. codes de secours (retrouver son profil sur un autre appareil) ;
--   3. retirer un membre du trio ;
--   4. trio limité à 3 membres (garde-fou serveur).
-- Relançable sans risque.

-- ---------- 1. classement des groupes ----------
-- Points de la semaine en cours (lundi 00:00 heure de Paris → dimanche) et de la semaine précédente.
-- Aucun nom de membre n'est exposé : seulement le nom du groupe, ses points et son nombre de membres.
create or replace function public.group_leaderboard()
returns table (group_id uuid, name text, points bigint, prev_points bigint, members bigint)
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
      sum(case when x.created_at >= b.week_start - interval '7 days' and x.created_at < b.week_start then x.points else 0 end) as prev_points
    from (
      select group_id, points, created_at from public.checkins
      union all
      select group_id, points, created_at from public.goal_contributions
    ) x
    cross join bounds b
    where x.created_at >= b.week_start - interval '7 days'
    group by x.group_id
  )
  select g.id, g.name, coalesce(p.points, 0)::bigint, coalesce(p.prev_points, 0)::bigint, coalesce(mem.n, 0)::bigint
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

-- ---------- 4. trio limité à 3 membres ----------
create or replace function public.members_trio_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.members m where m.group_id = new.group_id) >= 3 then
    raise exception 'Ce trio est déjà au complet (3 membres).';
  end if;
  return new;
end $$;
drop trigger if exists members_trio_limit on public.members;
create trigger members_trio_limit
before insert on public.members
for each row execute function public.members_trio_limit();
