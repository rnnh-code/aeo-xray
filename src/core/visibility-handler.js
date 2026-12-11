// Universal /api/visibility handler for Cloudflare Workers and Node >= 20.
import { SAVED_EXAMPLES } from '../examples/index.js';
import {
  website,
  runReport,
  runFollowupQuestion,
  freeSearch,
  score,
  FREE_LIMIT,
  REPORT_VERSION,
} from './visibility.js';
import { reviewWriter } from './writer-evidence.js';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_MEM_CACHE = 200;
const IP_WINDOW_MS = 10 * 60 * 1000;
const MAX_LIVE_PER_IP = 6;
const MAX_IP_BUCKETS = 2000;
const COOLDOWN_MS = 10 * 60 * 1000;

const memCache = new Map();
const ipBuckets = new Map();
let cooldownUntil = 0;
let dailyDay = '';
let dailyCount = 0;

const EXAMPLES = {
  bakery: 'magnoliabakery.com',
  software: 'calendly.com',
  writer: 'rainazar.com',
};

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function getMemCache(key) {
  const entry = memCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS || entry.report?.version !== REPORT_VERSION) {
    memCache.delete(key);
    return null;
  }
  return entry.report;
}

function setMemCache(key, report) {
  if (memCache.size >= MAX_MEM_CACHE) {
    const oldest = memCache.keys().next().value;
    if (oldest !== undefined) memCache.delete(oldest);
  }
  memCache.set(key, { at: Date.now(), report });
}

async function getCachedReport(cacheUrl) {
  const mem = getMemCache(cacheUrl);
  if (mem) return mem;
  try {
    if (typeof caches !== 'undefined' && caches.default) {
      const hit = await caches.default.match(new Request(cacheUrl));
      if (hit) {
        const parsed = await hit.json();
        if (parsed?.version === REPORT_VERSION && Date.now() - Date.parse(parsed.date) < CACHE_TTL_MS) {
          setMemCache(cacheUrl, parsed);
          return parsed;
        }
      }
    }
  } catch {
    // Ignore edge cache errors in local Node dev.
  }
  return null;
}

function putCachedReport(cacheUrl, report, ctx) {
  setMemCache(cacheUrl, report);
  try {
    if (typeof caches !== 'undefined' && caches.default) {
      const res = new Response(JSON.stringify(report), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=86400',
        },
      });
      const p = caches.default.put(new Request(cacheUrl), res);
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(p);
    }
  } catch {
    // Ignore in local Node dev.
  }
}

function checkLiveIpLimit(ip) {
  const now = Date.now();
  const entry = ipBuckets.get(ip);
  if (!entry || now > entry.resetAt) {
    if (entry) ipBuckets.delete(ip);
    if (ipBuckets.size >= MAX_IP_BUCKETS) {
      const oldest = ipBuckets.keys().next().value;
      if (oldest !== undefined) ipBuckets.delete(oldest);
    }
    ipBuckets.set(ip, { count: 1, resetAt: now + IP_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_LIVE_PER_IP) return false;
  entry.count++;
  return true;
}

function consumeDailyBudget(env) {
  const cap = Number(env?.VISIBILITY_DAILY_CAP || 150);
  const today = todayUtc();
  if (dailyDay !== today) {
    dailyDay = today;
    dailyCount = 0;
  }
  if (dailyCount >= cap) return false;
  dailyCount++;
  return true;
}

function jsonError(status, message, securityHeaders) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...securityHeaders,
    },
  });
}

function ndjsonSingle(payload, securityHeaders) {
  return new Response(JSON.stringify(payload) + '\n', {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      ...securityHeaders,
    },
  });
}

export async function handleVisibilityApi(request, env, ctx, securityHeaders = {}) {
  const url = new URL(request.url);
  if (request.method !== 'GET') {
    return jsonError(405, 'Method not allowed.', securityHeaders);
  }

  const origin = request.headers.get('origin');
  const secFetchSite = request.headers.get('sec-fetch-site');
  const previewHeader = request.headers.get('x-aeo-preview') || request.headers.get('x-aeo-visibility');
  if (
    previewHeader !== '1' ||
    secFetchSite === 'cross-site' ||
    (origin && origin !== url.origin)
  ) {
    return jsonError(403, 'Open the checker page directly to run a search.', securityHeaders);
  }

  const params = url.searchParams;
  const example = params.get('example');
  let site;
  try {
    site = website(Object.hasOwn(EXAMPLES, example) ? EXAMPLES[example] : params.get('site') || '');
  } catch (e) {
    return jsonError(400, e.message, securityHeaders);
  }

  const question = params.get('question')?.trim();
  if (params.has('question') && (!question || question.length > 240 || /[\x00-\x1f]/.test(question))) {
    return jsonError(400, 'Enter a question of up to 240 characters.', securityHeaders);
  }

  // Always serve saved examples instantaneously with zero search quota usage.
  const sampleKey = Object.keys(EXAMPLES).find((k) => EXAMPLES[k] === site);
  if (sampleKey && !question && SAVED_EXAMPLES[sampleKey]) {
    const report = structuredClone(SAVED_EXAMPLES[sampleKey]);
    if (report.profile) Object.assign(report, score(report.profile, site, report.answers));
    return ndjsonSingle({ report: { ...report, sample: true } }, securityHeaders);
  }

  const suffix = question ? await sha256Hex(question.toLowerCase()) : 'root';
  const cacheUrl = `https://visibility-cache.internal/v${REPORT_VERSION}/${encodeURIComponent(site)}/${suffix}`;
  const baseCacheUrl = `https://visibility-cache.internal/v${REPORT_VERSION}/${encodeURIComponent(site)}/root`;

  const cached = await getCachedReport(cacheUrl);
  if (cached && (cached.status !== 'writer' || cached.review)) {
    if (cached.profile) Object.assign(cached, score(cached.profile, site, cached.answers));
    return ndjsonSingle({ report: cached }, securityHeaders);
  }

  // Enforce cooldown, per-IP rate limit, and daily safety cap before live Tavily calls.
  if (Date.now() < cooldownUntil) {
    return ndjsonSingle({ error: FREE_LIMIT }, securityHeaders);
  }
  const clientIp = request.headers.get('cf-connecting-ip') || 'local';
  if (!checkLiveIpLimit(clientIp) || !consumeDailyBudget(env)) {
    return ndjsonSingle({ error: FREE_LIMIT }, securityHeaders);
  }

  const apiKey = env?.TAVILY_API_KEY || '';
  const search = (q) => {
    if (Date.now() < cooldownUntil) throw Error(FREE_LIMIT);
    return freeSearch(q, fetch, apiKey);
  };

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const emit = (obj) => writer.write(encoder.encode(JSON.stringify(obj) + '\n'));

  const run = (async () => {
    try {
      let report;
      if (question) {
        await emit({ message: 'Checking your question…' });
        const baseReport = await getCachedReport(baseCacheUrl);
        report = await runFollowupQuestion(site, question, baseReport, search);
      } else {
        report = await runReport(site, search, (message) => {
          emit({ message }).catch(() => {});
        });
      }
      if (report.status === 'writer') {
        await emit({ message: 'Reading the cited pages and your homepage…' });
        report.review = await reviewWriter(report);
      }
      if (report.stopped === FREE_LIMIT) cooldownUntil = Date.now() + COOLDOWN_MS;
      if (question || report.status === 'writer' || report.status === 'product' || report.answers?.length === 5) {
        putCachedReport(cacheUrl, report, ctx);
      }
      await emit({ report });
    } catch (e) {
      if (e.message === FREE_LIMIT) cooldownUntil = Date.now() + COOLDOWN_MS;
      await emit({ error: e.message || 'Could not finish this check. Please try again later.' });
    } finally {
      await writer.close().catch(() => {});
    }
  })();

  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(run);

  return new Response(readable, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      ...securityHeaders,
    },
  });
}
