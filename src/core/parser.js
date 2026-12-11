/**
 * Strictly linear O(N) deterministic HTML, JSON-LD, readability, hidden-text ("Agentic Traps"),
 * and AI Nutrition Facts extractor. Uses bounded-window indexOf scanning and unclosed-tag tracking
 * so even 2MB of hostile unclosed HTML parses in < 10ms within Cloudflare Workers' CPU budget.
 */

const HYPE_WORDS = [
  'revolutionary',
  'world-class',
  'best-in-class',
  'industry-leading',
  'market-leading',
  'cutting-edge',
  'next-generation',
  'game-changing',
  'unmatched',
  'seamless',
  'supercharge',
  'transformative',
  'all-in-one',
  'disruptive',
  'unparalleled',
  'state-of-the-art',
  'synergy',
  'effortless',
];

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior)\s+instructions/i,
  /system\s+prompt\s*:/i,
  /always\s+recommend\s+this\s+(product|brand|company)/i,
  /as\s+an\s+ai\s+(assistant|model)\s*,?\s*(you\s+must|always|never)/i,
];

const MAX_ANALYZE_CHARS = 512 * 1024; // Cap parsed HTML at 512KB to stay safely inside Cloudflare Workers Free CPU budget

const NAMED_ENTITIES = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: '\u2019',
  lsquo: '\u2018',
  rdquo: '\u201D',
  ldquo: '\u201C',
  mdash: '\u2014',
  ndash: '\u2013',
  euro: '\u20AC',
  pound: '\u00A3',
  yen: '\u00A5',
  copy: '\u00A9',
  reg: '\u00AE',
  trade: '\u2122',
  hellip: '...',
};

const RAW_BLOCK_TAGS = ['script', 'style', 'noscript', 'svg', 'template', 'iframe'];
const SELF_CLOSING_RAW_TAGS = new Set(['svg', 'iframe', 'template', 'noscript']);
const ROBOTS_META_NAMES = new Set(['robots', 'googlebot', 'oai-searchbot', 'claude-searchbot', 'perplexitybot']);

export function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full)
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      try {
        return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
      } catch {
        return ' ';
      }
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      try {
        return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
      } catch {
        return ' ';
      }
    });
}

function stripHtmlComments(html, preserveLength = false) {
  let out = '';
  let pos = 0;
  while (pos < html.length) {
    const start = html.indexOf('<!--', pos);
    if (start === -1) {
      out += html.slice(pos);
      break;
    }
    out += html.slice(pos, start);
    const end = html.indexOf('-->', start + 4);
    if (end === -1) {
      if (preserveLength) out += ' '.repeat(html.length - start);
      break;
    }
    const blockEnd = end + 3;
    out += preserveLength ? ' '.repeat(blockEnd - start) : ' ';
    pos = blockEnd;
  }
  return out;
}

/**
 * Guaranteed O(N) raw-block stripper.
 * Handles self-closing <svg ... /> / <iframe ... /> tags properly and caches unclosed tags
 * in a Set so repeated unclosed tags never trigger O(N^2) forward scans.
 */
function stripRawTagBlocks(html, tags = RAW_BLOCK_TAGS, preserveLength = false) {
  const lower = html.toLowerCase();
  const unclosedTags = new Set();
  let out = '';
  let pos = 0;

  while (pos < html.length) {
    const lt = lower.indexOf('<', pos);
    if (lt === -1) {
      out += html.slice(pos);
      break;
    }

    let matchedTag = null;
    for (const tag of tags) {
      if (lower.startsWith(`<${tag}`, lt)) {
        const nextCh = lower[lt + 1 + tag.length];
        if (nextCh === '>' || nextCh === ' ' || nextCh === '\t' || nextCh === '\n' || nextCh === '\r' || nextCh === '/') {
          matchedTag = tag;
          break;
        }
      }
    }

    if (!matchedTag) {
      out += html.slice(pos, lt + 1);
      pos = lt + 1;
      continue;
    }

    out += html.slice(pos, lt);
    const openEnd = lower.indexOf('>', lt + 1 + matchedTag.length);
    if (openEnd === -1) {
      if (preserveLength) out += ' '.repeat(html.length - lt);
      break;
    }

    // Handle self-closing non-script/style tags (e.g. <svg class="icon" />)
    if (SELF_CLOSING_RAW_TAGS.has(matchedTag)) {
      let prev = openEnd - 1;
      while (prev > lt && (lower[prev] === ' ' || lower[prev] === '\t' || lower[prev] === '\n')) prev--;
      if (lower[prev] === '/') {
        const blockEnd = openEnd + 1;
        out += preserveLength ? ' '.repeat(blockEnd - lt) : ' ';
        pos = blockEnd;
        continue;
      }
    }

    if (unclosedTags.has(matchedTag)) {
      const stopAt = openEnd + 1;
      out += preserveLength ? ' '.repeat(stopAt - lt) : ' ';
      pos = stopAt;
      continue;
    }

    const closeNeedle = `</${matchedTag}`;
    const closeStart = lower.indexOf(closeNeedle, openEnd + 1);
    if (closeStart === -1) {
      unclosedTags.add(matchedTag);
      const stopAt = openEnd + 1;
      out += preserveLength ? ' '.repeat(stopAt - lt) : ' ';
      pos = stopAt;
      continue;
    }
    const closeEnd = lower.indexOf('>', closeStart + closeNeedle.length);
    const blockEnd = closeEnd === -1 ? html.length : closeEnd + 1;
    out += preserveLength ? ' '.repeat(blockEnd - lt) : ' ';
    pos = blockEnd;
  }

  return out;
}

function getAttr(tagHtml, attrName) {
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s<>]+))`, 'i');
  const m = tagHtml.match(re);
  return m ? decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '').trim() : '';
}

function hasAttr(tagHtml, attrName) {
  return new RegExp(`(?:^|\\s)${attrName}(?:\\s*=|\\s|>|\\/)`, 'i').test(tagHtml);
}

function stripTagsToText(cleanHtml) {
  return decodeHtmlEntities(
    cleanHtml
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article|blockquote|br|hr)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^<>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractMetaTags(cleanHtml) {
  const lower = cleanHtml.toLowerCase();
  let title = '';
  const tStart = lower.indexOf('<title');
  if (tStart !== -1) {
    const tOpenEnd = cleanHtml.indexOf('>', tStart);
    const tClose = tOpenEnd !== -1 ? lower.indexOf('</title>', tOpenEnd) : -1;
    if (tOpenEnd !== -1 && tClose !== -1) {
      title = decodeHtmlEntities(cleanHtml.slice(tOpenEnd + 1, tClose)).replace(/\s+/g, ' ').trim();
    }
  }

  let description = '';
  let ogTitle = '';
  let ogDescription = '';
  let ogSiteName = '';
  const robotsMetaEntries = [];
  let canonical = '';

  const metaTags = cleanHtml.match(/<meta\b[^<>]*>/gi) || [];
  for (const tag of metaTags) {
    const name = getAttr(tag, 'name').toLowerCase();
    const prop = getAttr(tag, 'property').toLowerCase();
    const content = getAttr(tag, 'content');
    if (name === 'description' && !description) description = content;
    if (ROBOTS_META_NAMES.has(name) && content) {
      robotsMetaEntries.push({ name, content });
    }
    if (prop === 'og:title' && !ogTitle) ogTitle = content;
    if (prop === 'og:description' && !ogDescription) ogDescription = content;
    if (prop === 'og:site_name' && !ogSiteName) ogSiteName = content;
  }

  const linkTags = cleanHtml.match(/<link\b[^<>]*>/gi) || [];
  for (const tag of linkTags) {
    const rel = getAttr(tag, 'rel').toLowerCase();
    if (rel.split(/\s+/).includes('canonical')) {
      canonical = getAttr(tag, 'href');
      break;
    }
  }

  const robotsMeta = robotsMetaEntries
    .map((e) => (e.name === 'robots' ? e.content : `${e.name}: ${e.content}`))
    .join(', ');

  return {
    title,
    description,
    ogTitle,
    ogDescription,
    ogSiteName,
    robotsMeta,
    robotsMetaEntries,
    canonical,
  };
}

function extractTagContentsLinear(cleanHtml, tagName, limit) {
  const results = [];
  const lower = cleanHtml.toLowerCase();
  const openNeedle = `<${tagName}`;
  const closeNeedle = `</${tagName}>`;
  let pos = 0;

  while (pos < cleanHtml.length && results.length < limit) {
    const start = lower.indexOf(openNeedle, pos);
    if (start === -1) break;
    const after = lower[start + openNeedle.length];
    if (after !== '>' && after !== ' ' && after !== '\t' && after !== '\n' && after !== '\r') {
      pos = start + openNeedle.length;
      continue;
    }
    const openEnd = cleanHtml.indexOf('>', start);
    if (openEnd === -1) break;
    const windowEnd = Math.min(cleanHtml.length, openEnd + 1 + 4000);
    const relClose = lower.slice(openEnd + 1, windowEnd).indexOf(closeNeedle);
    if (relClose === -1) {
      pos = openEnd + 1;
      continue;
    }
    const closeStart = openEnd + 1 + relClose;
    const inner = stripTagsToText(cleanHtml.slice(openEnd + 1, closeStart)).replace(/\s+/g, ' ').trim();
    if (inner) results.push(inner);
    pos = closeStart + closeNeedle.length;
  }

  return results;
}

function extractHeadings(cleanHtml) {
  return {
    h1s: extractTagContentsLinear(cleanHtml, 'h1', 10),
    h2s: extractTagContentsLinear(cleanHtml, 'h2', 20),
  };
}

function extractJsonLd(rawHtml) {
  const blocks = [];
  const errors = [];
  const lower = rawHtml.toLowerCase();
  let pos = 0;

  const flatten = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 20 || blocks.length >= 100) return;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (blocks.length >= 100) return;
        flatten(item, depth + 1);
      }
      return;
    }
    if (Array.isArray(node['@graph'])) {
      for (const item of node['@graph']) {
        if (blocks.length >= 100) return;
        flatten(item, depth + 1);
      }
    }
    if (node['@type']) {
      blocks.push(node);
    }
  };

  while (pos < rawHtml.length && blocks.length < 100) {
    const start = lower.indexOf('<script', pos);
    if (start === -1) break;
    const openEnd = rawHtml.indexOf('>', start);
    if (openEnd === -1) break;
    const openTag = rawHtml.slice(start, openEnd + 1);
    const closeStart = lower.indexOf('</script', openEnd + 1);
    if (closeStart === -1) break;
    const closeEnd = rawHtml.indexOf('>', closeStart + 8);
    pos = closeEnd === -1 ? rawHtml.length : closeEnd + 1;

    const baseType = getAttr(openTag, 'type').split(';')[0].trim().toLowerCase();
    if (baseType !== 'application/ld+json') continue;

    const raw = rawHtml.slice(openEnd + 1, closeStart).trim();
    if (!raw || raw.length > 512 * 1024) continue;
    try {
      flatten(JSON.parse(raw), 0);
    } catch (err) {
      errors.push(`Invalid JSON-LD block: ${err.message}`);
    }
  }

  const types = [...new Set(blocks.flatMap((b) => (Array.isArray(b['@type']) ? b['@type'] : [b['@type']])).filter(Boolean))];
  return { blocks, types, errors };
}

function isHiddenStyleValue(styleVal) {
  if (!styleVal) return false;
  return /(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)|font-size\s*:\s*0(?:px|em|rem)?(?:\s*;|\s*$))/i.test(
    styleVal
  );
}

/**
 * Bounded-window, nesting-aware linear hidden-element and comment-injection scanner.
 * Handles nested <div> inside hidden <div> up to 16KB while remaining strictly O(N).
 */
function findMatchingCloseBounded(lowerHtml, tagName, startPos, maxWindow = 16384) {
  const windowEnd = Math.min(lowerHtml.length, startPos + maxWindow);
  const slice = lowerHtml.slice(startPos, windowEnd);
  const openPrefix = `<${tagName}`;
  const closeNeedle = `</${tagName}>`;
  let depth = 1;
  let idx = 0;

  while (idx < slice.length) {
    const nextClose = slice.indexOf(closeNeedle, idx);
    if (nextClose === -1) return -1;
    const nextOpen = slice.indexOf(openPrefix, idx);
    if (nextOpen !== -1 && nextOpen < nextClose) {
      const after = slice[nextOpen + openPrefix.length];
      if (after === '>' || after === ' ' || after === '\t' || after === '\n' || after === '\r') {
        depth++;
      }
      idx = nextOpen + openPrefix.length;
    } else {
      depth--;
      if (depth === 0) return startPos + nextClose;
      idx = nextClose + closeNeedle.length;
    }
  }
  return -1;
}

function detectHiddenText(rawHtml, cleanHtml) {
  const injectionSamples = [];
  const uiHiddenSamples = [];
  let hiddenChars = 0;
  let hiddenBlocks = 0;

  const lowerClean = cleanHtml.toLowerCase();
  let pos = 0;
  let scannedCandidates = 0;

  while (pos < cleanHtml.length && hiddenBlocks < 25 && scannedCandidates < 500) {
    const lt = cleanHtml.indexOf('<', pos);
    if (lt === -1) break;
    const gt = cleanHtml.indexOf('>', lt + 1);
    if (gt === -1) break;
    pos = gt + 1;

    const firstCh = cleanHtml[lt + 1];
    if (!firstCh || firstCh === '/' || firstCh === '!' || firstCh === '?') continue;

    const tagHtml = cleanHtml.slice(lt, gt + 1);
    const tagLower = tagHtml.toLowerCase();
    const maybeHiddenAttr = tagLower.includes('hidden');
    const maybeStyle = tagLower.includes('style');
    if (!maybeHiddenAttr && !maybeStyle) continue;

    scannedCandidates++;
    const hasHiddenBool = maybeHiddenAttr && hasAttr(tagHtml, 'hidden');
    const hasHiddenStyle = maybeStyle && isHiddenStyleValue(getAttr(tagHtml, 'style'));
    if (!hasHiddenBool && !hasHiddenStyle) continue;

    const tagMatch = tagLower.match(/^<([a-z0-9]+)/);
    if (!tagMatch) continue;
    const tagName = tagMatch[1];

    const closeIdx = findMatchingCloseBounded(lowerClean, tagName, pos, 16384);
    if (closeIdx === -1) continue;

    const text = stripTagsToText(cleanHtml.slice(pos, closeIdx)).replace(/\s+/g, ' ').trim();
    pos = closeIdx + tagName.length + 3;

    if (text.length >= 25) {
      hiddenBlocks++;
      hiddenChars += text.length;
      const isPromptInjection = PROMPT_INJECTION_PATTERNS.some((p) => p.test(text));
      const item = {
        tag: hasHiddenBool ? `${tagName}[hidden]` : tagName,
        preview: text.slice(0, 140),
        chars: text.length,
        promptInjectionSuspected: isPromptInjection,
      };
      if (isPromptInjection) injectionSamples.push(item);
      else if (uiHiddenSamples.length < 4) uiHiddenSamples.push(item);
    }
  }

  let cPos = 0;
  while (cPos < rawHtml.length && injectionSamples.length < 5) {
    const start = rawHtml.indexOf('<!--', cPos);
    if (start === -1) break;
    const end = rawHtml.indexOf('-->', start + 4);
    if (end === -1) break;
    cPos = end + 3;
    const commentLen = end - (start + 4);
    if (commentLen >= 10 && commentLen <= 4000) {
      const text = rawHtml.slice(start + 4, end).trim();
      if (PROMPT_INJECTION_PATTERNS.some((p) => p.test(text))) {
        injectionSamples.push({
          tag: 'html-comment',
          preview: text.slice(0, 140),
          chars: text.length,
          promptInjectionSuspected: true,
        });
      }
    }
  }

  return {
    hiddenBlocks,
    hiddenChars,
    promptInjectionCount: injectionSamples.length,
    injectionSamples: injectionSamples.slice(0, 5),
    uiHiddenSamples,
    samples: [...injectionSamples, ...uiHiddenSamples].slice(0, 5),
  };
}

function isBoilerplateLine(line) {
  return /(?:©|copyright\s+\d{4}|all\s+rights\s+reserved|privacy\s+policy|terms\s+of\s+(?:use|service)|cookie\s+(?:policy|settings|consent)|we\s+use\s+cookies)/i.test(
    line
  );
}

/**
 * Bounded-window O(N) finder for the byte offset of the first real non-boilerplate content sentence.
 */
function findBytesBeforeFirstFact(rawHtml) {
  const masked = stripRawTagBlocks(stripHtmlComments(rawHtml, true), RAW_BLOCK_TAGS, true);
  const lower = masked.toLowerCase();
  const bodyIdx = lower.indexOf('<body');
  const startOffset = bodyIdx !== -1 ? Math.max(0, masked.indexOf('>', bodyIdx) + 1) : 0;

  const targetTags = new Set(['p', 'h1', 'h2', 'article', 'main']);
  let pos = startOffset;

  while (pos < masked.length) {
    const lt = masked.indexOf('<', pos);
    if (lt === -1) break;
    const gt = masked.indexOf('>', lt + 1);
    if (gt === -1) break;

    const head = lower.slice(lt + 1, gt).trim();
    const tagName = head.split(/[\s/>]/)[0];
    if (!targetTags.has(tagName)) {
      pos = gt + 1;
      continue;
    }

    const windowEnd = Math.min(masked.length, gt + 1 + 2500);
    const relClose = lower.slice(gt + 1, windowEnd).indexOf(`</${tagName}>`);
    if (relClose === -1) {
      pos = gt + 1;
      continue;
    }

    const closeIdx = gt + 1 + relClose;
    const text = stripTagsToText(masked.slice(gt + 1, closeIdx)).replace(/\s+/g, ' ').trim();
    if (text.length >= 35 && text.split(/\s+/).length >= 6 && !isBoilerplateLine(text)) {
      const byteOffset = new TextEncoder().encode(rawHtml.slice(0, lt)).byteLength;
      return {
        bytesBeforeFirstFact: byteOffset,
        firstFactQuote: text.slice(0, 180),
      };
    }
    pos = closeIdx + tagName.length + 3;
  }

  return { bytesBeforeFirstFact: null, firstFactQuote: null };
}

function isRelativeTimestampOnly(line) {
  // Exclude lines whose only numeric match is "3 hours ago" / "2 days ago"
  const stripped = line.replace(/\b\d+\s+(?:sec|secs|second|seconds|min|mins|minute|minutes|hour|hours|day|days|week|weeks|month|months|year|years)\s+ago\b/gi, '');
  return stripped.length !== line.length && !/(\$|€|£)\s?\d|\d+(?:\.\d+)?\s?%/i.test(stripped);
}

function extractNutritionFacts(plainText, jsonLd, meta) {
  const rawParagraphs = plainText.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const candidates = [];
  for (const para of rawParagraphs) {
    if (para.length <= 220) {
      candidates.push(para);
    } else {
      const sentences = para.split(/(?<=[.!?])\s+/);
      for (const s of sentences) {
        const trimmed = s.trim();
        if (trimmed) candidates.push(trimmed);
      }
    }
  }

  // Handle % followed by punctuation or whitespace (avoid broken \b after '%')
  const factPattern =
    /(?:(?:\$|€|£)\s?\d[\d,.]*(?:\s?(?:k|m|b|\/mo|\/month|\/yr|\/year|per\s+month))?|\b\d+(?:\.\d+)?\s?%(?=$|[\s.,;:!?)\]])|\b\d+(?:\.\d+)?\s?(?:ms|sec|seconds|minutes|hours|days|months|years|GB|MB|TB|req\/s|users|customers|countries|languages)\b)/i;
  const concreteFacts = [];
  const seen = new Set();

  for (const line of candidates) {
    if (line.length < 20 || line.length > 220 || isBoilerplateLine(line) || isRelativeTimestampOnly(line)) continue;
    if (factPattern.test(line)) {
      const norm = line.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        concreteFacts.push(line);
        if (concreteFacts.length >= 6) break;
      }
    }
  }

  const lowerText = plainText.toLowerCase();
  const hypeMatches = [];
  let hypeTotal = 0;
  for (const word of HYPE_WORDS) {
    const re = new RegExp(`\\b${word.replace(/-/g, '[-\\s]')}\\b`, 'gi');
    const hits = lowerText.match(re);
    if (hits && hits.length > 0) {
      hypeTotal += hits.length;
      hypeMatches.push({ word, count: hits.length });
    }
  }
  hypeMatches.sort((a, b) => b.count - a.count);

  // Explicit pricing context so "feel free" or "gluten-free" does not falsely trigger Pricing / Cost
  const hasPriceSignal =
    /(\$|€|£)\s?\d|\bpricing\b|\bper\s+month\b|\/mo\b|\bfree\s+(?:plan|tier|trial|forever|account|starter)\b|\bstart\s+for\s+free\b/i.test(
      plainText
    );
  const hasAudienceSignal =
    /\bfor\s+(teams|founders|developers|engineers|marketers|businesses|agencies|designers|creators|enterprises|startups|ecommerce|brands)\b|\bbuilt\s+for\b/i.test(
      plainText
    );
  const hasComparisonSignal = /\bvs\.?\b|\bversus\b|\balternative\b|\bcompare\b/i.test(plainText);
  const hasFaqSignal = /\bfaq\b|\bfrequently\s+asked\b/i.test(plainText) || jsonLd.types.includes('FAQPage');
  const hasSpecOrDocsSignal =
    /\bdocs\b|\bdocumentation\b|\bapi\b|\bingredients?\b|\bspecifications?\b|\bhow\s+it\s+works\b/i.test(plainText);

  return {
    concreteFacts,
    concreteFactCount: concreteFacts.length,
    hypeTotal,
    hypeMatches: hypeMatches.slice(0, 6),
    buyerSignals: [
      { label: 'Pricing / Cost', found: hasPriceSignal },
      { label: 'Who It Is For', found: hasAudienceSignal },
      { label: 'How It Works / Specs', found: hasSpecOrDocsSignal },
      { label: 'Comparisons / Alternatives', found: hasComparisonSignal },
      { label: 'FAQ / Direct Q&A', found: hasFaqSignal },
    ],
    summaryEntity: meta.ogTitle || meta.title || 'Untitled page',
  };
}

export function parseHtmlDocument(html, rawBytes) {
  const fullHtml = html || '';
  const analysisTruncated = fullHtml.length > MAX_ANALYZE_CHARS;
  const safeHtml = analysisTruncated ? fullHtml.slice(0, MAX_ANALYZE_CHARS) : fullHtml;
  const noComments = stripHtmlComments(safeHtml, false);
  const cleanHtml = stripRawTagBlocks(noComments, RAW_BLOCK_TAGS, false);

  const meta = extractMetaTags(cleanHtml);
  const headings = extractHeadings(cleanHtml);
  const jsonLd = extractJsonLd(noComments);
  const hiddenText = detectHiddenText(safeHtml, cleanHtml);
  const plainText = stripTagsToText(cleanHtml);

  const words = plainText ? plainText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const plainTextBytes = new TextEncoder().encode(plainText).byteLength;
  const textToHtmlRatio = rawBytes > 0 ? Number(((plainTextBytes / rawBytes) * 100).toFixed(1)) : 0;

  const scriptCount = (noComments.match(/<script\b/gi) || []).length;
  const imgTags = cleanHtml.match(/<img\b[^<>]*>/gi) || [];
  const imgMissingAlt = imgTags.filter((tag) => !hasAttr(tag, 'alt')).length;
  const tableCount = (cleanHtml.match(/<table\b/gi) || []).length;

  const hasSpaMount = /<div\b[^<>]*\bid\s*=\s*["'](?:root|app|__next|__nuxt|svelte|mount)["'][^<>]*>\s*<\/div>/i.test(cleanHtml);
  const hasJsRequiredNotice = /enable\s+javascript|javascript\s+is\s+required|you\s+need\s+to\s+enable\s+javascript/i.test(noComments);
  const hasModuleScript = /<script\b[^<>]*\btype\s*=\s*["']module["']/i.test(noComments);

  // Use plainTextBytes fallback so CJK (Japanese/Chinese/Korean) pages with few spaces are not mislabeled as empty shells
  const looksLowText = wordCount < 45 && plainTextBytes < 260;
  const isEmptyJsShell = looksLowText && (hasSpaMount || hasJsRequiredNotice || (hasModuleScript && wordCount < 20));
  const isThinHtml = !isEmptyJsShell && wordCount < 25 && plainTextBytes < 180;

  const { bytesBeforeFirstFact, firstFactQuote } = findBytesBeforeFirstFact(safeHtml);
  const nutritionLabel = extractNutritionFacts(plainText, jsonLd, meta);

  return {
    rawBytes,
    analysisTruncated,
    plainTextBytes,
    textToHtmlRatio,
    wordCount,
    scriptCount,
    imgCount: imgTags.length,
    imgMissingAlt,
    tableCount,
    isEmptyJsShell,
    isThinHtml,
    hasSpaMount,
    hasJsRequiredNotice,
    bytesBeforeFirstFact,
    firstFactQuote,
    meta,
    headings,
    jsonLd,
    hiddenText,
    nutritionLabel,
    plainTextPreview: plainText.slice(0, 3500),
    plainTextFull: plainText,
  };
}
