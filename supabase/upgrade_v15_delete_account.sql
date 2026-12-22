-- Lock In — bloc v15 : suppression complète du compte (« Supprimer mes données »).
-- Supprime le profil (membre) et le compte de connexion (e-mail + mot de passe ou anonyme).
-- L'adresse e-mail redevient libre : on peut recréer un compte avec le même e-mail ensuite.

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
  -- Groupes devenus vides (plus aucun membre) : on les efface aussi.
  delete from public.groups g where not exists (select 1 from public.members m where m.group_id = g.id);
  delete from auth.identities where user_id = v_uid;
  delete from auth.users where id = v_uid;
end $$;
revoke all on function public.delete_my_account() from public;
revoke all on function public.delete_my_account() from anon;
grant execute on function public.delete_my_account() to authenticated;
