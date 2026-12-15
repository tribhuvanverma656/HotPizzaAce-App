begin;
set local lock_timeout='4s';
create table hpa_private.rider_applications(
 user_id uuid primary key references public.hpa_delivery_partners(user_id) on delete cascade,
 phone text not null, vehicle text not null, submitted_at timestamptz not null default now(),
 submission uuid not null default gen_random_uuid(), docs jsonb
);
alter table hpa_private.rider_applications enable row level security;
revoke all on hpa_private.rider_applications from public,anon,authenticated;
alter function public.hpa_partner_directory() rename to hpa_partner_directory_base;
alter function public.hpa_manage_partner(uuid,text) rename to hpa_manage_partner_base;
revoke all on function public.hpa_partner_directory_base(), public.hpa_manage_partner_base(uuid,text),
 public.hpa_approve_rider(uuid),public.hpa_apply_rider(text) from public,anon,authenticated;

create function public.hpa_rider_application_status() returns text
language sql stable security definer set search_path='' as $$
 select coalesce((select case when enabled then 'active' when disabled_reason is not null then disabled_reason
 when a.docs is not null then 'pending' end from public.hpa_delivery_partners p
 left join hpa_private.rider_applications a using(user_id)
 where p.user_id=auth.uid() and p.branch_id='barra'),'draft')
$$;

create function public.hpa_submit_rider(p_name text,p_phone text,p_vehicle text,p_docs jsonb,p_consent boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 uid uuid := auth.uid();
 required text[] := array['photo','id','pan','bank'];
 k text;
begin
 if p_consent is not true or p_name is null or length(trim(p_name)) not between 2 and 80
 or p_phone is null or p_phone !~ '^[6-9][0-9]{9}$' or p_vehicle is null or p_vehicle not in ('cycle','motorbike')
 or jsonb_typeof(p_docs) is distinct from 'object'
 or not exists(select from auth.users where id=uid and email_confirmed_at is not null) then return false; end if;
 if p_vehicle='motorbike' then required:=required||array['licence','rc','insurance']; end if;
 if not (p_docs ?& required) or (p_docs-required)<>'{}'::jsonb then return false; end if;
 foreach k in array required loop
   if jsonb_typeof(p_docs->k)<>'string' or length(p_docs->>k) not between 128 and 420000
    or left(p_docs->>k,4)<>'/9j/' or right(decode(p_docs->>k,'base64')::text,4)<>'ffd9'
    then return false; end if;
 end loop;
 insert into public.hpa_delivery_partners(user_id,display_name,branch_id) values(uid,trim(p_name),'barra')
 on conflict(user_id) do nothing;
 perform 1 from public.hpa_delivery_partners where user_id=uid and branch_id='barra' and not enabled and disabled_reason is null for update;
 if not found or exists(select from hpa_private.rider_applications where user_id=uid and docs is not null) then return false; end if;
 update public.hpa_delivery_partners set display_name=trim(p_name) where user_id=uid;
 insert into hpa_private.rider_applications(user_id,phone,vehicle,docs) values(uid,p_phone,p_vehicle,p_docs)
 on conflict(user_id) do update set phone=excluded.phone,vehicle=excluded.vehicle,docs=excluded.docs,
 submitted_at=excluded.submitted_at,submission=excluded.submission;
 return true;
exception when invalid_parameter_value or invalid_text_representation then return false;
end $$;

create function public.hpa_partner_directory() returns jsonb
language sql stable security definer set search_path='' as $$
 select case when hpa_private.is_dispatch_owner() then coalesce((select jsonb_agg(item||
 jsonb_build_object('ready',a.docs is not null,'phone',a.phone,'vehicle',a.vehicle,'submitted',a.submitted_at) order by n)
 from jsonb_array_elements(public.hpa_partner_directory_base()) with ordinality as d(item,n)
 left join hpa_private.rider_applications a on a.user_id=(item->>'id')::uuid),'[]'::jsonb) end
$$;
create function public.hpa_review_rider(p_rider uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('docs',docs,'submission',submission)
 from hpa_private.rider_applications join public.hpa_delivery_partners using(user_id)
 where user_id=p_rider and branch_id='barra' and docs is not null and not enabled and disabled_reason is null
 and hpa_private.is_dispatch_owner()
$$;
create function public.hpa_manage_partner(p_rider uuid,p_action text,p_submission uuid default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not hpa_private.is_dispatch_owner() then return false; end if;
 perform 1 from public.hpa_delivery_partners where user_id=p_rider and branch_id='barra' for update;
 if not found then return false; end if;
 if p_action='approve' and not exists(select from hpa_private.rider_applications
 where user_id=p_rider and docs is not null and submission=p_submission) then return false; end if;
 if not public.hpa_manage_partner_base(p_rider,p_action) then return false; end if;
 if p_action in ('approve','reject') then update hpa_private.rider_applications set docs=null where user_id=p_rider; end if;
 return true;
end $$;
revoke all on function public.hpa_manage_partner(uuid,text,uuid),public.hpa_review_rider(uuid),public.hpa_partner_directory(),
 public.hpa_rider_application_status(),public.hpa_submit_rider(text,text,text,jsonb,boolean) from public,anon;
grant execute on function public.hpa_manage_partner(uuid,text,uuid),public.hpa_review_rider(uuid),public.hpa_partner_directory(),
 public.hpa_rider_application_status(),public.hpa_submit_rider(text,text,text,jsonb,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
