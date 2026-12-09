// -----------------------------------------------------------------------------
// A fake System Nexa 2 device: the documented local API (REST /info, /state,
// /settings and the /live WebSocket) on a real HTTP server, with the payloads
// of test/fixtures/nexa. Used by the tests on the loopback interface, and
// runnable on its own for a test in Docker:
//
//   node tools/fake-nexa.mjs --model WPD-01 --id fake0001 --port 3000
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../test/fixtures/nexa/${name}.json`, import.meta.url), 'utf8'));

export class FakeNexa {
  /**
   * @param {object} [options]
   * @param {string} [options.model] WPR-01, WPO-01, WBR-01, WPD-01, WBD-01
   * @param {string} [options.id] the local id (`lcu`)
   * @param {string|null} [options.name] the name given in the Nexa app
   * @param {string} [options.firmware]
   * @param {number} [options.value] the output, 0..1
   * @param {number} [options.port] 0: a free one
   * @param {string} [options.bind]
   */
  constructor({
    model = 'WPR-01',
    id = 'fake0001',
    name = 'Living room',
    firmware = '1.1.8',
    value = 0,
    port = 0,
    bind = '127.0.0.1',
    wifi = -58,
  } = {}) {
    this.info = { ...fixture('info'), lcu: id, hwm: model, n: name, nswv: firmware, wr: wifi };
    if (name === null) {
      delete this.info.n;
    }
    this.settings = fixture('settings');
    this.value = value;
    this.requestedPort = port;
    this.bind = bind;
    this.requests = [];
    this.received = [];
    // Answer 401 to everything, as with "enhanced local security" on.
    this.secure = false;
    // Accept the TCP connections but never answer (a hung device).
    this.mute = false;
    // Accept the WebSocket, then close it at once.
    this.dropLive = false;
    this.server = null;
    this.wss = null;
  }

  get id() {
    return this.info.lcu;
  }

  get model() {
    return this.info.hwm;
  }

  get address() {
    return { host: this.bind, port: this.port };
  }

  /** The raw mDNS record the Gladys core would relay for this device. */
  mdnsRecord() {
    return {
      name: `${this.info.n ?? 'nexa'}._systemnexa2._tcp.local`,
      host: `${this.id}.local`,
      addresses: [this.bind],
      port: this.port,
      txt: [`id=${this.id}`, `model=${this.model}`, `version=${this.info.nswv}`],
    };
  }

  async start() {
    this.server = createServer((req, res) => this.#handle(req, res));
    this.wss = new WebSocketServer({ noServer: true });
    this.server.on('upgrade', (req, socket, head) => {
      if (this.mute || this.secure || !req.url.startsWith('/live')) {
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        if (this.dropLive) {
          // Accepts the socket, then drops it without a word (login refused).
          ws.close();
          return;
        }
        this.#live(ws);
      });
    });
    await new Promise((resolve) => this.server.listen(this.requestedPort, this.bind, resolve));
    this.port = this.server.address().port;
    this.requestedPort = this.port;
    return this;
  }

  /** Power cut: every connection dropped, nothing listens any more. */
  async stop() {
    for (const client of this.wss?.clients ?? []) {
      client.terminate();
    }
    this.wss?.close();
    this.server?.closeAllConnections?.();
    await new Promise((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
    this.server = null;
  }

  /** Someone pressed the button (or a 433 MHz remote): the state changes. */
  press(value) {
    this.value = value;
    this.broadcast({ type: 'state', value: String(value) });
  }

  broadcast(message) {
    for (const client of this.wss?.clients ?? []) {
      if (client.loggedIn) {
        client.send(JSON.stringify(message));
      }
    }
  }

  get liveClients() {
    return [...(this.wss?.clients ?? [])].filter((client) => client.loggedIn).length;
  }

  #live(ws) {
    ws.on('message', (data) => {
      let message;
      try {
        message = JSON.parse(data.toString());
      } catch {
        return;
      }
      this.received.push(message);
      if (message.type === 'login') {
        ws.loggedIn = true;
        // "Directly on connection you get the latest status."
        ws.send(JSON.stringify({ type: 'state', value: String(this.value) }));
      } else if (message.type === 'state' && ws.loggedIn) {
        this.#set(Number(message.value));
      }
    });
  }

  #set(value) {
    const dimmer = this.model === 'WPD-01' || this.model === 'WBD-01';
    this.value = dimmer ? Math.min(1, Math.max(0, value)) : value > 0 ? 1 : 0;
    this.broadcast({ type: 'state', value: String(this.value) });
  }

  #handle(req, res) {
    const url = new URL(req.url, 'http://device');
    this.requests.push({ method: req.method, path: url.pathname, query: url.search });
    if (this.mute) {
      return; // never answers
    }
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    if (this.secure) {
      send(401, { error: 'unauthorized' });
      return;
    }
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (url.pathname === '/info' && req.method === 'GET') {
        send(200, this.info);
      } else if (url.pathname === '/state' && req.method === 'GET') {
        if (url.searchParams.has('v')) {
          const value = Number(url.searchParams.get('v'));
          if (!Number.isFinite(value) || value < 0 || value > 1) {
            send(400, { error: 'bad value' });
            return;
          }
          this.#set(value);
        } else if (url.searchParams.has('on')) {
          this.#set(url.searchParams.get('on') === '1' ? 1 : 0);
        }
        send(200, { state: this.value });
      } else if (url.pathname === '/settings' && req.method === 'GET') {
        send(200, this.settings);
      } else if (url.pathname === '/settings' && req.method === 'POST') {
        try {
          Object.assign(this.settings, JSON.parse(raw));
        } catch {
          send(400, { error: 'bad json' });
          return;
        }
        this.broadcast({ type: 'settings', value: this.settings });
        send(200, { success: true });
      } else {
        send(404, { error: 'not found' });
      }
    });
  }
}

// Standalone: a device listening until stopped.
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = Object.fromEntries(
    process.argv
      .slice(2)
      .join(' ')
      .split('--')
      .filter(Boolean)
      .map((pair) => pair.trim().split(/\s+/)),
  );
  const device = await new FakeNexa({
    model: args.model ?? 'WPD-01',
    id: args.id ?? 'fake0001',
    port: Number(args.port ?? 3000),
    bind: args.bind ?? '0.0.0.0',
  }).start();
  // The documented periodic state, every 30 seconds.
  setInterval(() => device.broadcast({ type: 'state', value: String(device.value) }), 30000);
  process.stdout.write(`fake ${device.model} ${device.id} on ${device.bind}:${device.port}\n`);
}
