/**
 * Orchestrates single-URL AEO X-Ray scans AND Head-to-Head Rival Comparisons.
 * Pure plain-HTTP deterministic analysis: zero LLM tokens, zero fabricated rankings.
 */

import { validatePublicUrl } from './url-safety.js';
import { safeFetch, fetchAuxiliaryFiles } from './fetcher.js';
import { auditBotAccess } from './robots.js';
import { parseHtmlDocument } from './parser.js';
import { detectContradictions, hasStandaloneNoindexOrNone } from './contradictions.js';
import { buildFixKit, shellQuoteUrl } from './fix-kit.js';

function isHtmlContentType(contentType) {
  if (!contentType) return true;
  return contentType.includes('text/html') || contentType.includes('application/xhtml+xml');
}

function buildPlainSummary({ state, parsed, botAudit, contradictions, auxiliary, pageNoindex }) {
  const searchBots = botAudit.bots.filter((b) => b.role === 'search' || b.role === 'live');
  const searchAllowed = searchBots.filter((b) => b.status === 'allowed' || b.status === 'allowed_default').length;
  const buyerAnswered = parsed.nutritionLabel.buyerSignals.filter((s) => s.found).length;
  const buyerTotal = parsed.nutritionLabel.buyerSignals.length;

  // Card 1: Can AI read your page?
  let readCard;
  if (state === 'empty_js_shell') {
    readCard = {
      tone: 'error',
      label: 'Can AI read your page?',
      status: 'Almost blank without JavaScript',
      detail: `A plain request only received ${parsed.wordCount} words. Your real text may be hidden behind client-side scripts.`,
    };
  } else if (state === 'thin_html') {
    readCard = {
      tone: 'warning',
      label: 'Can AI read your page?',
      status: `Very short (${parsed.wordCount} words)`,
      detail: 'AI tools have very little text to read or quote from this page.',
    };
  } else {
    const earlyNote =
      parsed.bytesBeforeFirstFact !== null && parsed.bytesBeforeFirstFact > 40_000
        ? ' Your main message sits fairly deep in the page code.'
        : ' Your main message shows up cleanly.';
    readCard = {
      tone: 'ok',
      label: 'Can AI read your page?',
      status: `Yes (${parsed.wordCount.toLocaleString()} words visible)`,
      detail: `Plain text loaded cleanly without needing JavaScript.${earlyNote}`,
    };
  }

  // Card 2: Are AI search engines welcome?
  let accessCard;
  if (botAudit.robotsOutcome === 'server_error_disallow') {
    accessCard = {
      tone: 'error',
      label: 'Are AI search engines welcome?',
      status: 'Blocked by a server error',
      detail: `Your site's robots.txt returned an error (HTTP ${botAudit.robotsStatus}), which tells crawlers to stay out.`,
    };
  } else if (botAudit.blockedSearchBots.length > 0) {
    accessCard = {
      tone: 'error',
      label: 'Are AI search engines welcome?',
      status: `Blocking ${botAudit.blockedSearchBots.join(', ')}`,
      detail: `${searchAllowed} of ${searchBots.length} AI search crawlers are allowed. Update robots.txt if you want citations there.`,
    };
  } else if (pageNoindex) {
    accessCard = {
      tone: 'warning',
      label: 'Are AI search engines welcome?',
      status: 'Hidden from search (noindex)',
      detail: 'This page explicitly asks search engines not to list it. Remove noindex if you want AI search to cite it.',
    };
  } else {
    accessCard = {
      tone: 'ok',
      label: 'Are AI search engines welcome?',
      status: `Open to all ${searchBots.length} AI search bots`,
      detail: 'Google, OpenAI Search, Claude Search, and Perplexity are all allowed to read this page.',
    };
  }

  // Card 3: Are your facts clear & consistent?
  let factsCard;
  if (contradictions.length > 0) {
    factsCard = {
      tone: 'error',
      label: 'Are your facts clear & consistent?',
      status: `${contradictions.length} conflict${contradictions.length > 1 ? 's' : ''} found`,
      detail: contradictions[0].title + '. Fixing this keeps AI from quoting the wrong info.',
    };
  } else if (parsed.nutritionLabel.concreteFactCount === 0) {
    factsCard = {
      tone: 'warning',
      label: 'Are your facts clear & consistent?',
      status: 'Few concrete numbers to quote',
      detail: `Answered ${buyerAnswered} of ${buyerTotal} common buyer questions, with ${parsed.nutritionLabel.hypeTotal} vague buzzwords.`,
    };
  } else {
    factsCard = {
      tone: 'ok',
      label: 'Are your facts clear & consistent?',
      status: `${parsed.nutritionLabel.concreteFactCount} quotable facts, 0 conflicts`,
      detail: `Answered ${buyerAnswered} of ${buyerTotal} common buyer questions (${parsed.nutritionLabel.hypeTotal} buzzwords found).`,
    };
  }

  // Plain-English top fixes (max 4, zero jargon)
  const topFixes = [];
  if (state === 'empty_js_shell') {
    topFixes.push({
      priority: 'High',
      title: 'Make your main text load without JavaScript',
      why: 'Many AI fetchers only read the initial HTML. Ask your developer to server-render your main copy, headings, and pricing.',
    });
  }
  for (const c of contradictions) {
    topFixes.push({
      priority: 'High',
      title: c.title,
      why: c.fix,
    });
  }
  if (botAudit.blockedSearchBots.length > 0) {
    topFixes.push({
      priority: 'High',
      title: `Unblock ${botAudit.blockedSearchBots.join(', ')} in your robots.txt file`,
      why: 'Your site currently tells these AI search engines to stay away.',
    });
  }
  if (pageNoindex) {
    topFixes.push({
      priority: 'Check',
      title: 'Confirm whether this page should be hidden (noindex)',
      why: 'This page is marked noindex. That is normal for thank-you or login pages, but remove it if you want people finding this page in AI answers.',
    });
  }
  if (parsed.jsonLd.types.length === 0 && parsed.jsonLd.errors.length === 0) {
    topFixes.push({
      priority: 'Medium',
      title: 'Add clear product or company tags (structured data)',
      why: 'Adding a small Organization, Product, or FAQ tag block helps AI read your exact name, pricing, and details without guessing.',
    });
  } else if (parsed.jsonLd.errors.length > 0) {
    topFixes.push({
      priority: 'High',
      title: 'Repair broken structured-data code on this page',
      why: 'There is a syntax error in the page’s hidden data tags, so crawlers have to skip them.',
    });
  }
  if (parsed.nutritionLabel.concreteFactCount === 0 && state === 'readable') {
    topFixes.push({
      priority: 'Medium',
      title: 'Add concrete numbers AI can quote (pricing, specs, limits)',
      why: 'AI assistants skip vague marketing adjectives and prefer pages with specific prices, timelines, and clear who-it-is-for facts.',
    });
  }
  if (!auxiliary.sitemap.found && botAudit.sitemapsInRobots.length === 0) {
    topFixes.push({
      priority: 'Low',
      title: 'Publish a sitemap.xml file',
      why: 'A sitemap gives search and AI crawlers a clean map of all your important pages.',
    });
  }

  const issueCount = topFixes.filter((f) => f.priority === 'High' || f.priority === 'Medium').length;
  const headline =
    readCard.tone === 'error'
      ? 'Your site looks almost blank to plain AI crawlers'
      : accessCard.tone === 'error'
        ? 'Your site is blocking AI search crawlers'
        : contradictions.length > 0
          ? `Your page contradicts itself (${contradictions.length} conflict${contradictions.length > 1 ? 's' : ''})`
          : issueCount === 0
            ? 'Looking sharp: AI can read your site cleanly'
            : `AI can read your site, with ${issueCount} thing${issueCount > 1 ? 's' : ''} worth improving`;

  const plainVerdictNote =
    state === 'empty_js_shell'
      ? 'Most AI tools see a blank page here because the text only loads later in a browser.'
      : state === 'blocked'
        ? 'Your security wall stopped our check. Ask your developer if AI search bots are allowed through.'
        : contradictions.length > 0
          ? 'Your visible page and your hidden site tags do not match. That can make AI quote the wrong price or info.'
          : botAudit.blockedSearchBots.length > 0
            ? 'Your site settings currently tell at least one AI search engine to stay away.'
            : 'AI search tools can load and read your page clearly.';

  return {
    headline,
    plainVerdictNote,
    issueCount,
    cards: [readCard, accessCard, factsCard],
    topFixes: topFixes.slice(0, 4),
    pageNoindex,
  };
}

function determineVerdict({ state, fetchRes, parsed, botAudit, contradictions, pageNoindex }) {
  if (state === 'refused') {
    return {
      tone: 'error',
      label: 'URL Refused',
      headline: fetchRes.error || 'This URL cannot be scanned.',
      subline: 'Raw IPs, private networks, local hosts, credentials, and non-standard ports are blocked by design.',
    };
  }
  if (state === 'blocked') {
    return {
      tone: 'error',
      label: 'Blocked by Server / WAF',
      headline: fetchRes.blockedReason || `Server blocked plain HTTP fetch (HTTP ${fetchRes.status}).`,
      subline: 'Verified AI bots may still be allowlisted on your server; check your server or CDN logs to be sure.',
    };
  }
  if (state === 'non_html') {
    return {
      tone: 'warning',
      label: 'Non-HTML Resource',
      headline: `Server returned ${fetchRes.contentType || 'binary data'} instead of an HTML web page.`,
      subline: 'AEO X-Ray inspects HTML web pages. Paste a regular page URL rather than a PDF, image, or raw API endpoint.',
    };
  }
  if (state === 'error') {
    return {
      tone: 'error',
      label: 'Fetch Failed',
      headline: fetchRes.error || `Server returned HTTP ${fetchRes.status || 'error'}.`,
      subline: 'AI crawlers need a reliable 200 OK response to index and cite a page.',
    };
  }
  if (state === 'empty_js_shell') {
    return {
      tone: 'error',
      label: 'Empty JS Shell',
      headline: `Plain HTTP returned ${parsed.rawBytes.toLocaleString()} bytes of HTML with only ${parsed.wordCount} readable words.`,
      subline: 'A plain HTTP client saw almost no text. If you do not prerender for AI bots, this page may look blank to them.',
    };
  }
  if (parsed.hiddenText.promptInjectionCount > 0) {
    return {
      tone: 'error',
      label: 'Prompt Injection Pattern Detected',
      headline: `Found ${parsed.hiddenText.promptInjectionCount} suspected prompt-injection string(s) in hidden HTML or comments.`,
      subline: 'Hidden instructions aimed at AI assistants can trigger safety filters or indicate injected content.',
    };
  }
  if (contradictions.length > 0) {
    const top = contradictions[0];
    return {
      tone: 'warning',
      label: `${contradictions.length} Page Contradiction${contradictions.length > 1 ? 's' : ''} Found`,
      headline: top.title,
      subline: 'When visible copy disagrees with page code, AI engines often quote the wrong number or drop the citation.',
    };
  }
  if (botAudit.robotsOutcome === 'server_error_disallow') {
    return {
      tone: 'error',
      label: 'robots.txt Server Error (5xx)',
      headline: `/robots.txt returned HTTP ${botAudit.robotsStatus}, which crawlers treat as a full crawl block.`,
      subline: 'Even though the page HTML is readable, compliant AI crawlers must back off until /robots.txt returns 200 or 404.',
    };
  }
  if (botAudit.blockedSearchBots.length > 0) {
    return {
      tone: 'warning',
      label: 'AI Search Bots Blocked',
      headline: `robots.txt blocks ${botAudit.blockedSearchBots.join(', ')} on this path.`,
      subline: `The page itself is readable (${parsed.wordCount.toLocaleString()} words), while robots.txt tells AI search crawlers to stay out.`,
    };
  }
  if (pageNoindex) {
    return {
      tone: 'warning',
      label: 'Excluded from Search (noindex)',
      headline: `Readable HTML (${parsed.wordCount.toLocaleString()} words), but this page sets noindex.`,
      subline: 'That is standard for private or thank-you pages; remove noindex if you want AI search engines to cite this URL.',
    };
  }
  if (state === 'thin_html') {
    return {
      tone: 'warning',
      label: 'Short Page',
      headline: `Only ${parsed.wordCount} readable words arrived without JavaScript.`,
      subline: 'Short pages give answer engines very little concrete copy to quote or cite.',
    };
  }
  if (parsed.jsonLd.errors.length > 0) {
    return {
      tone: 'warning',
      label: 'Broken Structured Data (JSON-LD)',
      headline: `Readable HTML (${parsed.wordCount.toLocaleString()} words), but ${parsed.jsonLd.errors.length} JSON-LD block(s) failed to parse.`,
      subline: 'Malformed JSON-LD prevents crawlers from reading your structured product, pricing, or organization facts.',
    };
  }

  const noiseCue =
    parsed.bytesBeforeFirstFact !== null
      ? parsed.bytesBeforeFirstFact < 30_000
        ? `First content passage appears early (after ${(parsed.bytesBeforeFirstFact / 1024).toFixed(1)} KB of markup).`
        : `First content passage sits deep in the HTML (after ${(parsed.bytesBeforeFirstFact / 1024).toFixed(1)} KB of scripts and nav).`
      : 'HTML arrived cleanly without JavaScript execution.';

  return {
    tone: 'ok',
    label: 'Readable by Plain HTTP',
    headline: `Plain HTTP delivered ${parsed.wordCount.toLocaleString()} readable words in ${(parsed.rawBytes / 1024).toFixed(1)} KB of HTML.`,
    subline: noiseCue,
  };
}

export async function analyzeUrl(rawInput, { fetchImpl = fetch, blockedSelfHost = null } = {}) {
  const startedAt = Date.now();
  const validated = validatePublicUrl(rawInput, { blockedSelfHost });

  if (!validated.ok) {
    const verdict = determineVerdict({
      state: 'refused',
      fetchRes: { error: validated.reason, code: validated.code },
    });
    return {
      ok: false,
      state: 'refused',
      code: validated.code,
      inputUrl: rawInput,
      finalUrl: rawInput,
      scannedAt: new Date().toISOString(),
      elapsedMs: Date.now() - startedAt,
      verdict,
    };
  }

  const mainRes = await safeFetch(validated.normalized, { fetchImpl, blockedSelfHost, expectHtml: true });

  if (!mainRes.ok) {
    const verdict = determineVerdict({ state: mainRes.state, fetchRes: mainRes });
    return {
      ok: false,
      state: mainRes.state,
      code: mainRes.code || `HTTP_${mainRes.status || 'ERR'}`,
      status: mainRes.status || 0,
      inputUrl: rawInput,
      finalUrl: mainRes.finalUrl,
      redirectChain: mainRes.redirectChain,
      scannedAt: new Date().toISOString(),
      elapsedMs: Date.now() - startedAt,
      verdict,
      // Never emit an executable curl command for refused destinations
      curlCmd:
        mainRes.state === 'refused'
          ? null
          : `curl -sS -iL -A 'AEO-XRay/1.0' ${shellQuoteUrl(mainRes.finalUrl)} | head -n 30`,
    };
  }

  if (!isHtmlContentType(mainRes.contentType)) {
    const verdict = determineVerdict({ state: 'non_html', fetchRes: mainRes });
    return {
      ok: false,
      state: 'non_html',
      code: 'NON_HTML',
      status: mainRes.status,
      contentType: mainRes.contentType,
      rawBytes: mainRes.rawBytes,
      inputUrl: rawInput,
      finalUrl: mainRes.finalUrl,
      redirectChain: mainRes.redirectChain,
      scannedAt: new Date().toISOString(),
      elapsedMs: Date.now() - startedAt,
      verdict,
      curlCmd: `curl -sS -I -L -A 'AEO-XRay/1.0' ${shellQuoteUrl(mainRes.finalUrl)} | grep -i content-type`,
    };
  }

  const parsed = parseHtmlDocument(mainRes.text, mainRes.rawBytes);
  const auxBudgetMs = Math.max(800, Math.min(2500, 4800 - (Date.now() - startedAt)));
  const auxiliary = await fetchAuxiliaryFiles(mainRes.finalUrl, mainRes.headers, mainRes.text, {
    fetchImpl,
    blockedSelfHost,
    timeoutMs: auxBudgetMs,
  });

  const finalParsedUrl = new URL(mainRes.finalUrl);
  const targetPathWithQuery = `${finalParsedUrl.pathname || '/'}${finalParsedUrl.search || ''}`;
  const botAudit = auditBotAccess(auxiliary.robots, mainRes.headers, targetPathWithQuery);
  const contradictions = detectContradictions(parsed, botAudit, mainRes.finalUrl);

  const metaEntries = Array.isArray(parsed.meta?.robotsMetaEntries) ? parsed.meta.robotsMetaEntries : [];
  const hasMetaNoindex = metaEntries.some((e) => hasStandaloneNoindexOrNone(e.content));
  const pageNoindex = hasMetaNoindex || Boolean(botAudit.globalHeaderNoindex);

  const state = parsed.isEmptyJsShell ? 'empty_js_shell' : parsed.isThinHtml ? 'thin_html' : 'readable';
  const verdict = determineVerdict({ state, fetchRes: mainRes, parsed, botAudit, contradictions, pageNoindex });
  const plainSummary = buildPlainSummary({ state, parsed, botAudit, contradictions, auxiliary, pageNoindex });

  const metrics = {
    httpStatus: mainRes.status,
    rawBytes: parsed.rawBytes,
    plainTextBytes: parsed.plainTextBytes,
    textToHtmlRatio: parsed.textToHtmlRatio,
    wordCount: parsed.wordCount,
    bytesBeforeFirstFact: parsed.bytesBeforeFirstFact,
    firstFactQuote: parsed.firstFactQuote,
    scriptCount: parsed.scriptCount,
    imgCount: parsed.imgCount,
    imgMissingAlt: parsed.imgMissingAlt,
    tableCount: parsed.tableCount,
    truncated: mainRes.truncated || parsed.analysisTruncated,
    redirectCount: mainRes.redirectChain.length,
  };

  const reportBase = {
    ok: true,
    state,
    inputUrl: rawInput,
    finalUrl: mainRes.finalUrl,
    redirectChain: mainRes.redirectChain,
    scannedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    verdict,
    plainSummary,
    metrics,
    botAudit,
    auxiliary: {
      isShopify: auxiliary.isShopify,
      robotsFound: auxiliary.robots.ok,
      robotsUrl: auxiliary.robots.url,
      llmsTxt: auxiliary.llmsTxt,
      sitemap: auxiliary.sitemap,
      shopMd: auxiliary.shopMd,
    },
    contradictions,
    nutritionLabel: parsed.nutritionLabel,
    hiddenText: parsed.hiddenText,
    meta: parsed.meta,
    headings: parsed.headings,
    jsonLd: {
      count: parsed.jsonLd.blocks.length,
      types: parsed.jsonLd.types,
      errors: parsed.jsonLd.errors,
    },
    plainTextPreview: parsed.plainTextPreview,
    parsed,
  };

  const fixKit = buildFixKit(reportBase);
  delete reportBase.parsed;

  return {
    ...reportBase,
    fixKit,
  };
}

/**
 * Head-to-Head Rival Comparison: fetches both URLs in parallel and builds a
 * verifiable "Tale of the Tape" comparison card.
 */
export async function compareUrls(urlA, urlB, opts = {}) {
  const startedAt = Date.now();
  const [a, b] = await Promise.all([analyzeUrl(urlA, opts), analyzeUrl(urlB, opts)]);

  const hostLabel = (r, fallback) => {
    try {
      return new URL(r.finalUrl).hostname.replace(/^www\./, '');
    } catch {
      return fallback;
    }
  };

  const nameA = hostLabel(a, urlA);
  const nameB = hostLabel(b, urlB);

  const searchOpen = (r) => {
    if (!r.ok) return 0;
    const sb = r.botAudit.bots.filter((x) => x.role === 'search' || x.role === 'live');
    return sb.filter((x) => x.status === 'allowed' || x.status === 'allowed_default').length;
  };
  const buyerScore = (r) => (r.ok ? r.nutritionLabel.buyerSignals.filter((s) => s.found).length : 0);

  const rows = [];
  let winsA = 0;
  let winsB = 0;

  const addRow = (metric, valA, valB, numA, numB, higherWins = true) => {
    let edge = 'tie';
    if (a.ok && b.ok && numA !== null && numB !== null && numA !== numB) {
      const aBetter = higherWins ? numA > numB : numA < numB;
      edge = aBetter ? 'a' : 'b';
      if (aBetter) winsA++;
      else winsB++;
    }
    rows.push({ metric, valA, valB, edge });
  };

  addRow(
    'Readable words (no JS)',
    a.ok ? a.metrics.wordCount.toLocaleString() : a.verdict.label,
    b.ok ? b.metrics.wordCount.toLocaleString() : b.verdict.label,
    a.ok ? a.metrics.wordCount : null,
    b.ok ? b.metrics.wordCount : null,
    true
  );
  addRow(
    'Concrete quotable facts',
    a.ok ? String(a.nutritionLabel.concreteFactCount) : 'n/a',
    b.ok ? String(b.nutritionLabel.concreteFactCount) : 'n/a',
    a.ok ? a.nutritionLabel.concreteFactCount : null,
    b.ok ? b.nutritionLabel.concreteFactCount : null,
    true
  );
  addRow(
    'Buyer questions answered',
    a.ok ? `${buyerScore(a)} / 5` : 'n/a',
    b.ok ? `${buyerScore(b)} / 5` : 'n/a',
    a.ok ? buyerScore(a) : null,
    b.ok ? buyerScore(b) : null,
    true
  );
  addRow(
    'AI search bots open',
    a.ok ? `${searchOpen(a)} / 6` : 'n/a',
    b.ok ? `${searchOpen(b)} / 6` : 'n/a',
    a.ok ? searchOpen(a) : null,
    b.ok ? searchOpen(b) : null,
    true
  );
  addRow(
    'Vague buzzwords (lower = clearer)',
    a.ok ? String(a.nutritionLabel.hypeTotal) : 'n/a',
    b.ok ? String(b.nutritionLabel.hypeTotal) : 'n/a',
    a.ok ? a.nutritionLabel.hypeTotal : null,
    b.ok ? b.nutritionLabel.hypeTotal : null,
    false
  );
  addRow(
    'Page contradictions (lower = cleaner)',
    a.ok ? String(a.contradictions.length) : 'n/a',
    b.ok ? String(b.contradictions.length) : 'n/a',
    a.ok ? a.contradictions.length : null,
    b.ok ? b.contradictions.length : null,
    false
  );
  addRow(
    'Structured data tags',
    a.ok ? (a.jsonLd.types.length > 0 ? a.jsonLd.types.slice(0, 2).join(', ') : 'None') : 'n/a',
    b.ok ? (b.jsonLd.types.length > 0 ? b.jsonLd.types.slice(0, 2).join(', ') : 'None') : 'n/a',
    a.ok ? a.jsonLd.types.length : null,
    b.ok ? b.jsonLd.types.length : null,
    true
  );

  let headline;
  if (!a.ok || !b.ok) {
    headline = `One of the two pages could not be read cleanly (${nameA} vs ${nameB})`;
  } else if (winsA > winsB) {
    headline = `${nameA} is easier for AI to read than ${nameB} (${winsA}–${winsB} on measured checks)`;
  } else if (winsB > winsA) {
    headline = `${nameB} is easier for AI to read than ${nameA} (${winsB}–${winsA} on measured checks)`;
  } else {
    headline = `${nameA} and ${nameB} are tied on AI readability (${winsA}–${winsB})`;
  }

  return {
    ok: a.ok || b.ok,
    mode: 'compare',
    elapsedMs: Date.now() - startedAt,
    nameA,
    nameB,
    winsA,
    winsB,
    headline,
    rows,
    a,
    b,
  };
}
