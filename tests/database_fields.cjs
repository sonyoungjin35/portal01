// Write Studio DB property types: formula language, computed decoration, display, normalization.
const assert=require('node:assert/strict');
const F=require('../apps/markdown/database-fields.js');
const fields=[{id:'title',name:'이름',type:'text'},{id:'q',name:'수량',type:'number'},{id:'p',name:'단가',type:'number'},{id:'d',name:'마감일',type:'date'},
 {id:'ok',name:'완료',type:'checkbox'},{id:'tags',name:'태그',type:'multi'},{id:'who',name:'담당',type:'person'},
 {id:'sum',name:'금액',type:'formula',formula:'{수량} * {단가}'},{id:'vat',name:'부가세포함',type:'formula',formula:'round({금액} * 1.1)'},
 {id:'bad',name:'오류',type:'formula',formula:'{없는속성} + 1'},{id:'c',name:'생성',type:'created'},{id:'e',name:'수정',type:'edited'}];
const row={id:'r1',title:'A',q:3,p:1500,ok:true,tags:'BigFix, 공공, BigFix',who:'김석, 손영진',createdAt:'2026-11-01T09:05:00',updatedAt:'2026-11-27T14:30:00'};
const ev=(x,r=row)=>F.evaluate(x,r,fields);
assert.equal(ev('{수량} * {단가}'),4500);assert.equal(ev('({수량} + 2) * 10 - 5 / 5'),49);assert.equal(ev('{수량} % 2'),1);
assert.equal(ev('round(10 / 3, 2)'),3.33);assert.equal(ev('max({수량}, 7, 2)'),7);assert.equal(ev('min(1,-2)'),-2);assert.equal(ev('abs(-4)'),4);
assert.equal(ev('{완료} + {태그} + {담당}'),1+3+2,'checkbox=1, multi/person count items');
assert.equal(ev('round({금액} * 1.1)'),4950,'formula may reference formula');
assert.equal(ev('len({이름})'),1);assert.equal(ev(''),'');
const today=new Date(),iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const in5=new Date(today.getFullYear(),today.getMonth(),today.getDate()+5);assert.equal(ev('days({마감일})',{...row,d:iso(in5)}),5);
assert.equal(ev('days({마감일})',{...row,d:''}),'','empty date gives empty');
for(const bad of ['{없는속성}','1 +','(1+2','1 / 0','foo(1)','{수량} * {이름}','1 2'])assert.throws(()=>ev(bad),bad);
assert.throws(()=>F.evaluate('{x}',row,[{id:'x',name:'x',type:'formula',formula:'{x}'}]),/참조/);
assert.throws(()=>ev('alert(1)'),/알 수 없는/,'only whitelisted functions run');assert.throws(()=>ev('constructor(1)'));
const deco=F.decorate({fields},row);
assert.equal(deco.sum,4500);assert.equal(deco.vat,4950);assert.equal(deco.bad,'#오류');assert.equal(deco.c,'2026-11-01 09:05');assert.equal(deco.e,'2026-11-27 14:30');
assert.notEqual(deco,row);assert.equal(row.sum,undefined,'decoration never mutates the stored row');
assert.equal(F.decorate({fields:fields.filter(f=>!F.isComputed(f))},row),row,'no computed fields: same object');
assert.equal(F.display(deco,fields[5]),'BigFix, 공공, BigFix');assert.equal(F.normalizeValue(fields[5],' BigFix ,공공,, BigFix'),'BigFix, 공공');
assert.equal(F.display({ok:false},fields[4]),'—');assert.equal(F.display(deco,fields[7]),'4,500');
assert.deepEqual(F.TYPES.map(t=>t[0]),['text','number','date','select','multi','person','checkbox','url','email','phone','page','formula','created','edited']);
console.log('database fields passed');
