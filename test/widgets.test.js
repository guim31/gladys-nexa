// The dashboard widget: content within the core vocabulary and budget, names
// given in Gladys, the All off button and its errors.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { addAll, allFakes, createWorld, deviceOf, waitFor } from './helpers/world.js';
import { HUB_TIMINGS, WIDGET_KEY } from '../src/hub.js';

async function liveWorld() {
  const devices = await allFakes();
  const world = await createWorld({ devices });
  await addAll(world);
  await waitFor(() => devices.every((device) => device.liveClients === 1), { label: 'live' });
  return world;
}

test('the widget lists every device with its state, in the user language', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  const [plug, , , dimmer] = world.devices;
  plug.press(1);
  dimmer.press(0.5);
  await waitFor(() => world.hub.records.get(dimmer.id).value === 0.5, { label: 'dimmer' });
  // The name given in Gladys, not the Nexa one.
  const renamed = { ...deviceOf(world, plug), name: 'Lampe salon' };
  await world.fake.deviceUpdated(renamed);

  const ack = await world.fake.widgetGet(WIDGET_KEY, { settings: {}, language: 'fr' });
  const { content } = ack.data;
  assert.deepEqual(validateWidgetContent(content), []);
  const [status, button] = content.components;
  assert.equal(status.items.length, 5);
  assert.deepEqual(status.items[0], {
    label: 'Lampe salon',
    value: 'Allumé',
    color: 'success',
    icon: 'power',
  });
  assert.equal(status.items[3].value, '50 %');
  assert.equal(status.items[1].value, 'Éteint');
  assert.equal(button.label, 'Tout éteindre');
});

test('the widget shows a chosen subset, hides the button on request, flags silent devices', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  const [plug, other] = world.devices;
  await plug.stop();
  world.clock.now += HUB_TIMINGS.offlineGraceMs + 1000;
  await world.hub.tick();
  const settings = {
    devices: [deviceOf(world, plug).external_id, deviceOf(world, other).external_id],
    show_all_off: false,
  };
  const { content } = (await world.fake.widgetGet(WIDGET_KEY, { settings, language: 'en' })).data;
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components.length, 1);
  assert.equal(content.components[0].items.length, 2);
  assert.deepEqual(content.components[0].items[0].value, 'Not answering');
});

test('All off turns off every shown device and says how many', async (t) => {
  const world = await liveWorld();
  t.after(() => world.stop());
  for (const device of world.devices) {
    device.press(1);
  }
  await world.devices[4].stop();
  const ack = await world.fake.widgetAction(WIDGET_KEY, 'all_off', {}, { settings: {} });
  assert.equal(ack.success, true);
  assert.match(JSON.stringify(ack.data), /4 of 5 device\(s\) turned off/);
  assert.ok(world.devices.slice(0, 4).every((device) => device.value === 0));
});

test('All off with no device, or none answering, fails in red', async (t) => {
  const empty = await createWorld({ devices: [] });
  t.after(() => empty.stop());
  const content = (await empty.fake.widgetGet(WIDGET_KEY, { settings: {}, language: 'es' })).data
    .content;
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(content.components[0].text, /Ningún dispositivo Nexa/);
  const none = await empty.fake.widgetAction(WIDGET_KEY, 'all_off', {}, { settings: {} });
  assert.equal(none.success, false);
  assert.match(none.error.fr, /Aucun appareil System Nexa 2 ajouté/);

  const world = await liveWorld();
  t.after(() => world.stop());
  await Promise.all(world.devices.map((device) => device.stop()));
  const ack = await world.fake.widgetAction(WIDGET_KEY, 'all_off', {}, { settings: {} });
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /No device could be switched off/);
});
