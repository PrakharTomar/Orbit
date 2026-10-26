-- A finished grid's chat card shows ONE picture (the 3×3 grid drawn as a single image, like the Play
-- tab's Color Hunt posts), not every photo separately: loading nine full-size photos per card made the
-- chat slow. The phone of the person who finished makes the picture and attaches it to their own card.
create or replace function public.set_grid_picture(mid bigint, path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if path is null or char_length(path) > 300 then
    raise exception 'Not a picture';
  end if;
  update public.messages set photo_path = path
   where id = mid and kind = 'grid' and user_id = uid and photo_path is null;
end $$;
revoke execute on function public.set_grid_picture(bigint, text) from public, anon;
grant execute on function public.set_grid_picture(bigint, text) to authenticated;
