// -----------------------------------------------------------------------------
// Where to look for System Nexa 2 devices: the mDNS announcements the Gladys
// core captures for the integration, the addresses typed in the
// configuration, and the addresses already known.
//
// The integration container sits on a bridge network: mDNS never reaches it.
// The core browses `_systemnexa2._tcp` (manifest `network_discovery`) and
// relays the raw records; the TXT record carries `id` (the local id, the
// device identity), `model` and `version` (firmware).
// -----------------------------------------------------------------------------

import { parseMdnsTxt } from '@gladysassistant/integration-sdk';
import { DEFAULT_PORT } from './config.js';
import { parseTxt } from './nexa/model.js';

export const SCAN_TIMEOUT_SECONDS = 5;
export const MDNS_SERVICE = '_systemnexa2._tcp';

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * Devices announced on the network, one per local id:
 * `[{ id, model, firmware, host, port }]`.
 * @param {Array} services raw mDNS results `[{ name, host, addresses, port, txt }]`
 */
export function parseMdnsServices(services) {
  const found = new Map();
  for (const service of Array.isArray(services) ? services : []) {
    if (!service || typeof service !== 'object') {
      continue;
    }
    if (
      !String(service.name ?? '')
        .toLowerCase()
        .includes(`.${MDNS_SERVICE}`)
    ) {
      continue;
    }
    const { id, model, firmware } = parseTxt(
      parseMdnsTxt(Array.isArray(service.txt) ? service.txt : []),
    );
    const host = (Array.isArray(service.addresses) ? service.addresses : []).find(
      (entry) => typeof entry === 'string' && IPV4.test(entry),
    );
    if (!id || !host) {
      continue;
    }
    const port =
      Number.isInteger(service.port) && service.port > 0 && service.port < 65536
        ? service.port
        : DEFAULT_PORT;
    found.set(id, { id, model, firmware, host, port });
  }
  return [...found.values()];
}

/**
 * Run `task` on every item, `limit` at a time; resolves with the results in
 * order (`{ value }` or `{ error }`).
 */
export async function mapLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      try {
        results[index] = { value: await task(items[index]) };
      } catch (error) {
        results[index] = { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
