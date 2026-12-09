# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-09

### Added

- System Nexa 2 plugs (WPR-01, WPO-01), in-wall receiver (WBR-01) and
  dimmers (WPD-01, WBD-01) in Gladys, over their local API: no Nexa account,
  no cloud.
- Discovery over mDNS through Gladys, or by IP address.
- Live states over the device WebSocket, with HTTP readings while it is down
  (fallback interval setting).
- On/off, dimmer brightness (back to the last level when turned on), Wi-Fi
  signal.
- A local/unreachable badge per device, and the scene triggers "A Nexa device
  stops answering" and "A Nexa device answers again".
- Scene actions: toggle a device, lock its button, turn its status light on or
  off.
- Dashboard widget "Nexa devices": every device and its state, with an "All
  off" button.
- English, French, German and Spanish texts and documentation.

[Unreleased]: https://github.com/guim31/gladys-nexa/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-nexa/releases/tag/v1.0.0
