// -----------------------------------------------------------------------------
// The live WebSocket of one device (`ws://<ip>:3000/live`). Nexa documents:
// send `{"type":"login","value":""}` first (the value is the device key only
// when "enhanced local security" is on), then the device sends its state on
// connection, on every change and periodically while connected:
// `{"type":"state","value":"0.5"}`. It also sends `information` (the /info
// payload), `settings`, `schedules`, `ack` and `device_reset` messages.
//
// The link reconnects for life with a backoff (5 s doubling up to 5 min) and
// closes a connection that stays silent longer than the periodic state
// allows, so a device unplugged without a TCP close is noticed.
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import WebSocket from 'ws';
import { DEFAULT_PORT } from '../config.js';
import { parseInfo, parseStateValue } from './model.js';

export const LIVE_TIMINGS = {
  // First retry after a failure; doubles up to maxRetryMs.
  retryMs: 5000,
  maxRetryMs: 5 * 60 * 1000,
  // The device sends its state at least once a minute: twice that plus a
  // margin without any message means the connection is dead.
  silenceMs: 150 * 1000,
  // Handshake bound.
  connectTimeoutMs: 10 * 1000,
};

/**
 * Events: `open`, `close`, `state` (value 0..1), `information` (parsed /info),
 * `reset` (the device was factory reset).
 */
export class LiveLink extends EventEmitter {
  /**
   * @param {{ host: string, port?: number, timings?: object }} options
   */
  constructor({ host, port = DEFAULT_PORT, timings = {} }) {
    super();
    this.host = host;
    this.port = port;
    this.timings = { ...LIVE_TIMINGS, ...timings };
    this.socket = null;
    this.open = false;
    this.stopped = true;
    this.failures = 0;
    this.retryTimer = null;
    this.silenceTimer = null;
  }

  start() {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    this.#connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.silenceTimer);
    this.retryTimer = null;
    this.silenceTimer = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.removeAllListeners();
      socket.on('error', () => {});
      socket.terminate();
    }
    if (this.open) {
      this.open = false;
      this.emit('close');
    }
  }

  /** Sends a command on the open connection; false when it is not open. */
  send(message) {
    if (!this.open || !this.socket) {
      return false;
    }
    this.socket.send(JSON.stringify(message));
    return true;
  }

  #connect() {
    if (this.stopped) {
      return;
    }
    const socket = new WebSocket(`ws://${this.host}:${this.port}/live`, {
      handshakeTimeout: this.timings.connectTimeoutMs,
    });
    this.socket = socket;
    socket.on('open', () => {
      socket.send(JSON.stringify({ type: 'login', value: '' }));
      // The login answer is the state: no message within the silence bound
      // drops the connection.
      this.#armSilence();
    });
    socket.on('message', (data) => {
      // Only a device that talks after the login is connected: one that
      // accepts the socket then drops it (login refused) keeps the backoff.
      if (!this.open) {
        this.open = true;
        this.failures = 0;
        this.emit('open');
      }
      this.#armSilence();
      this.#handle(data.toString());
    });
    // `close` always follows `error`: the retry is scheduled there only.
    socket.on('error', () => {});
    socket.on('close', () => {
      if (this.socket !== socket) {
        return;
      }
      this.socket = null;
      clearTimeout(this.silenceTimer);
      const wasOpen = this.open;
      this.open = false;
      if (wasOpen) {
        this.emit('close');
      }
      this.#scheduleRetry();
    });
  }

  #scheduleRetry() {
    if (this.stopped) {
      return;
    }
    const delay = Math.min(this.timings.retryMs * 2 ** this.failures, this.timings.maxRetryMs);
    this.failures += 1;
    this.retryTimer = setTimeout(() => this.#connect(), delay);
    this.retryTimer.unref?.();
  }

  #armSilence() {
    clearTimeout(this.silenceTimer);
    this.silenceTimer = setTimeout(() => {
      // A silent connection is a dead one: drop it, the close handler retries.
      this.socket?.terminate();
    }, this.timings.silenceMs);
    this.silenceTimer.unref?.();
  }

  #handle(text) {
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') {
      return;
    }
    switch (message.type) {
      case 'state': {
        const value = parseStateValue(message.value);
        if (value !== null) {
          this.emit('state', value);
        }
        break;
      }
      case 'information': {
        const info = parseInfo(message.value);
        if (info) {
          this.emit('information', info);
        }
        break;
      }
      case 'device_reset':
        this.emit('reset');
        break;
      default:
        // settings, schedules, ack: nothing the integration shows.
        this.emit('message', message.type);
    }
  }
}
