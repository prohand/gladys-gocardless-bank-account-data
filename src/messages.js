// -----------------------------------------------------------------------------
// User-facing texts shown by the code (connection status, action messages,
// toasts), in the four languages of the manifest. Gladys picks the user's
// language, `en` being the fallback.
// -----------------------------------------------------------------------------

export const MESSAGES = {
  missingCredentials: {
    en: 'Enter your GoCardless secret ID and secret key, then save.',
    fr: 'Saisissez votre secret ID et votre secret key GoCardless, puis enregistrez.',
    de: 'Geben Sie Ihre GoCardless Secret ID und Ihren Secret Key ein und speichern Sie.',
    es: 'Introduzca su secret ID y su secret key de GoCardless y guarde.',
  },
  badCredentials: {
    en: 'GoCardless refused the secret ID or the secret key.',
    fr: 'GoCardless a refusé le secret ID ou la secret key.',
    de: 'GoCardless hat die Secret ID oder den Secret Key abgelehnt.',
    es: 'GoCardless ha rechazado el secret ID o la secret key.',
  },
  unreachable: {
    en: 'GoCardless cannot be reached right now, retrying later.',
    fr: 'GoCardless est injoignable pour le moment, nouvel essai plus tard.',
    de: 'GoCardless ist derzeit nicht erreichbar, neuer Versuch später.',
    es: 'GoCardless no está disponible ahora mismo, se reintentará más tarde.',
  },
  noBank: {
    en: 'No bank connected yet: enter your bank ID, save, then click "Connect my bank".',
    fr: "Aucune banque connectée : saisissez l'identifiant de votre banque, enregistrez, puis cliquez sur « Connecter ma banque ».",
    de: 'Noch keine Bank verbunden: Bank-ID eingeben, speichern und dann auf „Meine Bank verbinden“ klicken.',
    es: 'Ningún banco conectado: introduzca el ID de su banco, guarde y pulse «Conectar mi banco».',
  },
  pending: {
    en: 'Waiting for your approval on your bank website.',
    fr: 'En attente de votre accord sur le site de votre banque.',
    de: 'Warten auf Ihre Zustimmung auf der Website Ihrer Bank.',
    es: 'Esperando su autorización en la web de su banco.',
  },
  expired: (bank) => ({
    en: `Access to ${bank} expired: click "Connect my bank" again.`,
    fr: `L'accès à ${bank} a expiré : cliquez à nouveau sur « Connecter ma banque ».`,
    de: `Der Zugriff auf ${bank} ist abgelaufen: Klicken Sie erneut auf „Meine Bank verbinden“.`,
    es: `El acceso a ${bank} ha caducado: pulse de nuevo «Conectar mi banco».`,
  }),
  rejected: (bank) => ({
    en: `The connection to ${bank} was not approved: try again.`,
    fr: `La connexion à ${bank} n'a pas été validée : réessayez.`,
    de: `Die Verbindung zu ${bank} wurde nicht bestätigt: Versuchen Sie es erneut.`,
    es: `La conexión con ${bank} no se ha aprobado: inténtelo de nuevo.`,
  }),
  connectionOk: (links, accounts) => ({
    en: `GoCardless OK: ${links} bank(s) connected, ${accounts} account(s).`,
    fr: `GoCardless OK : ${links} banque(s) connectée(s), ${accounts} compte(s).`,
    de: `GoCardless OK: ${links} Bank(en) verbunden, ${accounts} Konto/Konten.`,
    es: `GoCardless OK: ${links} banco(s) conectado(s), ${accounts} cuenta(s).`,
  }),
  unlinked: (count) => ({
    en: `${count} bank connection(s) removed.`,
    fr: `${count} connexion(s) bancaire(s) supprimée(s).`,
    de: `${count} Bankverbindung(en) entfernt.`,
    es: `${count} conexión(es) bancaria(s) eliminada(s).`,
  }),
  noInstitution: (country, search) => ({
    en: `No bank found in ${country}${search ? ` for "${search}"` : ''}.`,
    fr: `Aucune banque trouvée en ${country}${search ? ` pour « ${search} »` : ''}.`,
    de: `Keine Bank in ${country} gefunden${search ? ` für „${search}“` : ''}.`,
    es: `Ningún banco encontrado en ${country}${search ? ` para «${search}»` : ''}.`,
  }),
  institutions: (list, more) => ({
    en: `Copy the ID into "Bank ID": ${list}${more ? ` (+${more} more, refine the search)` : ''}`,
    fr: `Copiez l'identifiant dans « Identifiant de la banque » : ${list}${more ? ` (+${more} autres, affinez la recherche)` : ''}`,
    de: `Kopieren Sie die ID in „Bank-ID“: ${list}${more ? ` (+${more} weitere, Suche verfeinern)` : ''}`,
    es: `Copie el ID en «ID del banco»: ${list}${more ? ` (+${more} más, afine la búsqueda)` : ''}`,
  }),
  refreshed: (refreshed, skipped) => ({
    en: `${refreshed} balance(s) refreshed${skipped ? `, ${skipped} skipped (bank quota)` : ''}.`,
    fr: `${refreshed} solde(s) actualisé(s)${skipped ? `, ${skipped} ignoré(s) (quota de la banque)` : ''}.`,
    de: `${refreshed} Kontostand/-stände aktualisiert${skipped ? `, ${skipped} übersprungen (Bankkontingent)` : ''}.`,
    es: `${refreshed} saldo(s) actualizado(s)${skipped ? `, ${skipped} omitido(s) (cuota del banco)` : ''}.`,
  }),
};
