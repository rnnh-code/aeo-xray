/**
 * Live 10-site verification script (Deeper Test 1 & Test 2).
 * Run with: npm run test:live
 */

import { analyzeUrl } from '../src/core/analyze.js';

const LIVE_SITES = [
  'https://example.com',
  'https://stripe.com',
  'https://docs.github.com',
  'https://news.ycombinator.com',
  'https://www.wikipedia.org',
  'https://cloudflare.com',
  'https://vercel.com',
  'https://shopify.com',
  'https://rainazar.com',
  'http://127.0.0.1', // SSRF refusal test
];

console.log('Running AEO X-Ray live 10-site verification...\n');

for (const url of LIVE_SITES) {
  const r = await analyzeUrl(url);
  const summary = r.ok
    ? `OK [${r.state}] ${r.metrics.wordCount} words | ${r.metrics.rawBytes} B | bots ${r.botAudit.allowedCount}/${r.botAudit.totalCount} | conflicts=${r.contradictions.length} | ${r.elapsedMs}ms`
    : `HANDLED [${r.state}] ${r.code || ''} — ${r.verdict.headline} (${r.elapsedMs}ms)`;
  console.log(`${url.padEnd(32)} -> ${summary}`);
}
