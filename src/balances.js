// -----------------------------------------------------------------------------
// Pure helpers around the GoCardless balances and accounts: which balance to
// show, the Gladys unit of a currency, the stable id of an account.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { DEVICE_FEATURE_UNITS } from '@gladysassistant/integration-sdk';

// The banks return different balance types (Berlin Group / PSD2 names).
// "Balance" is the booked one, "available balance" what can be spent now;
// each falls back on the next type the bank may return instead.
const BOOKED_TYPES = [
  'closingBooked',
  'interimBooked',
  'expected',
  'openingBooked',
  'interimAvailable',
  'closingAvailable',
  'forwardAvailable',
  'nonInvoiced',
];
const AVAILABLE_TYPES = [
  'interimAvailable',
  'closingAvailable',
  'expected',
  'forwardAvailable',
  'interimBooked',
  'closingBooked',
  'openingBooked',
];

// Currencies Gladys has a unit for; the others are published without unit.
const CURRENCY_UNITS = {
  EUR: DEVICE_FEATURE_UNITS.EURO,
  USD: DEVICE_FEATURE_UNITS.DOLLAR,
  GBP: DEVICE_FEATURE_UNITS.POUND_STERLING,
};

export function currencyUnit(currency) {
  return CURRENCY_UNITS[String(currency ?? '').toUpperCase()];
}

function toAmount(balance) {
  const amount = Number.parseFloat(balance?.balanceAmount?.amount);
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null;
}

function pick(balances, types) {
  for (const type of types) {
    const found = balances.find((b) => b.balanceType === type && toAmount(b) !== null);
    if (found) {
      return found;
    }
  }
  return balances.find((b) => toAmount(b) !== null);
}

/**
 * Reduce the `balances` answer of GoCardless to the two values Gladys shows.
 * @param {{ balances?: Array<object> } | null} response
 * @returns {{ balance: number, available: number, currency: string, reference_date: string | null } | null}
 */
export function pickBalances(response) {
  const balances = Array.isArray(response?.balances) ? response.balances : [];
  const booked = pick(balances, BOOKED_TYPES);
  if (!booked) {
    return null;
  }
  const available = pick(balances, AVAILABLE_TYPES) ?? booked;
  return {
    balance: toAmount(booked),
    available: toAmount(available),
    currency: String(booked.balanceAmount.currency ?? '').toUpperCase(),
    reference_date: booked.referenceDate ?? booked.lastChangeDateTime ?? null,
  };
}

/**
 * Stable platform id of an account. GoCardless gives new account ids to every
 * new bank link (the consent lasts 90 days or so), while the IBAN stays: it
 * keeps the Gladys device, and its history, across the renewals. Hashed, so
 * the IBAN never shows in an external id, a log or a URL.
 */
export function accountPlatformId(account) {
  const iban = String(account?.iban ?? '')
    .replace(/\s+/g, '')
    .toUpperCase();
  if (iban) {
    return `iban-${createHash('sha256').update(iban).digest('hex').slice(0, 20)}`;
  }
  return `account-${String(account.id).toLowerCase()}`;
}

/** "FR76 •••• 1234": enough to tell the accounts apart, not to copy one. */
export function maskIban(iban) {
  const compact = String(iban ?? '')
    .replace(/\s+/g, '')
    .toUpperCase();
  if (compact.length < 8) {
    return '';
  }
  return `${compact.slice(0, 4)} •••• ${compact.slice(-4)}`;
}
