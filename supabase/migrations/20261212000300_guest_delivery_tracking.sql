begin;
-- Service-only. The caller derives these hashes from the request, never the stored row.
create or replace function public.hpa_guest_delivery_trip(p_order uuid,p_guest_hash text,p_access_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform 1 from public.hpa_orders o
    where o.id=p_order and o.user_id is null and o.guest_session_hash is not null
      and (o.guest_session_hash=p_guest_hash or o.tracking_token_hash=p_access_hash)
      and o.branch_id='barra' and o.status='out_for_delivery'
      and coalesce(o.data->>'channel','website')='website'
      and hpa_private.dispatchable(o.data) for share;
  if not found then return null; end if;
  update hpa_private.delivery_trips set customer_code_required=true
    where order_id=p_order and not customer_code_required and not verified;
  select jsonb_build_object('code',t.code,'partner',p.display_name,'fix',hpa_private.trip_fix(t))
    into result from hpa_private.delivery_trips t
    join public.hpa_delivery_assignments a on a.order_id=t.order_id and a.partner_id=t.picked_up_by
    join public.hpa_delivery_partners p on p.user_id=a.partner_id and p.enabled and p.branch_id='barra'
    where t.order_id=p_order and not t.verified;
  return result;
end $$;
revoke all on function public.hpa_guest_delivery_trip(uuid,text,text) from public,anon,authenticated;
grant execute on function public.hpa_guest_delivery_trip(uuid,text,text) to service_role;
commit;
