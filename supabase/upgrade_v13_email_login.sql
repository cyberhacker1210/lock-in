-- Lock In — upgrade v13 : connexion par e-mail et mot de passe
-- Permet de retrouver son profil sur n'importe quel téléphone sans code de secours.
-- Relançable sans risque.
--
-- Fonctionnement : le membre active une adresse e-mail et un mot de passe depuis Profil.
-- Le compte anonyme Supabase existant reçoit une identité « email » (même identifiant),
-- donc le profil, le groupe et les données restent les mêmes. Sur un autre téléphone,
-- la connexion par e-mail + mot de passe ouvre la même session.
-- Aucun e-mail n'est envoyé : l'adresse n'est pas vérifiée par message (pas de SMTP requis).

-- ---------- 1. mon adresse de connexion (lecture seule) ----------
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

-- ---------- 2. activer ou modifier la connexion e-mail + mot de passe ----------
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

  -- Une seule identité « email » par compte.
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
