// 문서에 질문하기 transport: payload trimming, function name, error mapping, logged-out guard.
const assert=require('node:assert/strict');
const {create,payload,MAX_SOURCES,MAX_TEXT}=require('../ai-cloud.js');
(async()=>{
 const src=Array.from({length:9},(_,i)=>({title:'T'+i,heading:'H',text:'x'.repeat(2000),docId:'secret-id',score:1}));
 const p=payload('  질문  ',src);assert.equal(p.question,'질문');assert.equal(p.sources.length,MAX_SOURCES);
 assert.equal(p.sources[0].text.length,MAX_TEXT);assert.deepEqual(Object.keys(p.sources[0]),['title','heading','text'],'only passage text leaves the browser');
 assert.throws(()=>payload('',src),/1~500/);assert.throws(()=>payload('q'.repeat(501),src),/1~500/);assert.throws(()=>payload('q',[]),/찾아야/);
 const calls=[];let reply={data:{answer:'답 [1]',model:'m',truncated:false},error:null},logged=true;
 const api=create({functions:{invoke:async(name,opts)=>{calls.push([name,opts]);return reply}}},()=>logged);
 const r=await api.answer('q',src.slice(0,2));assert.deepEqual(r,{answer:'답 [1]',model:'m',truncated:false,sent:2});assert.equal(calls[0][0],'portal-ai-answer');
 reply={data:null,error:{context:{status:501,json:async()=>({message:'AI 답변 서비스가 아직 연결되지 않았습니다.',code:'ai_not_configured'})}}};
 await assert.rejects(api.answer('q',src),e=>e.notConfigured&&/연결되지/.test(e.message));
 reply={data:null,error:{context:{status:404,json:async()=>{throw Error('x')}}}};
 await assert.rejects(api.answer('q',src),e=>e.notConfigured&&/설치되지/.test(e.message));
 reply={data:null,error:{context:{status:429,json:async()=>({message:'질문이 너무 잦습니다.'})}}};
 await assert.rejects(api.answer('q',src),e=>!e.notConfigured&&/잦습니다/.test(e.message));
 reply={data:{},error:null};await assert.rejects(api.answer('q',src),/읽지 못했습니다/);
 logged=false;calls.length=0;await assert.rejects(api.answer('q',src),/로그인/);assert.equal(calls.length,0);
 console.log('ai cloud transport passed');
})().catch(e=>{console.error(e);process.exit(1)});
