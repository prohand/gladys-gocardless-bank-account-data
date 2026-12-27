# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.2] - 2026-12-27

### Fixed

- Memory growth: the date formatters are now reused instead of being created again for every date, which could fill the memory of the container over time.

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-03

### Added

- First version of the GoCardless Bank Account Data integration, created from the Gladys JavaScript template.
- Balances of European bank accounts through GoCardless Bank Account Data: one device per account, with its balance and its available balance, refreshed every 6 hours by default within the daily quota of the banks.
- Bank connection from the Configuration screen: "Find my bank" action, "Connect my bank" button (approval on the bank website detected by itself), "Test the connection" and "Disconnect all banks" actions. A renewed access keeps the same devices.
- Scene triggers: bank balance changed, bank access expiring (7 days and 1 day before), bank access expired.
- Scene actions: refresh the bank balances, get a bank balance.
- "Bank balances" dashboard widget: balances, days left on each bank access, refresh button.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- SDK `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- Demo devices, Open-Meteo weather example, and their manifest entries, tests and documentation from the template.

[Unreleased]: https://github.com/prohand/gladys-gocardless-bank-account-data/compare/v1.1.2...HEAD
[1.1.2]: https://github.com/prohand/gladys-gocardless-bank-account-data/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/prohand/gladys-gocardless-bank-account-data/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-gocardless-bank-account-data/releases/tag/v1.1.0
