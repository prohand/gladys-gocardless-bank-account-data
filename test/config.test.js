import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  normalizeConfig,
  readStoredState,
  serializeStoredState,
} from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig trims the secrets and upper-cases the bank id', () => {
  const config = normalizeConfig({
    secret_id: ' id ',
    secret_key: 'key\n',
    institution_id: ' sandboxfinance_sfin0000 ',
  });
  assert.equal(config.secret_id, 'id');
  assert.equal(config.secret_key, 'key');
  assert.equal(config.institution_id, 'SANDBOXFINANCE_SFIN0000');
});

test('normalizeConfig coerces and bounds the numbers coming from a form', () => {
  assert.equal(normalizeConfig({ refresh_hours: '12' }).refresh_hours, 12);
  assert.equal(normalizeConfig({ refresh_hours: 1 }).refresh_hours, 6, 'the bank quota');
  assert.equal(normalizeConfig({ refresh_hours: 100 }).refresh_hours, 24);
  assert.equal(normalizeConfig({ access_days: '180' }).access_days, 180);
  assert.equal(normalizeConfig({ access_days: 'abc' }).access_days, DEFAULT_CONFIG.access_days);
});

test('the stored state round-trips through the config', () => {
  const state = { links: [{ id: 'req-1', accounts: [] }], balances: { a: { balance: 1 } } };
  assert.deepEqual(readStoredState(serializeStoredState(state)), state);
});

test('a missing or damaged stored state reads as empty', () => {
  assert.deepEqual(readStoredState({}), { links: [], balances: {} });
  assert.deepEqual(readStoredState({ bank_links: '{oops', balances: '[]' }), {
    links: [],
    balances: {},
  });
});
