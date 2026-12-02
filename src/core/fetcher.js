/**
 * Safe, bounded plain-HTTP fetcher (no JavaScript execution).
 * Enforces a single end-to-end deadline across all redirect hops AND body reading,
 * SSRF validation on every hop, 2MB streaming cap, and WAF/Cloudflare/AWS challenge detection.
 */

import { validatePublicUrl } from './url-safety.js';

const MAX_REDIRECTS = 5;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2MB
const MAIN_TIMEOUT_MS = 4500;
const AUX_TIMEOUT_MS = 2500;

const USER_AGENT = 'AEO-XRay/1.0 (+https://aeo.rainazar.com; plain-http-inspector)';

async function readBoundedText(response, maxBytes, signal) {
  if (!response.body) {
    const text = await response.text();
    const bytes = new TextEncoder().encode(text).byteLength;
    return { text: text.slice(0, maxBytes), rawBytes: bytes, truncated: bytes > maxBytes };
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  let truncated = false;

  const onAbort = () => {
    reader.cancel().catch(() => {});
  };
  if (signal) {
    if (signal.aborted) {
      await reader.cancel().catch(() => {});
      const err = new Error('Body read aborted');
      err.name = 'AbortError';
      throw err;
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    while (true) {
      if (signal?.aborted) {
        const err = new Error('Body read timed out');
        err.name = 'AbortError';
        throw err;
      }
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        const overflow = totalBytes - maxBytes;
        chunks.push(value.subarray(0, value.byteLength - overflow));
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
  } finally {
    if (signal) signal.removeEventListener('abort', onAbort);
    reader.releaseLock();
  }

  const merged = new Uint8Array(Math.min(totalBytes, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(merged);
  return { text, rawBytes: merged.byteLength, truncated };
}

function headersToObject(headers) {
  const obj = {};
  for (const [k, v] of headers.entries()) {
    obj[k.toLowerCase()] = v;
  }
  return obj;
}

function detectChallenge(status, headers, bodySnippet) {
  const cfMitigated = (headers['cf-mitigated'] || '').toLowerCase();
  if (cfMitigated.includes('challenge')) {
    return { blocked: true, reason: 'Cloudflare managed challenge (cf-mitigated: challenge)' };
  }

  const awsWaf = (headers['x-amzn-waf-action'] || '').toLowerCase();
  const hasAwsHeader = Boolean(awsWaf || headers['x-amz-cf-id'] || (headers['server'] || '').toLowerCase().includes('cloudfront'));
  if (awsWaf === 'challenge' || awsWaf === 'captcha') {
    return { blocked: true, reason: `AWS WAF bot challenge (HTTP ${status})` };
  }
  if (status === 202) {
    return {
      blocked: true,
      reason: hasAwsHeader
        ? 'AWS WAF / CloudFront JS challenge (HTTP 202)'
        : 'Server returned HTTP 202 Accepted (possible bot JS challenge)',
    };
  }

  const lower = (bodySnippet || '').slice(0, 8000).toLowerCase();
  const server = (headers['server'] || '').toLowerCase();

  if (status === 403 || status === 429 || status === 503) {
    if (
      lower.includes('just a moment...') ||
      lower.includes('cf-browser-verification') ||
      lower.includes('challenge-platform') ||
      (server.includes('cloudflare') && lower.includes('enable javascript and cookies'))
    ) {
      return { blocked: true, reason: `Cloudflare bot challenge (HTTP ${status})` };
    }
    if (lower.includes('datadome') || headers['x-datadome']) {
      return { blocked: true, reason: `DataDome bot protection (HTTP ${status})` };
    }
    if (lower.includes('perimeterx') || lower.includes('px-captcha')) {
      return { blocked: true, reason: `PerimeterX bot challenge (HTTP ${status})` };
    }
    if (lower.includes('access denied') || lower.includes('request blocked')) {
      return { blocked: true, reason: `WAF / server access block (HTTP ${status})` };
    }
    // Plain HTTP 503 without WAF/challenge signatures is an ordinary server outage, not a WAF block
    if (status === 503) {
      return { blocked: false, reason: null };
    }
    return { blocked: true, reason: `Server returned HTTP ${status}` };
  }

  return { blocked: false, reason: null };
}

export async function safeFetch(
  startUrl,
  { timeoutMs = MAIN_TIMEOUT_MS, maxBytes = MAX_BODY_BYTES, fetchImpl = fetch, blockedSelfHost = null, expectHtml = false } = {}
) {
  const startedAt = Date.now();
  const deadline = startedAt + timeoutMs;
  let currentUrl = startUrl;
  const redirectChain = [];

  const controller = new AbortController();
  const masterTimer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const check = validatePublicUrl(currentUrl, { blockedSelfHost });
      if (!check.ok) {
        return {
          ok: false,
          state: 'refused',
          code: check.code,
          error: hop === 0 ? check.reason : `Redirect hop ${hop} refused: ${check.reason}`,
          finalUrl: currentUrl,
          redirectChain,
          elapsedMs: Date.now() - startedAt,
        };
      }

      if (Date.now() >= deadline) {
        return {
          ok: false,
          state: 'error',
          code: 'TIMEOUT',
          error: `Request exceeded ${(timeoutMs / 1000).toFixed(1)}s deadline.`,
          finalUrl: check.normalized,
          redirectChain,
          elapsedMs: Date.now() - startedAt,
        };
      }

      let res;
      try {
        res = await fetchImpl(check.normalized, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
      } catch (err) {
        const isAbort = controller.signal.aborted || err?.name === 'AbortError' || String(err).toLowerCase().includes('abort');
        return {
          ok: false,
          state: 'error',
          code: isAbort ? 'TIMEOUT' : 'FETCH_FAILED',
          error: isAbort
            ? `Server did not respond within ${(timeoutMs / 1000).toFixed(1)}s.`
            : `Could not reach server (${err?.message || 'network error'}).`,
          finalUrl: check.normalized,
          redirectChain,
          elapsedMs: Date.now() - startedAt,
        };
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        await res.body?.cancel().catch(() => {});

        if (!location) {
          return {
            ok: false,
            state: 'error',
            code: 'BROKEN_REDIRECT',
            error: `Server returned HTTP ${res.status} without a Location header.`,
            status: res.status,
            finalUrl: check.normalized,
            redirectChain,
            elapsedMs: Date.now() - startedAt,
          };
        }
        if (hop === MAX_REDIRECTS) {
          return {
            ok: false,
            state: 'error',
            code: 'TOO_MANY_REDIRECTS',
            error: `Stopped after ${MAX_REDIRECTS} redirects (possible redirect loop).`,
            status: res.status,
            finalUrl: check.normalized,
            redirectChain,
            elapsedMs: Date.now() - startedAt,
          };
        }
        let nextUrl;
        try {
          nextUrl = new URL(location, check.normalized).toString();
        } catch {
          return {
            ok: false,
            state: 'error',
            code: 'INVALID_REDIRECT',
            error: `Malformed redirect target: ${location}`,
            status: res.status,
            finalUrl: check.normalized,
            redirectChain,
            elapsedMs: Date.now() - startedAt,
          };
        }
        if (redirectChain.includes(nextUrl) || nextUrl === check.normalized) {
          return {
            ok: false,
            state: 'error',
            code: 'REDIRECT_LOOP',
            error: `Redirect loop detected pointing back to ${nextUrl}.`,
            status: res.status,
            finalUrl: check.normalized,
            redirectChain,
            elapsedMs: Date.now() - startedAt,
          };
        }
        redirectChain.push(check.normalized);
        currentUrl = nextUrl;
        continue;
      }

      const headers = headersToObject(res.headers);
      const contentType = (headers['content-type'] || '').toLowerCase();

      // Short-circuit binary / non-HTML 2xx responses when HTML is expected to save bandwidth & CPU
      const looksHtml = !contentType || contentType.includes('text/html') || contentType.includes('application/xhtml+xml');
      if (expectHtml && res.status >= 200 && res.status < 300 && !looksHtml) {
        await res.body?.cancel().catch(() => {});
        const declaredLen = Number(headers['content-length'] || 0) || 0;
        return {
          ok: true,
          state: 'ok',
          status: res.status,
          statusText: res.statusText || '',
          headers,
          contentType,
          text: '',
          rawBytes: declaredLen,
          truncated: false,
          blockedReason: null,
          finalUrl: check.normalized,
          redirectChain,
          elapsedMs: Date.now() - startedAt,
        };
      }

      // Only read an 8KB snippet on challenge/error statuses to avoid buffering huge error pages
      const effectiveMaxBytes =
        res.status === 202 || res.status === 403 || res.status === 429 || res.status === 503
          ? Math.min(maxBytes, 8192)
          : maxBytes;

      let text, rawBytes, truncated;
      try {
        ({ text, rawBytes, truncated } = await readBoundedText(res, effectiveMaxBytes, controller.signal));
      } catch (err) {
        const isAbort = controller.signal.aborted || err?.name === 'AbortError';
        return {
          ok: false,
          state: 'error',
          code: isAbort ? 'TIMEOUT' : 'BODY_READ_FAILED',
          error: isAbort
            ? `Response body did not finish within ${(timeoutMs / 1000).toFixed(1)}s.`
            : `Connection dropped while reading response body (${err?.message || 'stream error'}).`,
          status: res.status,
          finalUrl: check.normalized,
          redirectChain,
          elapsedMs: Date.now() - startedAt,
        };
      }

      const challenge = detectChallenge(res.status, headers, text);

      return {
        ok: res.status >= 200 && res.status < 300 && !challenge.blocked,
        state: challenge.blocked ? 'blocked' : res.status >= 400 ? 'error' : 'ok',
        status: res.status,
        statusText: res.statusText || '',
        headers,
        contentType,
        text,
        rawBytes,
        truncated,
        blockedReason: challenge.reason,
        finalUrl: check.normalized,
        redirectChain,
        elapsedMs: Date.now() - startedAt,
      };
    }
  } finally {
    clearTimeout(masterTimer);
  }
}

export async function fetchAuxiliaryFiles(
  finalUrl,
  mainHeaders,
  mainHtml,
  { fetchImpl = fetch, blockedSelfHost = null, timeoutMs = AUX_TIMEOUT_MS } = {}
) {
  const origin = new URL(finalUrl).origin;
  const isShopify =
    Boolean(mainHeaders?.['x-shopid']) ||
    Boolean(mainHeaders?.['x-shopify-stage']) ||
    (mainHtml || '').includes('cdn.shopify.com');

  const opts = { timeoutMs, maxBytes: 256 * 1024, fetchImpl, blockedSelfHost };
  const tasks = [
    safeFetch(`${origin}/robots.txt`, opts),
    safeFetch(`${origin}/llms.txt`, opts),
    safeFetch(`${origin}/sitemap.xml`, opts),
  ];
  if (isShopify) {
    tasks.push(safeFetch(`${origin}/shop.md`, { ...opts, maxBytes: 128 * 1024 }));
  }

  const [robots, llmsTxt, sitemap, shopMd] = await Promise.all(tasks);

  const robotsIsHtmlFallback =
    robots.ok &&
    (robots.contentType.includes('text/html') ||
      /^\s*<!doctype\s+html/i.test(robots.text) ||
      /^\s*<html[\s>]/i.test(robots.text));

  const llmsIsValid =
    llmsTxt.ok &&
    !llmsTxt.contentType.includes('text/html') &&
    !/^\s*<!doctype\s+html/i.test(llmsTxt.text) &&
    !/^\s*<html[\s>]/i.test(llmsTxt.text) &&
    llmsTxt.text.trim().length > 10;

  const sitemapIsValid =
    sitemap.ok &&
    (sitemap.contentType.includes('xml') || sitemap.text.includes('<urlset') || sitemap.text.includes('<sitemapindex'));

  const shopMdIsValid = Boolean(
    shopMd &&
      shopMd.ok &&
      !shopMd.contentType.includes('text/html') &&
      shopMd.text.trim().length > 10
  );

  return {
    isShopify,
    robots: {
      ok: robots.ok && !robotsIsHtmlFallback,
      isHtmlFallback: robotsIsHtmlFallback,
      status: robots.status || 0,
      text: robots.ok && !robotsIsHtmlFallback ? robots.text : '',
      url: `${origin}/robots.txt`,
    },
    llmsTxt: {
      found: llmsIsValid,
      status: llmsTxt.status || 0,
      bytes: llmsIsValid ? llmsTxt.rawBytes : 0,
      preview: llmsIsValid ? llmsTxt.text.slice(0, 600) : '',
      url: `${origin}/llms.txt`,
    },
    sitemap: {
      found: sitemapIsValid,
      status: sitemap.status || 0,
      url: `${origin}/sitemap.xml`,
    },
    shopMd: isShopify
      ? { found: shopMdIsValid, status: shopMd?.status || 0, url: `${origin}/shop.md` }
      : null,
  };
}
