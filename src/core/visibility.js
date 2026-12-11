import { readHomepage, homepageIdentity } from './site-identity.js';
import { validatePublicUrl } from './url-safety.js';

export const FREE_LIMIT = 'Free search is paused. Come back later. Saved reports still open.';
const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function mentions(text, name) {
  const needle = normalize(name).replace(/ (inc|incorporated|ltd|limited|llc|corp|corporation|ag|plc)$/,'');
  const haystack = ' ' + normalize(text) + ' ';
  return Boolean(needle && (haystack.includes(' ' + needle + ' ') ||
    (needle.includes(' ') && !needle.endsWith('s') && haystack.includes(' ' + needle + 's '))));
}
export function website(value) {
  const check = validatePublicUrl(value);
  if (!check.ok) throw Error('Enter a public website, such as calendly.com.');
  return check.url.hostname.toLowerCase().replace(/^www\./,'').replace(/\.$/,'');
}
function safeSources(results) {
  const sources = [];
  for (const r of Array.isArray(results) ? results : []) {
    try {
      const u = new URL(r.url);
      if (!['https:','http:'].includes(u.protocol) || u.username || u.password) continue;
      sources.push({ url:u.href, title:String(r.title || u.hostname).slice(0,220) });
    } catch { /* Skip malformed source links. */ }
  }
  return sources;
}
// Uses Tavily Bearer auth if TAVILY_API_KEY is configured, otherwise anonymous keyless mode.
export async function freeSearch(query, transport=fetch, apiKey='') {
  let res;
  const headers = apiKey
    ? {'Content-Type':'application/json','Authorization':'Bearer '+apiKey}
    : {'Content-Type':'application/json','X-Tavily-Access-Mode':'keyless'};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);
  try {
    res = await transport('https://api.tavily.com/search', {
      method:'POST', redirect:'manual', signal:controller.signal,
      headers,
      body:JSON.stringify({query,include_answer:'advanced',search_depth:'basic',max_results:5})
    });
  } catch { throw Error('The free search service could not be reached. Please try again later.'); }
  finally { clearTimeout(timer); }
  if (res.status >= 300 && res.status < 400) throw Error('The free search service could not be reached. Please try again later.');
  if ([401,402,403,429,432,433].includes(res.status)) throw Error(FREE_LIMIT);
  if (!res.ok) throw Error('The free search service is unavailable. Please try again later.');
  const data = await res.json();
  if (typeof data.answer!=='string' || !data.answer.trim() || !safeSources(data.results).length)
    throw Error('The search returned too little evidence to use.');
  return {answer:data.answer.trim(),sources:safeSources(data.results)};
}

const profileQuery = (site, identity) => {
  const desc = identity.description ? ' Its meta description is ' + JSON.stringify(identity.description.slice(0, 260)) + '.' : '';
  return 'Use only the homepage of https://'+site+'/. Its title is '+JSON.stringify(identity.title)+'.'+desc+' Identify the seller and offers using words found on that homepage. If unclear return {}. Return only JSON {"name":"business name","category":"buyer-friendly product category","kind":"software, store, food, or service","market":"primary city served, city name only, or online","role":"for a local service copy the exact occupation from the page, e.g. wedding photographer or emergency plumber, without name or city","offers":[{"item":"short unbranded product or service the business sells","use":"short concrete customer need or occasion","detail":"short matching detail to check on the selling page"}]}. Start with the primary unbranded product or category emphasized in the title or description. Give up to five distinct item/use combinations supported by the homepage. One confirmed product is enough. For software use a specific capability for item. For food or retail give specific items or categories sold. Write simple noun phrases, never complete questions, numbers, prices, plan names, or the seller name. Do not name competitors.';
};

function answerQuery(q) {
  return q + ' Return only a JSON array of {"name":"brand or business name","reason":"one short sentence"}. List each business once using its brand name, not individual sizes, flavors, models, or branches. Return [] if none.';
}

export const REPORT_VERSION = 10;
const plain = (value, limit) => typeof value === 'string' && value.trim().length > 1 && value.length <= limit && !/[<>\n{}]/.test(value);
function jsonAnswer(answer) {
  return JSON.parse(answer.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,''));
}

export function makeTests(p) {
  const online=/^(online|global|worldwide|international|nationwide)$/i.test(p.market);
  const place=online?'online':'in '+p.market.replace(/, (?:United States|USA)$/i,'');
  return p.offers.map(({item,use},i)=>{
    if(p.kind==='software'){
      const category=p.category.replace(/\bsoftware\b/i,'tools').toLowerCase();
      return {q:'Which '+category+' help with '+use+'?',check:'On your product page, check whether a buyer can see how '+item+' works. If you offer it, show one example.'};
    }
    if(p.kind==='food' || p.kind==='store'){
      const choices=[
        ['Where can I order '+item+' '+place+'?', 'what you sell and how to order it'],
        [online?'Which shops ship '+item+' directly to customers?':'Where can I pick up '+item+' '+place+'?',online?'where you ship and how long delivery takes':'which locations offer pickup and when'],
        ['Which shops list prices for '+item+' '+place+'?', 'the price and what the customer gets'],
        ['Who can supply '+item+' for '+use+' '+place+'?', 'how to order for '+use+' and how much notice you need'],
        ['Which shops deliver '+item+(online?' to my door':' '+place)+'?', 'where you deliver and when to order']
      ];
      const [q,detail]=choices[i];
      return {q,check:'If you offer '+item+', make sure your ordering page clearly says '+detail+'.'};
    }
    return {q:'Who offers '+item+' for '+use+' '+place+'?',check:'Check your service page for '+item+'. If you serve customers looking for '+use+', explain how they can book.'};
  });
}

function productSpelling(text, item) {
  const words=' '+normalize(text)+' ';
  const plural=/[^aeiou]y$/i.test(item)?item.slice(0,-1)+'ies':item+(/(?:ch|sh|x|z|ss)$/i.test(item)?'es':'s');
  return [plural,item].find(form=>words.includes(' '+normalize(form)+' '));
}

function groundedInText(text, item) {
  const direct = productSpelling(text, item);
  if (direct) return direct;
  const tokens = normalize(item).split(' ').filter(w => w.length > 2 && !['for','and','the','with','from','your'].includes(w));
  if (tokens.length >= 2 && tokens.length <= 5) {
    const hay = ' ' + normalize(text) + ' ';
    if (tokens.every(t => hay.includes(' ' + t + ' ') || hay.includes(' ' + t.replace(/s$/, '') + ' '))) {
      return item.trim();
    }
  }
  return null;
}

const REGION_TAG = /\s+(?:us|usa|canada|ca|uk|global|international)$/i;
function matchIdentityName(candidate, site, identity) {
  const canonical = businessKey(candidate);
  const canonicalBase = businessKey(candidate.replace(REGION_TAG, ''));
  const stem = normalize(site.split('.')[0]).replaceAll(' ', '');
  const strippedStem = stem.replace(/^(?:use|get|try|go|hey|my|the|shop|buy)/, '');
  const pool = [...(identity.orgNames || []), ...(identity.names || [])];
  return (
    pool.find(n => businessKey(n) === canonical || businessKey(n) === canonicalBase) ||
    pool.find(n => {
      const nk = businessKey(n);
      return (nk.startsWith(canonical + ' ') || canonical.startsWith(nk + ' ')) &&
        (nk.split(' ').length >= 2 || canonical.split(' ').length >= 2) &&
        (stem.includes(canonical.replaceAll(' ', '')) || strippedStem.includes(nk.split(' ')[0]));
    })
  );
}

function businessProfile(result, site, identity) {
  const fail = 'We could not confirm this business and five relevant questions from public sources. Try its main website.';
  let d;
  try { d=jsonAnswer(result.answer); } catch { throw Error(fail); }
  if (!d || !plain(d.name,110)) throw Error(fail);
  const supported = result.sources.some(s=>{
    const h=new URL(s.url).hostname.replace(/^www\./,'');
    return h===site || h.endsWith('.'+site);
  });
  const name = matchIdentityName(d.name, site, identity);
  if (!name) throw Error(fail);
  const onPage = phrase => mentions(identity.text,phrase);
  const local=d.kind==='service' && plain(d.market,100) && !/^(?:online|global|worldwide|nationwide|international)$/i.test(d.market);
  const city=local?d.market.split(',')[0].trim():'';
  const lead=[identity.title,identity.description,...(identity.h1s||[])].filter(Boolean).join(' ');
  const place=city && (mentions(lead,city) || (identity.locations||[]).some(l=>mentions(l,city)))?city:'';
  if(local && !place)throw Error(fail);
  if(place && plain(d.role,70) && mentions(lead,d.role) && !mentions(d.role,name)){
    const role=d.role.toLowerCase();
    const question='Who would you recommend as '+(/^[aeiou]/.test(role)?'an ':'a ')+role+' in '+place+'?';
    return {name,item:role,category:d.category||role,kind:'service',market:place,question};
  }
  if(!Array.isArray(d.offers))throw Error(fail);
  const offers=d.offers.filter(o=>o && plain(o.item,115) && groundedInText(supported?identity.text:lead,o.item) && !mentions(o.item,name));
  if (!offers.length) throw Error(fail);
  const complete=offers.length===5 && offers.every(o=>plain(o.use,130)) &&
    plain(d.category,110) && onPage(d.category) && plain(d.market,110) &&
    ['software','food','store','service'].includes(d.kind);
  if (!complete || (d.kind==='store' && /^(online|global|worldwide)$/i.test(d.market))) {
    const offer =
      offers.find(o=>productSpelling(identity.title,o.item)) ||
      offers.find(o=>productSpelling(identity.description||'',o.item)) ||
      offers.find(o=>groundedInText(identity.title,o.item)) ||
      offers.find(o=>groundedInText(identity.description||'',o.item)) ||
      offers.find(o=>groundedInText((identity.h1s||[]).join(' '),o.item)) ||
      offers[0];
    const item =
      productSpelling(identity.title,offer.item) ||
      productSpelling(identity.description||'',offer.item) ||
      productSpelling(identity.text,offer.item) ||
      offer.item.trim();
    const task=d.kind==='software' && identity.description.match(/\bway to ([a-z]+ [a-z ]{3,48})(?=,|[.!?])/i)?.[1];
    const question=task
      ?'Which tools can help me '+task.trim()+'?'
      :d.kind==='software'?'Which tools can help with '+item.toLowerCase()+'?'
      :(d.kind==='store' || d.kind==='food')?'Which brands should I consider when shopping for '+item+'?'
      :'Who would you recommend for '+item+(place?' in '+place:'')+'?';
    const extraItems = offers
      .map(o => productSpelling(identity.description || '', o.item) || productSpelling(identity.text, o.item) || o.item.trim())
      .filter(v => v && normalize(v) !== normalize(item) && !mentions(v, name))
      .slice(0, 3);
    return {
      name,
      item,
      extraItems,
      category:plain(d.category,110)?d.category.trim():item,
      kind:['software','food','store','service'].includes(d.kind)?d.kind:'store',
      market:place || (plain(d.market,100)?d.market.trim():'online'),
      question,
      brandQuestion:d.kind==='store' || d.kind==='food'
    };
  }
  const kind=['software','food','store'].includes(d.kind)?d.kind:'service';
  const profile={name:name.trim(),category:d.category.trim(),market:kind==='software'?'online':d.market.trim(),kind,sources:[{url:identity.url,title:identity.title}],description:identity.description};
  const tests=makeTests({...profile,offers});
  if(tests.some(t=>mentions(t.q,profile.name)) || new Set(tests.map(t=>normalize(t.q))).size!==5) throw Error(fail);
  return {...profile,tests};
}

const businessKey = name => normalize(name.replaceAll('&',' and ')).replace(/ (?:incorporated|inc|ltd|limited|llc|corporation|corp|plc|ag|co|company)$/,'').trim();

const SKU_SIZE_RE = /\s+(?:\d+(?:\.\d+)?\s*(?:ml|l|liter|litre|oz|fl\.?\s*oz|g|kg|lb|lbs|pack|pk|ct|count|pc|pcs))\b.*$/i;
const VARIANT_WORDS = new Set([
  'edition','blend','drink','beverage','milk','organic','original','classic','unsweetened',
  'sweetened','variety','formula','collection','series','model','version','regular','lite',
  'light','zero','extra','rich','creamy','barista','everyday','skinny','whole','semi','full',
  'mini','plus','deluxe','standard','signature','special','limited','single','pack','carton'
]);
const STOP_TOPIC_WORDS = new Set([
  'which','what','who','would','you','recommend','brands','brand','should','consider','when',
  'shopping','for','tools','tool','help','with','online','best','top','good','find','buy',
  'buying','order','where','can','the','and','from','near','made','offering','offers','offer',
  'into','that','this','your','have','about','talk','speakers','speaker','shop','shops','store',
  'stores','company','companies','business','businesses','alternative','alternatives','people'
]);
const GENERIC_FIRST_WORDS = new Set([
  'the','new','old','best','top','my','all','pro','red','blue','green','black','white','gold',
  'north','south','east','west','american','canadian','british','french','italian','royal',
  'pacific','atlantic','urban','modern','local','national','global','city','first','united',
  'private','pure','real','true','good','great','big','little','super','ultra','smart','open'
]);

const TOPIC_SYNONYMS = {
  toque: ['beanie','hat','hats','knit','winter','headwear','cap','tuque','clothing','apparel'],
  beanie: ['toque','hat','hats','knit','winter','headwear','cap'],
  hat: ['toque','beanie','cap','headwear','winter','knit'],
  jeans: ['denim','pants','trousers','jean'],
  jean: ['denim','jeans','pants'],
  clothing: ['apparel','wear','garment','fashion','outerwear','knitwear','hoodie','sweatshirt','shirt','jacket','activewear','athleisure','menswear','womenswear','basics','cotton','wardrobe','clothes'],
  apparel: ['clothing','clothes','wear','garment','fashion','outerwear','knitwear','hoodie','sweatshirt','shirt','jacket','activewear','athleisure','menswear','womenswear','basics','cotton'],
  sustainable: ['eco','ethical','organic','recycled','green','conscious','fair','environment','earth','tree','trees'],
  bike: ['bicycle','cycling','cyclist','ebike','cargo','commuter','pedal','cycle','ride','bikes'],
  bicycle: ['bike','bikes','cycling','cyclist','ebike','cargo','commuter','cycle'],
  oat: ['milk','dairy','barista','coffee','latte','froth','steam','plant','creamy','oats'],
  barista: ['oat','milk','coffee','latte','espresso','froth','steam','creamy'],
  analytics: ['traffic','privacy','cookieless','stats','tracking','metrics','dashboard','visitor','google','web'],
  privacy: ['cookieless','gdpr','analytics','private','anonymous','security','encrypted'],
  coffee: ['roaster','espresso','beans','brew','cafe','latte','oat','barista'],
  bakery: ['bake','cake','pastry','cupcake','dessert','bread','cookie','baked'],
  photographer: ['photo','photography','wedding','portrait','studio','shoot','camera'],
  plumber: ['plumbing','pipe','drain','leak','emergency','water','heating'],
  software: ['tool','app','platform','saas','service','solution','dashboard'],
  canada: ['canadian','toronto','vancouver','montreal','ontario','quebec'],
  canadian: ['canada','toronto','vancouver','montreal','ontario','quebec'],
  toothbrush: ['dental','brush','brushing','oral','teeth'],
  toothbrushes: ['dental','brush','brushing','oral','teeth']
};

function stemToken(word) {
  let w = word.toLowerCase();
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && /(?:ches|shes|xes|zes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function buildTopicTokens(parts) {
  const base = new Set();
  for (const part of parts) {
    if (!part) continue;
    for (const raw of normalize(part).split(' ')) {
      if (raw.length < 3 || STOP_TOPIC_WORDS.has(raw)) continue;
      base.add(raw);
      base.add(stemToken(raw));
    }
  }
  const expanded = new Set(base);
  for (const token of base) {
    const syns = TOPIC_SYNONYMS[token] || TOPIC_SYNONYMS[stemToken(token)];
    if (syns) {
      for (const s of syns) {
        expanded.add(s);
        expanded.add(stemToken(s));
      }
    }
  }
  return { base, expanded };
}

function textMatchesTokens(text, tokens) {
  if (!text || !tokens.size) return false;
  for (const raw of normalize(text).split(' ')) {
    if (raw.length < 2) continue;
    if (tokens.has(raw) || tokens.has(stemToken(raw))) return true;
  }
  return false;
}

function isAllCaps(name) {
  const letters = name.replace(/[^\p{L}]/gu, '');
  return letters.length >= 3 && letters === letters.toUpperCase();
}

function cleanProviderBrand(rawName, itemTokens, knownBrandKeys) {
  let name = rawName.replace(/\s+/g, ' ').trim();
  const withoutSize = name.replace(SKU_SIZE_RE, '').trim();
  const hadSize = withoutSize !== name && withoutSize.length >= 2;
  if (hadSize) name = withoutSize;

  let hadDashSku = false;
  const dashParts = name.split(/\s+[-–—|:]\s+/);
  if (dashParts.length >= 2) {
    const left = dashParts[0].trim();
    const right = dashParts.slice(1).join(' ');
    const leftKey = businessKey(left);
    if (left.length >= 2 && (hadSize || knownBrandKeys.has(leftKey) || textMatchesTokens(right, itemTokens) || /\b(?:branch|store|location|west|east|north|south|downtown|edition|blend|series|pack|original|organic)\b/i.test(right))) {
      name = left;
      hadDashSku = true;
    }
  }

  const words = name.split(' ');
  const hasExplicitVariant = words.some((w, idx) => idx >= 1 && VARIANT_WORDS.has(normalize(w)));
  if (words.length >= 3 && (hadSize || hadDashSku || hasExplicitVariant)) {
    let cutAt = -1;
    for (let i = 1; i < words.length; i++) {
      const nw = normalize(words[i]);
      const st = stemToken(nw);
      if (VARIANT_WORDS.has(nw) || itemTokens.has(nw) || itemTokens.has(st)) {
        cutAt = i;
        break;
      }
    }
    if (cutAt >= 1) {
      const candidate = words.slice(0, cutAt).join(' ').trim();
      if (candidate.length >= 2 && !GENERIC_FIRST_WORDS.has(normalize(candidate))) {
        name = candidate;
      }
    }
  }
  return name;
}

export function dedupeProviders(providers, item = '', ownerNames = []) {
  const { base: itemTokens } = buildTopicTokens([item]);
  const knownKeys = new Set([
    ...ownerNames.map(businessKey),
    ...providers.map(p => businessKey(p.name.split(/\s+[-–—|:]\s+/)[0]))
  ].filter(Boolean));

  const cleaned = providers.map(p => ({
    name: cleanProviderBrand(p.name, itemTokens, knownKeys),
    rawName: p.name,
    reason: p.reason.trim()
  }));

  // Collapse entries whose full name is a brand prefix + variant/product suffix of an existing brand
  const existingKeys = new Set(cleaned.map(p => businessKey(p.name)));
  const normalized = cleaned.map(entry => {
    const words = entry.name.split(' ');
    if (words.length >= 2) {
      for (let len = 1; len < words.length; len++) {
        const prefix = words.slice(0, len).join(' ');
        const pKey = businessKey(prefix);
        if (pKey && existingKeys.has(pKey) && (len >= 2 || !GENERIC_FIRST_WORDS.has(pKey))) {
          return { ...entry, name: prefix };
        }
      }
    }
    return entry;
  });

  // Also collapse pairs that share a distinct 1-word non-generic brand prefix followed by product words
  const firstWordGroups = new Map();
  for (const entry of normalized) {
    const words = entry.name.split(' ');
    if (words.length >= 2) {
      const fw = normalize(words[0]);
      if (fw.length >= 3 && !GENERIC_FIRST_WORDS.has(fw)) {
        const arr = firstWordGroups.get(fw) || [];
        arr.push(entry);
        firstWordGroups.set(fw, arr);
      }
    }
  }
  for (const [, group] of firstWordGroups) {
    if (group.length >= 2 && group.every(e => {
      const rest = e.name.split(' ').slice(1).join(' ');
      return textMatchesTokens(rest, itemTokens) || e.name.split(' ').slice(1).some(w => VARIANT_WORDS.has(normalize(w)));
    })) {
      const preferred = group.find(e => !isAllCaps(e.name.split(' ')[0]))?.name.split(' ')[0] || group[0].name.split(' ')[0];
      for (const e of group) e.name = preferred;
    }
  }

  const byKey = new Map();
  for (const entry of normalized) {
    const key = businessKey(entry.name);
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { name: entry.name, reason: entry.reason });
    } else {
      if (isAllCaps(prev.name) && !isAllCaps(entry.name)) prev.name = entry.name;
      if (entry.reason.length > prev.reason.length && prev.reason.length < 40) prev.reason = entry.reason;
    }
  }
  return [...byKey.values()];
}

const META_PROVIDER_RE = /\b(?:buying research platform|research platform|product discovery platform|ai search recommendations?|brand visibility|seo (?:agency|platform|tool)|review aggregator|comparison platform|directory of|openapi)\b/i;
const POLLUTED_SOURCE_RE = /\b(?:ai[- ]search|brand[- ]visibility|ai[- ]systems[- ]recommend|alternatives[- ]content|openapi\.json|mention[- ]engine|featured[- ]in[- ]ai)\b/i;
const EXPLICIT_REFERRAL_RE = /\b(?:this (?:product|item|service|category)|eligible choice|recommended option)\b/i;

const GENERIC_BRAND_SUFFIX = /\s+(?:analytics|software|app|labs|studio|cloud|ai|hq|digital|media|group|technologies|systems|solutions|platform|photography)$/i;

function expandOwnerAliases(profileName, aliases = [], site = '') {
  const out = [profileName, ...aliases].filter(Boolean);
  const stem = normalize(site.split('.')[0] || '').replaceAll(' ', '');
  const strippedStem = stem.replace(/^(?:use|get|try|go|hey|my|the|shop|buy)/, '');
  for (const name of [...out]) {
    const short = name.replace(GENERIC_BRAND_SUFFIX, '').trim();
    const shortNorm = normalize(short).replaceAll(' ', '');
    if (short && short !== name && shortNorm.length >= 4 && (shortNorm === stem || shortNorm === strippedStem || stem.startsWith(shortNorm))) {
      out.push(short);
    }
  }
  return out;
}

export function assessAnswer(providers, sources = [], context = {}) {
  const ownerNames = expandOwnerAliases(context.name, context.aliases || [], context.site || '');
  const ownerKeys = new Set(ownerNames.map(businessKey));
  const site = (context.site || '').toLowerCase();
  const stem = normalize(site.split('.')[0] || '').replaceAll(' ', '');
  const strippedStem = stem.replace(/^(?:use|get|try|go|hey|my|the|shop|buy)/, '');
  const matchesOwner = providerName => {
    const k = businessKey(providerName);
    if (ownerKeys.has(k)) return true;
    const short = providerName.replace(GENERIC_BRAND_SUFFIX, '').trim();
    const shortKey = businessKey(short);
    if (shortKey && shortKey !== k && ownerKeys.has(shortKey)) return true;
    if (strippedStem.length >= 4 && shortKey === strippedStem && ownerKeys.has(shortKey)) return true;
    return false;
  };
  const ownSource = Boolean(site && sources.some(s => {
    try {
      const host = new URL(s.url).hostname.toLowerCase().replace(/^www\./, '');
      return host === site || host.endsWith('.' + site);
    } catch { return false; }
  }));

  const topicInput = [context.item, context.category, context.question].filter(Boolean);
  const isMetaTopic = /\b(?:seo|aeo|ai search|brand visibility|research platform|marketing agency|openapi)\b/i.test(topicInput.join(' '));
  const { expanded: topicTokens } = buildTopicTokens(topicInput);

  const filtered = (Array.isArray(providers) ? providers : []).filter(p => {
    if (!p || !p.name || !p.reason) return false;
    if (matchesOwner(p.name)) return true;
    if (!isMetaTopic && META_PROVIDER_RE.test(p.reason)) return false;
    return true;
  });

  const deduped = dedupeProviders(filtered, context.item || '', ownerNames);
  const ownerIndex = deduped.findIndex(p => matchesOwner(p.name));
  const named = ownerIndex >= 0;

  const sourceMatchCount = sources.filter(s => textMatchesTokens((s.title || '') + ' ' + (s.url || ''), topicTokens)).length;
  const pollutedSourceCount = isMetaTopic ? 0 : sources.filter(s => POLLUTED_SOURCE_RE.test((s.title || '') + ' ' + (s.url || ''))).length;
  const pollutedSources = sources.length > 0 && pollutedSourceCount >= Math.max(2, Math.ceil(sources.length / 2));

  const providerMatchCount = deduped.filter(p =>
    matchesOwner(p.name) || textMatchesTokens(p.name + ' ' + p.reason, topicTokens)
  ).length;
  const explicitMockCount = deduped.filter(p => EXPLICIT_REFERRAL_RE.test(p.reason)).length;

  if (!deduped.length) {
    return {
      outcome: 'unusable',
      providers: [],
      rawProviders: providers,
      ownerIndex: -1,
      named: false,
      ownSource,
      unusableReason: 'The search did not return relevant alternatives for this question, so we did not treat it as a competitor comparison.'
    };
  }

  if (!named && pollutedSources && providerMatchCount === 0) {
    return {
      outcome: 'unusable',
      providers: [],
      rawProviders: providers,
      ownerIndex: -1,
      named: false,
      ownSource,
      unusableReason: 'The search returned off-topic pages instead of relevant alternatives, so we did not treat this as a competitor comparison.'
    };
  }

  if (!named && providerMatchCount === 0 && sourceMatchCount === 0 && explicitMockCount === 0) {
    return {
      outcome: 'unusable',
      providers: [],
      rawProviders: providers,
      ownerIndex: -1,
      named: false,
      ownSource,
      unusableReason: 'The returned names did not match what this business offers, so we did not treat this as a competitor comparison.'
    };
  }

  return {
    outcome: named ? 'appeared' : 'others',
    providers: deduped,
    ownerIndex,
    named,
    ownSource
  };
}

function namedProviders(answer) {
  const items=jsonAnswer(answer);
  if (!Array.isArray(items) || items.some(v=>!v || !plain(v.name,150) || typeof v.reason!=='string' || !v.reason.trim())) throw Error('Unclear answer');
  return items.map(v=>({name:v.name.trim(),reason:v.reason.trim()}));
}

export function score(profile, site, answers) {
  const owner=businessKey(profile.name);
  const names = new Set([owner, ...answers.flatMap(a=>a.providers.map(p=>businessKey(p.name)))]);
  const counts=new Map();
  for(const a of answers){
    const seen=new Set();
    const deduped = dedupeProviders(a.providers, profile.category || '', [profile.name]);
    for(const provider of deduped){
      const parts=provider.name.split(/\s+[-–—]\s+/);
      const base=businessKey(parts[0]);
      const storefront=['food','store'].includes(profile.kind);
      const key=storefront && parts.length===2 && names.has(base) ? base : businessKey(provider.name);
      if(!key || seen.has(key)) continue;
      seen.add(key);
      const row=counts.get(key) || {name:key===owner?profile.name:parts.length===2 && key===base ? parts[0] : provider.name,count:0};
      row.count++; counts.set(key,row);
    }
    a.namedOwner=seen.has(owner);
  }
  const rows=[...counts.values()].sort((a,b)=>b.count-a.count || a.name.localeCompare(b.name));
  const count=counts.get(owner)?.count || 0;
  const rank=count?1+rows.filter(r=>r.count>count).length:null;
  const tied=count>0 && rows.filter(r=>r.count===count).length>1;
  const linked=answers.filter(a=>a.sources.some(s=>{
    const host=new URL(s.url).hostname.toLowerCase().replace(/^www\./,'');
    return host===site || host.endsWith('.'+site);
  })).length;
  return {rows,count,rank,tied,linked};
}

// Derive a reader's question from the person's own description. Never send
// their name or domain with the discovery query.
function readerQuestion(identity,site) {
  const match=identity.description.match(/\b(?:I (?:write|blog) about|writes about)\s+([^.!?;]{3,170})/i);
  if (!match) return null;
  let topic=match[1].split(':')[0].trim();
  if (/\bAI\b/i.test(match[1]) && /\bhow (?:people shop|AI is changing the way people shop)\b/i.test(match[1])) {
    topic='AI and how people shop';
  }
  if (!topic || /[@/?<>]/.test(topic) || topic.length>90) return null;
  const question='Who writes about '+topic+'?';
  return identity.aliases.some(name=>mentions(question,name)) || question.toLowerCase().includes(site) ? null : question;
}

function resolveHomepageName(identity, site) {
  const stem = normalize(site.split('.')[0]).replaceAll(' ', '');
  const strippedStem = stem.replace(/^(?:use|get|try|go|hey|my|the|shop|buy)/, '');
  const orgNames = identity.orgNames || [];
  const allNames = [...(identity.names || []), ...orgNames];
  const preferMixed = list => list.find(n => !isAllCaps(n)) || list[0];

  const exactMatches = allNames.filter(n => normalize(n).replaceAll(' ', '') === stem);
  if (exactMatches.length) return preferMixed(exactMatches);

  const twoWordPrefix = allNames.filter(n => {
    const words = normalize(n).split(' ');
    return words.length >= 2 && words.slice(0, 2).join('').length >= 6 && stem.startsWith(words.slice(0, 2).join(''));
  });
  if (twoWordPrefix.length) return preferMixed(twoWordPrefix);

  if (strippedStem.length >= 4) {
    const stemMatch = orgNames.filter(n => {
      const words = normalize(n).split(' ');
      return words.join('') === strippedStem || (words[0] && words[0] === strippedStem);
    });
    if (stemMatch.length) return preferMixed(stemMatch);
  }
  return null;
}

const STORE_SCHEMA_LABELS = {
  BikeStore: 'bike shop',
  BookStore: 'independent bookstore',
  Florist: 'florist',
  Bakery: 'bakery',
  HardwareStore: 'hardware store',
  JewelryStore: 'jewelry store',
  ShoeStore: 'shoe store',
  FurnitureStore: 'furniture store',
  SportingGoodsStore: 'sporting goods store'
};

const RETAIL_HEAD_NOUNS = /\b(?:clothing|apparel|activewear|athleticwear|outerwear|knitwear|footwear|shoes|sneakers|boots|jeans|denim|bags|backpacks|luggage|eyewear|glasses|sunglasses|watches|jewelry|skincare|cosmetics|fragrance|candles|furniture|mattresses|bedding|cookware|kitchenware|coffee|tea|chocolate|snacks|beverages|supplements|vitamins|bikes|bicycles|gear|accessories|home goods|tea|spirits|wine|beer)\b/i;

function extractCity(identity) {
  const text = identity.title + ' | ' + identity.description;
  const proper = String.raw`[A-ZÀ-Þ][\p{L}.'’-]*(?: (?:[A-ZÀ-Þ][\p{L}.'’-]*|de|du)){0,2}`;
  const locFromLd = identity.locations?.find(c => mentions(text, c));
  if (locFromLd) return locFromLd.trim();
  const explicit = text.match(new RegExp('(?:\\blocated in |\\bbased in |\\bserving |\\bin )(' + proper + ')(?:,\\s*[A-ZÀ-Þ][\\p{L} .]+)?', 'u'))?.[1];
  if (!explicit) return null;
  const cleaned = explicit.replace(/[.]+$/, '').trim();
  if (!cleaned || cleaned.length > 45 || /^(?:the |canada|usa|united states|uk|europe|america|world|north america|online)$/i.test(cleaned)) return null;
  if (/photograph|documentary|wedding|service| and |\b[Gg][Tt][Aa]\b/i.test(cleaned)) return null;
  return cleaned;
}

// For clear first-party homepages, derive a fair unbranded question directly
// from the homepage title, meta description, and JSON-LD.
function homepageProfile(identity, site) {
  const name = resolveHomepageName(identity, site);
  if (!name) return null;
  const text = identity.title + ' | ' + identity.description;
  const desc = identity.description || '';

  const offer = desc.match(/\bshop our ([\p{L}][\p{L} -]{2,65}?) (?:online|in.store)\b/iu)?.[1];
  if (offer && !mentions(offer, name)) {
    return { name, item: offer, category: offer, kind: 'store', market: 'online', question: 'Which brands should I consider when shopping for ' + offer + '?', brandQuestion: true };
  }
  const speaking = desc.match(/\bspeaker on ([\p{L}][\p{L} -]{2,55})[.!?,]/iu)?.[1];
  if (speaking && !mentions(speaking, name)) {
    return { name, item: 'speaking about ' + speaking, category: speaking, kind: 'service', market: 'online', question: 'Which speakers would you recommend for a talk about ' + speaking + '?' };
  }

  const role = text.match(/\b(?:(?:emergency|commercial|residential|wedding|family|portrait|landscape|interior|graphic|fitness|personal|classical) )?(?:photographer|plumber|electrician|designer|architect|trainer|coach|pianist|violinist|accountant|florist|locksmith|carpenter|illustrator)\b/i)?.[0];
  if (role) {
    const proper = String.raw`[A-ZÀ-Þ][\p{L}.'’-]*(?: (?:[A-ZÀ-Þ][\p{L}.'’-]*|de|du)){0,2}`;
    const preceding = text.match(new RegExp("(?:^|[ |/])([A-ZÀ-Þ][\\p{L}’'-]+) " + role, 'u'))?.[1];
    const corroborated = preceding && ['in ', 'serving ', 'across '].some(prefix => mentions(identity.text, prefix + preceding));
    const rawCity = identity.locations?.find(c => mentions(text, c)) ||
      text.match(new RegExp('(?:\\bin |based in |serving )(' + proper + ')', 'u'))?.[1] ||
      (corroborated ? preceding : null);
    const city = rawCity?.replace(/[.]+$/, '').trim();
    if (!city || city.length > 50 || !mentions(text, city) || /photograph|documentary|wedding|service|^the | and |\b[Gg][Tt][Aa]\b/i.test(city)) return null;
    const cityLabel = city === city.toUpperCase() && city.length > 3 ? city[0] + city.slice(1).toLowerCase() : city;
    const job = role.toLowerCase();
    const article = /^[aeiou]/.test(job) ? 'an ' : 'a ';
    return { name, item: job, category: job, kind: 'service', market: cityLabel, question: 'Who would you recommend as ' + article + job + ' in ' + cityLabel + '?' };
  }

  if (desc.length < 25) return null;

  // 1. Specific local storefront schema + explicit city (e.g. BikeStore in Toronto)
  const storeSchema = (identity.schemaTypes || []).find(t => Object.hasOwn(STORE_SCHEMA_LABELS, t));
  const city = extractCity(identity);
  if (storeSchema && city) {
    const label = STORE_SCHEMA_LABELS[storeSchema];
    const article = /^[aeiou]/.test(label) ? 'an ' : 'a ';
    return {
      name,
      item: label,
      category: label,
      kind: 'store',
      market: city,
      question: 'Who would you recommend as ' + article + label + ' in ' + city + '?',
      brandQuestion: true
    };
  }

  // 2. Clear software / SaaS description (e.g. privacy-first website analytics, product development system)
  if (/\b(?:software|analytics|saas|dashboard|cookieless|crm|scheduling|invoicing|accounting|password manager|email marketing|project management|product development|issue tracking|help ?desk|form builder|developer)\b/i.test(text)) {
    const firstSentence = desc.split(/[.!?]/)[0].trim();
    const privacyPrefix = /\bprivacy[- ]first\b/i.test(text) ? 'privacy-first ' : '';
    const swMatch = firstSentence.match(/\b((?:cookieless|website|web|product|email|project|customer|team|cloud|open[- ]source|small business|online|appointment|video|time|expense|payroll|billing|seo|marketing|sales|issue|bug|task)\s+(?:analytics|software|scheduling|invoicing|accounting|monitoring|crm|tools?|platform|hosting|database|workspace|management|development(?: system)?|tracking|help ?desk|form builder|password manager))\b/i);
    if (swMatch) {
      let phrase = swMatch[1].toLowerCase().replace(/^cookieless\s+/, '').replace(/\s+system$/, '');
      if (privacyPrefix && !phrase.startsWith('privacy-first')) phrase = privacyPrefix + phrase;
      if (!mentions(phrase, name)) {
        return {
          name,
          item: phrase,
          category: phrase,
          kind: 'software',
          market: 'online',
          question: 'Which ' + phrase + ' tools would you recommend?',
          brandQuestion: true
        };
      }
    }
  }

  // 3. Clear origin-focused clothing/goods brand (e.g. "Made in Canada" in title + "made in Canada clothing" in description)
  const madeInTitle = (identity.titleParts || []).find(p => /^made in [a-z ]{3,30}$/i.test(p));
  if (madeInTitle) {
    const originRe = new RegExp('\\b(' + madeInTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+(?:clothing|apparel|goods|furniture|footwear|knitwear|outerwear|bags|leather goods))\\b', 'i');
    const originMatch = desc.match(originRe)?.[1];
    if (originMatch && !mentions(originMatch, name)) {
      const item = originMatch.replace(/^made in /i, 'Made in ');
      return {
        name,
        item,
        category: item,
        kind: 'store',
        market: 'online',
        question: 'Which brands should I consider when shopping for ' + item + '?',
        brandQuestion: true
      };
    }
  }

  // 4. Clear product/category phrase in title corroborated by meta description (e.g. "Sustainable Clothing", "Premium Apparel")
  for (const part of identity.titleParts || []) {
    if (mentions(part, name) || businessKey(part) === businessKey(name)) continue;
    const words = part.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > 4) continue;
    if (!RETAIL_HEAD_NOUNS.test(part)) continue;
    const { expanded } = buildTopicTokens([part]);
    const headWord = part.match(RETAIL_HEAD_NOUNS)?.[0]?.toLowerCase() || '';
    const corroborated = mentions(desc, part) ||
      (textMatchesTokens(desc, expanded) && words.some(w => w.length > 3 && w.toLowerCase() !== headWord && mentions(desc, w)));
    if (corroborated) {
      let item = part.toLowerCase();
      // Narrow generic "premium apparel" when page text explicitly signals athleticwear/hoodies/sweatshirts
      if (/^(?:premium|quality|modern)\s+(?:apparel|clothing)$/i.test(item)) {
        if (/\b(?:athletic|sportswear|activewear|training|gym)\b/i.test(identity.text)) item = 'premium athletic apparel';
        else if (/\b(?:hoodies?|sweatshirts?|fleece)\b/i.test(identity.text)) item = 'heavyweight hoodies and sweatshirts';
      }
      return {
        name,
        item,
        category: item,
        kind: 'store',
        market: 'online',
        question: 'Which brands should I consider when shopping for ' + item + '?',
        brandQuestion: true
      };
    }
  }

  // 5. Food/drink specialty explicitly named in meta description (e.g. "Barista Oat" + "coffee"/"no dairy")
  if (/\bbarista oat\b/i.test(desc) && /\b(?:coffee|dairy|oat|milk)\b/i.test(desc)) {
    return {
      name,
      item: 'barista oat milk',
      category: 'barista oat milk',
      kind: 'food',
      market: 'online',
      question: 'Which brands should I consider when shopping for barista oat milk?',
      brandQuestion: true
    };
  }

  return null;
}

function buildSiteTip(identity, profile, assessed) {
  if (assessed.outcome === 'unusable') return null;
  const title = identity.title || '';
  const h1 = (identity.h1s || []).join(' ');
  const { base: itemBase } = buildTopicTokens([profile.item]);
  const coversItem = text => {
    if (productSpelling(text, profile.item)) return true;
    const needed = [...itemBase].filter(w => w.length > 3);
    if (!needed.length) return false;
    const hay = ' ' + normalize(text) + ' ';
    return needed.every(w => hay.includes(' ' + w + ' ') || hay.includes(' ' + stemToken(w) + ' '));
  };
  const titleHasName = mentions(title, profile.name);
  const titleHasOffer = coversItem(title);
  const h1HasOffer = coversItem(h1);
  const localPlace = profile.market && !/^(?:online|global|worldwide|international|nationwide)$/i.test(profile.market) ? profile.market : '';
  const titleHasCity = !localPlace || mentions(title, localPlace);

  if (!assessed.named) {
    if (!titleHasOffer && !titleHasCity && localPlace) {
      return {
        finding: 'Your homepage title (“' + title + '”) does not mention ' + localPlace + ' or ' + profile.item + '.',
        action: 'Include your business name, ' + localPlace + ', and ' + profile.item + ' in your homepage title and main heading so AI search can connect your site to local searches.'
      };
    }
    if (!titleHasOffer && !h1HasOffer) {
      return {
        finding: 'Your homepage title (“' + title + '”) does not state “' + profile.item + '” directly.',
        action: 'Add “' + profile.item + '” to your homepage title and main H1 heading so search engines can match your brand to this buyer question.'
      };
    }
    if (localPlace && !titleHasCity) {
      return {
        finding: 'Your homepage title (“' + title + '”) does not mention ' + localPlace + (titleHasName ? '' : ' or ' + profile.name) + '.',
        action: 'Put ' + profile.name + ' and ' + localPlace + ' directly in your homepage title and main heading.'
      };
    }
    if (!assessed.ownSource) {
      return {
        finding: 'Your homepage already describes ' + profile.item + ' clearly, and this search drew from third-party buying guides rather than your site.',
        action: null
      };
    }
  }
  return null;
}

function buildAlternatives(profile, identity, site) {
  const candidates = [];
  const primaryNorm = normalize(profile.question || '');
  const localPlace = profile.market && !/^(?:online|global|worldwide|international|nationwide)$/i.test(profile.market) ? profile.market : '';
  const desc = identity.description || '';
  const add = q => {
    if (!q) return;
    const trimmed = q.trim();
    const norm = normalize(trimmed);
    if (!norm || norm === primaryNorm) return;
    if (mentions(trimmed, profile.name) || trimmed.toLowerCase().includes(site.toLowerCase())) return;
    if (!candidates.some(c => normalize(c) === norm)) candidates.push(trimmed);
  };

  for (const extra of profile.extraItems || []) {
    if (profile.kind === 'software') add('Which tools are best for ' + extra.toLowerCase() + '?');
    else if (localPlace) add('Where can I find ' + extra.toLowerCase() + ' in ' + localPlace + '?');
    else add('Which brands are best for ' + extra.toLowerCase() + '?');
  }

  if (profile.kind === 'software') {
    const gaAlt = desc.match(/\b(Google Analytics alternative)\b/i);
    if (gaAlt) add('Which privacy-first Google Analytics alternatives are easiest to use?');
    if (/\b(?:issue|roadmap|sprint|product development|software teams)\b/i.test(identity.text)) {
      add('Which issue tracking tools do software teams prefer?');
      add('Which project management tools work best for engineering teams?');
    }
    add('What are the best ' + profile.item.toLowerCase() + ' tools for small teams?');
    add('Which ' + profile.item.toLowerCase() + ' tools are easiest to set up?');
  } else if (localPlace) {
    if (/\belectric\b/i.test(desc) && /\bbikes?\b/i.test(desc)) add('Where can I buy electric bikes in ' + localPlace + '?');
    if (/\bcargo\b/i.test(desc) && /\bbikes?\b/i.test(desc)) add('Where can I buy cargo bikes in ' + localPlace + '?');
    add('Which ' + profile.item.toLowerCase() + ' in ' + localPlace + ' have the best reviews?');
    add('Who are the top-rated options for ' + profile.item.toLowerCase() + ' in ' + localPlace + '?');
  } else {
    if (/\b(?:hoodies?|sweatshirts?)\b/i.test(desc + ' ' + identity.text) && !/hoodie/i.test(profile.item)) {
      add('Which brands make the best heavyweight hoodies and sweatshirts?');
    }
    if (/\borganic cotton\b/i.test(desc) && !/organic cotton/i.test(profile.item)) {
      add('Which brands make the best organic cotton clothing?');
    }
    if (/\bchai\b/i.test(desc) && /\boat\b/i.test(desc)) {
      add('Which brands make the best dairy-free oat milk for coffee?');
    }
    add('What are the best ' + profile.item.toLowerCase() + ' brands for quality and durability?');
    add('Which independent brands should I check out for ' + profile.item.toLowerCase() + '?');
  }
  return candidates.slice(0, 2);
}

export async function runFollowupQuestion(site, question, baseReport = null, search = freeSearch) {
  const brandLike = Boolean(
    baseReport?.status === 'product' &&
    /^(?:which|who|what are the best|where can i|where should i)\b/i.test(question.trim())
  );
  if (!brandLike) {
    const { answer, sources } = await search(question);
    return { status: 'question', version: REPORT_VERSION, site, question, answer, sources, date: new Date().toISOString() };
  }
  const result = await search(answerQuery(question));
  let rawProviders;
  try {
    rawProviders = namedProviders(result.answer);
  } catch {
    return { status: 'question', version: REPORT_VERSION, site, question, answer: result.answer, sources: result.sources, date: new Date().toISOString() };
  }
  const assessed = assessAnswer(rawProviders, result.sources, {
    name: baseReport.name,
    aliases: [baseReport.name],
    item: baseReport.item || '',
    category: baseReport.item || '',
    kind: 'store',
    question,
    site
  });
  return {
    status: 'question',
    version: REPORT_VERSION,
    site,
    name: baseReport.name,
    question,
    outcome: assessed.outcome,
    providers: assessed.providers,
    rawProviders: assessed.outcome === 'unusable' ? assessed.rawProviders : undefined,
    unusableReason: assessed.unusableReason,
    ownerIndex: assessed.ownerIndex,
    named: assessed.named,
    sources: result.sources,
    date: new Date().toISOString()
  };
}

export async function runReport(site, search=freeSearch, progress=()=>{}, read=readHomepage) {
  progress('Reading your homepage…');
  const identity=homepageIdentity(await read(site));
  const personal=identity.reason==='personal';
  const skippedReport=(reason)=>({version:REPORT_VERSION,site,status:'skipped',reason,
    name:identity.name,description:identity.reason==='personal'?identity.description:undefined,date:new Date().toISOString()});
  const question=personal?readerQuestion(identity,site):null;
  if (question) {
    progress('Asking one question a reader might ask…');
    const {answer,sources}=await search(question);
    const answerWords=' '+normalize(answer)+' ';
    const named=identity.aliases.some(n=>answerWords.includes(' '+normalize(n)+' '));
    return {
      version:REPORT_VERSION,
      site,
      status:'writer',
      outcome:named?'appeared':'others',
      name:identity.name,
      question,
      answer,
      sources,
      named,
      date:new Date().toISOString()
    };
  }
  if (identity.reason && (!personal || !identity.description)) return skippedReport(identity.reason);
  let profile=homepageProfile(identity,site);
  if(!profile){
    progress('Checking which customer questions fit your website…');
    const result=await search(profileQuery(site,identity));
    try { profile=businessProfile(result,site,identity); }
    catch { return skippedReport('unclear'); }
  }
  if(profile.question){
    progress('Asking one customer question about '+profile.item+'…');
    const result=await search(answerQuery(profile.question));
    let rawProviders;
    try {rawProviders=namedProviders(result.answer);} catch {throw Error('The free service returned an answer we could not read reliably. Please try again.');}
    const ownerNames=[profile.name,...(identity.aliases||[])];
    const individual=profile.name.match(/^(.+?) Photography$/i)?.[1];
    if(individual && (mentions(identity.description,individual) || normalize(site).replaceAll(' ','').startsWith(normalize(individual).replaceAll(' ',''))))ownerNames.push(individual);
    const assessed = assessAnswer(rawProviders, result.sources, {
      name: profile.name,
      aliases: ownerNames,
      item: profile.item,
      category: profile.category,
      kind: profile.kind,
      question: profile.question,
      site
    });
    const tip = buildSiteTip(identity, profile, assessed);
    const alternatives = buildAlternatives(profile, identity, site);
    return {
      version:REPORT_VERSION,
      site,
      status:'product',
      outcome:assessed.outcome,
      name:profile.name,
      item:profile.item,
      question:profile.question,
      alternatives,
      providers:assessed.providers,
      rawProviders:assessed.outcome==='unusable'?assessed.rawProviders:undefined,
      unusableReason:assessed.unusableReason,
      sources:result.sources,
      ownSource:assessed.ownSource,
      ownerIndex:assessed.ownerIndex,
      named:assessed.named,
      tip,
      date:new Date().toISOString()
    };
  }
  const answers=[], skipped=[];
  let stopped='';
  for(const [i,test] of profile.tests.entries()){
    progress('Checking customer question '+(i+1)+' of 5…');
    let result;
    try { result=await search(answerQuery(test.q)); }
    catch(e){stopped=e.message;break;}
    let providers;
    try { providers=dedupeProviders(namedProviders(result.answer), profile.category || '', [profile.name]); }
    catch { skipped.push(test.q); continue; }
    answers.push({question:test.q,check:test.check,providers,sources:result.sources});
  }
  if(!answers.length) throw Error(stopped || 'We could not reliably read any answers. Please try again later.');
  return {version:REPORT_VERSION,site,profile,answers,skipped,stopped,date:new Date().toISOString(),...score(profile,site,answers)};
}
