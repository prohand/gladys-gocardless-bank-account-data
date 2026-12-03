// -----------------------------------------------------------------------------
// BankService: the state of the integration and everything that talks to
// GoCardless on its behalf.
//
//   - the bank links (one GoCardless requisition per bank, created when the
//     user clicks "Connect my bank", approved on the bank website, then valid
//     for `access_days`);
//   - the accounts of every link, published as Gladys devices;
//   - the balances, read at the configured interval within the small daily
//     quota of the banks (about 4 reads per account), cached and persisted;
//   - the scene triggers: balance changed, bank access expiring / expired.
//
// The links and the cached balances are stored with `gladys.setConfig` under
// keys outside the config_schema (see src/config.js): the container rootfs is
// read-only, and the config survives a reinstall of the container.
// -----------------------------------------------------------------------------

import { randomUUID } from 'node:crypto';
import { createLogger } from '@gladysassistant/integration-sdk';
import { GoCardlessClient, GoCardlessError } from './gocardless.js';
import { accountPlatformId, maskIban, pickBalances } from './balances.js';
import { normalizeConfig, readStoredState, serializeStoredState } from './config.js';
import { accountIds, accountLabel, FEATURE } from './devices/bankAccount.js';
import { MESSAGES } from './messages.js';

const logger = createLogger({ name: 'bank' });

// Scene trigger keys, as declared in the manifest `scene_triggers`. Forever.
export const BALANCE_CHANGED_TRIGGER = 'balance_changed';
export const LINK_EXPIRING_TRIGGER = 'bank_link_expiring';
export const LINK_EXPIRED_TRIGGER = 'bank_link_expired';
export const SCENE_TRIGGER_KEYS = [
  BALANCE_CHANGED_TRIGGER,
  LINK_EXPIRING_TRIGGER,
  LINK_EXPIRED_TRIGGER,
];

// Key of the `account_link` field of the manifest config_schema ("Connect my
// bank"): Gladys calls onOAuthAuthorizeUrl with it.
export const BANK_LINK_FIELD = 'bank_link';

// The `stage` filter of the expiring trigger: one event at each step.
export const EXPIRING_STAGES = [
  { key: '7_days', days: 7 },
  { key: '1_day', days: 1 },
];

// GoCardless needs a redirect URL for the bank website to send the user back
// to; Gladys has no public URL to offer (the `account_link` field of the SDK
// is made for these providers): the user lands on the Gladys website, closes
// the tab, and the integration notices the approval by itself.
export const REDIRECT_URL = 'https://gladysassistant.com/';

// Requisition statuses (GoCardless StatusEnum).
const STATUS_LINKED = 'LN';
const STATUS_FAILED = ['RJ', 'EX', 'ER', 'SU'];

const DAY_MS = 24 * 60 * 60 * 1000;
const WATCH_INTERVAL_MS = 10_000;
const WATCH_TIMEOUT_MS = 30 * 60 * 1000;
const PENDING_MAX_AGE_MS = DAY_MS;
// A manual refresh (scene action, widget button) never reads an account read
// less than this ago: a scene looping on it would burn the bank quota.
export const MANUAL_REFRESH_MIN_MS = 30 * 60 * 1000;
// Gladys' poll ticks drift a little: a read due within a minute runs now.
const POLL_TOLERANCE_MS = 60_000;

const bankName = (link) => link.institution_name || link.institution_id;

export class BankService {
  /**
   * @param {{ gladys: object, createClient?: (config: object) => GoCardlessClient, now?: () => number }} options
   */
  constructor({ gladys, createClient, now = Date.now }) {
    this.gladys = gladys;
    this.now = now;
    this.createClient =
      createClient ??
      ((config) =>
        new GoCardlessClient({ secretId: config.secret_id, secretKey: config.secret_key }));
    this.config = normalizeConfig();
    this.client = this.createClient(this.config);
    this.links = [];
    this.balances = {};
    this.watchers = new Map();
    this.persisting = Promise.resolve();
    // Called when the list of accounts changes (index.js re-publishes the
    // devices and nudges the widget).
    this.onAccountsChanged = async () => {};
    this.onBalancesChanged = () => {};
  }

  // --- Configuration and storage ---------------------------------------------

  /** Load the config AND the stored links/balances (on every connection). */
  load(rawConfig = {}) {
    this.updateConfig(rawConfig, { force: true });
    const { links, balances } = readStoredState(rawConfig);
    this.links = links;
    this.balances = balances;
  }

  /**
   * Apply a new user config. The stored links and balances are NOT re-read:
   * the in-memory state is the reference once loaded, a late echo of an
   * older `setConfig` must not roll it back.
   */
  updateConfig(rawConfig = {}, { force = false } = {}) {
    const next = normalizeConfig(rawConfig);
    const credentialsChanged =
      next.secret_id !== this.config.secret_id || next.secret_key !== this.config.secret_key;
    this.config = next;
    if (force || credentialsChanged) {
      this.client = this.createClient(next);
    }
  }

  /** Persist the links and balances (serialized: one write at a time). */
  persist() {
    const payload = serializeStoredState({ links: this.links, balances: this.balances });
    this.persisting = this.persisting
      .catch(() => {})
      .then(() => this.gladys.setConfig(payload))
      .catch((err) => logger.error('Saving the bank links failed', err));
    return this.persisting;
  }

  stop() {
    for (const timer of this.watchers.values()) {
      clearTimeout(timer);
    }
    this.watchers.clear();
  }

  // --- Accounts ----------------------------------------------------------------

  /**
   * Accounts of every bank link that was approved (an expired link keeps its
   * accounts: their devices stay, and come back to life on a new link). The
   * same account seen through two links (a renewal) is listed once, from the
   * most recent link.
   */
  accounts() {
    const byPlatformId = new Map();
    const links = this.links
      .filter((link) => link.status !== 'pending')
      .sort((a, b) => String(a.linked_at ?? '').localeCompare(String(b.linked_at ?? '')));
    for (const link of links) {
      for (const account of link.accounts ?? []) {
        byPlatformId.set(account.platform_id, {
          ...account,
          link_id: link.id,
          link_status: link.status,
          institution_id: link.institution_id,
          institution_name: link.institution_name,
        });
      }
    }
    return [...byPlatformId.values()];
  }

  accountByDeviceExternalId(externalId) {
    return this.accounts().find(
      (account) => accountIds(this.gladys, account).device === externalId,
    );
  }

  linkOf(account) {
    return this.links.find((link) => link.id === account.link_id);
  }

  // --- Connection status -------------------------------------------------------

  /** `[connected, message?]` for setConnectionStatus. */
  connectionState() {
    if (!this.client.hasCredentials) {
      return [false, MESSAGES.missingCredentials];
    }
    const expired = this.links.find(
      (link) =>
        link.status === 'expired' &&
        !this.links.some(
          (other) => other.status === 'linked' && other.institution_id === link.institution_id,
        ),
    );
    if (expired) {
      return [false, MESSAGES.expired(bankName(expired))];
    }
    if (this.links.some((link) => link.status === 'linked')) {
      return [true];
    }
    if (this.links.some((link) => link.status === 'pending')) {
      return [false, MESSAGES.pending];
    }
    return [false, MESSAGES.noBank];
  }

  async publishConnectionStatus(override) {
    const [connected, message] = override ?? this.connectionState();
    try {
      await this.gladys.setConnectionStatus(connected, message);
    } catch (err) {
      logger.error('setConnectionStatus failed', err);
    }
  }

  /** Check the secrets against GoCardless (a token request). */
  async verifyCredentials() {
    if (!this.client.hasCredentials) {
      return [false, MESSAGES.missingCredentials];
    }
    try {
      await this.client.token();
      return this.connectionState();
    } catch (err) {
      if (err instanceof GoCardlessError && [400, 401, 403].includes(err.status)) {
        return [false, MESSAGES.badCredentials];
      }
      logger.warn(`GoCardless check failed: ${err.message}`);
      return [false, MESSAGES.unreachable];
    }
  }

  // --- Bank link (account_link field) -----------------------------------------

  /**
   * The user clicked "Connect my bank": create the end user agreement and the
   * requisition, return the bank authorization URL Gladys opens, and watch
   * the requisition until the user approves it.
   */
  async startLink() {
    if (!this.client.hasCredentials) {
      throw new Error(MESSAGES.missingCredentials.en);
    }
    const institutionId = this.config.institution_id;
    if (!institutionId) {
      throw new Error(
        'Enter the ID of your bank (use the "Find my bank" action), save, then connect.',
      );
    }
    const institution = await this.client.getInstitution(institutionId);
    const maxDays = Number.parseInt(institution.max_access_valid_for_days, 10) || 90;
    const historyDays = Number.parseInt(institution.transaction_total_days, 10) || 90;
    const accessDays = Math.min(this.config.access_days, maxDays);
    const agreement = await this.client.createAgreement({
      institutionId,
      accessValidForDays: accessDays,
      maxHistoricalDays: Math.min(90, historyDays),
    });
    const requisition = await this.client.createRequisition({
      institutionId,
      agreementId: agreement.id,
      redirect: REDIRECT_URL,
      reference: `gladys-${randomUUID()}`,
    });
    const link = {
      id: requisition.id,
      institution_id: institutionId,
      institution_name: institution.name ?? institutionId,
      agreement_id: agreement.id,
      access_days: accessDays,
      status: 'pending',
      created_at: new Date(this.now()).toISOString(),
      accounts: [],
    };
    this.links.push(link);
    await this.persist();
    logger.info(`Bank link created for ${link.institution_name}, waiting for the approval`);
    await this.publishConnectionStatus();
    this.watch(link.id);
    return requisition.link;
  }

  /** Check a pending link every few seconds, for half an hour at most. */
  watch(linkId, startedAt = this.now()) {
    if (this.watchers.has(linkId)) {
      return;
    }
    const tick = async () => {
      this.watchers.delete(linkId);
      const link = this.links.find((l) => l.id === linkId);
      if (!link || link.status !== 'pending') {
        return;
      }
      let done = false;
      try {
        done = await this.checkPending(link);
      } catch (err) {
        logger.warn(`Checking the bank link failed: ${err.message}`);
      }
      if (!done && this.now() - startedAt < WATCH_TIMEOUT_MS) {
        this.watchers.set(linkId, setTimeout(tick, WATCH_INTERVAL_MS));
      }
    };
    this.watchers.set(linkId, setTimeout(tick, WATCH_INTERVAL_MS));
  }

  /** Resume the watch of the links still pending (after a restart). */
  resumePendingLinks() {
    for (const link of this.links.filter((l) => l.status === 'pending')) {
      this.watch(link.id);
    }
  }

  /**
   * One check of a pending link. Resolves `true` once settled (approved,
   * refused or abandoned), `false` while the user is still on the bank side.
   */
  async checkPending(link) {
    if (this.now() - Date.parse(link.created_at) > PENDING_MAX_AGE_MS) {
      logger.info(`Bank link for ${bankName(link)} abandoned`);
      await this.dropLink(link);
      await this.publishConnectionStatus();
      return true;
    }
    const requisition = await this.client.getRequisition(link.id);
    if (requisition.status === STATUS_LINKED) {
      await this.completeLink(link, requisition);
      return true;
    }
    if (STATUS_FAILED.includes(requisition.status)) {
      logger.warn(`Bank link for ${bankName(link)} ended with status ${requisition.status}`);
      await this.dropLink(link);
      await this.publishConnectionStatus([false, MESSAGES.rejected(bankName(link))]);
      return true;
    }
    return false;
  }

  /** The user approved the link: fetch its accounts and publish them. */
  async completeLink(link, requisition) {
    const accounts = [];
    for (const accountId of requisition.accounts ?? []) {
      const meta = await this.client.getAccount(accountId);
      accounts.push({
        id: accountId,
        platform_id: accountPlatformId({ ...meta, id: accountId }),
        name: meta.name || meta.owner_name || '',
        iban_masked: maskIban(meta.iban),
      });
    }
    let expiresAt = this.now() + link.access_days * DAY_MS;
    try {
      const agreement = await this.client.getAgreement(link.agreement_id);
      const accepted = Date.parse(agreement.accepted);
      if (Number.isFinite(accepted)) {
        expiresAt = accepted + Number(agreement.access_valid_for_days ?? link.access_days) * DAY_MS;
      }
    } catch (err) {
      logger.warn(`Reading the agreement failed, expiry estimated: ${err.message}`);
    }
    Object.assign(link, {
      status: 'linked',
      linked_at: new Date(this.now()).toISOString(),
      expires_at: new Date(expiresAt).toISOString(),
      accounts,
      notified_stages: [],
    });
    // A renewal replaces the previous link of the same accounts.
    const platformIds = new Set(accounts.map((a) => a.platform_id));
    const replaced = this.links.filter(
      (other) =>
        other !== link &&
        other.institution_id === link.institution_id &&
        (other.accounts ?? []).every((a) => platformIds.has(a.platform_id)),
    );
    for (const old of replaced) {
      await this.dropLink(old, { persist: false });
    }
    await this.persist();
    logger.info(`${bankName(link)} linked: ${accounts.length} account(s)`);
    await this.onAccountsChanged();
    await this.publishConnectionStatus();
    // First read: the devices can show a value as soon as they are created.
    for (const account of this.accounts().filter((a) => a.link_id === link.id)) {
      await this.refreshAccount(account, { fireEvents: false }).catch((err) =>
        logger.warn(`First balance read failed: ${err.message}`),
      );
    }
  }

  /** Forget a link, and delete its requisition at GoCardless (best effort). */
  async dropLink(link, { persist = true } = {}) {
    clearTimeout(this.watchers.get(link.id));
    this.watchers.delete(link.id);
    this.links = this.links.filter((l) => l !== link);
    try {
      await this.client.deleteRequisition(link.id);
    } catch (err) {
      if (!(err instanceof GoCardlessError && err.status === 404)) {
        logger.warn(`Deleting the requisition failed: ${err.message}`);
      }
    }
    if (persist) {
      await this.persist();
    }
  }

  /** Remove every bank link (manifest action `unlink_banks`). */
  async unlinkAll() {
    const count = this.links.length;
    for (const link of [...this.links]) {
      await this.dropLink(link, { persist: false });
    }
    await this.persist();
    await this.onAccountsChanged();
    await this.publishConnectionStatus();
    return count;
  }

  // --- Link expiry ---------------------------------------------------------------

  daysLeft(link) {
    const expiresAt = Date.parse(link.expires_at);
    if (!Number.isFinite(expiresAt)) {
      return null;
    }
    return Math.max(0, Math.ceil((expiresAt - this.now()) / DAY_MS));
  }

  /** Fire the expiring / expired triggers (hourly, and on connection). */
  async checkLinks() {
    let changed = false;
    for (const link of this.links.filter((l) => l.status === 'linked')) {
      const expiresAt = Date.parse(link.expires_at);
      if (!Number.isFinite(expiresAt)) {
        continue;
      }
      if (expiresAt <= this.now()) {
        await this.expireLink(link, { persist: false });
        changed = true;
        continue;
      }
      const daysLeft = this.daysLeft(link);
      link.notified_stages ??= [];
      // The most urgent stage reached and not announced yet (a link created
      // with 5 days left announces "7 days" once, not both).
      const stage = [...EXPIRING_STAGES]
        .reverse()
        .find((s) => daysLeft <= s.days && !link.notified_stages.includes(s.key));
      if (stage) {
        for (const s of EXPIRING_STAGES.filter((s) => s.days >= stage.days)) {
          if (!link.notified_stages.includes(s.key)) {
            link.notified_stages.push(s.key);
          }
        }
        changed = true;
        await this.fireEvent(LINK_EXPIRING_TRIGGER, {
          stage: stage.key,
          bank: bankName(link),
          days_left: daysLeft,
          expires_at: link.expires_at,
        });
      }
    }
    if (changed) {
      await this.persist();
      this.onBalancesChanged();
    }
  }

  async expireLink(link, { persist = true } = {}) {
    if (link.status !== 'linked') {
      return;
    }
    link.status = 'expired';
    logger.warn(`Access to ${bankName(link)} expired`);
    await this.fireEvent(LINK_EXPIRED_TRIGGER, { bank: bankName(link) });
    if (persist) {
      await this.persist();
    }
    await this.publishConnectionStatus();
    this.onBalancesChanged();
  }

  async fireEvent(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
    } catch (err) {
      logger.error(`Scene event ${key} refused`, err);
    }
  }

  // --- Balances ----------------------------------------------------------------

  intervalMs() {
    return this.config.refresh_hours * 60 * 60 * 1000;
  }

  /** Whether the poll should read this account now. */
  isDue(account) {
    if (account.link_status !== 'linked') {
      return false;
    }
    const cached = this.balances[account.platform_id];
    const now = this.now();
    if (cached?.retry_at && Date.parse(cached.retry_at) > now) {
      return false;
    }
    const fetchedAt = Date.parse(cached?.fetched_at);
    return !Number.isFinite(fetchedAt) || now - fetchedAt >= this.intervalMs() - POLL_TOLERANCE_MS;
  }

  /**
   * Read the balances of one account and publish them.
   *
   * `fireEvents: false` for a refresh a scene action or a widget button asked
   * for: an event fired in answer to a scene would loop through it.
   * Resolves `{ ok, reason? }`.
   */
  async refreshAccount(account, { fireEvents }) {
    const ids = accountIds(this.gladys, account);
    const previous = this.balances[account.platform_id];
    let response;
    try {
      response = await this.client.getBalances(account.id);
    } catch (err) {
      if (err instanceof GoCardlessError && err.rateLimited) {
        const waitSeconds = err.retryAfterSeconds ?? this.config.refresh_hours * 3600;
        this.balances[account.platform_id] = {
          ...previous,
          retry_at: new Date(this.now() + waitSeconds * 1000).toISOString(),
        };
        logger.warn(`Bank quota reached for ${accountLabel(account)}, next try in ${waitSeconds}s`);
        await this.persist();
        return { ok: false, reason: 'rate_limited' };
      }
      if (err instanceof GoCardlessError && err.accessExpired) {
        const link = this.linkOf(account);
        if (link) {
          await this.expireLink(link);
        }
        return { ok: false, reason: 'expired' };
      }
      throw err;
    }
    const picked = pickBalances(response);
    if (!picked) {
      logger.warn(`No balance returned for ${accountLabel(account)}`);
      return { ok: false, reason: 'empty' };
    }
    this.balances[account.platform_id] = {
      ...picked,
      fetched_at: new Date(this.now()).toISOString(),
    };
    await this.gladys.publishStates([
      { device_feature_external_id: ids.feature(FEATURE.BALANCE), state: picked.balance },
      { device_feature_external_id: ids.feature(FEATURE.AVAILABLE), state: picked.available },
    ]);
    const changed =
      Number.isFinite(previous?.balance) &&
      previous.currency === picked.currency &&
      previous.balance !== picked.balance;
    if (changed && fireEvents) {
      const change = Math.round((picked.balance - previous.balance) * 100) / 100;
      // One event per change seen, never per poll: the balance is read a few
      // times a day at most.
      await this.fireEvent(BALANCE_CHANGED_TRIGGER, {
        device: ids.device,
        direction: change > 0 ? 'increase' : 'decrease',
        account: accountLabel(account),
        balance: picked.balance,
        previous_balance: previous.balance,
        change,
        currency: picked.currency,
      });
    }
    if (previous?.currency !== picked.currency) {
      // The unit of the features follows the currency: re-publish.
      await this.onAccountsChanged();
    }
    await this.persist();
    this.onBalancesChanged();
    return { ok: true, changed };
  }

  /**
   * `onPoll` of a device: read its account when due. Resolves `true` when it
   * was read, `false` when skipped.
   */
  async pollDevice(device) {
    const account = this.accountByDeviceExternalId(device.external_id);
    if (!account || !this.isDue(account)) {
      return false;
    }
    const result = await this.refreshAccount(account, { fireEvents: true });
    return result.ok;
  }

  /**
   * Refresh on demand (scene action, widget button): every linked account,
   * or the one of `deviceExternalId`. Accounts read less than 30 minutes ago,
   * or waiting for the bank quota, are skipped.
   */
  async refreshNow({ deviceExternalId } = {}) {
    const now = this.now();
    const accounts = this.accounts().filter(
      (account) =>
        account.link_status === 'linked' &&
        (!deviceExternalId || accountIds(this.gladys, account).device === deviceExternalId),
    );
    let refreshed = 0;
    let skipped = 0;
    let failed = 0;
    for (const account of accounts) {
      const cached = this.balances[account.platform_id];
      const recent = now - Date.parse(cached?.fetched_at) < MANUAL_REFRESH_MIN_MS;
      const waiting = cached?.retry_at && Date.parse(cached.retry_at) > now;
      if (recent || waiting) {
        skipped += 1;
        continue;
      }
      try {
        const result = await this.refreshAccount(account, { fireEvents: false });
        if (result.ok) {
          refreshed += 1;
        } else if (result.reason === 'rate_limited') {
          skipped += 1;
        } else {
          failed += 1;
        }
      } catch (err) {
        logger.warn(`Refreshing ${accountLabel(account)} failed: ${err.message}`);
        failed += 1;
      }
    }
    return { refreshed, skipped, failed };
  }

  /**
   * Publish the cached balances, without any GoCardless call: on connection,
   * and when the user creates a device (Gladys drops the states of a device
   * that does not exist yet).
   */
  async publishCachedStates(deviceExternalId) {
    const states = [];
    for (const account of this.accounts()) {
      const ids = accountIds(this.gladys, account);
      const cached = this.balances[account.platform_id];
      if ((deviceExternalId && ids.device !== deviceExternalId) || !cached) {
        continue;
      }
      if (Number.isFinite(cached.balance)) {
        states.push({
          device_feature_external_id: ids.feature(FEATURE.BALANCE),
          state: cached.balance,
        });
      }
      if (Number.isFinite(cached.available)) {
        states.push({
          device_feature_external_id: ids.feature(FEATURE.AVAILABLE),
          state: cached.available,
        });
      }
    }
    if (states.length > 0) {
      await this.gladys.publishChangedStates(states);
    }
    return states.length;
  }
}
