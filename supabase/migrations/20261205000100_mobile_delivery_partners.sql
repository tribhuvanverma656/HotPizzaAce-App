begin;
create table public.hpa_delivery_partners (
  user_id uuid primary key references auth.users(id),
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  branch_id text not null references public.hpa_branches(id),
  enabled boolean not null default false
);
create table public.hpa_delivery_assignments (
  order_id uuid primary key references public.hpa_orders(id),
  partner_id uuid not null references public.hpa_delivery_partners(user_id)
);
create index hpa_assignments_partner_idx on public.hpa_delivery_assignments(partner_id);
alter table public.hpa_delivery_partners enable row level security;
alter table public.hpa_delivery_assignments enable row level security;
revoke all on public.hpa_delivery_partners, public.hpa_delivery_assignments from public, anon, authenticated;
grant select, insert, update, delete on public.hpa_delivery_partners, public.hpa_delivery_assignments to service_role;

-- Read only the current authenticated rider's active deliveries. Recheck membership on every call.
create function public.hpa_my_delivery_dashboard() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', p.display_name, 'branchId', p.branch_id,
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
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
revoke all on function public.hpa_my_delivery_dashboard() from public, anon, authenticated;
grant execute on function public.hpa_my_delivery_dashboard() to authenticated;
commit;
