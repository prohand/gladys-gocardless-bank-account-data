// -----------------------------------------------------------------------------
// GoCardless Bank Account Data API client (formerly Nordigen).
//
// Only the calls this integration needs: tokens, institutions, end user
// agreements, requisitions (the bank link), account metadata and balances.
// Reference: https://bankaccountdata.gocardless.com/api/v2/swagger.json
//
// The secrets and the tokens stay in memory: they are never logged, and never
// written anywhere but the request headers and bodies.
// -----------------------------------------------------------------------------

export const API_BASE_URL = 'https://bankaccountdata.gocardless.com/api/v2';

// Renew the access token a minute before GoCardless expires it.
const TOKEN_MARGIN_MS = 60_000;

// Rate limit headers of the account endpoints (balances, details,
// transactions): the banks allow a handful of calls per day and per account.
const RATE_LIMIT_RESET_HEADERS = [
  'http_x_ratelimit_account_success_reset',
  'x-ratelimit-account-success-reset',
  'http_x_ratelimit_reset',
  'x-ratelimit-reset',
];

export class GoCardlessError extends Error {
  /**
   * @param {number} status HTTP status (0 for a network failure)
   * @param {string} message
   * @param {{ summary?: string, detail?: string, type?: string, retryAfterSeconds?: number }} [info]
   */
  constructor(status, message, info = {}) {
    super(message);
    this.name = 'GoCardlessError';
    this.status = status;
    this.summary = info.summary ?? '';
    this.detail = info.detail ?? '';
    this.type = info.type ?? '';
    this.retryAfterSeconds = info.retryAfterSeconds;
  }

  get rateLimited() {
    return this.status === 429;
  }

  // The end user agreement expired or the user revoked it at the bank: only a
  // new bank link brings the access back.
  get accessExpired() {
    if (this.type === 'AccessExpiredError') {
      return true;
    }
    return (
      [400, 401, 403, 409].includes(this.status) &&
      /expired|revoked|suspended/i.test(`${this.summary} ${this.detail}`)
    );
  }
}

function readRetryAfter(headers) {
  for (const name of RATE_LIMIT_RESET_HEADERS) {
    const value = Number(headers?.get?.(name));
    if (Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return undefined;
}

export class GoCardlessClient {
  /**
   * @param {{ secretId: string, secretKey: string, fetch?: typeof fetch, now?: () => number }} options
   */
  constructor({ secretId, secretKey, fetch: fetchImpl = globalThis.fetch, now = Date.now }) {
    this.secretId = secretId;
    this.secretKey = secretKey;
    this.fetch = fetchImpl;
    this.now = now;
    this.access = null;
    this.accessExpiresAt = 0;
    this.refresh = null;
    this.refreshExpiresAt = 0;
  }

  get hasCredentials() {
    return Boolean(this.secretId && this.secretKey);
  }

  async send(method, path, { body, token } = {}) {
    const headers = { accept: 'application/json' };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    if (token) {
      headers.authorization = `Bearer ${token}`;
    }
    let response;
    try {
      response = await this.fetch(`${API_BASE_URL}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      throw new GoCardlessError(0, `GoCardless unreachable: ${err.message}`);
    }
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!response.ok) {
      const summary = typeof data?.summary === 'string' ? data.summary : '';
      const detail = typeof data?.detail === 'string' ? data.detail : '';
      const reason = [summary, detail].filter(Boolean).join(': ') || response.statusText || '';
      throw new GoCardlessError(
        response.status,
        `GoCardless ${method} ${path.split('?')[0]} failed (${response.status}) ${reason}`.trim(),
        {
          summary,
          detail,
          type: typeof data?.type === 'string' ? data.type : '',
          retryAfterSeconds: readRetryAfter(response.headers),
        },
      );
    }
    return data;
  }

  // A valid access token: the cached one, a refreshed one, or a new pair.
  async token() {
    const now = this.now();
    if (this.access && now < this.accessExpiresAt - TOKEN_MARGIN_MS) {
      return this.access;
    }
    if (!this.hasCredentials) {
      throw new GoCardlessError(401, 'GoCardless secret ID and secret key are missing', {
        type: 'MissingCredentials',
      });
    }
    if (this.refresh && now < this.refreshExpiresAt - TOKEN_MARGIN_MS) {
      try {
        const data = await this.send('POST', '/token/refresh/', {
          body: { refresh: this.refresh },
        });
        this.access = data.access;
        this.accessExpiresAt = now + Number(data.access_expires ?? 86400) * 1000;
        return this.access;
      } catch {
        // Fall through: a new pair from the secrets.
      }
    }
    const data = await this.send('POST', '/token/new/', {
      body: { secret_id: this.secretId, secret_key: this.secretKey },
    });
    this.access = data.access;
    this.accessExpiresAt = now + Number(data.access_expires ?? 86400) * 1000;
    this.refresh = data.refresh;
    this.refreshExpiresAt = now + Number(data.refresh_expires ?? 2592000) * 1000;
    return this.access;
  }

  // Authenticated request; a token GoCardless refused is renewed once.
  async request(method, path, body) {
    try {
      return await this.send(method, path, { body, token: await this.token() });
    } catch (err) {
      if (err instanceof GoCardlessError && err.status === 401 && !err.accessExpired) {
        this.access = null;
        this.refresh = null;
        return this.send(method, path, { body, token: await this.token() });
      }
      throw err;
    }
  }

  listInstitutions(country) {
    return this.request('GET', `/institutions/?country=${encodeURIComponent(country)}`);
  }

  getInstitution(institutionId) {
    return this.request('GET', `/institutions/${encodeURIComponent(institutionId)}/`);
  }

  createAgreement({ institutionId, accessValidForDays, maxHistoricalDays }) {
    return this.request('POST', '/agreements/enduser/', {
      institution_id: institutionId,
      access_valid_for_days: accessValidForDays,
      max_historical_days: maxHistoricalDays,
      access_scope: ['balances', 'details', 'transactions'],
    });
  }

  getAgreement(agreementId) {
    return this.request('GET', `/agreements/enduser/${encodeURIComponent(agreementId)}/`);
  }

  createRequisition({ institutionId, agreementId, redirect, reference }) {
    return this.request('POST', '/requisitions/', {
      institution_id: institutionId,
      agreement: agreementId,
      redirect,
      reference,
    });
  }

  getRequisition(requisitionId) {
    return this.request('GET', `/requisitions/${encodeURIComponent(requisitionId)}/`);
  }

  deleteRequisition(requisitionId) {
    return this.request('DELETE', `/requisitions/${encodeURIComponent(requisitionId)}/`);
  }

  // Account metadata (IBAN, name, status): not counted in the daily quota.
  getAccount(accountId) {
    return this.request('GET', `/accounts/${encodeURIComponent(accountId)}/`);
  }

  // Balances: counted in the daily quota the bank sets (often 4 per day).
  getBalances(accountId) {
    return this.request('GET', `/accounts/${encodeURIComponent(accountId)}/balances/`);
  }
}
