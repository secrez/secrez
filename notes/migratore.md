# Migratore del vault

Un comando solo, `@secrez/js2rust`. JavaScript apre il vault di oggi e consegna a Rust l'ultima versione di ogni file ancora presente. Rust scrive un vault nuovo in un'altra cartella. Le due app non condividono directory né repo, e il formato Rust può cambiare tutto ciò che oggi sta nel formato JavaScript.

## Due cartelle, due vite

L'origine resta `~/.secrez` e l'app JavaScript continua ad aprirla, versioni vecchie comprese. La destinazione arriva con `--to` e, se manca, è `~/.secrez-rust`. Il migratore non scrive mai dentro l'origine. Il repo del vault nuovo si inizia da zero, dopo la migrazione.

## Cosa si porta

JavaScript fa da lettore, perché conosce già legacy, tombstone e recupero. Di ogni file passa solo il contenuto corrente. Una versione precedente resta leggibile aprendo l'app JavaScript.

| Entra in `~/.secrez-rust`                                    | Resta solo in `~/.secrez`                                |
| ------------------------------------------------------------ | -------------------------------------------------------- |
| L'ultimo contenuto di ogni file presente                     | Le versioni precedenti di quello stesso file             |
| Directory e path, dataset per dataset                        | I nomi cifrati, gli indici e i blob vecchi               |
| Il trash, come stato attuale di quei file                    | I file cancellati del tutto, rimasti solo come tombstone |
| Un path ricreato e, se c'è, il file omonimo ancora nel trash | La storia git del vault JavaScript                       |

Il trash è incluso perché è dato attuale, non storia. Ogni file, lì come altrove, porta una sola versione: l'ultima.

## Regole del formato nuovo

Valgono per il vault Rust da qui in avanti. Non devono assomigliare al formato JavaScript.

- Un blob si scrive una volta e non si modifica. Una modifica, dopo la migrazione, è sempre un blob nuovo.
- Anche l'indice è un file immutabile. Un cambiamento scrive un indice nuovo. Vale il più recente, non l'ordine di git.
- L'identità è l'id del blob, non il path. Cancellare e ricreare lo stesso path produce due id.
- Uno spostamento non ricifra il blob. Cambia l'indice, che dice dove vive quell'id.
- Le cartelle sono distinte. JavaScript apre solo `~/.secrez`. Rust apre solo il vault nuovo. Il percorso sbagliato viene rifiutato.

## Come passa il contenuto

Un solo processo, senza il prompt dei comandi. I due percorsi arrivano da riga di comando. La password si legge senza eco. Le iterazioni PBKDF2 servono solo per aprire il vault JavaScript: se sono in `env.json` si usano quelle, se il comando riceve `--iterations` si usano quelle, altrimenti si chiede il numero. Non vengono copiate nel vault Rust, che deriva la chiave con Argon2id. Poi il comando percorre i file presenti e per ciascuno passa a Rust dataset, path e byte dell'ultima versione. Rust cifra e scrive in una directory temporanea dentro la destinazione.

La cifratura dei file è NaCl `secretbox` (XSalsa20-Poly1305), in Rust tramite dryoc.

Il testo in chiaro non finisce su disco e non passa da un JSON intermedio. Rust azzera il buffer dopo aver cifrato. Il crate è `secrez-vault`: lo usa il migratore, tramite un addon, e lo userà la futura app Rust senza Node. Il prompt dei comandi arriva solo con quell'app, quando si naviga il vault nuovo.

Se la destinazione esiste e non è vuota, se la password o le iterazioni non aprono il vault, se un file non si decifra o se il manifesto non coincide, il comando cancella la directory temporanea e esce. Non chiede come proseguire.

## Passi del comando

1. Riceve `--from` e `--to`. Se `--to` manca, usa `~/.secrez-rust`. Se la destinazione esiste e non è vuota, si ferma.
2. Legge la password senza eco.
3. Risolve le iterazioni PBKDF2 del vault di origine: `env.json`, altrimenti `--iterations`, altrimenti una domanda. Se il vault non si apre, si ferma.
4. JavaScript percorre i file e tiene solo l'ultima versione.
5. Rust scrive blob e indice in una directory temporanea. `~/.secrez` resta intatto.
6. Rust rilegge e costruisce un manifesto: dataset, path, impronta del contenuto. Nessun testo in chiaro.
7. JavaScript confronta il manifesto con l'elenco percorso. Se non coincide, cancella la temporanea e esce con errore.
8. JavaScript pubblica la temporanea come vault di destinazione. Nessun `git init`, nessun commit.

## Tre fasi, e poi ci si ferma

1. **Il crate, senza Node.** Crea un vault vuoto, aggiunge blob immutabili, scrive un indice, rilegge l'albero. I test usano testo noto. Qui si fissa il formato Rust, libero da quello JavaScript.
2. **Il comando.** `@secrez/js2rust` riceve `--from` e `--to` e scrive solo le ultime versioni. Addon nativo, stesso crate. Il repo nuovo lo crei tu, in quella cartella, quando il confronto è riuscito.
3. **Le prove.** Un vault di test con due dataset, un file che ha versioni vecchie, un file nel trash e un path cancellato e ricreato. Nel vault Rust ogni path ha un solo contenuto, quello corrente. Poi lo stesso confronto su una copia di un vault reale.

## Package

Un Cargo workspace, non la mappa dei pacchetti JavaScript. All'inizio esistono `secrez-vault` e l'addon di `@secrez/js2rust`. `crypto`, `fs` e il prompt restano moduli finché un secondo programma non deve usarli da solo.

## Resta da scegliere

La password è la stessa frase. La derivazione può cambiare, perché i due vault non devono più essere compatibili. La proposta è Argon2id per `~/.secrez-rust`, lasciando PBKDF2 dov'è, in `~/.secrez`.
