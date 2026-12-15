begin;
set local lock_timeout='4s';
alter table public.hpa_delivery_partners add column disabled_reason text
  check (disabled_reason is null or (not enabled and disabled_reason in ('rejected','inactive')));

create function public.hpa_partner_directory() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not hpa_private.is_dispatch_owner() then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',p.user_id,'name',p.display_name,'email',u.email,
    'state',case when p.enabled then 'active' else coalesce(p.disabled_reason,'pending') end,
    'history',coalesce((select jsonb_agg(h.number order by h.created_at desc) from (
      select o.data->>'number' as number,o.created_at
      from public.hpa_delivery_assignments a join public.hpa_orders o on o.id=a.order_id
      where a.partner_id=p.user_id and o.branch_id=p.branch_id and o.status='delivered'
        and o.data->'testVoid' is null order by o.created_at desc limit 10
    ) h),'[]'::jsonb)) order by p.display_name,p.user_id)
    from public.hpa_delivery_partners p join auth.users u on u.id=p.user_id
    where p.branch_id='barra'),'[]'::jsonb);
end $$;

create function public.hpa_manage_partner(p_rider uuid,p_action text) returns boolean
language plpgsql security definer set search_path='' as $$
declare rider public.hpa_delivery_partners;
begin
  if not hpa_private.is_dispatch_owner() then return false; end if;
  select * into rider from public.hpa_delivery_partners where user_id=p_rider and branch_id='barra' for update;
  if not found then return false; end if;
  if p_action='deactivate' and rider.enabled then
    if exists(select from public.hpa_delivery_assignments a join public.hpa_orders o on o.id=a.order_id
        where a.partner_id=p_rider and o.status in ('ready','out_for_delivery')) then return false; end if;
    update public.hpa_delivery_partners set enabled=false,disabled_reason='inactive' where user_id=p_rider;
  elsif p_action='reject' and not rider.enabled and rider.disabled_reason is null then
    update public.hpa_delivery_partners set disabled_reason='rejected' where user_id=p_rider;
  elsif p_action='reopen' and rider.disabled_reason='rejected' then
    update public.hpa_delivery_partners set disabled_reason=null where user_id=p_rider;
  elsif not rider.enabled and ((p_action='activate' and rider.disabled_reason='inactive')
      or (p_action='approve' and rider.disabled_reason is null)) then
    update public.hpa_delivery_partners set enabled=true,disabled_reason=null where user_id=p_rider;
  else return false;
  end if;
  return true;
end $$;
revoke all on function public.hpa_partner_directory(),public.hpa_manage_partner(uuid,text) from public,anon;
grant execute on function public.hpa_partner_directory(),public.hpa_manage_partner(uuid,text) to authenticated;

-- Older mobile owner screens must only approve pending applications.
create or replace function public.hpa_approve_rider(p_rider uuid) returns boolean
language sql security definer set search_path='' as $$
  select public.hpa_manage_partner(p_rider,'approve')
$$;
create or replace function public.hpa_dispatch_board() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not hpa_private.is_dispatch_owner() then return null; end if;
  return jsonb_build_object('partners',coalesce((select jsonb_agg(jsonb_build_object(
    'id',p.user_id,'name',p.display_name,'email',u.email,'enabled',p.enabled) order by p.display_name)
    from public.hpa_delivery_partners p join auth.users u on u.id=p.user_id where p.branch_id='barra' and p.disabled_reason is null),'[]'::jsonb),
    'orders',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'number',o.data->>'number',
    'status',o.status,'partner',a.partner_id,'fix',case when o.status='out_for_delivery' and p.enabled then hpa_private.trip_fix(t) end)
    order by o.created_at) from hpa_private.delivery_trips t join public.hpa_orders o on o.id=t.order_id
    left join public.hpa_delivery_assignments a on a.order_id=o.id left join public.hpa_delivery_partners p on p.user_id=a.partner_id
    where o.status in ('ready','out_for_delivery') and hpa_private.dispatchable(o.data)),'[]'::jsonb));
end $$;
commit;
