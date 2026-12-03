import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { ACTIONS } from '../src/actions.js';
import {
  CONFIG,
  createBank,
  createFakeGoCardless,
  createLinkedBank,
} from './helpers/fakeGoCardless.js';

function configuredBank(config = CONFIG) {
  const gocardless = createFakeGoCardless();
  const bank = createBank(createFakeGladys(), gocardless);
  bank.load(config);
  return { bank, gocardless };
}

test('find_bank lists the matching banks with their id', async () => {
  const { bank } = configuredBank();
  const message = await ACTIONS.find_bank(bank, { fields: { country: 'FR', search: 'credit' } });
  assert.match(message.en, /Crédit Agricole → CREDIT_AGRICOLE_AGRIFRPP/);
  assert.doesNotMatch(message.en, /Sandbox/);
  for (const language of ['fr', 'de', 'es']) {
    assert.match(message[language], /CREDIT_AGRICOLE_AGRIFRPP/);
  }
});

test('find_bank without a search lists the whole country', async () => {
  const { bank } = configuredBank();
  const message = await ACTIONS.find_bank(bank, { fields: { country: 'FR' } });
  assert.match(message.en, /Sandbox Finance/);
  assert.match(message.en, /Crédit Agricole/);
});

test('find_bank says when nothing matches', async () => {
  const { bank } = configuredBank();
  const message = await ACTIONS.find_bank(bank, { fields: { country: 'DE' } });
  assert.match(message.en, /No bank found in DE/);
});

test('find_bank asks for the secrets first', async () => {
  const { bank, gocardless } = configuredBank({});
  const message = await ACTIONS.find_bank(bank, { fields: { country: 'FR' } });
  assert.match(message.en, /secret ID/);
  assert.equal(gocardless.calls.length, 0);
});

test('find_bank refuses a country GoCardless does not cover', async () => {
  const { bank } = configuredBank();
  await assert.rejects(ACTIONS.find_bank(bank, { fields: { country: 'US' } }), /Unsupported/);
});

test('test_connection reports the links, or what is wrong', async () => {
  const gladys = createFakeGladys();
  const bank = await createLinkedBank(gladys, createFakeGoCardless());
  const ok = await ACTIONS.test_connection(bank, { fields: {} });
  assert.match(ok.en, /1 bank\(s\) connected, 2 account\(s\)/);
  assert.equal(gladys.fake.connectionStatus.connected, true);

  const { bank: wrong } = configuredBank({ ...CONFIG, secret_key: 'nope' });
  assert.match((await ACTIONS.test_connection(wrong, { fields: {} })).en, /refused/);
});

test('unlink_banks removes the links', async () => {
  const bank = await createLinkedBank(createFakeGladys(), createFakeGoCardless());
  const message = await ACTIONS.unlink_banks(bank, { fields: {} });
  assert.match(message.en, /1 bank connection/);
  assert.equal(bank.links.length, 0);
});
