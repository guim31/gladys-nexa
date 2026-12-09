// The integration against fake System Nexa 2 devices (real HTTP and
// WebSocket servers on the loopback interface) and the SDK's fake Gladys.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addAll,
  allFakes,
  createWorld,
  deviceOf,
  fake,
  featureOf,
  recordingLogger,
  waitFor,
} from './helpers/world.js';
import { HUB_TIMINGS, NexaHub } from '../src/hub.js';
import { normalizeConfig } from '../src/config.js';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { LiveLink } from '../src/nexa/live.js';
import { FAST_LIVE } from './helpers/world.js';
import { CONNECTION_TEXT } from '../src/texts.js';
import { TRIGGERS } from '../src/triggers.js';

const stateOf = (world, nexa, key) =>
  world.fake.lastState(featureOf(deviceOf(world, nexa), key).external_id);

async function liveWorld(options = {}) {
  const devices = options.devices ?? [await fake({ model: options.model ?? 'WPR-01' })];
  const world = await createWorld({ devices, ...options });
  await addAll(world);
  await waitFor(() => devices.every((device) => device.liveClients === 1), { label: 'live' });
  return world;
}

test('discovery: every model announced over mDNS is published, without polling', async (t) => {
  const devices = await allFakes();
  const world = await createWorld({ devices });
  t.after(() => world.stop());
  const discovered = world.fake.discoveredDevices;
  assert.equal(discovered.length, 5);
  for (const device of discovered) {
    assert.equal(device.should_poll, false);
    assert.equal(device.poll_frequency, undefined);
    assert.match(device.external_id, /^ext:test-integration:nexa:fake000\d$/);
    assert.equal(device.params.find((param) => param.name === 'IP_ADDRESS').value, '127.0.0.1');
  }
  const dimmer = deviceOf(world, devices[3]);
  assert.deepEqual(
    dimmer.features.map((feature) => `${feature.category}/${feature.type}`),
    ['light/binary', 'light/brightness', 'signal/integer'],
  );
  assert.deepEqual(world.fake.connectionStatus, { connected: true });
  // No device added: no live connection opened.
  assert.ok(devices.every((device) => device.liveClients === 0));
});

test('discovery: a typed address is read when mDNS finds nothing', async (t) => {
  const device = await fake({ model: 'WBR-01', name: null });
  const world = await createWorld({
    devices: [device],
    scan: false,
    config: { hosts: `127.0.0.1:${device.port}, 300.1.1.1`, language: 'fr' },
  });
  t.after(() => world.stop());
  const [published] = world.fake.discoveredDevices;
  assert.equal(published.name, 'Récepteur encastré Nexa WBR-01');
  assert.equal(published.features[0].name, 'Marche/arrêt');
  const ack = await world.fake.action('search', {});
  assert.equal(ack.success, true);
  assert.match(ack.data.message.fr, /1 appareil\(s\), 1 répond/);
  assert.match(ack.data.message.en, /Ignored addresses: 300\.1\.1\.1/);
});

test('no device: Gladys shows why, the search says so', async (t) => {
  const world = await createWorld({ devices: [] });
  t.after(() => world.stop());
  assert.deepEqual(world.fake.connectionStatus, {
    connected: false,
    message: CONNECTION_TEXT.noDevice,
  });
  const ack = await world.fake.action('search', {});
  assert.match(ack.data.message.en, /No System Nexa 2 device found/);
});

test('live: a press on the device reaches Gladys, states are only republished on change', async (t) => {
  const devices = [await fake({ model: 'WPR-01' }), await fake({ model: 'WPD-01', id: 'dim1' })];
  const world = await liveWorld({ devices });
  t.after(() => world.stop());
  const [plug, dimmer] = devices;
  await waitFor(() => stateOf(world, plug, 'power') === 0, { label: 'initial state' });
  assert.equal(stateOf(world, plug, 'wifi_signal'), -58);

  plug.press(1);
  await waitFor(() => stateOf(world, plug, 'power') === 1, { label: 'plug on' });
  dimmer.press(0.35);
  await waitFor(() => stateOf(world, dimmer, 'brightness') === 35, { label: 'level' });
  assert.equal(stateOf(world, dimmer, 'power'), 1);

  // Off: the brightness keeps its level.
  dimmer.press(0);
  await waitFor(() => stateOf(world, dimmer, 'power') === 0, { label: 'dimmer off' });
  assert.equal(stateOf(world, dimmer, 'brightness'), 35);

  // The periodic state of the device changes nothing in Gladys.
  const count = world.fake.states.length;
  plug.press(1);
  plug.press(1);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(world.fake.states.length, count);
});

test('commands: on/off of a relay, level and on/off of a dimmer', async (t) => {
  const devices = [await fake({ model: 'WPO-01' }), await fake({ model: 'WBD-01', id: 'dim1' })];
  const world = await liveWorld({ devices });
  t.after(() => world.stop());
  const [plug, dimmer] = devices;
  const plugDevice = deviceOf(world, plug);
  const dimmerDevice = deviceOf(world, dimmer);

  assert.deepEqual(await world.fake.setValue(plugDevice, featureOf(plugDevice, 'power'), 1), {
    success: true,
  });
  assert.equal(plug.value, 1);
  assert.equal(stateOf(world, plug, 'power'), 1);
  assert.deepEqual(plug.requests.at(-1), { method: 'GET', path: '/state', query: '?v=1' });

  await world.fake.setValue(dimmerDevice, featureOf(dimmerDevice, 'brightness'), 60);
  assert.equal(dimmer.value, 0.6);
  assert.deepEqual(dimmer.requests.at(-1).query, '?v=0.60');
  assert.equal(stateOf(world, dimmer, 'brightness'), 60);

  await world.fake.setValue(dimmerDevice, featureOf(dimmerDevice, 'power'), 0);
  assert.equal(dimmer.value, 0);
  // On again: back to the last level, not full brightness.
  await world.fake.setValue(dimmerDevice, featureOf(dimmerDevice, 'power'), 1);
  assert.equal(dimmer.value, 0.6);

  // The Wi-Fi signal is read only.
  const ack = await world.fake.setValue(plugDevice, featureOf(plugDevice, 'wifi_signal'), 3);
  assert.equal(ack.success, false);
});

test('commands: a device that does not answer fails in red, in every language', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  const [plug] = world.devices;
  const device = deviceOf(world, plug);
  await plug.stop();
  const ack = await world.fake.setValue(device, featureOf(device, 'power'), 1);
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /ne répond pas/);
  assert.match(ack.error.de, /antwortet nicht/);
});

test('commands: enhanced local security on is explained', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  const [plug] = world.devices;
  plug.secure = true;
  const device = deviceOf(world, plug);
  const ack = await world.fake.setValue(device, featureOf(device, 'power'), 1);
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /enhanced local security/);
});

test('fallback: with the live connection down, the hub reads the state itself', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  const [plug] = world.devices;
  const record = world.hub.records.get(plug.id);
  // The live connection cannot come back (WebSocket refused), HTTP still answers.
  record.link.stop();
  plug.value = 1;
  world.clock.now += 30 * 1000;
  await world.hub.tick(); // no onPoll involved: the Gladys 5.2.0 trap
  assert.equal(stateOf(world, plug, 'power'), 1);
  assert.deepEqual(plug.requests.at(-1), { method: 'GET', path: '/state', query: '' });

  // Not again before the fallback interval.
  const reads = plug.requests.length;
  world.clock.now += 10 * 1000;
  await world.hub.tick();
  assert.equal(plug.requests.length, reads);
});

test('reachability: a device unplugged then back fires the triggers and the badge', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  const [plug] = world.devices;
  const externalId = deviceOf(world, plug).external_id;
  const port = plug.port;
  assert.deepEqual(world.fake.transports.at(-1), {
    device_external_id: externalId,
    transport: 'local',
  });

  await plug.stop();
  world.clock.now += HUB_TIMINGS.offlineGraceMs + 1000;
  await world.hub.tick();
  assert.deepEqual(world.fake.transports.at(-1), {
    device_external_id: externalId,
    transport: 'unreachable',
  });
  assert.deepEqual(world.fake.sceneEvents.at(-1), {
    key: TRIGGERS.OFFLINE,
    data: { device: externalId, name: 'Living room' },
  });
  assert.deepEqual(world.fake.connectionStatus, {
    connected: false,
    message: CONNECTION_TEXT.noAnswer,
  });

  // Power back, same address: the live link reconnects by itself.
  plug.requestedPort = port;
  await plug.start();
  await waitFor(() => world.fake.sceneEvents.at(-1)?.key === TRIGGERS.ONLINE, {
    label: 'back online',
  });
  assert.equal(world.fake.transports.at(-1).transport, 'local');
  assert.deepEqual(world.fake.connectionStatus, { connected: true });
  assert.equal(world.fake.sceneEvents.length, 2);
});

test('reachability: nothing fires for a device already unplugged at start', async (t) => {
  const device = await fake();
  const world = await createWorld({ devices: [device] });
  t.after(() => world.stop());
  await addAll(world);
  await device.stop();
  world.clock.now += HUB_TIMINGS.offlineGraceMs + 1000;
  await world.hub.tick();
  // It answered during the discovery: it went offline after, that is a change.
  assert.equal(world.fake.sceneEvents.at(-1).key, TRIGGERS.OFFLINE);

  // A fresh start with the device already gone: a state, not an event.
  const again = await createWorld({ devices: [] });
  t.after(() => again.stop());
  await again.fake.deviceCreated(structuredClone(deviceOf(world, device)));
  again.clock.now += HUB_TIMINGS.offlineGraceMs + 1000;
  await again.hub.tick();
  assert.equal(again.fake.transports.at(-1).transport, 'unreachable');
  assert.deepEqual(again.fake.sceneEvents, []);
});

test('a device that moved (DHCP) is found again at its new address', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  const [plug] = world.devices;
  await plug.stop();
  world.clock.now += HUB_TIMINGS.offlineGraceMs + 1000;
  await world.hub.tick();

  // Back on another port (another address), announced over mDNS.
  plug.requestedPort = 0;
  await plug.start();
  world.fake.scanResults = { mdns: [plug.mdnsRecord()] };
  world.clock.now += HUB_TIMINGS.rescanMs;
  await world.hub.tick();
  await waitFor(() => plug.liveClients === 1, { label: 'live again' });
  const port = deviceOf(world, plug).params.find((param) => param.name === 'PORT').value;
  assert.equal(port, String(plug.port));
  await waitFor(() => world.fake.sceneEvents.at(-1)?.key === TRIGGERS.ONLINE, {
    label: 'online',
  });
});

test('a device added in Gladys gets its states again at once', async (t) => {
  const device = await fake({ model: 'WPD-01', value: 0.8 });
  const world = await createWorld({ devices: [device] });
  t.after(() => world.stop());
  await addAll(world);
  await waitFor(() => stateOf(world, device, 'brightness') === 80, { label: 'level' });
  assert.equal(stateOf(world, device, 'wifi_signal'), -58);
  assert.ok(world.fake.widgetRefreshes.length > 0);

  // Deleted: its live connection closes.
  await world.fake.deviceDeleted(deviceOf(world, device));
  await waitFor(() => device.liveClients === 0, { label: 'closed' });
});

test('Gladys restarts: every state is published again', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  const [plug] = world.devices;
  await waitFor(() => stateOf(world, plug, 'power') === 0, { label: 'state' });
  const count = world.fake.states.length;
  await world.gladys.disconnect();
  await world.gladys.connect();
  await waitFor(() => world.fake.states.length > count, { label: 'republished' });
});

test('quiet logs: a normal cycle writes nothing at info level', async (t) => {
  const logger = recordingLogger();
  const devices = [await fake()];
  const world = await createWorld({ devices, logger });
  t.after(() => world.stop());
  await addAll(world);
  await waitFor(() => devices[0].liveClients === 1, { label: 'live' });
  const before = logger.lines.length;
  devices[0].press(1);
  await waitFor(() => stateOf(world, devices[0], 'power') === 1, { label: 'state' });
  world.clock.now += HUB_TIMINGS.infoRefreshMs;
  await world.hub.tick();
  await world.hub.tick();
  const noisy = logger.lines.slice(before).filter((line) => line.level !== 'debug');
  assert.deepEqual(noisy, []);
  // A user command is one info line, never an address with credentials.
  const device = deviceOf(world, devices[0]);
  await world.fake.setValue(device, featureOf(device, 'power'), 0);
  assert.equal(logger.lines.filter((line) => line.level === 'info').length, 2); // start + command
});

test('a failed first search still arms the clock', async (t) => {
  const gladys = createFakeGladys({ config: {} });
  await gladys.connect();
  const hub = new NexaHub({ gladys, timers: true, logger: recordingLogger() });
  t.after(() => hub.stop());
  t.mock.method(gladys, 'publishDiscoveredDevices', async () => {
    throw new Error('Gladys restarting');
  });
  await assert.rejects(hub.start(normalizeConfig({})));
  assert.ok(hub.timer, 'the clock runs');
  await gladys.disconnect();
});

test('a failed first search is retried by the clock until it succeeds', async (t) => {
  const device = await fake();
  const first = await createWorld({ devices: [device] });
  const created = structuredClone(deviceOf(first, device));
  await first.app.stop();
  await first.gladys.disconnect();

  const world = await createWorld({ devices: [device], connect: false });
  t.after(() => world.stop());
  world.fake.devices = [created];
  const publish = world.gladys.publishDiscoveredDevices.bind(world.gladys);
  let refuse = true;
  t.mock.method(world.gladys, 'publishDiscoveredDevices', async (devices) => {
    if (refuse) {
      throw new Error('Gladys restarting');
    }
    return publish(devices);
  });
  await world.gladys.connect();
  await world.app.ready;
  assert.equal(world.fake.connectionStatus.connected, false); // INIT_FAILED
  assert.equal(device.liveClients, 0);

  // Not before the retry delay.
  refuse = false;
  world.clock.now += 10 * 1000;
  await world.hub.tick();
  assert.equal(world.fake.discoveredDevices.length, 0);

  world.clock.now += HUB_TIMINGS.retrySearchMs;
  await world.hub.tick();
  assert.equal(world.fake.discoveredDevices.length, 1);
  assert.deepEqual(world.fake.connectionStatus, { connected: true });
  await waitFor(() => device.liveClients === 1, { label: 'live link' });
});

test('a slow fallback interval never makes a healthy device flap', async (t) => {
  const devices = [await fake()];
  const world = await liveWorld({ devices, config: { fallback_interval: '300', language: 'en' } });
  t.after(() => world.stop());
  const [plug] = devices;
  // The live connection is gone for good, HTTP answers.
  world.hub.records.get(plug.id).link.stop();
  for (let i = 0; i < 12; i += 1) {
    world.clock.now += 60 * 1000;
    await world.hub.tick();
  }
  assert.deepEqual(world.fake.sceneEvents, []);
  assert.equal(world.hub.records.get(plug.id).online, true);
  // Unplugged: one failed reading after the grace period makes it offline.
  await plug.stop();
  world.clock.now += HUB_TIMINGS.offlineGraceMs + 1000;
  await world.hub.tick();
  assert.equal(world.fake.sceneEvents.at(-1).key, TRIGGERS.OFFLINE);
});

test('stopping during a search leaves no live connection behind', async (t) => {
  const device = await fake();
  const world = await createWorld({ devices: [device] });
  t.after(() => world.stop());
  await addAll(world);
  const search = world.hub.discover();
  await world.app.stop();
  await search;
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(device.liveClients, 0);
  assert.ok([...world.hub.records.values()].every((record) => !record.link));
});

test('a device that accepts the WebSocket then drops it keeps the backoff', async (t) => {
  const device = await fake();
  device.dropLive = true;
  const link = new LiveLink({ host: device.bind, port: device.port, timings: FAST_LIVE });
  t.after(async () => {
    link.stop();
    await device.stop();
  });
  let opened = 0;
  link.on('open', () => {
    opened += 1;
  });
  link.start();
  await waitFor(() => link.failures >= 3, { label: 'retries' });
  assert.equal(opened, 0);
  assert.equal(link.open, false);
});

test('a dimmer turned on after a restart comes back to the level Gladys knows', async (t) => {
  const device = await fake({ model: 'WPD-01', value: 0 });
  const first = await createWorld({ devices: [device] });
  const created = structuredClone(deviceOf(first, device));
  featureOf(created, 'brightness').last_value = 45;
  await first.app.stop();
  await first.gladys.disconnect();

  const world = await createWorld({ devices: [device], connect: false });
  t.after(() => world.stop());
  world.fake.devices = [created];
  await world.gladys.connect();
  await world.app.ready;
  await world.fake.setValue(created, featureOf(created, 'power'), 1);
  assert.equal(device.value, 0.45);
});
