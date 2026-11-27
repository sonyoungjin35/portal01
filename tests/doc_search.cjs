// 문서에 질문하기 검색 단계: Korean partial matching, ranking, chunking, title bonus, highlighting.
const assert=require('node:assert/strict');
const S=require('../apps/markdown/doc-search.js');
const docs=[
 {id:'a',title:'BigFix 설치 가이드',updatedAt:'2026-11-01',content:'# 개요\nBigFix는 엔드포인트 관리 제품입니다.\n\n## 서버 설치방법\n설치 전에 **DB2**를 준비합니다. 설치방법은 관리자 콘솔에서 진행합니다.\n\n## 패치 배포\n패치 정책을 만들고 배포합니다.'},
 {id:'b',title:'교육 일정',updatedAt:'2026-11-20',content:'다음 주 교육은 월요일입니다. 설치 실습은 없습니다.'},
 {id:'c',title:'회의록',updatedAt:'2026-11-25',content:'```js\nconst x=1;\n```\n| 항목 | 값 |\n|---|---|\n| 라이선스 | 3000 |\n\n[링크 텍스트](https://example.test) 확인'},
 {id:'d',title:'',content:''}
];
const plain=S.plain(docs[2].content);
assert.ok(!plain.includes('```')&&!plain.includes('|---')&&plain.includes('링크 텍스트')&&!plain.includes('https://'));
assert.deepEqual(S.tokens('설치방법은 BigFix v10'),['설치방법은','설치','치방','방법','법은','bigfix','v10']);
const ch=S.chunks(docs[0]);assert.deepEqual(ch.map(c=>c.heading),['개요','서버 설치방법','패치 배포']);
assert.ok(ch[1].text.startsWith('설치 전에 DB2를'));
const long={id:'L',title:'긴 문서',content:Array.from({length:30},(_,i)=>'문단 '+i+' '+'내용 '.repeat(40)).join('\n\n')};
assert.ok(S.chunks(long).every(c=>c.text.length<=520*1.4));assert.ok(S.chunks(long).length>5);
const index=S.buildIndex(docs);
let r=S.search(index,'BigFix 서버 설치 방법이 뭐야?');
assert.equal(r[0].docId,'a');assert.equal(r[0].heading,'서버 설치방법','particle/compound match ranks the install section first');
r=S.search(index,'교육 언제');assert.equal(r[0].docId,'b');
r=S.search(index,'라이선스 수량');assert.equal(r[0].docId,'c','table cells are searchable');
r=S.search(index,'회의록');assert.equal(r[0].docId,'c','title-only match still found');
assert.deepEqual(S.search(index,'   ?!'),[]);assert.deepEqual(S.search(S.buildIndex([]),'설치'),[]);
assert.deepEqual(S.search(index,'존재하지않는낱말zz'),[]);
const many=S.buildIndex([{id:'m',title:'설치',content:Array.from({length:10},(_,i)=>'## 설치 '+i+'\n설치 설치 내용').join('\n')},docs[0]]);
const res=S.search(many,'설치',{limit:8,perDoc:3});assert.equal(res.filter(x=>x.docId==='m').length,3,'at most 3 chunks per document');assert.ok(res.some(x=>x.docId==='a'));
const text='서버 설치방법은 관리자 콘솔';assert.deepEqual(S.highlights(text,'설치 방법'),[[3,7]]);
assert.deepEqual(S.highlights('abc BigFix',''),[]);
console.log('doc search passed');
