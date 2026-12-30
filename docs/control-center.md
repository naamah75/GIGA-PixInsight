# GIGA Control Center per PixInsight

## Uso quotidiano

1. Apri nella finestra principale un master OSC RGB lineare già integrato e debayerizzato. Se hai anche un master SII/OIII registrato, aprilo nella stessa finestra. Le maschere mono non compaiono nell’elenco.
2. Scegli **Script → NAAMAH Systems → GIGA Control Center**. Non serve avviare il launcher Windows né il watcher generale. Il pannello è una finestra di dialogo PJSR. Per lavorare sulle immagini mentre elabori, chiudi il pannello.
3. Scegli il master Ha/OIII. Verifica oggetto, filtro e telescopio. I campi possono provenire da keyword errate o mancanti. **Analizza** mostra dimensioni e mediane RGB senza modificare la vista. Le correzioni rimangono nel file request.json del lavoro, il nome dell’oggetto serve anche alla classificazione.
4. Seleziona Natural, Dramatic e/o Deep. Per aggiungere SHO Classic scegli una seconda acquisizione SII/OIII con SII nel rosso e conferma la registrazione. Il programma verifica dimensioni e duplicati, non misura l’allineamento celeste. I proxy sono H = R, O = 0,65 G + 0,35 B sul primo master e S = R sul secondo. Il solo L-eNhance non basta per la SHO.
5. **Locale** esegue preparazione, composizione e controlli numerici. **Assistita** aggiunge un giudizio visivo Codex sulle anteprime, tramite l’account ChatGPT configurato. La critica è consultiva. Le varianti non sono approvate automaticamente.
6. Premi **Elabora**. Attendi la copia locale dei pixel e la chiusura del pannello. Ora puoi modificare la sorgente o continuare con altri lavori. Se la nuova finestra di PixInsight segnala l’uso di una cartella temporanea per lo swap, leggi e conferma l’avviso per permettere l’avvio. Lascia la seconda istanza dedicata al lavoro. CPU, GPU, memoria e disco restano condivisi.
7. Riapri il pannello per leggere lo stato e i risultati. Pausa e annullamento hanno effetto tra i comandi e non interrompono un processo RC Astro già in esecuzione. Chiudi lascia proseguire il lavoro. È ammesso un solo lavoro del pannello per volta.
8. **Confronta** apre il confronto locale nel browser. **Cartella** mostra la directory dei risultati con XISF, PNG, rapporti JSON e ProcessIcons. Le spunte indicano l’assenza di errori bloccanti. Controlla anche gli avvisi e le stelle a piena risoluzione. Non dare per scontata la conservazione dei metadati o della soluzione astrometrica nei nuovi XISF.

## Consumi e file

Il riepilogo del pannello conta le chiamate registrate del critico per l’ultimo lavoro. L’equivalente API usa la tariffa di riferimento GPT-5.4 per milione di token, 2,50 USD in ingresso, 0,25 per la cache e 15 in uscita. Non rappresenta la fattura né la quota residua del piano ChatGPT. Le elaborazioni locali dei processi PixInsight non richiedono chiamate Codex.

Ogni elaborazione crea una nuova cartella in `%USERPROFILE%\.pixinsight-mcp\control\job-…`. Include copie dei master, richiesta, stato, worker.log e bridge privato. I risultati si trovano in `results\OSC-…`. Le copie e gli intermedi restano su disco anche se annulli. Conserva i dati utili prima di rimuovere vecchie cartelle. Il watcher privato viene fermato a fine elaborazione. Puoi poi chiudere la seconda istanza. Pausa e Ferma del launcher esterno agiscono solo sul watcher generale.

Un arresto anomalo può lasciare un blocco active.json. Prima di intervenire verifica il PID e la cartella indicati nel file e accertati che il lavoro non sia più in corso. Controlla worker.log. Non avviare manualmente worker.js.

## Installazione e manutenzione

La cartella del pannello contiene GIGAControlCenter.js, GIGA.png e GigaInstall.jsh. Mantienila nella posizione registrata. Per ripristinare il menu seleziona Script → Feature Scripts → Add, scegli la cartella GIGA-Control-Center e conferma con Done. La configurazione è locale a questo PC. Se sposti il repository, rigenera la cartella dal repository con PowerShell.

```powershell
.\scripts\windows\build-center.ps1 -Destination 'D:\Astro\GIGA-Control-Center'
```

Per l’avvio occorrono PixInsight Windows con motore V8, i moduli RC Astro BXT, NXT e SXT, Node.js nella posizione standard e il repository configurato con le dipendenze installate. GigaInstall.jsh punta al percorso assoluto del repository. La modalità assistita usa il provider Codex già configurato in GIGA. I normali percorsi CLI e il provider Claude rimangono disponibili separatamente.

## Verifica

`node --test test/control-center.test.mjs` controlla separazione delle istanze, isolamento delle cartelle, richiesta SHO, annullamento prima di un comando, conteggi e sintassi. Per il collaudo reale confrontare i campioni float delle varianti, verificare che il menu principale rimanga disponibile e che il watcher privato rilasci il proprio indicatore a fine lavoro.

## Monitor OSC separato

La casella **Apri il monitor separato durante il lavoro** è attiva per impostazione iniziale. Il pannello PJSR si chiude dopo la copia. Il monitor Windows resta indipendente e puoi selezionare **Sempre in primo piano**. **Monitor** riapre il lavoro più recente anche dopo il completamento. Chiudere la finestra non interrompe la pipeline. Per mettere in pausa o annullare riapri Control Center.

Il monitor legge esclusivamente la cartella del lavoro selezionato. Mostra il comando più recente, la fase e i controlli per variante. Le operazioni più brevi dell’intervallo di un secondo possono sfuggire. I nuovi lavori riportano il confronto fra la misura del gradiente e la soglia quando la preparazione viene eseguita. La modalità assistita mostra il punteggio e le osservazioni restituite dal critico, se disponibili. Le sessioni precedenti non contengono tutti questi dati. Le misure e i giudizi riguardano operazioni verificabili.

Per ricompilare, colloca GIGA PixInsight.exe nella cartella che contiene la sottocartella GIGA-Control-Center. Esegui build-center.ps1 dopo aver scelto la destinazione. Il file GigaInstall.jsh contiene entrambi i percorsi.
