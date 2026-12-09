// Payloads of the local API (test/fixtures/nexa: python-sn2 test suite and the
// official documentation) and the configuration.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeConfig, parseHost, parseHosts } from '../src/config.js';
import { parseMdnsServices } from '../src/discovery.js';
import {
  firmwareAtLeast,
  levelToValue,
  modelInfo,
  parseInfo,
  parseStateValue,
  valueToLevel,
} from '../src/nexa/model.js';

const info = JSON.parse(
  await readFile(new URL('./fixtures/nexa/info.json', import.meta.url), 'utf8'),
);

test('GET /info gives the identity, the model, the name, the firmware and the Wi-Fi signal only', () => {
  assert.deepEqual(parseInfo(info), {
    id: 'test-unique-id',
    model: 'WBD-01',
    name: 'Test Device',
    firmware: '1.1.1',
    wifiDbm: -60,
  });
  // No identity or no model: not a System Nexa 2 device.
  assert.equal(parseInfo({ ...info, lcu: undefined }), null);
  assert.equal(parseInfo({ ...info, hwm: '' }), null);
  assert.equal(parseInfo(null), null);
  assert.equal(parseInfo({ ...info, n: undefined }).name, null);
  assert.equal(parseInfo({ ...info, wr: null }).wifiDbm, null);
});

test('states are numbers or numeric strings within 0..1', () => {
  assert.equal(parseStateValue('0.5'), 0.5); // the WebSocket sends a string
  assert.equal(parseStateValue(0.25), 0.25);
  assert.equal(parseStateValue(1), 1);
  assert.equal(parseStateValue(0), 0);
  assert.equal(parseStateValue(1.4), 1);
  assert.equal(parseStateValue(-1), null);
  assert.equal(parseStateValue('on'), null);
  assert.equal(parseStateValue(''), null);
  assert.equal(parseStateValue(true), null);
  assert.equal(parseStateValue(undefined), null);
});

test('levels and values convert both ways', () => {
  assert.equal(levelToValue(42), 0.42);
  assert.equal(levelToValue(150), 1);
  assert.equal(levelToValue(-3), 0);
  assert.equal(valueToLevel(0.05), 5);
  assert.equal(valueToLevel(1), 100);
});

test('models: relays and dimmers, an unknown model driven as a relay', () => {
  assert.equal(modelInfo('WPR-01').kind, 'relay');
  assert.equal(modelInfo('WPO-01').kind, 'relay');
  assert.equal(modelInfo('WBR-01').family, 'in-wall');
  assert.equal(modelInfo('wpd-01').kind, 'dimmer');
  assert.equal(modelInfo('WBD-01').kind, 'dimmer');
  assert.deepEqual(modelInfo('WXX-99'), { kind: 'relay', family: 'unknown', known: false });
});

test('firmware versions compare like python-sn2', () => {
  assert.equal(firmwareAtLeast('0.9.5'), true);
  assert.equal(firmwareAtLeast('1.1.8'), true);
  assert.equal(firmwareAtLeast('0.9.4'), false);
  assert.equal(firmwareAtLeast('0.9.5-beta.2'), true);
  assert.equal(firmwareAtLeast('0.10'), true);
  assert.equal(firmwareAtLeast(null), false);
  assert.equal(firmwareAtLeast('abc'), false);
});

test('mDNS: one device per local id, IPv4 address, port of the record', () => {
  const found = parseMdnsServices([
    {
      name: 'Kitchen._systemnexa2._tcp.local',
      addresses: ['fe80::1', '192.0.2.10'],
      port: 3000,
      txt: ['id=abc123', 'model=WPD-01', 'version=1.1.8'],
    },
    {
      name: 'Kitchen._systemnexa2._tcp.local',
      addresses: ['192.0.2.11'],
      port: 3000,
      txt: ['id=abc123', 'model=WPD-01', 'version=1.1.8'],
    },
    { name: 'Other._http._tcp.local', addresses: ['192.0.2.12'], port: 80, txt: ['id=x'] },
    { name: 'NoId._systemnexa2._tcp.local', addresses: ['192.0.2.13'], port: 3000, txt: [] },
    { name: 'NoIp._systemnexa2._tcp.local', addresses: ['fe80::2'], port: 3000, txt: ['id=y'] },
    null,
  ]);
  assert.deepEqual(found, [
    { id: 'abc123', model: 'WPD-01', firmware: '1.1.8', host: '192.0.2.11', port: 3000 },
  ]);
  assert.deepEqual(parseMdnsServices('nothing'), []);
});

test('addresses: IPv4 or host name, optional port, pasted URLs forgiven', () => {
  assert.deepEqual(parseHost('192.0.2.10'), { host: '192.0.2.10', port: 3000 });
  assert.deepEqual(parseHost('http://192.0.2.010:3000/info'), { host: '192.0.2.10', port: 3000 });
  assert.deepEqual(parseHost('Nexa-Plug.local:3001'), { host: 'nexa-plug.local', port: 3001 });
  assert.equal(parseHost('300.1.1.1'), null);
  assert.equal(parseHost('192.0.2.10:99999'), null);
  assert.equal(parseHost('a:b:c'), null);
  const { hosts, invalid } = parseHosts('192.0.2.10, 192.0.2.10;\n192.0.2.11 bad_host!');
  assert.deepEqual(hosts, [
    { host: '192.0.2.10', port: 3000 },
    { host: '192.0.2.11', port: 3000 },
  ]);
  assert.deepEqual(invalid, ['bad_host!']);
});

test('configuration defaults and normalization', () => {
  assert.deepEqual(normalizeConfig({}), {
    hosts: [],
    invalidHosts: [],
    fallbackSeconds: 30,
    language: 'fr',
  });
  const config = normalizeConfig({ hosts: '192.0.2.10', fallback_interval: '300', language: 'de' });
  assert.equal(config.fallbackSeconds, 300);
  assert.equal(config.language, 'de');
  assert.equal(normalizeConfig({ fallback_interval: '7', language: 'it' }).fallbackSeconds, 30);
  assert.equal(normalizeConfig(null).language, 'fr');
});
