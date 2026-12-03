// -----------------------------------------------------------------------------
// Device registry.
//
// This integration has a single device type, the bank account (see
// ./bankAccount.js); the list of devices follows the bank links the user
// made, held by the BankService (src/bank.js).
// -----------------------------------------------------------------------------

import { buildAccountDevice } from './bankAccount.js';

/**
 * Discovery payload for Gladys: one device per linked bank account.
 * @param {object} gladys
 * @param {import('../bank.js').BankService} bank
 */
export function buildDiscoveredDevices(gladys, bank) {
  return bank
    .accounts()
    .map((account) =>
      buildAccountDevice(gladys, account, bank.balances[account.platform_id]?.currency),
    );
}
