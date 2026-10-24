-- Refund the points spent on the old titles that were cleared in 0030 (40 each). Refunds are booked as
-- 'shop' (like the purchase), so they restore people's spendable points without counting as points
-- earned this week. Old purchases are the ones without the newer ':<id>' suffix. Safe to run twice.
insert into public.points_ledger (group_id, user_id, points, reason, ref)
select l.group_id, l.user_id, -l.points, 'shop', 'refund:' || l.ref
  from public.points_ledger l
 where l.reason = 'shop' and l.points < 0 and l.ref ~ '^title:[^:]+$'
on conflict (group_id, user_id, reason, ref) do nothing;
