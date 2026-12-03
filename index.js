// -----------------------------------------------------------------------------
// Entry point of the GoCardless Bank Account Data integration for Gladys.
//
// Role of this file: wire the SDK to the BankService (src/bank.js), which
// holds the bank links, the accounts and the balances. It only:
//   1. instantiates the SDK (connection, auth, reconnection: handled by it);
//   2. registers the handlers BEFORE connect();
//   3. connects, then publishes the accounts as devices.
//
// The SDK reads GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN and
// GLADYS_INTEGRATION_SELECTOR, provided by the Gladys supervisor.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { BANK_LINK_FIELD, BankService } from './src/bank.js';
import { buildDiscoveredDevices } from './src/devices/index.js';
import { ACTIONS } from './src/actions.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

// The expiry of the bank accesses is checked every hour.
const LINK_CHECK_INTERVAL_MS = 60 * 60 * 1000;

const gladys = new GladysIntegration();
const bank = new BankService({ gladys });

let loaded = false;
let linkCheckTimer = null;

async function publishDevices() {
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, bank));
  refreshWidgets(gladys);
}

bank.onAccountsChanged = () =>
  publishDevices().catch((err) => logger.error('Publishing the accounts failed', err));
bank.onBalancesChanged = () => refreshWidgets(gladys);

// --- Discovery -----------------------------------------------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> publishing the bank accounts');
  await publishDevices();
});

// --- Polling: read the balances at the configured interval ------------------
gladys.onPoll(async (device) => {
  if (!(await bank.pollDevice(device))) {
    logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
  }
});

// --- A device was created: give it its last known balances right away -------
gladys.onDeviceCreated(async (device) => {
  await bank.publishCachedStates(device.external_id);
});

// --- "Connect my bank" (account_link field) ---------------------------------
// GoCardless sends the user to their bank website; the approval never comes
// back to Gladys: the BankService watches the requisition by itself.
gladys.onOAuthAuthorizeUrl(async (key) => {
  if (key !== BANK_LINK_FIELD) {
    throw new Error(`Unknown connection field: ${key}`);
  }
  return bank.startLink();
});

// --- Manifest actions (Configuration screen) --------------------------------
for (const [actionKey, handler] of Object.entries(ACTIONS)) {
  gladys.onAction(actionKey, (fields) => handler(bank, { fields }));
}

// --- Scene actions -----------------------------------------------------------
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(bank, { fields }));
}

// --- Dashboard widgets -------------------------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(bank, request));
  gladys.onWidgetAction(widgetKey, (actionKey, params, { settings }) =>
    widget.action(bank, { actionKey, params, settings }),
  );
}

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  bank.updateConfig(newConfig);
  await bank.publishConnectionStatus(await bank.verifyCredentials());
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    const rawConfig = await gladys.getConfig();
    // The stored links are read once: afterwards the memory is the reference
    // (a reconnection must not roll back a link made while disconnected).
    if (loaded) {
      bank.updateConfig(rawConfig);
    } else {
      bank.load(rawConfig);
      loaded = true;
    }
    await publishDevices();
    await bank.publishCachedStates();
    bank.resumePendingLinks();
    await bank.checkLinks();
    clearInterval(linkCheckTimer);
    linkCheckTimer = setInterval(() => {
      bank.checkLinks().catch((err) => logger.error('Checking the bank links failed', err));
    }, LINK_CHECK_INTERVAL_MS);
    await bank.publishConnectionStatus(await bank.verifyCredentials());
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Initialisierung fehlgeschlagen, prüfen Sie die Logs der Integration.',
        es: 'La inicialización ha fallado, consulte los registros de la integración.',
      })
      .catch(() => {});
  }
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown(async (signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  clearInterval(linkCheckTimer);
  bank.stop();
  await bank.persisting;
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the GoCardless Bank Account Data integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
