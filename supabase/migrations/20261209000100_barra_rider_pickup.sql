begin;

-- A customer who has opened app tracking must verify handoff with their code.
-- Walk-in / guest deliveries retain staff completion after the rider picks up.
alter table hpa_private.delivery_trips
  add column customer_code_required boolean not null default true,
  add column picked_up_by uuid references public.hpa_delivery_partners(user_id);



create or replace function hpa_private.dispatchable(d jsonb) returns boolean language sql immutable set search_path='' as $$
  select d->>'branchId'='barra' and d->>'fulfillment'='delivery'
    and d->'testVoid' is null and coalesce((d->>'paymentReviewRequired')::boolean,false)=false
    and coalesce((d#>>'{refund,amount}')::bigint,0)=0
    and ((coalesce(d->>'channel','website')='website'
      and (d->>'paymentMethod'='cash' or d->>'paymentStatus' in ('paid','simulated_paid')))
      or (d->>'channel'='counter' and d->>'paymentMode'='counter_manual' and d->>'paymentStatus'='paid'
      and d#>>'{settlement,source}'='staff' and d#>'{settlement,amount}'=d->'total'))
$$;

create or replace function public.hpa_customer_trip(p_order uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.hpa_orders; result jsonb;
begin
  select * into o from public.hpa_orders where id=p_order and user_id=auth.uid() and branch_id='barra'
    and data->>'fulfillment'='delivery' and coalesce(data->>'channel','website')='website'
    and data->'testVoid' is null and status in ('pending','confirmed','preparing','ready','out_for_delivery') for share;
  if not found then return null; end if;
  insert into hpa_private.delivery_trips(order_id) values(o.id) on conflict (order_id) do update set customer_code_required=true
    where not hpa_private.delivery_trips.customer_code_required;
  select jsonb_build_object('code',t.code,'partner',p.display_name,
    'fix',case when o.status='out_for_delivery' and p.enabled then hpa_private.trip_fix(t) end)
    into result from hpa_private.delivery_trips t left join public.hpa_delivery_assignments a on a.order_id=t.order_id
    left join public.hpa_delivery_partners p on p.user_id=a.partner_id and p.enabled where t.order_id=o.id;
  return result;
end $$;

create or replace function public.hpa_assign_rider(p_order uuid,p_rider uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not hpa_private.is_dispatch_owner() then return false; end if;
  perform 1 from public.hpa_orders o
    where o.id=p_order and o.status='ready' and o.user_id is distinct from p_rider and hpa_private.dispatchable(o.data) for update of o;
  if not found then return false; end if;
  perform 1 from public.hpa_delivery_partners where user_id=p_rider and branch_id='barra' and enabled for share;
  if not found then return false; end if;
  insert into hpa_private.delivery_trips(order_id,customer_code_required) values(p_order,false)
    on conflict(order_id) do nothing;
  insert into public.hpa_delivery_assignments values(p_order,p_rider) on conflict(order_id) do update set partner_id=excluded.partner_id;
  return true;
end $$;

create or replace function public.hpa_rider_handoff(p_order uuid,p_action text,p_code text default null)
returns text language plpgsql security definer set search_path='' as $$
declare o public.hpa_orders; trip hpa_private.delivery_trips; target text; next_data jsonb;
begin
  select o1.* into o from public.hpa_orders o1 join public.hpa_delivery_assignments a on a.order_id=o1.id
    join public.hpa_delivery_partners p on p.user_id=a.partner_id and p.branch_id=o1.branch_id
    where o1.id=p_order and p.user_id=auth.uid() and p.enabled and o1.user_id is distinct from p.user_id and hpa_private.dispatchable(o1.data)
    for update of o1 for share of a,p;
  if not found then return 'unavailable'; end if;
  if p_action='deliver' and o.status='delivered' then return 'delivered'; end if;
  select * into trip from hpa_private.delivery_trips where order_id=o.id for update;
  if not found then return 'unavailable'; end if;
  if p_action='pickup' and o.status='out_for_delivery' then return o.status; end if;
  if p_action='pickup' and o.status='ready' then
    update hpa_private.delivery_trips set picked_up_by=auth.uid() where order_id=o.id;
    target:='out_for_delivery';
  elsif p_action='deliver' and o.status='out_for_delivery' then
    if trip.retry_after>now() then return 'locked'; end if;
    if trip.retry_after is not null then trip.failures:=0; end if;
    if p_code is distinct from trip.code then
      update hpa_private.delivery_trips set failures=trip.failures+1,
        retry_after=case when trip.failures+1>=5 then now()+interval '10 minutes' end where order_id=o.id;
      return 'invalid_code';
    end if;
    update hpa_private.delivery_trips set verified=true where order_id=o.id;
    target:='delivered';
  else return 'unavailable'; end if;
  next_data:=o.data||jsonb_build_object('status',target);
  if target='delivered' then next_data:=next_data||jsonb_build_object('completedAt',clock_timestamp()); end if;
  update public.hpa_orders set data=next_data,version=version+1 where id=o.id;
  insert into public.hpa_order_events(order_id,actor_id,kind,previous_status,next_status,previous_payment_status,next_payment_status,order_version)
    values(o.id,auth.uid(),'status',o.status,target,o.data->>'paymentStatus',o.data->>'paymentStatus',o.version+1);
  return target;
end $$;

create or replace function hpa_private.end_delivery_trip() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.data->>'status'='delivered' and exists(select 1 from hpa_private.delivery_trips t
    join public.hpa_delivery_assignments a on a.order_id=t.order_id where t.order_id=new.id and t.customer_code_required and not t.verified)
    then raise exception 'customer_handoff_code_required'; end if;
  delete from hpa_private.delivery_trips where order_id=new.id;
  return new;
end $$;

-- The commerce service, kitchen tools and rider RPC all write this order document.
-- Only the rider RPC records pickup, inside the same transaction as this transition.
create function hpa_private.require_rider_pickup() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.data->>'branchId'='barra' and new.data->>'fulfillment'='delivery'
    and new.data->>'status'='out_for_delivery' then
    if tg_op='INSERT' then raise exception 'assigned_rider_pickup_required'; end if;
    if old.data->>'status' is distinct from 'out_for_delivery' and
      (old.data->>'status' is distinct from 'ready' or not exists (
        select 1 from hpa_private.delivery_trips t
        join public.hpa_delivery_assignments a on a.order_id=t.order_id and a.partner_id=t.picked_up_by
        join public.hpa_delivery_partners p on p.user_id=a.partner_id
        where t.order_id=new.id and p.user_id=auth.uid() and p.enabled and p.branch_id='barra'
      )) then raise exception 'assigned_rider_pickup_required'; end if;
  end if;
  return new;
end $$;
revoke all on function hpa_private.require_rider_pickup() from public,anon,authenticated;
create trigger require_barra_rider_pickup before insert or update of data on public.hpa_orders
for each row execute function hpa_private.require_rider_pickup();

-- Return only the information the web dispatch panel needs for this branch.
create function public.hpa_web_dispatch() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not hpa_private.is_dispatch_owner() then return null; end if;
  return jsonb_build_object(
    'riders', coalesce((select jsonb_agg(jsonb_build_object('id',p.user_id,'name',p.display_name)
      order by p.display_name,p.user_id) from public.hpa_delivery_partners p
      where p.branch_id='barra' and p.enabled),'[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'number',o.data->>'number',
      'status',o.status,'partner',p.user_id,'codeRequired',coalesce(t.customer_code_required,false),
      'fix',case when o.status='out_for_delivery' and p.enabled then hpa_private.trip_fix(t) end)
      order by o.created_at desc) from public.hpa_orders o
      left join public.hpa_delivery_assignments a on a.order_id=o.id
      left join public.hpa_delivery_partners p on p.user_id=a.partner_id and p.enabled and p.branch_id=o.branch_id
      left join hpa_private.delivery_trips t on t.order_id=o.id
      where o.branch_id='barra' and o.status in ('ready','out_for_delivery')
      and hpa_private.dispatchable(o.data)), '[]'::jsonb));
end $$;
revoke all on function public.hpa_web_dispatch() from public,anon;
grant execute on function public.hpa_web_dispatch() to authenticated;
commit;
