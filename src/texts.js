// -----------------------------------------------------------------------------
// Texts the integration sends to Gladys outside the widget (src/widgets.js):
// connection status, the report of the Search action, the errors of the
// commands and actions. Four languages, the four of the Gladys interface;
// German says "du", Spanish "usted". test/i18n.test.js checks every table.
//
// Gladys shows in green what a handler returns and in red what it throws:
// every failure throws an ActionFailure carrying the four languages.
// -----------------------------------------------------------------------------

export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

// Shown by Gladys under the integration name when it is not connected.
export const CONNECTION_TEXT = {
  noDevice: {
    en: 'No System Nexa 2 device found. Check that it is on the same network as Gladys, or enter its IP address.',
    fr: "Aucun appareil System Nexa 2 trouvé. Vérifiez qu'il est sur le même réseau que Gladys, ou saisissez son adresse IP.",
    de: 'Kein System-Nexa-2-Gerät gefunden. Prüfe, ob es im selben Netzwerk wie Gladys ist, oder gib seine IP-Adresse ein.',
    es: 'No se ha encontrado ningún dispositivo System Nexa 2. Compruebe que está en la misma red que Gladys o introduzca su dirección IP.',
  },
  noAnswer: {
    en: 'No System Nexa 2 device answers.',
    fr: 'Aucun appareil System Nexa 2 ne répond.',
    de: 'Kein System-Nexa-2-Gerät antwortet.',
    es: 'Ningún dispositivo System Nexa 2 responde.',
  },
};

// Errors of the commands, scene actions and widget buttons.
export const ACTION_TEXT = {
  unknownDevice: {
    en: 'Unknown System Nexa 2 device: run a search, then add it in Gladys.',
    fr: 'Appareil System Nexa 2 inconnu : lancez une recherche, puis ajoutez-le dans Gladys.',
    de: 'Unbekanntes System-Nexa-2-Gerät: Starte eine Suche und füge es dann in Gladys hinzu.',
    es: 'Dispositivo System Nexa 2 desconocido: inicie una búsqueda y luego añádalo en Gladys.',
  },
  unreachable: {
    en: 'The device does not answer: check that it is powered and on the network.',
    fr: "L'appareil ne répond pas : vérifiez qu'il est alimenté et sur le réseau.",
    de: 'Das Gerät antwortet nicht: Prüfe, ob es Strom hat und im Netzwerk ist.',
    es: 'El dispositivo no responde: compruebe que está alimentado y en la red.',
  },
  refused: {
    en: 'The device refuses local control: turn off "enhanced local security" in the Nexa app.',
    fr: "L'appareil refuse le contrôle local : désactivez la « sécurité locale renforcée » dans l'application Nexa.",
    de: 'Das Gerät verweigert die lokale Steuerung: Schalte „erhöhte lokale Sicherheit“ in der Nexa-App aus.',
    es: 'El dispositivo rechaza el control local: desactive la «seguridad local reforzada» en la aplicación Nexa.',
  },
  failed: {
    en: 'The device did not accept the command.',
    fr: "L'appareil n'a pas accepté la commande.",
    de: 'Das Gerät hat den Befehl nicht angenommen.',
    es: 'El dispositivo no ha aceptado la orden.',
  },
  unsupported: {
    en: 'This device does not offer this setting.',
    fr: 'Cet appareil ne propose pas ce réglage.',
    de: 'Dieses Gerät bietet diese Einstellung nicht.',
    es: 'Este dispositivo no ofrece este ajuste.',
  },
  noDevice: {
    en: 'No System Nexa 2 device added in Gladys.',
    fr: 'Aucun appareil System Nexa 2 ajouté dans Gladys.',
    de: 'Kein System-Nexa-2-Gerät in Gladys hinzugefügt.',
    es: 'Ningún dispositivo System Nexa 2 añadido en Gladys.',
  },
  noneOff: {
    en: 'No device could be switched off.',
    fr: "Aucun appareil n'a pu être éteint.",
    de: 'Kein Gerät konnte ausgeschaltet werden.',
    es: 'No se ha podido apagar ningún dispositivo.',
  },
};

/** The error a NexaError becomes for the user. */
export function failureOf(err) {
  if (err instanceof ActionFailure) {
    return err;
  }
  if (err?.code === 'unreachable') {
    return new ActionFailure(ACTION_TEXT.unreachable);
  }
  if (err?.code === 'refused') {
    return new ActionFailure(ACTION_TEXT.refused);
  }
  return new ActionFailure(ACTION_TEXT.failed);
}

const MAX_LISTED = 8;

// The pieces of the Search report, one table per language.
export const SEARCH_TEXT = {
  en: {
    none: 'No System Nexa 2 device found.',
    count: (total, reachable) => `${total} device(s), ${reachable} answering:`,
    unreachable: 'not answering',
    refused: 'local security on',
    oldFirmware: 'firmware to update',
    unidentified: (list) => `Not answering: ${list}.`,
    unavailable:
      'Automatic discovery through Gladys is unavailable: enter the IP addresses of the devices.',
    busy: 'A search has just run: automatic discovery is available again in 10 seconds.',
    ignored: (list) => `Ignored addresses: ${list}.`,
  },
  fr: {
    none: 'Aucun appareil System Nexa 2 trouvé.',
    count: (total, reachable) => `${total} appareil(s), ${reachable} répond(ent) :`,
    unreachable: 'ne répond pas',
    refused: 'sécurité locale active',
    oldFirmware: 'micrologiciel à mettre à jour',
    unidentified: (list) => `Sans réponse : ${list}.`,
    unavailable:
      'La découverte automatique par Gladys est indisponible : saisissez les adresses IP des appareils.',
    busy: 'Une recherche vient de tourner : la découverte automatique est de nouveau possible dans 10 secondes.',
    ignored: (list) => `Adresses ignorées : ${list}.`,
  },
  de: {
    none: 'Kein System-Nexa-2-Gerät gefunden.',
    count: (total, reachable) => `${total} Gerät(e), ${reachable} antworten:`,
    unreachable: 'antwortet nicht',
    refused: 'lokale Sicherheit an',
    oldFirmware: 'Firmware aktualisieren',
    unidentified: (list) => `Keine Antwort: ${list}.`,
    unavailable:
      'Die automatische Erkennung über Gladys ist nicht verfügbar: Gib die IP-Adressen der Geräte ein.',
    busy: 'Gerade lief eine Suche: Die automatische Erkennung ist in 10 Sekunden wieder möglich.',
    ignored: (list) => `Ignorierte Adressen: ${list}.`,
  },
  es: {
    none: 'No se ha encontrado ningún dispositivo System Nexa 2.',
    count: (total, reachable) => `${total} dispositivo(s), ${reachable} responde(n):`,
    unreachable: 'no responde',
    refused: 'seguridad local activa',
    oldFirmware: 'firmware que actualizar',
    unidentified: (list) => `Sin respuesta: ${list}.`,
    unavailable:
      'El descubrimiento automático a través de Gladys no está disponible: introduzca las direcciones IP de los dispositivos.',
    busy: 'Acaba de realizarse una búsqueda: el descubrimiento automático vuelve a estar disponible en 10 segundos.',
    ignored: (list) => `Direcciones ignoradas: ${list}.`,
  },
};

const list = (items) =>
  items.length > MAX_LISTED ? `${items.slice(0, MAX_LISTED).join(', ')}, …` : items.join(', ');

/**
 * The Search report, in the four languages.
 * @param {{ devices: Array<{ name, address, reachable, problem }>, unidentified: string[],
 *   scan: 'ok'|'unavailable'|'busy', invalidHosts: string[] }} summary
 */
export function searchMessage(summary) {
  const message = {};
  for (const [lang, text] of Object.entries(SEARCH_TEXT)) {
    const parts = [];
    if (summary.devices.length === 0) {
      parts.push(text.none);
    } else {
      const reachable = summary.devices.filter((device) => device.reachable).length;
      const lines = summary.devices.slice(0, MAX_LISTED).map((device) => {
        const note = device.reachable
          ? device.problem === 'oldFirmware'
            ? ` (${text.oldFirmware})`
            : ''
          : ` (${text[device.problem === 'refused' ? 'refused' : 'unreachable']})`;
        return `${device.name}${note}`;
      });
      parts.push(`${text.count(summary.devices.length, reachable)} ${lines.join(', ')}.`);
    }
    if (summary.unidentified.length > 0) {
      parts.push(text.unidentified(list(summary.unidentified)));
    }
    if (summary.scan === 'unavailable') {
      parts.push(text.unavailable);
    } else if (summary.scan === 'busy') {
      parts.push(text.busy);
    }
    if (summary.invalidHosts.length > 0) {
      parts.push(text.ignored(list(summary.invalidHosts)));
    }
    message[lang] = parts.join(' ');
  }
  return message;
}
