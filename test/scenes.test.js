// Scene actions: success in green (resolved outputs), failure in red (an
// error in the four languages).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addAll, createWorld, deviceOf, fake, waitFor } from './helpers/world.js';

async function world(model = 'WPD-01', value = 0.4) {
  const device = await fake({ model, value });
  const w = await createWorld({ devices: [device] });
  await addAll(w);
  await waitFor(() => device.liveClients === 1, { label: 'live' });
  return { w, device, externalId: deviceOf(w, device).external_id };
}

test('toggle: off when on, back to the last level when off', async (t) => {
  const { w, device, externalId } = await world();
  t.after(() => w.stop());
  assert.deepEqual(await w.fake.sceneAction('toggle', { device: externalId }), {
    success: true,
    data: { outputs: { on: false } },
  });
  assert.equal(device.value, 0);
  assert.deepEqual((await w.fake.sceneAction('toggle', { device: externalId })).data.outputs, {
    on: true,
  });
  assert.equal(device.value, 0.4);
});

test('toggle: an unknown or silent device fails with a translated error', async (t) => {
  const { w, device, externalId } = await world('WPR-01', 0);
  t.after(() => w.stop());
  const unknown = await w.fake.sceneAction('toggle', { device: 'ext:test-integration:nexa:none' });
  assert.equal(unknown.success, false);
  assert.match(unknown.error.fr, /inconnu/);
  await device.stop();
  const silent = await w.fake.sceneAction('toggle', { device: externalId });
  assert.equal(silent.success, false);
  assert.match(silent.error.es, /no responde/);
});

test('button lock and status light change the device settings', async (t) => {
  const { w, device, externalId } = await world('WPR-01', 0);
  t.after(() => w.stop());
  const lock = await w.fake.sceneAction('set_button_lock', { device: externalId, state: 'lock' });
  assert.deepEqual(lock, { success: true, data: { outputs: { locked: true } } });
  assert.equal(device.settings.disable_physical_button, 1);
  await w.fake.sceneAction('set_button_lock', { device: externalId, state: 'unlock' });
  assert.equal(device.settings.disable_physical_button, 0);

  const led = await w.fake.sceneAction('set_status_led', { device: externalId, state: 'off' });
  assert.deepEqual(led.data.outputs, { led_on: false });
  assert.equal(device.settings.disable_led, 1);
});

test('a setting the device does not offer is refused', async (t) => {
  const { w, device, externalId } = await world('WPR-01', 0);
  t.after(() => w.stop());
  delete device.settings.disable_led;
  const ack = await w.fake.sceneAction('set_status_led', { device: externalId, state: 'off' });
  assert.equal(ack.success, false);
  assert.match(ack.error.de, /bietet diese Einstellung nicht/);
  assert.equal(device.settings.disable_led, undefined);
});
