-- V5.6: the app tour. New people see a guided tour of every tab once, right after they join their first
-- group. Everyone who already uses Orbit is marked as having seen it (they can replay it from Settings).

alter table public.profiles add column if not exists tour_done boolean not null default false;
update public.profiles set tour_done = true where tour_done = false;

create or replace function public.tour_needed() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select not p.tour_done from public.profiles p where p.id = (select auth.uid())), false);
$$;

create or replace function public.finish_tour() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set tour_done = true where id = (select auth.uid());
$$;

revoke execute on function public.tour_needed() from public, anon;
revoke execute on function public.finish_tour() from public, anon;
grant execute on function public.tour_needed() to authenticated;
grant execute on function public.finish_tour() to authenticated;
