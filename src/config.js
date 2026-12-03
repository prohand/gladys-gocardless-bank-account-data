// -----------------------------------------------------------------------------
// Integration configuration.
//
// The user fills the `config_schema` of `gladys-assistant-integration.json`;
// the SDK fetches it (`gladys.getConfig()`) and notifies every change
// (`gladys.onConfigUpdated()`). This module provides the defaults and
// normalizes the received object, so the rest of the code never deals with
// `undefined` or with numbers typed as strings.
//
// Two keys live OUTSIDE the config_schema (internal storage, never shown in
// the form, see the SDK README "OAuth2 cloud services"): `bank_links` (the
// bank links: GoCardless requisitions and their accounts) and `balances`
// (the last balances read, so a restart neither shows empty values nor burns
// the small daily quota of the bank). Both are stored as JSON strings.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay equal to the `default` values of the manifest.
export const DEFAULT_CONFIG = {
  secret_id: '',
  secret_key: '',
  institution_id: '',
  // Days the bank access stays valid (end user agreement); GoCardless caps
  // it to what the bank allows, often 90 or 180.
  access_days: 90,
  // Hours between two balance reads. The banks allow about 4 reads per day
  // and per account: 6 hours is the shortest safe interval.
  refresh_hours: 6,
};

export const MIN_REFRESH_HOURS = 6;
export const MAX_REFRESH_HOURS = 24;

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(number)));
}

function parseJson(value, fallback) {
  if (value && typeof value === 'object') {
    return value;
  }
  if (typeof value !== 'string' || value === '') {
    return fallback;
  }
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  return {
    secret_id: String(raw.secret_id ?? DEFAULT_CONFIG.secret_id).trim(),
    secret_key: String(raw.secret_key ?? DEFAULT_CONFIG.secret_key).trim(),
    // GoCardless institution ids are upper case (BNP_PARIBAS_BNPAFRPPXXX).
    institution_id: String(raw.institution_id ?? DEFAULT_CONFIG.institution_id)
      .trim()
      .toUpperCase(),
    access_days: clamp(raw.access_days, 1, 730, DEFAULT_CONFIG.access_days),
    refresh_hours: clamp(
      raw.refresh_hours,
      MIN_REFRESH_HOURS,
      MAX_REFRESH_HOURS,
      DEFAULT_CONFIG.refresh_hours,
    ),
  };
}

/**
 * Read the internal storage keys (bank links and cached balances).
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function readStoredState(raw = {}) {
  const links = parseJson(raw.bank_links, []);
  const balances = parseJson(raw.balances, {});
  return {
    links: Array.isArray(links) ? links : [],
    balances: balances && !Array.isArray(balances) ? balances : {},
  };
}

/** The `setConfig` payload that stores the internal state. */
export function serializeStoredState({ links, balances }) {
  return {
    bank_links: JSON.stringify(links),
    balances: JSON.stringify(balances),
  };
}
