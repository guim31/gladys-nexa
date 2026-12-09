# System Nexa 2 fixtures

- `info.json` (`GET /info`, and the `value` of the `information` WebSocket
  message) and `settings.json` (`GET /settings`): the payloads of the
  [python-sn2](https://github.com/konsulten/python-sn2) test suite (MIT,
  © konsulten), used by Home Assistant's `systemnexa2` integration. The fake
  device changes `lcu`, `hwm`, `n` and `nswv` per model.
- The `/state` answers (`{ "state": 0.5 }`) and the WebSocket messages
  (`{"type":"login","value":""}`, `{"type":"state","value":"0.5"}`) follow
  the official documentation, https://docs.systemnexa2.se/api/.
