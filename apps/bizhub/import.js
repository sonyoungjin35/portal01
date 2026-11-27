/* 영업·지원 허브 엑셀/CSV 가져오기: header auto-mapping, Korean value normalization and record building.
   Pure functions (no DOM) so they can be tested in Node; the dialog lives in app.js. */
(function(root){
 'use strict';
 const STAGES=['발굴','제안','입찰','수주','실주'];
 const STAGE_PROB={발굴:10,제안:30,입찰:50,수주:100,실주:0};
 const STAGE_WORDS=[[/실주|탈락|유찰|포기|lost|drop/i,'실주'],[/수주|계약\s*완료|낙찰|won|win|close/i,'수주'],[/입찰|투찰|bid|tender/i,'입찰'],[/제안|견적|proposal|quote|poc|데모|demo/i,'제안'],[/발굴|리드|lead|탐색|접촉|영업\s*중|진행/i,'발굴']];
 const INDUSTRY=['공공','금융','제조','통신','유통','IT서비스','기타'];
 const MAX_ROWS=2000;

 // Target columns per kind: key, label, synonyms (lower-case, spaces removed), required.
 const TARGETS={
  customer:[
   {key:'name',label:'고객사명',syn:['고객사','고객사명','고객','고객명','회사','회사명','기관','기관명','발주기관','거래처','업체','업체명','customer','company','account'],required:true},
   {key:'industry',label:'업종',syn:['업종','산업','분야','industry','sector']},
   {key:'owner',label:'영업 담당',syn:['영업담당','담당영업','영업','담당자','담당','owner','salesrep','am']},
   {key:'contactName',label:'고객 담당자',syn:['고객담당자','고객담당','담당자명','contact','contactname','고객측담당']},
   {key:'contactPhone',label:'연락처',syn:['연락처','전화','전화번호','휴대폰','phone','tel','mobile']},
   {key:'contactEmail',label:'이메일',syn:['이메일','메일','email','e-mail']},
   {key:'memo',label:'메모',syn:['메모','비고','설명','note','notes','memo','remark']}],
  opportunity:[
   {key:'title',label:'건명',syn:['건명','사업명','프로젝트명','프로젝트','영업건','기회','안건','제목','title','opportunity','deal','project'],required:true},
   {key:'customer',label:'고객사',syn:['고객사','고객','고객명','발주기관','기관','회사','거래처','customer','account','company'],required:true},
   {key:'product',label:'제품',syn:['제품','솔루션','품목','product','solution']},
   {key:'stage',label:'단계',syn:['단계','영업단계','진행단계','상태','진행상태','stage','status']},
   {key:'probability',label:'확도(%)',syn:['확도','확률','가능성','수주확률','probability','chance','%']},
   {key:'amount',label:'예상 금액',syn:['예상금액','금액','매출','매출액','계약금액','사업금액','예산','견적금액','amount','value','revenue'],finance:true},
   {key:'expectedMonth',label:'예상 수주월',syn:['예상수주월','수주예정월','수주월','예상월','예정월','수주예정일','closedate','expectedclose','month']},
   {key:'owner',label:'영업 담당',syn:['영업담당','담당영업','영업','담당자','담당','owner','salesrep','am']},
   {key:'nextAction',label:'다음 할 일',syn:['다음할일','다음액션','후속조치','할일','nextstep','nextaction','todo']},
   {key:'nextActionDate',label:'다음 할 일 날짜',syn:['다음할일날짜','액션일','예정일','후속일','duedate','nextdate']},
   {key:'memo',label:'메모',syn:['메모','비고','설명','note','notes','memo','remark']}],
  contract:[
   {key:'customer',label:'고객사',syn:['고객사','고객','고객명','기관','회사','거래처','customer','account','company'],required:true},
   {key:'product',label:'제품',syn:['제품','솔루션','품목','product','solution'],required:true},
   {key:'version',label:'버전',syn:['버전','version','ver']},
   {key:'licenseQty',label:'라이선스 수량',syn:['라이선스','라이선스수량','수량','라이센스','license','licenses','qty','quantity']},
   {key:'maintStart',label:'유지보수 시작',syn:['유지보수시작','시작일','계약시작','시작','start','startdate']},
   {key:'maintEnd',label:'유지보수 종료',syn:['유지보수종료','종료일','만료일','계약종료','만료','종료','end','enddate','expiry','expiration'],required:true},
   {key:'amount',label:'연 유지보수 금액',syn:['유지보수금액','연금액','금액','계약금액','amount','value'],finance:true},
   {key:'engineer',label:'담당 엔지니어',syn:['엔지니어','담당엔지니어','기술담당','engineer','se']},
   {key:'owner',label:'영업 담당',syn:['영업담당','담당영업','영업','owner','salesrep','am']},
   {key:'memo',label:'메모',syn:['메모','비고','설치환경','설명','note','notes','memo','remark']}]
 };
 const norm=s=>String(s??'').toLowerCase().replace(/[\s_\-()[\]/.·:]/g,'');

 function autoMap(kind,headers){
  const used=new Set(),map={};
  for(const t of TARGETS[kind]){
   let best=-1,score=0;
   headers.forEach((h,i)=>{if(used.has(i))return;const n=norm(h);if(!n)return;
    let s=0;for(const syn of t.syn){if(n===syn)s=Math.max(s,3);else if(n.includes(syn)&&syn.length>=2)s=Math.max(s,2);else if(syn.includes(n)&&n.length>=2)s=Math.max(s,1)}
    if(s>score){score=s;best=i}});
   if(best>=0){map[t.key]=best;used.add(best)}
  }
  return map;
 }

 // ---- value normalization ----
 function cellText(v){
  if(v==null)return '';
  if(v instanceof Date)return v;
  if(typeof v==='object'){if('result' in v)return cellText(v.result);if(Array.isArray(v.richText))return v.richText.map(r=>r.text).join('');if('text' in v)return String(v.text);if('hyperlink' in v)return String(v.text||v.hyperlink);return ''}
  return typeof v==='number'?v:String(v).trim();
 }
 function parseAmount(v){
  v=cellText(v);if(typeof v==='number')return Number.isFinite(v)&&v>=0?Math.round(v):null;
  let s=String(v).replace(/[,\s원₩]/g,'');if(!s)return null;
  if(/^\d+(\.\d+)?$/.test(s))return Math.round(Number(s));
  let total=0,matched=false;
  const units=[['조',1e12],['억',1e8],['천만',1e7],['백만',1e6],['만',1e4],['천',1e3]];
  for(const [u,m] of units){const r=new RegExp('(\\d+(?:\\.\\d+)?)'+u);const x=r.exec(s);if(x){total+=Number(x[1])*m;s=s.replace(x[0],'');matched=true}}
  if(matched&&/^\d*$/.test(s)){total+=s?Number(s):0;return Math.round(total)}
  return NaN;
 }
 const pad=n=>String(n).padStart(2,'0');
 function excelSerial(n){const d=new Date(Date.UTC(1899,11,30)+Math.round(n)*86400000);return d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())}
 function parseDate(v){
  v=cellText(v);if(v===''||v==null)return '';
  if(v instanceof Date)return Number.isFinite(+v)?v.getUTCFullYear()+'-'+pad(v.getUTCMonth()+1)+'-'+pad(v.getUTCDate()):null;
  if(typeof v==='number')return v>20000&&v<80000?excelSerial(v):null;
  const m=/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?\.?$/.exec(String(v))||/^(\d{4})(\d{2})(\d{2})$/.exec(String(v));
  if(!m)return null;const y=+m[1],mo=+m[2],d=+m[3];const t=new Date(Date.UTC(y,mo-1,d));
  return t.getUTCMonth()===mo-1&&t.getUTCDate()===d?y+'-'+pad(mo)+'-'+pad(d):null;
 }
 function parseMonth(v){
  const raw=cellText(v);if(raw===''||raw==null)return '';
  const d=parseDate(raw);if(d)return d.slice(0,7);
  const m=/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*월?\.?$/.exec(String(raw))||/^(\d{4})(\d{2})$/.exec(String(raw));
  if(m&&+m[2]>=1&&+m[2]<=12)return m[1]+'-'+pad(+m[2]);
  const q=/^(\d{4})\s*년?\s*([1-4])\s*분기$|^(\d{4})\s*-?\s*q([1-4])$/i.exec(String(raw));
  if(q){const y=q[1]||q[3],n=+(q[2]||q[4]);return y+'-'+pad(n*3)}
  return null;
 }
 function parsePercent(v){
  v=cellText(v);if(v===''||v==null)return null;
  let n=typeof v==='number'?v:Number(String(v).replace(/[%\s]/g,''));
  if(!Number.isFinite(n))return NaN;if(n>0&&n<=1&&(typeof v==='number'||!String(v).includes('%')))n*=100;
  return n<0||n>100?NaN:Math.round(n);
 }
 function normalizeStage(v){
  const s=String(cellText(v)||'').trim();if(!s)return {stage:'발굴',guessed:true};
  if(STAGES.includes(s))return {stage:s,guessed:false};
  for(const [re,stage] of STAGE_WORDS)if(re.test(s))return {stage,guessed:true};
  return {stage:'발굴',guessed:true,unknown:s};
 }
 function normalizeIndustry(v){const s=String(cellText(v)||'').trim();if(!s)return '';const hit=INDUSTRY.find(x=>s.includes(x)||x.includes(s));return hit||'기타'}
 function parseInt0(v){v=cellText(v);if(v===''||v==null)return null;const n=Number(String(v).replace(/[,\s개EA]/gi,''));return Number.isInteger(n)&&n>=0?n:NaN}

 // CSV with quotes; also accepts tab-separated text pasted from Excel.
 function parseCSV(text){
  text=String(text||'').replace(/^﻿/,'');const delim=(text.split('\n')[0].match(/\t/g)||[]).length>(text.split('\n')[0].match(/,/g)||[]).length?'\t':',';
  const rows=[];let row=[],field='',q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
   if(q){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else q=false}else field+=c;continue}
   if(c==='"'&&field==='')q=true;else if(c===delim){row.push(field);field=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);row.rowNumber=rows.length+1;rows.push(row);row=[];field=''}else field+=c}
  if(field!==''||row.length){row.push(field);row.rowNumber=rows.length+1;rows.push(row)}
  return rows.filter(r=>r.some(x=>String(x).trim()!==''));
 }
 // First row with at least two non-empty text cells is the header.
 function splitHeader(rows){
  const idx=rows.findIndex(r=>r.filter(x=>typeof cellText(x)==='string'&&String(cellText(x)).trim()).length>=2);
  if(idx<0)return {headers:[],body:[]};
  return {headers:rows[idx].map(x=>String(cellText(x)??'').trim()),body:rows.slice(idx+1).filter(r=>r.some(x=>String(cellText(x)??'').trim()!==''))};
 }

 /* Build records. ctx:{users:[{id,name}], canFinance, existing:[{id,kind,data}], createCustomers:boolean, newId:()=>uuid}
    Returns {items:[{row, kind, data, finance, isNewCustomer}], created, skipped:[{row,reason}], errors:[{row,messages}], warnings:[{row,messages}]} */
 function build(kind,headers,body,map,ctx){
  const out={items:[],created:0,skipped:[],errors:[],warnings:[]};
  if(body.length>MAX_ROWS){out.errors.push({row:0,messages:['한 번에 '+MAX_ROWS+'행까지 가져올 수 있습니다. 파일을 나눠 주세요.']});return out}
  const missing=TARGETS[kind].filter(t=>t.required&&map[t.key]==null).map(t=>t.label);
  if(missing.length){out.errors.push({row:0,messages:['필수 열을 연결하세요: '+missing.join(', ')]});return out}
  const get=(r,k)=>map[k]==null?'':cellText(r[map[k]]);
  const text=(r,k,max=500)=>{const v=get(r,k);return v instanceof Date?parseDate(v):String(v??'').trim().slice(0,max)};
  const user=name=>{name=String(name||'').trim();if(!name)return {id:''};const u=(ctx.users||[]).find(x=>x.name===name)||(ctx.users||[]).find(x=>x.name.replace(/\s/g,'').includes(name.replace(/\s/g,'')));return u?{id:u.id}:{id:'',miss:name}};
  const customers=new Map((ctx.existing||[]).filter(r=>r.kind==='customer').map(r=>[norm(r.data.name),r.id]));
  const seen=new Set((ctx.existing||[]).filter(r=>r.kind===kind).map(r=>kind==='customer'?norm(r.data.name):kind==='opportunity'?norm(r.data.customerId)+'|'+norm(r.data.title):norm(r.data.customerId)+'|'+norm(r.data.product)+'|'+(r.data.maintEnd||'')));
  const financeOff=!ctx.canFinance&&map.amount!=null;
  if(financeOff)out.warnings.push({row:0,messages:['금액 권한이 없어 금액 열은 가져오지 않습니다.']});
  const customerFor=(name,rowNo,warn,errs)=>{
   const key=norm(name);if(!key){errs.push('고객사가 비어 있습니다.');return null}
   if(customers.has(key))return customers.get(key);
   if(!ctx.createCustomers){errs.push('등록되지 않은 고객사 “'+name+'”');return null}
   const id=ctx.newId();customers.set(key,id);out.items.push({row:rowNo,kind:'customer',data:{name:String(name).trim().slice(0,200)},finance:{},isNewCustomer:true});out.created++;warn.push('새 고객사 “'+String(name).trim()+'” 등록');out.items[out.items.length-1].id=id;return id;
  };
  body.forEach((r,i)=>{
   const rowNo=r.rowNumber||i+2,errs=[],warn=[];const data={},finance={};
   const setUser=(field,src)=>{const u=user(get(r,src));if(u.id)data[field]=u.id;else if(u.miss)warn.push('사용자 “'+u.miss+'”를 찾지 못해 담당을 비웠습니다.')};
   if(kind==='customer'){
    data.name=text(r,'name',200);if(!data.name)errs.push('고객사명이 비어 있습니다.');
    const ind=normalizeIndustry(get(r,'industry'));if(ind)data.industry=ind;
    for(const k of ['contactName','contactPhone','contactEmail'])if(text(r,k))data[k]=text(r,k,200);
    if(text(r,'memo'))data.memo=text(r,'memo',4000);setUser('owner','owner');
    const key=norm(data.name);if(!errs.length&&(seen.has(key))){out.skipped.push({row:rowNo,reason:'이미 있는 고객사 “'+data.name+'”'});return}
    if(!errs.length){seen.add(key);customers.set(key,null)}
   }else{
    if(kind==='opportunity'){
     data.title=text(r,'title',200);if(!data.title)errs.push('건명이 비어 있습니다.');
     const st=normalizeStage(get(r,'stage'));data.stage=st.stage;if(st.unknown)warn.push('단계 “'+st.unknown+'”를 알 수 없어 발굴로 넣었습니다.');
     const p=map.probability==null?null:parsePercent(get(r,'probability'));if(Number.isNaN(p))errs.push('확도는 0~100 숫자여야 합니다.');data.probability=p==null||Number.isNaN(p)?STAGE_PROB[data.stage]:p;
     if(map.expectedMonth!=null){const m=parseMonth(get(r,'expectedMonth'));if(m===null)errs.push('예상 수주월 형식을 알 수 없습니다(예: 2026-12).');else if(m)data.expectedMonth=m}
     if(map.nextActionDate!=null){const d=parseDate(get(r,'nextActionDate'));if(d===null)errs.push('다음 할 일 날짜 형식을 알 수 없습니다(예: 2026-12-01).');else if(d)data.nextActionDate=d}
     if(text(r,'nextAction'))data.nextAction=text(r,'nextAction',200);
    }else{
     data.product=text(r,'product',100);if(!data.product)errs.push('제품이 비어 있습니다.');
     if(text(r,'version'))data.version=text(r,'version',50);
     if(map.licenseQty!=null){const q=parseInt0(get(r,'licenseQty'));if(Number.isNaN(q))errs.push('라이선스 수량은 0 이상 정수여야 합니다.');else if(q!=null)data.licenseQty=q}
     for(const [k,label] of [['maintStart','유지보수 시작'],['maintEnd','유지보수 종료']]){if(map[k]==null)continue;const d=parseDate(get(r,k));if(d===null)errs.push(label+' 날짜 형식을 알 수 없습니다.');else if(d)data[k]=d}
     if(!data.maintEnd&&!errs.some(e=>e.startsWith('유지보수 종료')))errs.push('유지보수 종료일이 비어 있습니다.');
     if(data.maintStart&&data.maintEnd&&data.maintStart>data.maintEnd)errs.push('유지보수 시작일이 종료일보다 늦습니다.');
     setUser('engineer','engineer');
    }
    if(text(r,'product')&&kind==='opportunity')data.product=text(r,'product',100);
    if(text(r,'memo'))data.memo=text(r,'memo',4000);
    setUser('owner','owner');
    if(ctx.canFinance&&map.amount!=null){const a=parseAmount(get(r,'amount'));if(Number.isNaN(a))errs.push('금액 형식을 알 수 없습니다(예: 120,000,000 또는 1.2억).');else if(a!=null)finance.amount=a}
    if(!errs.length){
     const cid=customerFor(get(r,'customer'),rowNo,warn,errs);
     if(cid!==null&&!errs.length){
      data.customerId=cid;
      const key=kind==='opportunity'?norm(cid)+'|'+norm(data.title):norm(cid)+'|'+norm(data.product)+'|'+(data.maintEnd||'');
      if(seen.has(key)){out.skipped.push({row:rowNo,reason:'이미 있는 항목'});return}seen.add(key);
     }
    }
   }
   if(errs.length){out.errors.push({row:rowNo,messages:errs});return}
   if(warn.length)out.warnings.push({row:rowNo,messages:warn});
   out.items.push({row:rowNo,kind,data,finance});
  });
  // Customer rows created in this file keep their ids for later rows.
  for(const it of out.items)if(it.kind==='customer'&&!it.id)it.id=ctx.newId();
  return out;
 }

 const api={TARGETS,STAGES,MAX_ROWS,autoMap,cellText,parseAmount,parseDate,parseMonth,parsePercent,normalizeStage,normalizeIndustry,parseCSV,splitHeader,build,norm};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.BizImport=api;
})(typeof globalThis!=='undefined'?globalThis:this);
