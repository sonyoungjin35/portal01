/* Write Studio document retrieval for "문서에 질문하기" (RAG retrieval step).
   Runs entirely in the browser over the documents this user can already open, so no
   document leaves the browser unless the user asks for an AI answer. Korean has no
   word boundaries for particles (예: "설치방법은"), so Hangul words are indexed as
   character bigrams plus the whole word, other words as lower-case tokens; chunks are
   ranked with BM25 plus a title bonus and an exact-phrase bonus. */
(function(root){
 'use strict';
 const HANGUL=/[가-힣]/;
 const CHUNK=520,MIN_CHUNK=120;

 function plain(markdown){
  return String(markdown||'')
   .replace(/```[^\n]*\n/g,'\n').replace(/```/g,'')
   .replace(/<[^>]+>/g,' ')
   .replace(/!\[([^\]]*)\]\([^)]*\)/g,'$1')
   .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
   .replace(/^\s{0,3}(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm,'')
   .replace(/^\s{0,3}>\s?/gm,'')
   .replace(/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/gm,'')
   .replace(/\|/g,' ')
   .replace(/[*_~`]+/g,'')
   .replace(/[ \t]+/g,' ');
 }

 function tokens(text){
  const out=[];
  for(const raw of String(text||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]){
   if(HANGUL.test(raw)){
    if(raw.length===1){out.push(raw);continue}
    out.push(raw);
    for(let i=0;i<raw.length-1;i++)out.push(raw.slice(i,i+2));
   }else if(raw.length>=2||/\d/.test(raw))out.push(raw);
  }
  return out;
 }

 // Split by headings, then pack paragraphs into ~CHUNK characters (long paragraphs are cut).
 function chunks(doc){
  const out=[],lines=String(doc.content||'').split('\n');let heading='',buffer=[];
  const flush=()=>{
   const text=plain(buffer.join('\n')).split(/\n{2,}/).map(s=>s.replace(/\s*\n\s*/g,' ').trim()).filter(Boolean);buffer=[];
   let part='';
   const push=s=>{if(s.trim())out.push({docId:doc.id,title:doc.title||'제목 없는 문서',heading,text:s.trim(),updatedAt:doc.updatedAt||''})};
   for(const para of text){
    if(part&&part.length+para.length+1>CHUNK){push(part);part=''}
    if(para.length>CHUNK){for(let i=0;i<para.length;i+=CHUNK)push(para.slice(i,i+CHUNK));continue}
    part=part?part+' '+para:para;
   }
   if(part){const last=out[out.length-1];if(part.length<MIN_CHUNK&&last&&last.docId===doc.id&&last.heading===heading&&last.text.length+part.length<CHUNK*1.4)last.text+=' '+part;else push(part)}
  };
  for(const line of lines){const m=/^\s{0,3}(#{1,6})\s+(.*)$/.exec(line);if(m){flush();heading=plain(m[2]).trim();continue}buffer.push(line)}
  flush();
  if(!out.length&&(doc.title||'').trim())out.push({docId:doc.id,title:doc.title,heading:'',text:'',updatedAt:doc.updatedAt||''});
  return out;
 }

 function buildIndex(documents){
  const items=[];for(const d of documents||[])if(d&&d.id)items.push(...chunks(d));
  const df=new Map();let total=0;
  for(const c of items){c.terms=new Map();for(const t of tokens(c.heading+' '+c.text)){c.terms.set(t,(c.terms.get(t)||0)+1)}c.length=[...c.terms.values()].reduce((a,b)=>a+b,0)||1;total+=c.length;c.titleTerms=new Set(tokens(c.title));for(const t of c.terms.keys())df.set(t,(df.get(t)||0)+1)}
  return {items,df,avg:items.length?total/items.length:1};
 }

 function search(index,query,{limit=8,perDoc=3}={}){
  const q=[...new Set(tokens(query))];if(!q.length||!index.items.length)return [];
  const N=index.items.length,k1=1.2,b=0.75,phrase=String(query||'').toLowerCase().replace(/\s+/g,'');
  const scored=[];
  for(const c of index.items){
   let s=0,hits=0;
   for(const t of q){
    const f=c.terms.get(t)||0,titleHit=c.titleTerms.has(t);if(!f&&!titleHit)continue;hits++;
    const idf=Math.log(1+(N-(index.df.get(t)||0)+0.5)/((index.df.get(t)||0)+0.5));
    if(f)s+=idf*(f*(k1+1))/(f+k1*(1-b+b*c.length/index.avg));
    if(titleHit)s+=idf*0.6;
   }
   if(!s)continue;
   s*=0.5+0.5*hits/q.length;
   if(phrase.length>=2&&(c.title+c.heading+c.text).toLowerCase().replace(/\s+/g,'').includes(phrase))s*=1.5;
   scored.push({chunk:c,score:s});
  }
  scored.sort((a,b)=>b.score-a.score||String(b.chunk.updatedAt).localeCompare(String(a.chunk.updatedAt)));
  const perCount=new Map(),out=[];
  for(const r of scored){const n=perCount.get(r.chunk.docId)||0;if(n>=perDoc)continue;perCount.set(r.chunk.docId,n+1);out.push({docId:r.chunk.docId,title:r.chunk.title,heading:r.chunk.heading,text:r.chunk.text,score:Math.round(r.score*1000)/1000});if(out.length>=limit)break}
  return out;
 }

 // Ranges [start,end) of query words/bigrams inside text, merged, for highlighting with DOM nodes.
 function highlights(text,query){
  const lower=String(text||'').toLowerCase(),ranges=[];
  const words=[...new Set(String(query||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[])];
  const parts=new Set();for(const w of words){if(HANGUL.test(w)&&w.length>2){for(let i=0;i<w.length-1;i++)parts.add(w.slice(i,i+2));parts.add(w)}else if(w.length>=2||HANGUL.test(w))parts.add(w)}
  for(const p of parts){let i=lower.indexOf(p);while(i>=0){ranges.push([i,i+p.length]);i=lower.indexOf(p,i+p.length)}}
  ranges.sort((a,b)=>a[0]-b[0]);const merged=[];for(const r of ranges){const last=merged[merged.length-1];if(last&&r[0]<=last[1])last[1]=Math.max(last[1],r[1]);else merged.push([...r])}
  return merged;
 }

 const api={plain,tokens,chunks,buildIndex,search,highlights};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PortalDocSearch=api;
})(typeof globalThis!=='undefined'?globalThis:this);
