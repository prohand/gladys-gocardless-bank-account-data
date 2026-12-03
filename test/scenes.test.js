import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { accountIds } from '../src/devices/bankAccount.js';
import {
  accessExpired,
  balanceResponse,
  createFakeGoCardless,
  createLinkedBank,
} from './helpers/fakeGoCardless.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);
const DAY = 24 * 60 * 60 * 1000;

function clock() {
  const state = { now: Date.parse('2026-12-03T12:00:00Z') };
  return { now: () => state.now, tick: (ms) => (state.now += ms) };
}

// Run the integration long enough to fire every trigger once.
async function fireEveryTrigger() {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const time = clock();
  const bank = await createLinkedBank(gladys, gocardless, time);
  const [account] = bank.accounts();
  gocardless.balances['acc-1'] = balanceResponse(2000);
  time.tick(DAY);
  await bank.pollDevice({ external_id: accountIds(gladys, account).device });
  time.tick(Date.parse(bank.links[0].expires_at) - 3 * DAY - time.now());
  await bank.checkLinks();
  gocardless.balanceErrors['acc-1'] = accessExpired;
  time.tick(DAY);
  await bank.pollDevice({ external_id: accountIds(gladys, account).device });
  return gladys.fake.sceneEvents;
}

test('every declared trigger is fired, with data the core keeps', async () => {
  const events = await fireEveryTrigger();
  assert.deepEqual(
    [...new Set(events.map((event) => event.key))].sort(),
    keysOf(manifest.scene_triggers).sort(),
  );
  for (const { key, data } of events) {
    const trigger = declarationOf('scene_triggers', key);
    // The core keeps the `fields` keys (filters) and the `variables` keys:
    // any other key would be silently dropped.
    const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
    for (const [name, value] of Object.entries(data)) {
      assert.ok(declared.includes(name), `${key}: data.${name} is not declared`);
      assert.ok(value === null || typeof value !== 'object', `${key}: data.${name} is flat`);
    }
    for (const field of trigger.fields ?? []) {
      if (field.options) {
        assert.ok(
          field.options.some((option) => option.value === data[field.key]),
          `${key}: data.${field.key} "${data[field.key]}" is one of the filter options`,
        );
      }
      if (field.source === 'devices') {
        assert.match(
          data[field.key],
          /^ext:test-integration:account:/,
          `${key}: data.${field.key} is a device external id`,
        );
      }
    }
  }
});

test('refresh_balances returns the declared outputs, and fires no trigger', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const time = clock();
  const bank = await createLinkedBank(gladys, gocardless, time);
  gocardless.balances['acc-1'] = balanceResponse(1);
  time.tick(DAY);
  const [account] = bank.accounts();
  const outputs = await SCENE_ACTIONS.refresh_balances(bank, {
    fields: { device: accountIds(gladys, account).device },
  });
  assert.deepEqual(outputs, { refreshed: 1, skipped: 0, failed: 0 });
  assert.deepEqual(
    Object.keys(outputs).sort(),
    keysOf(declarationOf('scene_actions', 'refresh_balances').outputs).sort(),
  );
  assert.equal(gladys.fake.sceneEvents.length, 0, 'an action never fires a trigger: no loop');
});

test('refresh_balances without a device refreshes every account', async () => {
  const gladys = createFakeGladys();
  const time = clock();
  const bank = await createLinkedBank(gladys, createFakeGoCardless(), time);
  time.tick(DAY);
  const outputs = await SCENE_ACTIONS.refresh_balances(bank, { fields: {} });
  assert.equal(outputs.refreshed, 2);
});

test('get_balance gives the last known balance without calling the bank', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = await createLinkedBank(gladys, gocardless);
  const calls = gocardless.calls.length;
  const [account] = bank.accounts();
  const outputs = await SCENE_ACTIONS.get_balance(bank, {
    fields: { device: accountIds(gladys, account).device },
  });
  assert.deepEqual(outputs, {
    account: 'Sandbox Finance – Compte courant (FR76 •••• 0185)',
    known: true,
    balance: 1234.56,
    available_balance: 1284.56,
    currency: 'EUR',
    updated_at: '2026-12-03T12:00:00.000Z',
  });
  assert.equal(gocardless.calls.length, calls);
  const declared = keysOf(declarationOf('scene_actions', 'get_balance').outputs);
  for (const key of Object.keys(outputs)) {
    assert.ok(declared.includes(key), `output "${key}" is not declared`);
  }
});

test('get_balance fails on an unknown account', async () => {
  const gladys = createFakeGladys();
  const bank = await createLinkedBank(gladys, createFakeGoCardless());
  await assert.rejects(
    SCENE_ACTIONS.get_balance(bank, { fields: { device: 'ext:test-integration:nope' } }),
    /Unknown bank account/,
  );
});
