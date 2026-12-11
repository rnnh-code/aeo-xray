/**
 * Cloudflare Worker entrypoint for AEO X-Ray.
 * Serves the Plain English + Technical X-Ray web UI at `/`, strict-CSP `/app.js`,
 * pre-rendered 1200x630 `/og.png`, `/favicon.svg`, `/api/scan`, and `/api/compare`.
 */

import { analyzeUrl, compareUrls } from './core/analyze.js';
import { handleVisibilityApi } from './core/visibility-handler.js';
import { renderAppHtml, renderClientJs } from './ui/template.js';
import { visibilityHtml, visibilityJs } from './ui/visibility.js';
import { OG_PNG_BASE64 } from './ui/og-png.js';

const ipBuckets = new Map();
const WINDOW_MS = 60_000;
const MAX_REQ_PER_MIN = 20;
const MAX_BUCKETS = 2000;

function checkRateLimit(ip, cost = 1) {
  const now = Date.now();
  const entry = ipBuckets.get(ip);
  if (!entry || now > entry.resetAt) {
    if (entry) ipBuckets.delete(ip);
    if (ipBuckets.size >= MAX_BUCKETS) {
      const oldestKey = ipBuckets.keys().next().value;
      if (oldestKey !== undefined) ipBuckets.delete(oldestKey);
    }
    ipBuckets.set(ip, { count: cost, resetAt: now + WINDOW_MS });
    return { allowed: true, remaining: Math.max(0, MAX_REQ_PER_MIN - cost) };
  }
  entry.count += cost;
  return {
    allowed: entry.count <= MAX_REQ_PER_MIN,
    remaining: Math.max(0, MAX_REQ_PER_MIN - entry.count),
    retryAfterSec: Math.ceil((entry.resetAt - now) / 1000),
  };
}

let cachedOgPngBytes = null;
function getOgPngBytes() {
  if (!cachedOgPngBytes) {
    const bin = atob(OG_PNG_BASE64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    cachedOgPngBytes = bytes;
  }
  return cachedOgPngBytes;
}

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#111111"/><text x="6" y="23" font-family="Arial,sans-serif" font-weight="900" font-size="18" fill="#ffffff">AI</text></svg>`;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

async function getEdgeCache(request) {
  try {
    if (typeof caches !== 'undefined' && caches.default) {
      return await caches.default.match(request);
    }
  } catch {
    // Node local dev has no caches.default
  }
  return null;
}

function putEdgeCache(request, response, ctx) {
  try {
    if (typeof caches !== 'undefined' && caches.default) {
      const p = caches.default.put(request, response.clone());
      if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(p);
    }
  } catch {
    // Ignore in local Node dev
  }
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const isHead = request.method === 'HEAD';

      if (request.method !== 'GET' && !isHead) {
        return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), {
          status: 405,
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS },
        });
      }

      if (url.pathname === '/api/health') {
        return new Response(isHead ? null : JSON.stringify({ ok: true, service: 'aeo-xray' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS },
        });
      }

      if (url.pathname === '/favicon.ico' || url.pathname === '/favicon.svg') {
        return new Response(isHead ? null : FAVICON_SVG, {
          status: 200,
          headers: {
            'Content-Type': 'image/svg+xml; charset=utf-8',
            'Content-Security-Policy': "default-src 'none'",
            'Cache-Control': 'public, max-age=86400',
            ...SECURITY_HEADERS,
          },
        });
      }

      if (url.pathname === '/api/visibility') {
        if (isHead) {
          return new Response(null, { status: 405, headers: SECURITY_HEADERS });
        }
        return await handleVisibilityApi(request, env, ctx, SECURITY_HEADERS);
      }

      if (url.pathname === '/visibility' || url.pathname === '/visibility.js') {
        const script = url.pathname.endsWith('.js');
        const body = script ? visibilityJs : visibilityHtml();
        return new Response(isHead ? null : body, { headers: {
          ...SECURITY_HEADERS,
          'Content-Type': script ? 'application/javascript; charset=utf-8' : 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
          'Cache-Control': 'no-store',
        } });
      }

      if (url.pathname === '/app.js') {
        return new Response(isHead ? null : renderClientJs(), {
          status: 200,
          headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            ...SECURITY_HEADERS,
          },
        });
      }

      if (url.pathname === '/og.png') {
        return new Response(isHead ? null : getOgPngBytes(), {
          status: 200,
          headers: {
            'Content-Type': 'image/png',
            'Content-Security-Policy': "default-src 'none'",
            'Cache-Control': 'public, max-age=86400',
            ...SECURITY_HEADERS,
          },
        });
      }

      if (url.pathname === '/api/scan' || url.pathname === '/api/compare') {
        if (isHead) {
          return new Response(null, { status: 405, headers: SECURITY_HEADERS });
        }

        const cached = await getEdgeCache(request);
        if (cached) return cached;

        const isCompare = url.pathname === '/api/compare';
        const clientIp = request.headers.get('cf-connecting-ip') || 'local';
        const rl = checkRateLimit(clientIp, isCompare ? 2 : 1);
        if (!rl.allowed) {
          return new Response(
            JSON.stringify({
              ok: false,
              state: 'rate_limited',
              verdict: {
                tone: 'warning',
                label: 'Rate Limited',
                headline: `Too many scans from this IP. Try again in ${rl.retryAfterSec}s.`,
                subline: 'AEO X-Ray is free and caps bursts at 20 scans per minute per visitor.',
              },
            }),
            {
              status: 429,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
                'Retry-After': String(rl.retryAfterSec),
                ...SECURITY_HEADERS,
              },
            }
          );
        }

        const report = isCompare
          ? await compareUrls(url.searchParams.get('urlA') || '', url.searchParams.get('urlB') || '', {
              blockedSelfHost: url.hostname,
            })
          : await analyzeUrl(url.searchParams.get('url') || '', { blockedSelfHost: url.hostname });

        const status = !isCompare && report.state === 'refused' ? 400 : 200;
        const response = new Response(JSON.stringify(report), {
          status,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': report.ok ? 'public, max-age=180' : 'no-store',
            'X-RateLimit-Remaining': String(rl.remaining),
            ...SECURITY_HEADERS,
          },
        });

        if (report.ok) putEdgeCache(request, response, ctx);
        return response;
      }

      if (url.pathname === '/' || url.pathname === '/index.html') {
        return new Response(isHead ? null : renderAppHtml(url.origin), {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy':
              "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self';",
            ...SECURITY_HEADERS,
          },
        });
      }

      return new Response(isHead ? null : 'Not found', { status: 404, headers: SECURITY_HEADERS });
    } catch (err) {
      console.error('AEO X-Ray unhandled error:', err);
      return new Response(
        JSON.stringify({
          ok: false,
          state: 'error',
          code: 'INTERNAL_ERROR',
          verdict: {
            tone: 'error',
            label: 'Internal Error',
            headline: 'Unexpected error while scanning this URL.',
            subline: 'Please try again in a moment.',
          },
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ...SECURITY_HEADERS,
          },
        }
      );
    }
  },
};
