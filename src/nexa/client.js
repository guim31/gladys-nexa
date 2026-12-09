// -----------------------------------------------------------------------------
// The local API of one System Nexa 2 device (https://docs.systemnexa2.se/api/),
// plain HTTP on port 3000, no account:
//   GET  /info            identity, model, firmware, Wi-Fi signal
//   GET  /state           { state }: 0/1 for a relay, 0.0-1.0 for a dimmer
//   GET  /state?v=<x>     sets the output, answers the new { state }
//   GET  /settings        device settings (LED, button lock, 433 MHz...)
//   POST /settings        changes some of them (JSON body)
//   WS   /live            live state: on connection, on every change, and
//                         periodically while connected (src/nexa/live.js)
//
// A device with "enhanced local security" turned on in the Nexa app refuses
// the requests without its key: the integration reports it, it does not
// handle the key (see the documentation).
// -----------------------------------------------------------------------------

import { DEFAULT_PORT } from '../config.js';
import { parseInfo, parseStateValue } from './model.js';

export const REQUEST_TIMEOUT_MS = 5000;

export class NexaError extends Error {
  /**
   * @param {'unreachable'|'refused'|'http'|'invalid'} code
   */
  constructor(code, message) {
    super(message);
    this.name = 'NexaError';
    this.code = code;
  }
}

export class NexaClient {
  /**
   * @param {{ host: string, port?: number, timeoutMs?: number }} options
   */
  constructor({ host, port = DEFAULT_PORT, timeoutMs = REQUEST_TIMEOUT_MS }) {
    this.host = host;
    this.port = port;
    this.timeoutMs = timeoutMs;
  }

  get base() {
    return `http://${this.host}:${this.port}`;
  }

  async request(path, { method = 'GET', body } = {}) {
    let response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method,
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const reason = err?.name === 'TimeoutError' ? 'timeout' : (err?.cause?.code ?? err?.message);
      throw new NexaError('unreachable', `${this.host}:${this.port} unreachable (${reason})`);
    }
    const text = await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) {
      throw new NexaError(
        'refused',
        `${this.host}:${this.port} refused the request (local security on)`,
      );
    }
    if (!response.ok) {
      throw new NexaError('http', `${this.host}:${this.port} answered HTTP ${response.status}`);
    }
    if (!text.trim()) {
      return null;
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new NexaError('invalid', `${this.host}:${this.port} sent an unreadable answer`);
    }
  }

  /** @returns {Promise<{ id, model, name, firmware, wifiDbm }>} */
  async getInfo() {
    const info = parseInfo(await this.request('/info'));
    if (!info) {
      throw new NexaError('invalid', `${this.host}:${this.port} is not a System Nexa 2 device`);
    }
    return info;
  }

  /** @returns {Promise<number>} the output value, 0..1 */
  async getState() {
    return this.#stateOf(await this.request('/state'));
  }

  /**
   * Sets the output: 0 or 1 for a relay, 0.0 to 1.0 for a dimmer.
   * @returns {Promise<number>} the value the device answered
   */
  async setValue(value) {
    const text = value === 0 || value === 1 ? String(value) : value.toFixed(2);
    return this.#stateOf(await this.request(`/state?v=${text}`));
  }

  async getSettings() {
    const settings = await this.request('/settings');
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      throw new NexaError('invalid', `${this.host}:${this.port} sent unreadable settings`);
    }
    return settings;
  }

  async updateSettings(changes) {
    await this.request('/settings', { method: 'POST', body: changes });
  }

  #stateOf(answer) {
    const value = parseStateValue(answer?.state);
    if (value === null) {
      throw new NexaError('invalid', `${this.host}:${this.port} sent an unreadable state`);
    }
    return value;
  }
}
