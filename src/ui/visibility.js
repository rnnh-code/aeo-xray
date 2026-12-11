export const visibilityJs = String.raw`(() => {
 const by=id=>document.getElementById(id);
 const el=(tag,text,cl)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cl)node.className=cl;return node;};
 const home=by('home'),result=by('result'),state=by('status');
 function links(parent,sources){
   for(const source of sources){
     let url;try{url=new URL(source.url);}catch{continue;}
     if(!['https:','http:'].includes(url.protocol))continue;
     const a=el('a',undefined,'source-link');
     a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';
     a.append(el('span',source.title||url.hostname,'source-title'),el('span',url.hostname.replace(/^www\./,''),'source-host'));
     parent.append(a);
   }
 }
 let revision=0;
 function getOutcome(r){
   if(r.outcome)return r.outcome;
   if(r.status==='product'){
     if(!Array.isArray(r.providers) || !r.providers.length)return 'unusable';
     return r.named?'appeared':'others';
   }
   return r.named?'appeared':'others';
 }
 function showQuestions(report,first){
   const panel=by('qa');
   const writer=report.status==='writer';
   const single=writer || report.status==='product';
   const host=by(single?'writer-qa':'business-qa');
   host.append(panel);panel.hidden=false;
   const next=single?null:report.answers.find(a=>a!==first);
   const suggested=writer?report.question.replace(/^Who writes about (.+)\?$/,'What publications cover $1?'):report.status==='product'?'Which brands are best known for '+report.item+'?':next?.question;
   const form=by('different-form'),open=by('different'),input=by('custom-question'),back=by('original');
   const stamp=d=>new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
   const heading=by(single?'writer-title':'title'),initialTitle=heading.textContent;
   const sub=by('writer-sub'),initialSub=sub?sub.textContent:'';
   const hero=by('writer-hero'),initialHeroClass=hero?hero.className:'';
   const badge=by('outcome-badge'),initialBadgeText=badge?badge.textContent:'',initialBadgeClass=badge?badge.className:'';
   const altsWrap=by('alt-wrap'),altsList=by('alt-list');
   function render(item,original){
     host.closest('section').classList.toggle('followup',!original);
     const itemOutcome=item.outcome || (original?getOutcome(report):'answer');
     if(original){
       heading.textContent=initialTitle;
       if(sub)sub.textContent=initialSub;
       if(hero && single)hero.className=initialHeroClass;
       if(badge && single){badge.textContent=initialBadgeText;badge.className=initialBadgeClass;badge.hidden=false;}
     }else if(single && item.outcome){
       if(hero)hero.className='hero hero-'+item.outcome;
       if(item.outcome==='appeared'){
         if(badge){badge.textContent='You appeared';badge.className='pill pill-appeared';}
         heading.textContent=(item.name||report.name)+' appeared for this question.';
       }else if(item.outcome==='unusable'){
         if(badge){badge.textContent='We couldn’t get a useful answer';badge.className='pill pill-unusable';}
         heading.textContent='We couldn’t get a useful answer.';
       }else{
         if(badge){badge.textContent='Others appeared';badge.className='pill pill-others';}
         heading.textContent='This answer named other businesses.';
       }
     }else{
       heading.textContent='Your next question';
       if(badge && single){badge.textContent='Follow-up check';badge.className='pill pill-neutral';badge.hidden=false;}
     }
     by('asked').textContent=item.question;
     const body=by('given');body.replaceChildren();
     if(itemOutcome==='unusable'){
       by('answer-label').textContent='Why this check stopped';
       const note=el('div',undefined,'unusable-box');
       note.append(el('p',item.unusableReason || report.unusableReason || 'The search service did not return relevant alternatives for this question, so we did not treat it as a competitor comparison.'));
       body.append(note);
     }else if(item.providers){
       const hasOwner=typeof item.ownerIndex==='number'?item.ownerIndex>=0:false;
       const index=hasOwner?item.ownerIndex:(report.status==='product' && original?(report.ownerIndex ?? item.providers.findIndex(v=>v.name===report.name)):-1);
       const featured=index>=0
         ?[item.providers[index],...item.providers.filter((_,i)=>i!==index).slice(0,2)]
         :item.providers.slice(0,3);
       const cards=el('div',undefined,'provider-list');
       for(const v of featured){
         const isOwner=index>=0 && v===item.providers[index];
         const row=el('div',undefined,'provider-card'+(isOwner?' provider-own':''));
         const head=el('div',undefined,'provider-head');
         head.append(el('strong',v.name));
         if(isOwner)head.append(el('span','You','you-tag'));
         row.append(head,el('p',v.reason,'provider-reason'));
         cards.append(row);
       }
       if(!featured.length)cards.append(el('p','No businesses were named in this answer.','muted'));
       body.append(cards);
       const rest=item.providers.filter(v=>!featured.includes(v));
       if(rest.length){
         const more=el('div',undefined,'chip-wrap');
         more.append(el('span','Also named ('+rest.length+')','chip-label'));
         const chips=el('div',undefined,'chips');
         for(const v of rest.slice(0,12))chips.append(el('span',v.name,'chip'));
         if(rest.length>12)chips.append(el('span','+'+(rest.length-12)+' more','chip chip-muted'));
         more.append(chips);
         body.append(more);
       }
       const totalCount=item.providers.length;
       by('answer-label').textContent=totalCount===1?'1 business named in the answer':totalCount+' businesses named in the answer';
     }else{
       const sentences=item.answer.match(/[^.!?]+[.!?]+(?:”|")?(?=\s|$)|[\s\S]+$/g);
       const excerpt=item.answer.length>420 && sentences?.length>2 ? sentences.slice(0,3).join('').trim() : item.answer;
       body.append(el('p',excerpt,'prose-answer'));
       by('answer-label').textContent=excerpt===item.answer?'Answer':'From the answer';
     }
     const detail=by('qa-detail');detail.open=false;const full=by('qa-full');full.replaceChildren();
     const detailProviders=(itemOutcome==='unusable' && Array.isArray(item.rawProviders))
       ?item.rawProviders
       :item.providers;
     if(detailProviders && detailProviders.length){
       if(itemOutcome==='unusable'){
         full.append(el('p','Raw names returned before relevance filtering:','muted'));
       }
       for(const v of detailProviders){
         const line=el('p',undefined,'full-entry');
         line.append(el('strong',v.name+'. '),document.createTextNode(v.reason));
         full.append(line);
       }
     }else if(item.answer){
       full.append(el('p',item.answer,'full-entry'));
     }else{
       full.append(el('p','No businesses were listed in the raw answer.','muted'));
     }
     const srcList=item.sources||[];
     if(srcList.length){
       full.append(el('p','Sources ('+srcList.length+')','full-subhead'));
       const wrap=el('div',undefined,'source-list');
       links(wrap,srcList);
       full.append(wrap);
     }
     by('qa-detail-label').textContent=srcList.length?'Full answer and '+srcList.length+' sources':'Full answer and sources';
     by('qa-date').textContent=(report.sample && (original || item.providers)?'Saved example':'Live search')+' · Tavily · '+stamp(item.date||report.date);
     back.hidden=original;form.hidden=true;open.hidden=false;by('qstatus').textContent='';
     by('qa-context').textContent=original?'':'This follow-up question is separate from the first check.';
     if(altsWrap && altsList){
       const alts=(Array.isArray(report.alternatives)?report.alternatives:[]).filter(q=>q.toLowerCase()!==item.question.toLowerCase());
       altsList.replaceChildren();
       for(const alt of alts){
         const b=el('button',alt,'alt-pill');
         b.type='button';
         b.onclick=()=>askQuestion(alt);
         altsList.append(b);
       }
       altsWrap.hidden=!alts.length;
     }
   }
   async function askQuestion(question){
     const turn=++revision;
     const existing=(single?[report]:report.answers).find(a=>a.question.toLowerCase()===question.toLowerCase());
     if(existing){render(existing,existing===first);by('asked').focus();return;}
     by('ask').disabled=true;input.disabled=true;
     if(altsList)for(const b of altsList.querySelectorAll('button'))b.disabled=true;
     by('qstatus').textContent='Checking “'+question+'”…';
     try{
       const query=new URLSearchParams({site:report.site,question});
       const response=await fetch('/api/visibility?'+query,{headers:{'X-AEO-Preview':'1'},cache:'no-store'});
       const message=await response.json();
       if(!response.ok || !message.report)throw Error(message.error||'The free search could not finish.');
       if(turn===revision){render(message.report,false);by('asked').focus();}
     }catch(error){if(turn===revision)by('qstatus').textContent=error instanceof TypeError?'The free search could not be reached. Please try again later.':error.message;}
     finally{
       if(turn===revision){
         by('ask').disabled=false;input.disabled=false;
         if(altsList)for(const b of altsList.querySelectorAll('button'))b.disabled=false;
       }
     }
   }
   render(first,true);
   open.onclick=()=>{form.hidden=false;open.hidden=true;input.value=suggested||'';input.focus();input.select();};
   by('cancel-question').onclick=()=>{revision++;input.disabled=false;by('ask').disabled=false;form.hidden=true;open.hidden=false;by('qstatus').textContent='';open.focus();};
   back.onclick=()=>{revision++;input.disabled=false;by('ask').disabled=false;render(first,true);by('asked').focus();};
   by('ask').disabled=false;input.disabled=false;
   form.onsubmit=async event=>{
     event.preventDefault();const question=input.value.trim();if(!question)return;
     await askQuestion(question);
   };
 }
 function display(r){
   revision++;
   home.hidden=true;
   const product=r.status==='product';
   const writer=r.status==='writer' || product;
   by('writer').hidden=!writer;
   if (writer) {
     result.hidden=true;by('skipped').hidden=true;
     by('writer-domain').textContent=r.site;
     by('single-type').textContent=r.sample?'Saved example':product?'Customer question check':'Reader question check';
     const outcome=getOutcome(r);
     const hero=by('writer-hero');
     hero.className='hero hero-'+outcome;
     const badge=by('outcome-badge');
     if(outcome==='appeared'){
       badge.textContent='You appeared';
       badge.className='pill pill-appeared';
       by('writer-title').textContent=r.name+' appeared for this question.';
       by('writer-sub').textContent=product
         ?'One search on Tavily included '+r.name+' among the options for this question.'
         :'One search on Tavily mentioned '+r.name+' directly for this question.';
     }else if(outcome==='unusable'){
       badge.textContent='We couldn’t get a useful answer';
       badge.className='pill pill-unusable';
       by('writer-title').textContent='We couldn’t get a useful answer.';
       by('writer-sub').textContent='This Tavily search did not return relevant alternatives for '+r.name+', so we did not show a competitor list.';
     }else{
       badge.textContent='Others appeared';
       badge.className='pill pill-others';
       by('writer-title').textContent='This answer named other businesses.';
       by('writer-sub').textContent=product
         ?'This single Tavily search named other options instead of '+r.name+'. Try another angle below to compare.'
         :'This single Tavily search named other writers instead of '+r.name+'.';
     }
     showQuestions(r,r);
     const tipBox=by('product-tip');
     const showTip=product && r.tip && (r.tip.finding || r.tip.action);
     tipBox.hidden=!showTip;
     if(showTip){
       by('tip-heading').textContent=r.tip.action?'One thing to check on your site':'What your homepage already shows';
       by('tip-finding').textContent=r.tip.finding||'';
       by('tip-action').textContent=r.tip.action||'';
       by('tip-action').hidden=!r.tip.action;
     }
     const review=r.review;
     by('writer-review').hidden=!review;
     if(review){
       const list=by('writer-pages');list.replaceChildren();
       for(const page of review.evidence){
         const p=el('p');p.append(el('strong',page.name));
         const publisher=new URL(page.url).hostname.replace(/^www\./,'');
         const a=el('a',page.title);a.href=page.url;a.target='_blank';a.rel='noopener noreferrer';
         p.append(document.createElement('br'),a,document.createTextNode(' · '+publisher));
         if(page.credit)p.append(document.createTextNode(' · '+page.credit));
         if(page.saved)p.append(document.createTextNode(' (Checked '+new Date(page.checked).toLocaleDateString('en-US',{month:'short',day:'numeric'})+')'));
         list.append(p);
       }
       if(!list.children.length)list.append(el('p','We couldn’t verify a writer credit on the cited pages.'));
       by('owner-finding').textContent=(review.ownSource?'Your site was among the search sources.':'Your site was absent from the search sources.')+(review.article?' Your homepage already features “'+review.article.title+'”. The link opens on '+new URL(review.article.url).hostname.replace(/^www\./,'')+'.':'');
       by('writer-action').textContent=review.action || 'We couldn’t read enough of your homepage to suggest a change.';
     }
     window.scrollTo(0,0);by('writer-title').focus({preventScroll:true});return;
   }
   const skipped=r.status==='skipped';
   result.hidden=skipped;by('skipped').hidden=!skipped;
   if(skipped){
     const personal=r.reason==='personal';
     by('skip-domain').textContent=r.site;
     by('skip-title').textContent=personal?'This is '+r.name+'’s personal website.':'We couldn’t confirm what this site offers.';
     by('skip-copy').textContent=personal?'We found your personal site, though we couldn’t identify a clear writing topic on the homepage for a reader question.':
       r.reason==='unreadable'?'We couldn’t read your homepage. Check the web address or try again later.':'We couldn’t verify a clear business name and matching offer on this homepage, so we stopped rather than guess.';
     by('intro-quote').textContent=r.description?'“'+r.description+'”':'';
     by('intro-source').hidden=!r.description;
     by('skip-title').focus();window.scrollTo(0,0);return;
   }
   const total=r.answers.length, name=r.profile.name;
   const date=new Date(r.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
   by('domain').textContent=r.site;
   by('multi-type').textContent=r.sample?'Saved example · 5 questions':'5-question comparison';
   by('title').textContent=name+' appeared in '+r.count+' of '+total+' answers.';
   by('identity-line').textContent=r.profile.description?'Your homepage describes '+name+' as offering '+r.profile.category+'.':'';
   by('scope').textContent=(r.sample?'Saved example · ':'')+'Tavily AI search · '+date+' · '+r.profile.market;
   by('rank').textContent=total<3?'Too few answers to give a rank.':r.rank?(r.tied?'Tied for #':'Ranked #')+r.rank+' among '+r.rows.length+' named '+(r.rows.length===1?'business.':'businesses.'):'Your name was absent from these answers.';
   by('partial').textContent=total<5?('Only '+total+' of 5 answers could be counted. '+r.stopped).trim():'';
   const bar=(row)=>{
     const own=row.name===name;
     const div=el('div',undefined,'bar-row'+(own?' own':''));
     const label=el('div',undefined,'bar-label'),n=el('strong',row.name);
     if(own)n.append(el('span','You','you-tag'));
     label.append(n,el('span',row.count+' / '+total,'bar-count'));
     const track=el('div',undefined,'track'),fill=el('i');fill.style.width=(100*row.count/total)+'%';track.append(fill);
     div.append(label,track);return div;
   };
   by('bars').replaceChildren();by('other-bars').replaceChildren();by('more-bars').open=false;
   r.rows.forEach((row,i)=>(i<4?by('bars'):by('other-bars')).append(bar(row)));
   if(!r.rows.length)by('bars').append(el('p','These answers named no businesses.','muted'));
   by('more-bars').hidden=r.rows.length<=4;
   by('more-label').textContent='See all '+r.rows.length+' businesses';
   const missed=r.answers.findIndex(a=>!a.namedOwner && a.providers.length);
   const shown=r.answers.findIndex(a=>a.namedOwner);
   const selected=missed>=0?missed:shown>=0?shown:0;
   const a=r.answers[selected];
   showQuestions(r,a);
   by('next-label').textContent=missed>=0?'What to check first':shown>=0?'What to keep clear':'What to check';
   by('next').textContent=a.check;
   by('source-note').textContent=r.linked+' of '+total+' answers listed your website as a search source.';
   by('evidence').replaceChildren();
   r.answers.forEach(a=>{
     const d=el('details'),head=el('summary');
     head.append(el('span',a.question,'ev-q'),el('span',a.namedOwner?'You appeared':'Not named','ev-tag'+(a.namedOwner?' ev-hit':'')));
     d.append(head);
     for(const v of a.providers){const p=el('p',undefined,'full-entry');p.append(el('strong',v.name+'. '),document.createTextNode(v.reason));d.append(p);}
     if(!a.providers.length)d.append(el('p','No businesses were named.','muted'));
     d.append(el('p','Search sources','full-subhead'));
     const list=el('div',undefined,'source-list');links(list,a.sources);d.append(list);by('evidence').append(d);
   });
   by('read').onclick=()=>{const d=by('evidence').children[selected];d.open=true;d.querySelector('summary').focus();d.scrollIntoView({block:'center'});};
   by('how-text').textContent='We used public information from '+name+'’s homepage to choose five customer questions. Each business listed as an option in an answer counts once per question. Equal counts share a rank. This is a snapshot from one search service.';
   by('peer-sources').replaceChildren();links(by('peer-sources'),r.profile.sources);
   window.scrollTo(0,0);by('title').focus({preventScroll:true});
 }
 function reset(){
   revision++;
   result.hidden=true;by('skipped').hidden=true;by('writer').hidden=true;home.hidden=false;by('site').focus();
   state.textContent='';by('error').textContent='';by('site').removeAttribute('aria-invalid');window.scrollTo(0,0);
 }
 let busy=false;
 const exampleButtons=['sample','bakery','writer-sample'];
 function setBusy(on){
   busy=on;
   by('go').disabled=on;by('site').disabled=on;
   for(const id of exampleButtons){const btn=by(id);if(btn)btn.disabled=on;}
   by('go').textContent=on?'Checking…':'Check my website →';
 }
 async function lookup(site,example){
   if(busy)return;
   setBusy(true);
   state.textContent='Reading your website…';by('error').textContent='';by('limit-fallback').hidden=true;by('site').removeAttribute('aria-invalid');
   try{
     const response=await fetch('/api/visibility?'+(example?'example='+example:'site='+encodeURIComponent(site)),{headers:{'X-AEO-Preview':'1'},cache:'no-store'});
     if(!response.ok){const msg=await response.json().catch(()=>({}));throw Error(msg.error||'Could not start this check. Please refresh and try again.');}
     const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',ready=false;
     while(true){
       const item=await reader.read();buffer+=decoder.decode(item.value,{stream:!item.done});
       const lines=buffer.split('\n');buffer=lines.pop();
       for(const line of lines){if(!line)continue;const msg=JSON.parse(line);
         if(msg.error)throw Error(msg.error);if(msg.message)state.textContent=msg.message;
         if(msg.report){display(msg.report);ready=true;}}
       if(item.done)break;
     }
     if(!ready)throw Error('The connection ended before a report was ready. Please try again.');
   }catch(e){
     const message=e instanceof TypeError?'Could not reach the server. Please try again in a moment.':e.message;
     by('error').textContent=message;
     by('limit-fallback').hidden=!/paused|unavailable|limit/i.test(message);
     by('site').setAttribute('aria-invalid','true');
   }finally{setBusy(false);state.textContent='';}
 }
 by('site').addEventListener('input',()=>{by('error').textContent='';by('limit-fallback').hidden=true;by('site').removeAttribute('aria-invalid');});
 by('form').onsubmit=e=>{e.preventDefault();const val=by('site').value.trim();if(!val){by('site').focus();return;}lookup(val);};
 by('sample').onclick=()=>{by('site').value='calendly.com';lookup('calendly.com','software');};
 by('bakery').onclick=()=>{by('site').value='magnoliabakery.com';lookup('magnoliabakery.com','bakery');};
 by('writer-sample').onclick=()=>{by('site').value='rainazar.com';lookup('rainazar.com','writer');};
 by('fallback-bakery').onclick=()=>by('bakery').click();
 by('fallback-software').onclick=()=>by('sample').click();
 by('again').onclick=reset;by('writer-again').onclick=reset;by('skip-again').onclick=reset;
 const snapshot=by('saved-report');
 if(location.hash==='#writer'){by('writer-sample').click();}
 else if(snapshot){display(JSON.parse(snapshot.textContent));by('again').hidden=true;by('offline-link').hidden=false;}
 else if(location.hash==='#bakery'){by('bakery').click();}
 else if(['#example','#software'].includes(location.hash)){by('sample').click();}
})();`;

export function visibilityHtml(){
return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Does AI mention you? · AEO X-Ray</title>
<style>
:root{
  --ink:#142f27;
  --ink-soft:#41564e;
  --green:#1c664b;
  --green-bg:#e5f4ec;
  --amber:#8a4f0c;
  --amber-bg:#fef2df;
  --slate:#475467;
  --slate-bg:#ecefe9;
  --line:#e1dfd5;
  --paper:#f7f5ee;
  --white:#ffffff;
  --pine:#12352b;
  --pine-2:#1c473a;
  --lime:#dff2a3;
  --serif:'Iowan Old Style','Palatino Linotype',Georgia,'Times New Roman',serif;
  --sans:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',system-ui,sans-serif;
  --ease-out:cubic-bezier(0.23,1,0.32,1);
  --shadow-card:0 1px 2px rgba(18,53,43,.04),0 10px 28px rgba(18,53,43,.05);
  --shadow-hero:0 18px 42px rgba(18,53,43,.14);
}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{color:var(--ink);background:var(--paper);font:16px/1.55 var(--sans);-webkit-font-smoothing:antialiased}
body{margin:0;min-height:100vh}
header{border-bottom:1px solid var(--line);background:rgba(247,245,238,.86);backdrop-filter:blur(10px);position:sticky;top:0;z-index:10}
header>div,main{max-width:960px;margin:auto;padding:0 28px}
header>div{height:64px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{display:inline-flex;align-items:center;gap:10px;font-size:18px;font-weight:700;letter-spacing:-.02em;color:var(--ink);text-decoration:none}
.brand b{background:var(--pine);color:var(--lime);width:30px;height:30px;display:grid;place-items:center;border-radius:8px;font-size:15px}
.nav-right{display:flex;align-items:center;gap:12px}
.nav-link{font-size:14px;font-weight:600;color:var(--ink-soft);text-decoration:none}
@media (hover:hover) and (pointer:fine){.nav-link:hover{color:var(--ink);text-decoration:underline;text-underline-offset:4px}}
.private{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-soft);background:#ebe9df;padding:5px 10px;border-radius:999px}
section{padding:38px 0 64px}
.entry-wrap{max-width:860px;margin:auto}
.entry{
  padding:clamp(28px,4.8vw,52px);
  background:radial-gradient(circle at 90% 12%,rgba(223,242,163,.16),transparent 48%),linear-gradient(155deg,var(--pine),#0d2820);
  color:var(--white);
  border-radius:24px;
  box-shadow:var(--shadow-hero);
}
.eyebrow{font-size:12px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:var(--green);margin:0 0 10px}
.entry .eyebrow{color:var(--lime)}
h1,h2,h3,p{margin:0}
h1{font:400 clamp(38px,5.4vw,64px)/1.04 var(--serif);letter-spacing:-.03em;outline:0}
h2{font:400 clamp(22px,2.4vw,29px)/1.18 var(--serif);letter-spacing:-.02em}
.lede{font-size:18px;line-height:1.5;max-width:54ch;margin:14px 0 28px;color:#dce8e0}
.form-label{display:block;margin-bottom:8px;font-size:14px;font-weight:600;color:#e6f0e8}
form .controls{display:flex;gap:10px;align-items:stretch}
input{
  min-width:0;flex:1;font:inherit;font-size:max(1rem,1em);min-height:52px;
  padding:12px 16px;border:1.5px solid rgba(255,255,255,.22);background:#fffef9;color:var(--ink);
  border-radius:12px;transition:border-color 160ms ease,box-shadow 160ms ease;
}
input::placeholder{color:#7c8f86}
input:focus-visible{outline:none;border-color:var(--lime);box-shadow:0 0 0 3px rgba(223,242,163,.42)}
input[aria-invalid="true"]{border-color:#f5b77b}
button,.btn{
  font:600 15px/1.2 var(--sans);cursor:pointer;border:0;border-radius:12px;min-height:52px;
  padding:12px 22px;background:var(--lime);color:var(--pine);white-space:nowrap;
  transition:transform 160ms var(--ease-out),filter 160ms ease,background-color 160ms ease;
}
button:active,.btn:active{transform:scale(.97)}
@media (hover:hover) and (pointer:fine){
  button:hover:not(:disabled),.btn:hover{filter:brightness(.95)}
}
button:disabled{cursor:wait;opacity:.72}
:focus-visible{outline:3px solid #d89a2b;outline-offset:3px}
#status:not(:empty),#error:not(:empty){display:flex;align-items:center;gap:9px;margin-top:16px;font-size:14px;font-weight:500}
#status:not(:empty){color:#e2efe5}
#status:not(:empty)::before{content:'';width:9px;height:9px;border-radius:50%;background:var(--lime);flex-shrink:0;animation:pulse 1.2s ease-in-out infinite}
#error:not(:empty){color:#ffe0a8;background:rgba(0,0,0,.22);padding:10px 14px;border-radius:10px}
@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(.82)}}
.sample-bar{
  display:flex;gap:10px;align-items:center;flex-wrap:wrap;
  margin:20px 2px 0;padding:14px 18px;background:var(--white);border:1px solid var(--line);border-radius:16px;
  box-shadow:var(--shadow-card);font-size:14px;color:var(--ink-soft);
}
.sample-title{font-weight:600;color:var(--ink);margin-right:4px}
.sample-pill{
  min-height:36px;padding:7px 14px;border-radius:999px;background:var(--paper);color:var(--ink);
  border:1px solid var(--line);font-size:14px;font-weight:600;
}
.sample-pill small{font-weight:500;color:var(--ink-soft);margin-left:5px}
@media (hover:hover) and (pointer:fine){
  .sample-pill:hover:not(:disabled){background:#ece9dd;filter:none}
}
.method{margin:24px 2px 0;padding:16px 20px;background:rgba(255,255,255,.6);border:1px solid var(--line);border-radius:16px}
.method p{max-width:68ch;font-size:14px;color:var(--ink-soft);margin-top:10px;line-height:1.6}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;font-size:14px;color:var(--ink-soft)}
.domain-chip{font-weight:700;color:var(--ink);font-size:15px}
.hero{
  border-radius:22px;background:var(--pine);color:var(--white);
  padding:clamp(24px,3.6vw,36px);box-shadow:var(--shadow-hero);
  transition:opacity 240ms var(--ease-out);
}
.hero-appeared{background:radial-gradient(circle at 92% 10%,rgba(223,242,163,.2),transparent 50%),linear-gradient(155deg,#123b2e,#0e2d23)}
.hero-others{background:radial-gradient(circle at 92% 10%,rgba(253,221,167,.14),transparent 50%),linear-gradient(155deg,#1b3532,#142826)}
.hero-unusable{background:linear-gradient(155deg,#2d3538,#212729)}
.hero h1{font-size:clamp(30px,4vw,48px);line-height:1.08;margin-top:12px}
.hero-sub{margin-top:10px;font-size:16px;color:#d6e3db;max-width:62ch;line-height:1.5}
.pill{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;padding:6px 12px;border-radius:999px}
.pill::before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
.pill-appeared{background:var(--lime);color:#113327}
.pill-others{background:#fde7c2;color:#6e3d05}
.pill-unusable{background:#dfe4e6;color:#2c3539}
.pill-neutral{background:rgba(255,255,255,.16);color:#f3f6f4}
.rank{font-size:19px;font-weight:600;color:var(--lime);margin-top:12px}
.scope{font-size:13px;color:#cadad0;margin-top:10px}
#partial:not(:empty){margin-top:10px;color:#ffe1a8;font-size:14px}
#qa{
  background:var(--white);color:var(--ink);border:1px solid var(--line);border-radius:18px;
  padding:clamp(20px,3vw,30px);margin-top:22px;box-shadow:var(--shadow-card);
}
#qa .eyebrow{margin-bottom:6px}
#qa h2{font:400 clamp(22px,2.8vw,34px)/1.16 var(--serif);letter-spacing:-.025em;margin:0 0 20px;max-width:36ch;color:var(--ink)}
.qa-divider{height:1px;background:var(--line);margin:0 0 18px}
.provider-list{display:grid;gap:10px;margin:10px 0 4px}
.provider-card{
  padding:14px 16px;border-radius:13px;border:1px solid var(--line);background:#fbfaf6;
  animation:fadeUp 160ms var(--ease-out) both;
}
.provider-card:nth-child(2){animation-delay:25ms}
.provider-card:nth-child(3){animation-delay:50ms}
.provider-own{background:var(--green-bg);border-color:#9fd3b9}
.provider-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:16px}
.provider-reason{margin-top:4px;font-size:14px;color:var(--ink-soft);line-height:1.48}
.you-tag{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:2px 8px;border-radius:999px;background:var(--green);color:#fff}
.chip-wrap{margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)}
.chip-label{display:block;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-soft);margin-bottom:8px}
.chips{display:flex;flex-wrap:wrap;gap:7px}
.chip{font-size:13px;font-weight:600;padding:5px 11px;border-radius:999px;background:var(--paper);border:1px solid var(--line);color:var(--ink)}
.chip-muted{color:var(--ink-soft);background:transparent}
.unusable-box{padding:16px 18px;border-radius:13px;background:#f3f4f1;border:1px solid #d9ddd5;color:var(--ink);font-size:15px;line-height:1.55}
.prose-answer{font-size:16px;line-height:1.6;color:var(--ink);max-width:66ch}
.muted{color:var(--ink-soft);font-size:14px}
#qa .scope,#qa-context{font-size:13px;color:var(--ink-soft);margin-top:14px}
#qa-context:empty,#qstatus:empty,#partial:empty,.scope:empty{display:none}
.alt-wrap{margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
.alt-list{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.alt-pill{
  min-height:38px;padding:8px 13px;border-radius:10px;background:var(--paper);color:var(--ink);
  border:1px solid var(--line);font-size:13px;font-weight:600;white-space:normal;text-align:left;line-height:1.35;
}
@media (hover:hover) and (pointer:fine){.alt-pill:hover:not(:disabled){background:#eae7db;filter:none}}
.limit-box{margin-top:12px;padding:12px 14px;border-radius:12px;background:rgba(255,255,255,.1);display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:14px;color:#edf5ef}
.limit-box button{min-height:36px;padding:6px 12px;font-size:13px;border-radius:999px}
.qa-actions{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-top:14px}
#different,#ask{background:var(--pine);color:#fff;min-height:44px;padding:10px 18px;font-size:14px;border-radius:10px}
.linkbtn{
  background:transparent;color:var(--ink);min-height:40px;padding:6px 4px;border:0;border-radius:6px;
  font-size:14px;font-weight:600;text-decoration:underline;text-underline-offset:4px;
}
#different-form{margin-top:14px;padding:16px;background:var(--paper);border:1px solid var(--line);border-radius:14px}
#different-form label{display:block;font-size:14px;font-weight:700;margin-bottom:6px;color:var(--ink)}
#different-form input{width:100%;margin:0 0 10px;border-color:#c6c9be;min-height:46px}
#different-form .form-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
#qstatus{margin-top:10px;font-size:14px;color:var(--green);font-weight:600}
details{margin-top:14px}
summary{
  cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;
  padding:10px 0;font-weight:600;font-size:14px;color:var(--ink);
}
summary::-webkit-details-marker{display:none}
summary::before{
  content:'';width:8px;height:8px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;
  transform:rotate(-45deg);transition:transform 180ms var(--ease-out);flex-shrink:0;margin-right:2px;
}
details[open]>summary::before{transform:rotate(45deg)}
details::details-content{interpolate-size:allow-keywords;overflow:clip;contain:layout}
details:not([open])::details-content{block-size:0}
@media (prefers-reduced-motion:no-preference){
  details::details-content{transition:block-size 220ms var(--ease-out),content-visibility 220ms allow-discrete}
}
#qa-detail{margin-top:16px;padding-top:12px;border-top:1px solid var(--line)}
#qa-full{padding:6px 0 4px}
.full-entry{font-size:14px;line-height:1.55;margin:8px 0;color:var(--ink)}
.full-subhead{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-soft);margin:14px 0 8px}
.source-list{display:grid;gap:6px;margin-bottom:8px}
.source-link{
  display:flex;justify-content:space-between;align-items:baseline;gap:12px;
  padding:8px 11px;border-radius:9px;background:var(--paper);border:1px solid var(--line);
  text-decoration:none;color:var(--ink);font-size:13px;transition:background-color 140ms ease;
}
@media (hover:hover) and (pointer:fine){.source-link:hover{background:#ece9dd}}
.source-title{font-weight:600;color:var(--green);overflow-wrap:anywhere}
.source-host{font-size:12px;color:var(--ink-soft);white-space:nowrap;flex-shrink:0}
.grid{display:grid;grid-template-columns:1.15fr 1fr;gap:16px;margin:18px 0;align-items:start}
.card,.side{background:var(--white);border:1px solid var(--line);border-radius:18px;padding:22px 26px;box-shadow:var(--shadow-card);margin-top:16px}
.grid .card,.grid .side{margin-top:0}
.side{background:#eef4e6;border-color:#d4e0c5}
.card h2,.side h2{font-size:21px;margin-bottom:8px}
.hint{font-size:14px;color:var(--ink-soft);margin:0 0 10px;line-height:1.5}
.tip-action{font-size:15px;font-weight:600;color:var(--ink);line-height:1.5}
.bar-row{margin:12px 0 0}
.bar-label{display:flex;justify-content:space-between;align-items:center;font-size:14px;gap:10px}
.bar-label strong{display:inline-flex;align-items:center;gap:7px}
.bar-count{font-variant-numeric:tabular-nums;color:var(--ink-soft);font-weight:600;white-space:nowrap}
.track{height:8px;background:#e6e8df;border-radius:999px;margin-top:5px;overflow:hidden}
.track i{display:block;height:100%;background:#93a99a;border-radius:999px}
.own .track i{background:var(--green)}
.evidence{margin-top:24px;background:var(--white);border:1px solid var(--line);border-radius:18px;padding:22px 26px;box-shadow:var(--shadow-card)}
.evidence details{border-bottom:1px solid var(--line);margin-top:0;padding:4px 0}
.evidence details:last-child{border-bottom:0}
.evidence summary{justify-content:space-between}
.ev-q{flex:1}
.ev-tag{font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--paper);color:var(--ink-soft);white-space:nowrap}
.ev-hit{background:var(--green-bg);color:var(--green)}
.how{margin:16px 0 22px;padding:14px 20px;background:rgba(255,255,255,.7);border:1px solid var(--line);border-radius:16px}
.how p{font-size:14px;color:var(--ink-soft);margin:8px 0;line-height:1.55}
.writer-pages p{font-size:15px;line-height:1.48;margin:12px 0}
.writer-pages a{color:var(--green);font-weight:600}
.action-row{margin-top:22px;display:flex;gap:12px;flex-wrap:wrap;align-items:center}
.action{background:var(--pine);color:#fff;min-height:46px;padding:11px 20px;font-size:15px}
.btn{display:inline-flex;align-items:center;text-decoration:none}
.question{font:400 22px/1.25 var(--serif);margin:6px 0 4px}
.hero>#identity-line{display:none}
.followup #writer-review,.followup #product-tip,.followup .grid,.followup .evidence,.followup>.how,.followup #rank,.followup #identity-line,.followup #scope,.followup #partial,.followup .hero-sub{display:none}
@keyframes fadeUp{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
@media (prefers-reduced-motion:reduce){
  *{animation-duration:.01ms!important;transition-duration:.01ms!important}
}
@media (max-width:720px){
  header>div,main{padding:0 16px}
  header>div{height:58px}
  section{padding:22px 0 44px}
  .entry,.hero,.card,.side,.evidence{padding:20px}
  .entry{border-radius:18px}
  .controls{flex-direction:column}
  .controls button{width:100%}
  .grid{grid-template-columns:1fr}
  .top{flex-wrap:wrap;gap:6px}
  .source-link{flex-direction:column;gap:2px}
}
</style>
</head>
<body>
<header><div><a class="brand" href="/"><b aria-hidden="true">↗</b>AEO X-Ray</a><div class="nav-right"><a class="nav-link" href="/">AI readability check</a><span class="private">Beta</span></div></div></header>
<main>
<section id="home">
  <div class="entry-wrap">
    <div class="entry">
      <p class="eyebrow">AI visibility check</p>
      <h1>Does AI mention you?</h1>
      <p class="lede">Enter one website to see one real question a customer would ask, who appears in the answer, and the sources behind it.</p>
      <form id="form" novalidate>
        <label class="form-label" for="site">Website address</label>
        <div class="controls">
          <input id="site" name="site" maxlength="254" required inputmode="url" autocomplete="url" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" aria-describedby="error" placeholder="e.g. tentree.com">
          <button id="go" type="submit">Check my website →</button>
        </div>
      </form>
      <p id="status" role="status" aria-live="polite"></p>
      <p id="error" role="alert"></p>
      <div id="limit-fallback" class="limit-box" hidden>
        <span>Explore a saved report while free search resets:</span>
        <button type="button" id="fallback-bakery">Bakery (saved)</button>
        <button type="button" id="fallback-software">Software (saved)</button>
      </div>
    </div>
    <div class="sample-bar">
      <span class="sample-title">Saved examples:</span>
      <button type="button" class="sample-pill" id="bakery">Bakery <small>saved</small></button>
      <button type="button" class="sample-pill" id="sample">Software <small>saved</small></button>
      <button type="button" class="sample-pill" id="writer-sample">Writer <small>saved</small></button>
    </div>
    <details class="method">
      <summary>How this check works</summary>
      <p>We read your homepage first to understand what you offer and where you serve customers. Then we ask one unbranded question a real customer or reader would ask, without putting your name in the prompt. If the search returns off-topic results, we say we couldn’t get a useful answer instead of faking a competitor list. New live checks pause when free search runs out.</p>
    </details>
  </div>
</section>

<section id="writer" hidden>
  <div class="entry-wrap">
    <div class="top"><span id="writer-domain" class="domain-chip"></span><span id="single-type">Customer question check</span></div>
    <div id="writer-hero" class="hero">
      <span id="outcome-badge" class="pill"></span>
      <h1 tabindex="-1" id="writer-title"></h1>
      <p id="writer-sub" class="hero-sub"></p>
      <div id="writer-qa"></div>
    </div>
    <article id="product-tip" class="side" hidden>
      <h2 id="tip-heading">One thing to check on your site</h2>
      <p class="hint" id="tip-finding"></p>
      <p class="tip-action" id="tip-action"></p>
    </article>
    <div id="writer-review" hidden>
      <article class="card">
        <h2>What the cited pages show</h2>
        <div class="writer-pages" id="writer-pages"></div>
        <p class="hint">The search service doesn’t explain how it chose these names.</p>
      </article>
      <article class="side">
        <h2>One thing to try</h2>
        <p class="hint" id="owner-finding"></p>
        <p class="tip-action" id="writer-action"></p>
      </article>
    </div>
    <div class="action-row">
      <button type="button" class="action" id="writer-again">Check another website →</button>
    </div>
  </div>
</section>

<section id="skipped" hidden>
  <div class="entry-wrap">
    <div class="top"><span id="skip-domain" class="domain-chip"></span><span>Check skipped</span></div>
    <div class="hero hero-unusable">
      <span class="pill pill-unusable">Check skipped</span>
      <h1 id="skip-title" tabindex="-1"></h1>
    </div>
    <article class="card">
      <h2>Why we stopped</h2>
      <p id="skip-copy" class="hint" style="margin-top:8px;color:var(--ink)"></p>
      <div id="intro-source" style="margin-top:18px">
        <p class="eyebrow">From your homepage</p>
        <p class="question" id="intro-quote"></p>
      </div>
    </article>
    <div class="action-row">
      <button type="button" class="action" id="skip-again">Check another website →</button>
    </div>
  </div>
</section>

<section id="result" hidden>
  <div class="entry-wrap">
    <div class="top"><span id="domain" class="domain-chip"></span><span id="multi-type">5-question comparison</span></div>
    <div class="hero hero-appeared">
      <span class="pill pill-appeared">Multi-question snapshot</span>
      <h1 id="title" tabindex="-1"></h1>
      <p class="rank" id="rank"></p>
      <p class="scope" id="identity-line"></p>
      <p class="scope" id="scope"></p>
      <p id="partial"></p>
      <div id="business-qa"></div>
    </div>
    <div class="grid">
      <article class="side action-card">
        <h2 id="next-label"></h2>
        <p id="next" class="tip-action"></p>
        <button type="button" class="linkbtn" id="read">See this answer below ↓</button>
      </article>
      <article class="card">
        <h2>Who showed up?</h2>
        <p class="hint">Number of answers naming each business once</p>
        <div id="bars"></div>
        <details id="more-bars"><summary id="more-label"></summary><div id="other-bars"></div></details>
      </article>
    </div>
    <div class="evidence">
      <h2>All five answers</h2>
      <div id="evidence"></div>
    </div>
    <details class="how">
      <summary>How were these questions and counts calculated?</summary>
      <p id="how-text"></p>
      <p id="source-note"></p>
      <div class="source-list" id="peer-sources"></div>
    </details>
    <div class="action-row">
      <button type="button" class="action" id="again">Check another website →</button>
      <a id="offline-link" class="btn action" href="/visibility" hidden>Open the live checker →</a>
    </div>
  </div>
</section>

<article id="qa" hidden aria-labelledby="asked">
  <p class="eyebrow">Question asked</p>
  <h2 id="asked" tabindex="-1"></h2>
  <div class="qa-divider"></div>
  <p class="eyebrow" id="answer-label"></p>
  <div id="given"></div>
  <p class="scope" id="qa-date"></p>
  <p id="qa-context"></p>
  <div id="alt-wrap" class="alt-wrap" hidden>
    <p class="eyebrow">Try another angle</p>
    <div id="alt-list" class="alt-list"></div>
  </div>
  <div class="qa-actions">
    <button type="button" id="different">Ask your own question</button>
    <button type="button" class="linkbtn" id="original" hidden>Back to first question</button>
  </div>
  <form id="different-form" hidden>
    <label for="custom-question">Ask your own customer question</label>
    <input id="custom-question" name="question" required maxlength="240" autocomplete="off" enterkeyhint="search">
    <div class="form-row">
      <button id="ask" type="submit">Check this question</button>
      <button class="linkbtn" id="cancel-question" type="button">Cancel</button>
    </div>
  </form>
  <p role="status" aria-live="polite" id="qstatus"></p>
  <details id="qa-detail">
    <summary id="qa-detail-label">Full answer and sources</summary>
    <div id="qa-full"></div>
  </details>
</article>
</main>
<script src="/visibility.js" defer></script>
</body>
</html>`;
}
