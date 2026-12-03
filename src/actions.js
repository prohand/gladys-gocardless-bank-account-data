// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen (`actions` field
// of gladys-assistant-integration.json). Each handler receives the validated
// `fields` and resolves the message shown under the button; a thrown error is
// shown instead.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { MESSAGES } from './messages.js';

const logger = createLogger({ name: 'actions' });

// Countries GoCardless Bank Account Data covers (EEA + United Kingdom): the
// manifest `countries` field and the options of the "Find my bank" action.
export const SUPPORTED_COUNTRIES = [
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GB',
  'GR',
  'HR',
  'HU',
  'IE',
  'IS',
  'IT',
  'LI',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'NO',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
];

// Banks listed in one answer: the message stays readable under the button.
const MAX_LISTED = 15;

function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export const ACTIONS = {
  /** List the banks of a country, filtered by name, with their GoCardless id. */
  async find_bank(bank, { fields }) {
    const country = String(fields.country ?? '').toUpperCase();
    if (!SUPPORTED_COUNTRIES.includes(country)) {
      throw new Error(`Unsupported country: ${country}`);
    }
    if (!bank.client.hasCredentials) {
      return MESSAGES.missingCredentials;
    }
    const search = String(fields.search ?? '').trim();
    const institutions = await bank.client.listInstitutions(country);
    const wanted = normalize(search);
    const matches = (Array.isArray(institutions) ? institutions : []).filter(
      (institution) =>
        !wanted ||
        normalize(institution.name).includes(wanted) ||
        normalize(institution.id).includes(wanted),
    );
    logger.info(`find_bank ${country}: ${matches.length} match(es)`);
    if (matches.length === 0) {
      return MESSAGES.noInstitution(country, search);
    }
    const list = matches
      .slice(0, MAX_LISTED)
      .map((institution) => `${institution.name} → ${institution.id}`)
      .join(' ; ');
    return MESSAGES.institutions(list, Math.max(0, matches.length - MAX_LISTED));
  },

  /** Check the secrets and report the bank links. */
  async test_connection(bank) {
    const [connected, message] = await bank.verifyCredentials();
    await bank.publishConnectionStatus([connected, message]);
    if (!connected && message !== MESSAGES.noBank && message !== MESSAGES.pending) {
      return message;
    }
    const links = bank.links.filter((link) => link.status === 'linked').length;
    return MESSAGES.connectionOk(links, bank.accounts().length);
  },

  /** Forget every bank link, and delete it at GoCardless. */
  async unlink_banks(bank) {
    const count = await bank.unlinkAll();
    return MESSAGES.unlinked(count);
  },
};
