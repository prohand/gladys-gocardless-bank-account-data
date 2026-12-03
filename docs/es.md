# GoCardless Bank Account Data

Muestre en Gladys los saldos de sus cuentas bancarias europeas, gracias al servicio de open banking gratuito **GoCardless Bank Account Data** (antes Nordigen). Cada cuenta se convierte en un dispositivo de Gladys con su saldo y su saldo disponible, guardados en el historial, utilizables en sus escenas y paneles.

La integración solo **lee** los saldos: nunca puede realizar un pago. Accede a GoCardless por Internet (nube).

## Antes de empezar

- Una cuenta gratuita en el [portal GoCardless Bank Account Data](https://bankaccountdata.gocardless.com/).
- Un banco compatible con GoCardless: más de 2000 bancos del Espacio Económico Europeo y del Reino Unido (Alemania, Austria, Bélgica, Bulgaria, Chequia, Chipre, Croacia, Dinamarca, Eslovaquia, Eslovenia, España, Estonia, Finlandia, Francia, Grecia, Hungría, Irlanda, Islandia, Italia, Letonia, Liechtenstein, Lituania, Luxemburgo, Malta, Noruega, Países Bajos, Polonia, Portugal, Reino Unido, Rumanía, Suecia).

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **GoCardless Bank Account Data** y pulse **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

### 1. Secretos de GoCardless

1. En el portal de GoCardless, abra **User secrets** y cree un secreto.
2. Copie su **secret ID** y su **secret key** en la pestaña **Configuración** de la integración y guarde.
3. Pulse **Probar la conexión**: el mensaje confirma que GoCardless acepta los secretos.

### 2. Conectar un banco

1. Pulse **Buscar mi banco**, elija su país y escriba parte del nombre del banco: el mensaje lista los bancos que coinciden con su ID (por ejemplo `SANDBOXFINANCE_SFIN0000`, el banco de pruebas de GoCardless).
2. Pegue el ID en **ID del banco** y guarde.
3. Pulse **Conectar mi banco**: se abre la web de su banco. Identifíquese y autorice el acceso. Al final llegará a la web de Gladys: cierre esa pestaña, la integración detecta sola la autorización en unos segundos.
4. Abra la pestaña **Descubrimiento**: aparece un dispositivo por cuenta. Añada los que quiera.

Repita para cada banco. El acceso dura la **Duración del acceso** elegida (90 días por defecto, limitada por el banco, a menudo 90 o 180 días). Cuando caduca, pulse de nuevo **Conectar mi banco** con el mismo banco: los dispositivos existentes y su historial se conservan.

**Desconectar todos los bancos** elimina todos los accesos bancarios, en Gladys y en GoCardless.

### Intervalo de actualización

Los bancos permiten unas **4 lecturas de saldo al día por cuenta**. Los saldos se leen cada **6 horas** por defecto (entre 6 y 24 horas). Cuando un banco rechaza una lectura por su cuota, la integración espera el plazo indicado por el banco antes de reintentar.

## Dispositivos

Cada cuenta es un dispositivo con el nombre del banco, el nombre de la cuenta y el IBAN enmascarado (`ES91 •••• 1332`), con dos funciones:

- **Balance** (saldo): el saldo contable;
- **Available balance** (saldo disponible): lo que se puede gastar ahora mismo (con el descubierto o las operaciones pendientes, según el banco).

La unidad sigue la moneda de la cuenta (euro, dólar, libra esterlina; las demás monedas se muestran sin unidad). Los valores se guardan en el historial, para los gráficos.

## Escenas y paneles

### Disparadores de escena

- **Saldo bancario modificado**: una lectura periódica ha encontrado un nuevo saldo. Filtro por cuenta y por sentido (dinero recibido / dinero gastado). Variables: cuenta, nuevo saldo, saldo anterior, variación, moneda.
- **Acceso bancario a punto de caducar**: se dispara 7 días y luego 1 día antes de que caduque el acceso a un banco. Filtro por etapa. Variables: banco, días restantes, fecha de caducidad. Útil para recibir un recordatorio de renovación.
- **Acceso bancario caducado**: el acceso ha caducado o se ha revocado en el banco, los saldos dejan de actualizarse. Variable: banco.

Para reaccionar a un umbral («saldo por debajo de 100 €»), use el disparador estándar **Estado de un dispositivo** sobre la función **Balance**.

### Acciones de escena

- **Actualizar los saldos bancarios**: lee los saldos ahora (una cuenta o todas). Una cuenta leída hace menos de 30 minutos se omite, para cuidar la cuota del banco. Resultados: cuentas actualizadas, omitidas, con error. Esta actualización nunca activa los disparadores anteriores: una escena no puede entrar en bucle sobre sí misma.
- **Obtener un saldo bancario**: pasa el último saldo conocido de una cuenta a las acciones siguientes, sin llamar al banco. Resultados: cuenta, saldo conocido, saldo, saldo disponible, moneda, leído el. Por ejemplo, para incluir el saldo en un mensaje enviado por la escena.

### Widget del panel

El widget **Saldos bancarios** muestra el saldo de hasta 6 cuentas, los días restantes de cada acceso bancario (naranja por debajo de 7 días, rojo una vez caducado), la hora de la última lectura y un botón **Actualizar**.

## Privacidad

- Los secretos solo se envían a GoCardless y nunca se escriben en los registros.
- El IBAN nunca sale en claro de la integración: los dispositivos solo muestran sus 4 primeros y 4 últimos caracteres, y los identificadores internos usan una huella (hash).
- GoCardless también da acceso a los movimientos (su alcance por defecto); esta integración no los lee.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad de Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-gocardless-bank-account-data/issues).
