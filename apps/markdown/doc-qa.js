'use strict';
/* 문서에 질문하기: find passages in the documents open in this Write Studio workspace
   (PortalDocSearch, browser only), then optionally ask the portal's AI answer service to
   answer from those passages with [n] citations (PortalAiAPI → portal-ai-answer). */
(()=>{
 const QA={question:'',results:[],answer:null,busy:false};
 function aiApi(){try{if(parent!==window&&parent.location.origin===location.origin&&parent.__portalAuthenticated===true&&parent.PortalAccess?.configured&&parent.PortalUserId===window.PortalUserId)return parent.PortalAiAPI||null}catch{}return null}
 const button=el('button','','문서에 질문');button.id='askDocuments';button.type='button';button.title='내 문서에서 찾아 답하기';
 $('#openExport').before(button);
 const dialog=el('dialog','doc-qa');dialog.id='docQaDialog';dialog.setAttribute('aria-labelledby','docQaTitle');
 const head=el('div','dialog-heading'),title=el('h2','','문서에 질문하기'),close=el('button','','×');title.id='docQaTitle';close.type='button';close.setAttribute('aria-label','닫기');head.append(title,close);
 const intro=el('p','doc-qa-intro','이 작업공간의 문서에서 관련 내용을 찾아 보여 줍니다. 찾기는 이 브라우저 안에서만 이루어집니다.');
 const form=el('form','doc-qa-form'),input=el('input');input.id='docQaQuestion';input.type='search';input.maxLength=500;input.placeholder='예: BigFix 서버 설치 전에 준비할 것은?';input.setAttribute('aria-label','질문');input.autocomplete='off';
 const find=el('button','doc-qa-primary','찾기');find.type='submit';form.append(input,find);
 const answerBox=el('section','doc-qa-answer');answerBox.id='docQaAnswer';answerBox.setAttribute('aria-live','polite');
 const listTitle=el('h3','doc-qa-list-title');const list=el('ol','doc-qa-results');list.id='docQaResults';
 dialog.append(head,intro,form,answerBox,listTitle,list);document.body.append(dialog);

 function mark(text,query){
  const frag=document.createDocumentFragment();let at=0;
  for(const [a,b] of PortalDocSearch.highlights(text,query)){if(a>at)frag.append(text.slice(at,a));frag.append(el('mark','',text.slice(a,b)));at=b}
  if(at<text.length)frag.append(text.slice(at));return frag;
 }
 function openSource(r){dialog.close();if(APP.documents.some(d=>d.id===r.docId)){selectDocument(r.docId);toast('“'+r.title+'”'+(r.heading?' › '+r.heading:'')+' 문서를 열었습니다.')}else toast('문서가 삭제되었거나 다른 작업공간에 있습니다.',true)}
 function renderResults(){
  listTitle.textContent=QA.question?'찾은 자료 '+QA.results.length+'건':'';
  list.replaceChildren(...QA.results.map((r,i)=>{
   const li=el('li','doc-qa-result'),b=el('button','doc-qa-source');b.type='button';b.dataset.source=String(i+1);
   const where=el('span','doc-qa-where');where.append(el('b','','['+(i+1)+'] '+r.title),r.heading?' › '+r.heading:'');
   const snippet=el('span','doc-qa-snippet');snippet.append(mark(r.text.length>320?r.text.slice(0,320)+'…':r.text||'(본문 없음 · 제목 일치)',QA.question));
   b.append(where,snippet);b.onclick=()=>openSource(r);li.append(b);return li;
  }));
  if(QA.question&&!QA.results.length)list.append(el('li','doc-qa-empty','관련 내용을 찾지 못했습니다. 다른 낱말이나 더 짧은 표현으로 찾아보세요.'));
 }
 function renderAnswer(){
  answerBox.replaceChildren();if(!QA.question||!QA.results.length)return;
  const api=aiApi(),limit=api?.limits?.sources||6,n=Math.min(limit,QA.results.length);
  if(QA.answer?.text){
   const p=el('div','doc-qa-answer-text');
   for(const part of QA.answer.text.split(/(\[\d+\])/)){const m=/^\[(\d+)\]$/.exec(part),r=m&&QA.results[+m[1]-1];if(r){const c=el('button','doc-qa-cite',part);c.type='button';c.title=r.title+(r.heading?' › '+r.heading:'');c.onclick=()=>openSource(r);p.append(c)}else p.append(part)}
   answerBox.append(el('h3','','AI 답변'),p,el('p','doc-qa-note','찾은 자료 '+QA.answer.sent+'건만 근거로 만든 답입니다. 중요한 내용은 [번호]를 눌러 원문을 확인하세요.'+(QA.answer.truncated?' 답이 길어 중간에 끊겼습니다.':'')));
   return;
  }
  if(QA.answer?.error){answerBox.append(el('p','doc-qa-error',QA.answer.error))}
  if(!api){answerBox.append(el('p','doc-qa-note','AI 답변은 포털 서버에 로그인한 상태에서 관리자가 AI 서비스를 연결해야 사용할 수 있습니다. 아래 찾은 자료를 눌러 원문을 확인하세요.'));return}
  if(QA.answer?.notConfigured)return;
  const ask=el('button','doc-qa-primary',QA.busy?'답변 만드는 중…':'AI 답변 만들기');ask.type='button';ask.id='docQaAsk';ask.disabled=QA.busy;
  ask.onclick=async()=>{
   QA.busy=true;QA.answer=null;renderAnswer();const question=QA.question,results=QA.results;
   try{const r=await api.answer(question,results);if(QA.question===question&&QA.results===results)QA.answer={text:r.answer,sent:r.sent,truncated:r.truncated}}
   catch(e){if(QA.question===question)QA.answer={error:e.message,notConfigured:!!e.notConfigured}}
   finally{QA.busy=false;renderAnswer()}
  };
  answerBox.append(ask,el('p','doc-qa-note','누르면 질문과 위 자료 중 상위 '+n+'건의 발췌만 AI 서비스로 보냅니다. 문서 전체는 보내지 않습니다.'));
 }
 form.addEventListener('submit',e=>{
  e.preventDefault();const q=input.value.trim();if(!q){input.focus();return}
  QA.question=q;QA.answer=null;QA.busy=false;
  QA.results=PortalDocSearch.search(PortalDocSearch.buildIndex(APP.documents),q,{limit:8,perDoc:3});
  renderResults();renderAnswer();
 });
 function open(){if(APP.loading){toast('문서를 불러오는 중입니다. 잠시 후 다시 눌러 주세요.');return}dialog.showModal();input.focus();input.select()}
 button.onclick=open;close.onclick=()=>dialog.close();
 window.PortalDocQa={open,state:QA};
})();
