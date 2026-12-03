# GoCardless Bank Account Data

Affichez dans Gladys les soldes de vos comptes bancaires européens, grâce au service d'open banking gratuit **GoCardless Bank Account Data** (anciennement Nordigen). Chaque compte devient un appareil Gladys avec son solde et son solde disponible, gardés en historique, utilisables dans vos scènes et vos tableaux de bord.

L'intégration ne fait que **lire** les soldes : elle ne peut jamais faire de paiement. Elle passe par Internet pour joindre GoCardless (cloud).

## Avant de commencer

- Un compte gratuit sur le [portail GoCardless Bank Account Data](https://bankaccountdata.gocardless.com/).
- Une banque prise en charge par GoCardless : plus de 2 000 banques de l'Espace économique européen et du Royaume-Uni (Allemagne, Autriche, Belgique, Bulgarie, Chypre, Croatie, Danemark, Espagne, Estonie, Finlande, France, Grèce, Hongrie, Irlande, Islande, Italie, Lettonie, Liechtenstein, Lituanie, Luxembourg, Malte, Norvège, Pays-Bas, Pologne, Portugal, République tchèque, Roumanie, Royaume-Uni, Slovaquie, Slovénie, Suède).

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **GoCardless Bank Account Data** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

### 1. Secrets GoCardless

1. Sur le portail GoCardless, ouvrez **User secrets** et créez un secret.
2. Copiez son **secret ID** et sa **secret key** dans l'onglet **Configuration** de l'intégration, puis enregistrez.
3. Cliquez sur **Tester la connexion** : le message confirme que GoCardless accepte les secrets.

### 2. Connecter une banque

1. Cliquez sur **Trouver ma banque**, choisissez votre pays et tapez une partie du nom de la banque : le message liste les banques correspondantes avec leur identifiant (par exemple `SANDBOXFINANCE_SFIN0000`, la banque de test de GoCardless).
2. Collez l'identifiant dans **Identifiant de la banque** et enregistrez.
3. Cliquez sur **Connecter ma banque** : le site de votre banque s'ouvre. Identifiez-vous et validez l'accès. À la fin, vous arrivez sur le site de Gladys : fermez cet onglet, l'intégration détecte toute seule la validation en quelques secondes.
4. Ouvrez l'onglet **Découverte** : un appareil par compte apparaît. Ajoutez ceux que vous voulez.

Recommencez pour chaque banque. L'accès dure la **Durée de l'accès** choisie (90 jours par défaut, limitée par la banque, souvent 90 ou 180 jours). Quand il expire, cliquez à nouveau sur **Connecter ma banque** avec la même banque : les appareils existants et leur historique sont conservés.

**Déconnecter toutes les banques** supprime tous les accès bancaires, dans Gladys et chez GoCardless.

### Intervalle de rafraîchissement

Les banques autorisent environ **4 lectures de solde par jour et par compte**. Les soldes sont lus toutes les **6 heures** par défaut (entre 6 et 24 heures). Quand une banque refuse une lecture à cause de son quota, l'intégration attend le délai indiqué par la banque avant de réessayer.

## Appareils

Chaque compte est un appareil nommé d'après la banque, le nom du compte et l'IBAN masqué (`FR76 •••• 0185`), avec deux fonctionnalités :

- **Balance** (solde) : le solde comptable ;
- **Available balance** (solde disponible) : ce qui peut être dépensé tout de suite (avec le découvert ou les opérations en cours, selon la banque).

L'unité suit la devise du compte (euro, dollar, livre sterling ; les autres devises sont affichées sans unité). Les valeurs sont gardées en historique, pour les graphiques.

## Scènes et tableaux de bord

### Déclencheurs de scène

- **Solde bancaire modifié** : une lecture périodique a trouvé un nouveau solde. Filtre par compte et par sens (argent reçu / argent dépensé). Variables : compte, nouveau solde, solde précédent, variation, devise.
- **Accès bancaire bientôt expiré** : déclenché 7 jours, puis 1 jour avant l'expiration de l'accès à une banque. Filtre sur l'étape. Variables : banque, jours restants, date d'expiration. Pratique pour recevoir un rappel de renouvellement.
- **Accès bancaire expiré** : l'accès a expiré ou a été révoqué à la banque, les soldes ne sont plus mis à jour. Variable : banque.

Pour réagir à un seuil (« solde sous 100 € »), utilisez le déclencheur standard **État d'un appareil** sur la fonctionnalité **Balance**.

### Actions de scène

- **Actualiser les soldes bancaires** : lit les soldes maintenant (un compte, ou tous). Un compte lu il y a moins de 30 minutes est ignoré, pour ménager le quota de la banque. Résultats : comptes actualisés, ignorés, en échec. Cette actualisation ne déclenche jamais les déclencheurs ci-dessus : une scène ne peut pas boucler sur elle-même.
- **Lire un solde bancaire** : donne le dernier solde connu d'un compte aux actions suivantes, sans appeler la banque. Résultats : compte, solde connu, solde, solde disponible, devise, lu le. Par exemple pour mettre le solde dans un message envoyé par la scène.

### Widget de tableau de bord

Le widget **Soldes bancaires** affiche le solde de 6 comptes au plus, les jours restants pour chaque accès bancaire (orange sous 7 jours, rouge une fois expiré), l'heure de la dernière lecture et un bouton **Actualiser**.

## Confidentialité

- Les secrets ne sont envoyés qu'à GoCardless et ne sont jamais écrits dans les logs.
- L'IBAN ne sort jamais en clair de l'intégration : les appareils n'en montrent que les 4 premiers et 4 derniers caractères, et les identifiants internes utilisent une empreinte (hash).
- GoCardless donne aussi accès aux opérations (sa portée par défaut) ; cette intégration ne les lit pas.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-gocardless-bank-account-data/issues).
