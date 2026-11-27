'use strict';
/* Notion-style page tools for Write Studio without changing the md-editor-workspace format:
   - 휴지통: deleted documents are kept 30 days in this browser (account-scoped IndexedDB) and can be restored.
   - 버전 기록: earlier states of each document are kept in this browser (max 50 per document) and can be restored.
   - 템플릿: built-in templates plus user templates stored as ordinary documents in the "📋 템플릿" folder,
     so they travel with the workspace through every existing storage path. */
(()=>{
 const TRASH_DAYS=30,MAX_TRASH=200,MAX_VERSIONS=50,VERSION_GAP=10*60*1000,TEMPLATE_FOLDER='📋 템플릿';
 const readonly=()=>!!(window.PortalShareSession&&!window.PortalShareSession.canEdit);
 const busy=()=>APP.loading||APP.externalDraft||(typeof ST!=='undefined'&&ST.busy);

 // ---------- IndexedDB (names are prefixed per account/shared session by pages-guard.js) ----------
 let dbPromise=null;
 function db(){return dbPromise||(dbPromise=new Promise((resolve,reject)=>{const r=indexedDB.open('studio-page-tools',1);r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('trash',{keyPath:'key'});const v=d.createObjectStore('versions',{keyPath:'key'});v.createIndex('doc','docId')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('브라우저 보관소를 열 수 없습니다.'))}))}
 const tx=async(store,mode,fn)=>{const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(store,mode),s=t.objectStore(store);let out;Promise.resolve(fn(s,v=>out=v)).catch(reject);t.oncomplete=()=>resolve(out);t.onerror=t.onabort=()=>reject(t.error||Error('브라우저 보관 실패'))})};
 const all=(store,index,key)=>tx(store,'readonly',(s,set)=>{const r=index?s.index(index).getAll(key):s.getAll();r.onsuccess=()=>set(r.result||[])});

 // ---------- 휴지통 ----------
 async function trashList(){const now=Date.now(),items=await all('trash');const expired=items.filter(i=>now-i.deletedAt>TRASH_DAYS*86400000);if(expired.length)await tx('trash','readwrite',s=>expired.forEach(i=>s.delete(i.key)));return items.filter(i=>!expired.includes(i)).sort((a,b)=>b.deletedAt-a.deletedAt)}
 async function toTrash(doc){
  const items=await trashList();
  await tx('trash','readwrite',s=>{s.put({key:crypto.randomUUID(),deletedAt:Date.now(),doc:structuredClone(doc),folderName:APP.folders.find(f=>f.id===doc.folderId)?.name||''});for(const old of items.slice(MAX_TRASH-1))s.delete(old.key)});
 }
 function removeDocument(id){APP.documents=APP.documents.filter(d=>d.id!==id);if(!APP.documents.length)APP.documents.push(newRecord());selectDocument(APP.documents[0].id);changed()}
 $('#deleteDoc').onclick=async()=>{
  if(busy()||readonly())return;const doc=currentDoc();if(!doc)return;
  if(!confirm('“'+doc.title+'” 문서를 휴지통으로 옮길까요?\n이 브라우저의 휴지통에서 '+TRASH_DAYS+'일 동안 되살릴 수 있습니다.'))return;
  try{await snapshotNow(doc,'삭제 전');await toTrash(doc)}
  catch(e){if(!confirm('휴지통에 보관하지 못했습니다('+(e.message||e)+').\n되살릴 수 없게 영구 삭제할까요?'))return}
  if(currentDoc()?.id!==doc.id&&!APP.documents.some(d=>d.id===doc.id))return;
  removeDocument(doc.id);toast('휴지통으로 옮겼습니다. 사이드바의 휴지통에서 되살릴 수 있습니다.');
 };
 async function restoreFromTrash(item){
  if(busy()||readonly())return toast('작업공간 상태를 확인한 뒤 다시 시도하세요.',true);
  if(APP.documents.length>=500)return toast('문서는 최대 500개입니다. 다른 문서를 정리한 뒤 되살리세요.',true);
  const doc=structuredClone(item.doc);
  if(APP.documents.some(d=>d.id===doc.id))doc.id=crypto.randomUUID();
  if(doc.folderId&&!APP.folders.some(f=>f.id===doc.folderId))doc.folderId='';
  try{EditorCore.validate({...captureWorkspace(),documents:[...APP.documents,doc]})}catch(e){return toast(e.message,true)}
  APP.documents.push(doc);await tx('trash','readwrite',s=>s.delete(item.key));selectDocument(doc.id);changed(false);toast('“'+doc.title+'” 문서를 되살렸습니다.'+(doc.folderId?'':' (원래 폴더가 없어 맨 위에 두었습니다)'));
 }

 // ---------- 버전 기록 ----------
 const known=new Map(); // docId -> {title,content,at,stored}
 const same=(a,b)=>a&&b&&a.title===b.title&&a.content===b.content;
 async function store(docId,state,reason){
  const list=(await all('versions','doc',docId)).sort((a,b)=>b.at-a.at);
  if(list[0]&&list[0].title===state.title&&list[0].content===state.content)return false;
  await tx('versions','readwrite',s=>{s.put({key:crypto.randomUUID(),docId,at:state.at||Date.now(),title:state.title,content:state.content,reason:reason||''});for(const old of list.slice(MAX_VERSIONS-1))s.delete(old.key)});return true;
 }
 async function snapshotNow(doc,reason){if(!doc)return;await store(doc.id,{title:doc.title,content:doc.content,at:Date.now()},reason);known.set(doc.id,{title:doc.title,content:doc.content,at:Date.now(),stored:true})}
 let passing=false;
 async function pass(){
  if(passing||APP.loading)return;passing=true;
  try{
   const now=Date.now();
   for(const d of APP.documents){
    const k=known.get(d.id),cur={title:d.title,content:d.content};
    if(!k){known.set(d.id,{...cur,at:now,stored:false});continue}
    if(same(k,cur))continue;
    if(!k.stored||now-k.at>=VERSION_GAP){await store(d.id,k,k.stored?'자동':'열기 전 상태');known.set(d.id,{...cur,at:now,stored:false})}
   }
  }catch{}finally{passing=false}
 }
 setInterval(pass,60000);addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')pass()});
 const ready=setInterval(()=>{if(!APP.loading){clearInterval(ready);pass()}},500);

 // ---------- 공통 UI ----------
 function dialog(id,titleText){
  const d=el('dialog','page-tools');d.id=id;d.setAttribute('aria-labelledby',id+'Title');
  const head=el('div','dialog-heading'),h=el('h2','',titleText),x=el('button','','×');h.id=id+'Title';x.type='button';x.setAttribute('aria-label','닫기');x.onclick=()=>d.close();head.append(h,x);
  const body=el('div','page-tools-body');d.append(head,body);document.body.append(d);return {d,body};
 }
 const when=t=>new Date(t).toLocaleString('ko-KR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
 const sideButton=(label,title,onclick,id)=>{const b=el('button','library-open wide',label);b.type='button';b.title=title;b.id=id;b.onclick=onclick;return b};

 // 휴지통 화면
 const trashUI=dialog('trashDialog','휴지통');
 async function openTrash(){
  trashUI.body.replaceChildren(el('p','page-tools-intro','지운 문서는 이 브라우저에 '+TRASH_DAYS+'일 동안 보관됩니다. 다른 PC·브라우저의 휴지통과는 공유되지 않습니다.'));
  let items=[];try{items=await trashList()}catch(e){trashUI.body.append(el('p','page-tools-error',e.message));trashUI.d.showModal();return}
  if(!items.length)trashUI.body.append(el('p','page-tools-empty','휴지통이 비어 있습니다.'));
  const list=el('ul','page-tools-list');
  for(const item of items){
   const li=el('li','page-tools-row'),info=el('div','page-tools-info');info.append(el('strong','',item.doc.title||'제목 없는 문서'),el('span','',when(item.deletedAt)+' 삭제'+(item.folderName?' · '+item.folderName:'')+' · '+Math.max(0,TRASH_DAYS-Math.floor((Date.now()-item.deletedAt)/86400000))+'일 남음'));
   const back=el('button','page-tools-primary','되살리기');back.type='button';back.disabled=readonly();back.onclick=async()=>{await restoreFromTrash(item);trashUI.d.close()};
   const purge=el('button','page-tools-danger','영구 삭제');purge.type='button';purge.onclick=async()=>{if(purge.dataset.armed!=='1'){purge.dataset.armed='1';purge.textContent='한 번 더 누르면 영구 삭제';return}await tx('trash','readwrite',s=>s.delete(item.key));li.remove();if(!list.children.length)list.replaceWith(el('p','page-tools-empty','휴지통이 비어 있습니다.'))};
   li.append(info,back,purge);list.append(li);
  }
  if(items.length)trashUI.body.append(list);
  trashUI.d.showModal();
 }

 // 버전 기록 화면
 const versionUI=dialog('versionDialog','버전 기록');
 async function openVersions(){
  const doc=currentDoc();if(!doc)return;await pass();
  let list=[];try{list=(await all('versions','doc',doc.id)).sort((a,b)=>b.at-a.at)}catch(e){versionUI.body.replaceChildren(el('p','page-tools-error',e.message));versionUI.d.showModal();return}
  const preview=el('pre','page-tools-preview'),side=el('ul','page-tools-list page-tools-versions');
  versionUI.body.replaceChildren(el('p','page-tools-intro','“'+doc.title+'”의 이전 상태입니다. 편집하다 10분 넘게 지나면 자동으로 저장되며, 이 브라우저에만 보관됩니다(문서당 최대 '+MAX_VERSIONS+'개).'));
  if(!list.length){versionUI.body.append(el('p','page-tools-empty','아직 저장된 이전 버전이 없습니다. 문서를 고치면 바뀌기 전 상태가 여기에 쌓입니다.'));versionUI.d.showModal();return}
  const wrap=el('div','page-tools-split');let selected=null;const restore=el('button','page-tools-primary','이 버전으로 되돌리기');restore.type='button';restore.disabled=true;
  const show=(v,button)=>{selected=v;side.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));preview.textContent=(v.title!==doc.title?'제목: '+v.title+'\n\n':'')+v.content;restore.disabled=readonly();const diff=v.content.length-doc.content.length;restore.title='현재보다 '+(diff>=0?diff+'자 많음':(-diff)+'자 적음')};
  for(const v of list){const li=el('li'),b=el('button','page-tools-version');b.type='button';b.append(el('strong','',when(v.at)),el('span','',(v.reason||'자동')+' · '+v.content.length.toLocaleString('ko-KR')+'자'));b.onclick=()=>show(v,b);li.append(b);side.append(li)}
  restore.onclick=async()=>{
   if(!selected||busy()||readonly())return;const target=APP.documents.find(d=>d.id===doc.id);if(!target)return toast('문서가 삭제되었습니다.',true);
   try{await snapshotNow(target,'되돌리기 전')}catch(e){return toast('현재 상태를 먼저 보관하지 못해 되돌리지 않았습니다: '+e.message,true)}
   if(currentDoc()?.id!==target.id)selectDocument(target.id);
   target.title=selected.title;target.content=selected.content;selectDocument(target.id);changed();known.set(target.id,{title:target.title,content:target.content,at:Date.now(),stored:false});
   versionUI.d.close();toast(when(selected.at)+' 버전으로 되돌렸습니다. 직전 상태는 버전 기록에 남아 있습니다.');
  };
  wrap.append(side,preview);versionUI.body.append(wrap,restore);show(list[0],side.querySelector('button'));versionUI.d.showModal();
 }

 // 템플릿
 const BUILTIN=[
  ['회의록','# 회의록\n\n- 일시: \n- 장소: \n- 참석자: \n\n## 안건\n1. \n\n## 논의 내용\n\n## 결정 사항\n- \n\n## 할 일\n- [ ] 담당: / 기한: \n'],
  ['주간업무보고','# 주간업무보고\n\n## 금주 실적\n- \n\n## 차주 계획\n- \n\n## 이슈·지원 요청\n- \n'],
  ['고객 미팅 노트','# 고객 미팅 노트\n\n- 고객사: \n- 일시: \n- 참석자(고객/3HS): \n\n## 고객 현황·요구\n\n## 우리 제안\n\n## 질문과 답변\n\n## 후속 조치\n- [ ] \n'],
  ['제안 준비 체크리스트','# 제안 준비 체크리스트\n\n- 사업명: \n- 발주기관: \n- 마감: \n\n## 제출 서류\n- [ ] 제안서(PDF)\n- [ ] 가격 제안서\n- [ ] 서약서 날인본\n- [ ] 실적 증명\n\n## 검토\n- [ ] 제안요청서 대비 누락 확인\n- [ ] 날짜·금액 일치 확인\n'],
  ['기술지원 처리 보고','# 기술지원 처리 보고\n\n- 고객사: \n- 제품/버전: \n- 접수일: \n- 담당: \n\n## 증상\n\n## 원인\n\n## 조치 내용\n\n## 재발 방지·후속\n'],
  ['프로젝트 킥오프','# 프로젝트 킥오프\n\n- 사업명: \n- 기간: \n- PM / PL: \n\n## 목표와 범위\n\n## 일정(주요 마일스톤)\n| 단계 | 기간 | 산출물 |\n| :--- | :--- | :--- |\n| 착수 |  |  |\n\n## 역할\n\n## 위험과 대응\n']
 ];
 const templateFolder=()=>APP.folders.find(f=>f.name===TEMPLATE_FOLDER&&!f.parentId);
 const today=()=>new Date().toLocaleDateString('ko-KR');
 function createFrom(title,content){
  if(busy()||readonly())return toast('작업공간 상태를 확인한 뒤 다시 시도하세요.',true);
  if(APP.documents.length>=500)return toast('문서는 최대 500개입니다.',true);
  const d=newRecord((title+' '+today()).slice(0,200),content.replace(/(- 일시: )$/m,'$1'+today()));
  if(d.folderId===templateFolder()?.id)d.folderId='';
  APP.documents.push(d);selectDocument(d.id);changed();tplUI.d.close();toast('“'+title+'” 템플릿으로 새 문서를 만들었습니다.');
 }
 function saveAsTemplate(){
  if(busy()||readonly())return;const doc=currentDoc();if(!doc)return;
  if(APP.documents.length>=500)return toast('문서는 최대 500개입니다.',true);
  let folder=templateFolder();
  if(!folder){if(APP.folders.length>=200)return toast('폴더는 최대 200개입니다.',true);const now=new Date().toISOString();folder={id:crypto.randomUUID(),name:TEMPLATE_FOLDER,parentId:'',createdAt:now,updatedAt:now};APP.folders.push(folder)}
  const copy=newRecord(doc.title.replace(/\s+\d{4}\.\s*\d{1,2}\.\s*\d{1,2}\.?$/,'').slice(0,200),doc.content);copy.folderId=folder.id;
  try{EditorCore.validate({...captureWorkspace(),documents:[...APP.documents,copy]})}catch(e){return toast(e.message,true)}
  APP.documents.push(copy);changed(false);renderDocList();toast('“'+copy.title+'”을(를) 템플릿 폴더에 저장했습니다.');openTemplates();
 }
 const tplUI=dialog('templateDialog','템플릿에서 새 문서');
 function openTemplates(){
  const grid=el('div','page-tools-grid'),mine=templateFolder()?APP.documents.filter(d=>d.folderId===templateFolder().id):[];
  const card=(title,content,kind)=>{const b=el('button','page-tools-card');b.type='button';b.append(el('strong','',title),el('span','',kind),el('small','',PortalDocSearch?PortalDocSearch.plain(content).replace(/^\s*#{1,6}\s+/gm,'').replace(/\s+/g,' ').trim().slice(0,70):''));b.onclick=()=>createFrom(title,content);return b};
  for(const [t,c] of BUILTIN)grid.append(card(t,c,'기본 템플릿'));
  for(const d of mine)grid.append(card(d.title,d.content,'내 템플릿'));
  const save=el('button','page-tools-primary','현재 문서를 템플릿으로 저장');save.type='button';save.disabled=readonly();save.onclick=saveAsTemplate;
  tplUI.body.replaceChildren(el('p','page-tools-intro','템플릿을 고르면 오늘 날짜가 붙은 새 문서가 만들어집니다. 내 템플릿은 “'+TEMPLATE_FOLDER+'” 폴더의 문서이며, 그 폴더에서 고치거나 지울 수 있습니다.'),grid,save);
  if(!tplUI.d.open)tplUI.d.showModal();
 }

 // 버튼 배치
 const library=$('#openDocumentLibrary')||$('#newDoc');
 const tplButton=sideButton('📋 템플릿에서 만들기','템플릿으로 새 문서 만들기',()=>{if(!APP.loading)openTemplates()},'openTemplates');
 const trashButton=sideButton('🗑 휴지통','지운 문서 되살리기',()=>{if(!APP.loading)openTrash()},'openTrash');
 library.after(tplButton,trashButton);
 const versionButton=el('button','','버전 기록');versionButton.id='openVersions';versionButton.type='button';versionButton.title='이전 버전 보기·되돌리기';versionButton.onclick=()=>{if(!APP.loading)openVersions()};
 ($('#askDocuments')||$('#openExport')).before(versionButton);

 window.PortalPageTools={openTrash,openVersions,openTemplates,pass,snapshotNow,BUILTIN,TEMPLATE_FOLDER};
})();
