/* Write Studio database property types (Notion-style) shared by the table/board/list renderers and editors.
   Stored values stay plain strings/numbers inside the existing DB block JSON, so older readers keep working:
   - multi (다중 선택) / person (사람): comma-separated text, shown as chips
   - email / phone: text, shown as mailto:/tel: links
   - formula (수식): field.formula like "{수량} * {단가}" or "days({마감일})", computed when displayed (never stored)
   - created / edited (생성 일시 / 최종 편집 일시): from the row's createdAt / updatedAt (read only) */
(function(root){
 'use strict';
 const TYPES=[['text','텍스트'],['number','숫자'],['date','날짜'],['select','선택(상태)'],['multi','다중 선택'],['person','사람'],['checkbox','체크박스'],['url','URL'],['email','이메일'],['phone','전화번호'],['page','페이지 연결'],['formula','수식'],['created','생성 일시'],['edited','최종 편집 일시']];
 const GLYPH={text:'Aa',number:'#',date:'▦',select:'☷',multi:'☰',person:'👤',checkbox:'☑',url:'↗',email:'@',phone:'☎',page:'↗',formula:'Σ',created:'⏱',edited:'⏱'};
 const COMPUTED=new Set(['formula','created','edited']);
 const isComputed=f=>!!f&&COMPUTED.has(f.type);
 const list=v=>String(v??'').split(',').map(s=>s.trim()).filter(Boolean);
 const stamp=iso=>{const d=new Date(iso||'');if(!Number.isFinite(+d))return '';const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())};

 // Small safe formula language: numbers, + - * / %, parentheses, {속성 이름}, round/abs/min/max/days/len.
 function evaluate(expr,row,fields,depth=0){
  if(depth>5)throw Error('수식이 서로를 참조합니다.');
  const src=String(expr||'');let i=0;
  const ws=()=>{while(i<src.length&&/\s/.test(src[i]))i++};
  const ref=name=>{const f=fields.find(x=>x.name===name);if(!f)throw Error('속성 “'+name+'”이(가) 없습니다.');
   if(f.type==='formula')return evaluate(f.formula,row,fields,depth+1);
   if(f.type==='created'||f.type==='edited'||f.type==='date'){const raw=f.type==='created'?row.createdAt:f.type==='edited'?row.updatedAt:row[f.id];return raw?String(raw):''}
   if(f.type==='checkbox')return row[f.id]?1:0;
   if(f.type==='multi'||f.type==='person')return list(row[f.id]).length;
   const v=row[f.id];if(v===''||v==null)return 0;const n=Number(v);return Number.isFinite(n)?n:String(v)};
  const num=v=>{if(typeof v==='number')return v;const n=Number(v);if(!Number.isFinite(n))throw Error('숫자가 아닌 값이 있습니다.');return n};
  const fns=Object.assign(Object.create(null),{round:(x,d=0)=>{const k=10**num(d);return Math.round(num(x)*k)/k},abs:x=>Math.abs(num(x)),min:(...a)=>Math.min(...a.map(num)),max:(...a)=>Math.max(...a.map(num)),
   days:x=>{const t=Date.parse(String(x).slice(0,10)+'T00:00:00');if(!Number.isFinite(t))return '';const n=new Date();return Math.round((t-new Date(n.getFullYear(),n.getMonth(),n.getDate()))/86400000)},
   len:x=>String(x??'').length});
  function primary(){
   ws();const c=src[i];
   if(c==='('){i++;const v=expr0();ws();if(src[i]!==')')throw Error('괄호가 닫히지 않았습니다.');i++;return v}
   if(c==='-'){i++;return -num(primary())}
   if(c==='{'){const end=src.indexOf('}',i);if(end<0)throw Error('}가 없습니다.');const name=src.slice(i+1,end).trim();i=end+1;return ref(name)}
   const m=/^\d+(?:\.\d+)?/.exec(src.slice(i));if(m){i+=m[0].length;return Number(m[0])}
   const f=/^[a-z]+/i.exec(src.slice(i));if(f&&Object.prototype.hasOwnProperty.call(fns,f[0].toLowerCase())){i+=f[0].length;ws();if(src[i]!=='(')throw Error(f[0]+' 뒤에 ( 가 필요합니다.');i++;const args=[];ws();if(src[i]!==')'){for(;;){args.push(expr0());ws();if(src[i]===','){i++;continue}break}}if(src[i]!==')')throw Error('괄호가 닫히지 않았습니다.');i++;return fns[f[0].toLowerCase()](...args)}
   throw Error('알 수 없는 수식입니다: '+src.slice(i,i+10));
  }
  function term(){let v=primary();for(;;){ws();const op=src[i];if(op!=='*'&&op!=='/'&&op!=='%')return v;i++;const r=num(primary());v=op==='*'?num(v)*r:op==='/'?(r===0?NaN:num(v)/r):num(v)%r}}
  function expr0(){let v=term();for(;;){ws();const op=src[i];if(op!=='+'&&op!=='-')return v;i++;const r=term();v=op==='+'?(typeof v==='string'||typeof r==='string'?String(v)+String(r):v+r):num(v)-num(r)}}
  if(!src.trim())return '';
  const out=expr0();ws();if(i<src.length)throw Error('수식 끝을 확인해 주세요: '+src.slice(i,i+10));
  if(typeof out==='number'&&!Number.isFinite(out))throw Error('0으로 나눌 수 없습니다.');
  return typeof out==='number'?Math.round(out*1e6)/1e6:out;
 }
 function computed(data,row,f){
  if(f.type==='created')return stamp(row.createdAt);
  if(f.type==='edited')return stamp(row.updatedAt||row.createdAt);
  try{return evaluate(f.formula,row,data.fields)}catch{return '#오류'}
 }
 // Shallow copy with computed values filled in, for display/search/filter/sort only (never saved).
 function decorate(data,row){
  const fields=(data&&data.fields)||[];if(!fields.some(isComputed))return row;
  const copy={...row};for(const f of fields)if(isComputed(f))copy[f.id]=computed(data,row,f);return copy;
 }
 function display(row,f){
  const v=row[f.id];
  if(f.type==='checkbox')return v?'✓':'—';
  if(f.type==='multi'||f.type==='person')return list(v).join(', ');
  if(f.type==='formula'&&typeof v==='number')return v.toLocaleString('ko-KR');
  return String(v??'');
 }
 // Rich cell content for the table view; returns null when plain text is enough.
 function cell(row,f,make){
  const v=row[f.id];
  if((f.type==='multi'||f.type==='person')&&list(v).length){const box=make('span','studio-db-chips');for(const t of list(v))box.append(make('span','studio-db-chip'+(f.type==='person'?' person':''),t));return box}
  if(f.type==='email'&&/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(String(v||''))){const a=make('a','',String(v));a.href='mailto:'+String(v);return a}
  if(f.type==='phone'&&/^[+\d][\d\s()-]{2,30}$/.test(String(v||''))){const a=make('a','',String(v));a.href='tel:'+String(v).replace(/[^\d+]/g,'');return a}
  if(f.type==='formula'&&v==='#오류'){const s=make('span','studio-db-formula-error','#오류');s.title='수식을 확인해 주세요: '+(f.formula||'');return s}
  return null;
 }
 // Input for editors; computed types get a read-only input that is never saved.
 function input(field,value,doc){
  const d=doc||document;
  if(isComputed(field)){const i=d.createElement('input');i.type='text';i.readOnly=true;i.disabled=true;i.value=String(value??(field.type==='formula'?'(저장 후 계산)':''));i.dataset.computed='true';i.title=field.type==='formula'?'수식: '+(field.formula||''):'자동으로 기록됩니다';return i}
  if(field.type==='email'||field.type==='phone'){const i=d.createElement('input');i.type=field.type==='email'?'email':'tel';i.value=value??'';return i}
  if(field.type==='multi'||field.type==='person'){const i=d.createElement('input');i.type='text';i.value=list(value).join(', ');i.placeholder=field.type==='person'?'이름 (여러 명은 쉼표로 구분)':'값 (여러 개는 쉼표로 구분)';if(Array.isArray(field.options)&&field.options.length)i.title='선택지: '+field.options.join(', ');return i}
  return null;
 }
 const normalizeValue=(field,raw)=>field.type==='multi'||field.type==='person'?[...new Set(list(raw))].join(', '):raw;
 const api={TYPES,GLYPH,isComputed,evaluate,decorate,display,cell,input,normalizeValue,list,stamp};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.STUDIO_FIELDS=api;
})(typeof globalThis!=='undefined'?globalThis:this);
