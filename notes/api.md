# Modalità API

I comandi di `packages/secrez` restituiscono un risultato, oltre a stamparlo. Una GUI futura dipende dal pacchetto `secrez` e chiama quegli stessi comandi. Non ricostruisce `ls`, `cat` e gli altri sopra `InternalFs`.

Questa nota copre solo l'ingresso nuovo. Il repo della GUI si apre dopo, quando i comandi del primo gruppo restituiscono l'oggetto e la CLI stampa come prima.

## Due ingressi

Il metodo del comando restituisce l'oggetto. `exec` lo stampa come oggi e poi chiama `prompt.run()`.

L'app chiama il metodo. Non chiama `exec`: `exec` rilancia il prompt. La CLI continua a passare da `exec`, e chi sta nel terminale vede le stesse righe, gli stessi colori e le stesse domande.

Il testo formattato resta nella stampa. `ls -l` oggi torna le righe già allineate con gli spazi: quelle righe le produce `exec`. Il metodo torna le voci.

## Formato

Uguale per ogni comando.

```javascript
{ ok: true, data: {} }
{ ok: false, error: { message: "" } }
```

`data` dipende dal comando. `message` è la stringa che `exec` stampa in rosso. Il `try/catch` sta nel metodo, così chi chiama il metodo riceve `ok: false` e non un'eccezione.

Niente colori, niente colonne, niente testo già impaginato dentro `data`.

## Primo gruppo

Comandi che non fanno domande.

`ls` torna `{ entries: [{ name, type, size, created, updated, versions }] }`. Con `-d` torna i nomi dei dataset. Senza `-l` ogni voce ha almeno `name` e `type`. La barra delle directory e l'allineamento delle colonne restano in `exec`.

`cat` ha già i campi. `data` è `{ entries: [{ name, type, ts, content }] }`. Il testo va in `content`. Un binario ha `type` e non infila i byte in `content`. Le versioni assenti restano un elenco di hash, non la riga gialla.

`pwd` torna `{ path }`. Il metodo oggi restituisce già il path: l'involucro glielo mette intorno.

`cd` torna `{ path }`, il percorso in cui si è arrivati. Un file al posto di una directory è `ok: false`, con il messaggio che oggi è rosso.

`help` resta un percorso della CLI. Il primo gruppo non lo espone nell'oggetto.

## Cosa resta com'è

- L'output di `exec`, verificato dai test che leggono lo stdout.
- `prompt.run()` solo dentro `exec`.
- Signup, signin e il vault. La modalità API non apre un server e non cambia il formato dei file.

I test nuovi leggono l'oggetto. Un comando del primo gruppo è pronto quando le due suite passano: stdout identico a prima, oggetto come descritto qui.

## Domande, dopo

`rm`, `mv`, `touch`, `edit` e `conf` chiedono conferma o un testo con `useConfirm`, `useInput`, `useSelect` e `useEditor`. Entrano quando il primo gruppo è stabile.

La risposta non sta nell'oggetto del risultato. L'app passa la sua implementazione di quei quattro metodi, la finestra risponde, il comando prosegue. È lo stesso punto in cui i test sostituiscono il terminale. Fino ad allora le domande le fa la CLI.

## Poi, un altro repo

A primo gruppo verde si crea il repo della GUI. Dipende da `secrez`. Un processo tiene la sessione, la finestra chiede i comandi e riceve `data`. La chiave non va alla finestra. Nessuna porta in ascolto.

Quel repo non fa parte di questa modifica.
