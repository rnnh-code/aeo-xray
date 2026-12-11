import { safeFetch } from './fetcher.js';
import { parseHtmlDocument } from './parser.js';

function rootLabel(hostname) {
  const parts = hostname.toLowerCase().replace(/^www\./, '').split('.');
  return parts.length >= 2 ? parts[0] : hostname.toLowerCase();
}

export async function readHomepage(site) {
  const res = await safeFetch('https://' + site + '/', { expectHtml: true, timeoutMs: 8000 });
  if (!res?.ok) return res;
  try {
    const startHost = site.toLowerCase().replace(/^www\./, '');
    const endHost = new URL(res.finalUrl).hostname.toLowerCase().replace(/^www\./, '');
    const sameSite = endHost === startHost || endHost.endsWith('.' + startHost) || rootLabel(endHost) === rootLabel(startHost);
    if (!sameSite) return { ok: false, error: 'Redirected outside the submitted website', finalUrl: res.finalUrl };
  } catch {
    return { ok: false, error: 'Invalid final URL' };
  }
  return res;
}

export function readPublicPage(address) {
  return safeFetch(address, { expectHtml: true, timeoutMs: 8000 });
}

const sameName = (a,b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const GENERIC_TITLE_PART = /^(?:home|homepage|welcome|shop|official (?:website|site)|est\.?\s*\d{4}|free shipping|canada-wide delivery|worldwide shipping)$/i;
const REGION_SUFFIX = /\s+(?:us|usa|u\.s\.|u\.s\.a\.|canada|ca|uk|u\.k\.|global|international)$/i;

function addName(list, value) {
  if (typeof value !== 'string') return;
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2 || cleaned.length >= 110 || GENERIC_TITLE_PART.test(cleaned)) return;
  if (!list.some(n => sameName(n, cleaned))) list.push(cleaned);
  const base = cleaned.replace(REGION_SUFFIX, '').trim();
  if (base.length >= 2 && base !== cleaned && !list.some(n => sameName(n, base))) list.push(base);
}

function isEntityType(type) {
  if (typeof type !== 'string') return false;
  if (['Organization','LocalBusiness','Corporation','Store','Bakery','Restaurant','Brand','SoftwareApplication','WebApplication','ProfessionalService','AutoDealer','HealthAndBeautyBusiness','FinancialService','MedicalBusiness','LegalService'].includes(type)) return true;
  return /(?:Store|Shop|Business|Service|Organization|Restaurant|Bakery|Cafe)$/i.test(type);
}

function extractNodeLocations(node) {
  const out = [];
  const push = v => { if (typeof v === 'string' && v.trim()) out.push(v.trim()); };
  const addresses = [node?.address].flat().filter(Boolean);
  for (const addr of addresses) {
    if (typeof addr === 'string') push(addr);
    else push(addr?.addressLocality);
  }
  const areas = [node?.areaServed].flat().filter(Boolean);
  for (const area of areas) {
    if (typeof area === 'string') push(area);
    else push(area?.name);
  }
  return out;
}

export function homepageIdentity(page) {
  if (!page?.ok) return {reason:'unreadable'};
  const doc = parseHtmlDocument(page.text,page.rawBytes);
  const title = doc.meta.title || doc.meta.ogTitle || '';
  const description = doc.meta.description || doc.meta.ogDescription || '';
  const ogSiteName = doc.meta.ogSiteName || '';
  const parts = title.split(/\s+[|–—-]\s+|\s*\|\s*|\s+\/\/\s+|\s*:\s+|—/).map(s=>s.trim()).filter(Boolean);
  const nodes = doc.jsonLd.blocks.flatMap(b=>Array.isArray(b['@graph'])?b['@graph']:b);
  const typed = (node,type) => [node?.['@type']].flat().includes(type);
  const schemaTypes = [...new Set(nodes.flatMap(n=>[n?.['@type']].flat()).filter(v=>typeof v==='string'))];
  const profiles = nodes.filter(n=>typed(n,'ProfilePage'));
  const subject = profiles[0]?.mainEntity;
  const person = typed(subject,'Person') ? subject : nodes.find(n=>typed(n,'Person') && subject?.['@id'] && n['@id']===subject['@id']);
  const locations = [...new Set(nodes.flatMap(extractNodeLocations))];
  const pageFacts={
    title,
    description,
    ogSiteName,
    titleParts: parts,
    h1s: doc.headings.h1s,
    h2s: doc.headings.h2s,
    schemaTypes,
    locations,
    text:[title,description,ogSiteName,doc.plainTextFull].filter(Boolean).join(' '),
    url:page.finalUrl
  };
  if (person) {
    const name = [person.alternateName,person.name].flat().find(n=>typeof n==='string' && n.length>1 && title.toLowerCase().includes(n.toLowerCase()));
    if (name) {
      const aliases=[person.name,person.alternateName].flat().filter(n=>typeof n==='string' && n.trim());
      return {...pageFacts,reason:'personal',name,names:aliases,aliases};
    }
    return {reason:'unclear'};
  }
  if (profiles.length || /\b(?:personal (?:site|website|portfolio)|about me|my portfolio)\b/i.test([title,...doc.headings.h2s].join(' ')) && /\b(?:I|my)\b/i.test(description)) return {reason:'unclear'};
  const hasRichMeta = Boolean(title && description.length >= 45 && (ogSiteName || schemaTypes.length));
  if (!title || ((doc.isEmptyJsShell || doc.isThinHtml) && !hasRichMeta)) return {reason:'unclear'};
  const orgNames = [];
  addName(orgNames, ogSiteName);
  for (const node of nodes) {
    const types = [node?.['@type']].flat();
    if (types.some(isEntityType) && typeof node.name === 'string') {
      addName(orgNames, node.name);
    } else if (types.includes('WebSite') && typeof node.name === 'string' && node.name.length < 60 && !/[.!?]/.test(node.name)) {
      addName(orgNames, node.name);
    }
  }
  const names = [];
  for (const part of parts) addName(names, part);
  for (const org of orgNames) addName(names, org);
  if (!names.length) return {reason:'unclear'};
  return {...pageFacts,names,orgNames};
}
