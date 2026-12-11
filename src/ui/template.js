/**
 * Self-contained editorial HTML and externalized /app.js (strict CSP: no unsafe-inline scripts)
 * for AEO X-Ray: Plain English default view + Technical X-Ray tab + Head-to-Head Rival Face-Off.
 * Zero external dependencies or CDNs.
 */

export function renderAppHtml(origin = 'https://aeo.rainazar.com') {
  const safeOrigin = (() => {
    try {
      return new URL(String(origin || '')).origin
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    } catch {
      return 'https://aeo.rainazar.com';
    }
  })();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AEO X-Ray: Can AI Actually Understand Your Website?</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta name="description" content="Paste your website (and optionally a competitor) to see how AI search engines read your page, what is holding you back, and what to fix first. Free, no login." />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="AEO X-Ray: Can AI Actually Understand Your Website?" />
  <meta property="og:description" content="Free, no-login AI readability check with Plain English report, Head-to-Head competitor comparison, AI Nutrition Facts label, and developer fix kit." />
  <meta property="og:url" content="${safeOrigin}/" />
  <meta property="og:image" content="${safeOrigin}/og.png" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="AEO X-Ray: Can AI Actually Understand Your Website?" />
  <meta name="twitter:description" content="See how AI reads your site vs. your competitor in 3 seconds. Free, no login." />
  <meta name="twitter:image" content="${safeOrigin}/og.png" />
  <style>
    :root {
      --bg: #f6f4ef;
      --paper: #ffffff;
      --ink: #111111;
      --muted: #57534e;
      --line: #d6d3cb;
      --strong-line: #111111;
      --ok: #156534;
      --ok-bg: #ecfdf3;
      --warn: #a15206;
      --warn-bg: #fff8eb;
      --err: #b91c1c;
      --err-bg: #fef2f2;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--sans);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    .wrap {
      max-width: 1120px;
      margin: 0 auto;
      padding: 24px 18px 64px;
    }

    .topbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 16px;
      border-bottom: 2px solid var(--strong-line);
      gap: 12px;
      flex-wrap: wrap;
    }
    .brand { display: flex; align-items: baseline; gap: 10px; }
    .brand-name { font-size: 19px; font-weight: 900; letter-spacing: -0.02em; }
    .brand-tag { font-size: 13px; color: var(--muted); }
    .top-links { display: flex; gap: 14px; font-size: 13px; flex-wrap: wrap; }
    .top-links a {
      color: var(--ink);
      text-decoration: none;
      border-bottom: 1px solid var(--line);
      padding-bottom: 1px;
    }
    .top-links a:hover { border-color: var(--ink); }

    .hero { padding: 30px 0 22px; }
    .hero h1 {
      margin: 0 0 10px;
      font-size: clamp(30px, 4.6vw, 48px);
      line-height: 1.06;
      letter-spacing: -0.03em;
      max-width: 820px;
    }
    .hero p {
      margin: 0 0 22px;
      color: var(--muted);
      font-size: 17px;
      max-width: 720px;
    }

    .scan-form {
      display: grid;
      grid-template-columns: 1fr auto 1fr auto;
      gap: 10px;
      align-items: center;
    }
    @media (max-width: 780px) {
      .scan-form { grid-template-columns: 1fr; }
      .vs-badge { display: none; }
    }
    .scan-input {
      width: 100%;
      font-family: var(--sans);
      font-size: 16px;
      padding: 14px 16px;
      border: 2px solid var(--strong-line);
      background: var(--paper);
      color: var(--ink);
      border-radius: 8px;
      outline: none;
    }
    .scan-input.secondary {
      border-style: dashed;
      border-color: #78716c;
    }
    .scan-input:focus {
      border-style: solid;
      border-color: var(--strong-line);
      box-shadow: 0 0 0 3px rgba(17, 17, 17, 0.12);
    }
    .vs-badge {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 800;
      color: var(--muted);
      text-transform: uppercase;
      padding: 0 2px;
    }
    .scan-btn {
      font-family: var(--sans);
      font-size: 15px;
      font-weight: 800;
      padding: 15px 24px;
      border: 2px solid var(--strong-line);
      background: var(--strong-line);
      color: #ffffff;
      border-radius: 8px;
      cursor: pointer;
      white-space: nowrap;
    }
    .scan-btn:hover { background: #292524; }
    .scan-btn:disabled { opacity: 0.6; cursor: wait; }

    .presets {
      margin-top: 14px;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 13px;
      color: var(--muted);
    }
    .preset-btn {
      font-family: var(--sans);
      font-size: 13px;
      font-weight: 600;
      padding: 6px 12px;
      background: var(--paper);
      border: 1px solid var(--line);
      border-radius: 999px;
      cursor: pointer;
      color: var(--ink);
    }
    .preset-btn:hover { border-color: var(--ink); }
    .preset-btn.rival {
      background: #111111;
      color: #ffffff;
      border-color: #111111;
    }
    .preset-btn.rival:hover { opacity: 0.88; }

    /* Sample preview before first scan */
    .sample-stage {
      margin-top: 28px;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }
    @media (max-width: 820px) {
      .sample-stage { grid-template-columns: 1fr; }
    }
    .sample-stage.hidden { display: none; }
    .feature-card {
      background: var(--paper);
      border: 1.5px solid var(--line);
      border-radius: 10px;
      padding: 18px;
    }
    .feature-kicker {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      margin-bottom: 6px;
    }
    .feature-card h3 {
      margin: 0 0 6px;
      font-size: 17px;
      line-height: 1.25;
    }
    .feature-card p {
      margin: 0;
      font-size: 14px;
      color: var(--muted);
    }

    .loading {
      display: none;
      margin-top: 24px;
      padding: 18px 20px;
      background: var(--paper);
      border: 1.5px solid var(--line);
      border-radius: 10px;
      font-size: 14px;
      font-weight: 600;
    }
    .loading.show { display: block; }

    .results {
      display: none;
      margin-top: 24px;
      gap: 18px;
      flex-direction: column;
    }
    .results.show { display: flex; }

    /* View Mode Switcher: Plain English vs Technical X-Ray */
    .mode-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .mode-pills {
      display: inline-flex;
      background: #e7e5e0;
      padding: 4px;
      border-radius: 10px;
      gap: 4px;
    }
    .mode-pill {
      font-family: var(--sans);
      font-size: 14px;
      font-weight: 700;
      padding: 8px 16px;
      border-radius: 7px;
      border: none;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }
    .mode-pill.active {
      background: var(--paper);
      color: var(--ink);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
    }

    .verdict {
      padding: 22px 24px;
      border-radius: 12px;
      border: 2px solid var(--strong-line);
      background: var(--paper);
    }
    .verdict.ok { border-color: var(--ok); background: var(--ok-bg); }
    .verdict.warning { border-color: var(--warn); background: var(--warn-bg); }
    .verdict.error { border-color: var(--err); background: var(--err-bg); }
    .verdict-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }
    .verdict-pill {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      padding: 3px 9px;
      border-radius: 4px;
      background: var(--ink);
      color: #fff;
    }
    .verdict.ok .verdict-pill { background: var(--ok); }
    .verdict.warning .verdict-pill { background: var(--warn); }
    .verdict.error .verdict-pill { background: var(--err); }
    .verdict-meta { font-family: var(--mono); font-size: 12px; color: var(--muted); }
    .verdict h2 {
      margin: 4px 0 6px;
      font-size: clamp(22px, 3vw, 30px);
      line-height: 1.18;
      letter-spacing: -0.02em;
    }
    .verdict p { margin: 0; font-size: 15px; color: var(--ink); }

    /* Plain English 3 traffic lights */
    .traffic-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
    }
    @media (max-width: 820px) {
      .traffic-grid { grid-template-columns: 1fr; }
    }
    .traffic-card {
      background: var(--paper);
      border: 1.5px solid var(--line);
      border-top: 5px solid var(--strong-line);
      border-radius: 10px;
      padding: 16px 18px;
    }
    .traffic-card.ok { border-top-color: var(--ok); }
    .traffic-card.warning { border-top-color: var(--warn); }
    .traffic-card.error { border-top-color: var(--err); }
    .traffic-kicker { font-size: 12px; font-weight: 700; color: var(--muted); margin-bottom: 4px; }
    .traffic-status { font-size: 17px; font-weight: 800; margin-bottom: 6px; line-height: 1.25; }
    .traffic-card.ok .traffic-status { color: var(--ok); }
    .traffic-card.warning .traffic-status { color: var(--warn); }
    .traffic-card.error .traffic-status { color: var(--err); }
    .traffic-detail { font-size: 14px; color: var(--muted); margin: 0; }

    /* AI Glasses Highlighter */
    .glasses-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }
    @media (max-width: 780px) { .glasses-grid { grid-template-columns: 1fr; } }
    .highlight-quote {
      background: var(--ok-bg);
      border-left: 4px solid var(--ok);
      padding: 9px 12px;
      border-radius: 4px;
      font-size: 13px;
      margin-bottom: 8px;
    }
    .buzz-chip {
      display: inline-block;
      background: var(--warn-bg);
      border: 1px solid var(--warn);
      color: var(--warn);
      font-size: 12px;
      font-weight: 700;
      padding: 3px 9px;
      border-radius: 999px;
      margin: 0 6px 6px 0;
    }

    /* Fix list */
    .fix-row {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      padding: 12px 0;
      border-bottom: 1px solid var(--line);
    }
    .fix-row:last-child { border-bottom: none; padding-bottom: 0; }
    .fix-num {
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: var(--ink);
      color: #fff;
      font-weight: 800;
      font-size: 13px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 2px;
    }

    /* Tale of the Tape (Head-to-Head Comparison) */
    .tape-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }
    .tape-table th, .tape-table td {
      padding: 11px 12px;
      border-bottom: 1px solid var(--line);
      text-align: left;
    }
    .tape-table th {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
      background: #faf9f6;
    }
    .tape-win {
      font-weight: 800;
      color: var(--ok);
      background: var(--ok-bg);
      border-radius: 4px;
      padding: 2px 7px;
      display: inline-block;
    }
    .tape-lose { color: var(--muted); }

    .grid-2 {
      display: grid;
      grid-template-columns: minmax(0, 380px) minmax(0, 1fr);
      gap: 20px;
      align-items: start;
    }
    @media (max-width: 820px) { .grid-2 { grid-template-columns: 1fr; } }

    .nutrition-card {
      background: #ffffff;
      border: 3px solid #111111;
      padding: 16px 16px 14px;
      border-radius: 2px;
    }
    .nf-title { font-size: 30px; font-weight: 900; line-height: 1; letter-spacing: -0.03em; margin: 0 0 4px; }
    .nf-sub { font-size: 12px; color: var(--muted); font-family: var(--mono); word-break: break-all; padding-bottom: 8px; border-bottom: 10px solid #111111; }
    .nf-row { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; padding: 6px 0; border-bottom: 1px solid #111111; font-size: 13px; }
    .nf-row.thick { border-bottom: 6px solid #111111; }
    .nf-row.med { border-bottom: 3px solid #111111; }
    .nf-val { font-family: var(--mono); font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; }
    .nf-sec-head { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; padding: 8px 0 4px; }
    .nf-quotes { margin: 0; padding: 0 0 8px 16px; font-size: 12px; border-bottom: 3px solid #111111; }
    .nf-quotes li { margin-bottom: 5px; color: #1c1917; }
    .nf-signals { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 0 8px; border-bottom: 1px solid #111111; }
    .sig-pill { font-family: var(--mono); font-size: 11px; padding: 3px 8px; border-radius: 4px; border: 1px solid var(--line); }
    .sig-pill.yes { background: var(--ok-bg); border-color: var(--ok); color: var(--ok); font-weight: 700; }
    .sig-pill.no { background: #f5f5f4; color: var(--muted); }
    .nf-foot { padding-top: 8px; font-size: 11px; color: var(--muted); line-height: 1.35; }
    .nf-actions { margin-top: 10px; display: flex; gap: 6px; flex-wrap: wrap; }

    .stack { display: flex; flex-direction: column; gap: 16px; }
    .card {
      background: var(--paper);
      border: 1.5px solid var(--line);
      border-radius: 10px;
      padding: 18px 20px;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
      flex-wrap: wrap;
    }
    .card-title { font-size: 16px; font-weight: 800; margin: 0; }
    .card-sub { font-size: 13px; color: var(--muted); margin: 0 0 12px; }

    .conflict-item {
      border: 2px solid var(--err);
      background: var(--err-bg);
      border-radius: 8px;
      padding: 12px 14px;
      margin-bottom: 10px;
    }
    .conflict-item:last-child { margin-bottom: 0; }
    .conflict-quotes { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 8px 0; }
    @media (max-width: 600px) { .conflict-quotes { grid-template-columns: 1fr; } }
    .quote-box { background: #fff; border: 1px solid var(--line); border-radius: 4px; padding: 8px 10px; font-family: var(--mono); font-size: 12px; word-break: break-word; }
    .quote-label { font-family: var(--sans); font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--muted); margin-bottom: 3px; }

    .bot-group-label { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 10px 0 6px; }
    .bot-group-label:first-of-type { margin-top: 0; }
    .bot-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 8px; }
    .bot-cell { border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; font-size: 12px; display: flex; justify-content: space-between; align-items: center; gap: 6px; }
    .badge { font-family: var(--mono); font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 4px; white-space: nowrap; }
    .badge.ok { background: var(--ok-bg); color: var(--ok); }
    .badge.err { background: var(--err-bg); color: var(--err); }
    .badge.warn { background: var(--warn-bg); color: var(--warn); }
    .badge.muted { background: #f5f5f4; color: var(--muted); }

    .btn {
      font-family: var(--sans);
      font-size: 13px;
      font-weight: 700;
      padding: 9px 14px;
      border-radius: 7px;
      border: 1.5px solid var(--strong-line);
      background: var(--paper);
      color: var(--ink);
      cursor: pointer;
    }
    .btn.primary { background: var(--strong-line); color: #fff; }
    .btn:hover { opacity: 0.88; }

    .tabs { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
    .tab-btn { font-family: var(--mono); font-size: 12px; font-weight: 700; padding: 6px 10px; border: 1px solid var(--line); background: #f5f5f4; color: var(--muted); border-radius: 5px; cursor: pointer; }
    .tab-btn.active { background: var(--strong-line); color: #fff; border-color: var(--strong-line); }

    .xray-box { background: #141413; color: #f5f5f4; font-family: var(--mono); font-size: 12px; line-height: 1.55; padding: 14px; border-radius: 6px; max-height: 280px; overflow: auto; white-space: pre-wrap; word-break: break-word; }
    .fix-preview { background: #faf9f6; color: var(--ink); border: 1px solid var(--line); font-family: var(--mono); font-size: 12px; line-height: 1.5; padding: 12px; border-radius: 6px; max-height: 220px; overflow: auto; white-space: pre-wrap; word-break: break-word; }
    .curl-bar { margin-top: 10px; display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #f5f5f4; border: 1px solid var(--line); padding: 8px 12px; border-radius: 6px; font-family: var(--mono); font-size: 12px; flex-wrap: wrap; }
    .curl-bar span, .curl-bar code { min-width: 0; overflow-wrap: anywhere; word-break: break-word; }
    .hidden { display: none !important; }

    .footer {
      margin-top: 44px;
      padding-top: 16px;
      border-top: 1px solid var(--line);
      font-size: 12px;
      color: var(--muted);
      display: flex;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div class="brand">
        <span class="brand-name">AEO X-Ray</span>
        <span class="brand-tag">Free AI Readability Check</span>
      </div>
      <nav class="top-links">
        <a href="https://rainazar.com" rel="noopener">rainazar.com</a>
        <a href="https://github.com/rnnh-code/aeo-xray" rel="noopener">GitHub</a>
        <a href="/visibility">Do customers find you in AI search?</a>
        <a href="#honest-scope">How it works</a>
      </nav>
    </header>

    <section class="hero">
      <h1>Can AI actually understand your website?</h1>
      <p>Paste your website (and optionally a competitor) to see how ChatGPT, Claude, and Google AI read your page, what is holding you back, and what to fix first. Free, no login.</p>

      <form id="scan-form" class="scan-form">
        <input
          id="url-input"
          class="scan-input"
          type="text"
          inputmode="url"
          autocapitalize="none"
          autocorrect="off"
          placeholder="Your website (e.g. stripe.com)"
          autocomplete="off"
          spellcheck="false"
          aria-label="Your website URL"
        />
        <span class="vs-badge">vs</span>
        <input
          id="rival-input"
          class="scan-input secondary"
          type="text"
          inputmode="url"
          autocapitalize="none"
          autocorrect="off"
          placeholder="Competitor (optional)"
          autocomplete="off"
          spellcheck="false"
          aria-label="Optional competitor URL"
        />
        <button id="scan-btn" class="scan-btn" type="submit">Check My Site</button>
      </form>

      <div class="presets">
        <span>Try live:</span>
        <button type="button" class="preset-btn" data-url="https://stripe.com">stripe.com</button>
        <button type="button" class="preset-btn" data-url="https://cloudflare.com">cloudflare.com</button>
        <button type="button" class="preset-btn rival" data-url="https://stripe.com" data-rival="https://squareup.com">⚡ stripe.com vs squareup.com</button>
        <button type="button" class="preset-btn rival" data-url="https://vercel.com" data-rival="https://www.netlify.com">⚡ vercel.com vs netlify.com</button>
      </div>
    </section>

    <!-- Friendly 3-card preview before first scan -->
    <section id="sample-stage" class="sample-stage" aria-label="What you will get">
      <div class="feature-card">
        <div class="feature-kicker">1 · Plain English Report</div>
        <h3>3 simple answers in 5 seconds</h3>
        <p>Can AI read your page? Are you accidentally blocking AI search? Are your prices and facts clear and consistent? Zero jargon.</p>
      </div>
      <div class="feature-card">
        <div class="feature-kicker">2 · Head-to-Head Rival Mode</div>
        <h3>See how you stack up against a competitor</h3>
        <p>Paste a rival URL to see a side-by-side Tale of the Tape: who gives AI more quotable facts, fewer buzzwords, and cleaner access.</p>
      </div>
      <div class="feature-card">
        <div class="feature-kicker">3 · Technical X-Ray + Fix Kit</div>
        <h3>One click to hand off to your developer</h3>
        <p>Switch to Developer X-Ray anytime for the AI Nutrition Facts label, raw non-JS text, curl proof, and a ready-to-paste fix prompt.</p>
      </div>
    </section>

    <div id="loading" class="loading" role="status" aria-live="polite">
      Checking how AI reads your site...
    </div>

    <main id="results" class="results"></main>

    <footer id="honest-scope" class="footer">
      <div>
        <strong>Honest scope:</strong> AEO X-Ray checks what a plain HTTP request receives from one URL (or two URLs side by side). It measures real readability, crawler rules, and page contradictions without inventing fake "ChatGPT ranking" scores.
      </div>
      <div>Free on Cloudflare Workers · <a href="https://github.com/rnnh-code/aeo-xray" rel="noopener" style="color:inherit;">Open Source</a></div>
    </footer>
  </div>

  <script src="/app.js" defer></script>
</body>
</html>`;
}

export function renderClientJs() {
  return `(() => {
  const form = document.getElementById('scan-form');
  const input = document.getElementById('url-input');
  const rivalInput = document.getElementById('rival-input');
  const btn = document.getElementById('scan-btn');
  const loading = document.getElementById('loading');
  const results = document.getElementById('results');
  const sampleStage = document.getElementById('sample-stage');

  let activeScanId = 0;

  function updateBtnLabel() {
    if (btn.disabled) return;
    btn.textContent = rivalInput.value.trim() ? 'Compare Head-to-Head' : 'Check My Site';
  }
  rivalInput.addEventListener('input', updateBtnLabel);

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtBytes(n) {
    if (n === null || n === undefined) return 'n/a';
    if (n < 1024) return n + ' B';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + ' MB';
    return (n / 1024).toFixed(1) + ' KB';
  }

  async function copyText(text, buttonEl, doneLabel = 'Copied!') {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    const orig = buttonEl.textContent;
    buttonEl.textContent = ok ? doneLabel : 'Copy failed';
    setTimeout(() => { buttonEl.textContent = orig; }, 1800);
  }

  function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ctx.measureText(text.slice(0, mid) + '...').width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return text.slice(0, lo) + '...';
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    const words = String(text || '').split(/\\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const test = cur ? cur + ' ' + word : word;
      if (ctx.measureText(test).width <= maxWidth) {
        cur = test;
      } else {
        if (cur) lines.push(cur);
        if (lines.length === maxLines - 1) {
          lines.push(fitText(ctx, words.slice(i).join(' '), maxWidth));
          return lines;
        }
        cur = word;
      }
    }
    if (cur && lines.length < maxLines) lines.push(fitText(ctx, cur, maxWidth));
    return lines;
  }

  function downloadNutritionPng(data) {
    const canvas = document.createElement('canvas');
    const w = 720, h = 640, innerW = w - 72;
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#111111'; ctx.lineWidth = 8; ctx.strokeRect(12, 12, w - 24, h - 24);

    ctx.fillStyle = '#111111';
    ctx.font = '900 44px -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif';
    ctx.fillText('AI Nutrition Facts', 36, 72, innerW);

    ctx.fillStyle = '#57534e';
    ctx.font = '600 17px ui-monospace, Menlo, monospace';
    ctx.fillText(fitText(ctx, 'URL: ' + data.finalUrl, innerW), 36, 102, innerW);
    ctx.fillStyle = '#111111'; ctx.fillRect(36, 118, innerW, 12);

    const searchBots = data.botAudit.bots.filter((b) => b.role === 'search' || b.role === 'live');
    const searchAllowed = searchBots.filter((b) => b.status === 'allowed' || b.status === 'allowed_default').length;

    const rows = [
      ['Plain Verdict', data.plainSummary.headline],
      ['Readable Words (no JS)', data.metrics.wordCount.toLocaleString()],
      ['Raw HTML Payload', fmtBytes(data.metrics.rawBytes)],
      ['AI Search Bots Open', searchAllowed + ' / ' + searchBots.length],
      ['Same-Page Contradictions', String((data.contradictions || []).length)],
      ['Quotable Facts Found', String(data.nutritionLabel.concreteFactCount)],
      ['Vague Buzzwords', String(data.nutritionLabel.hypeTotal)],
    ];

    let y = 166;
    rows.forEach(([label, val], idx) => {
      ctx.fillStyle = '#111111';
      ctx.font = idx === 0 ? '800 19px -apple-system, Helvetica, Arial, sans-serif' : '600 19px -apple-system, Helvetica, Arial, sans-serif';
      ctx.fillText(label, 36, y);
      ctx.font = '700 19px ui-monospace, Menlo, monospace';
      const fittedVal = fitText(ctx, val, idx === 0 ? 410 : 280);
      const tw = ctx.measureText(fittedVal).width;
      ctx.fillText(fittedVal, w - 36 - tw, y);
      ctx.fillStyle = '#111111';
      ctx.fillRect(36, y + 14, innerW, idx === 0 || idx === rows.length - 1 ? 5 : 1);
      y += 45;
    });

    ctx.fillStyle = '#57534e';
    ctx.font = '700 14px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText('CONCRETE QUOTED FACT:', 36, y + 12);
    ctx.fillStyle = '#111111';
    ctx.font = '500 16px ui-monospace, Menlo, monospace';
    const rawQuote = data.nutritionLabel.concreteFacts[0] || 'No concrete numeric facts found in plain HTML.';
    wrapLines(ctx, '"' + rawQuote + '"', innerW, 2).forEach((line, i) => ctx.fillText(line, 36, y + 38 + i * 24, innerW));

    ctx.fillStyle = '#57534e';
    ctx.font = '600 15px ui-monospace, Menlo, monospace';
    ctx.fillText('AEO X-Ray · aeo.rainazar.com', 36, h - 28, innerW);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'ai-nutrition-facts.png';
    a.click();
  }

  function downloadComparePng(cmp) {
    const canvas = document.createElement('canvas');
    const w = 900, h = 580, innerW = w - 80;
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#f6f4ef'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(20, 20, w - 40, h - 40);
    ctx.strokeStyle = '#111111'; ctx.lineWidth = 6; ctx.strokeRect(20, 20, w - 40, h - 40);

    ctx.fillStyle = '#57534e';
    ctx.font = '800 16px ui-monospace, Menlo, monospace';
    ctx.fillText('AI READABILITY FACE-OFF · TALE OF THE TAPE', 48, 66);

    ctx.fillStyle = '#111111';
    ctx.font = '900 32px -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif';
    ctx.fillText(fitText(ctx, cmp.nameA + '  vs  ' + cmp.nameB, innerW), 48, 110);

    ctx.fillStyle = '#156534';
    ctx.font = '700 20px -apple-system, Helvetica, Arial, sans-serif';
    ctx.fillText(fitText(ctx, cmp.headline, innerW), 48, 144);

    ctx.fillStyle = '#111111'; ctx.fillRect(48, 162, innerW, 6);

    let y = 204;
    cmp.rows.forEach((row) => {
      ctx.fillStyle = '#57534e';
      ctx.font = '600 18px -apple-system, Helvetica, Arial, sans-serif';
      ctx.fillText(row.metric, 48, y);

      ctx.font = row.edge === 'a' ? '800 18px ui-monospace, Menlo, monospace' : '600 18px ui-monospace, Menlo, monospace';
      ctx.fillStyle = row.edge === 'a' ? '#156534' : '#111111';
      ctx.fillText(fitText(ctx, row.valA, 190), 430, y);

      ctx.font = row.edge === 'b' ? '800 18px ui-monospace, Menlo, monospace' : '600 18px ui-monospace, Menlo, monospace';
      ctx.fillStyle = row.edge === 'b' ? '#156534' : '#111111';
      ctx.fillText(fitText(ctx, row.valB, 190), 650, y);

      ctx.fillStyle = '#d6d3cb'; ctx.fillRect(48, y + 14, innerW, 1);
      y += 46;
    });

    ctx.fillStyle = '#57534e';
    ctx.font = '600 15px ui-monospace, Menlo, monospace';
    ctx.fillText('Measured live via plain HTTP · aeo.rainazar.com', 48, h - 38);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'aeo-faceoff.png';
    a.click();
  }

  function renderErrorReport(data) {
    const v = data.verdict || { tone: 'error', label: 'Error', headline: 'Could not scan URL.', subline: '' };
    const wafHint = data.state === 'blocked'
      ? '<p style="margin-top:8px;font-size:14px;"><strong>Next step for your developer:</strong> Check your WAF or CDN bot rules (Cloudflare, AWS WAF, DataDome) and allow verified AI search bots such as OAI-SearchBot, Claude-SearchBot, and PerplexityBot.</p>'
      : '';
    results.innerHTML =
      '<section class="verdict ' + esc(v.tone) + '">' +
        '<div class="verdict-top">' +
          '<span class="verdict-pill">' + esc(v.label) + '</span>' +
          '<span class="verdict-meta">' + esc(data.code || '') + ' · ' + esc(data.elapsedMs || 0) + ' ms</span>' +
        '</div>' +
        '<h2>' + esc(v.headline) + '</h2>' +
        '<p>' + esc(v.subline) + '</p>' +
        wafHint +
        (data.curlCmd
          ? '<div class="curl-bar"><span>Verify: <code>' + esc(data.curlCmd) + '</code></span><button type="button" class="preset-btn" id="btn-copy-err-curl">Copy curl</button></div>'
          : '') +
      '</section>';
    results.classList.add('show');
    const errCopyBtn = document.getElementById('btn-copy-err-curl');
    if (errCopyBtn && data.curlCmd) errCopyBtn.addEventListener('click', (e) => copyText(data.curlCmd, e.target));
  }

  function renderCompareReport(cmp) {
    const shareLink = location.origin + '/?url=' + encodeURIComponent(cmp.a.finalUrl) + '&rival=' + encodeURIComponent(cmp.b.finalUrl);
    const xSummary = [
      'AI Readability Face-Off: ' + cmp.nameA + ' vs ' + cmp.nameB,
      cmp.headline,
      ...cmp.rows.slice(0, 4).map((r) => '- ' + r.metric + ': ' + r.valA + ' vs ' + r.valB),
      'Test yours free: ' + shareLink,
    ].join('\\n');

    const rowsHtml = cmp.rows.map((r) =>
      '<tr>' +
        '<td><strong>' + esc(r.metric) + '</strong></td>' +
        '<td><span class="' + (r.edge === 'a' ? 'tape-win' : 'tape-lose') + '">' + esc(r.valA) + (r.edge === 'a' ? ' ✓' : '') + '</span></td>' +
        '<td><span class="' + (r.edge === 'b' ? 'tape-win' : 'tape-lose') + '">' + esc(r.valB) + (r.edge === 'b' ? ' ✓' : '') + '</span></td>' +
      '</tr>'
    ).join('');

    const quotesFor = (r) => {
      if (!r.ok) return '<p class="card-sub">' + esc(r.verdict.headline) + '</p>';
      const list = r.nutritionLabel.concreteFacts.slice(0, 3);
      return list.length > 0
        ? list.map((q) => '<div class="highlight-quote">"' + esc(q) + '"</div>').join('')
        : '<p class="card-sub">No concrete numeric facts found in plain text.</p>';
    };

    results.innerHTML =
      '<section class="verdict ok">' +
        '<div class="verdict-top">' +
          '<span class="verdict-pill">Head-to-Head Face-Off</span>' +
          '<span class="verdict-meta">Both scanned live in ' + cmp.elapsedMs + ' ms</span>' +
        '</div>' +
        '<h2>' + esc(cmp.headline) + '</h2>' +
        '<p>Both sites were checked side by side to see which one gives AI tools clearer facts to quote.</p>' +
        '<div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="btn primary" id="btn-cmp-png">Download VS Card PNG</button>' +
          '<button type="button" class="btn" id="btn-cmp-x">Copy X Post Summary</button>' +
          '<button type="button" class="btn" id="btn-cmp-link">Copy Share Link</button>' +
          '<button type="button" class="btn" id="btn-inspect-a">Full Report: ' + esc(cmp.nameA) + '</button>' +
          '<button type="button" class="btn" id="btn-inspect-b">Full Report: ' + esc(cmp.nameB) + '</button>' +
        '</div>' +
      '</section>' +

      '<div class="card" style="overflow-x:auto;">' +
        '<div class="card-head"><h3 class="card-title">Tale of the Tape</h3></div>' +
        '<table class="tape-table">' +
          '<thead><tr><th>Measured Check</th><th>' + esc(cmp.nameA) + '</th><th>' + esc(cmp.nameB) + '</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +

      '<div class="glasses-grid">' +
        '<div class="card">' +
          '<div class="card-head"><h3 class="card-title">What AI Can Quote from ' + esc(cmp.nameA) + '</h3></div>' +
          quotesFor(cmp.a) +
        '</div>' +
        '<div class="card">' +
          '<div class="card-head"><h3 class="card-title">What AI Can Quote from ' + esc(cmp.nameB) + '</h3></div>' +
          quotesFor(cmp.b) +
        '</div>' +
      '</div>';

    results.classList.add('show');

    document.getElementById('btn-cmp-png').addEventListener('click', () => downloadComparePng(cmp));
    document.getElementById('btn-cmp-x').addEventListener('click', (e) => copyText(xSummary, e.target));
    document.getElementById('btn-cmp-link').addEventListener('click', (e) => copyText(shareLink, e.target));
    document.getElementById('btn-inspect-a').addEventListener('click', () => {
      rivalInput.value = '';
      updateBtnLabel();
      if (cmp.a.ok) renderSingleReport(cmp.a);
      else renderErrorReport(cmp.a);
    });
    document.getElementById('btn-inspect-b').addEventListener('click', () => {
      input.value = cmp.b.finalUrl;
      rivalInput.value = '';
      updateBtnLabel();
      if (cmp.b.ok) renderSingleReport(cmp.b);
      else renderErrorReport(cmp.b);
    });
  }

  function renderSingleReport(data) {
    const v = data.verdict;
    const ps = data.plainSummary;
    const m = data.metrics;
    const nf = data.nutritionLabel;
    const ba = data.botAudit;
    const aux = data.auxiliary;
    const conflicts = data.contradictions || [];

    const searchBots = ba.bots.filter((b) => b.role === 'search' || b.role === 'live');
    const trainingBots = ba.bots.filter((b) => b.role === 'training');
    const searchAllowed = searchBots.filter((b) => b.status === 'allowed' || b.status === 'allowed_default').length;

    const trafficHtml = ps.cards.map((c) =>
      '<div class="traffic-card ' + esc(c.tone) + '">' +
        '<div class="traffic-kicker">' + esc(c.label) + '</div>' +
        '<div class="traffic-status">' + esc(c.status) + '</div>' +
        '<p class="traffic-detail">' + esc(c.detail) + '</p>' +
      '</div>'
    ).join('');

    const quotesPlainHtml = nf.concreteFacts.length > 0
      ? nf.concreteFacts.slice(0, 4).map((q) => '<div class="highlight-quote">"' + esc(q) + '"</div>').join('')
      : '<p class="card-sub">No concrete numbers (prices, percentages, or limits) were found in plain text. AI assistants love quoting specific facts.</p>';

    const buzzChipsHtml = nf.hypeMatches.length > 0
      ? nf.hypeMatches.map((h) => '<span class="buzz-chip">' + esc(h.word) + ' ×' + h.count + '</span>').join('')
      : '<span class="badge ok">0 vague buzzwords found (clean, direct writing)</span>';

    const signalsHtml = nf.buyerSignals.map((s) =>
      '<span class="sig-pill ' + (s.found ? 'yes' : 'no') + '">' + (s.found ? '✓' : '×') + ' ' + esc(s.label) + '</span>'
    ).join('');

    const fixesPlainHtml = ps.topFixes.length > 0
      ? ps.topFixes.map((f, i) =>
          '<div class="fix-row">' +
            '<div class="fix-num">' + (i + 1) + '</div>' +
            '<div><div style="font-weight:800;font-size:15px;">' + esc(f.title) + '</div><div style="font-size:14px;color:var(--muted);">' + esc(f.why) + '</div></div>' +
          '</div>'
        ).join('')
      : '<p style="margin:0;font-size:14px;color:var(--ok);font-weight:700;">No major technical fixes needed on this URL. Try comparing against a competitor above to see who gives AI richer facts.</p>';

    const quotesTechHtml = nf.concreteFacts.length > 0
      ? nf.concreteFacts.map((q) => '<li>"' + esc(q) + '"</li>').join('')
      : '<li>No concrete numeric facts found in plain HTML.</li>';

    const conflictsHtml = conflicts.length > 0
      ? '<div class="card">' +
          '<div class="card-head"><h3 class="card-title">Same-Page Contradictions (' + conflicts.length + ')</h3><span class="badge err">Action needed</span></div>' +
          conflicts.map((c) =>
            '<div class="conflict-item">' +
              '<strong>' + esc(c.title) + '</strong>' +
              '<div class="conflict-quotes">' +
                '<div class="quote-box"><div class="quote-label">Page / Visible</div>' + esc(c.visibleQuote) + '</div>' +
                '<div class="quote-box"><div class="quote-label">Code / Metadata</div>' + esc(c.codeQuote) + '</div>' +
              '</div>' +
              '<div style="font-size:12px;margin-bottom:4px;"><strong>Why it matters:</strong> ' + esc(c.whyItMatters) + '</div>' +
              '<div style="font-size:12px;"><strong>Fix:</strong> ' + esc(c.fix) + '</div>' +
            '</div>'
          ).join('') +
        '</div>'
      : '<div class="card" style="padding:12px 16px;"><div class="card-head" style="margin:0;"><h3 class="card-title">Same-Page Contradictions</h3><span class="badge ok">0 found</span></div></div>';

    const renderBotCells = (list) => list.map((b) => {
      const badgeClass = b.status === 'blocked' ? 'err' : b.status === 'unknown' ? 'warn' : 'ok';
      const badgeText = b.status === 'blocked' ? 'Blocked' : b.status === 'unknown' ? 'Unknown' : 'Allowed';
      return '<div class="bot-cell" title="' + esc(b.matchedRule || 'Default allow') + '">' +
        '<div><div style="font-weight:700;">' + esc(b.label) + '</div><div style="color:var(--muted);font-size:11px;">' + esc(b.owner) + '</div></div>' +
        '<span class="badge ' + badgeClass + '">' + badgeText + '</span></div>';
    }).join('');

    const sitemapFound = aux.sitemap.found || ba.sitemapsInRobots.length > 0;
    const sitemapLabel = aux.sitemap.found ? 'Found' : ba.sitemapsInRobots.length > 0 ? 'Found (robots.txt)' : 'Missing';
    const noiseCueLabel = m.bytesBeforeFirstFact === null ? 'n/a' : fmtBytes(m.bytesBeforeFirstFact) + (m.bytesBeforeFirstFact < 30000 ? ' (early)' : ' (buried)');

    const xSummary = [
      'AI Readability Check for ' + data.finalUrl + ':',
      '- ' + ps.headline,
      '- Readable without JS: ' + m.wordCount.toLocaleString() + ' words',
      '- AI Search bots open: ' + searchAllowed + '/' + searchBots.length,
      '- Quotable facts: ' + nf.concreteFactCount + ' | Buzzwords: ' + nf.hypeTotal,
      'Check yours free: ' + location.origin + '/?url=' + encodeURIComponent(data.finalUrl),
    ].join('\\n');

    results.innerHTML =
      '<div class="mode-bar">' +
        '<div class="mode-pills" role="tablist">' +
          '<button type="button" class="mode-pill active" id="mode-plain" role="tab" aria-selected="true">Plain English</button>' +
          '<button type="button" class="mode-pill" id="mode-tech" role="tab" aria-selected="false">Technical X-Ray</button>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="btn primary" id="btn-dev-handoff">Copy instructions for my developer</button>' +
          '<button type="button" class="btn" id="btn-top-png">Download Card PNG</button>' +
          '<button type="button" class="btn" id="btn-top-rival">Compare vs. Competitor</button>' +
        '</div>' +
      '</div>' +

      '<!-- VIEW 1: PLAIN ENGLISH (DEFAULT) -->' +
      '<div id="view-plain" class="stack">' +
        '<section class="verdict ' + esc(v.tone) + '">' +
          '<div class="verdict-top">' +
            '<span class="verdict-pill">' + esc(data.finalUrl) + '</span>' +
            '<span class="verdict-meta">Checked in ' + data.elapsedMs + ' ms' + (m.truncated ? ' · First 512 KB analyzed' : '') + '</span>' +
          '</div>' +
          '<h2>' + esc(ps.headline) + '</h2>' +
          '<p>' + esc(ps.plainVerdictNote || v.subline) + '</p>' +
        '</section>' +

        '<div class="traffic-grid">' + trafficHtml + '</div>' +

        '<div class="glasses-grid">' +
          '<div class="card">' +
            '<div class="card-head"><h3 class="card-title">What AI Can Actually Quote From Your Page</h3></div>' +
            '<p class="card-sub">Specific numbers and statements lifted verbatim from your plain text:</p>' +
            quotesPlainHtml +
          '</div>' +
          '<div class="card">' +
            '<div class="card-head"><h3 class="card-title">Buzzwords AI Skips &amp; Buyer Questions</h3></div>' +
            '<p class="card-sub">Vague marketing adjectives found on the page:</p>' +
            '<div style="margin-bottom:14px;">' + buzzChipsHtml + '</div>' +
            '<p class="card-sub" style="margin-bottom:6px;">Common buyer questions detected:</p>' +
            '<div class="nf-signals" style="border:none;padding:0;">' + signalsHtml + '</div>' +
          '</div>' +
        '</div>' +

        '<div class="card">' +
          '<div class="card-head">' +
            '<h3 class="card-title">What to Fix First</h3>' +
            '<button type="button" class="btn" id="btn-copy-x-plain">Copy X Summary</button>' +
          '</div>' +
          fixesPlainHtml +
        '</div>' +
      '</div>' +

      '<!-- VIEW 2: TECHNICAL X-RAY -->' +
      '<div id="view-tech" class="stack hidden">' +
        '<div class="grid-2">' +
          '<aside class="nutrition-card">' +
            '<div class="nf-title">AI Nutrition Facts</div>' +
            '<div class="nf-sub">Serving: 1 URL (' + esc(data.finalUrl) + ')</div>' +
            '<div class="nf-row thick"><span><strong>Readable Words (no JS)</strong></span><span class="nf-val">' + m.wordCount.toLocaleString() + '</span></div>' +
            '<div class="nf-row"><span>Raw HTML Payload</span><span class="nf-val">' + fmtBytes(m.rawBytes) + '</span></div>' +
            '<div class="nf-row"><span>Text-to-HTML Ratio</span><span class="nf-val">' + m.textToHtmlRatio + '%</span></div>' +
            '<div class="nf-row"><span>Bytes Before First Passage</span><span class="nf-val">' + noiseCueLabel + '</span></div>' +
            '<div class="nf-row"><span>AI Search Bots Open</span><span class="nf-val">' + searchAllowed + ' / ' + searchBots.length + '</span></div>' +
            '<div class="nf-row"><span>Structured Data (JSON-LD)</span><span class="nf-val">' + (data.jsonLd.types.length > 0 ? esc(data.jsonLd.types.slice(0, 3).join(', ')) : 'None') + '</span></div>' +
            '<div class="nf-row med"><span>Hype Buzzwords</span><span class="nf-val">' + nf.hypeTotal + '</span></div>' +
            '<div class="nf-sec-head">Concrete Verbatim Facts Quoted</div>' +
            '<ul class="nf-quotes">' + quotesTechHtml + '</ul>' +
            '<div class="nf-actions">' +
              '<button type="button" class="btn primary" id="btn-download-png">Download Label PNG</button>' +
              '<button type="button" class="btn" id="btn-copy-link">Share Link</button>' +
            '</div>' +
          '</aside>' +

          '<div class="stack">' +
            conflictsHtml +

            '<div class="card">' +
              '<div class="card-head"><h3 class="card-title">Raw Text a Plain HTTP Client Received (No JS)</h3><span style="font-family:var(--mono);font-size:12px;color:var(--muted);">First 3,500 chars</span></div>' +
              '<div class="xray-box">' + esc(data.plainTextPreview || '(Empty: no readable text returned without JavaScript)') + '</div>' +
              '<div class="curl-bar"><span>Verify: <code>' + esc(data.fixKit.curlCmd) + '</code></span><button type="button" class="preset-btn" id="btn-copy-curl">Copy curl</button></div>' +
            '</div>' +

            '<div class="card">' +
              '<div class="card-head"><h3 class="card-title">Fix Kit (' + data.fixKit.issueCount + ' item' + (data.fixKit.issueCount === 1 ? '' : 's') + ')</h3><button type="button" class="btn" id="btn-download-json">Download JSON</button></div>' +
              '<div class="tabs">' +
                '<button type="button" class="tab-btn active" data-tab="prompt">Coding-Agent Prompt</button>' +
                '<button type="button" class="tab-btn" data-tab="ticket">Engineering Ticket</button>' +
                '<button type="button" class="tab-btn" data-tab="llms">Starter llms.txt</button>' +
              '</div>' +
              '<pre id="fix-preview" class="fix-preview">' + esc(data.fixKit.agentPrompt) + '</pre>' +
              '<div style="margin-top:10px;"><button type="button" class="btn primary" id="btn-copy-active-fix">Copy Coding-Agent Prompt</button></div>' +
            '</div>' +

            '<div class="card">' +
              '<div class="card-head"><h3 class="card-title">AI Crawler Access (robots.txt &amp; Headers)</h3></div>' +
              '<div class="bot-group-label">Search &amp; Live Fetch Crawlers</div>' +
              '<div class="bot-grid">' + renderBotCells(searchBots) + '</div>' +
              '<div class="bot-group-label">Model Training Crawlers (optional opt-out)</div>' +
              '<div class="bot-grid">' + renderBotCells(trainingBots) + '</div>' +
            '</div>' +

            '<div class="card">' +
              '<div class="card-head"><h3 class="card-title">Discovery Files &amp; Structure</h3></div>' +
              '<div class="bot-grid">' +
                '<div class="bot-cell"><span>/llms.txt</span><span class="badge ' + (aux.llmsTxt.found ? 'ok' : 'muted') + '">' + (aux.llmsTxt.found ? fmtBytes(aux.llmsTxt.bytes) : 'Optional · Not set') + '</span></div>' +
                '<div class="bot-cell"><span>Sitemap</span><span class="badge ' + (sitemapFound ? 'ok' : 'warn') + '">' + sitemapLabel + '</span></div>' +
                '<div class="bot-cell"><span>&lt;h1&gt; Tags</span><span class="badge ' + (data.headings.h1s.length === 1 ? 'ok' : 'warn') + '">' + data.headings.h1s.length + '</span></div>' +
                '<div class="bot-cell"><span>Images w/o alt</span><span class="badge ' + (m.imgMissingAlt === 0 ? 'ok' : 'warn') + '">' + m.imgMissingAlt + ' / ' + m.imgCount + '</span></div>' +
                (aux.isShopify ? '<div class="bot-cell"><span>Shopify /shop.md</span><span class="badge ' + (aux.shopMd && aux.shopMd.found ? 'ok' : 'warn') + '">' + (aux.shopMd && aux.shopMd.found ? 'Found' : 'Missing') + '</span></div>' : '') +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    results.classList.add('show');

    const btnPlain = document.getElementById('mode-plain');
    const btnTech = document.getElementById('mode-tech');
    const viewPlain = document.getElementById('view-plain');
    const viewTech = document.getElementById('view-tech');

    btnPlain.addEventListener('click', () => {
      btnPlain.classList.add('active'); btnTech.classList.remove('active');
      viewPlain.classList.remove('hidden'); viewTech.classList.add('hidden');
    });
    btnTech.addEventListener('click', () => {
      btnTech.classList.add('active'); btnPlain.classList.remove('active');
      viewTech.classList.remove('hidden'); viewPlain.classList.add('hidden');
    });

    document.getElementById('btn-dev-handoff').addEventListener('click', (e) => copyText(data.fixKit.engineeringTicket, e.target, 'Copied for developer!'));
    document.getElementById('btn-top-png').addEventListener('click', () => downloadNutritionPng(data));
    document.getElementById('btn-download-png').addEventListener('click', () => downloadNutritionPng(data));
    document.getElementById('btn-copy-x-plain').addEventListener('click', (e) => copyText(xSummary, e.target));
    document.getElementById('btn-top-rival').addEventListener('click', () => {
      rivalInput.focus();
      rivalInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    const fixMap = {
      prompt: { text: data.fixKit.agentPrompt, label: 'Copy Coding-Agent Prompt' },
      ticket: { text: data.fixKit.engineeringTicket, label: 'Copy Engineering Ticket' },
      llms: { text: data.fixKit.starterLlmsTxt, label: 'Copy Starter llms.txt' },
    };
    let activeTab = 'prompt';
    const previewEl = document.getElementById('fix-preview');
    const copyFixBtn = document.getElementById('btn-copy-active-fix');
    results.querySelectorAll('.tab-btn').forEach((tb) => {
      tb.addEventListener('click', () => {
        activeTab = tb.getAttribute('data-tab') || 'prompt';
        results.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        tb.classList.add('active');
        previewEl.textContent = fixMap[activeTab].text;
        copyFixBtn.textContent = fixMap[activeTab].label;
      });
    });
    copyFixBtn.addEventListener('click', () => copyText(fixMap[activeTab].text, copyFixBtn));
    document.getElementById('btn-copy-curl').addEventListener('click', (e) => copyText(data.fixKit.curlCmd, e.target));
    document.getElementById('btn-copy-link').addEventListener('click', (e) => copyText(location.origin + '/?url=' + encodeURIComponent(data.finalUrl), e.target));
    document.getElementById('btn-download-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'aeo-xray-report.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    });
  }

  async function runScan(rawUrl, rawRival = '') {
    const target = (rawUrl || '').trim();
    const rival = (rawRival || '').trim();
    if (!target) {
      input.focus();
      return;
    }

    const scanId = ++activeScanId;
    input.value = target;
    rivalInput.value = rival;
    btn.disabled = true;
    btn.textContent = rival ? 'Comparing both...' : 'Checking...';
    if (sampleStage) sampleStage.classList.add('hidden');
    loading.textContent = rival
      ? 'Scanning both websites side by side without JavaScript...'
      : 'Checking how AI reads your site...';
    loading.classList.add('show');
    results.classList.remove('show');

    try {
      const endpoint = rival
        ? '/api/compare?urlA=' + encodeURIComponent(target) + '&urlB=' + encodeURIComponent(rival)
        : '/api/scan?url=' + encodeURIComponent(target);
      const res = await fetch(endpoint);
      const data = await res.json();

      // Ignore stale responses if user triggered a newer scan
      if (scanId !== activeScanId) return;

      const next = new URL(location.href);
      next.searchParams.set('url', target);
      if (rival) next.searchParams.set('rival', rival);
      else next.searchParams.delete('rival');
      history.replaceState(null, '', next.toString());

      if (rival && data.mode === 'compare') {
        renderCompareReport(data);
      } else if (data.ok) {
        renderSingleReport(data);
      } else {
        renderErrorReport(data);
      }
    } catch (err) {
      if (scanId !== activeScanId) return;
      renderErrorReport({
        code: 'NETWORK_ERROR',
        verdict: {
          tone: 'error',
          label: 'Request Failed',
          headline: 'Could not reach AEO X-Ray.',
          subline: (err && err.message) || 'Check your connection and try again.',
        },
      });
    } finally {
      if (scanId === activeScanId) {
        btn.disabled = false;
        updateBtnLabel();
        loading.classList.remove('show');
      }
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runScan(input.value, rivalInput.value);
  });

  document.querySelectorAll('.preset-btn[data-url]').forEach((b) => {
    b.addEventListener('click', () => runScan(b.getAttribute('data-url'), b.getAttribute('data-rival') || ''));
  });

  const params = new URLSearchParams(location.search);
  const initialUrl = params.get('url');
  const initialRival = params.get('rival') || '';
  if (initialUrl) {
    runScan(initialUrl, initialRival);
  }
})();
`;
}
