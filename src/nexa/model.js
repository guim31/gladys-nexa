// -----------------------------------------------------------------------------
// The System Nexa 2 devices and their payloads, as documented by Nexa
// (https://docs.systemnexa2.se/api/) and read by Home Assistant's
// `systemnexa2` integration (python-sn2, MIT).
//
// A device is one output: an on/off relay (plugs WPR-01 and WPO-01, in-wall
// switch WBR-01) or a dimmer (plug-in WPD-01, in-wall WBD-01). Its state is a
// single number: 0 or 1 for a relay, 0.0 to 1.0 for a dimmer (0.5 = 50 %).
// None of them measures power or energy.
// -----------------------------------------------------------------------------

export const MODELS = {
  'WPR-01': { kind: 'relay', family: 'plug' },
  'WPO-01': { kind: 'relay', family: 'plug' },
  'WBR-01': { kind: 'relay', family: 'in-wall' },
  'WPD-01': { kind: 'dimmer', family: 'plug' },
  'WBD-01': { kind: 'dimmer', family: 'in-wall' },
};

// The oldest firmware python-sn2 accepts (the local API changed before it).
export const MIN_FIRMWARE = '0.9.5';

/**
 * What the integration makes of a model. An unknown model is driven as a
 * relay: 0 and 1 are valid on every System Nexa 2 output, a dimming value
 * would not be on a relay.
 * @param {unknown} model the `hwm` of /info, or the `model` of the mDNS TXT
 */
export function modelInfo(model) {
  const known = MODELS[String(model ?? '').toUpperCase()];
  return known ? { ...known, known: true } : { kind: 'relay', family: 'unknown', known: false };
}

/** `1.1.8` -> [1, 1, 8]; pre-release and build suffixes ignored. */
function versionParts(version) {
  const clean = String(version ?? '')
    .split('-')[0]
    .split('+')[0];
  if (!/^\d+(\.\d+)*$/.test(clean)) {
    return null;
  }
  return clean.split('.').map(Number);
}

/** Whether a firmware version is at least `min`; false when unreadable. */
export function firmwareAtLeast(version, min = MIN_FIRMWARE) {
  const have = versionParts(version);
  const need = versionParts(min);
  if (!have || !need) {
    return false;
  }
  for (let i = 0; i < Math.max(have.length, need.length); i += 1) {
    const a = have[i] ?? 0;
    const b = need[i] ?? 0;
    if (a !== b) {
      return a > b;
    }
  }
  return true;
}

/** The local id is the device identity: lowercase hex/letters, no separators kept apart. */
export function normalizeId(raw) {
  const id = String(raw ?? '')
    .trim()
    .toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) ? id : null;
}

/**
 * The answer of `GET /info` (or the `information` message of the WebSocket):
 * `lcu` is the local id (the identity, kept until a factory reset), `hwm`
 * the model, `n` the name given in the Nexa app, `nswv` the firmware, `wr`
 * the Wi-Fi signal (dBm). Every other field (SSID, position, time zone…) is
 * left out on purpose.
 * @returns {{ id, model, name, firmware, wifiDbm } | null} null when the
 *   identity or the model is missing
 */
export function parseInfo(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const id = normalizeId(raw.lcu);
  const model = typeof raw.hwm === 'string' && raw.hwm.trim() ? raw.hwm.trim().toUpperCase() : null;
  if (!id || !model) {
    return null;
  }
  const name = typeof raw.n === 'string' && raw.n.trim() ? raw.n.trim().slice(0, 60) : null;
  const wifi = Number(raw.wr);
  return {
    id,
    model,
    name,
    firmware: typeof raw.nswv === 'string' && raw.nswv ? raw.nswv : null,
    wifiDbm: raw.wr !== null && raw.wr !== '' && Number.isFinite(wifi) ? Math.round(wifi) : null,
  };
}

/**
 * The output value of a `state` (number or numeric string, as the WebSocket
 * sends `"0.5"`), within 0..1; null when unreadable. A dimmer reports a value
 * above 1 on no documented firmware: clamped all the same.
 */
export function parseStateValue(raw) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.min(1, value);
}

/** The value a dimmer level (percent) is sent as: two decimals, like the Nexa app. */
export function levelToValue(percent) {
  const clamped = Math.min(100, Math.max(0, Number(percent) || 0));
  return Math.round(clamped) / 100;
}

/** The brightness (percent) of a dimmer value. */
export function valueToLevel(value) {
  return Math.round(Math.min(1, Math.max(0, value)) * 100);
}

/** The TXT record of `_systemnexa2._tcp`: `id`, `model`, `version`. */
export function parseTxt(record) {
  const id = normalizeId(record?.id);
  const model =
    typeof record?.model === 'string' && record.model.trim()
      ? record.model.trim().toUpperCase()
      : null;
  return {
    id,
    model,
    firmware: typeof record?.version === 'string' && record.version ? record.version : null,
  };
}
