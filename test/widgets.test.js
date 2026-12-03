import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { BANK_BALANCES_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { createBank, createFakeGoCardless, createLinkedBank } from './helpers/fakeGoCardless.js';

const widget = WIDGETS[BANK_BALANCES_WIDGET];
const DAY = 24 * 60 * 60 * 1000;
const get = (bank, language = 'en') =>
  widget.get(bank, { settings: {}, language, units: 'metric' });

test('the empty state explains how to connect a bank', async () => {
  const bank = createBank(createFakeGladys(), createFakeGoCardless());
  const content = await get(bank);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].type, 'text');
  assert.ok(content.components[0].text.es, 'four languages');
  assert.ok(!content.components.some((c) => c.type === 'button'), 'nothing to refresh');
});

test('the balances, the access state and the refresh button are rendered as sent', async () => {
  const bank = await createLinkedBank(createFakeGladys(), createFakeGoCardless());
  const content = await get(bank, 'fr');
  assert.deepEqual(validateWidgetContent(content), []);
  const tiles = content.components.filter((c) => c.type === 'value');
  assert.deepEqual(
    tiles.map((tile) => [tile.label, tile.value, tile.unit]),
    [
      ['Compte courant', 1234.56, 'EUR'],
      ['Livret A', 5000, 'EUR'],
    ],
  );
  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items[0].label, 'Sandbox Finance');
  assert.match(status.items[0].value.fr, /jour/);
  assert.ok(content.components.some((c) => c.type === 'button' && c.action));
});

test('an expiring then expired access changes color', async () => {
  let now = Date.parse('2026-12-03T12:00:00Z');
  const bank = await createLinkedBank(createFakeGladys(), createFakeGoCardless(), {
    now: () => now,
  });
  now = Date.parse(bank.links[0].expires_at) - 2 * DAY;
  let status = (await get(bank)).components.find((c) => c.type === 'status');
  assert.equal(status.items[0].color, 'warning');
  await bank.expireLink(bank.links[0]);
  const content = await get(bank);
  assert.deepEqual(validateWidgetContent(content), []);
  status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items[0].color, 'danger');
});

test('the refresh button answers a short toast in four languages', async () => {
  const bank = await createLinkedBank(createFakeGladys(), createFakeGoCardless());
  const button = (await get(bank)).components.find((c) => c.type === 'button');
  const toast = await widget.action(bank, {
    actionKey: button.action.key,
    params: button.action.params ?? {},
    settings: {},
  });
  for (const language of ['en', 'fr', 'de', 'es']) {
    assert.ok(toast[language].length <= 200, `${language} toast under 200 characters`);
  }
  assert.match(toast.en, /2 skipped/, 'read at the link, less than 30 minutes ago');
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const bank = createBank(createFakeGladys(), createFakeGoCardless());
  await assert.rejects(
    widget.action(bank, { actionKey: 'unknown', params: {}, settings: {} }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const gladys = createFakeGladys();
  refreshWidgets(gladys);
  assert.deepEqual(gladys.fake.widgetRefreshes, Object.keys(WIDGETS));
});
