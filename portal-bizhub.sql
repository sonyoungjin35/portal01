-- 3HS Portal 영업·지원 허브(bizhub). Run as postgres in Supabase SQL Editor AFTER portal-admin.sql.
-- Team-shared records (customers, opportunities, contracts, tickets, development requests, goals).
-- Amounts live in a separate `finance` column that is only returned or written with app.bizhub.finance.
-- No credentials, no user data, no automatic role assignment to existing users.
begin;

insert into portal_private.permissions(code,name,scope) values
 ('app.bizhub.read','영업·지원 허브 사용','application'),
 ('app.bizhub.write','영업·지원 허브 입력·수정','application'),
 ('app.bizhub.finance','영업·지원 허브 금액 보기·입력','application')
on conflict(code) do update set name=excluded.name,scope=excluded.scope;

-- Department role presets. Administrators can edit or delete them afterwards in 시스템관리 > 역할.
insert into portal_private.roles(code,name,description,builtin) values
 ('dept_sales','영업','고객·영업기회·금액 입력, 문서·프로젝트·분석 사용',false),
 ('dept_support','솔루션 기술지원','고객 설치·계약과 기술지원 처리, 금액 제외',false),
 ('dept_dev','개발','개발 요청 처리와 문서·프로젝트 사용, 금액 제외',false),
 ('dept_exec','임원','전체 조회와 경영 대시보드(금액 포함), 목표 입력',false)
on conflict(code) do nothing;

-- Seed preset permissions once; later runs keep whatever the administrator changed.
insert into portal_private.role_permissions(role_id,permission)
select r.id,p.code from portal_private.roles r join portal_private.permissions p on (
  (r.code='dept_sales' and p.code in('app.markdown.read','app.markdown.write','app.projects.read','app.projects.write','app.insight.read','app.insight.write','app.bizhub.read','app.bizhub.write','app.bizhub.finance'))
  or (r.code='dept_support' and p.code in('app.markdown.read','app.markdown.write','app.projects.read','app.projects.write','app.insight.read','app.bizhub.read','app.bizhub.write'))
  or (r.code='dept_dev' and p.code in('app.markdown.read','app.markdown.write','app.projects.read','app.projects.write','app.bizhub.read','app.bizhub.write'))
  or (r.code='dept_exec' and p.code in('app.markdown.read','app.projects.read','app.insight.read','app.insight.write','app.bizhub.read','app.bizhub.write','app.bizhub.finance'))
)
where not exists(select 1 from portal_private.migrations where key='bizhub_roles_initialized')
on conflict do nothing;
-- System administrators keep every permission.
insert into portal_private.role_permissions(role_id,permission)
select r.id,p.code from portal_private.roles r cross join portal_private.permissions p where r.code='system_admin' and p.code like 'app.bizhub.%' on conflict do nothing;
insert into portal_private.migrations(key) values('bizhub_roles_initialized') on conflict do nothing;

create table if not exists portal_private.bizhub_records(
 id uuid primary key,
 kind text not null check(kind in('customer','opportunity','contract','ticket','devrequest','goal')),
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=65536),
 finance jsonb not null default '{}'::jsonb check(jsonb_typeof(finance)='object' and octet_length(finance::text)<=4096),
 revision integer not null default 1 check(revision>0),
 deleted boolean not null default false,
 created_by uuid not null,created_at timestamptz not null default now(),
 updated_by uuid not null,updated_at timestamptz not null default now()
);
create index if not exists portal_bizhub_kind on portal_private.bizhub_records(kind) where not deleted;
create table if not exists portal_private.bizhub_events(
 id bigint generated always as identity primary key,
 record_id uuid not null,
 kind text not null,
 action text not null check(action in('create','update','delete')),
 actor_id uuid not null,
 summary jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists portal_bizhub_events_time on portal_private.bizhub_events(created_at desc);
alter table portal_private.bizhub_records enable row level security;
alter table portal_private.bizhub_events enable row level security;
revoke all on portal_private.bizhub_records,portal_private.bizhub_events from public,anon,authenticated;

create or replace function portal_private.bizhub_require(p_permission text) returns uuid
language plpgsql stable security definer set search_path=pg_catalog,portal_private as $$
declare uid uuid:=auth.uid();
begin
 if uid is null then raise exception using errcode='42501',message='Authentication required';end if;
 if not portal_private.has_permission(uid,p_permission) then raise exception using errcode='42501',message='Permission required';end if;
 return uid;
end $$;
revoke all on function portal_private.bizhub_require(text) from public,anon,authenticated;

create or replace function portal_private.bizhub_json(r portal_private.bizhub_records,p_finance boolean) returns jsonb
language sql stable set search_path=pg_catalog,portal_private as $$
 select jsonb_build_object('id',r.id,'kind',r.kind,'data',r.data,'finance',case when p_finance then r.finance else '{}'::jsonb end,
  'revision',r.revision,'createdBy',r.created_by,'createdAt',r.created_at,'updatedBy',r.updated_by,'updatedAt',r.updated_at);
$$;
revoke all on function portal_private.bizhub_json(portal_private.bizhub_records,boolean) from public,anon,authenticated;

-- Who am I, what may I do, and who can be assigned (enabled users with app.bizhub.read).
create or replace function public.portal_bizhub_context() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,portal_private as $$
declare uid uuid:=portal_private.bizhub_require('app.bizhub.read');
begin
 return jsonb_build_object('userId',uid,
  'canWrite',portal_private.has_permission(uid,'app.bizhub.write'),
  'canFinance',portal_private.has_permission(uid,'app.bizhub.finance'),
  'users',coalesce((select jsonb_agg(jsonb_build_object('id',p.user_id,'name',p.display_name) order by p.display_name)
   from portal_private.profiles p where p.enabled and portal_private.has_permission(p.user_id,'app.bizhub.read')),'[]'::jsonb));
end $$;

create or replace function public.portal_bizhub_list() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,portal_private as $$
declare uid uuid:=portal_private.bizhub_require('app.bizhub.read');fin boolean:=portal_private.has_permission(uid,'app.bizhub.finance');
begin
 return coalesce((select jsonb_agg(portal_private.bizhub_json(r,fin) order by r.updated_at desc) from portal_private.bizhub_records r where not r.deleted),'[]'::jsonb);
end $$;

-- p_expected null = create; otherwise compare-and-swap on revision (PT409 on conflict).
create or replace function public.portal_bizhub_save(p_id uuid,p_kind text,p_data jsonb,p_finance jsonb,p_expected integer) returns jsonb
language plpgsql security definer set search_path=pg_catalog,portal_private as $$
declare uid uuid:=portal_private.bizhub_require('app.bizhub.write');fin boolean:=portal_private.has_permission(uid,'app.bizhub.finance');
 old portal_private.bizhub_records;rec portal_private.bizhub_records;state text:='';before text:='';
begin
 if p_id is null or p_kind is null or p_data is null or jsonb_typeof(p_data)<>'object' or (p_finance is not null and jsonb_typeof(p_finance)<>'object') then
  raise exception using errcode='22023',message='Invalid record';end if;
 if p_kind not in('customer','opportunity','contract','ticket','devrequest','goal') then raise exception using errcode='22023',message='Invalid kind';end if;
 if p_kind='goal' and not fin then raise exception using errcode='42501',message='Finance permission required';end if;
 state:=coalesce(p_data->>'stage',p_data->>'status','');
 if p_expected is null then
  if (select count(*) from portal_private.bizhub_records)>=50000 then raise exception using errcode='23514',message='Record limit';end if;
  insert into portal_private.bizhub_records(id,kind,data,finance,created_by,updated_by)
  values(p_id,p_kind,p_data,case when fin then coalesce(p_finance,'{}'::jsonb) else '{}'::jsonb end,uid,uid) returning * into rec;
  insert into portal_private.bizhub_events(record_id,kind,action,actor_id,summary)
  values(rec.id,rec.kind,'create',uid,jsonb_build_object('title',coalesce(p_data->>'title',p_data->>'name',''),'customerId',p_data->>'customerId','to',state));
 else
  select * into old from portal_private.bizhub_records where id=p_id for update;
  if not found or old.deleted or old.kind<>p_kind or old.revision<>p_expected then raise exception using errcode='PT409',message='Record changed';end if;
  before:=coalesce(old.data->>'stage',old.data->>'status','');
  update portal_private.bizhub_records set data=p_data,finance=case when fin then coalesce(p_finance,'{}'::jsonb) else old.finance end,
   revision=old.revision+1,updated_by=uid,updated_at=now() where id=p_id returning * into rec;
  insert into portal_private.bizhub_events(record_id,kind,action,actor_id,summary)
  values(rec.id,rec.kind,'update',uid,jsonb_build_object('title',coalesce(p_data->>'title',p_data->>'name',''),'customerId',p_data->>'customerId','from',before,'to',state));
 end if;
 return portal_private.bizhub_json(rec,fin);
end $$;

create or replace function public.portal_bizhub_delete(p_id uuid,p_expected integer) returns boolean
language plpgsql security definer set search_path=pg_catalog,portal_private as $$
declare uid uuid:=portal_private.bizhub_require('app.bizhub.write');old portal_private.bizhub_records;
begin
 select * into old from portal_private.bizhub_records where id=p_id for update;
 if not found or old.deleted or old.revision<>p_expected then raise exception using errcode='PT409',message='Record changed';end if;
 if old.kind='goal' and not portal_private.has_permission(uid,'app.bizhub.finance') then raise exception using errcode='42501',message='Finance permission required';end if;
 update portal_private.bizhub_records set deleted=true,revision=old.revision+1,updated_by=uid,updated_at=now() where id=p_id;
 insert into portal_private.bizhub_events(record_id,kind,action,actor_id,summary)
 values(old.id,old.kind,'delete',uid,jsonb_build_object('title',coalesce(old.data->>'title',old.data->>'name',''),'customerId',old.data->>'customerId'));
 return true;
end $$;

-- Change history for weekly reports (max 2000 rows, newest first).
create or replace function public.portal_bizhub_events(p_from timestamptz,p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,portal_private as $$
declare uid uuid:=portal_private.bizhub_require('app.bizhub.read');
begin
 if p_from is null or p_to is null or p_to<=p_from or p_to-p_from>interval '93 days' then raise exception using errcode='22023',message='Invalid period';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('recordId',e.record_id,'kind',e.kind,'action',e.action,'actorId',e.actor_id,'summary',e.summary,'at',e.created_at) order by e.created_at desc)
  from (select * from portal_private.bizhub_events where created_at>=p_from and created_at<p_to order by created_at desc limit 2000) e),'[]'::jsonb);
end $$;

revoke all on function public.portal_bizhub_context(),public.portal_bizhub_list(),public.portal_bizhub_save(uuid,text,jsonb,jsonb,integer),
 public.portal_bizhub_delete(uuid,integer),public.portal_bizhub_events(timestamptz,timestamptz) from public,anon;
grant execute on function public.portal_bizhub_context(),public.portal_bizhub_list(),public.portal_bizhub_save(uuid,text,jsonb,jsonb,integer),
 public.portal_bizhub_delete(uuid,integer),public.portal_bizhub_events(timestamptz,timestamptz) to authenticated;
commit;
