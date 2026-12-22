-- Lock In — upgrade v12 : notifications push (app fermée)
-- À exécuter sur une base déjà en v11 (une installation neuve utilise schema.sql, qui inclut ce bloc).
-- Relançable sans risque.
--
-- Prérequis côté serveur : l'Edge Function « send-push » (supabase/functions/send-push/index.ts)
-- doit être déployée, avec les secrets VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY et VAPID_SUBJECT.

-- ---------- 1. abonnements push des appareils ----------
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

-- Chaque compte ne voit et ne gère que les abonnements de ses propres profils.
drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (
    exists (
      select 1 from public.members m
      where m.id = push_subscriptions.member_id and m.user_id = auth.uid()
    )
  );

drop policy if exists push_subscriptions_insert on public.push_subscriptions;
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check (
    exists (
      select 1 from public.members m
      where m.id = push_subscriptions.member_id and m.user_id = auth.uid()
    )
  );

drop policy if exists push_subscriptions_update on public.push_subscriptions;
create policy push_subscriptions_update on public.push_subscriptions for update to authenticated
  using (
    exists (
      select 1 from public.members m
      where m.id = push_subscriptions.member_id and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.members m
      where m.id = push_subscriptions.member_id and m.user_id = auth.uid()
    )
  );

drop policy if exists push_subscriptions_delete on public.push_subscriptions;
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using (
    exists (
      select 1 from public.members m
      where m.id = push_subscriptions.member_id and m.user_id = auth.uid()
    )
  );

-- ---------- 2. réglages et suivi des envois sur le profil ----------
alter table public.members add column if not exists notify_enabled boolean not null default false;
alter table public.members add column if not exists reminder_hour int not null default 20;
alter table public.members add column if not exists tz_offset_min int not null default 0;
alter table public.members add column if not exists last_reminder_on date;
alter table public.members add column if not exists last_recap_on text;

-- ---------- 3. planification : appel de l'Edge Function toutes les 10 minutes ----------
-- Nécessite les extensions pg_cron et pg_net (activées par défaut sur Supabase).
-- Sans elles, la fonction reste appelable à la main ; rien d'autre ne casse.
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
      raise notice 'Job pg_cron « lockin-push » planifié toutes les 10 minutes.';
    exception when others then
      raise notice 'Planification « lockin-push » ignorée : %', sqlerrm;
    end;
  else
    raise notice 'pg_cron ou pg_net absent : planification « lockin-push » ignorée.';
  end if;
end $v12$;
