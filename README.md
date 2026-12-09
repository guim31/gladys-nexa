# System Nexa 2 for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that controls the Nexa Wi-Fi plugs, in-wall receivers and dimmers of the
**System Nexa 2** range through their local API: no Nexa account, no cloud,
states pushed live over a WebSocket.

> **Developed without the hardware: feedback welcome.** Built from Nexa's
> official API documentation and tested against a simulated device; please
> report how it works with yours in the
> [issues](https://github.com/guim31/gladys-nexa/issues).

## Features

- **Discovery** of the devices over mDNS (`_systemnexa2._tcp`, relayed by the
  Gladys core), or by IP address.
- **Plugs and in-wall receivers** (WPR-01, WPO-01, WBR-01): an on/off switch.
- **Dimmers** (WPD-01, WBD-01): a light with on/off and brightness (0-100 %);
  turning it on brings back the last level.
- **Wi-Fi signal** (dBm) of every device.
- **Live states**: one WebSocket per added device; a press on the device, a
  433 MHz remote or the Nexa app reach Gladys within a second. HTTP readings
  take over while the connection is down.
- **Reachability**: a local/unreachable badge per device, and two scene
  triggers, _A Nexa device stops answering_ and _A Nexa device answers again_.
- **Scene actions**: toggle a device, lock its button, turn its status light
  on or off.
- **Dashboard widget**: every device and its state, with an _All off_ button.
- Every text in English, French, German and Spanish.

None of the System Nexa 2 models measures power or energy: there are no such
features.

## Requirements

- Gladys 5.1 or later.
- System Nexa 2 devices set up with the Nexa Home app, firmware 0.9.5 or
  later, on the same network as Gladys, "enhanced local security" off (the
  default).

## Installation

In Gladys: **Integrations → Install from GitHub**, with
`https://github.com/guim31/gladys-nexa`. Then open the **Discovery** tab and
add your devices. Full guide: [English](docs/en.md), [français](docs/fr.md),
[Deutsch](docs/de.md), [español](docs/es.md).

## How it works

| Endpoint (port 3000)   | Use                                             |
| ---------------------- | ----------------------------------------------- |
| `GET /info`            | identity (`lcu`), model, name, firmware, Wi-Fi  |
| `GET /state`           | the output: 0/1, or 0.0-1.0 for a dimmer        |
| `GET /state?v=<value>` | commands; answers the new state                 |
| `GET/POST /settings`   | button lock and status light (scene actions)    |
| `WS /live`             | live state, after `{"type":"login","value":""}` |

The devices are published with `should_poll: false`: the states come from
the WebSocket, and the container's own clock reads a device over HTTP at the
fallback interval while its connection is down, watches the reachability
(90 s without contact) and re-reads the Wi-Fi signal every 30 minutes. A
device that stopped answering is looked for again over mDNS every 10 minutes
(new DHCP address).

## Checked, and what was not

Checked: the test suite drives the integration against the SDK's fake Gladys
and fake devices (`tools/fake-nexa.mjs`, real HTTP and WebSocket servers
answering with the payloads of the python-sn2 test suite and of Nexa's
documentation): discovery, live updates, commands, fallback, power cut and
return, address change, settings, widget, and the conformity of every
published device with the Gladys core. The Docker image was run under the
Gladys sandbox constraints against a fake device in another container.

Not checked: real devices (none at hand), a real Gladys instance, the
behaviour of firmwares older than 1.1 and of devices with enhanced local
security.

## Limitations

- Local network only; the Nexa cloud is never used.
- No power or energy readings (not measured by the devices).
- Schedules, 433 MHz remotes and the other settings stay in the Nexa Home app.
- Devices with enhanced local security on are not supported.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
node tools/fake-nexa.mjs --model WPD-01 --id fake0001 --port 3000   # a fake device
```

See [CLAUDE.md](CLAUDE.md) for the project rules.

## Credits

- Nexa, for the public local API documentation:
  https://docs.systemnexa2.se/api/
- [python-sn2](https://github.com/konsulten/python-sn2) (MIT, © konsulten)
  and Home Assistant's
  [`systemnexa2`](https://github.com/home-assistant/core/tree/dev/homeassistant/components/systemnexa2)
  integration (Apache 2.0): models, payloads and firmware requirements; the
  test fixtures come from python-sn2's test suite.
- Built from the official
  [JavaScript integration template](https://github.com/GladysAssistant/integration-template-js).

## Disclaimer

Nexa and System Nexa 2 are trademarks of Nexa Trading AB. This project is not
affiliated with or endorsed by Nexa.

## License

[Apache-2.0](LICENSE)
