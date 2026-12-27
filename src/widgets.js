// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`): the balances of the linked accounts,
// the state of every bank access (days left before the consent expires) and a
// refresh button.
//
// Each entry of WIDGETS is keyed by the widget `key` and exposes:
//   - get(bank, { settings, language, units }): the content, registered by
//     index.js with `gladys.onWidgetGet(key, ...)`;
//   - action(bank, { actionKey, params, settings }): a tapped `button`,
//     registered with `gladys.onWidgetAction`.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { accountLabel } from './devices/bankAccount.js';
import { MESSAGES } from './messages.js';
import { dateFormatter } from './dateFormatter.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const BANK_BALANCES_WIDGET = 'bank_balances';

const WIDGET_ACTIONS = { REFRESH: 'refresh' };

// Content budget of the core: 6 tiles, 10 status rows.
const MAX_TILES = 6;
const MAX_STATUS_ITEMS = 10;

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function linkStatus(bank, link) {
  if (link.status === 'pending') {
    return {
      value: { en: 'Waiting', fr: 'En attente', de: 'Ausstehend', es: 'Pendiente' },
      color: WIDGET_COLORS.INFO,
    };
  }
  if (link.status === 'expired') {
    return {
      value: { en: 'Expired', fr: 'Expiré', de: 'Abgelaufen', es: 'Caducado' },
      color: WIDGET_COLORS.DANGER,
    };
  }
  const days = bank.daysLeft(link);
  if (days === null) {
    return {
      value: { en: 'Connected', fr: 'Connecté', de: 'Verbunden', es: 'Conectado' },
      color: WIDGET_COLORS.SUCCESS,
    };
  }
  return {
    value: {
      en: `${days} day(s) left`,
      fr: `${days} jour(s) restant(s)`,
      de: `noch ${days} Tag(e)`,
      es: `${days} día(s) restante(s)`,
    },
    color: days <= 7 ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
  };
}

function lastUpdate(bank, language) {
  const times = Object.values(bank.balances)
    .map((cached) => Date.parse(cached?.fetched_at))
    .filter(Number.isFinite);
  if (times.length === 0) {
    return null;
  }
  try {
    return dateFormatter(language || 'en', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(Math.max(...times)));
  } catch {
    return new Date(Math.max(...times)).toISOString().slice(0, 16).replace('T', ' ');
  }
}

/** Widget content, exported for the tests. */
export function buildBankBalancesContent(bank, { language = 'en' } = {}) {
  const accounts = bank.accounts();
  const components = [];
  if (accounts.length === 0) {
    components.push({ type: 'text', variant: 'body', text: MESSAGES.noBank });
  }
  for (const account of accounts.slice(0, MAX_TILES)) {
    const cached = bank.balances[account.platform_id];
    const known = Number.isFinite(cached?.balance);
    components.push({
      type: 'value',
      label: truncate(account.name || accountLabel(account), 24),
      icon: 'credit-card',
      value: known ? cached.balance : '—',
      ...(known && cached.currency ? { unit: cached.currency.slice(0, 6) } : {}),
      color: known && cached.balance < 0 ? WIDGET_COLORS.DANGER : WIDGET_COLORS.NEUTRAL,
    });
  }
  const items = bank.links.slice(0, MAX_STATUS_ITEMS - 1).map((link) => ({
    label: truncate(link.institution_name || link.institution_id, 40),
    icon: 'link',
    ...linkStatus(bank, link),
  }));
  const updated = lastUpdate(bank, language);
  if (updated) {
    items.push({
      label: { en: 'Last update', fr: 'Mise à jour', de: 'Aktualisiert', es: 'Actualizado' },
      icon: 'clock',
      value: updated,
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  if (items.length > 0) {
    components.push({ type: 'status', items });
  }
  if (accounts.some((account) => account.link_status === 'linked')) {
    components.push({
      type: 'button',
      label: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
      icon: 'refresh-cw',
      style: 'secondary',
      action: { key: WIDGET_ACTIONS.REFRESH },
    });
  }
  return {
    // The computed values change when the BankService reads a balance or a
    // link changes, and it nudges the widget then (refreshWidgets): the TTL
    // is a safety net, and keeps the "days left" current.
    ttl_seconds: 3600,
    components,
  };
}

export const WIDGETS = {
  [BANK_BALANCES_WIDGET]: {
    async get(bank, { language }) {
      logger.debug(`onWidgetGet <- ${BANK_BALANCES_WIDGET}`);
      return buildBankBalancesContent(bank, { language });
    },

    // Resolve a short toast (≤ 200 characters); the core refetches the
    // content after a successful action.
    async action(bank, { actionKey }) {
      logger.info(`onWidgetAction <- ${BANK_BALANCES_WIDGET}.${actionKey}`);
      if (actionKey === WIDGET_ACTIONS.REFRESH) {
        const { refreshed, skipped } = await bank.refreshNow();
        return MESSAGES.refreshed(refreshed, skipped);
      }
      // Throwing acks the action as failed: the message reaches the user.
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget now (rate-limited
 * core-side, dropped while disconnected: also called on every connection).
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
