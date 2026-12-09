// -----------------------------------------------------------------------------
// The Gladys device of a System Nexa 2 output:
//   - relay (plug WPR-01/WPO-01, in-wall WBR-01): switch/binary;
//   - dimmer (WPD-01, WBD-01): light/binary and light/brightness (0-100 %);
//   - every model: the Wi-Fi signal (signal/integer, dBm, read only).
// None of the models measures power or energy: no such feature.
//
// The states arrive through the live WebSocket (src/hub.js): the devices are
// published with should_poll: false, the hub reads them itself when the live
// connection is down.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CAT,
  DEVICE_FEATURE_TYPES as TYPE,
  DEVICE_FEATURE_UNITS as UNIT,
} from '@gladysassistant/integration-sdk';
import { modelInfo, valueToLevel } from './nexa/model.js';

export const DEVICE_TYPE = 'nexa';

export const FEATURES = {
  POWER: 'power',
  BRIGHTNESS: 'brightness',
  WIFI: 'wifi_signal',
};

// Feature names, frozen at creation in Gladys: one table per language.
export const NAMES = {
  en: {
    [FEATURES.POWER]: 'On/off',
    [FEATURES.BRIGHTNESS]: 'Brightness',
    [FEATURES.WIFI]: 'Wi-Fi signal (dBm)',
  },
  fr: {
    [FEATURES.POWER]: 'Marche/arrêt',
    [FEATURES.BRIGHTNESS]: 'Luminosité',
    [FEATURES.WIFI]: 'Signal Wi-Fi (dBm)',
  },
  de: {
    [FEATURES.POWER]: 'Ein/Aus',
    [FEATURES.BRIGHTNESS]: 'Helligkeit',
    [FEATURES.WIFI]: 'WLAN-Signal (dBm)',
  },
  es: {
    [FEATURES.POWER]: 'Encendido/apagado',
    [FEATURES.BRIGHTNESS]: 'Brillo',
    [FEATURES.WIFI]: 'Señal Wi-Fi (dBm)',
  },
};

// Default device names, when the Nexa app gave none (the model follows).
export const MODEL_NAMES = {
  en: { plug: 'Nexa plug', 'in-wall': 'Nexa in-wall receiver', unknown: 'Nexa device' },
  fr: { plug: 'Prise Nexa', 'in-wall': 'Récepteur encastré Nexa', unknown: 'Appareil Nexa' },
  de: { plug: 'Nexa-Steckdose', 'in-wall': 'Nexa-Unterputzempfänger', unknown: 'Nexa-Gerät' },
  es: {
    plug: 'Enchufe Nexa',
    'in-wall': 'Receptor empotrado Nexa',
    unknown: 'Dispositivo Nexa',
  },
};

const WIFI_RANGE = { min: -100, max: 0 };

function feature(ids, key, language, definition) {
  return {
    name: NAMES[language][key],
    external_id: ids.feature(key),
    read_only: false,
    has_feedback: true,
    keep_history: true,
    ...definition,
  };
}

/**
 * @param {object} gladys GladysIntegration (for externalIds)
 * @param {{ id, model, name, firmware, host, port }} record
 * @param {string} language feature names
 */
export function buildDevice(gladys, record, language) {
  const ids = gladys.externalIds(DEVICE_TYPE, record.id);
  const { kind, family } = modelInfo(record.model);
  const features =
    kind === 'dimmer'
      ? [
          feature(ids, FEATURES.POWER, language, {
            category: CAT.LIGHT,
            type: TYPE.LIGHT.BINARY,
            min: 0,
            max: 1,
          }),
          feature(ids, FEATURES.BRIGHTNESS, language, {
            category: CAT.LIGHT,
            type: TYPE.LIGHT.BRIGHTNESS,
            unit: UNIT.PERCENT,
            min: 0,
            max: 100,
          }),
        ]
      : [
          feature(ids, FEATURES.POWER, language, {
            category: CAT.SWITCH,
            type: TYPE.SWITCH.BINARY,
            min: 0,
            max: 1,
          }),
        ];
  features.push(
    feature(ids, FEATURES.WIFI, language, {
      category: CAT.SIGNAL,
      type: TYPE.SIGNAL.QUALITY,
      read_only: true,
      ...WIFI_RANGE,
    }),
  );
  const params = [
    { name: 'IP_ADDRESS', value: record.host },
    { name: 'PORT', value: String(record.port) },
    { name: 'MODEL', value: record.model },
  ];
  if (record.firmware) {
    params.push({ name: 'FIRMWARE', value: record.firmware });
  }
  return {
    name: record.name ?? `${MODEL_NAMES[language][family]} ${record.model}`,
    external_id: ids.device,
    model: record.model,
    should_poll: false,
    params,
    features,
  };
}

/**
 * The feature states of a device, from what the hub knows of it.
 * @param {object} gladys
 * @param {{ id, model, value: number|null, level: number|null, wifiDbm: number|null }} record
 */
export function statesOf(gladys, record) {
  const ids = gladys.externalIds(DEVICE_TYPE, record.id);
  const states = [];
  if (record.value !== null && record.value !== undefined) {
    states.push({
      device_feature_external_id: ids.feature(FEATURES.POWER),
      state: record.value > 0 ? 1 : 0,
    });
    // A dimmer turned off keeps its level: the brightness stays where it was.
    if (modelInfo(record.model).kind === 'dimmer' && record.value > 0) {
      states.push({
        device_feature_external_id: ids.feature(FEATURES.BRIGHTNESS),
        state: valueToLevel(record.value),
      });
    }
  }
  if (record.wifiDbm !== null && record.wifiDbm !== undefined) {
    states.push({
      device_feature_external_id: ids.feature(FEATURES.WIFI),
      state: Math.min(WIFI_RANGE.max, Math.max(WIFI_RANGE.min, record.wifiDbm)),
    });
  }
  return states;
}

/** The feature key of a feature external id (`…:power` -> `power`). */
export function featureKeyOf(externalId) {
  const key = String(externalId ?? '')
    .split(':')
    .pop();
  return Object.values(FEATURES).includes(key) ? key : null;
}
