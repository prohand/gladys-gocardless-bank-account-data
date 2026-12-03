import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GoCardlessClient, GoCardlessError } from '../src/gocardless.js';
import {
  SECRET_ID,
  SECRET_KEY,
  accessExpired,
  createFakeGoCardless,
  rateLimited,
} from './helpers/fakeGoCardless.js';

function client(gocardless, overrides = {}) {
  return new GoCardlessClient({
    secretId: SECRET_ID,
    secretKey: SECRET_KEY,
    fetch: gocardless.fetch,
    ...overrides,
  });
}

test('the access token is requested once, then reused', async () => {
  const gocardless = createFakeGoCardless();
  const api = client(gocardless);
  await api.listInstitutions('FR');
  await api.listInstitutions('FR');
  assert.equal(gocardless.tokensIssued, 1);
});

test('an expired access token is refreshed with the refresh token', async () => {
  const gocardless = createFakeGoCardless();
  let now = 0;
  const api = client(gocardless, { now: () => now });
  await api.listInstitutions('FR');
  now += 86400 * 1000;
  await api.listInstitutions('FR');
  assert.ok(gocardless.calls.some((call) => call.path === '/token/refresh/'));
  assert.equal(gocardless.tokensIssued, 1);
});

test('a token GoCardless refuses is renewed once', async () => {
  const gocardless = createFakeGoCardless();
  const api = client(gocardless);
  await api.listInstitutions('FR');
  api.access = 'revoked';
  const institutions = await api.listInstitutions('FR');
  assert.ok(institutions.length > 0);
  assert.equal(gocardless.tokensIssued, 2);
});

test('wrong secrets end as a 401 GoCardlessError', async () => {
  const gocardless = createFakeGoCardless();
  const api = client(gocardless, { secretKey: 'wrong' });
  await assert.rejects(api.listInstitutions('FR'), (err) => {
    assert.ok(err instanceof GoCardlessError);
    assert.equal(err.status, 401);
    assert.doesNotMatch(err.message, /wrong/, 'the secret never shows in a message');
    return true;
  });
});

test('missing secrets fail before any request', async () => {
  const gocardless = createFakeGoCardless();
  const api = client(gocardless, { secretId: '' });
  assert.equal(api.hasCredentials, false);
  await assert.rejects(api.listInstitutions('FR'), /missing/);
  assert.equal(gocardless.calls.length, 0);
});

test('the bank quota is reported with its reset delay', async () => {
  const gocardless = createFakeGoCardless();
  gocardless.balanceErrors['acc-1'] = rateLimited;
  await assert.rejects(client(gocardless).getBalances('acc-1'), (err) => {
    assert.equal(err.rateLimited, true);
    assert.equal(err.retryAfterSeconds, 3600);
    return true;
  });
});

test('an expired end user agreement is recognized', async () => {
  const gocardless = createFakeGoCardless();
  gocardless.balanceErrors['acc-1'] = accessExpired;
  await assert.rejects(client(gocardless).getBalances('acc-1'), (err) => {
    assert.equal(err.accessExpired, true);
    assert.equal(err.rateLimited, false);
    return true;
  });
  assert.equal(gocardless.tokensIssued, 1, 'no token renewal for an expired access');
});

test('a network failure is a GoCardlessError with status 0', async () => {
  const api = client(createFakeGoCardless(), {
    fetch: async () => {
      throw new Error('getaddrinfo ENOTFOUND');
    },
  });
  await assert.rejects(api.token(), (err) => {
    assert.equal(err.status, 0);
    assert.match(err.message, /unreachable/);
    return true;
  });
});
