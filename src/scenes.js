// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), registered by index.js with
// `gladys.onSceneAction(key, ...)`. `fields` arrive resolved and validated by
// the core; each handler resolves the declared `outputs` (scalars only).
//
// Scene TRIGGERS are fired by the BankService (src/bank.js): balance changed,
// bank access expiring, bank access expired. A refresh asked by a scene never
// fires them: a scene bound to the event would loop through the integration.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { accountLabel } from './devices/bankAccount.js';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  /** Read the balances now (one account, or all of them when empty). */
  async refresh_balances(bank, { fields }) {
    const deviceExternalId = fields.device || undefined;
    logger.info(`Scene action refresh_balances <- ${deviceExternalId ?? 'all accounts'}`);
    return bank.refreshNow({ deviceExternalId });
  },

  /**
   * The last balance known for an account, without any call to the bank:
   * to put the balance in a message the scene sends.
   */
  async get_balance(bank, { fields }) {
    const account = bank.accountByDeviceExternalId(fields.device);
    if (!account) {
      throw new Error(`Unknown bank account: ${fields.device}`);
    }
    const cached = bank.balances[account.platform_id] ?? {};
    // A value never read is left out (a declared output absent is null).
    const outputs = { account: accountLabel(account), known: Number.isFinite(cached.balance) };
    if (outputs.known) {
      outputs.balance = cached.balance;
      outputs.available_balance = Number.isFinite(cached.available)
        ? cached.available
        : cached.balance;
      outputs.currency = cached.currency;
      outputs.updated_at = cached.fetched_at;
    }
    return outputs;
  },
};
