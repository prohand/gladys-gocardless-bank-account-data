# GoCardless Bank Account Data

European bank balances in Gladys through the free open banking service
[GoCardless Bank Account Data](https://bankaccountdata.gocardless.com/) (formerly
Nordigen): one device per bank account, with its balance and its available
balance, scene triggers (balance changed, bank access expiring or expired), scene
actions and a dashboard widget.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

## Install

From Gladys: **Integrations** → external integrations store → **GoCardless Bank Account Data** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-gocardless-bank-account-data · Open in a codespace: https://codespaces.new/prohand/gladys-gocardless-bank-account-data

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-gocardless-bank-account-data:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
