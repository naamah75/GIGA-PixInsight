# Distribuzione GIGA per PixInsight

L’anteprima 0.8.2 è destinata a Windows x64 e PixInsight 1.9.6. Il catalogo è nella cartella updates del ramo main. Il file GIGAControlCenter.js ha l’identificativo stabile GIGAControlCenter per CodeSign.

## Generare la cartella di distribuzione

Usa Windows x64, PowerShell 7, .NET Framework 4, Node.js 24 e Python 3.11 o successivo. Avvia i comandi nella radice di un checkout pulito. Archivia l’eventuale cartella dist/GIGA precedente prima di creare una nuova versione. Il comando di staging non la sostituisce.

```powershell
npm.cmd ci
npm.cmd run build
node --test --test-timeout=20000 test/*.test.mjs
./scripts/windows/stage-giga.ps1
```

La cartella di lavoro è `dist/GIGA/src/scripts/GIGAControlCenter`. Contiene il pannello, il monitor, il watcher privato e le dipendenze del worker. Controlla che l’installazione di prova non dipenda dal checkout originale. Il monitor usa il percorso dell’eseguibile. Il pannello risolve la propria cartella in fase di esecuzione.

Per una nuova anteprima senza firma esegui il comando seguente con una versione ancora libera.

```powershell
python scripts/windows/build-update.py --version 0.8.3
```

## Successiva release firmata

1. Prepara una nuova versione. Con PixInsight CodeSign firma il file **dist/GIGA/src/scripts/GIGAControlCenter/GIGAControlCenter.js** e verifica che sia comparso GIGAControlCenter.xsgn nella stessa cartella.
2. Usa `python scripts/windows/build-update.py --version 0.8.3 --signed` al posto del comando per l’anteprima. Questa opzione include il file di firma già esistente. Non genera una firma.
3. In CodeSign seleziona **Add Files → Repository information files** e firma **updates/updates.xri** dopo aver generato lo ZIP. Verifica entrambe le firme in PixInsight. Il monitor Windows è un eseguibile separato. La firma CPD dello script non è una firma Authenticode dell’eseguibile.
4. Verifica che il catalogo richiami il nuovo ZIP e che il digest coincida. Pubblica prima il pacchetto o pubblicalo insieme al catalogo. Confronta i byte remoti dopo la propagazione della cache di GitHub Raw.
5. Conserva chiavi e password fuori dal repository. Evita modifiche al catalogo dopo la firma. Se cambia il contenuto ripeti la sequenza di preparazione, firma e verifica.

Il ramo pubblico conserva la base Git di [pixinsight-mcp](https://github.com/aescaffre/pixinsight-mcp) e il suo avviso MIT. La pubblicazione iniziale riunisce le modifiche GIGA in un solo commit sopra la base upstream. I contributi preflight e target intake derivano da [pixinsight-connector-skills](https://github.com/mxcoppell/pixinsight-connector-skills) con licenze incluse. TypeScript è redistribuito nello ZIP con licenza e avvisi.
