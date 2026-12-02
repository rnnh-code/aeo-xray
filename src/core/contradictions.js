/**
 * High-precision, bounded-CPU same-page contradiction detector.
 * - Supports Offer, AggregateOffer (lowPrice/highPrice), priceSpecification, and ProductGroup.hasVariant.
 * - Supports prefix ($29, USD 29) and suffix (29 €, 29 USD) currency formats, capped at 256KB scan & 200 unique prices.
 * - Token-aware meta robots parsing (ignores max-image-preview:none, quotes exact <meta name="..."> tag).
 * - Checks protocol + host + path on canonical conflicts.
 */

const CURRENCY_MAP = {
  USD: { symbol: '$', badPrefixes: ['CA', 'CAD', 'C', 'AU', 'AUD', 'A', 'NZ', 'NZD', 'HK', 'HKD', 'S', 'SGD', 'MX', 'MXN', 'NT', 'TWD', 'R'] },
  CAD: { symbol: '$', badPrefixes: ['US', 'USD', 'AU', 'AUD', 'A', 'NZ', 'NZD', 'HK', 'HKD', 'S', 'SGD'] },
  AUD: { symbol: '$', badPrefixes: ['US', 'USD', 'CA', 'CAD', 'C', 'NZ', 'NZD', 'HK', 'HKD', 'S', 'SGD'] },
  EUR: { symbol: '€', badPrefixes: [] },
  GBP: { symbol: '£', badPrefixes: [] },
};

const NON_PRICE_SAMPLE_CONTEXT =
  /\b(?:free\s+shipping|orders?\s+over|delivery|save\s+(?:up\s+to\s+)?[$€£\d]|[$€£]\s?\d+\s+off|\boff\b|discount|coupon|credit|credits|cashback|gift\s+card|voucher|raised|funding|valuation|revenue|market\s+cap|billion|million|trillion)\b/i;

const MAX_PRICE_SCAN_CHARS = 256 * 1024;
const MAX_UNIQUE_PRICES = 200;

function normalizePriceNumber(raw) {
  let s = String(raw).trim();
  if (/^\d{1,6},\d{2}$/.test(s)) {
    s = s.replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }
  const num = Number(s);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function extractOffersFromJsonLd(blocks) {
  const offers = [];
  const pushOffer = (name, rawVal, currency) => {
    if (!currency || offers.length >= 50) return;
    const price = normalizePriceNumber(rawVal);
    if (price !== null) {
      offers.push({ name: name || 'Offer', price, rawPrice: String(rawVal), currency: String(currency).toUpperCase() });
    }
  };

  const visit = (node, parentName = '', depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 20 || offers.length >= 50) return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n, parentName, depth + 1);
      return;
    }
    const name = typeof node.name === 'string' ? node.name : parentName;
    const type = Array.isArray(node['@type']) ? node['@type'].join(',') : String(node['@type'] || '');
    const currency = node.priceCurrency ? String(node.priceCurrency).toUpperCase() : null;

    if (/Offer/i.test(type)) {
      if (node.price !== undefined && node.price !== null) pushOffer(name, node.price, currency);
      if (node.lowPrice !== undefined && node.lowPrice !== null) pushOffer(name, node.lowPrice, currency);
      if (node.highPrice !== undefined && node.highPrice !== null) pushOffer(name, node.highPrice, currency);
      if (node.priceSpecification) visit(node.priceSpecification, name, depth + 1);
    } else if (/PriceSpecification/i.test(type) && node.price !== undefined && node.price !== null) {
      pushOffer(name, node.price, currency);
    }

    if (node.offers) visit(node.offers, name, depth + 1);
    if (node.hasVariant) visit(node.hasVariant, name, depth + 1);
  };
  visit(blocks, '', 0);
  return offers;
}

/**
 * Extracts visible prices for a currency (both prefix "$29"/"USD 29" and suffix "29 €"/"29 USD").
 * Capped at 256KB text scan and deduplicated to at most 200 unique values for O(N) CPU safety.
 */
function extractVisiblePrices(plainText, currency) {
  const cfg = CURRENCY_MAP[currency];
  if (!cfg) return [];

  const text = plainText.length > MAX_PRICE_SCAN_CHARS ? plainText.slice(0, MAX_PRICE_SCAN_CHARS) : plainText;
  const symEsc = cfg.symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const numPart = '(\\d{1,6}(?:,\\d{3})*(?:[.,]\\d{1,2})?)';

  const byValue = new Map();

  const record = (value, matchIdx, matchLen) => {
    if (value === null) return;
    const key = Math.round(value * 100);
    if (byValue.has(key) && byValue.get(key).isCleanSample) return;
    if (!byValue.has(key) && byValue.size >= MAX_UNIQUE_PRICES) return;

    const start = Math.max(0, matchIdx - 35);
    const end = Math.min(text.length, matchIdx + matchLen + 35);
    const quote = text.slice(start, end).replace(/\s+/g, ' ').trim();
    const isCleanSample = !NON_PRICE_SAMPLE_CONTEXT.test(quote);

    if (!byValue.has(key) || isCleanSample) {
      byValue.set(key, { value, quote, isCleanSample });
    }
  };

  // Prefix form: $29.99, US$29, USD 29, €29,99
  const prefixRe = new RegExp(
    `(?:\\b([A-Z]{2,3})\\s?${symEsc}|\\b([A-Z])${symEsc}|${symEsc}|\\b${currency}\\s+)\\s?${numPart}(?!\\s?[kKmMbBtT]\\b|\\d)`,
    'g'
  );
  let m;
  while ((m = prefixRe.exec(text)) !== null) {
    const prefix = (m[1] || m[2] || '').toUpperCase();
    if (prefix && cfg.badPrefixes.includes(prefix)) continue;
    record(normalizePriceNumber(m[3]), m.index, m[0].length);
  }

  // Suffix form: 29 €, 29,99 €, 29 USD
  const suffixRe = new RegExp(
    `(?<![\\d.,])${numPart}\\s?(?:${symEsc}|\\b${currency}\\b)`,
    'g'
  );
  while ((m = suffixRe.exec(text)) !== null) {
    record(normalizePriceNumber(m[1]), m.index, m[0].length);
  }

  return Array.from(byValue.values());
}

/**
 * Token-aware check for standalone 'noindex' or 'none' directives in a meta robots content string.
 * Ignores parameterized directives such as max-image-preview:none.
 */
export function hasStandaloneNoindexOrNone(content) {
  if (!content) return false;
  const parts = String(content).split(',').map((p) => p.trim().toLowerCase());
  for (const part of parts) {
    if (!part || part.includes(':')) continue;
    const words = part.split(/\s+/);
    if (words.includes('noindex') || words.includes('none')) return true;
  }
  return false;
}

function tokenSet(s) {
  return new Set(
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function shareBrandOrDomain(title, ogTitle, finalUrl) {
  const hostCore = (() => {
    try {
      const parts = new URL(finalUrl).hostname.toLowerCase().replace(/^www\./, '').split('.');
      return parts[0] || '';
    } catch {
      return '';
    }
  })();

  const tLower = title.toLowerCase();
  const oLower = ogTitle.toLowerCase();
  if (hostCore.length >= 3 && tLower.includes(hostCore) && oLower.includes(hostCore)) {
    return true;
  }

  const firstToken = (s) => s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/)[0] || '';
  if (firstToken(title).length >= 3 && firstToken(title) === firstToken(ogTitle)) {
    return true;
  }
  return false;
}

function tokenOverlap(a, b) {
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  if (setA.size === 0 || setB.size === 0) return 1;
  let shared = 0;
  for (const w of setA) {
    if (setB.has(w)) shared++;
  }
  return shared / Math.min(setA.size, setB.size);
}

export function detectContradictions(parsed, botAudit, finalUrl) {
  const contradictions = [];

  // 1. Visible Price vs JSON-LD Offer Price (grouped by currency)
  const offers = extractOffersFromJsonLd(parsed.jsonLd.blocks);
  const offersByCurrency = new Map();
  for (const offer of offers) {
    if (!offersByCurrency.has(offer.currency)) offersByCurrency.set(offer.currency, []);
    offersByCurrency.get(offer.currency).push(offer);
  }

  for (const [currency, currencyOffers] of offersByCurrency.entries()) {
    const visiblePrices = extractVisiblePrices(parsed.plainTextFull, currency);
    if (visiblePrices.length === 0) continue;

    const anyOfferMatched = currencyOffers.some((offer) =>
      visiblePrices.some(
        (vp) =>
          Math.abs(vp.value - offer.price) < 1.0 ||
          Math.abs(vp.value * 12 - offer.price) < 1.5 ||
          Math.abs(vp.value - offer.price * 12) < 1.5
      )
    );

    if (!anyOfferMatched) {
      const cleanSample = visiblePrices.find((vp) => vp.isCleanSample);
      if (!cleanSample) continue;
      const firstOffer = currencyOffers[0];
      contradictions.push({
        id: 'PRICE_MISMATCH',
        severity: 'high',
        title: `Visible price disagrees with structured data (JSON-LD ${currency})`,
        visibleQuote: cleanSample.quote,
        codeQuote: `JSON-LD Offer "${firstOffer.name}": ${currency} ${firstOffer.rawPrice}`,
        whyItMatters:
          'AI shopping and answer engines often trust structured data (JSON-LD) pricing over body copy, causing them to quote the wrong price.',
        fix: `Update the structured data Offer price (${firstOffer.rawPrice}) or the visible page price so both match.`,
      });
      break;
    }
  }

  // 2. Real index contradiction: robots.txt DISALLOWS crawling while page ALSO sets meta noindex
  // (Per Google/SEO standards, robots allow + meta noindex is the normal way to noindex a page, so we surface
  // standalone noindex separately as an informational/warning check rather than a false contradiction.)
  const metaEntries = Array.isArray(parsed.meta?.robotsMetaEntries) ? parsed.meta.robotsMetaEntries : [];
  const blockingMeta = metaEntries.find((e) => hasStandaloneNoindexOrNone(e.content)) ||
    (!metaEntries.length && hasStandaloneNoindexOrNone(parsed.meta?.robotsMeta)
      ? { name: 'robots', content: parsed.meta.robotsMeta }
      : null);

  const headerNoindex = Boolean(botAudit.globalHeaderNoindex);
  if ((blockingMeta || headerNoindex) && botAudit.blockedSearchBots.length > 0 && botAudit.robotsFound) {
    contradictions.push({
      id: 'INDEX_CONFLICT',
      severity: 'medium',
      title: 'robots.txt blocks crawlers from seeing this page’s noindex tag',
      visibleQuote: `robots.txt blocks: ${botAudit.blockedSearchBots.join(', ')}`,
      codeQuote: blockingMeta
        ? `<meta name="${blockingMeta.name}" content="${blockingMeta.content}">`
        : botAudit.headerFlags.join('; '),
      whyItMatters:
        'If you block a crawler in robots.txt, it cannot fetch the page to see the noindex tag and may still keep the URL indexed.',
      fix: 'Allow crawling in robots.txt if you want crawlers to see and honor the noindex directive.',
    });
  }

  // 3. Canonical URL points to a different protocol, host, or path than the scanned URL
  if (parsed.meta?.canonical) {
    try {
      const finalObj = new URL(finalUrl);
      const canonObj = new URL(parsed.meta.canonical, finalUrl);
      const normPath = (p) => p.replace(/\/+$/, '') || '/';
      if (
        canonObj.protocol !== finalObj.protocol ||
        canonObj.hostname.toLowerCase() !== finalObj.hostname.toLowerCase() ||
        normPath(canonObj.pathname) !== normPath(finalObj.pathname)
      ) {
        contradictions.push({
          id: 'CANONICAL_CONFLICT',
          severity: 'medium',
          title: 'Canonical tag points AI crawlers to a different URL',
          visibleQuote: `Scanned URL: ${finalObj.origin}${normPath(finalObj.pathname)}`,
          codeQuote: `<link rel="canonical" href="${parsed.meta.canonical}">`,
          whyItMatters:
            'Crawlers treat the canonical link as the true source. If it points elsewhere by mistake, this page loses citation credit.',
          fix: `Point the canonical tag to ${finalObj.origin}${normPath(finalObj.pathname)} unless this page is an intentional duplicate.`,
        });
      }
    } catch {
      // Malformed canonical ignored
    }
  }

  // 4. <title> vs og:title severe divergence
  if (parsed.meta?.title && parsed.meta?.ogTitle) {
    const overlap = tokenOverlap(parsed.meta.title, parsed.meta.ogTitle);
    const sameBrand = shareBrandOrDomain(parsed.meta.title, parsed.meta.ogTitle, finalUrl);
    if (!sameBrand && overlap < 0.2 && parsed.meta.title.length >= 12 && parsed.meta.ogTitle.length >= 12) {
      contradictions.push({
        id: 'TITLE_OG_MISMATCH',
        severity: 'medium',
        title: 'HTML <title> and og:title appear to describe different entities',
        visibleQuote: `<title>: "${parsed.meta.title}"`,
        codeQuote: `og:title: "${parsed.meta.ogTitle}"`,
        whyItMatters:
          'Answer engines merge HTML titles and OpenGraph metadata; completely unrelated titles usually signal stale template tags.',
        fix: 'Align <title> and <meta property="og:title"> so both accurately name the same page.',
      });
    }
  }

  return contradictions;
}
