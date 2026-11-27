// 영업·지원 허브 엑셀 가져오기: Korean value parsing, header auto-mapping, record building, duplicates, finance.
const assert=require('node:assert/strict');
const I=require('../apps/bizhub/import.js');
// amounts
for(const [v,want] of [[120000000,120000000],['120,000,000',120000000],['1.2억',120000000],['3억 5천만',350000000],['5천만원',50000000],['7백만',7000000],['₩ 980,000',980000],['',null],[null,null]])assert.equal(I.parseAmount(v),want,String(v));
assert.ok(Number.isNaN(I.parseAmount('약 1억 정도')));assert.ok(Number.isNaN(I.parseAmount('abc')));
// dates and months
assert.equal(I.parseDate('2026.12.01'),'2026-12-01');assert.equal(I.parseDate('2026-1-5'),'2026-01-05');assert.equal(I.parseDate('2026년 12월 1일'),'2026-12-01');
assert.equal(I.parseDate('20261201'),'2026-12-01');assert.equal(I.parseDate(46357),'2026-12-01','Excel serial');assert.equal(I.parseDate(new Date(Date.UTC(2026,11,1))),'2026-12-01');
assert.equal(I.parseDate('2026-02-30'),null);assert.equal(I.parseDate('내일'),null);assert.equal(I.parseDate(''),'');
assert.equal(I.parseMonth('2026-12'),'2026-12');assert.equal(I.parseMonth('2026년 3월'),'2026-03');assert.equal(I.parseMonth('2026.12.15'),'2026-12');assert.equal(I.parseMonth('2026 4분기'),'2026-12');assert.equal(I.parseMonth('202607'),'2026-07');assert.equal(I.parseMonth('13월'),null);
// percent and stage
assert.equal(I.parsePercent('30%'),30);assert.equal(I.parsePercent(0.5),50);assert.equal(I.parsePercent('70'),70);assert.ok(Number.isNaN(I.parsePercent('150')));
assert.equal(I.normalizeStage('입찰').stage,'입찰');assert.equal(I.normalizeStage('낙찰').stage,'수주');assert.equal(I.normalizeStage('PoC 진행').stage,'제안');assert.equal(I.normalizeStage('유찰').stage,'실주');
assert.equal(I.normalizeStage('???').unknown,'???');assert.equal(I.normalizeIndustry('금융권'),'금융');assert.equal(I.normalizeIndustry('건설'),'기타');
// cell objects from ExcelJS
assert.equal(I.cellText({richText:[{text:'가나'},{text:'금융'}]}),'가나금융');assert.equal(I.cellText({formula:'A1*2',result:10}),10);assert.equal(I.cellText({text:'링크',hyperlink:'https://x'}),'링크');
// CSV / TSV
assert.deepEqual(I.parseCSV('﻿이름,메모\n"가나, 금융","따옴표 ""안"""\n\n다라,').map(r=>[...r]),[['이름','메모'],['가나, 금융','따옴표 "안"'],['다라','']]);
assert.deepEqual(I.parseCSV('a\tb\r\n1\t2').map(r=>[...r]),[['a','b'],['1','2']]);
// header detection skips a title row
const {headers,body}=I.splitHeader([['2026 영업 현황'],[],['사업명','발주기관','금액','진행상태','확률','수주예정월','담당'],['ITAM 구축','가나금융','1.2억','입찰','50%','2026-12','손영진'],['','','','','','','']]);
assert.deepEqual(headers,['사업명','발주기관','금액','진행상태','확률','수주예정월','담당']);assert.equal(body.length,1);
const map=I.autoMap('opportunity',headers);
assert.deepEqual(map,{title:0,customer:1,stage:3,probability:4,amount:2,expectedMonth:5,owner:6});
// build: auto-create customer once, users matched, duplicates skipped, errors reported with row numbers
let n=0;const ctx={users:[{id:'u1',name:'손영진'}],canFinance:true,createCustomers:true,newId:()=>'id'+(++n),
 existing:[{id:'c0',kind:'customer',data:{name:'다라공사'}},{id:'o0',kind:'opportunity',data:{customerId:'c0',title:'기존 건'}}]};
const rows=[['ITAM 구축','가나금융','1.2억','입찰','50%','2026-12','손영진'],['BigFix 확장','가나 금융','3억','낙찰','','2026 4분기','김없음'],
 ['기존 건','다라공사','','','','',''],['','다라공사','','','','',''],['Instana','다라공사','많이','???','150','다음달','']];
let r=I.build('opportunity',headers,rows,map,ctx);
assert.equal(r.created,1,'가나금융 created once (spacing ignored)');
const cust=r.items.filter(x=>x.kind==='customer');assert.equal(cust.length,1);assert.equal(cust[0].data.name,'가나금융');
const opps=r.items.filter(x=>x.kind==='opportunity');assert.equal(opps.length,2);
assert.deepEqual(opps[0].data,{title:'ITAM 구축',stage:'입찰',probability:50,expectedMonth:'2026-12',owner:'u1',customerId:cust[0].id});assert.deepEqual(opps[0].finance,{amount:120000000});
assert.equal(opps[1].data.stage,'수주');assert.equal(opps[1].data.probability,100,'blank probability uses stage default');assert.equal(opps[1].data.expectedMonth,'2026-12');assert.equal(opps[1].data.owner,undefined);
assert.ok(r.warnings.some(w=>w.row===3&&w.messages.some(m=>m.includes('김없음'))));
assert.deepEqual(r.skipped.map(s=>s.row),[4]);
assert.deepEqual(r.errors.map(e=>e.row),[5,6]);assert.ok(r.errors[1].messages.length>=3,'amount, probability and month errors together');
// no finance permission: amount ignored with one notice
r=I.build('opportunity',headers,rows.slice(0,1),map,{...ctx,canFinance:false});assert.deepEqual(r.items.find(x=>x.kind==='opportunity').finance,{});assert.ok(r.warnings.some(w=>w.row===0));
// createCustomers off: unknown customer is an error
r=I.build('opportunity',headers,rows.slice(0,1),map,{...ctx,createCustomers:false});assert.equal(r.items.length,0);assert.match(r.errors[0].messages[0],/등록되지 않은 고객사/);
// missing required mapping
r=I.build('opportunity',headers,rows,{title:0},ctx);assert.match(r.errors[0].messages[0],/고객사/);
// contracts and customers
const ch=['고객','제품','버전','수량','시작일','만료일','유지보수금액'];const cm=I.autoMap('contract',ch);
assert.deepEqual(cm,{customer:0,product:1,version:2,licenseQty:3,maintStart:4,maintEnd:5,amount:6});
r=I.build('contract',ch,[['다라공사','UCMDB','2023.05','500','2026-01-01','2026-12-31','6천만'],['다라공사','BigFix','','x','2026-05-01','2026-01-01','']],cm,ctx);
assert.equal(r.items.length,1);assert.deepEqual(r.items[0].data,{product:'UCMDB',version:'2023.05',licenseQty:500,maintStart:'2026-01-01',maintEnd:'2026-12-31',customerId:'c0'});assert.equal(r.items[0].finance.amount,60000000);
assert.deepEqual(r.errors[0].messages.sort(),['라이선스 수량은 0 이상 정수여야 합니다.','유지보수 시작일이 종료일보다 늦습니다.'].sort());
const kh=['회사명','업종','담당자','연락처'];const km=I.autoMap('customer',kh);
r=I.build('customer',kh,[['다라공사','공공','',''],['마바제조','제조업','홍길동','010'],['마바제조','','','']],km,ctx);
assert.deepEqual(r.skipped.map(s=>s.row),[2,4]);assert.equal(r.items.length,1);assert.equal(r.items[0].data.industry,'제조');assert.ok(r.items[0].id);
assert.equal(I.build('customer',kh,Array(I.MAX_ROWS+1).fill(['a']),km,ctx).errors[0].row,0);
const csvRows=I.parseCSV('제목\n\n고객사,업종\n가나,금융\n');assert.deepEqual(csvRows.map(r=>r.rowNumber),[1,3,4],'CSV keeps file line numbers');
const sp=I.splitHeader(csvRows);assert.equal(I.build('customer',sp.headers,sp.body,I.autoMap('customer',sp.headers),{...ctx,existing:[]}).items[0].row,4,'reported row = file row');
console.log('bizhub import passed');
