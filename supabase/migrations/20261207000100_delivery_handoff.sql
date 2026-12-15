begin;

create table hpa_private.delivery_trips (
  order_id uuid primary key references public.hpa_orders on delete cascade,
  code text not null default lpad(((('x' || left(gen_random_uuid()::text,7))::bit(28)::int) % 1000000)::text,6,'0'),
  failures integer not null default 0,
  retry_after timestamptz,
  latitude double precision,
  longitude double precision,
  located_at timestamptz,
  verified boolean not null default false
);
alter table hpa_private.delivery_trips enable row level security;
revoke all on hpa_private.delivery_trips from public, anon, authenticated;

create function hpa_private.dispatchable(d jsonb) returns boolean language sql immutable set search_path='' as $$
  select d->>'branchId'='barra' and d->>'fulfillment'='delivery' and coalesce(d->>'channel','website')='website'
    and d->'testVoid' is null and coalesce((d->>'paymentReviewRequired')::boolean,false)=false
    and coalesce((d#>>'{refund,amount}')::bigint,0)=0
    and (d->>'paymentMethod'='cash' or d->>'paymentStatus' in ('paid','simulated_paid'))
$$;
create function hpa_private.is_dispatch_owner() returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.hpa_admin_memberships where user_id=auth.uid() and role='owner')
$$;
create function hpa_private.trip_fix(t hpa_private.delivery_trips) returns jsonb language sql stable set search_path='' as $$
  select case when t.located_at > now()-interval '2 minutes'
    then jsonb_build_object('lat',t.latitude,'lon',t.longitude,'at',t.located_at) end
$$;

-- Enrol only a delivery opened by its customer in a compatible app.
create function public.hpa_customer_trip(p_order uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.hpa_orders; result jsonb;
begin
  select * into o from public.hpa_orders where id=p_order and user_id=auth.uid() and branch_id='barra'
    and data->>'fulfillment'='delivery' and coalesce(data->>'channel','website')='website'
    and data->'testVoid' is null and status in ('pending','confirmed','preparing','ready','out_for_delivery') for share;
  if not found then return null; end if;
  insert into hpa_private.delivery_trips(order_id) values(o.id) on conflict do nothing;
  select jsonb_build_object('code',t.code,'partner',p.display_name,
    'fix',case when o.status='out_for_delivery' and p.enabled then hpa_private.trip_fix(t) end)
    into result from hpa_private.delivery_trips t left join public.hpa_delivery_assignments a on a.order_id=t.order_id
    left join public.hpa_delivery_partners p on p.user_id=a.partner_id and p.enabled where t.order_id=o.id;
  return result;
end $$;

create function public.hpa_dispatch_board() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not hpa_private.is_dispatch_owner() then return null; end if;
  return jsonb_build_object('partners',coalesce((select jsonb_agg(jsonb_build_object(
    'id',p.user_id,'name',p.display_name,'email',u.email,'enabled',p.enabled) order by p.display_name)
    from public.hpa_delivery_partners p join auth.users u on u.id=p.user_id where p.branch_id='barra'),'[]'::jsonb),
    'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'number',o.data->>'number',
    'status',o.status,'partner',a.partner_id,'fix',case when o.status='out_for_delivery' and p.enabled then hpa_private.trip_fix(t) end)
    order by o.created_at) from hpa_private.delivery_trips t join public.hpa_orders o on o.id=t.order_id
    left join public.hpa_delivery_assignments a on a.order_id=o.id left join public.hpa_delivery_partners p on p.user_id=a.partner_id
    where o.status in ('ready','out_for_delivery') and hpa_private.dispatchable(o.data)),'[]'::jsonb));
end $$;
create function public.hpa_apply_rider(p_name text) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if length(trim(p_name)) between 2 and 80 and exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then
    insert into public.hpa_delivery_partners(user_id,display_name,branch_id) values(auth.uid(),trim(p_name),'barra') on conflict do nothing;
    return true;
  end if;
  return false;
end $$;
create function public.hpa_approve_rider(p_rider uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not hpa_private.is_dispatch_owner() then return false; end if;
  update public.hpa_delivery_partners set enabled=true where user_id=p_rider and branch_id='barra';
  return found;
end $$;
create function public.hpa_assign_rider(p_order uuid,p_rider uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if not hpa_private.is_dispatch_owner() then return false; end if;
  perform 1 from public.hpa_orders o join hpa_private.delivery_trips t on t.order_id=o.id
    where o.id=p_order and o.status='ready' and o.user_id<>p_rider and hpa_private.dispatchable(o.data) for update of o;
  if not found then return false; end if;
  perform 1 from public.hpa_delivery_partners where user_id=p_rider and branch_id='barra' and enabled for share;
  if not found then return false; end if;
  insert into public.hpa_delivery_assignments values(p_order,p_rider) on conflict(order_id) do update set partner_id=excluded.partner_id;
  return true;
end $$;

create function public.hpa_share_trip_fix(p_order uuid,p_lat double precision,p_lon double precision)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then return false; end if;
  perform 1 from public.hpa_orders o join public.hpa_delivery_assignments a on a.order_id=o.id
    join public.hpa_delivery_partners p on p.user_id=a.partner_id
    where o.id=p_order and p.user_id=auth.uid() and p.enabled and p.branch_id=o.branch_id and o.status='out_for_delivery'
    and hpa_private.dispatchable(o.data) for share of o,a,p;
  if not found then return false; end if;
  update hpa_private.delivery_trips set latitude=p_lat,longitude=p_lon,located_at=clock_timestamp()
    where order_id=p_order;
  return found;
end $$;

create function public.hpa_rider_handoff(p_order uuid,p_action text,p_code text default null)
returns text language plpgsql security definer set search_path='' as $$
declare o public.hpa_orders; trip hpa_private.delivery_trips; target text; next_data jsonb;
begin
  select o1.* into o from public.hpa_orders o1 join public.hpa_delivery_assignments a on a.order_id=o1.id
    join public.hpa_delivery_partners p on p.user_id=a.partner_id and p.branch_id=o1.branch_id
    where o1.id=p_order and p.user_id=auth.uid() and p.enabled and o1.user_id<>p.user_id and hpa_private.dispatchable(o1.data)
    for update of o1 for share of a,p;
  if not found then return 'unavailable'; end if;
  if p_action='deliver' and o.status='delivered' then return 'delivered'; end if;
  select * into trip from hpa_private.delivery_trips where order_id=o.id for update;
  if not found then return 'unavailable'; end if;
  if p_action='pickup' and o.status='out_for_delivery' then return o.status; end if;
  if p_action='pickup' and o.status='ready' then target:='out_for_delivery';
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
create function hpa_private.end_delivery_trip() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.data->>'status'='delivered' and exists(select 1 from hpa_private.delivery_trips t
    join public.hpa_delivery_assignments a on a.order_id=t.order_id where t.order_id=new.id and not t.verified)
    then raise exception 'customer_handoff_code_required'; end if;
  delete from hpa_private.delivery_trips where order_id=new.id;
  return new;
end $$;
create trigger close_mobile_delivery after update of data on public.hpa_orders for each row
  when ((new.data->>'status' in ('delivered','cancelled','rejected') and old.data->>'status' is distinct from new.data->>'status')
    or (new.data->'testVoid' is not null and old.data->'testVoid' is null))
  execute function hpa_private.end_delivery_trip();

revoke all on function hpa_private.dispatchable(jsonb),hpa_private.is_dispatch_owner(),hpa_private.trip_fix(hpa_private.delivery_trips),hpa_private.end_delivery_trip() from public,anon,authenticated;
revoke all on function public.hpa_customer_trip(uuid),public.hpa_dispatch_board(),public.hpa_apply_rider(text),public.hpa_approve_rider(uuid),public.hpa_assign_rider(uuid,uuid),public.hpa_share_trip_fix(uuid,double precision,double precision),public.hpa_rider_handoff(uuid,text,text) from public,anon,authenticated;
grant execute on function public.hpa_customer_trip(uuid),public.hpa_dispatch_board(),public.hpa_apply_rider(text),public.hpa_approve_rider(uuid),public.hpa_assign_rider(uuid,uuid),public.hpa_share_trip_fix(uuid,double precision,double precision),public.hpa_rider_handoff(uuid,text,text) to authenticated;
create or replace function public.hpa_my_delivery_dashboard() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', p.display_name, 'branchId', p.branch_id,
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'handoff', exists(select 1 from hpa_private.delivery_trips t where t.order_id=o.id),
        'id', o.id, 'number', o.data->>'number', 'status', o.data->>'status',
        'pickup', coalesce(nullif(o.data->>'branchAddress',''), b.data#>>'{settings,address}'),
        'destination', concat_ws(', ',nullif(o.data#>>'{customer,address}',''),
          nullif(o.data#>>'{customer,locality}',''),nullif(o.data#>>'{customer,postalCode}',''))
      ) order by o.created_at)
      from public.hpa_delivery_assignments a join public.hpa_orders o on o.id=a.order_id
      where a.partner_id=p.user_id and o.branch_id=p.branch_id
        and o.data->>'fulfillment'='delivery' and o.data->>'status' in ('ready','out_for_delivery')
        and o.data->'testVoid' is null
    ), '[]'::jsonb))
  from public.hpa_delivery_partners p join public.hpa_branches b on b.id=p.branch_id
  where p.user_id=(select auth.uid()) and p.enabled and p.branch_id='barra';
$$;

notify pgrst,'reload schema';
commit;
