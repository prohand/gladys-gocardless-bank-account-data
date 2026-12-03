// -----------------------------------------------------------------------------
// In-memory GoCardless Bank Account Data API, served through a `fetch`
// implementation: the tests never touch the network.
// -----------------------------------------------------------------------------

import { GoCardlessClient } from '../../src/gocardless.js';
import { BankService } from '../../src/bank.js';

export const SECRET_ID = 'secret-id';
export const SECRET_KEY = 'secret-key';

export const INSTITUTIONS = [
  {
    id: 'SANDBOXFINANCE_SFIN0000',
    name: 'Sandbox Finance',
    transaction_total_days: '90',
    max_access_valid_for_days: '90',
    countries: ['FR'],
  },
  {
    id: 'CREDIT_AGRICOLE_AGRIFRPP',
    name: 'Crédit Agricole',
    transaction_total_days: '730',
    max_access_valid_for_days: '180',
    countries: ['FR'],
  },
];

export const ACCOUNTS = {
  'acc-1': { iban: 'FR7630001007941234567890185', name: 'Compte courant', owner_name: 'Jane' },
  'acc-2': { iban: 'FR7630004000031234567890143', name: 'Livret A', owner_name: 'Jane' },
};

export const balanceResponse = (amount, currency = 'EUR') => ({
  balances: [
    {
      balanceAmount: { amount: String(amount), currency },
      balanceType: 'closingBooked',
      referenceDate: '2026-12-02',
    },
    {
      balanceAmount: { amount: String(amount + 50), currency },
      balanceType: 'interimAvailable',
    },
  ],
});

const json = (status, body, headers = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

export function createFakeGoCardless() {
  const fake = {
    calls: [],
    requisitions: new Map(),
    agreements: new Map(),
    balances: { 'acc-1': balanceResponse(1234.56), 'acc-2': balanceResponse(5000) },
    // accountId -> Response factory, to make the balances call fail.
    balanceErrors: {},
    acceptedAt: '2026-12-01T10:00:00Z',
    tokensIssued: 0,
    counter: 0,

    approve(requisitionId, accounts = ['acc-1', 'acc-2']) {
      Object.assign(fake.requisitions.get(requisitionId), { status: 'LN', accounts });
    },

    async fetch(url, init = {}) {
      const { pathname, searchParams } = new URL(url);
      const path = pathname.replace('/api/v2', '');
      const method = init.method ?? 'GET';
      const body = init.body ? JSON.parse(init.body) : undefined;
      fake.calls.push({ method, path });

      if (method === 'POST' && path === '/token/new/') {
        if (body.secret_id !== SECRET_ID || body.secret_key !== SECRET_KEY) {
          return json(401, {
            summary: 'Authentication failed',
            detail: 'No active account found with the given credentials',
            status_code: 401,
          });
        }
        fake.tokensIssued += 1;
        return json(200, {
          access: `access-${fake.tokensIssued}`,
          access_expires: 86400,
          refresh: `refresh-${fake.tokensIssued}`,
          refresh_expires: 2592000,
        });
      }
      if (method === 'POST' && path === '/token/refresh/') {
        return json(200, { access: `access-refreshed`, access_expires: 86400 });
      }
      if (!String(init.headers?.authorization ?? '').startsWith('Bearer access')) {
        return json(401, {
          summary: 'Invalid token',
          detail: 'Token is invalid',
          status_code: 401,
        });
      }
      if (method === 'GET' && path === '/institutions/') {
        const country = searchParams.get('country');
        return json(
          200,
          INSTITUTIONS.filter((i) => i.countries.includes(country)),
        );
      }
      let match = path.match(/^\/institutions\/([^/]+)\/$/);
      if (method === 'GET' && match) {
        const institution = INSTITUTIONS.find((i) => i.id === match[1]);
        return institution
          ? json(200, institution)
          : json(404, { summary: 'Not found', detail: 'Unknown institution', status_code: 404 });
      }
      if (method === 'POST' && path === '/agreements/enduser/') {
        fake.counter += 1;
        const agreement = { id: `agr-${fake.counter}`, ...body, accepted: null };
        fake.agreements.set(agreement.id, agreement);
        return json(201, agreement);
      }
      match = path.match(/^\/agreements\/enduser\/([^/]+)\/$/);
      if (method === 'GET' && match) {
        const agreement = fake.agreements.get(match[1]);
        return json(200, { ...agreement, accepted: fake.acceptedAt });
      }
      if (method === 'POST' && path === '/requisitions/') {
        fake.counter += 1;
        const requisition = {
          id: `req-${fake.counter}`,
          status: 'CR',
          accounts: [],
          link: `https://ob.gocardless.com/psd2/start/req-${fake.counter}/${body.institution_id}`,
          ...body,
        };
        fake.requisitions.set(requisition.id, requisition);
        return json(201, requisition);
      }
      match = path.match(/^\/requisitions\/([^/]+)\/$/);
      if (match) {
        const requisition = fake.requisitions.get(match[1]);
        if (!requisition) {
          return json(404, { summary: 'Not found', detail: 'Not found.', status_code: 404 });
        }
        if (method === 'DELETE') {
          fake.requisitions.delete(match[1]);
          return json(200, { summary: 'Requisition deleted', detail: 'deleted' });
        }
        return json(200, requisition);
      }
      match = path.match(/^\/accounts\/([^/]+)\/(balances\/)?$/);
      if (method === 'GET' && match) {
        const [, accountId, balances] = match;
        if (!balances) {
          return json(200, { id: accountId, status: 'READY', ...ACCOUNTS[accountId] });
        }
        if (fake.balanceErrors[accountId]) {
          return fake.balanceErrors[accountId]();
        }
        return json(200, fake.balances[accountId]);
      }
      return json(404, { summary: 'Not found', detail: `${method} ${path}`, status_code: 404 });
    },
  };
  fake.fetch = fake.fetch.bind(fake);
  return fake;
}

export const rateLimited = () =>
  json(
    429,
    {
      summary: 'Rate limit exceeded',
      detail: 'The rate limit for this resource is 4/day. Please try again in 3600 seconds',
      status_code: 429,
    },
    { HTTP_X_RATELIMIT_ACCOUNT_SUCCESS_RESET: '3600' },
  );

export const accessExpired = () =>
  json(401, {
    summary: 'End User Agreement (EUA) 123 has expired',
    detail: 'EUA was valid for 90 days and it expired at 2026-12-01. The end user must reconnect.',
    type: 'AccessExpiredError',
    status_code: 401,
  });

/** A BankService wired to a fake Gladys and to the fake GoCardless. */
export function createBank(
  gladys,
  gocardless,
  { now = () => Date.parse('2026-12-03T12:00:00Z') } = {},
) {
  const bank = new BankService({
    gladys,
    now,
    createClient: (config) =>
      new GoCardlessClient({
        secretId: config.secret_id,
        secretKey: config.secret_key,
        fetch: gocardless.fetch,
        now,
      }),
  });
  return bank;
}

export const CONFIG = {
  secret_id: SECRET_ID,
  secret_key: SECRET_KEY,
  institution_id: 'SANDBOXFINANCE_SFIN0000',
};

/** A bank with one approved link (acc-1, acc-2) to Sandbox Finance. */
export async function createLinkedBank(gladys, gocardless, options) {
  const bank = createBank(gladys, gocardless, options);
  bank.load(CONFIG);
  await bank.startLink();
  bank.stop();
  const [link] = bank.links;
  gocardless.approve(link.id);
  await bank.checkPending(link);
  return bank;
}
