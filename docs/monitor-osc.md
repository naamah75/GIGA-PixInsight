# GIGA Monitor per i lavori OSC

Apri Script → NAAMAH Systems → GIGA Control Center. Lascia attiva la casella «Apri il monitor separato durante il lavoro» oppure premi Monitor per rivedere il lavoro. GIGA Monitor.exe aperto direttamente seleziona il lavoro attivo o, in sua assenza, l’ultimo. La finestra resta associata a quel lavoro. Puoi chiuderla senza fermare il worker.

In Cronologia le righe PJSR identificano gli script inviati e il punto di origine nel codice quando disponibile. Le righe dei processi riportano le chiamate executeOn ed executeGlobal osservate in quegli script. La durata dello script include i suoi processi. Seleziona una riga per vedere i parametri disponibili o l’identificativo della Process Icon. I nomi di fase e le decisioni sono contesto, non prova dell’esecuzione di un processo. Le operazioni interne di un plugin non sono osservabili.

I processi locali consumano zero token Codex. La critica assistita resta in attesa finché Codex comunica il conteggio. Il totale somma input non in cache, input in cache e output. Una valutazione recuperata dalla cache locale non avvia una nuova richiesta. Un consumo non disponibile appare come n.d. La stima in USD è un equivalente API calcolato con i coefficienti in agents/osc/control.mjs. Non misura la quota Plus o una fattura.

L’aggiornamento della finestra avviene ogni 500 ms. La cronologia resta in ~/.pixinsight-mcp/control/<job>/bridge/trace-N.json. Il riepilogo delle chiamate è in status.json. Per le vecchie sessioni il monitor legge i consumi storici disponibili in critiques/usage.jsonl. La sequenza dei processi precedente all’aggiornamento non è ricostruibile da questi dati.

## Installazione da sorgente

Installa anche le dipendenze di sviluppo del progetto, incluso TypeScript per l’analisi sintattica delle chiamate PJSR. In assenza del parser o con sintassi non riconosciuta il monitor segnala «solo script». Le espressioni complete e il contenuto delle immagini non sono copiati nella cronologia.

```powershell
.\scripts\windows\build-giga.ps1 -Destination 'D:\Astro\GIGA Monitor.exe'
.\scripts\windows\build-center.ps1 -Destination 'D:\Astro\GIGA-Control-Center'
```

Conserva GIGA PixInsight.exe come avviatore del watcher standard. Il pannello OSC usa il monitor dedicato quando presente al momento della generazione del pannello.
