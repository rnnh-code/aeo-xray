# AEO X-Ray

A free, zero-dependency Answer Engine Optimization (AEO / GEO) inspector that shows what an AI crawler actually receives from any URL without JavaScript.

Runs identically on **Cloudflare Workers** ($0/month) and **Node >=20** locally.

## What it does

1. **AI Nutrition Facts Label:** Turns any URL into a verifiable label showing readable words (no JS), raw HTML bytes, noise before the first real content sentence, quoted concrete facts, hype buzzwords, and buyer questions detected, with one-click PNG export and X summary copy.
2. **Same-Page Contradictions:** Flags verifiable conflicts where a page disagrees with itself (for example, visible price `$29` vs. structured-data Offer price `$39`, `robots.txt` allowing crawlers while `<meta name="robots" content="noindex">` blocks indexing, or canonical URL mismatches) and shows both exact quotes side by side.
3. **AI Crawler & Discovery Audit:** Parses `robots.txt` per RFC 9309 (guaranteed linear-time wildcard matcher, query-string aware, 5xx full-disallow compliant) separating **Search/Live crawlers** (`Googlebot`, `OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`) from **Training crawlers** (`GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`), checks `X-Robots-Tag`, `/llms.txt`, `/sitemap.xml`, and `/shop.md` on Shopify storefronts.
4. **Hidden Text & Agentic Trap Check:** Separates suspected prompt-injection strings in hidden HTML/comments from benign hidden UI containers.
5. **Previewable Fix Kit:** Generates a prompt-injection-fenced coding-agent fix prompt (Claude Code, Codex, Cursor), a clean engineering ticket with a POSIX single-quoted `curl` verification command, a starter `llms.txt` built from real page facts, and a downloadable JSON report.
6. **AI Visibility Check (Beta, `/visibility`):** Reads a website's homepage, picks an unbranded customer question plus two one-tap alternative angles, queries Tavily AI search, separates **You appeared**, **Others appeared**, and **We couldn’t get a useful answer**, deduplicates brands across SKU variants, and lets visitors inspect the cited sources. Supports optional `TAVILY_API_KEY` (via `wrangler secret put TAVILY_API_KEY`) or keyless free mode, with 24-hour caching, per-IP limits, and bundled saved examples when free access pauses.

## What it intentionally does NOT do

- It does not fabricate live "ChatGPT ranking" or "AI visibility" percentages from a single-URL fetch.
- It does not run headless browsers or paid LLM APIs, so hosting stays free and results remain 100% verifiable with `curl`.
- It refuses raw IP literals, empty-label/double-dot hosts, private/local/metadata hostnames, self-scans, embedded credentials, non-standard ports, and redirect loops on every hop.

## Security & Hosting Note

Public hosting is designed for **Cloudflare Workers**, which provides platform-level egress isolation against private-IP DNS rebinding. The included `src/dev-server.js` wrapper binds to `127.0.0.1` for local development only and should not be exposed directly to the public internet without a private-IP egress firewall.

## Run locally

```bash
npm run dev
# Open http://127.0.0.1:8788
```

## Run tests

```bash
# Deterministic unit & adversarial security tests (offline)
npm test

# Live 10-site verification against real websites
npm run test:live
```

## Deploy to Cloudflare Workers

```bash
npx wrangler deploy
```

To bind a custom subdomain, uncomment `workers_dev = false`, `preview_urls = false`, and the `routes` block in `wrangler.toml`.

## License

MIT
