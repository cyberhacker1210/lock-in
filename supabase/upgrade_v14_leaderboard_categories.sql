-- Lock In — bloc v14 : classement des groupes par catégorie (général, étude, sport).
-- Remplace group_leaderboard() de la v9 : mêmes colonnes + points d'étude et de sport,
-- pour la semaine en cours et la semaine précédente.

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
