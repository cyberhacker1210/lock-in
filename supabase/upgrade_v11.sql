-- Lock In — upgrade v11 : pas de limite de membres dans un groupe
-- À exécuter sur une base déjà en v10 (une installation neuve utilise schema.sql, qui inclut ce bloc).
-- Relançable sans risque.

-- ---------- 1. plus de plafond à 3 membres à l'insertion ----------
drop trigger if exists members_trio_limit on public.members;
drop function if exists public.members_trio_limit();

-- ---------- 2. rejoindre un groupe avec son code : plus de contrôle « complet » ----------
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

-- ---------- 3. plus de contrôle de taille lors d'un déplacement de groupe ----------
drop trigger if exists members_trio_limit_move on public.members;
drop function if exists public.members_trio_limit_move();
