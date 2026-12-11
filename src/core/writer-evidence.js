import { parseHtmlDocument } from './parser.js';
import { readHomepage, readPublicPage } from './site-identity.js';

const words = s => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const normalized = s => words(s).join(' ');
const host = url => new URL(url).hostname.replace(/^www\./,'');
const topicWords = question => words(question.replace(/^who writes about /i,'')).filter(w=>!['how','what','and','the','people','with','are','for','about','that','when'].includes(w)).map(w=>w==='shopping'?'shop':w);
function matchesTopic(title,topics) {
  const tokens=words(title);
  return topics.filter(t=>tokens.some(w=>w===t || (t==='shop' && ['shopping','shoppers','shops'].includes(w)))).length;
}

function ownerArticle(page,report) {
  if(!page?.ok) return null;
  const doc=parseHtmlDocument(page.text,page.rawBytes);
  const nodes=doc.jsonLd.blocks.flatMap(n=>n['@graph'] || n);
  const person=nodes.find(n=>n['@type']==='ProfilePage')?.mainEntity;
  if(!person || ![person.name,person.alternateName].flat().includes(report.name)) return null;
  const topics=topicWords(report.question);
  const articles=nodes.filter(n=>['Article','BlogPosting'].includes(n['@type']) && typeof n.headline==='string' && typeof n.url==='string' && /^https?:\/\//i.test(n.url) &&
    doc.plainTextFull.includes(n.headline) && [n.author].flat().some(a=>a && ((person['@id'] && a['@id']===person['@id']) || a.name===person.name || a.name===report.name)));
  return articles.map(a=>({title:a.headline,url:a.url,score:matchesTopic(a.headline,topics)})).filter(a=>a.score>0).sort((a,b)=>b.score-a.score)[0] || null;
}

function sourceCandidates(report) {
  const names=[...new Set(report.answer.match(/\b\p{Lu}[\p{L}’'-]+(?: \p{Lu}[\p{L}’'-]+){1,3}\b/gu) || [])];
  const matches=[];
  for (const source of report.sources) {
    const path=normalized(new URL(source.url).pathname);
    const label=normalized(source.title);
    for(const name of names) {
      const key=normalized(name),surname=key.split(' ').at(-1);
      if(name===report.name || !(label.includes(key) || path.split(' ').includes(surname))) continue;
      matches.push({source,name});break;
    }
  }
  return matches.slice(0,4);
}
async function verify({source,name},read,topics) {
  const page=await read(source.url);
  if (!page?.ok) return null;
  const doc=parseHtmlDocument(page.text,page.rawBytes);
  const title=doc.headings.h1s.find(h=>matchesTopic(h,topics)) || doc.meta.ogTitle || doc.meta.title;
  if(!title || !matchesTopic(title,topics)) return null;
  const text=doc.plainTextFull.replace(/\s+/g,' ');
  const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const credit=text.match(new RegExp('(?:co[- ]authored by|written by|authored by|by)\\s+'+escaped+'\\b|'+escaped+'\\s+(?:writes for|wrote for|writes about)\\s+[^|.?!]{1,50}','i'));
  if(!credit) return null;
  return {name,title,url:page.finalUrl,credit:credit[0].toLowerCase().startsWith('co-authored by')?'Credited as a co-author.':null};
}

export async function reviewWriter(report, readSource=readPublicPage, readSite=readHomepage,previous=[]) {
  const candidates=sourceCandidates(report);
  const [pages,homepage]=await Promise.all([
    Promise.allSettled(candidates.map(async c=>{
      const current=await verify(c,readSource,topicWords(report.question)).catch(()=>null);
      if(current) return {...current,sourceUrl:c.source.url,checked:new Date().toISOString()};
      const saved=previous.find(p=>p.sourceUrl===c.source.url && p.name===c.name && p.checked);
      return saved?{...saved,saved:true}:null;
    })),
    readSite(report.site).catch(()=>null)
  ]);
  const seen=new Set();
  const evidence=pages.flatMap(r=>r.status==='fulfilled' && r.value?[r.value]:[]).filter(p=>!seen.has(p.name) && seen.add(p.name));
  const article=ownerArticle(homepage,report);
  const ownSource=report.sources.some(s=>host(s.url)===report.site || host(s.url).endsWith('.'+report.site));
  let action=null;
  if(article) {
    const where=host(article.url);
    action=where===report.site?'On your article “'+article.title+'”, check that your byline appears next to the headline.':
      'Give “'+article.title+'” a short page on '+report.site+' with your byline, your main point, and a link to the full essay.';
  } else if(homepage?.ok) {
    action='Feature one essay that answers this question on your homepage, with its title and your name together.';
  }
  return {evidence,ownSource,article,action};
}
