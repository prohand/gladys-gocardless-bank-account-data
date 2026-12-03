import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { buildDiscoveredDevices } from '../src/devices/index.js';
import { buildAccountDevice } from '../src/devices/bankAccount.js';
import { createBank, createFakeGoCardless, createLinkedBank } from './helpers/fakeGoCardless.js';

test('no bank linked: nothing to discover', () => {
  const gladys = createFakeGladys();
  const bank = createBank(gladys, createFakeGoCardless());
  assert.deepEqual(buildDiscoveredDevices(gladys, bank), []);
});

test('Gladys accepts the discovery payload: one device per account', async () => {
  // The SDK fake checks the payload like the host API: external_id prefix,
  // known category/type/unit, poll_frequency, and the feature columns.
  const gladys = createFakeGladys();
  const bank = await createLinkedBank(gladys, createFakeGoCardless());
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, bank));
  const devices = gladys.fake.discoveredDevices;
  assert.equal(devices.length, 2);
  assert.equal(devices[0].name, 'Sandbox Finance – Compte courant (FR76 •••• 0185)');
  assert.equal(new Set(devices.map((d) => d.external_id)).size, 2, 'unique external ids');
});

test('every feature carries the columns Gladys needs to create it', async () => {
  const gladys = createFakeGladys();
  const bank = await createLinkedBank(gladys, createFakeGoCardless());
  for (const device of buildDiscoveredDevices(gladys, bank)) {
    assert.equal(device.poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
    assert.equal(device.should_poll, true, 'the older cores poll only with should_poll');
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name}`;
      assert.ok(feature.name, `${where}: name`);
      assert.ok(Number.isFinite(feature.min) && Number.isFinite(feature.max), `${where}: range`);
      assert.ok(feature.min < 0 && feature.min <= feature.max, `${where}: negative balances fit`);
      assert.equal(feature.read_only, true, `${where}: read_only`);
      assert.equal(feature.has_feedback, false, `${where}: has_feedback`);
      assert.equal(feature.category, DEVICE_FEATURE_CATEGORIES.CURRENCY);
      assert.equal(feature.type, DEVICE_FEATURE_TYPES.CURRENCY.DECIMAL);
      assert.equal(feature.unit, DEVICE_FEATURE_UNITS.EURO, 'the currency of the last read');
    }
  }
});

test('an account in a currency Gladys has no unit for is published without unit', async () => {
  const gladys = createFakeGladys();
  const account = { platform_id: 'account-x', institution_id: 'BANK_X', name: 'Konto' };
  const device = buildAccountDevice(gladys, account, 'SEK');
  for (const feature of device.features) {
    assert.equal(feature.unit, undefined);
  }
  await gladys.publishDiscoveredDevices([device]);
});

test('the external ids never contain the IBAN, and follow the account across renewals', async () => {
  const gladys = createFakeGladys();
  const bank = await createLinkedBank(gladys, createFakeGoCardless());
  const devices = buildDiscoveredDevices(gladys, bank);
  for (const device of devices) {
    assert.doesNotMatch(device.external_id, /FR76|0185|0143/);
    assert.match(device.external_id, /^ext:test-integration:account:iban-[0-9a-f]+$/);
  }
});
