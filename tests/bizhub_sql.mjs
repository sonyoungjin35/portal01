// 영업·지원 허브 SQL: permissions, finance masking, CAS conflicts, soft delete, events, department role presets.
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create schema auth;create schema portal_private;
create table portal_private.migrations(key text primary key);
create table portal_private.profiles(user_id uuid primary key,display_name text not null default '',enabled boolean not null default true);
create table portal_private.permissions(code text primary key,name text not null,scope text not null);
create table portal_private.roles(id uuid primary key default gen_random_uuid(),code text unique not null,name text not null,description text not null default '',builtin boolean not null default false);
create table portal_private.role_permissions(role_id uuid references portal_private.roles(id) on delete cascade,permission text references portal_private.permissions(code) on delete cascade,primary key(role_id,permission));
create table portal_private.test_perms(user_id uuid,code text);
insert into portal_private.permissions values('app.markdown.read','a','application'),('app.markdown.write','a','application'),('app.projects.read','a','application'),('app.projects.write','a','application'),('app.insight.read','a','application'),('app.insight.write','a','application');
insert into portal_private.roles(code,name,builtin) values('system_admin','관리자',true),('member','일반',true);
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;
create function portal_private.has_permission(p uuid,k text) returns boolean language sql as $$select exists(select 1 from portal_private.profiles q join portal_private.test_perms t on t.user_id=q.user_id where q.user_id=p and q.enabled and t.code=k)$$;`);
const sql=readFileSync('portal-bizhub.sql','utf8');
await db.exec(sql);
// Re-running must be safe and must not re-seed presets an administrator removed.
await db.exec(`delete from portal_private.role_permissions rp using portal_private.roles r where rp.role_id=r.id and r.code='dept_dev' and rp.permission='app.bizhub.write'`);
await db.exec(sql);
const preset=async code=>(await db.query(`select array_agg(rp.permission order by rp.permission) p from portal_private.role_permissions rp join portal_private.roles r on r.id=rp.role_id where r.code=$1`,[code])).rows[0].p||[];
assert.ok((await preset('dept_sales')).includes('app.bizhub.finance'));
assert.ok(!(await preset('dept_support')).includes('app.bizhub.finance'));
assert.ok(!(await preset('dept_dev')).includes('app.bizhub.write'),'admin removal must survive a re-run');
assert.ok((await preset('dept_exec')).includes('app.bizhub.finance'));
assert.deepEqual(await preset('system_admin'),['app.bizhub.finance','app.bizhub.read','app.bizhub.write']);
assert.deepEqual(await preset('member'),[],'existing member role is not widened');

const [sales,support,viewer,outsider,disabled]=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555'];
const grants={[sales]:['read','write','finance'],[support]:['read','write'],[viewer]:['read'],[outsider]:[],[disabled]:['read','write']};
for(const [i,[id,codes]] of Object.entries(grants).entries()){await db.query('insert into portal_private.profiles values($1,$2,$3)',[id,'User '+i,id!==disabled]);for(const c of codes)await db.query('insert into portal_private.test_perms values($1,$2)',[id,'app.bizhub.'+c]);}
async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
const one=async(q,args)=>(await db.query(q,args)).rows[0].x;
const save=(id,kind,data,finance,expected)=>one('select public.portal_bizhub_save($1,$2,$3::jsonb,$4::jsonb,$5) x',[id,kind,JSON.stringify(data),finance===null?null:JSON.stringify(finance),expected]);
const list=()=>one('select public.portal_bizhub_list() x');
const code=async p=>{try{await p}catch(e){return e.code}return 'none'};

// Direct table access is blocked for browsers.
await as(sales);assert.equal(await code(db.query('select * from portal_private.bizhub_records')),'42501');

// Context reflects permissions and lists assignable enabled users only.
let ctx=await one('select public.portal_bizhub_context() x');assert.equal(ctx.canWrite,true);assert.equal(ctx.canFinance,true);
assert.deepEqual(ctx.users.map(u=>u.id).sort(),[sales,support,viewer].sort());
await as(outsider);assert.equal(await code(one('select public.portal_bizhub_context() x')),'42501');
await as(disabled);assert.equal(await code(list()),'42501');

// Create with finance by sales.
await as(sales);
const cust='aaaaaaaa-0000-4000-8000-000000000001',opp='aaaaaaaa-0000-4000-8000-000000000002';
let c1=await save(cust,'customer',{name:'교보증권'},null,null);assert.equal(c1.revision,1);
let o1=await save(opp,'opportunity',{title:'ITAM PoC',customerId:cust,stage:'제안'},{amount:120000000},null);assert.equal(o1.finance.amount,120000000);
assert.equal(await code(save(opp,'opportunity',{title:'dup'},null,null)),'23505');
assert.equal(await code(save('aaaaaaaa-0000-4000-8000-0000000000ff','unknown',{},null,null)),'22023');

// Support sees no finance and cannot overwrite it.
await as(support);
let seen=(await list()).find(r=>r.id===opp);assert.deepEqual(seen.finance,{});assert.equal(seen.data.title,'ITAM PoC');
let o2=await save(opp,'opportunity',{title:'ITAM PoC',customerId:cust,stage:'입찰'},{amount:1},1);assert.equal(o2.revision,2);assert.deepEqual(o2.finance,{});
await as(sales);assert.equal((await list()).find(r=>r.id===opp).finance.amount,120000000,'finance kept when non-finance user saves');
assert.equal(await code(save('aaaaaaaa-0000-4000-8000-000000000003','goal',{year:2026},{amount:1},null)),'none');
await as(support);assert.equal(await code(save('aaaaaaaa-0000-4000-8000-000000000004','goal',{year:2027},{amount:1},null)),'42501');

// Stale revision conflicts; read-only user cannot write.
await as(sales);assert.equal(await code(save(opp,'opportunity',{title:'x',stage:'수주'},{amount:5},1)),'PT409');
assert.equal(await code(save(opp,'customer',{name:'x'},null,2)),'PT409','kind cannot change');
await as(viewer);assert.equal(await code(save('aaaaaaaa-0000-4000-8000-000000000005','customer',{name:'v'},null,null)),'42501');
assert.equal(await code(one('select public.portal_bizhub_delete($1,$2) x',[cust,1])),'42501');

// Soft delete with CAS.
await as(support);assert.equal(await code(one('select public.portal_bizhub_delete($1,$2) x',[cust,9])),'PT409');
assert.equal(await one('select public.portal_bizhub_delete($1,$2) x',[cust,1]),true);
assert.ok(!(await list()).some(r=>r.id===cust));
assert.equal(await code(save(cust,'customer',{name:'again'},null,2)),'PT409','deleted record cannot be edited');

// Events: stage transitions recorded with actor; period validation.
const ev=await one("select public.portal_bizhub_events(now()-interval '1 day',now()+interval '1 day') x");
const stage=ev.find(e=>e.recordId===opp&&e.action==='update');assert.equal(stage.summary.from,'제안');assert.equal(stage.summary.to,'입찰');assert.equal(stage.actorId,support);
assert.ok(ev.some(e=>e.recordId===cust&&e.action==='delete'));
assert.equal(await code(one("select public.portal_bizhub_events(now(),now()-interval '1 day') x")),'22023');
assert.equal(await code(one("select public.portal_bizhub_events(now()-interval '200 days',now()) x")),'22023');
console.log('bizhub SQL contracts passed');
