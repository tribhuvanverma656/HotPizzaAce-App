begin;
create or replace function public.hpa_rider_activity() returns jsonb
language sql stable security definer set search_path='' as $$
  with rider as (
    select user_id from public.hpa_delivery_partners
    where user_id=auth.uid() and enabled and branch_id='barra'
  ), trips as (
    select o.id, o.data->>'number' as number,
      max(e.created_at) at time zone 'Asia/Kolkata' as finished
    from rider r join public.hpa_order_events e on e.actor_id=r.user_id
    join public.hpa_orders o on o.id=e.order_id
    where e.kind='status' and e.next_status='delivered'
      and e.previous_status='out_for_delivery' and o.status='delivered'
      and o.branch_id='barra' and o.data->>'fulfillment'='delivery'
      and o.data->'testVoid' is null
    group by o.id
  ), local_day as (select (now() at time zone 'Asia/Kolkata')::date as today)
  select jsonb_build_object(
    'today', (select count(*) from trips where finished::date=today),
    'week', (select count(*) from trips where finished>=date_trunc('week',today::timestamp)),
    'month', (select count(*) from trips where finished>=date_trunc('month',today::timestamp)),
    'total', (select count(*) from trips),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('number',number,
      'time',to_char(finished,'DD Mon YYYY, HH24:MI')) order by finished desc,id)
      from (select * from trips order by finished desc,id limit 30) latest),'[]'::jsonb)
  ) from rider cross join local_day;
$$;
revoke all on function public.hpa_rider_activity() from public,anon;
grant execute on function public.hpa_rider_activity() to authenticated;
notify pgrst,'reload schema';
commit;
