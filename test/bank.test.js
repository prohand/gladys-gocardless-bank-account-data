import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  BALANCE_CHANGED_TRIGGER,
  LINK_EXPIRED_TRIGGER,
  LINK_EXPIRING_TRIGGER,
  REDIRECT_URL,
} from '../src/bank.js';
import { accountIds } from '../src/devices/bankAccount.js';
import { readStoredState } from '../src/config.js';
import {
  CONFIG,
  accessExpired,
  balanceResponse,
  createBank,
  createFakeGoCardless,
  createLinkedBank,
  rateLimited,
} from './helpers/fakeGoCardless.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function clock(start = '2026-12-03T12:00:00Z') {
  const state = { now: Date.parse(start) };
  return { now: () => state.now, tick: (ms) => (state.now += ms) };
}

test('"Connect my bank" creates an agreement and a requisition, and returns the bank URL', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = createBank(gladys, gocardless);
  bank.load({ ...CONFIG, access_days: 180 });
  try {
    const url = await bank.startLink();
    assert.match(url, /^https:\/\/ob\.gocardless\.com\/psd2\/start\//);
    const [requisition] = gocardless.requisitions.values();
    assert.equal(requisition.redirect, REDIRECT_URL);
    assert.equal(requisition.institution_id, 'SANDBOXFINANCE_SFIN0000');
    // Capped to what the bank allows (90 days for the sandbox).
    assert.equal(gocardless.agreements.get(requisition.agreement).access_valid_for_days, 90);
    assert.equal(bank.links[0].status, 'pending');
    assert.equal(gladys.fake.connectionStatus.connected, false, 'waiting for the approval');
    // The pending link survives a restart.
    assert.equal(readStoredState(gladys.fake.config).links[0].id, requisition.id);
  } finally {
    bank.stop();
  }
});

test('"Connect my bank" explains what is missing', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = createBank(gladys, gocardless);
  bank.load({ ...CONFIG, institution_id: '' });
  await assert.rejects(bank.startLink(), /Find my bank/);
  bank.load({});
  await assert.rejects(bank.startLink(), /secret ID/);
});

test('an approved link publishes its accounts, reads their balances and goes connected', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = createBank(gladys, gocardless);
  let accountsChanged = 0;
  bank.onAccountsChanged = async () => {
    accountsChanged += 1;
  };
  bank.load(CONFIG);
  await bank.startLink();
  bank.stop();
  const [link] = bank.links;

  assert.equal(await bank.checkPending(link), false, 'still on the bank side');
  gocardless.approve(link.id);
  assert.equal(await bank.checkPending(link), true);

  assert.equal(link.status, 'linked');
  // Accepted on 2026-12-01 at 10:00, valid 90 days.
  assert.equal(link.expires_at, '2027-03-01T10:00:00.000Z');
  assert.equal(bank.accounts().length, 2);
  assert.ok(accountsChanged > 0, 'the devices are re-published');
  assert.equal(gladys.fake.connectionStatus.connected, true);
  const [first] = bank.accounts();
  const ids = accountIds(gladys, first);
  assert.equal(gladys.fake.lastState(ids.feature('balance')), 1234.56);
  assert.equal(gladys.fake.lastState(ids.feature('available')), 1284.56);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'a first read is no change');
});

test('a refused link is dropped and the user is told', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = createBank(gladys, gocardless);
  bank.load(CONFIG);
  await bank.startLink();
  bank.stop();
  const [link] = bank.links;
  gocardless.requisitions.get(link.id).status = 'RJ';
  assert.equal(await bank.checkPending(link), true);
  assert.equal(bank.links.length, 0);
  assert.equal(gocardless.requisitions.size, 0, 'deleted at GoCardless');
  assert.match(gladys.fake.connectionStatus.message.en, /not approved/);
});

test('a link left pending for a day is abandoned', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const time = clock();
  const bank = createBank(gladys, gocardless, time);
  bank.load(CONFIG);
  await bank.startLink();
  bank.stop();
  time.tick(DAY + 1);
  assert.equal(await bank.checkPending(bank.links[0]), true);
  assert.equal(bank.links.length, 0);
});

test('the watch notices the approval by itself', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = createBank(gladys, gocardless);
  bank.load(CONFIG);
  await bank.startLink();
  try {
    gocardless.approve(bank.links[0].id);
    t.mock.timers.tick(10_000);
    for (let i = 0; i < 50 && bank.links[0].status !== 'linked'; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.equal(bank.links[0].status, 'linked');
  } finally {
    bank.stop();
  }
});

test('the poll reads an account at the configured interval and fires balance_changed', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const time = clock();
  const bank = await createLinkedBank(gladys, gocardless, time);
  const [account] = bank.accounts();
  const device = { external_id: accountIds(gladys, account).device };

  assert.equal(await bank.pollDevice(device), false, 'read at the link, not due yet');
  time.tick(5 * HOUR);
  assert.equal(await bank.pollDevice(device), false, 'not due before 6 hours');

  gocardless.balances['acc-1'] = balanceResponse(1200.06);
  time.tick(HOUR);
  assert.equal(await bank.pollDevice(device), true, 'due after 6 hours');
  assert.equal(gladys.fake.sceneEvents.length, 1);
  const [event] = gladys.fake.sceneEvents;
  assert.equal(event.key, BALANCE_CHANGED_TRIGGER);
  assert.deepEqual(event.data, {
    device: device.external_id,
    direction: 'decrease',
    account: 'Sandbox Finance – Compte courant (FR76 •••• 0185)',
    balance: 1200.06,
    previous_balance: 1234.56,
    change: -34.5,
    currency: 'EUR',
  });

  time.tick(6 * HOUR);
  assert.equal(await bank.pollDevice(device), true);
  assert.equal(gladys.fake.sceneEvents.length, 1, 'an unchanged balance fires nothing');
});

test('the poll ignores a device that is not a known account', async () => {
  const gladys = createFakeGladys();
  const bank = await createLinkedBank(gladys, createFakeGoCardless());
  assert.equal(await bank.pollDevice({ external_id: 'ext:test-integration:other' }), false);
});

test('the bank quota postpones the reads instead of hammering the bank', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const time = clock();
  const bank = await createLinkedBank(gladys, gocardless, time);
  const [account] = bank.accounts();
  const device = { external_id: accountIds(gladys, account).device };
  gocardless.balanceErrors['acc-1'] = rateLimited;

  time.tick(6 * HOUR);
  assert.equal(await bank.pollDevice(device), false);
  const calls = gocardless.calls.length;
  time.tick(30 * 60 * 1000);
  assert.equal(await bank.pollDevice(device), false, 'waits for the reset given by the bank');
  assert.equal(gocardless.calls.length, calls, 'no call while waiting');

  delete gocardless.balanceErrors['acc-1'];
  time.tick(31 * 60 * 1000);
  assert.equal(await bank.pollDevice(device), true, 'read again after the reset');
});

test('an expired access marks the link expired and fires bank_link_expired', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const time = clock();
  const bank = await createLinkedBank(gladys, gocardless, time);
  const [account] = bank.accounts();
  gocardless.balanceErrors['acc-1'] = accessExpired;
  time.tick(6 * HOUR);
  assert.equal(await bank.pollDevice({ external_id: accountIds(gladys, account).device }), false);
  assert.equal(bank.links[0].status, 'expired');
  assert.deepEqual(gladys.fake.sceneEvents.at(-1), {
    key: LINK_EXPIRED_TRIGGER,
    data: { bank: 'Sandbox Finance' },
  });
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /Sandbox Finance expired/);
  assert.equal(bank.accounts().length, 2, 'the accounts stay, their devices too');
});

test('the expiring trigger fires 7 days and 1 day before, then the expired one', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const time = clock();
  const bank = await createLinkedBank(gladys, gocardless, time);
  const expiresAt = Date.parse(bank.links[0].expires_at);

  await bank.checkLinks();
  assert.equal(gladys.fake.sceneEvents.length, 0, 'far from the expiry');

  time.tick(expiresAt - 6.5 * DAY - time.now());
  await bank.checkLinks();
  await bank.checkLinks();
  assert.equal(gladys.fake.sceneEvents.length, 1, 'once per stage');
  assert.deepEqual(gladys.fake.sceneEvents[0], {
    key: LINK_EXPIRING_TRIGGER,
    data: {
      stage: '7_days',
      bank: 'Sandbox Finance',
      days_left: 7,
      expires_at: bank.links[0].expires_at,
    },
  });

  time.tick(6 * DAY);
  await bank.checkLinks();
  assert.equal(gladys.fake.sceneEvents.at(-1).data.stage, '1_day');

  time.tick(DAY);
  await bank.checkLinks();
  assert.equal(gladys.fake.sceneEvents.at(-1).key, LINK_EXPIRED_TRIGGER);
  assert.equal(bank.links[0].status, 'expired');
  assert.equal(gladys.fake.sceneEvents.length, 3);
});

test('a renewal replaces the old link and keeps the same devices', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = await createLinkedBank(gladys, gocardless);
  const before = bank.accounts().map((a) => accountIds(gladys, a).device);
  await bank.expireLink(bank.links[0]);

  await bank.startLink();
  bank.stop();
  const renewal = bank.links.find((link) => link.status === 'pending');
  // GoCardless gives new account ids to a new link; the IBANs stay.
  gocardless.approve(renewal.id, ['acc-1', 'acc-2']);
  await bank.checkPending(renewal);

  assert.equal(bank.links.length, 1, 'the expired link is replaced');
  assert.deepEqual(
    bank.accounts().map((a) => accountIds(gladys, a).device),
    before,
  );
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('the links and balances survive a restart, without a call to the bank', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = await createLinkedBank(gladys, gocardless);
  await bank.persisting;

  const restarted = createBank(gladys, gocardless);
  restarted.load(gladys.fake.config);
  assert.deepEqual(restarted.accounts(), bank.accounts());
  const calls = gocardless.calls.length;
  const [account] = restarted.accounts();
  assert.equal(
    await restarted.pollDevice({ external_id: accountIds(gladys, account).device }),
    false,
    'read less than 6 hours ago',
  );
  assert.equal(await restarted.publishCachedStates(), 4);
  assert.equal(gocardless.calls.length, calls);
});

test('a device created later gets its cached balances right away', async () => {
  const gladys = createFakeGladys();
  const bank = await createLinkedBank(gladys, createFakeGoCardless());
  const [account] = bank.accounts();
  const ids = accountIds(gladys, account);
  gladys.forgetPublishedStates();
  assert.equal(await bank.publishCachedStates(ids.device), 2);
});

test('a manual refresh skips the accounts read recently and fires no event', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const time = clock();
  const bank = await createLinkedBank(gladys, gocardless, time);
  assert.deepEqual(await bank.refreshNow(), { refreshed: 0, skipped: 2, failed: 0 });

  gocardless.balances['acc-1'] = balanceResponse(10);
  time.tick(HOUR);
  assert.deepEqual(await bank.refreshNow(), { refreshed: 2, skipped: 0, failed: 0 });
  assert.equal(gladys.fake.sceneEvents.length, 0, 'an action never fires a trigger');
  const [account] = bank.accounts();
  assert.equal(bank.balances[account.platform_id].balance, 10);
});

test('unlinking removes every link, here and at GoCardless', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = await createLinkedBank(gladys, gocardless);
  assert.equal(await bank.unlinkAll(), 1);
  assert.equal(bank.accounts().length, 0);
  assert.equal(gocardless.requisitions.size, 0);
  assert.equal(gladys.fake.connectionStatus.connected, false);
});

test('the connection status tells what to do next', async () => {
  const gladys = createFakeGladys();
  const gocardless = createFakeGoCardless();
  const bank = createBank(gladys, gocardless);
  bank.load({});
  assert.match((await bank.verifyCredentials())[1].en, /secret ID/);
  bank.load({ ...CONFIG, secret_key: 'wrong' });
  assert.match((await bank.verifyCredentials())[1].en, /refused/);
  bank.load(CONFIG);
  assert.match((await bank.verifyCredentials())[1].en, /No bank connected/);
  for (const message of [(await bank.verifyCredentials())[1]]) {
    assert.ok(message.fr && message.de && message.es, 'four languages');
  }
});
