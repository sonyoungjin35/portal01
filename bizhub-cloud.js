/* 영업·지원 허브 team-shared storage transport (Supabase RPC). Amounts travel in `finance` only. */
(function(root){
 'use strict';
 const KINDS=['customer','opportunity','contract','ticket','devrequest','goal'];
 const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 function failure(e){
  const code=e?.code;
  const message=code==='PT409'?'다른 사용자가 먼저 고쳤습니다. 새로고침한 뒤 다시 입력해 주세요.'
   :code==='42501'||code==='PGRST301'?'권한이 없거나 로그인이 만료되었습니다. 관리자에게 영업·지원 허브 권한을 확인해 주세요.'
   :['PGRST202','PGRST205','42P01','42883'].includes(code)?'서버 설정이 필요합니다. 관리자가 Supabase SQL Editor에서 portal-bizhub.sql을 실행해야 합니다.'
   :code==='23505'?'같은 항목이 이미 있습니다. 새로고침해 주세요.'
   :['22023','23514'].includes(code)?'입력값 또는 저장 한도를 확인해 주세요.'
   :e?.message||'저장소 연결에 실패했습니다.';
  const x=Error(message);x.code=code;x.conflict=code==='PT409';return x;
 }
 function validate(record){
  if(!record||!UUID.test(record.id||''))throw Error('항목 ID가 올바르지 않습니다.');
  if(!KINDS.includes(record.kind))throw Error('지원하지 않는 항목 종류입니다.');
  if(!record.data||typeof record.data!=='object'||Array.isArray(record.data))throw Error('항목 내용이 올바르지 않습니다.');
  if(new Blob([JSON.stringify(record.data)]).size>65536)throw Error('항목 하나는 64KB를 넘을 수 없습니다.');
  return record;
 }
 function create(client,authenticated){
  async function call(name,args){
   if(!authenticated())throw Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
   const {data,error}=await client.rpc(name,args);if(error)throw failure(error);return data;
  }
  return {
   context:()=>call('portal_bizhub_context',{}),
   list:()=>call('portal_bizhub_list',{}),
   save:async record=>{validate(record);return call('portal_bizhub_save',{p_id:record.id,p_kind:record.kind,p_data:record.data,p_finance:record.finance||{},p_expected:record.revision??null})},
   remove:(id,revision)=>call('portal_bizhub_delete',{p_id:id,p_expected:revision}),
   events:(from,to)=>call('portal_bizhub_events',{p_from:new Date(from).toISOString(),p_to:new Date(to).toISOString()})
  };
 }
 const api={create,validate,failure,KINDS};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PortalBizhubCloud=api;
})(typeof globalThis!=='undefined'?globalThis:this);
