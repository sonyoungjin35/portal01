/* "문서에 질문하기" AI answer transport: calls the portal-ai-answer Edge Function with the
   question and the passages already found in the browser. No key lives in the browser. */
(function(root){
 'use strict';
 const MAX_SOURCES=6,MAX_TEXT=1200;
 function payload(question,sources){
  question=String(question||'').trim();
  if(!question||question.length>500)throw Error('질문은 1~500자로 입력해 주세요.');
  if(!Array.isArray(sources)||!sources.length)throw Error('먼저 관련 자료를 찾아야 합니다.');
  return {question,sources:sources.slice(0,MAX_SOURCES).map(s=>({title:String(s.title||'제목 없는 문서').slice(0,200),heading:String(s.heading||'').slice(0,200),text:String(s.text||'').slice(0,MAX_TEXT)}))};
 }
 function create(client,authenticated){
  return {
   limits:{sources:MAX_SOURCES,text:MAX_TEXT},
   async answer(question,sources){
    if(!authenticated())throw Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
    const body=payload(question,sources);
    const {data,error}=await client.functions.invoke('portal-ai-answer',{body});
    if(error){
     let detail;try{detail=await error.context?.json()}catch{}
     const status=error.context?.status;
     const x=Error(detail?.message||(status===404?'AI 답변 서버가 아직 설치되지 않았습니다. 관리자에게 문의해 주세요.':'AI 답변 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'));
     x.status=status;x.notConfigured=status===404||detail?.code==='ai_not_configured';throw x;
    }
    if(!data||typeof data.answer!=='string')throw Error('AI 답변을 읽지 못했습니다.');
    return {answer:data.answer,model:data.model||'',truncated:!!data.truncated,sent:body.sources.length};
   }
  };
 }
 const api={create,payload,MAX_SOURCES,MAX_TEXT};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PortalAiCloud=api;
})(typeof globalThis!=='undefined'?globalThis:this);
