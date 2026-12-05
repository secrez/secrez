# bitCreek

Piano per una release futura. Non fa parte della 2.2.0.

bitCreek è la chat fra due utenti Secrez già presenti in Contacts. Il collegamento si assume funzionante: l'indirizzo si passa fuori da Secrez, come già avviene per le chiavi pubbliche. Il pacchetto ascolta o chiama quell'indirizzo.

## Confini

Entra in questa release:

- un pacchetto `@secrez/bitcreek`
- un comando `bitcreek` dentro il prompt di Secrez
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

`@secrez/bitcreek` non apre il vault e non riceve chiavi private. Dipende da `@secrez/crypto`. Non dipende da `@secrez/core` né dal comando.

All'avvio riceve:

- la propria chiave pubblica, nella forma `box$sign` già usata da `getPublicKey()`
- una funzione `sign(message)` che il comando ricava da `Secrez.signMessage`
- l'elenco delle chiavi ammesse, ciascuna la stringa intera `box$sign`

In ascolto l'elenco contiene la chiave del contatto scelto. In chiamata contiene la chiave di chi si sta raggiungendo. La verifica della firma usa la metà `sign`, tramite `Crypto.getSignPublicKeyFromSecretPublicKey` e `Crypto.verifySignature`. L'ammissione confronta la stringa intera.

Il comando sta in `packages/secrez/src/commands/Bitcreek.js`. Il loader lo registra come `bitcreek`. Lui legge il contatto da `ContactManager`, passa a bitCreek solo chiavi e `sign`, e traduce la chiave verificata nel nome da stampare.

## Handshake

Ogni messaggio sul socket è un frame: 4 byte di lunghezza big-endian e poi UTF-8. Un frame più lungo di 64 KiB chiude la connessione. L'handshake deve finire in pochi secondi, altrimenti il socket si chiude.

Nel transcript, in quest'ordine, separati da un newline, senza spazi aggiunti:

1. `secrez-bitcreek-1`
2. nonce di chi ascolta, 32 byte, base64
3. nonce di chi chiama, 32 byte, base64
4. chiave pubblica di chi ascolta
5. chiave pubblica di chi chiama
6. chiave effimera X25519 di chi ascolta, base64
7. chiave effimera X25519 di chi chiama, base64

Le chiavi effimere si generano con `tweetnacl.box.keyPair`. I nonce con `Crypto.randomBytes(32)`.

Ordine dei frame:

1. Chi ascolta manda il proprio nonce e la propria chiave effimera. Non manda la chiave pubblica e non firma.
2. Chi chiama manda il proprio nonce, la propria chiave effimera, la propria chiave pubblica e la firma del transcript. La chiave di chi ascolta la conosce già: è quella per cui ha aperto la chiamata, ed entra nel transcript prima della firma.
3. Chi ascolta verifica la firma con la metà `sign` dichiarata. Poi controlla che la chiave intera sia nell'elenco. Se una delle due fallisce, chiude il socket senza chiamare `sign`.
4. Se la chiave è ammessa, chi ascolta manda la propria chiave pubblica e la firma dello stesso transcript.
5. Chi chiama accetta solo se la chiave ricevuta è quella che voleva raggiungere e la firma torna.

La chiave di canale è `Crypto.getSharedSecret` fra la chiave effimera altrui e la propria chiave effimera privata. Poi le due private effimere si azzerano. I messaggi successivi usano `Crypto.boxEncrypt` e `Crypto.boxDecrypt` con quel segreto condiviso (`box.after`). Alla chiusura del socket si azzera anche il segreto condiviso.

Il testo in chiaro di un messaggio di chat è il numero di sequenza in decimale, un newline, e il testo. Il contatore parte da 1 e cresce di uno. Un contatore che non è il successivo atteso fa scartare il messaggio e chiudere il socket.

## Schermata

Il comando prende il prompt per tutta la durata della chat. Usa un readline suo e non mette in pausa quello principale: alla fine chiama `prompt.run()`, come gli altri comandi. Una riga in arrivo ridisegna la riga che si sta scrivendo, così le due non si mescolano.

Prima del handshake il comando scrive una sola riga di stato. Dopo, lo schermo è:

```
Bob: Ciao sono stato al mare.
me: Mi fa piacere.
```

`Bob` è il nome locale del contatto la cui chiave ha firmato la sessione. `me` lo aggiunge il comando sulle righe partite da qui, e non viene inviato. Sull'altro schermo compare il nome con cui quell'utente è salvato lì. Una chiave verificata diversa dal contatto scelto all'avvio non produce una riga.

Una riga composta da `.q` chiude la chat e non viene inviata. Ctrl-C durante la chat torna al prompt di Secrez e non esce dal programma. Il vault resta aperto.

Forma del comando:

- `bitcreek -l bob` ascolta. Stampa l'indirizzo su cui è in ascolto. L'utente lo comunica a Bob fuori da Secrez.
- `bitcreek bob indirizzo:porta` chiama Bob a quell'indirizzo.

Senza `-l` e senza indirizzo il comando non parte.

## Tappe

1. Pacchetto `@secrez/bitcreek`, versione `0.1.0`, `engines` come gli altri (`node >= 22.23.4`). Moduli `handshake` e `session`, test con due socket in locale. I test coprono: handshake completo, chiave assente dall'elenco chiusa senza chiamate a `sign`, firma non valida, transcript rifatto con un nonce nuovo, messaggio manomesso, contatore ripetuto.
2. Dipendenza del comando `secrez` dal pacchetto. `Bitcreek.js`, help, e test del comando: il nome stampato viene dal contatto, `me` non esce sul filo, `.q` rende il prompt.
3. In `bin/publish-changed-packages.js`, pubblicare `bitcreek` prima di `secrez`. Voce nel changelog di `secrez` nella release in cui il comando arriva.

## Verifica manuale

Due vault, ciascuno con l'altro fra i contatti. Uno lancia `bitcreek -l`, l'altro `bitcreek` verso l'indirizzo stampato. Le righe compaiono con il nome locale. Una chiave non ammessa viene chiusa e non compare testo. `.q` riporta al prompt normale.
