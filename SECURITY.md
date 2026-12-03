# Security policy

## Supported versions

Only the latest release of the GoCardless Bank Account Data integration receives security fixes. Update
the integration from Gladys before reporting a problem.

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub: open the [Security tab](https://github.com/prohand/gladys-gocardless-bank-account-data/security)
of this repository, then **Report a vulnerability**.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is published
once users can update.

## Scope

In scope: the code of this repository and the Docker image it publishes.

Out of scope: Gladys Assistant itself (report to
[GladysAssistant/Gladys](https://github.com/GladysAssistant/Gladys/security)) and
the GoCardless Bank Account Data service and the banks this integration talks to
(report to GoCardless).

## What this integration handles

- the GoCardless **secret ID and secret key** typed in the Configuration screen:
  sent only to `bankaccountdata.gocardless.com`, never logged;
- the GoCardless access tokens: kept in memory only;
- the bank links (GoCardless requisition ids) and the last balances read, stored
  in the integration configuration of Gladys. The IBANs are never stored in
  clear: only a masked form (`FR76 •••• 0185`) and a hash.

The integration only reads balances: it cannot initiate a payment.
