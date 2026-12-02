/**
 * RFC 9309 compliant robots.txt parser with guaranteed O(N+M) indexOf-segment wildcard matching,
 * bounded rule/length caps, cached '*' fallback, accurate AI search/live vs training roles,
 * and parameterized X-Robots-Tag directive parsing.
 */

export const AI_BOTS = [
  { id: 'Googlebot', label: 'Googlebot', owner: 'Google Search / AI Overviews', role: 'search', productToken: false },
  { id: 'OAI-SearchBot', label: 'OAI-SearchBot', owner: 'OpenAI Search', role: 'search', productToken: false },
  {
    id: 'ChatGPT-User',
    label: 'ChatGPT-User',
    owner: 'ChatGPT Live Fetch (user-initiated)',
    role: 'live',
    productToken: false,
  },
  { id: 'Claude-SearchBot', label: 'Claude-SearchBot', owner: 'Anthropic Search', role: 'search', productToken: false },
  {
    id: 'Claude-User',
    label: 'Claude-User',
    owner: 'Claude Live Fetch (user-initiated)',
    role: 'live',
    productToken: false,
  },
  { id: 'PerplexityBot', label: 'PerplexityBot', owner: 'Perplexity Search', role: 'search', productToken: false },
  { id: 'GPTBot', label: 'GPTBot', owner: 'OpenAI Training', role: 'training', productToken: false },
  { id: 'ClaudeBot', label: 'ClaudeBot', owner: 'Anthropic Training', role: 'training', productToken: false },
  {
    id: 'Google-Extended',
    label: 'Google-Extended',
    owner: 'Gemini Training & Vertex Grounding',
    role: 'training',
    productToken: true,
  },
  {
    id: 'Applebot-Extended',
    label: 'Applebot-Extended',
    owner: 'Apple AI Training',
    role: 'training',
    productToken: true,
  },
];

const MAX_RULES = 2000;
const MAX_RULE_LEN = 512;
const PARAMETERIZED_DIRECTIVES = new Set([
  'max-snippet',
  'max-image-preview',
  'max-video-preview',
  'unavailable_after',
]);

/**
 * Parses robots.txt into groups: [{ agents: string[], rules: [{ type, path }] }]
 * Caps total rules and rule lengths to guarantee constant CPU bounds.
 */
export function parseRobotsTxt(text) {
  if (!text || typeof text !== 'string') {
    return { groups: [], sitemaps: [], rawLines: 0, rulesCapped: false };
  }

  const lines = text.split(/\r?\n/);
  const groups = [];
  const sitemaps = [];
  let current = null;
  let seenRule = false;
  let totalRules = 0;
  let rulesCapped = false;

  for (const rawLine of lines) {
    const hashIdx = rawLine.indexOf('#');
    const noComment = (hashIdx === -1 ? rawLine : rawLine.slice(0, hashIdx)).trim();
    if (!noComment) continue;

    const colonIdx = noComment.indexOf(':');
    if (colonIdx === -1) continue;

    const field = noComment.slice(0, colonIdx).trim().toLowerCase();
    const value = noComment.slice(colonIdx + 1).trim();

    if (field === 'sitemap') {
      if (value && sitemaps.length < 20) sitemaps.push(value);
      continue;
    }

    if (field === 'user-agent') {
      if (!current || seenRule) {
        current = { agents: [], rules: [] };
        groups.push(current);
        seenRule = false;
      }
      if (value) current.agents.push(value.toLowerCase());
    } else if (current) {
      // Any group-member directive (allow, disallow, crawl-delay, host, etc.) closes the agent header list
      seenRule = true;
      if (field === 'allow' || field === 'disallow') {
        if (totalRules >= MAX_RULES) {
          rulesCapped = true;
          continue;
        }
        if (value.length <= MAX_RULE_LEN) {
          current.rules.push({ type: field, path: value });
          totalRules++;
        }
      }
    }
  }

  return { groups, sitemaps, rawLines: lines.length, rulesCapped };
}

/**
 * Guaranteed O(N + M) greedy literal-segment wildcard matcher supporting '*' and trailing '$'.
 * Because each non-empty segment between '*' is matched left-to-right via indexOf,
 * worst-case time is strictly linear regardless of wildcard count.
 */
export function ruleMatchesPath(rulePath, targetPath) {
  if (!rulePath) return false;
  const anchoredEnd = rulePath.endsWith('$');
  const pattern = anchoredEnd ? rulePath.slice(0, -1) : rulePath;

  if (!pattern.includes('*')) {
    return anchoredEnd ? targetPath === pattern : targetPath.startsWith(pattern);
  }

  const segments = pattern.split('*');
  let pos = 0;

  // First segment must anchor at index 0 if non-empty
  const first = segments[0];
  if (first.length > 0) {
    if (!targetPath.startsWith(first)) return false;
    pos = first.length;
  }

  // Middle segments match greedily left-to-right
  const lastIdx = segments.length - 1;
  for (let i = 1; i < lastIdx; i++) {
    const seg = segments[i];
    if (!seg) continue;
    const found = targetPath.indexOf(seg, pos);
    if (found === -1) return false;
    pos = found + seg.length;
  }

  // Last segment: if anchored with '$', must match right at the end of targetPath
  const last = segments[lastIdx];
  if (anchoredEnd) {
    if (!last) return true; // trailing '*$' matches anything remaining
    return targetPath.length - pos >= last.length && targetPath.endsWith(last);
  }

  if (last.length > 0) {
    return targetPath.indexOf(last, pos) !== -1;
  }

  return true;
}

function evaluateGroups(activeGroups, matchedGroup, targetPath) {
  if (activeGroups.length === 0) {
    return { status: 'allowed', matchedGroup: 'none', matchedRule: null };
  }

  let best = null;
  for (const group of activeGroups) {
    for (const rule of group.rules) {
      if (rule.path === '') continue;
      if (!ruleMatchesPath(rule.path, targetPath)) continue;
      const specificity = rule.path.length;
      if (
        !best ||
        specificity > best.specificity ||
        (specificity === best.specificity && rule.type === 'allow' && best.type === 'disallow')
      ) {
        best = { ...rule, specificity };
      }
    }
  }

  if (!best) {
    return { status: 'allowed', matchedGroup, matchedRule: null };
  }

  return {
    status: best.type === 'disallow' ? 'blocked' : 'allowed',
    matchedGroup,
    matchedRule: `${best.type === 'disallow' ? 'Disallow' : 'Allow'}: ${best.path}`,
  };
}

/**
 * Evaluates whether a given bot is allowed on targetPath according to parsed robots.txt.
 */
export function evaluateBotAccess(parsed, botName, targetPath = '/', { productToken = false } = {}) {
  const lowerBot = botName.toLowerCase();
  const specificGroups = parsed.groups.filter((g) => g.agents.includes(lowerBot));
  if (specificGroups.length > 0) {
    return evaluateGroups(specificGroups, botName, targetPath);
  }
  // Product tokens like Google-Extended / Applebot-Extended only apply when explicitly named
  if (productToken) {
    return { status: 'allowed', matchedGroup: 'none', matchedRule: null };
  }
  const wildcardGroups = parsed.groups.filter((g) => g.agents.includes('*'));
  return evaluateGroups(wildcardGroups, wildcardGroups.length > 0 ? '*' : 'none', targetPath);
}

/**
 * Parses X-Robots-Tag header values accurately:
 * - Parameterized directives (max-image-preview:none, max-snippet:-1, unavailable_after:...)
 *   never trigger noindex/none and never overwrite bot scope.
 * - Bot-scoped directives (e.g. "bingbot: nofollow, noindex") preserve their bot scope
 *   across comma-separated directives instead of leaking into globalNoindex.
 */
export function parseXRobotsTag(headerVal) {
  if (!headerVal) return { globalNoindex: false, hasNosnippet: false, flags: [] };
  const flags = [];
  let globalNoindex = false;
  let hasNosnippet = false;

  const GLOBAL_AFFECTING_SCOPES = new Set(['all', 'googlebot', 'oai-searchbot', 'claude-searchbot', 'perplexitybot']);

  const tokens = headerVal.split(',').map((s) => s.trim()).filter(Boolean);
  let activeScope = 'all';

  for (const token of tokens) {
    const colonIdx = token.indexOf(':');
    let directiveStr = token.toLowerCase();

    if (colonIdx !== -1) {
      const left = token.slice(0, colonIdx).trim().toLowerCase();
      const right = token.slice(colonIdx + 1).trim().toLowerCase();
      if (PARAMETERIZED_DIRECTIVES.has(left)) {
        // Parameterized directive like max-image-preview:none — never treat as noindex/none or bot scope
        continue;
      }
      activeScope = left || 'all';
      directiveStr = right;
    }

    // Split space-separated directive words (ignoring any inline param:value pairs)
    const words = directiveStr.split(/\s+/).filter((w) => w && !w.includes(':'));
    for (const w of words) {
      if (w === 'noindex' || w === 'none') {
        flags.push(activeScope === 'all' ? `X-Robots-Tag: ${w}` : `X-Robots-Tag (${activeScope}): ${w}`);
        if (GLOBAL_AFFECTING_SCOPES.has(activeScope)) {
          globalNoindex = true;
        }
      } else if (w === 'nosnippet' || w === 'noai' || w === 'noimageai') {
        flags.push(activeScope === 'all' ? `X-Robots-Tag: ${w}` : `X-Robots-Tag (${activeScope}): ${w}`);
        if (w === 'nosnippet' && GLOBAL_AFFECTING_SCOPES.has(activeScope)) {
          hasNosnippet = true;
        }
      }
    }
  }

  return { globalNoindex, hasNosnippet, flags };
}

/**
 * Evaluates all tracked AI bots per RFC 9309 (404/410 or HTML fallback = allow, 5xx = full disallow).
 * Reuses cached '*' group evaluation across bots without explicit rules.
 */
export function auditBotAccess(robotsResult, pageHeaders, targetPath = '/') {
  const status = robotsResult.status || 0;
  let robotsOutcome = 'missing_allow';
  if (robotsResult.isHtmlFallback) {
    robotsOutcome = 'html_fallback_allow';
  } else if (robotsResult.ok) {
    robotsOutcome = 'found';
  } else if (status >= 500 && status <= 599) {
    robotsOutcome = 'server_error_disallow';
  } else if (status === 404 || status === 410) {
    robotsOutcome = 'missing_allow';
  } else {
    robotsOutcome = 'unreachable';
  }

  const parsed =
    robotsOutcome === 'found' ? parseRobotsTxt(robotsResult.text) : { groups: [], sitemaps: [], rawLines: 0 };

  // Precompute wildcard '*' group evaluation once
  const wildcardGroups = parsed.groups.filter((g) => g.agents.includes('*'));
  const cachedWildcard =
    robotsOutcome === 'found'
      ? evaluateGroups(wildcardGroups, wildcardGroups.length > 0 ? '*' : 'none', targetPath)
      : null;

  const bots = AI_BOTS.map((bot) => {
    if (robotsOutcome === 'server_error_disallow') {
      return {
        ...bot,
        status: 'blocked',
        matchedGroup: '5xx fallback',
        matchedRule: `HTTP ${status} on /robots.txt (crawlers treat 5xx as disallow)`,
      };
    }
    if (robotsOutcome === 'unreachable') {
      return {
        ...bot,
        status: 'unknown',
        matchedGroup: 'unreachable',
        matchedRule: status ? `HTTP ${status} fetching /robots.txt` : 'Timeout/network error fetching /robots.txt',
      };
    }
    if (robotsOutcome === 'missing_allow' || robotsOutcome === 'html_fallback_allow') {
      return {
        ...bot,
        status: 'allowed_default',
        matchedGroup: 'none',
        matchedRule: robotsOutcome === 'html_fallback_allow' ? '/robots.txt returned HTML (ignored by crawlers)' : null,
      };
    }

    const specificGroups = parsed.groups.filter((g) => g.agents.includes(bot.id.toLowerCase()));
    const evalRes =
      specificGroups.length > 0
        ? evaluateGroups(specificGroups, bot.id, targetPath)
        : bot.productToken
          ? { status: 'allowed', matchedGroup: 'none', matchedRule: null }
          : cachedWildcard;

    return {
      ...bot,
      status: evalRes.status,
      matchedGroup: evalRes.matchedGroup,
      matchedRule: evalRes.matchedRule,
    };
  });

  const xRobots = parseXRobotsTag(pageHeaders?.['x-robots-tag'] || '');

  const blockedSearchBots = bots
    .filter((b) => (b.role === 'search' || b.role === 'live') && b.status === 'blocked')
    .map((b) => b.id);
  const blockedTrainingBots = bots
    .filter((b) => b.role === 'training' && b.status === 'blocked')
    .map((b) => b.id);
  const allowedCount = bots.filter((b) => b.status === 'allowed' || b.status === 'allowed_default').length;

  return {
    robotsFound: robotsOutcome === 'found',
    robotsOutcome,
    robotsStatus: status,
    sitemapsInRobots: parsed.sitemaps,
    bots,
    allowedCount,
    totalCount: bots.length,
    blockedSearchBots,
    blockedTrainingBots,
    headerFlags: xRobots.flags,
    globalHeaderNoindex: xRobots.globalNoindex,
    hasHeaderNosnippet: xRobots.hasNosnippet,
  };
}
