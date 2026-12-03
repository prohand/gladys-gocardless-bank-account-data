// -----------------------------------------------------------------------------
// Device type: BANK ACCOUNT
// One Gladys device per bank account reached through GoCardless, with two
// read-only features: the booked balance and the available balance.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { currencyUnit } from '../balances.js';

export const DEVICE_TYPE = 'account';

// Feature keys: forever, Gladys keys the history on them.
export const FEATURE = {
  BALANCE: 'balance',
  AVAILABLE: 'available',
};

// A balance has no physical range: a wide one Gladys can store.
const BALANCE_RANGE = { min: -1_000_000_000, max: 1_000_000_000 };

/** External ids of an account (`platform_id`: see accountPlatformId). */
export function accountIds(gladys, account) {
  return gladys.externalIds(DEVICE_TYPE, account.platform_id);
}

/** Device name: the bank, the account name and the masked IBAN. */
export function accountLabel(account) {
  const parts = [account.institution_name || account.institution_id];
  if (account.name) {
    parts.push(account.name);
  }
  const label = parts.filter(Boolean).join(' – ');
  return account.iban_masked ? `${label} (${account.iban_masked})` : label;
}

function balanceFeature(ids, key, name, unit) {
  return {
    name,
    external_id: ids.feature(key),
    category: DEVICE_FEATURE_CATEGORIES.CURRENCY,
    type: DEVICE_FEATURE_TYPES.CURRENCY.DECIMAL,
    ...(unit ? { unit } : {}),
    ...BALANCE_RANGE,
    read_only: true,
    has_feedback: false,
    keep_history: true,
  };
}

/**
 * Discovery payload of an account.
 * @param {object} gladys
 * @param {object} account account record (see BankService.accounts())
 * @param {string} [currency] currency of the last balance read, if any
 */
export function buildAccountDevice(gladys, account, currency) {
  const ids = accountIds(gladys, account);
  const unit = currencyUnit(currency);
  return {
    name: accountLabel(account),
    external_id: ids.device,
    // Gladys calls onPoll once a minute; the balances are read at the
    // interval of the config (6 hours by default), the other polls are
    // skipped (BankService.pollDevice): the banks allow ~4 reads per day.
    should_poll: true,
    poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
    features: [
      balanceFeature(ids, FEATURE.BALANCE, 'Balance', unit),
      balanceFeature(ids, FEATURE.AVAILABLE, 'Available balance', unit),
    ],
  };
}
