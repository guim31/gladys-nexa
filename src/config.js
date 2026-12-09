// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Seconds between two readings of a device whose live connection is down
// (`fallback_interval` options).
export const FALLBACK_INTERVALS = [10, 30, 60, 300];

// The port of the local API of every System Nexa 2 device.
export const DEFAULT_PORT = 3000;

export const DEFAULT_CONFIG = {
  hosts: '',
  fallback_interval: '30',
  language: 'fr',
};

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
// A host name of the LAN (`nexa-plug.local`, `kitchen.lan`).
const HOST_NAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)*$/i;
const MAX_HOSTS = 32;

/**
 * One address of the list: an IPv4 address or a host name, with an optional
 * `:port` (3000 by default, what every device listens on).
 * @returns {{ host: string, port: number } | null}
 */
export function parseHost(raw) {
  const entry = String(raw ?? '')
    .trim()
    // Forgive a pasted URL: http://192.168.1.20:3000/info -> 192.168.1.20:3000
    .replace(/^(https?|wss?):\/\//i, '')
    .replace(/\/.*$/, '');
  if (!entry) {
    return null;
  }
  const [name, portText, ...rest] = entry.split(':');
  if (rest.length > 0) {
    return null;
  }
  let port = DEFAULT_PORT;
  if (portText !== undefined) {
    if (!/^\d{1,5}$/.test(portText) || Number(portText) < 1 || Number(portText) > 65535) {
      return null;
    }
    port = Number(portText);
  }
  const match = name.match(IPV4);
  if (match) {
    if (!match.slice(1).every((part) => Number(part) <= 255)) {
      return null;
    }
    // Leading zeros would make another string for the same address.
    return { host: match.slice(1).map(Number).join('.'), port };
  }
  if (HOST_NAME.test(name) && !/^\d+$/.test(name.replace(/\./g, ''))) {
    return { host: name.toLowerCase(), port };
  }
  return null;
}

/** `host` or `host:port` when the port is not the default one. */
export function addressOf({ host, port }) {
  return port === DEFAULT_PORT ? host : `${host}:${port}`;
}

/**
 * Parse the manual address list (commas, semicolons, spaces or new lines).
 * @param {unknown} raw
 * @returns {{ hosts: Array<{ host: string, port: number }>, invalid: string[] }}
 */
export function parseHosts(raw) {
  const hosts = [];
  const invalid = [];
  const entries = typeof raw === 'string' ? raw.split(/[\s,;]+/) : [];
  for (const entry of entries) {
    if (!entry.trim()) {
      continue;
    }
    const parsed = parseHost(entry);
    if (parsed === null) {
      invalid.push(entry.trim().slice(0, 64));
    } else if (
      !hosts.some((known) => known.host === parsed.host && known.port === parsed.port) &&
      hosts.length < MAX_HOSTS
    ) {
      hosts.push(parsed);
    }
  }
  return { hosts, invalid };
}

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const { hosts, invalid } = parseHosts(
    typeof source.hosts === 'string' ? source.hosts : DEFAULT_CONFIG.hosts,
  );
  const interval = Number(source.fallback_interval ?? DEFAULT_CONFIG.fallback_interval);
  return {
    hosts,
    invalidHosts: invalid,
    fallbackSeconds: FALLBACK_INTERVALS.includes(interval)
      ? interval
      : Number(DEFAULT_CONFIG.fallback_interval),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
