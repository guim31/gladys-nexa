# System Nexa 2

Steuere die WLAN-Steckdosen, Unterputz-Empfänger und Dimmer der Reihe
**System Nexa 2** von Nexa aus Gladys, über ihre lokale API: kein Nexa-Konto,
keine Cloud, Zustände live aktualisiert.

| Modell | Gerät               | In Gladys                      |
| ------ | ------------------- | ------------------------------ |
| WPR-01 | Steckdose           | Schalter (Ein/Aus)             |
| WPO-01 | Außensteckdose      | Schalter (Ein/Aus)             |
| WBR-01 | Unterputz-Empfänger | Schalter (Ein/Aus)             |
| WPD-01 | Dimmer-Steckdose    | Licht (Ein/Aus und Helligkeit) |
| WBD-01 | Unterputz-Dimmer    | Licht (Ein/Aus und Helligkeit) |

> **Ohne die Hardware entwickelt: Rückmeldungen willkommen.** Diese
> Integration wurde nach der offiziellen API-Dokumentation von Nexa gebaut und
> gegen ein simuliertes Gerät getestet, das wie das echte antwortet (HTTP und
> WebSocket), mit den Antworten, die die von Home Assistant genutzte
> Bibliothek python-sn2 aufgezeichnet hat. Sag uns, wie sie bei dir läuft:
> https://github.com/guim31/gladys-nexa/issues

## Was du brauchst

- Gladys 5.1 oder neuer.
- System-Nexa-2-Geräte, mit der Nexa-Home-App eingerichtet, im selben lokalen
  Netz wie Gladys (WLAN 2,4 GHz).
- Eine aktuelle Firmware (0.9.5 oder neuer; Update in der Nexa-Home-App).
- „Erhöhte lokale Sicherheit“ in der Nexa-Home-App ausgeschaltet (die Geräte der
  Home-Assistant-Nutzer antworten ohne Schlüssel).

## Einrichtung

1. Öffne in Gladys **Integrationen** und installiere **System Nexa 2** aus dem
   Store (oder **Von GitHub installieren** mit
   `https://github.com/guim31/gladys-nexa`).
2. Öffne den Tab **Entdecken**: Die Geräte im Netz werden automatisch gefunden
   (mDNS, von Gladys weitergeleitet). Füge die gewünschten hinzu.
3. Ein Gerät wird nicht gefunden (anderes Subnetz, mDNS gefiltert)? Gib seine
   IP-Adresse unter **IP-Adressen der Nexa-Geräte** ein und starte dann **Nach
   Nexa-Geräten suchen**. Gib ihm eine feste Adresse in deinem Router.

Einstellungen:

- **IP-Adressen der Nexa-Geräte**: optional, durch Kommas getrennt; `:port`
  nur, wenn das Gerät nicht auf Port 3000 lauscht.
- **Ersatz-Aktualisierungsintervall**: Die Zustände kommen live, über einen
  WebSocket pro hinzugefügtem Gerät. Fällt diese Verbindung aus, wird das
  Gerät in diesem Takt per HTTP gelesen, bis sie zurück ist (10 s, 30 s,
  1 min oder 5 min).
- **Sprache der Funktionsnamen**: wird beim Hinzufügen eines Geräts verwendet.

## Die Geräte in Gladys

Jedes hinzugefügte Gerät hat:

- **Ein/Aus**: den Ausgang. Ein Dimmer kehrt beim Einschalten zur letzten
  Stufe zurück.
- **Helligkeit** (nur Dimmer): 0 bis 100 %. Ein ausgeschalteter Dimmer behält
  seine Helligkeit in Gladys: Du siehst die Stufe, zu der er zurückkehrt.
- **WLAN-Signal (dBm)**: nur lesbar, alle 30 Minuten aktualisiert; um -50 ist
  ausgezeichnet, unter -80 kann das Gerät aussteigen.

Der Gerätename ist der in der Nexa-Home-App vergebene; benenne es in Gladys
um, wenn du willst. Ein Druck auf die Taste des Geräts, eine 433-MHz-
Fernbedienung oder die Nexa-App kommen in weniger als einer Sekunde in Gladys
an. Das Abzeichen jedes Geräts zeigt, ob es antwortet (lokal) oder nicht
(nicht erreichbar).

Kein System-Nexa-2-Modell misst Leistung oder Energie: Eine solche Funktion
gibt es nicht.

## Dashboard-Widget

**Nexa-Geräte**: Alle Nexa-Geräte auf einen Blick, mit ihrem Zustand (an, aus,
Dimmerstufe, antwortet nicht), und eine Taste **Alles aus** (mit Bestätigung)
für das Verlassen des Hauses oder das Schlafengehen.

Widget-Einstellungen: **Angezeigte Geräte** (leer für alle, höchstens 10) und
**Taste Alles aus anzeigen**.

## Szenen

### Auslöser

- **Ein Nexa-Gerät antwortet nicht mehr**: seit 90 Sekunden kein Kontakt zum
  Gerät (ausgesteckt, Stromausfall, WLAN verloren). Optionaler Gerätefilter;
  die Variable `name` enthält seinen Namen.
- **Ein Nexa-Gerät antwortet wieder**: Das Gerät ist zurück, nachdem es nicht
  mehr antwortete.

Für ein Gerät, das beim Start der Integration schon nicht erreichbar war, wird
nichts ausgelöst.

### Aktionen

- **Nexa-Gerät umschalten**: aus, wenn es an ist, an, wenn es aus ist.
  Ausgabe: `on`.
- **Taste eines Nexa-Geräts sperren**: sperrt oder entsperrt die Taste am
  Gerät; Gladys, die App und die Zeitpläne steuern es weiterhin. Ausgabe:
  `locked`.
- **Statusleuchte eines Nexa-Geräts**: schaltet die Statusleuchte ein oder
  aus. Ausgabe: `led_on`.

Ein Gerät ein- oder ausschalten oder eine Stufe einstellen geht über die
übliche Szenen-Aktion von Gladys auf seinen Funktionen.

### Szenen-Ideen

- Schlafenszeit: **Statusleuchte eines Nexa-Geräts** im Schlafzimmer aus, am
  Morgen wieder an.
- Kinder zu Hause: **Taste eines Nexa-Geräts sperren** an der Steckdose der
  Heizung.
- **Ein Nexa-Gerät antwortet nicht mehr** an der Steckdose der Gefriertruhe:
  eine Nachricht senden.
- Ein Zigbee-Taster: **Nexa-Gerät umschalten** für die Wohnzimmerlampe.

## Fehlerbehebung

- **Nicht in Entdecken gefunden**: Prüfe, ob das Gerät im selben Netz wie
  Gladys ist, und gib dann seine IP-Adresse in den Einstellungen ein.
- **„Das Gerät verweigert die lokale Steuerung“**: Schalte „erhöhte lokale
  Sicherheit“ für dieses Gerät in der Nexa-Home-App aus.
- **„Antwortet nicht“**: Das Gerät ist ausgesteckt, außer WLAN-Reichweite oder
  hat eine neue IP-Adresse; die Integration sucht es alle 10 Minuten per mDNS.
  Eine feste Adresse im Router verhindert das.
- **Firmware aktualisieren** im Suchbericht: Aktualisiere das Gerät in der
  Nexa-Home-App.
- Protokolle: Setze `LOG_LEVEL=debug` für die Integration, um jede Nachricht
  zu sehen.

## Grenzen

- Nur lokales Netz: Die Nexa-Cloud wird nie benutzt.
- Keine Leistungs- oder Energiewerte: Die Geräte messen sie nicht.
- Zeitpläne, 433-MHz-Fernbedienungen und die übrigen Einstellungen bleiben in
  der Nexa-Home-App.
- Geräte mit „erhöhter lokaler Sicherheit“ werden nicht unterstützt.
- Ohne die Hardware entwickelt (siehe oben).

Nexa und System Nexa 2 sind Marken von Nexa Trading AB. Diese Integration ist
nicht mit Nexa verbunden und wird nicht von Nexa unterstützt.
API-Dokumentation: https://docs.systemnexa2.se/api/
