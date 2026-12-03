import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_FEATURE_UNITS } from '@gladysassistant/integration-sdk';
import { accountPlatformId, currencyUnit, maskIban, pickBalances } from '../src/balances.js';

const balance = (balanceType, amount, currency = 'EUR') => ({
  balanceType,
  balanceAmount: { amount, currency },
});

test('the booked and the available balances are picked by type', () => {
  const picked = pickBalances({
    balances: [
      balance('interimAvailable', '980.10'),
      balance('closingBooked', '1000.00'),
      balance('expected', '990.00'),
    ],
  });
  assert.deepEqual(picked, {
    balance: 1000,
    available: 980.1,
    currency: 'EUR',
    reference_date: null,
  });
});

test('a bank returning a single balance type fills both values', () => {
  const picked = pickBalances({ balances: [balance('expected', '-42.5', 'gbp')] });
  assert.equal(picked.balance, -42.5);
  assert.equal(picked.available, -42.5);
  assert.equal(picked.currency, 'GBP');
});

test('an answer without a usable balance gives null', () => {
  assert.equal(pickBalances({ balances: [] }), null);
  assert.equal(pickBalances(null), null);
  assert.equal(pickBalances({ balances: [balance('expected', 'n/a')] }), null);
});

test('the currencies Gladys knows get their unit, the others none', () => {
  assert.equal(currencyUnit('EUR'), DEVICE_FEATURE_UNITS.EURO);
  assert.equal(currencyUnit('usd'), DEVICE_FEATURE_UNITS.DOLLAR);
  assert.equal(currencyUnit('GBP'), DEVICE_FEATURE_UNITS.POUND_STERLING);
  assert.equal(currencyUnit('SEK'), undefined);
  assert.equal(currencyUnit(undefined), undefined);
});

test('the account platform id is stable, and never reveals the IBAN', () => {
  const iban = 'FR76 3000 1007 9412 3456 7890 185';
  const id = accountPlatformId({ id: 'a', iban });
  assert.equal(id, accountPlatformId({ id: 'b', iban: iban.replace(/ /g, '').toLowerCase() }));
  assert.doesNotMatch(id, /3000|7890/);
  assert.equal(accountPlatformId({ id: 'ABC-1' }), 'account-abc-1', 'no IBAN: the account id');
});

test('the IBAN is masked for display', () => {
  assert.equal(maskIban('FR7630001007941234567890185'), 'FR76 •••• 0185');
  assert.equal(maskIban(''), '');
});
