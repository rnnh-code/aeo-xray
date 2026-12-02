/**
 * Strict URL validation and SSRF protection.
 * Refuses all raw IP literals (IPv4, IPv6, numeric, octal, hex), empty-label/double-dot hosts,
 * private/local/metadata hostnames, embedded credentials, non-HTTP(S) schemes,
 * non-standard ports, and self-scanning the service's own hostname.
 */

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
]);

const BLOCKED_SUFFIXES = [
  '.local',
  '.internal',
  '.localhost',
  '.home.arpa',
  '.lan',
  '.corp',
  '.intranet',
];

function isRawIpLiteral(host) {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (clean.includes(':')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return true;
  if (/^(0x[0-9a-f]+|\d+)$/i.test(clean)) return true;
  if (/^(\d+|0x[0-9a-f]+)(\.(\d+|0x[0-9a-f]+)){1,3}$/i.test(clean)) return true;
  return false;
}

export function validatePublicUrl(rawInput, { blockedSelfHost = null } = {}) {
  if (typeof rawInput !== 'string') {
    return { ok: false, code: 'INVALID_INPUT', reason: 'Enter a website URL to scan.' };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, code: 'EMPTY_URL', reason: 'Enter a website URL to scan.' };
  }
  if (trimmed.length > 2048) {
    return { ok: false, code: 'URL_TOO_LONG', reason: 'URL exceeds the 2,048-character limit.' };
  }
  if (/[\r\n\t\0]/.test(trimmed)) {
    return { ok: false, code: 'INVALID_CHARS', reason: 'URL contains disallowed control characters.' };
  }

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, code: 'MALFORMED_URL', reason: 'That does not look like a valid website URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'UNSUPPORTED_SCHEME',
      reason: `Only http:// and https:// URLs are supported (received ${parsed.protocol}).`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'CREDENTIALS_BLOCKED',
      reason: 'URLs containing embedded usernames or passwords are refused.',
    };
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return {
      ok: false,
      code: 'PORT_BLOCKED',
      reason: `Non-standard port :${parsed.port} is refused. Only ports 80 and 443 are allowed.`,
    };
  }

  const rawHost = parsed.hostname.toLowerCase();
  if (rawHost.startsWith('.') || rawHost.includes('..')) {
    return {
      ok: false,
      code: 'INVALID_HOST',
      reason: 'Hostname contains empty or malformed domain labels.',
    };
  }

  const host = rawHost.replace(/\.+$/, '');
  if (!host || !host.includes('.')) {
    if (isRawIpLiteral(host)) {
      return {
        ok: false,
        code: 'PRIVATE_IP',
        reason: 'Raw IP addresses are refused. Enter a public domain name.',
      };
    }
    return {
      ok: false,
      code: 'INVALID_HOST',
      reason: 'Hostname must be a public domain name.',
    };
  }

  if (isRawIpLiteral(host)) {
    return {
      ok: false,
      code: 'PRIVATE_IP',
      reason: 'Raw IP addresses are refused. Enter a public domain name.',
    };
  }

  if (BLOCKED_HOSTNAMES.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) {
    return {
      ok: false,
      code: 'PRIVATE_HOST',
      reason: 'Local, internal, and cloud metadata hostnames are refused.',
    };
  }

  if (blockedSelfHost && host === blockedSelfHost.toLowerCase().replace(/\.+$/, '')) {
    return {
      ok: false,
      code: 'SELF_SCAN_BLOCKED',
      reason: 'Scanning this inspector service itself is disabled.',
    };
  }

  parsed.hash = '';

  return {
    ok: true,
    url: parsed,
    normalized: parsed.toString(),
  };
}
