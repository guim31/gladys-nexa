// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, fake System Nexa 2 devices
// (real HTTP and WebSocket servers on the loopback interface,
// tools/fake-nexa.mjs) announced through the fake core's mDNS results,
// with the integration wired on top through registerHandlers. The hub's clock
// does not run: tests call `world.hub.tick()` and move `world.clock.now`.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { FakeNexa } from '../../tools/fake-nexa.mjs';

// The integration logs its lifecycle; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

export const FAST_LIVE = { retryMs: 20, maxRetryMs: 100, silenceMs: 5000, connectTimeoutMs: 1000 };

export const MODELS = ['WPR-01', 'WPO-01', 'WBR-01', 'WPD-01', 'WBD-01'];

/** A started fake device. */
export function fake(options) {
  return new FakeNexa(options).start();
}

/** One fake per model. */
export async function allFakes() {
  const devices = [];
  for (const [index, model] of MODELS.entries()) {
    devices.push(await fake({ model, id: `fake000${index + 1}`, name: `Nexa ${model}` }));
  }
  return devices;
}

/** Polls `condition` until true (live messages arrive asynchronously). */
export async function waitFor(condition, { timeout = 3000, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

/** A logger that records what it is given. */
export function recordingLogger() {
  const lines = [];
  const at =
    (level) =>
    (...args) =>
      lines.push({ level, text: args.map(String).join(' ') });
  return {
    lines,
    debug: at('debug'),
    info: at('info'),
    warn: at('warn'),
    error: at('error'),
    child: () => recordingLogger(),
  };
}

/**
 * @param {object} [options]
 * @param {FakeNexa[]} [options.devices] started fake devices
 * @param {boolean} [options.scan] whether the core's mDNS browse finds them
 * @param {object} [options.config] raw integration config
 */
export async function createWorld({
  devices = [],
  scan = true,
  config = { language: 'en' },
  connect = true,
  timings = {},
  logger,
} = {}) {
  const gladys = createFakeGladys({
    config,
    scanResults: { mdns: scan ? devices.map((device) => device.mdnsRecord()) : [] },
  });
  const clock = { now: 1_000_000 };
  const app = registerHandlers(gladys, {
    timers: false,
    timings,
    liveTimings: FAST_LIVE,
    now: () => clock.now,
    logger,
  });
  const world = {
    gladys,
    fake: gladys.fake,
    app,
    hub: app.hub,
    clock,
    devices,
    async stop() {
      await app.stop();
      await gladys.disconnect().catch(() => {});
      await Promise.all(devices.map((device) => device.stop()));
    },
  };
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return world;
}

/** The user adds every discovered device in Gladys. */
export async function addAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(structuredClone(device));
  }
}

/** The device of Gladys for a fake. */
export function deviceOf(world, nexa) {
  return world.fake.discoveredDevices.find((device) =>
    device.external_id.endsWith(`:nexa:${nexa.id}`),
  );
}

export function featureOf(device, key) {
  return device.features.find((feature) => feature.external_id.endsWith(`:${key}`));
}
