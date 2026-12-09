// -----------------------------------------------------------------------------
// The System Nexa 2 hub: finds the devices (mDNS through the core, typed
// addresses, known addresses), publishes them, keeps one live WebSocket per
// device added in Gladys, falls back to HTTP readings while that connection
// is down, sends the commands, and watches whether each device answers.
//
// Everything time-related goes through `now` and the `timers` switch, so the
// tests drive the hub without waiting.
// -----------------------------------------------------------------------------

import { createLogger, DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { addressOf } from './config.js';
import { buildDevice, DEVICE_TYPE, FEATURES, featureKeyOf, statesOf } from './devices.js';
import { mapLimit, MDNS_SERVICE, parseMdnsServices, SCAN_TIMEOUT_SECONDS } from './discovery.js';
import { NexaClient } from './nexa/client.js';
import { LiveLink } from './nexa/live.js';
import { firmwareAtLeast, levelToValue, modelInfo, normalizeId } from './nexa/model.js';
import { ACTION_TEXT, ActionFailure, CONNECTION_TEXT, failureOf } from './texts.js';
import { TRIGGERS } from './triggers.js';

export const WIDGET_KEY = 'devices_overview';

export const HUB_TIMINGS = {
  // The hub's clock: fallback readings, reachability, Wi-Fi refresh.
  tickMs: 5000,
  // No contact for this long: the device is unreachable.
  offlineGraceMs: 90 * 1000,
  // The Wi-Fi signal only comes with /info: read again this often.
  infoRefreshMs: 30 * 60 * 1000,
  // While a device is unreachable, look for a new address this often.
  rescanMs: 10 * 60 * 1000,
  // Until a search has succeeded (Gladys refused the first publication),
  // search again this often.
  retrySearchMs: 30 * 1000,
  // An unchanged state is published again this often (Gladys shows "no
  // recent value" past 48 hours).
  heartbeatMs: 6 * 60 * 60 * 1000,
};

const READ_CONCURRENCY = 4;

export class NexaHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake)
   * @param {boolean} [options.timers] run the hub's clock (off in most tests)
   * @param {object} [options.timings] overrides of HUB_TIMINGS
   * @param {object} [options.liveTimings] overrides of the live link timings
   * @param {() => number} [options.now] clock
   * @param {object} [options.logger]
   */
  constructor({ gladys, timers = true, timings = {}, liveTimings = {}, now, logger }) {
    this.gladys = gladys;
    this.useTimers = timers;
    this.timings = { ...HUB_TIMINGS, ...timings };
    this.liveTimings = liveTimings;
    this.now = now ?? (() => Date.now());
    this.log = logger ?? createLogger({ name: 'nexa' });
    this.config = null;
    /** @type {Map<string, object>} local id -> record */
    this.records = new Map();
    this.timer = null;
    this.ticking = null;
    this.discovering = null;
    this.lastScan = 0;
    this.lastSummary = null;
    this.connectionKey = null;
    this.startedAt = this.now();
    this.stopped = false;
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    this.config = config;
    this.startedAt = this.now();
    this.log.info('Starting');
    // The clock first: a failed first search must not leave the hub without
    // fallback readings and reachability for good.
    this.#armClock();
    await this.discover();
  }

  #armClock() {
    if (this.useTimers && !this.timer && !this.stopped) {
      this.timer = setInterval(() => {
        this.tick().catch((err) => this.log.error('Clock failed', err));
      }, this.timings.tickMs);
    }
  }

  /** Gladys reconnected: it may have lost states, publish everything again. */
  async resync(config) {
    this.config = config;
    this.gladys.forgetPublishedStates();
    this.connectionKey = null;
    this.#armClock();
    await this.discover();
    await Promise.all([...this.records.values()].map((record) => this.publish(record)));
    await this.#publishTransports();
  }

  async reconfigure(config) {
    this.config = config;
    await this.discover();
  }

  async stop() {
    // Stopped first: a search or a beat in progress opens no new link.
    this.stopped = true;
    clearInterval(this.timer);
    this.timer = null;
    await Promise.allSettled([this.ticking, this.discovering]);
    for (const record of this.records.values()) {
      record.link?.stop();
      record.link = null;
    }
  }

  // --- Discovery -------------------------------------------------------------

  /** Search, publish, connect; one search at a time. Resolves the summary. */
  async discover() {
    if (!this.discovering) {
      this.discovering = this.#discover()
        .catch((err) => {
          // The caller may show its own status (INIT_FAILED): send ours again next time.
          this.connectionKey = null;
          throw err;
        })
        .finally(() => {
          this.discovering = null;
        });
    }
    return this.discovering;
  }

  async #scan() {
    this.lastScan = this.now();
    try {
      return {
        scan: 'ok',
        found: parseMdnsServices(
          await this.gladys.scanNetwork('mdns', { timeoutSeconds: SCAN_TIMEOUT_SECONDS }),
        ),
      };
    } catch (err) {
      const busy = err?.status === 429;
      this.log.debug(`mDNS scan of ${MDNS_SERVICE} unavailable: ${err?.message ?? err}`);
      return { scan: busy ? 'busy' : 'unavailable', found: [] };
    }
  }

  async #discover() {
    const { scan, found } = await this.#scan();

    // Every address to read, once: announced, typed, known.
    const candidates = new Map();
    const add = (entry) => {
      const key = `${entry.host}:${entry.port}`;
      candidates.set(key, { ...candidates.get(key), ...entry });
    };
    for (const entry of found) {
      add({ ...entry, announced: true });
    }
    for (const entry of this.config.hosts) {
      add(entry);
    }
    for (const record of this.#createdRecordsFromGladys()) {
      add({ id: record.id, model: record.model, host: record.host, port: record.port });
    }
    for (const record of this.records.values()) {
      if (![...candidates.values()].some((entry) => entry.id === record.id)) {
        add({ id: record.id, model: record.model, host: record.host, port: record.port });
      }
    }

    const unidentified = [];
    const seen = new Set();
    const results = await mapLimit([...candidates.values()], READ_CONCURRENCY, async (entry) => {
      const client = new NexaClient({ host: entry.host, port: entry.port });
      try {
        return { entry, info: await client.getInfo() };
      } catch (err) {
        return { entry, error: err };
      }
    });
    // Answers first: a stale address of a device found elsewhere must not
    // move it back.
    const outcomes = results.map(({ value }) => value);
    // A device answering at two addresses (typed host name and announced IP)
    // stays at the one it has.
    const rank = ({ entry, info }) => {
      if (!info) {
        return 2;
      }
      const known = this.records.get(info.id);
      return known && known.host === entry.host && known.port === entry.port ? 0 : 1;
    };
    outcomes.sort((a, b) => rank(a) - rank(b));
    for (const { entry, info, error } of outcomes) {
      if (info) {
        if (seen.has(info.id)) {
          continue;
        }
        const record = this.#upsert({
          id: info.id,
          model: info.model,
          name: info.name,
          firmware: info.firmware,
          host: entry.host,
          port: entry.port,
        });
        record.wifiDbm = info.wifiDbm ?? record.wifiDbm;
        record.lastInfo = this.now();
        record.problem = firmwareAtLeast(info.firmware) ? null : 'oldFirmware';
        record.reachable = true;
        seen.add(record.id);
        this.#contact(record);
      } else if (entry.id) {
        if (seen.has(entry.id)) {
          continue;
        }
        // Announced or known, but not answering now: keep the device, at the
        // address it had (or this one, for a device seen for the first time).
        const known = this.records.get(entry.id);
        const record = this.#upsert({
          id: entry.id,
          model: entry.model,
          firmware: entry.firmware,
          host: known && !entry.announced ? known.host : entry.host,
          port: known && !entry.announced ? known.port : entry.port,
        });
        seen.add(record.id);
        record.reachable = false;
        record.problem = error?.code === 'refused' ? 'refused' : null;
      } else {
        unidentified.push(addressOf(entry));
        this.log.debug(`${addressOf(entry)}: ${error?.message}`);
      }
    }

    this.#adoptCreated();
    const devices = [...this.records.values()].map((record) =>
      buildDevice(this.gladys, record, this.config.language),
    );
    await this.gladys.publishDiscoveredDevices(devices);
    this.#syncLinks();
    await this.#updateConnectionStatus();

    this.lastSummary = {
      devices: [...this.records.values()].map((record) => ({
        name: this.displayName(record),
        address: addressOf(record),
        reachable: Boolean(record.reachable),
        problem: record.problem ?? null,
      })),
      unidentified,
      scan,
      invalidHosts: this.config.invalidHosts,
    };
    return this.lastSummary;
  }

  /** The devices added in Gladys, as records (address and model from their params). */
  #createdRecordsFromGladys() {
    const prefix = this.gladys.externalId(`${DEVICE_TYPE}:`);
    const records = [];
    for (const device of this.gladys.devices ?? []) {
      if (!device?.external_id?.startsWith(prefix)) {
        continue;
      }
      const id = normalizeId(device.external_id.slice(prefix.length));
      const param = (name) => device.params?.find((entry) => entry.name === name)?.value;
      const host = param('IP_ADDRESS');
      const port = Number(param('PORT')) || 3000;
      if (id && host) {
        // The last brightness Gladys knows: turning a dimmer on after a restart
        // brings it back there.
        const brightness = device.features?.find((feature) =>
          feature.external_id?.endsWith(`:${FEATURES.BRIGHTNESS}`),
        )?.last_value;
        records.push({
          id,
          model: param('MODEL') ?? null,
          host,
          port,
          level: Number(brightness) > 0 ? levelToValue(brightness) : null,
        });
      }
    }
    return records;
  }

  #upsert({ id, model, name, firmware, host, port }) {
    let record = this.records.get(id);
    if (!record) {
      record = {
        id,
        model: model ?? null,
        name: null,
        firmware: null,
        host,
        port,
        value: null,
        level: null,
        wifiDbm: null,
        online: null,
        reachable: false,
        problem: null,
        lastContact: 0,
        lastRead: 0,
        lastInfo: 0,
        link: null,
        since: this.now(),
      };
      this.records.set(id, record);
    }
    record.model = model ?? record.model ?? 'UNKNOWN';
    record.name = name ?? record.name;
    record.firmware = firmware ?? record.firmware;
    if (record.host !== host || record.port !== port) {
      if (record.link) {
        this.log.info(`${this.displayName(record)} moved to ${addressOf({ host, port })}`);
      }
      record.host = host;
      record.port = port;
      record.link?.stop();
      record.link = null;
    }
    return record;
  }

  // --- Devices added in Gladys ---------------------------------------------

  externalIdOf(record) {
    return this.gladys.externalIds(DEVICE_TYPE, record.id).device;
  }

  /** The device of Gladys for a record, or undefined when not added. */
  gladysDevice(record) {
    const externalId = this.externalIdOf(record);
    return (this.gladys.devices ?? []).find((device) => device.external_id === externalId);
  }

  isCreated(record) {
    return this.gladysDevice(record) !== undefined;
  }

  /** The name the user sees: the one given in Gladys, else the Nexa one. */
  displayName(record) {
    return (
      this.gladysDevice(record)?.name ?? buildDevice(this.gladys, record, this.config.language).name
    );
  }

  /** The added devices, in the order of Gladys. */
  createdRecords() {
    return [...this.records.values()].filter((record) => this.isCreated(record));
  }

  /** The record behind a device external id; throws the user-facing error. */
  resolve(externalId) {
    const record = [...this.records.values()].find(
      (entry) => this.externalIdOf(entry) === externalId,
    );
    if (!record) {
      throw new ActionFailure(ACTION_TEXT.unknownDevice);
    }
    return record;
  }

  /** Records for the devices added in Gladys the hub does not know yet. */
  #adoptCreated() {
    for (const entry of this.#createdRecordsFromGladys()) {
      const record = this.records.get(entry.id) ?? this.#upsert(entry);
      record.level ??= entry.level;
    }
  }

  async onDeviceCreated() {
    this.#adoptCreated();
    this.#syncLinks();
    await Promise.all(this.createdRecords().map((record) => this.publish(record)));
    await this.#publishTransports();
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  async onDeviceChanged() {
    this.#adoptCreated();
    this.#syncLinks();
    await this.#updateConnectionStatus();
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  // --- Live links ------------------------------------------------------------

  /** One live connection per added device, none for the others. */
  #syncLinks() {
    if (this.stopped) {
      return;
    }
    for (const record of this.records.values()) {
      const wanted = this.isCreated(record);
      if (wanted && !record.link) {
        record.link = this.#link(record);
        record.link.start();
      } else if (!wanted && record.link) {
        record.link.stop();
        record.link = null;
      }
    }
  }

  #link(record) {
    const link = new LiveLink({ host: record.host, port: record.port, timings: this.liveTimings });
    link.on('open', () => {
      this.log.debug(`${this.displayName(record)}: live connection open`);
      this.#contact(record);
    });
    link.on('close', () => {
      this.log.debug(`${this.displayName(record)}: live connection closed`);
    });
    link.on('state', (value) => {
      record.liveSeq = (record.liveSeq ?? 0) + 1;
      this.#onValue(record, value).catch((err) => this.log.error('State not published', err));
    });
    link.on('information', (info) => {
      record.wifiDbm = info.wifiDbm ?? record.wifiDbm;
      record.lastInfo = this.now();
      this.#contact(record);
      this.publish(record).catch((err) => this.log.error('State not published', err));
    });
    link.on('message', () => this.#contact(record));
    link.on('reset', () => {
      this.log.info(`${this.displayName(record)} was reset: add it again once it is set up`);
    });
    return link;
  }

  // --- States ----------------------------------------------------------------

  async #onValue(record, value) {
    record.value = value;
    if (value > 0) {
      record.level = value;
    }
    record.lastRead = this.now();
    this.#contact(record);
    await this.publish(record);
  }

  /** Publishes the changed states of an added device. */
  async publish(record) {
    if (!this.isCreated(record)) {
      return;
    }
    const states = statesOf(this.gladys, record);
    if (states.length === 0) {
      return;
    }
    const result = await this.gladys.publishChangedStates(states, {
      heartbeat: this.timings.heartbeatMs,
    });
    if (result?.count > 0) {
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    }
  }

  /** Reads the state over HTTP (live connection down, or Gladys polling). */
  async refresh(record) {
    record.lastRead = this.now();
    const client = new NexaClient({ host: record.host, port: record.port });
    const liveSeq = record.liveSeq;
    try {
      const value = await client.getState();
      if (record.liveSeq !== liveSeq) {
        // A live state arrived during the request: it is the newer one.
        this.#contact(record);
        return true;
      }
      await this.#onValue(record, value);
      return true;
    } catch (err) {
      this.log.debug(`${this.displayName(record)}: ${err.message}`);
      return false;
    }
  }

  async #refreshInfo(record) {
    record.lastInfo = this.now();
    try {
      const info = await new NexaClient({ host: record.host, port: record.port }).getInfo();
      if (info.id === record.id) {
        record.wifiDbm = info.wifiDbm ?? record.wifiDbm;
        this.#contact(record);
        await this.publish(record);
      }
    } catch (err) {
      this.log.debug(`${this.displayName(record)}: ${err.message}`);
    }
  }

  // --- Reachability ----------------------------------------------------------

  #contact(record) {
    record.lastContact = this.now();
    if (record.online !== true) {
      this.#setOnline(record, true);
    }
  }

  #setOnline(record, online) {
    const previous = record.online;
    record.online = online;
    if (!this.isCreated(record)) {
      return;
    }
    const name = this.displayName(record);
    if (online && previous === false) {
      this.log.info(`${name} answers again`);
    } else if (!online) {
      this.log.info(`${name} does not answer`);
    }
    // Fire only on a change seen after the first verdict (see src/triggers.js).
    if (previous !== null) {
      this.gladys
        .publishSceneEvent(online ? TRIGGERS.ONLINE : TRIGGERS.OFFLINE, {
          device: this.externalIdOf(record),
          name,
        })
        .catch((err) => this.log.warn(`Scene trigger not sent: ${err.message}`));
    }
    this.#publishTransports().catch((err) => this.log.debug(`Transports: ${err.message}`));
    this.#updateConnectionStatus().catch((err) => this.log.debug(`Status: ${err.message}`));
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  async #publishTransports() {
    const entries = this.createdRecords()
      .filter((record) => record.online !== null)
      .map((record) => ({
        external_id: this.externalIdOf(record),
        transport: record.online ? DEVICE_TRANSPORTS.LOCAL : DEVICE_TRANSPORTS.UNREACHABLE,
      }));
    if (entries.length > 0) {
      await this.gladys.publishTransports(entries);
    }
  }

  async #updateConnectionStatus() {
    const created = this.createdRecords();
    let status = { connected: true };
    if (this.records.size === 0) {
      status = { connected: false, message: CONNECTION_TEXT.noDevice };
    } else if (created.length > 0 && created.every((record) => record.online === false)) {
      status = { connected: false, message: CONNECTION_TEXT.noAnswer };
    }
    const key = JSON.stringify(status);
    if (key === this.connectionKey) {
      return;
    }
    this.connectionKey = key;
    await this.gladys.setConnectionStatus(status.connected, status.message);
  }

  /** One beat of the hub's clock. */
  async tick() {
    if (this.ticking) {
      return this.ticking;
    }
    this.ticking = this.#tick().finally(() => {
      this.ticking = null;
    });
    return this.ticking;
  }

  async #tick() {
    const now = this.now();
    const fallbackMs = this.config.fallbackSeconds * 1000;
    const created = this.createdRecords();
    await mapLimit(created, READ_CONCURRENCY, async (record) => {
      let read = null;
      if (!record.link?.open && now - record.lastRead >= fallbackMs) {
        read = await this.refresh(record);
      } else if (record.link?.open && now - record.lastInfo >= this.timings.infoRefreshMs) {
        await this.#refreshInfo(record);
      }
      const last = Math.max(record.lastContact, record.since, this.startedAt);
      if (this.now() - last > this.timings.offlineGraceMs && record.online !== false) {
        // Silent for the grace period: one HTTP reading decides, so a slow
        // fallback interval never makes a healthy device flap.
        if (read === null) {
          read = await this.refresh(record);
        }
        if (!read) {
          this.#setOnline(record, false);
        }
      }
    });
    // No search has succeeded yet: no published device, no live link.
    if (this.lastSummary === null) {
      if (this.now() - this.lastScan >= this.timings.retrySearchMs) {
        // Logged once by the first failure: the retries stay in debug.
        await this.discover().catch((err) => this.log.debug(`Search failed: ${err.message}`));
      }
      return;
    }
    // A device that stopped answering may have a new address (DHCP).
    if (
      created.some((record) => record.online === false) &&
      this.now() - this.lastScan >= this.timings.rescanMs
    ) {
      await this.discover();
    }
  }

  // --- Commands --------------------------------------------------------------

  async #send(record, value) {
    const client = new NexaClient({ host: record.host, port: record.port });
    try {
      const answered = await client.setValue(value);
      await this.#onValue(record, answered);
      return answered;
    } catch (err) {
      this.log.warn(`${this.displayName(record)}: command not applied (${err.message})`);
      throw failureOf(err);
    }
  }

  /** The value turning a device on sends: the last level of a dimmer. */
  #onValueFor(record) {
    return modelInfo(record.model).kind === 'dimmer' && record.level > 0 ? record.level : 1;
  }

  /** onSetValue: on/off and brightness. */
  async setValue(device, feature, value) {
    const record = this.resolve(device?.external_id);
    const key = featureKeyOf(feature?.external_id);
    const number = Number(value);
    let target;
    if (key === FEATURES.POWER) {
      target = number > 0 ? this.#onValueFor(record) : 0;
    } else if (key === FEATURES.BRIGHTNESS && modelInfo(record.model).kind === 'dimmer') {
      target = levelToValue(number);
    } else {
      throw new ActionFailure(ACTION_TEXT.failed);
    }
    this.log.info(`${this.displayName(record)}: set ${key} to ${number}`);
    await this.#send(record, target);
  }

  /** Scene action: invert the output; resolves whether it is now on. */
  async toggle(externalId) {
    const record = this.resolve(externalId);
    const client = new NexaClient({ host: record.host, port: record.port });
    let current;
    try {
      current = await client.getState();
    } catch (err) {
      throw failureOf(err);
    }
    const target = current > 0 ? 0 : this.#onValueFor(record);
    this.log.info(`${this.displayName(record)}: toggled ${target > 0 ? 'on' : 'off'}`);
    return (await this.#send(record, target)) > 0;
  }

  /**
   * Scene action: change an on/off device setting (`disable_led`,
   * `disable_physical_button`: 1 disables). Refused when the device does not
   * offer it.
   */
  async setDisabled(externalId, settingKey, disabled) {
    const record = this.resolve(externalId);
    const client = new NexaClient({ host: record.host, port: record.port });
    try {
      const settings = await client.getSettings();
      if (!(settingKey in settings)) {
        throw new ActionFailure(ACTION_TEXT.unsupported);
      }
      await client.updateSettings({ [settingKey]: disabled ? 1 : 0 });
    } catch (err) {
      throw failureOf(err);
    }
    this.log.info(`${this.displayName(record)}: ${settingKey} set to ${disabled ? 1 : 0}`);
    this.#contact(record);
  }

  /** Widget button: turn off the given added devices; resolves how many. */
  async allOff(records) {
    if (records.length === 0) {
      throw new ActionFailure(ACTION_TEXT.noDevice);
    }
    this.log.info(`Turning off ${records.length} device(s)`);
    const results = await Promise.allSettled(records.map((record) => this.#send(record, 0)));
    const done = results.filter((result) => result.status === 'fulfilled').length;
    if (done === 0) {
      throw new ActionFailure(ACTION_TEXT.noneOff);
    }
    return { done, total: records.length };
  }
}
