# GoCardless Bank Account Data

Zeigen Sie die Kontostände Ihrer europäischen Bankkonten in Gladys an, über den kostenlosen Open-Banking-Dienst **GoCardless Bank Account Data** (früher Nordigen). Jedes Konto wird ein Gladys-Gerät mit seinem Kontostand und seinem verfügbaren Betrag, mit Verlauf, nutzbar in Ihren Szenen und Dashboards.

Die Integration **liest** nur Kontostände: Sie kann niemals eine Zahlung ausführen. Sie erreicht GoCardless über das Internet (Cloud).

## Voraussetzungen

- Ein kostenloses Konto im [Portal GoCardless Bank Account Data](https://bankaccountdata.gocardless.com/).
- Eine von GoCardless unterstützte Bank: über 2.000 Banken im Europäischen Wirtschaftsraum und im Vereinigten Königreich (Belgien, Bulgarien, Dänemark, Deutschland, Estland, Finnland, Frankreich, Griechenland, Irland, Island, Italien, Kroatien, Lettland, Liechtenstein, Litauen, Luxemburg, Malta, Niederlande, Norwegen, Österreich, Polen, Portugal, Rumänien, Schweden, Slowakei, Slowenien, Spanien, Tschechien, Ungarn, Vereinigtes Königreich, Zypern).

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **GoCardless Bank Account Data** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

### 1. GoCardless-Secrets

1. Öffnen Sie im GoCardless-Portal **User secrets** und erstellen Sie ein Secret.
2. Kopieren Sie dessen **Secret ID** und **Secret Key** in den Tab **Konfiguration** der Integration und speichern Sie.
3. Klicken Sie auf **Verbindung testen**: Die Meldung bestätigt, dass GoCardless die Secrets akzeptiert.

### 2. Eine Bank verbinden

1. Klicken Sie auf **Meine Bank finden**, wählen Sie Ihr Land und geben Sie einen Teil des Banknamens ein: Die Meldung listet die passenden Banken mit ihrer ID auf (zum Beispiel `SANDBOXFINANCE_SFIN0000`, die Testbank von GoCardless).
2. Fügen Sie die ID in **Bank-ID** ein und speichern Sie.
3. Klicken Sie auf **Meine Bank verbinden**: Die Website Ihrer Bank öffnet sich. Melden Sie sich an und bestätigen Sie den Zugriff. Am Ende landen Sie auf der Gladys-Website: Schließen Sie diesen Tab, die Integration erkennt die Bestätigung innerhalb weniger Sekunden von selbst.
4. Öffnen Sie den Tab **Erkennung**: Pro Konto erscheint ein Gerät. Fügen Sie die gewünschten hinzu.

Wiederholen Sie dies für jede Bank. Der Zugriff gilt für die gewählte **Zugriffsdauer** (standardmäßig 90 Tage, begrenzt durch die Bank, oft 90 oder 180 Tage). Läuft er ab, klicken Sie erneut auf **Meine Bank verbinden** mit derselben Bank: Die vorhandenen Geräte und ihr Verlauf bleiben erhalten.

**Alle Banken trennen** entfernt alle Bankzugriffe, in Gladys und bei GoCardless.

### Aktualisierungsintervall

Banken erlauben etwa **4 Abfragen des Kontostands pro Tag und Konto**. Die Kontostände werden standardmäßig alle **6 Stunden** gelesen (zwischen 6 und 24 Stunden). Lehnt eine Bank eine Abfrage wegen ihres Kontingents ab, wartet die Integration die von der Bank angegebene Zeit, bevor sie es erneut versucht.

## Geräte

Jedes Konto ist ein Gerät, benannt nach der Bank, dem Kontonamen und der maskierten IBAN (`DE89 •••• 3000`), mit zwei Funktionen:

- **Balance** (Kontostand): der gebuchte Saldo;
- **Available balance** (verfügbarer Betrag): was sofort ausgegeben werden kann (mit Dispositionskredit oder vorgemerkten Umsätzen, je nach Bank).

Die Einheit folgt der Kontowährung (Euro, Dollar, Pfund Sterling; andere Währungen werden ohne Einheit angezeigt). Die Werte werden für Diagramme im Verlauf gespeichert.

## Szenen und Dashboards

### Szenen-Auslöser

- **Kontostand geändert**: Eine regelmäßige Abfrage hat einen neuen Kontostand gefunden. Filter nach Konto und Richtung (Geldeingang / Geldausgang). Variablen: Konto, neuer Kontostand, vorheriger Kontostand, Änderung, Währung.
- **Bankzugriff läuft bald ab**: ausgelöst 7 Tage und dann 1 Tag vor Ablauf des Zugriffs auf eine Bank. Filter nach Stufe. Variablen: Bank, verbleibende Tage, Ablaufdatum. Praktisch als Erinnerung zur Verlängerung.
- **Bankzugriff abgelaufen**: Der Zugriff ist abgelaufen oder wurde bei der Bank widerrufen, die Kontostände werden nicht mehr aktualisiert. Variable: Bank.

Um auf einen Schwellenwert zu reagieren („Kontostand unter 100 €“), verwenden Sie den Standard-Auslöser **Gerätezustand** auf der Funktion **Balance**.

### Szenen-Aktionen

- **Kontostände aktualisieren**: liest die Kontostände jetzt (ein Konto oder alle). Ein vor weniger als 30 Minuten gelesenes Konto wird übersprungen, um das Bankkontingent zu schonen. Ergebnisse: aktualisierte, übersprungene, fehlgeschlagene Konten. Diese Aktualisierung löst die obigen Auslöser nie aus: Eine Szene kann sich nicht selbst in einer Schleife aufrufen.
- **Kontostand abrufen**: gibt den letzten bekannten Kontostand eines Kontos an die folgenden Aktionen weiter, ohne die Bank abzufragen. Ergebnisse: Konto, Kontostand bekannt, Kontostand, verfügbarer Betrag, Währung, abgerufen am. Zum Beispiel, um den Kontostand in eine von der Szene gesendete Nachricht einzufügen.

### Dashboard-Widget

Das Widget **Kontostände** zeigt den Kontostand von bis zu 6 Konten, die verbleibenden Tage jedes Bankzugriffs (orange unter 7 Tagen, rot nach Ablauf), die Zeit der letzten Abfrage und einen Knopf **Aktualisieren**.

## Datenschutz

- Die Secrets werden nur an GoCardless gesendet und nie in die Logs geschrieben.
- Die IBAN verlässt die Integration nie im Klartext: Die Geräte zeigen nur ihre ersten und letzten 4 Zeichen, die internen Kennungen verwenden einen Hash.
- GoCardless gewährt auch Zugriff auf die Umsätze (Standardumfang); diese Integration liest sie nicht.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-gocardless-bank-account-data/issues).
