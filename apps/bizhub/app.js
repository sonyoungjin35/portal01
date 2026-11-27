/* 영업·지원 허브: 고객사·영업기회·설치계약·기술지원·개발요청·경영 대시보드·주간보고.
   Team data uses the portal's Supabase RPC (PortalBizhubAPI). Without a configured server the
   app keeps data only in this browser (체험 모드) and says so on screen. */
(() => {
'use strict';
const $=s=>document.querySelector(s);
const el=(tag,attrs={},...kids)=>{const n=document.createElement(tag);for(const [k,v]of Object.entries(attrs||{})){if(v==null||v===false)continue;if(k==='class')n.className=v;else if(k==='text')n.textContent=v;else if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(k==='dataset')Object.assign(n.dataset,v);else n.setAttribute(k,v===true?'':v)}for(const kid of kids.flat()){if(kid==null||kid===false)continue;n.append(kid instanceof Node?kid:document.createTextNode(String(kid)))}return n};

// ---------- 기준 데이터 ----------
const PRODUCTS=['BigFix','UCMDB','Instana','OpenText','iVu Center for ITAM','Tivoli','기타'];
const STAGES=['발굴','제안','입찰','수주','실주'];
const OPEN_STAGES=['발굴','제안','입찰'];
const STAGE_PROB={발굴:10,제안:30,입찰:50,수주:100,실주:0};
const TICKET_STATUS=['접수','처리중','개발이관','완료'];
const PRIORITY=['긴급','높음','보통','낮음'];
const DEV_STATUS=['대기','진행','검토','완료'];
const INDUSTRY=['공공','금융','제조','통신','유통','IT서비스','기타'];
const KIND_LABEL={customer:'고객사',opportunity:'영업기회',contract:'설치·계약',ticket:'기술지원',devrequest:'개발요청',goal:'매출 목표'};
const FIELDS={
 customer:[
  {key:'name',label:'고객사명',type:'text',required:true},
  {key:'industry',label:'업종',type:'select',options:INDUSTRY},
  {key:'owner',label:'영업 담당',type:'user'},
  {key:'contactName',label:'고객 담당자',type:'text'},
  {key:'contactPhone',label:'연락처',type:'text'},
  {key:'contactEmail',label:'이메일',type:'email'},
  {key:'memo',label:'메모',type:'textarea',wide:true}],
 opportunity:[
  {key:'title',label:'건명',type:'text',required:true,wide:true},
  {key:'customerId',label:'고객사',type:'customer',required:true},
  {key:'product',label:'제품',type:'product'},
  {key:'stage',label:'단계',type:'select',options:STAGES,required:true,default:'발굴'},
  {key:'probability',label:'확도(%)',type:'percent',default:10},
  {key:'amount',label:'예상 금액(원)',type:'money',finance:true},
  {key:'expectedMonth',label:'예상 수주월',type:'month'},
  {key:'owner',label:'영업 담당',type:'user',default:'me'},
  {key:'nextAction',label:'다음 할 일',type:'text',wide:true},
  {key:'nextActionDate',label:'다음 할 일 날짜',type:'date'},
  {key:'closedDate',label:'수주·실주일',type:'date'},
  {key:'lostReason',label:'실주 사유',type:'text'},
  {key:'memo',label:'메모',type:'textarea',wide:true}],
 contract:[
  {key:'customerId',label:'고객사',type:'customer',required:true},
  {key:'product',label:'제품',type:'product',required:true},
  {key:'version',label:'버전',type:'text'},
  {key:'licenseQty',label:'라이선스 수량',type:'number'},
  {key:'maintStart',label:'유지보수 시작',type:'date'},
  {key:'maintEnd',label:'유지보수 종료',type:'date',required:true},
  {key:'amount',label:'연 유지보수 금액(원)',type:'money',finance:true},
  {key:'engineer',label:'담당 엔지니어',type:'user'},
  {key:'owner',label:'영업 담당',type:'user'},
  {key:'memo',label:'설치 환경·메모',type:'textarea',wide:true}],
 ticket:[
  {key:'title',label:'제목',type:'text',required:true,wide:true},
  {key:'customerId',label:'고객사',type:'customer',required:true},
  {key:'product',label:'제품',type:'product'},
  {key:'priority',label:'우선순위',type:'select',options:PRIORITY,default:'보통'},
  {key:'status',label:'상태',type:'select',options:TICKET_STATUS,default:'접수',required:true},
  {key:'assignee',label:'담당자',type:'user',default:'me'},
  {key:'receivedDate',label:'접수일',type:'date',default:'today'},
  {key:'dueDate',label:'처리 기한',type:'date'},
  {key:'doneDate',label:'완료일',type:'date'},
  {key:'detail',label:'요청 내용',type:'textarea',wide:true},
  {key:'resolution',label:'처리 내용',type:'textarea',wide:true}],
 devrequest:[
  {key:'title',label:'제목',type:'text',required:true,wide:true},
  {key:'customerId',label:'관련 고객사',type:'customer'},
  {key:'product',label:'제품',type:'product'},
  {key:'status',label:'상태',type:'select',options:DEV_STATUS,default:'대기',required:true},
  {key:'developer',label:'담당 개발자',type:'user'},
  {key:'dueDate',label:'목표일',type:'date'},
  {key:'issueUrl',label:'이슈·저장소 링크',type:'url',wide:true},
  {key:'detail',label:'요청 내용',type:'textarea',wide:true}],
 goal:[
  {key:'year',label:'연도',type:'number',required:true},
  {key:'amount',label:'연 매출 목표(원)',type:'money',finance:true,required:true}]
};

// ---------- 날짜·숫자 ----------
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>ymd(new Date());
const parseDay=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return null;const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const daysUntil=s=>{const d=parseDay(s);if(!d)return null;const t=parseDay(today());return Math.round((d-t)/86400000)};
const mondayOf=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());const w=(x.getDay()+6)%7;return addDays(x,-w)};
const shortDate=s=>{const d=parseDay(s);return d?pad(d.getMonth()+1)+'/'+pad(d.getDate()):''};
const won=v=>Number.isFinite(+v)&&v!==''&&v!=null?Math.round(+v).toLocaleString('ko-KR')+'원':'';
const eok=v=>{v=+v||0;if(Math.abs(v)>=1e8)return (v/1e8).toFixed(v%1e8===0?0:1)+'억';if(Math.abs(v)>=1e4)return Math.round(v/1e4).toLocaleString('ko-KR')+'만';return v.toLocaleString('ko-KR')};

// ---------- 저장소 ----------
function cloudApi(){try{if(parent!==window&&parent.location.origin===location.origin&&parent.__portalAuthenticated===true&&parent.PortalAccess?.configured&&parent.PortalBizhubAPI)return parent.PortalBizhubAPI}catch{}return null}
const LOCAL_KEY='bizhub-local-v1';
const localStore={
 mode:'local',
 read(){try{const v=JSON.parse(localStorage.getItem(LOCAL_KEY)||'null');if(v&&Array.isArray(v.records)&&Array.isArray(v.events))return v}catch{}return {records:[],events:[]}},
 write(v){localStorage.setItem(LOCAL_KEY,JSON.stringify(v))},
 async context(){return {userId:'local',canWrite:true,canFinance:true,users:[{id:'local',name:'나 (이 브라우저)'}]}},
 async list(){return this.read().records.filter(r=>!r.deleted)},
 async save(rec){
  const db=this.read(),now=new Date().toISOString(),i=db.records.findIndex(r=>r.id===rec.id),state=rec.data.stage||rec.data.status||'';
  if(rec.revision==null){if(i>=0)throw Object.assign(Error('같은 항목이 이미 있습니다.'),{code:'23505'});
   const out={id:rec.id,kind:rec.kind,data:rec.data,finance:rec.finance||{},revision:1,createdBy:'local',createdAt:now,updatedBy:'local',updatedAt:now};db.records.push(out);
   db.events.push({recordId:out.id,kind:out.kind,action:'create',actorId:'local',summary:{title:rec.data.title||rec.data.name||'',customerId:rec.data.customerId||null,to:state},at:now});this.write(db);return out}
  const old=db.records[i];if(!old||old.deleted||old.revision!==rec.revision||old.kind!==rec.kind)throw Object.assign(Error('다른 창에서 먼저 고쳤습니다. 새로고침해 주세요.'),{code:'PT409',conflict:true});
  const out={...old,data:rec.data,finance:rec.finance||{},revision:old.revision+1,updatedBy:'local',updatedAt:now};db.records[i]=out;
  db.events.push({recordId:out.id,kind:out.kind,action:'update',actorId:'local',summary:{title:rec.data.title||rec.data.name||'',customerId:rec.data.customerId||null,from:old.data.stage||old.data.status||'',to:state},at:now});this.write(db);return out},
 async remove(id,revision){const db=this.read(),r=db.records.find(x=>x.id===id);if(!r||r.deleted||r.revision!==revision)throw Object.assign(Error('다른 창에서 먼저 고쳤습니다.'),{code:'PT409',conflict:true});r.deleted=true;r.revision++;db.events.push({recordId:id,kind:r.kind,action:'delete',actorId:'local',summary:{title:r.data.title||r.data.name||'',customerId:r.data.customerId||null},at:new Date().toISOString()});this.write(db);return true},
 async events(from,to){const a=+new Date(from),b=+new Date(to);return this.read().events.filter(e=>{const t=+new Date(e.at);return t>=a&&t<b}).reverse()}
};
function portalConfigured(){try{return parent!==window&&parent.location.origin===location.origin&&!!parent.PortalAccess?.configured}catch{return false}}
function makeStore(){const api=cloudApi();if(!api){if(portalConfigured())throw Error('팀 저장소 연결 모듈을 불러오지 못했습니다. 포털을 새로고침(Ctrl+F5)한 뒤 다시 열어 주세요. 이 상태에서는 입력하지 않습니다.');return localStore}return {mode:'cloud',context:()=>api.context(),list:()=>api.list(),save:r=>api.save(r),remove:(i,v)=>api.remove(i,v),events:(a,b)=>api.events(a,b)}}

// ---------- 상태 ----------
const S={store:null,ctx:null,records:[],byId:new Map(),loadedAt:null,view:'home',filters:{},oppMode:'board',mineOnly:true,dashYear:new Date().getFullYear(),weekly:{day:today(),person:'me'}};
const canWrite=()=>!!S.ctx?.canWrite,canFinance=()=>!!S.ctx?.canFinance,me=()=>S.ctx?.userId;
const of=kind=>S.records.filter(r=>r.kind===kind);
const userName=id=>{if(!id)return '';const u=S.ctx?.users?.find(u=>u.id===id);return u?u.name:'(사용자 없음)'};
const customerName=id=>{const c=S.byId.get(id);return c&&c.kind==='customer'?c.data.name:id?'(삭제된 고객사)':''};
const amount=r=>+(r.finance?.amount)||0;
const titleOf=r=>r.kind==='customer'?r.data.name:r.kind==='contract'?customerName(r.data.customerId)+' · '+(r.data.product||''):r.kind==='goal'?r.data.year+'년 목표':r.data.title||'';
const mineFor=r=>({opportunity:[r.data.owner],customer:[r.data.owner],contract:[r.data.engineer,r.data.owner],ticket:[r.data.assignee],devrequest:[r.data.developer]}[r.kind]||[]);
const isMine=r=>mineFor(r).includes(me());
function setRecords(list){S.records=list;S.byId=new Map(list.map(r=>[r.id,r]));S.loadedAt=new Date()}

function showError(message){const box=$('#bh-error');box.textContent=message||'';box.hidden=!message}
function paintMode(){
 const mode=$('#bh-mode');if(!S.store){mode.className='bh-mode local';mode.textContent='저장소 연결 안 됨';mode.title='';return}
 mode.className='bh-mode '+(S.store?.mode==='cloud'?'cloud':'local');
 mode.textContent=S.store?.mode==='cloud'?'팀 공유 저장 · '+(S.loadedAt?S.loadedAt.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})+' 기준':'')+(canWrite()?'':' · 조회 전용')+(canFinance()?'':' · 금액 비공개'):'이 브라우저에만 저장(체험 모드)';
 mode.title=S.store?.mode==='cloud'?'같은 권한을 가진 팀원과 함께 보는 서버 저장입니다.':'포털 서버가 연결되지 않아 이 PC 브라우저에만 저장됩니다. 다른 사람과 공유되지 않습니다.';
}
async function load(){
 try{S.store=S.store||makeStore();if(!S.ctx)S.ctx=await S.store.context();setRecords(await S.store.list());showError('')}
 catch(e){showError(e.message||'불러오지 못했습니다.')}
 paintMode();render();publishSummary();
}

// ---------- 공통 화면 조각 ----------
function pageHead(title,desc,...tools){return el('div',{class:'bh-page-head'},el('div',{},el('h1',{text:title}),desc?el('p',{text:desc}):null),el('div',{class:'bh-tools'},...tools))}
function newButton(kind,label,preset){return canWrite()?el('button',{type:'button',class:'bh-button primary',onclick:()=>openEditor(kind,null,preset)},label||'+ 새 '+KIND_LABEL[kind]):null}
function badge(text,tone){return el('span',{class:'bh-badge '+(tone||''),text})}
const TONE={발굴:'gray',제안:'blue',입찰:'violet',수주:'green',실주:'red',접수:'blue',처리중:'violet',개발이관:'orange',완료:'green',대기:'gray',진행:'blue',검토:'violet',긴급:'red',높음:'orange',보통:'gray',낮음:'gray'};
function dueBadge(dateStr,done){if(!dateStr||done)return null;const n=daysUntil(dateStr);if(n==null)return null;if(n<0)return badge(-n+'일 지남','red');if(n<=7)return badge('D-'+n,'orange');return null}
function expiryBadge(c){const n=daysUntil(c.data.maintEnd);if(n==null)return null;if(n<0)return badge('만료 '+(-n)+'일 지남','red');if(n<=30)return badge('D-'+n,'red');if(n<=60)return badge('D-'+n,'orange');if(n<=90)return badge('D-'+n,'yellow');return badge('정상','green')}
function mineToggle(){const id='bh-mine-'+S.view;return el('label',{class:'bh-check',for:id},el('input',{type:'checkbox',id,checked:S.mineOnly,onchange:e=>{S.mineOnly=e.target.checked;render()}}),'내 담당만')}
function searchBox(key,placeholder){const input=el('input',{type:'search',class:'bh-input',placeholder:placeholder||'검색','aria-label':placeholder||'검색',value:S.filters[key]||''});input.addEventListener('input',()=>{S.filters[key]=input.value;renderListBody()});return input}
function selectFilter(key,label,options){const s=el('select',{class:'bh-input','aria-label':label},el('option',{value:'',text:label+' 전체'}),...options.map(o=>el('option',{value:o,text:o,selected:S.filters[key]===o})));s.addEventListener('change',()=>{S.filters[key]=s.value;renderListBody()});return s}
function csvButton(name,columns,rows){return el('button',{type:'button',class:'bh-button ghost',onclick:()=>downloadCsv(name,columns,rows())},'CSV 내보내기')}
function downloadCsv(name,columns,rows){
 const cell=v=>{let s=v==null?'':String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
 const text='﻿'+[columns.map(c=>cell(c.label)),...rows.map(r=>columns.map(c=>cell(c.csv?c.csv(r):textOf(c.get(r)))))].map(r=>r.join(',')).join('\r\n');
 const a=el('a',{href:URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),download:name+'_'+today()+'.csv'});document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
const textOf=v=>v instanceof Node?v.textContent:v;
function table(columns,rows,emptyText){
 if(!rows.length)return el('div',{class:'bh-empty'},emptyText||'항목이 없습니다.');
 return el('div',{class:'bh-table-wrap'},el('table',{class:'bh-table'},
  el('thead',{},el('tr',{},...columns.map(c=>el('th',{scope:'col',class:c.num?'num':null,text:c.label})))),
  el('tbody',{},...rows.map(r=>{const tr=el('tr',{tabindex:'0','aria-label':titleOf(r)+' 열기'},...columns.map(c=>el('td',{class:c.num?'num':null,'data-label':c.label},c.get(r)??'')));
   const open=()=>openEditor(r.kind,r);tr.addEventListener('click',e=>{if(e.target.closest('a'))return;open()});tr.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();open()}});return tr}))));
}
function matches(r,q){if(!q)return true;q=q.toLowerCase();return [titleOf(r),customerName(r.data.customerId),r.data.product,r.data.memo,r.data.detail,r.data.contactName,r.data.nextAction].some(v=>String(v||'').toLowerCase().includes(q))}

// ---------- 목록 화면 ----------
let listBody=null,listRender=null;
function listView(title,desc,kind,tools,build){S.listKind=kind;listBody=el('div',{class:'bh-list-body'});listRender=()=>{listBody.replaceChildren(build())};listRender();return [pageHead(title,desc,...tools.filter(Boolean)),listBody]}
function renderListBody(){listRender?.()}
const COL={
 customer:{label:'고객사',get:r=>customerName(r.data.customerId)},
 product:{label:'제품',get:r=>r.data.product||''},
 money:{label:'금액',num:true,get:r=>won(amount(r)),csv:r=>amount(r)||'',finance:true}
};
const withFinance=cols=>cols.filter(c=>!c.finance||canFinance());

function customersView(){
 const cols=withFinance([{label:'고객사명',get:r=>r.data.name},{label:'업종',get:r=>r.data.industry||''},{label:'영업 담당',get:r=>userName(r.data.owner)},{label:'고객 담당자',get:r=>[r.data.contactName,r.data.contactPhone].filter(Boolean).join(' · ')},
  {label:'진행 영업',num:true,get:r=>of('opportunity').filter(o=>o.data.customerId===r.id&&OPEN_STAGES.includes(o.data.stage)).length},
  {label:'계약',num:true,get:r=>of('contract').filter(c=>c.data.customerId===r.id).length},
  {label:'미처리 지원',num:true,get:r=>of('ticket').filter(t=>t.data.customerId===r.id&&t.data.status!=='완료').length}]);
 const rows=()=>of('customer').filter(r=>matches(r,S.filters.customerQ)&&(!S.filters.industry||r.data.industry===S.filters.industry)).sort((a,b)=>a.data.name.localeCompare(b.data.name,'ko'));
 return listView('고객사','고객사를 누르면 관련 영업기회·계약·지원 이력을 함께 봅니다.','customer',[searchBox('customerQ','고객사·담당자 검색'),selectFilter('industry','업종',INDUSTRY),importButton('customer'),csvButton('고객사',cols,rows),newButton('customer')],()=>table(cols,rows(),'등록된 고객사가 없습니다. 오른쪽 위 "+ 새 고객사"로 시작하세요.'));
}
function opportunitiesView(){
 const cols=withFinance([{label:'건명',get:r=>r.data.title},COL.customer,COL.product,{label:'단계',get:r=>badge(r.data.stage,TONE[r.data.stage]),csv:r=>r.data.stage},COL.money,{label:'확도',num:true,get:r=>(r.data.probability??'')+'%',csv:r=>r.data.probability??''},{label:'예상 수주월',get:r=>r.data.expectedMonth||''},{label:'담당',get:r=>userName(r.data.owner)},{label:'다음 할 일',get:r=>el('span',{},[r.data.nextAction,shortDate(r.data.nextActionDate)].filter(Boolean).join(' · ')+' ',dueBadge(r.data.nextActionDate,!OPEN_STAGES.includes(r.data.stage))),csv:r=>[r.data.nextAction,r.data.nextActionDate].filter(Boolean).join(' ')}]);
 const rows=()=>of('opportunity').filter(r=>matches(r,S.filters.oppQ)&&(!S.filters.stage||r.data.stage===S.filters.stage)&&(!S.mineOnly||isMine(r))).sort((a,b)=>String(a.data.expectedMonth||'9999').localeCompare(String(b.data.expectedMonth||'9999')));
 const modeBtn=el('div',{class:'bh-segment',role:'group','aria-label':'보기 방식'},...[['board','단계별 보드'],['table','표']].map(([m,t])=>el('button',{type:'button','aria-pressed':String(S.oppMode===m),onclick:()=>{S.oppMode=m;render()}},t)));
 return listView('영업기회','단계: 발굴 → 제안 → 입찰 → 수주/실주. 수주하면 설치·계약 등록과 Project Management 등록 내용 복사를 바로 할 수 있습니다.','opportunity',[modeBtn,mineToggle(),searchBox('oppQ','건명·고객사 검색'),S.oppMode==='table'?selectFilter('stage','단계',STAGES):null,importButton('opportunity'),csvButton('영업기회',cols,rows),newButton('opportunity')],
  ()=>S.oppMode==='table'?table(cols,rows(),'영업기회가 없습니다.'):board(rows()));
}
function board(rows){
 return el('div',{class:'bh-board'},...STAGES.map(stage=>{const items=rows.filter(r=>r.data.stage===stage),sum=items.reduce((s,r)=>s+amount(r),0);
  return el('section',{class:'bh-column','aria-label':stage+' '+items.length+'건'},el('header',{},badge(stage,TONE[stage]),el('span',{class:'bh-count',text:items.length+'건'+(canFinance()&&sum?' · '+eok(sum):'')})),
   ...items.map(r=>el('button',{type:'button',class:'bh-card',onclick:()=>openEditor('opportunity',r)},el('strong',{text:r.data.title}),el('span',{class:'bh-sub',text:customerName(r.data.customerId)+(r.data.product?' · '+r.data.product:'')}),
    el('span',{class:'bh-card-meta'},canFinance()&&amount(r)?el('b',{text:eok(amount(r))}):null,r.data.expectedMonth?el('span',{text:r.data.expectedMonth}):null,el('span',{text:userName(r.data.owner)})),
    r.data.nextAction&&OPEN_STAGES.includes(stage)?el('span',{class:'bh-next'},'▸ '+r.data.nextAction+(r.data.nextActionDate?' ('+shortDate(r.data.nextActionDate)+')':'')+' ',dueBadge(r.data.nextActionDate)):null)),
   items.length?null:el('p',{class:'bh-column-empty',text:'없음'}))}));
}
function contractsView(){
 const cols=withFinance([COL.customer,COL.product,{label:'버전',get:r=>r.data.version||''},{label:'라이선스',num:true,get:r=>r.data.licenseQty??''},{label:'유지보수 기간',get:r=>[r.data.maintStart,r.data.maintEnd].filter(Boolean).join(' ~ ')},{label:'만료',get:r=>expiryBadge(r),csv:r=>daysUntil(r.data.maintEnd)??''},COL.money,{label:'엔지니어',get:r=>userName(r.data.engineer)},{label:'영업',get:r=>userName(r.data.owner)}]);
 const rows=()=>of('contract').filter(r=>matches(r,S.filters.conQ)&&(!S.mineOnly||isMine(r))&&(!S.filters.expiry||(daysUntil(r.data.maintEnd)??9999)<=+S.filters.expiry)).sort((a,b)=>String(a.data.maintEnd).localeCompare(String(b.data.maintEnd)));
 const exp=el('select',{class:'bh-input','aria-label':'만료 기간'},...[['','만료 전체'],['30','30일 이내'],['60','60일 이내'],['90','90일 이내']].map(([v,t])=>el('option',{value:v,text:t,selected:(S.filters.expiry||'')===v})));exp.addEventListener('change',()=>{S.filters.expiry=exp.value;renderListBody()});
 return listView('설치·계약','고객사별 설치 제품·버전·라이선스와 유지보수 기간. 만료 90일 전부터 알림·할 일에 표시됩니다.','contract',[mineToggle(),searchBox('conQ','고객사·제품 검색'),exp,importButton('contract'),csvButton('설치계약',cols,rows),newButton('contract')],()=>table(cols,rows(),'등록된 설치·계약이 없습니다.'));
}
function ticketsView(){
 const cols=[{label:'제목',get:r=>r.data.title},COL.customer,COL.product,{label:'우선순위',get:r=>badge(r.data.priority||'보통',TONE[r.data.priority]),csv:r=>r.data.priority},{label:'상태',get:r=>badge(r.data.status,TONE[r.data.status]),csv:r=>r.data.status},{label:'담당',get:r=>userName(r.data.assignee)},{label:'접수일',get:r=>r.data.receivedDate||''},{label:'기한',get:r=>el('span',{},(r.data.dueDate||'')+' ',dueBadge(r.data.dueDate,r.data.status==='완료')),csv:r=>r.data.dueDate||''},{label:'개발 연계',get:r=>{const d=of('devrequest').find(d=>d.data.ticketId===r.id);return d?badge('개발 '+d.data.status,TONE[d.data.status]):''},csv:r=>of('devrequest').find(d=>d.data.ticketId===r.id)?.data.status||''}];
 const rank=r=>(r.data.status==='완료'?10:0)+PRIORITY.indexOf(r.data.priority||'보통');
 const rows=()=>of('ticket').filter(r=>matches(r,S.filters.tQ)&&(S.filters.tStatus==='all'||(S.filters.tStatus?r.data.status===S.filters.tStatus:r.data.status!=='완료'))&&(!S.mineOnly||isMine(r))).sort((a,b)=>rank(a)-rank(b)||String(a.data.dueDate||'9').localeCompare(String(b.data.dueDate||'9')));
 const st=el('select',{class:'bh-input','aria-label':'상태'},el('option',{value:'',text:'미완료'}),el('option',{value:'all',text:'전체',selected:S.filters.tStatus==='all'}),...TICKET_STATUS.map(s=>el('option',{value:s,text:s,selected:S.filters.tStatus===s})));st.addEventListener('change',()=>{S.filters.tStatus=st.value;renderListBody()});
 return listView('기술지원 요청','고객 요청 접수 → 처리 → 완료. 제품 수정이 필요하면 "개발 이관"으로 개발 요청을 만듭니다.','ticket',[mineToggle(),searchBox('tQ','제목·고객사 검색'),st,csvButton('기술지원',cols,rows),newButton('ticket')],()=>table(cols,rows(),'처리할 기술지원 요청이 없습니다.'));
}
function devView(){
 const cols=[{label:'제목',get:r=>r.data.title},COL.customer,COL.product,{label:'상태',get:r=>badge(r.data.status,TONE[r.data.status]),csv:r=>r.data.status},{label:'개발자',get:r=>userName(r.data.developer)},{label:'목표일',get:r=>el('span',{},(r.data.dueDate||'')+' ',dueBadge(r.data.dueDate,r.data.status==='완료')),csv:r=>r.data.dueDate||''},{label:'출처',get:r=>{const t=S.byId.get(r.data.ticketId);return t?'지원: '+t.data.title:''}},{label:'링크',get:r=>safeLink(r.data.issueUrl),csv:r=>r.data.issueUrl||''}];
 const rows=()=>of('devrequest').filter(r=>matches(r,S.filters.dQ)&&(!S.filters.dStatus||r.data.status===S.filters.dStatus)&&(!S.mineOnly||isMine(r))).sort((a,b)=>DEV_STATUS.indexOf(a.data.status)-DEV_STATUS.indexOf(b.data.status));
 return listView('개발 요청','기술지원에서 넘어온 제품 수정·기능 요청. GitHub 이슈 주소를 연결해 둘 수 있습니다.','devrequest',[mineToggle(),searchBox('dQ','제목 검색'),selectFilter('dStatus','상태',DEV_STATUS),csvButton('개발요청',cols,rows),newButton('devrequest')],()=>table(cols,rows(),'개발 요청이 없습니다.'));
}
function safeLink(url){try{const u=new URL(url);if(u.protocol==='https:'||u.protocol==='http:')return el('a',{href:u.href,target:'_blank',rel:'noopener noreferrer',text:u.hostname})}catch{}return ''}

// ---------- 알림·할 일 ----------
function alerts(mineOnly){
 const pick=r=>!mineOnly||isMine(r),out=[];
 for(const c of of('contract').filter(pick)){const n=daysUntil(c.data.maintEnd);if(n!=null&&n<=90&&n>=-60)out.push({level:n<0||n<=30?'high':n<=60?'mid':'low',sort:n,kind:'contract',rec:c,text:customerName(c.data.customerId)+' · '+(c.data.product||'')+' 유지보수 '+(n<0?'만료 '+(-n)+'일 지남':'만료 D-'+n),hint:'재계약 협의'})}
 for(const o of of('opportunity').filter(r=>pick(r)&&OPEN_STAGES.includes(r.data.stage))){const n=daysUntil(o.data.nextActionDate);if(n!=null&&n<=7)out.push({level:n<0?'high':n<=2?'mid':'low',sort:n,kind:'opportunity',rec:o,text:customerName(o.data.customerId)+' · '+o.data.title+': '+(o.data.nextAction||'다음 할 일')+(n<0?' ('+(-n)+'일 지남)':n===0?' (오늘)':' (D-'+n+')'),hint:o.data.stage});
  else if(n==null)out.push({level:'low',sort:99,kind:'opportunity',rec:o,text:customerName(o.data.customerId)+' · '+o.data.title+': 다음 할 일 날짜가 없습니다',hint:o.data.stage})}
 for(const t of of('ticket').filter(r=>pick(r)&&r.data.status!=='완료'&&r.data.status!=='개발이관')){const n=daysUntil(t.data.dueDate),urgent=['긴급','높음'].includes(t.data.priority);if(urgent||(n!=null&&n<=3)||!t.data.assignee)out.push({level:t.data.priority==='긴급'||(n!=null&&n<0)?'high':'mid',sort:n??0,kind:'ticket',rec:t,text:customerName(t.data.customerId)+' · '+t.data.title+(n!=null?(n<0?' (기한 '+(-n)+'일 지남)':' (D-'+n+')'):'')+(t.data.assignee?'':' · 담당자 없음'),hint:t.data.priority||'보통'})}
 for(const d of of('devrequest').filter(r=>pick(r)&&r.data.status!=='완료')){const n=daysUntil(d.data.dueDate);if(n!=null&&n<=3)out.push({level:n<0?'high':'mid',sort:n,kind:'devrequest',rec:d,text:d.data.title+(n<0?' (목표일 '+(-n)+'일 지남)':' (D-'+n+')'),hint:d.data.status})}
 const order={high:0,mid:1,low:2};return out.sort((a,b)=>order[a.level]-order[b.level]||a.sort-b.sort);
}
function homeView(){
 const list=alerts(S.mineOnly),openOpp=of('opportunity').filter(o=>OPEN_STAGES.includes(o.data.stage)&&(!S.mineOnly||isMine(o)));
 const expiring=of('contract').filter(c=>{const n=daysUntil(c.data.maintEnd);return n!=null&&n>=0&&n<=90&&(!S.mineOnly||isMine(c))});
 const openT=of('ticket').filter(t=>t.data.status!=='완료'&&(!S.mineOnly||isMine(t))),openD=of('devrequest').filter(d=>d.data.status!=='완료'&&(!S.mineOnly||isMine(d)));
 const tile=(label,value,sub,view)=>el('a',{class:'bh-tile',href:'#'+view},el('small',{text:label}),el('strong',{text:String(value)}),sub?el('span',{text:sub}):null);
 const first=!S.records.length;
 return [pageHead('알림·할 일',S.mineOnly?'내가 담당한 항목 기준입니다.':'팀 전체 기준입니다.',mineToggle()),
  first?el('div',{class:'bh-welcome'},el('strong',{text:'처음 사용하시나요?'}),el('p',{text:'① 고객사 등록 → ② 영업기회·설치계약 등록 → ③ 기술지원 요청 접수 순서로 시작하세요. 입력한 내용은 이 화면의 알림, 경영 대시보드, 주간보고 초안에 자동으로 모입니다.'}),newButton('customer','+ 첫 고객사 등록')):null,
  el('div',{class:'bh-tiles'},tile('진행 영업기회',openOpp.length+'건',canFinance()?eok(openOpp.reduce((s,o)=>s+amount(o),0))+'원':'','opportunities'),tile('90일 내 만료 계약',expiring.length+'건','재계약 영업 대상','contracts'),tile('미처리 기술지원',openT.length+'건',openT.filter(t=>t.data.priority==='긴급').length+'건 긴급','tickets'),tile('진행 개발 요청',openD.length+'건','','devrequests')),
  el('h2',{class:'bh-h2',text:'확인할 일 '+list.length+'건'}),
  list.length?el('ul',{class:'bh-alerts'},...list.map(a=>el('li',{class:'bh-alert '+a.level},el('button',{type:'button',onclick:()=>openEditor(a.kind,a.rec)},el('span',{class:'bh-alert-kind',text:KIND_LABEL[a.kind]}),el('span',{class:'bh-alert-text',text:a.text}),el('span',{class:'bh-alert-hint',text:a.hint}))))):el('div',{class:'bh-empty'},'지금 확인할 일이 없습니다.'),
  el('p',{class:'bh-note',text:'알림은 포털을 열었을 때 이 화면과 포털 홈 카드에 표시됩니다. 메일·Teams로 자동 발송하는 기능은 서버 설정이 필요해 아직 포함하지 않았습니다.'})];
}

// ---------- 경영 대시보드 ----------
function bars(rows,format){const max=Math.max(1,...rows.map(r=>r.value));return el('div',{class:'bh-bars'},...rows.map(r=>{const fill=el('span',{class:'bh-bar-fill'+(r.tone?' '+r.tone:'')});fill.style.width=Math.max(r.value?2:0,Math.round(r.value/max*100))+'%';return el('div',{class:'bh-bar-row'},el('span',{class:'bh-bar-label',text:r.label}),el('span',{class:'bh-bar-track'},fill),el('span',{class:'bh-bar-value',text:format(r.value,r)}))}))}
function dashboardView(){
 const y=S.dashYear,fin=canFinance(),val=r=>fin?amount(r):1,fmt=v=>fin?eok(v):v+'건';
 const opps=of('opportunity'),open=opps.filter(o=>OPEN_STAGES.includes(o.data.stage));
 const yearOf=o=>(o.data.closedDate||o.data.expectedMonth||'').slice(0,4);
 const won=opps.filter(o=>o.data.stage==='수주'&&yearOf(o)===String(y)),lost=opps.filter(o=>o.data.stage==='실주'&&yearOf(o)===String(y));
 const goal=of('goal').find(g=>+g.data.year===y),goalAmt=goal?amount(goal):0,wonAmt=won.reduce((s,o)=>s+amount(o),0);
 const weighted=open.reduce((s,o)=>s+amount(o)*(+o.data.probability||0)/100,0);
 const months=Array.from({length:12},(_,i)=>{const key=y+'-'+pad(i+1);const ws=opps.filter(o=>o.data.stage==='수주'&&(o.data.closedDate||o.data.expectedMonth||'').startsWith(key));const ex=open.filter(o=>o.data.expectedMonth===key);return {label:(i+1)+'월',value:fin?ws.reduce((s,o)=>s+amount(o),0)+ex.reduce((s,o)=>s+amount(o)*(+o.data.probability||0)/100,0):ws.length+ex.length,won:ws.length}});
 const group=(items,key,label)=>{const m=new Map();for(const o of items){const k=key(o)||'(미지정)';m.set(k,(m.get(k)||0)+val(o))}return [...m].map(([k,v])=>({label:label?label(k):k,value:v})).sort((a,b)=>b.value-a.value).slice(0,10)};
 const expiring=of('contract').filter(c=>{const n=daysUntil(c.data.maintEnd);return n!=null&&n>=0&&n<=90});
 const yearSel=el('select',{class:'bh-input','aria-label':'연도'},...[y-2,y-1,y,y+1].map(v=>el('option',{value:v,text:v+'년',selected:v===y})));yearSel.addEventListener('change',()=>{S.dashYear=+yearSel.value;render()});
 const kpi=(label,value,sub)=>el('div',{class:'bh-kpi'},el('small',{text:label}),el('strong',{text:value}),sub?el('span',{text:sub}):null);
 const rate=won.length+lost.length?Math.round(won.length/(won.length+lost.length)*100)+'%':'—';
 const goalBtn=fin&&canWrite()?el('button',{type:'button',class:'bh-button ghost',onclick:()=>openEditor('goal',goal||null,{year:y})},goal?'목표 수정':'목표 입력'):null;
 return [pageHead('경영 대시보드',fin?'금액은 영업기회의 예상 금액 기준입니다. 가중 금액 = 금액 × 확도.':'금액 권한이 없어 건수로 표시합니다.',yearSel,goalBtn),
  el('div',{class:'bh-kpis'},
   fin?kpi(y+'년 매출 목표',goalAmt?eok(goalAmt)+'원':'미입력',goalAmt?'달성률 '+Math.round(wonAmt/goalAmt*100)+'%':''):null,
   kpi(y+'년 수주',fin?eok(wonAmt)+'원':won.length+'건',won.length+'건 · 수주율 '+rate),
   kpi('진행 파이프라인',fin?eok(open.reduce((s,o)=>s+amount(o),0))+'원':open.length+'건',open.length+'건 진행 중'),
   fin?kpi('가중 파이프라인',eok(weighted)+'원','확도 반영 예상'):null,
   kpi('90일 내 만료 계약',expiring.length+'건',fin?eok(expiring.reduce((s,c)=>s+amount(c),0))+'원 재계약 대상':'재계약 대상')),
  goalAmt?el('div',{class:'bh-progress','aria-label':'목표 달성률'},(()=>{const f=el('span');f.style.width=Math.min(100,Math.round(wonAmt/goalAmt*100))+'%';return f})()):null,
  el('div',{class:'bh-grid'},
   el('section',{class:'bh-panel'},el('h2',{text:'단계별 파이프라인'}),bars(STAGES.map(s=>({label:s,value:opps.filter(o=>o.data.stage===s&&(OPEN_STAGES.includes(s)||yearOf(o)===String(y))).reduce((t,o)=>t+val(o),0),tone:s==='수주'?'green':s==='실주'?'red':''})),fmt)),
   el('section',{class:'bh-panel'},el('h2',{text:y+'년 월별 수주·예상'+(fin?'(가중)':'')}),bars(months,fmt)),
   el('section',{class:'bh-panel'},el('h2',{text:'담당자별 진행 파이프라인'}),bars(group(open,o=>o.data.owner,userName),fmt)),
   el('section',{class:'bh-panel'},el('h2',{text:'제품별 진행 파이프라인'}),bars(group(open,o=>o.data.product),fmt)),
   el('section',{class:'bh-panel'},el('h2',{text:'기술지원 현황'}),bars(TICKET_STATUS.map(s=>({label:s,value:of('ticket').filter(t=>t.data.status===s).length,tone:s==='완료'?'green':''})),v=>v+'건'),
    el('p',{class:'bh-note',text:'미완료 중 긴급 '+of('ticket').filter(t=>t.data.status!=='완료'&&t.data.priority==='긴급').length+'건, 기한 지남 '+of('ticket').filter(t=>t.data.status!=='완료'&&(daysUntil(t.data.dueDate)??0)<0).length+'건'})),
   el('section',{class:'bh-panel'},el('h2',{text:'개발 요청 현황'}),bars(DEV_STATUS.map(s=>({label:s,value:of('devrequest').filter(d=>d.data.status===s).length,tone:s==='완료'?'green':''})),v=>v+'건'))),
  el('p',{class:'bh-note',text:'수주 연도는 수주·실주일(없으면 예상 수주월) 기준입니다. 프로젝트 진척·지연은 Project Management에서 확인합니다.'})];
}

// ---------- 주간보고 초안 ----------
async function weeklyView(){
 const W=S.weekly,mon=mondayOf(parseDay(W.day)||new Date()),next=addDays(mon,7),nextEnd=addDays(mon,14);
 const person=W.person==='me'?me():W.person,who=r=>W.person==='all'||mineFor(r).includes(person);
 const day=el('input',{type:'date',class:'bh-input',value:ymd(mon),'aria-label':'보고 주(해당 주의 아무 날짜)'});day.addEventListener('change',()=>{W.day=day.value;render()});
 const ppl=el('select',{class:'bh-input','aria-label':'대상자'},el('option',{value:'me',text:'나',selected:W.person==='me'}),el('option',{value:'all',text:'팀 전체',selected:W.person==='all'}),...(S.ctx.users||[]).filter(u=>u.id!==me()).map(u=>el('option',{value:u.id,text:u.name,selected:W.person===u.id})));ppl.addEventListener('change',()=>{W.person=ppl.value;render()});
 const out=el('textarea',{class:'bh-report',rows:'18','aria-label':'주간보고 초안',readonly:true},'만드는 중…');
 const copy=el('button',{type:'button',class:'bh-button primary',onclick:async()=>{try{await navigator.clipboard.writeText(out.value);copy.textContent='✓ 복사했습니다'}catch{out.removeAttribute('readonly');out.select();copy.textContent='선택됨: Ctrl+C로 복사'}setTimeout(()=>copy.textContent='복사',1800)}},'복사');
 const view=[pageHead('주간보고 초안','이번 주 입력·변경 기록(금주 실적)과 다음 주 일정(차주 계획)을 모아 초안을 만듭니다. 비즈포탈에 붙여넣고 다듬으세요.',day,ppl,copy),
  el('p',{class:'bh-note',text:ymd(mon)+' ~ '+ymd(addDays(mon,6))+' 기준'}),out];
 (async()=>{
  let events=[];try{events=await S.store.events(mon,next)}catch(e){out.value='변경 기록을 불러오지 못했습니다: '+e.message;return}
  out.value=buildWeekly(events.filter(e=>W.person==='all'||e.actorId===person),who,next,nextEnd);
 })();
 return view;
}
function buildWeekly(events,who,next,nextEnd){
 const grouped=new Map();for(const e of [...events].sort((a,b)=>String(a.at).localeCompare(String(b.at)))){if(e.kind==='goal')continue;const g=grouped.get(e.recordId)||{kind:e.kind,first:e,last:e,actions:new Set()};g.last=e;g.actions.add(e.action);grouped.set(e.recordId,g)}
 const label={customer:'고객',opportunity:'영업',contract:'계약',ticket:'기술지원',devrequest:'개발'};
 const done=[];
 for(const [id,g] of grouped){
  const rec=S.byId.get(id),s=g.last.summary||{},cust=customerName(s.customerId||rec?.data?.customerId),title=(rec?titleOf(rec):s.title)||s.title||'';
  const name=g.kind==='customer'||g.kind==='contract'?title:[cust,title].filter(Boolean).join(' - ');
  const from=g.actions.has('create')?'':(g.first.summary?.from||''),to=s.to||'';
  let line;
  if(g.actions.has('delete'))line=name+' 삭제';
  else if(g.actions.has('create'))line=name+' 신규 등록'+(to?' ('+to+')':'');
  else if(from&&to&&from!==to)line=name+': '+from+' → '+to;
  else line=name+' 진행 내용 갱신'+(to?' ('+to+')':'');
  if(rec?.kind==='ticket'&&rec.data.status==='완료'&&rec.data.resolution)line+=' / 처리: '+rec.data.resolution.split('\n')[0].slice(0,60);
  if(rec?.kind==='opportunity'&&rec.data.nextAction&&OPEN_STAGES.includes(rec.data.stage))line+=' / 다음: '+rec.data.nextAction;
  done.push({order:['opportunity','customer','contract','ticket','devrequest'].indexOf(g.kind),text:'['+label[g.kind]+'] '+line});
 }
 done.sort((a,b)=>a.order-b.order);
 const inNext=s=>{const d=parseDay(s);return d&&d>=next&&d<nextEnd};
 const plan=[];
 for(const o of of('opportunity').filter(o=>who(o)&&OPEN_STAGES.includes(o.data.stage)&&(inNext(o.data.nextActionDate)||(o.data.nextActionDate&&parseDay(o.data.nextActionDate)<next))))plan.push('[영업] '+customerName(o.data.customerId)+' - '+o.data.title+': '+(o.data.nextAction||'후속 진행')+' ('+shortDate(o.data.nextActionDate)+')');
 for(const t of of('ticket').filter(t=>who(t)&&!['완료','개발이관'].includes(t.data.status)))plan.push('[기술지원] '+customerName(t.data.customerId)+' - '+t.data.title+' 처리'+(t.data.dueDate?' (기한 '+shortDate(t.data.dueDate)+')':''));
 for(const c of of('contract').filter(c=>{const d=parseDay(c.data.maintEnd);return who(c)&&d&&d>=next&&d<addDays(next,60)}))plan.push('[계약] '+customerName(c.data.customerId)+' - '+(c.data.product||'')+' 유지보수 만료 '+shortDate(c.data.maintEnd)+' → 재계약 협의');
 for(const d of of('devrequest').filter(d=>who(d)&&d.data.status!=='완료'&&(inNext(d.data.dueDate)||!d.data.dueDate||parseDay(d.data.dueDate)<next)))plan.push('[개발] '+d.data.title+' ('+d.data.status+(d.data.dueDate?', 목표 '+shortDate(d.data.dueDate):'')+')');
 return ['■ 금주 실적',...(done.length?done.map(x=>' - '+x.text):[' - (이번 주 입력·변경 기록 없음)']),'','■ 차주 계획',...(plan.length?plan.map(x=>' - '+x):[' - (예정된 일정 없음)'])].join('\n');
}

// ---------- 입력 창 ----------
const dialog=$('#bh-editor');let editing=null;
function control(f,value,disabled){
 const id='bh-f-'+f.key,common={id,name:f.key,class:'bh-input',disabled:disabled||null,required:f.required||null};
 let input;
 if(f.type==='textarea')input=el('textarea',{...common,rows:'3'},value||'');
 else if(f.type==='select')input=el('select',common,f.required?null:el('option',{value:'',text:'선택 안 함'}),...f.options.map(o=>el('option',{value:o,text:o,selected:value===o})));
 else if(f.type==='customer'){const list=of('customer').sort((a,b)=>a.data.name.localeCompare(b.data.name,'ko'));input=el('select',common,el('option',{value:'',text:list.length?'고객사 선택':'먼저 고객사를 등록하세요'}),...list.map(c=>el('option',{value:c.id,text:c.data.name,selected:value===c.id})))}
 else if(f.type==='user'){const users=S.ctx.users||[];input=el('select',common,el('option',{value:'',text:'지정 안 함'}),...users.map(u=>el('option',{value:u.id,text:u.name,selected:value===u.id})));if(value&&!users.some(u=>u.id===value))input.append(el('option',{value,text:'(권한 없는 사용자)',selected:true}))}
 else if(f.type==='product'){input=el('input',{...common,type:'text',list:'bh-products',value:value||'',autocomplete:'off'})}
 else{const type={money:'number',percent:'number',number:'number',date:'date',month:'month',email:'email',url:'url'}[f.type]||'text';input=el('input',{...common,type,value:value??'',inputmode:['money','percent','number'].includes(f.type)?'numeric':null,min:['money','percent','number'].includes(f.type)?'0':null,max:f.type==='percent'?'100':null,step:f.type==='money'?'1':null})}
 return el('div',{class:'bh-field'+(f.wide?' wide':'')},el('label',{for:id,text:f.label+(f.required?' *':'')}),input,f.type==='money'?el('small',{class:'bh-hint',id:id+'-hint',text:value?won(value):''}):null);
}
function openEditor(kind,rec,preset){
 editing={kind,rec,preset:rec?null:(preset||null)};const ro=!canWrite()||(kind==='goal'&&!canFinance());
 $('#bh-editor-title').textContent=(rec?'':'새 ')+KIND_LABEL[kind]+(rec?' · '+titleOf(rec):'');
 const box=$('#bh-editor-fields');box.replaceChildren(el('datalist',{id:'bh-products'},...PRODUCTS.map(p=>el('option',{value:p}))));
 for(const f of FIELDS[kind]){
  if(f.finance&&!canFinance())continue;
  let v=rec?(f.finance?rec.finance?.[f.key]:rec.data[f.key]):preset?.[f.key]??(f.default==='me'?me():f.default==='today'?today():f.default);
  box.append(control(f,v,ro));
 }
 const stage=box.querySelector('[name=stage]'),prob=box.querySelector('[name=probability]');
 stage?.addEventListener('change',()=>{if(prob)prob.value=STAGE_PROB[stage.value]??prob.value;const c=box.querySelector('[name=closedDate]');if(c&&!c.value&&['수주','실주'].includes(stage.value))c.value=today()});
 const status=box.querySelector('[name=status]'),doneDate=box.querySelector('[name=doneDate]');status?.addEventListener('change',()=>{if(doneDate&&!doneDate.value&&status.value==='완료')doneDate.value=today()});
 box.querySelectorAll('[type=number][name=amount]').forEach(i=>i.addEventListener('input',()=>{$('#'+i.id+'-hint').textContent=i.value?won(i.value):''}));
 $('#bh-editor-related').replaceChildren(...related(kind,rec));
 const extra=$('#bh-editor-extra');extra.replaceChildren(...extraActions(kind,rec,ro));
 const del=$('#bh-delete');del.dataset.armed='';del.textContent='삭제';del.hidden=!rec||ro;$('#bh-save').hidden=ro;
 $('#bh-editor-error').hidden=true;dialog.showModal();box.querySelector('input,select,textarea')?.focus();
}
function related(kind,rec){
 if(!rec||kind!=='customer')return [];
 const sec=(label,items,kindOf)=>items.length?el('div',{},el('h3',{text:label+' '+items.length+'건'}),el('ul',{},...items.map(r=>el('li',{},el('button',{type:'button',class:'bh-link',onclick:()=>{dialog.close();openEditor(kindOf,r)}},titleOf(r)+' · '+(r.data.stage||r.data.status||r.data.maintEnd||'')))))):null;
 return [el('h3',{class:'bh-related-title',text:'이 고객사의 이력'}),sec('영업기회',of('opportunity').filter(o=>o.data.customerId===rec.id),'opportunity'),sec('설치·계약',of('contract').filter(c=>c.data.customerId===rec.id),'contract'),sec('기술지원',of('ticket').filter(t=>t.data.customerId===rec.id),'ticket')].filter(Boolean);
}
function extraActions(kind,rec,ro){
 if(!rec)return [];const out=[];
 if(kind==='opportunity'&&rec.data.stage==='수주'){
  if(!ro)out.push(el('button',{type:'button',class:'bh-button ghost',onclick:()=>{dialog.close();openEditor('contract',null,{customerId:rec.data.customerId,product:rec.data.product,owner:rec.data.owner,opportunityId:rec.id,maintStart:today()})}},'설치·계약 등록'));
  out.push(el('button',{type:'button',class:'bh-button ghost',onclick:async e=>{const t=['사업명: '+rec.data.title,'발주기관: '+customerName(rec.data.customerId),'제품: '+(rec.data.product||''),'영업 담당: '+userName(rec.data.owner),'수주일: '+(rec.data.closedDate||'')].join('\n');try{await navigator.clipboard.writeText(t);e.target.textContent='✓ 복사됨'}catch{e.target.textContent='복사 실패'}}},'PM 등록 내용 복사'));
 }
 if(kind==='ticket'&&!ro&&rec.data.status!=='완료'&&!of('devrequest').some(d=>d.data.ticketId===rec.id))out.push(el('button',{type:'button',class:'bh-button ghost',onclick:()=>handoff(rec)},'개발 이관'));
 return out;
}
async function handoff(t){
 const err=$('#bh-editor-error');
 try{
  await S.store.save({id:crypto.randomUUID(),kind:'devrequest',data:{title:t.data.title,customerId:t.data.customerId,product:t.data.product,status:'대기',detail:(t.data.detail||'')+'\n\n(기술지원 요청에서 이관)',ticketId:t.id},finance:{},revision:null});
  await S.store.save({id:t.id,kind:'ticket',data:{...t.data,status:'개발이관'},finance:t.finance,revision:t.revision});
  dialog.close();await load();
 }catch(e){err.textContent=e.message;err.hidden=false;if(e.conflict)await load()}
}
function collect(kind,rec){
 const data=rec?{...rec.data}:{},finance=rec?{...rec.finance}:{},form=$('#bh-editor-form'),errors=[];
 if(!rec&&editing.preset)Object.assign(data,editing.preset);
 for(const f of FIELDS[kind]){
  if(f.finance&&!canFinance())continue;const input=form.elements[f.key];if(!input)continue;let v=input.value.trim();
  if(f.required&&!v)errors.push(f.label);
  if(['money','percent','number'].includes(f.type)){v=v===''?null:Number(v);if(v!=null&&(!Number.isFinite(v)||v<0))errors.push(f.label+'(숫자)');if(f.type==='percent'&&v>100)errors.push(f.label+'(0~100)')}
  if(f.type==='url'&&v&&!/^https?:\/\//i.test(v))errors.push(f.label+'(http로 시작)');
  if(v===''||v==null){delete (f.finance?finance:data)[f.key]}else (f.finance?finance:data)[f.key]=v;
 }
 if(kind==='contract'&&data.maintStart&&data.maintEnd&&data.maintStart>data.maintEnd)errors.push('유지보수 기간(시작 ≤ 종료)');
 if(kind==='goal'&&of('goal').some(g=>+g.data.year===+data.year&&g.id!==rec?.id))errors.push('같은 연도 목표가 이미 있습니다');
 return {data,finance,errors};
}
$('#bh-editor-form').addEventListener('submit',async e=>{
 e.preventDefault();const {kind,rec}=editing,err=$('#bh-editor-error'),{data,finance,errors}=collect(kind,rec);
 if(errors.length){err.textContent='확인해 주세요: '+errors.join(', ');err.hidden=false;return}
 const btn=$('#bh-save');btn.disabled=true;btn.textContent='저장 중…';
 try{await S.store.save({id:rec?.id||crypto.randomUUID(),kind,data,finance,revision:rec?.revision??null});dialog.close();await load()}
 catch(x){err.textContent=x.message;err.hidden=false;if(x.conflict){await load()}}
 finally{btn.disabled=false;btn.textContent='저장'}
});
$('#bh-delete').addEventListener('click',async()=>{
 const {kind,rec}=editing,btn=$('#bh-delete'),err=$('#bh-editor-error');
 if(btn.dataset.armed!=='1'){btn.dataset.armed='1';btn.textContent='한 번 더 누르면 삭제';setTimeout(()=>{btn.dataset.armed='';btn.textContent='삭제'},4000);return}
 btn.dataset.armed='';btn.textContent='삭제';
 if(kind==='customer'&&S.records.some(r=>r.data.customerId===rec.id)){err.textContent='이 고객사에 연결된 영업기회·계약·지원 건이 있어 삭제할 수 없습니다. 먼저 연결 항목을 정리하세요.';err.hidden=false;return}
 try{await S.store.remove(rec.id,rec.revision);dialog.close();await load()}catch(x){err.textContent=x.message;err.hidden=false;if(x.conflict)await load()}
});
dialog.addEventListener('click',e=>{if(e.target.closest('[data-close]'))dialog.close()});

// ---------- 엑셀 가져오기 ----------
const EXCELJS_SRC='/portal01/apps/projects/vendor/exceljs.min.js?v=7e49da68588e';
let excelPromise=null;
function loadExcel(){if(window.ExcelJS)return Promise.resolve(window.ExcelJS);return excelPromise||(excelPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=EXCELJS_SRC;s.onload=()=>window.ExcelJS?resolve(window.ExcelJS):reject(Error('엑셀 모듈을 불러오지 못했습니다.'));s.onerror=()=>{excelPromise=null;s.remove();reject(Error('엑셀 모듈을 불러오지 못했습니다. 새로고침 후 다시 시도하세요.'))};document.head.append(s)}))}
async function readTable(file){
 if(file.size>10*1024*1024)throw Error('파일은 10MB까지 가져올 수 있습니다.');
 if(/\.(csv|txt|tsv)$/i.test(file.name))return [{name:file.name,rows:BizImport.parseCSV(await file.text())}];
 if(!/\.xlsx$/i.test(file.name))throw Error('엑셀(.xlsx) 또는 CSV 파일을 선택하세요. 예전 형식(.xls)은 엑셀에서 .xlsx로 다시 저장해 주세요.');
 const ExcelJS=await loadExcel(),wb=new ExcelJS.Workbook();
 try{await wb.xlsx.load(await file.arrayBuffer())}catch{throw Error('엑셀 파일을 읽지 못했습니다. 암호가 걸려 있거나 손상된 파일인지 확인하세요.')}
 const sheets=[];wb.eachSheet(ws=>{const rows=[];ws.eachRow({includeEmpty:false},row=>{const v=row.values,cells=Array.isArray(v)?v.slice(1):[];cells.rowNumber=row.number;rows.push(cells)});sheets.push({name:ws.name,rows})});
 if(!sheets.length)throw Error('시트가 없습니다.');return sheets;
}
async function downloadTemplate(kind){
 const targets=BizImport.TARGETS[kind].filter(t=>!t.finance||canFinance()),name={customer:'고객사',opportunity:'영업기회',contract:'설치계약'}[kind];
 const example={customer:{name:'가나금융',industry:'금융',owner:'홍길동',contactName:'김담당',contactPhone:'02-000-0000',contactEmail:'contact@example.com',memo:''},
  opportunity:{title:'ITAM 구축',customer:'가나금융',product:'iVu Center for ITAM',stage:'제안',probability:'30%',amount:'1.2억',expectedMonth:'2026-12',owner:'홍길동',nextAction:'제안 발표',nextActionDate:'2026-12-01',memo:''},
  contract:{customer:'가나금융',product:'BigFix',version:'10.0',licenseQty:3000,maintStart:'2026-01-01',maintEnd:'2026-12-31',amount:'6천만',engineer:'',owner:'',memo:''}}[kind];
 try{
  const ExcelJS=await loadExcel(),wb=new ExcelJS.Workbook(),ws=wb.addWorksheet(name);
  ws.addRow(targets.map(t=>t.label+(t.required?' *':'')));ws.addRow(targets.map(t=>example[t.key]??''));ws.getRow(1).font={bold:true};ws.columns.forEach(c=>c.width=18);
  const buf=await wb.xlsx.writeBuffer(),a=el('a',{href:URL.createObjectURL(new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),download:name+'_가져오기양식.xlsx'});document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
 }catch{downloadCsv(name+'_가져오기양식',targets.map(t=>({label:t.label,get:r=>r[t.key]??''})),[example])}
}
const importDialog=el('dialog',{class:'bh-dialog bh-import',id:'bh-import','aria-labelledby':'bh-import-title'});document.body.append(importDialog);
importDialog.addEventListener('click',e=>{if(e.target.closest('[data-close]'))importDialog.close()});
function openImport(kind){
 if(!canWrite())return;
 const label=KIND_LABEL[kind],state={kind,sheets:[],sheet:0,headers:[],body:[],map:{},createCustomers:true,result:null,busy:false};
 const title=el('h2',{id:'bh-import-title',text:label+' 엑셀 가져오기'}),body=el('div',{class:'bh-import-body'});
 importDialog.replaceChildren(el('div',{class:'bh-dialog-head'},title,el('button',{type:'button',class:'bh-icon-button','data-close':'','aria-label':'닫기'},'✕')),body);
 const pick=()=>{const split=BizImport.splitHeader(state.sheets[state.sheet].rows);state.headers=split.headers;state.body=split.body;state.map=BizImport.autoMap(kind,split.headers)};
 const compute=()=>{state.result=BizImport.build(kind,state.headers,state.body,state.map,{users:S.ctx.users||[],canFinance:canFinance(),existing:S.records,createCustomers:state.createCustomers,newId:()=>crypto.randomUUID()});return state.result};
 const step1=()=>{
  const file=el('input',{type:'file',accept:'.xlsx,.csv,.txt,.tsv',id:'bh-import-file','aria-label':'가져올 파일'});
  const err=el('p',{class:'bh-form-error',role:'alert',hidden:true});
  file.addEventListener('change',async()=>{const f=file.files[0];if(!f)return;err.hidden=true;body.classList.add('busy');
   try{state.sheets=await readTable(f);const withData=state.sheets.findIndex(s=>BizImport.splitHeader(s.rows).body.length),first=withData>=0?withData:state.sheets.findIndex(s=>s.rows.length);state.sheet=first<0?0:first;pick();step2()}catch(e){err.textContent=e.message;err.hidden=false}finally{body.classList.remove('busy')}});
  body.replaceChildren(el('p',{class:'bh-note',text:'엑셀(.xlsx)이나 CSV 파일의 제목 줄을 보고 열을 자동으로 연결합니다. 열 이름이 달라도 다음 단계에서 직접 고를 수 있습니다. 한 번에 '+BizImport.MAX_ROWS+'행까지 가져옵니다.'}),
   el('div',{class:'bh-import-row'},file,el('button',{type:'button',class:'bh-button ghost',onclick:()=>downloadTemplate(kind)},'양식 내려받기')),err);
 };
 const step2=()=>{
  const r=compute(),targets=BizImport.TARGETS[kind].filter(t=>!t.finance||canFinance());
  const sheetSel=state.sheets.length>1?el('label',{class:'bh-import-field'},'시트 ',el('select',{class:'bh-input','aria-label':'시트',onchange:e=>{state.sheet=+e.target.value;pick();step2()}},...state.sheets.map((s,i)=>el('option',{value:i,text:s.name+' ('+s.rows.length+'행)',selected:i===state.sheet})))):null;
  const mapping=el('div',{class:'bh-import-map'},...targets.map(t=>el('label',{class:'bh-import-field'},el('span',{text:t.label+(t.required?' *':'')}),
   el('select',{class:'bh-input','aria-label':t.label+' 열',dataset:{target:t.key},onchange:e=>{const v=e.target.value;if(v==='')delete state.map[t.key];else state.map[t.key]=+v;step2()}},
    el('option',{value:'',text:'(사용 안 함)'}),...state.headers.map((h,i)=>el('option',{value:i,text:h||('열 '+(i+1)),selected:state.map[t.key]===i}))))));
  const create=kind==='customer'?null:el('label',{class:'bh-check'},el('input',{type:'checkbox',id:'bh-import-create',checked:state.createCustomers,onchange:e=>{state.createCustomers=e.target.checked;step2()}}),'없는 고객사는 새로 등록');
  const items=r.items.filter(x=>x.kind===kind),rowErrors=r.errors.filter(e=>e.row).length,blocking=r.errors.some(e=>e.row===0);
  const summary=el('p',{class:'bh-import-summary',role:'status',id:'bh-import-summary'},'등록 ',el('b',{text:items.length+'건'}),r.created?' · 새 고객사 '+r.created+'건':'',r.skipped.length?' · 이미 있어 건너뜀 '+r.skipped.length+'건':'',rowErrors?el('span',{class:'bh-import-bad',text:' · 오류 '+rowErrors+'건(제외)'}):'');
  const problems=[...r.errors.map(e=>({...e,bad:true})),...r.warnings,...r.skipped.map(s=>({row:s.row,messages:['건너뜀: '+s.reason]}))].sort((a,b)=>a.row-b.row).slice(0,40);
  const list=problems.length?el('ul',{class:'bh-import-problems',id:'bh-import-problems'},...problems.map(p=>el('li',{class:p.bad?'bad':''},(p.row?p.row+'행: ':'')+p.messages.join(' / ')))):null;
  const cols=targets.filter(t=>state.map[t.key]!=null);
  const cellOf=(it,t)=>t.key==='customer'?(r.items.find(c=>c.kind==='customer'&&c.id===it.data.customerId)?.data.name||customerName(it.data.customerId)):t.finance?won(it.finance.amount):['owner','engineer'].includes(t.key)?userName(it.data[t.key]):String(it.data[t.key]??'');
  const preview=items.length?el('div',{class:'bh-table-wrap'},el('table',{class:'bh-table',id:'bh-import-preview'},el('thead',{},el('tr',{},el('th',{text:'행'}),...cols.map(t=>el('th',{text:t.label})))),
   el('tbody',{},...items.slice(0,5).map(it=>el('tr',{},el('td',{text:String(it.row)}),...cols.map(t=>el('td',{text:cellOf(it,t)}))))))):null;
  const total=items.length+(kind==='customer'?0:r.created);
  const go=el('button',{type:'button',class:'bh-button primary',id:'bh-import-run',disabled:!total||blocking},total+'건 등록');
  go.addEventListener('click',()=>run(go));
  body.replaceChildren(el('div',{class:'bh-import-row'},sheetSel,el('span',{class:'bh-note',text:'데이터 '+state.body.length+'행 · 제목 줄: '+(state.headers.filter(Boolean).join(', ').slice(0,120)||'없음')})),
   el('h3',{class:'bh-h2',text:'열 연결'}),mapping,create,summary,list,preview?el('h3',{class:'bh-h2',text:'미리보기 (앞 5건)'}):null,preview,
   el('div',{class:'bh-dialog-actions'},el('button',{type:'button',class:'bh-button ghost',onclick:step1},'다른 파일'),go));
 };
 const run=async go=>{
  if(state.busy)return;const r=state.result,todo=[...r.items.filter(x=>x.kind==='customer'),...r.items.filter(x=>x.kind!=='customer')];
  state.busy=true;go.disabled=true;let done=0,failed=null;
  for(const it of todo){go.textContent='등록 중… '+done+' / '+todo.length;
   try{await S.store.save({id:it.id||crypto.randomUUID(),kind:it.kind,data:it.data,finance:it.finance||{},revision:null});done++}
   catch(e){failed={row:it.row,message:e.message};break}}
  state.busy=false;await load();
  body.replaceChildren(el('p',{class:'bh-import-summary',role:'status',id:'bh-import-done'},el('b',{text:done+'건 등록 완료'}),r.skipped.length?' · 건너뜀 '+r.skipped.length+'건':'',r.errors.filter(e=>e.row).length?' · 오류로 제외 '+r.errors.filter(e=>e.row).length+'건':''),
   failed?el('p',{class:'bh-form-error',role:'alert',text:failed.row+'행 저장 중 멈췄습니다: '+failed.message+' 이미 등록된 '+done+'건은 남아 있으니, 같은 파일을 다시 가져오면 등록된 건은 건너뜁니다.'}):null,
   el('div',{class:'bh-dialog-actions'},el('button',{type:'button',class:'bh-button primary','data-close':''},'닫기')));
 };
 step1();importDialog.showModal();
}
const importButton=kind=>canWrite()?el('button',{type:'button',class:'bh-button ghost',onclick:()=>openImport(kind)},'엑셀 가져오기'):null;

// ---------- 화면 전환 ----------
const VIEWS={home:homeView,customers:customersView,opportunities:opportunitiesView,contracts:contractsView,tickets:ticketsView,devrequests:devView,dashboard:dashboardView,weekly:weeklyView};
async function render(){
 const view=VIEWS[location.hash.slice(1)]?location.hash.slice(1):'home';S.view=view;listRender=null;
 document.querySelectorAll('#bh-nav a').forEach(a=>{const on=a.dataset.view===view;a.classList.toggle('active',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 if(!S.ctx){return}
 const target=$('#bh-view'),out=await VIEWS[view]();target.replaceChildren(...[].concat(out).filter(Boolean));
}
addEventListener('hashchange',()=>{render();closeNav();$('#bh-main').focus({preventScroll:true})});
const navBtn=$('#bh-menu');function closeNav(){document.body.classList.remove('nav-open');navBtn.setAttribute('aria-expanded','false')}
navBtn.addEventListener('click',()=>{const open=!document.body.classList.contains('nav-open');document.body.classList.toggle('nav-open',open);navBtn.setAttribute('aria-expanded',String(open))});
$('#bh-reload').addEventListener('click',load);

// ---------- 포털 홈 요약·자동 새로고침 ----------
function publishSummary(){
 if(parent===window||!S.ctx)return;
 const open=of('opportunity').filter(o=>OPEN_STAGES.includes(o.data.stage)).length,exp=of('contract').filter(c=>{const n=daysUntil(c.data.maintEnd);return n!=null&&n>=0&&n<=90}).length,tick=of('ticket').filter(t=>t.data.status!=='완료').length;
 const items=alerts(true).slice(0,5).map(a=>({name:'['+KIND_LABEL[a.kind]+'] '+a.text,date:a.rec.updatedAt}));
 try{parent.postMessage({type:'3hs:summary',version:1,id:'bizhub',metrics:[['진행 영업기회',open],['90일 내 만료 계약',exp],['미처리 기술지원',tick]],items,updatedAt:new Date().toISOString()},location.origin)}catch{}
}
addEventListener('message',e=>{if(e.origin===location.origin&&e.source===parent&&e.data?.type==='3hs:refresh')load()});
const busy=()=>dialog.open||!!document.activeElement?.closest?.('#bh-view input,#bh-view select,#bh-view textarea');
setInterval(()=>{if(document.visibilityState==='visible'&&!busy()&&S.store?.mode==='cloud')load()},60000);
addEventListener('focus',()=>{if(!busy()&&S.store?.mode==='cloud'&&Date.now()-(S.loadedAt||0)>15000)load()});

window.BizHub={state:S,buildWeekly,alerts,load};
load();
})();
