# chat

Piano per la 2.3.0.

`chat` è la conversazione fra due utenti Secrez già presenti in Contacts. Il collegamento si assume funzionante: l'indirizzo si passa fuori da Secrez, come già avviene per le chiavi pubbliche. Il pacchetto ascolta o chiama quell'indirizzo.

Lo scambio usa l'identità `v5$` e lo stesso schema ibrido dell'export verso un altro account: X25519 insieme a ML-KEM-768, e firme Ed25519 insieme a ML-DSA-65. Una chiave `box$sign` non entra nella chat.

## Confini

Entra in questa release:

- un pacchetto `@secrez/chat`
- un comando `chat` dentro il prompt di Secrez
- una chat alla volta, con un solo contatto
- i messaggi della sessione in corso, mostrati a schermo

Resta per dopo:

- attraversare il NAT, una DHT, un tracker, un hub, una VPN
- consegnare un messaggio a chi non è in linea
- più contatti nella stessa schermata
- salvare la conversazione nel vault
- scambiare le chiavi pubbliche

Courier, hub, tunnel e tls restano fuori dal monorepo.

## Pezzi

`@secrez/chat` non apre il vault e non riceve chiavi private. Dipende da `@secrez/crypto`. Non dipende da `@secrez/core` né dal comando.

All'avvio riceve:

- la propria identità pubblica, nella forma `v5$box$sign$kem$pqsign$checksum` restituita da `getPublicKey()`
- una funzione `sign(message)` che il comando ricava da `Secrez.signExport` e che restituisce `{ signature, pqSignature }`
- l'elenco delle identità ammesse, ciascuna la stringa intera `v5$`

In ascolto l'elenco contiene l'identità del contatto scelto. In chiamata contiene l'identità di chi si sta raggiungendo. Prima di usarla, ogni identità deve passare `Crypto.isExchangePublicKey`: versione 5 e checksum valido. Una chiave `box$sign`, o una `v5$` senza checksum corrispondente, viene rifiutata. L'ammissione confronta la stringa intera.

La verifica della firma usa entrambe le metà pubbliche. Ed25519 si verifica con `Crypto.getSignPublicKeyFromSecretPublicKey` e `Crypto.verifySignature`. ML-DSA-65 si verifica con il campo `pqsign` e `Crypto.verifyMlDsa`. Una sola delle due firme valida non basta.

Il comando sta in `packages/secrez/src/commands/Chat.js`. Il loader lo registra come `chat`. Lui legge il contatto da `ContactManager`. Se il contatto ha ancora la chiave vecchia, si ferma e chiede di aggiornarla, come fa l'export. Poi passa a `@secrez/chat` solo identità e `sign`, e traduce l'identità verificata nel nome da stampare.

## Handshake

Ogni messaggio sul socket è un frame: 4 byte di lunghezza big-endian e poi UTF-8. Un frame più lungo di 64 KiB chiude la connessione. Un frame di handshake con l'identità `v5$` e la firma ML-DSA-65 resta sotto quel limite. L'handshake deve finire in pochi secondi, altrimenti il socket si chiude.

Nel transcript, in quest'ordine, separati da un newline, senza spazi aggiunti:

1. `secrez-chat-1`
2. nonce di chi ascolta, 32 byte, base64
3. nonce di chi chiama, 32 byte, base64
4. identità pubblica di chi ascolta
5. identità pubblica di chi chiama
6. chiave effimera X25519 di chi ascolta, base64
7. chiave effimera X25519 di chi chiama, base64
8. chiave effimera ML-KEM-768 di chi ascolta, base64
9. ciphertext ML-KEM-768 prodotto da chi chiama, base64

Le chiavi effimere X25519 si generano con `Crypto.generateBoxKeyPair`. La coppia ML-KEM-768 effimera si genera con `Crypto.generateMlKemKeyPair`. I nonce con `Crypto.randomBytes(32)`.

Ordine dei frame:

1. Chi ascolta manda il proprio nonce, la propria chiave effimera X25519 e la propria chiave effimera ML-KEM-768. Non manda l'identità pubblica e non firma.
2. Chi chiama incapsula verso la chiave ML-KEM-768 appena ricevuta. Poi manda il proprio nonce, la propria chiave effimera X25519, il ciphertext, la propria identità pubblica e le due firme del transcript. L'identità di chi ascolta la conosce già: è quella per cui ha aperto la chiamata, ed entra nel transcript prima della firma.
3. Chi ascolta verifica entrambe le firme. Poi controlla che l'identità intera sia nell'elenco. Se una verifica fallisce, chiude il socket senza chiamare `sign`.
4. Se l'identità è ammessa, chi ascolta manda la propria identità pubblica e le due firme dello stesso transcript.
5. Chi chiama accetta solo se l'identità ricevuta è quella che voleva raggiungere e se entrambe le firme tornano.

La chiave di canale si ricava dai due segreti effimeri. Il segreto X25519 è `Crypto.getSharedSecret` fra la chiave effimera X25519 altrui e la propria chiave effimera privata. Il segreto ML-KEM-768 lo ottiene chi chiama dall'incapsulamento, e chi ascolta con `Crypto.decapsulateMlKem` sulla propria chiave effimera privata. Poi:

- l'info di HKDF è lo SHA3 del transcript, perché il transcript con le chiavi post-quantum supera la lunghezza utile di HKDF
- la chiave è HKDF-SHA256 dei due segreti concatenati, con salt uguale alla chiave effimera X25519 di chi ascolta, e quella info, lunga 32 byte

Poi si azzerano le private effimere e i due segreti condivisi. I messaggi successivi usano `Crypto.encrypt` e `Crypto.decrypt` con la chiave di canale. Alla chiusura del socket si azzera anche quella chiave.

Il testo in chiaro di un messaggio di chat è il numero di sequenza in decimale, un newline, e il testo. Il contatore parte da 1 e cresce di uno. Un contatore che non è il successivo atteso fa scartare il messaggio e chiudere il socket.

## Schermata

Il comando prende il prompt per tutta la durata della chat. Usa un readline suo e non mette in pausa quello principale: alla fine chiama `prompt.run()`, come gli altri comandi. Una riga in arrivo ridisegna la riga che si sta scrivendo, così le due non si mescolano.

Prima dell'handshake il comando scrive una sola riga di stato. Dopo, lo schermo è:

```
Bob: Ciao sono stato al mare.
me: Mi fa piacere.
```

`Bob` è il nome locale del contatto la cui identità ha firmato la sessione. `me` lo aggiunge il comando sulle righe partite da qui, e non viene inviato. Sull'altro schermo compare il nome con cui quell'utente è salvato lì. Un'identità verificata diversa dal contatto scelto all'avvio non produce una riga.

Una riga composta da `.q` chiude la chat e non viene inviata. Ctrl-C durante la chat torna al prompt di Secrez e non esce dal programma. Il vault resta aperto.

Forma del comando:

- `chat -l bob` ascolta. Stampa l'indirizzo su cui è in ascolto. L'utente lo comunica a Bob fuori da Secrez.
- `chat bob indirizzo:porta` chiama Bob a quell'indirizzo.

Senza `-l` e senza indirizzo il comando non parte.

## Tappe

1. Pacchetto `@secrez/chat`, versione `0.1.0`, `engines` come gli altri (`node >= 24.22.1`). Moduli `handshake` e `session`, test con due socket in locale. I test coprono: handshake completo, identità assente dall'elenco chiusa senza chiamate a `sign`, chiave `box$sign` rifiutata, checksum `v5$` non valido, una sola delle due firme valida, transcript rifatto con un nonce nuovo, ciphertext ML-KEM manomesso, messaggio manomesso, contatore ripetuto.
2. Dipendenza del comando `secrez` dal pacchetto. `Chat.js`, help, e test del comando: il nome stampato viene dal contatto, un contatto con la chiave vecchia ferma il comando, `me` non esce sul filo, `.q` rende il prompt.
3. In `bin/publish-changed-packages.js`, pubblicare `chat` prima di `secrez`. Voce nel changelog di `secrez` nella release in cui il comando arriva.

## Verifica manuale

Due vault già passati all'identità `v5$`, ciascuno con l'altro fra i contatti. Uno lancia `chat -l`, l'altro `chat` verso l'indirizzo stampato. Le righe compaiono con il nome locale. Un contatto con la chiave `box$sign` ferma il comando prima della chat. Un'identità non ammessa viene chiusa e non compare testo. `.q` riporta al prompt normale.
