-- Lock In — upgrade v10 : codes d'invitation privés, trio verrouillé à 3, objectifs protégés
-- À exécuter sur une base déjà en v9 (une installation neuve utilise schema.sql, qui inclut ce bloc).

-- ---------- 1. les groupes ne sont lisibles que par leurs membres ----------
-- Avant : tout compte connecté lisait la table groups, donc tous les codes d'invitation.
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups for select to authenticated using (public.is_member(id));
-- Plus d'insertion directe non plus : on passe par create_group() ci-dessous.
drop policy if exists groups_insert on public.groups;

-- ---------- 2. créer un trio (groupe + premier membre) ----------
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

-- ---------- 3. rejoindre un trio avec son code ----------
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

  -- Ce téléphone est déjà membre de ce trio : on met juste à jour pseudo et emoji.
  select * into v_member from public.members where group_id = v_group.id and user_id = v_uid;
  if v_member.id is not null then
    update public.members
    set name = trim(p_name), emoji = coalesce(nullif(trim(p_emoji), ''), emoji)
    where id = v_member.id
    returning * into v_member;
    return jsonb_build_object('group', to_jsonb(v_group), 'member', to_jsonb(v_member));
  end if;

  if (select count(*) from public.members m where m.group_id = v_group.id) >= 3 then
    raise exception 'Ce trio est déjà au complet (3 membres).';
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

-- ---------- 4. membre : pas de déplacement vers un autre trio ----------
drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_member(group_id));

create or replace function public.members_trio_limit_move()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.group_id <> old.group_id
     and (select count(*) from public.members m where m.group_id = new.group_id and m.id <> new.id) >= 3 then
    raise exception 'Ce trio est déjà au complet (3 membres).';
  end if;
  return new;
end $$;
drop trigger if exists members_trio_limit_move on public.members;
create trigger members_trio_limit_move
before update of group_id on public.members
for each row execute function public.members_trio_limit_move();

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
