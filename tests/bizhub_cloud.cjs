// 영업·지원 허브 transport: RPC names/arguments, validation and Korean error mapping.
const assert=require('node:assert/strict');
const {create,validate,failure}=require('../bizhub-cloud.js');
(async()=>{
 const calls=[];let reply={data:[],error:null},logged=true;
 const client={rpc:async(name,args)=>{calls.push([name,args]);return reply}};
 const api=create(client,()=>logged);
 const id='0f8fad5b-d9cb-469f-a165-70867728950e';
 await api.list();assert.deepEqual(calls.pop(),['portal_bizhub_list',{}]);
 await api.save({id,kind:'opportunity',data:{title:'A'},finance:{amount:5},revision:null});
 assert.deepEqual(calls.pop(),['portal_bizhub_save',{p_id:id,p_kind:'opportunity',p_data:{title:'A'},p_finance:{amount:5},p_expected:null}]);
 await api.save({id,kind:'ticket',data:{title:'B'},revision:3});
 assert.deepEqual(calls.pop()[1],{p_id:id,p_kind:'ticket',p_data:{title:'B'},p_finance:{},p_expected:3});
 await api.remove(id,4);assert.deepEqual(calls.pop(),['portal_bizhub_delete',{p_id:id,p_expected:4}]);
 await api.events('2026-11-23T00:00:00Z','2026-11-30T00:00:00Z');assert.deepEqual(calls.pop(),['portal_bizhub_events',{p_from:'2026-11-23T00:00:00.000Z',p_to:'2026-11-30T00:00:00.000Z'}]);
 assert.throws(()=>validate({id:'x',kind:'customer',data:{}}),/ID/);
 assert.throws(()=>validate({id,kind:'invoice',data:{}}),/종류/);
 assert.throws(()=>validate({id,kind:'customer',data:[]}),/내용/);
 assert.throws(()=>validate({id,kind:'customer',data:{memo:'x'.repeat(70000)}}),/64KB/);
 await assert.rejects(api.save({id:'bad',kind:'customer',data:{}}),/ID/);assert.equal(calls.length,0,'invalid record is not sent');
 reply={data:null,error:{code:'PT409',message:'x'}};
 await assert.rejects(api.save({id,kind:'customer',data:{name:'A'},revision:1}),e=>e.conflict===true&&/먼저 고쳤습니다/.test(e.message));
 assert.match(failure({code:'42883'}).message,/portal-bizhub\.sql/);
 assert.match(failure({code:'42501'}).message,/권한/);
 logged=false;calls.length=0;await assert.rejects(api.list(),/로그인/);assert.equal(calls.length,0);
 console.log('bizhub cloud transport passed');
})().catch(e=>{console.error(e);process.exit(1)});
