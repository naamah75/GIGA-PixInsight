# GIGA PixInsight per Windows x64

Apri GIGA PixInsight.exe. Il pannello cerca un watcher attivo con list_open_images. Se manca avvia PixInsight con -n in una finestra dedicata. Attendi "Watcher connesso". Se appare un avviso sulla cartella temporanea, leggilo nella finestra di PixInsight. Codex avvia il server STDIO già configurato quando usa MCP.

* Pausa sospende la coda dopo il comando corrente. Riprendi esegue anche i comandi in attesa.
* Ferma richiede un arresto regolare, senza chiudere le immagini. Attendi "Watcher fermato". Per tornare al normale uso dell'interfaccia scegli Ferma.
* Chiudere il pannello lascia attivo il watcher. Riapri lo stesso eseguibile per controllarlo. Dopo Ferma, Avvia apre una nuova finestra di PixInsight. Per l'elaborazione OSC mantieni vuota l'istanza dedicata e usa il numero indicato nel pannello.
* Se il programma viene interrotto bruscamente e rimane un indicatore di istanza, chiudi normalmente le istanze dopo aver salvato il lavoro, poi riapri il pannello. Non avviare più watcher. Il pannello usa il bridge standard nella cartella utente e non configura il provider.

## Compilazione

Da PowerShell nella cartella del repository esegui il comando seguente con Windows x64 e .NET Framework 4.8.

    .\scripts\windows\build-giga.ps1

Il compilatore incorpora il percorso del watcher in questa copia del repository. Il file EXE può essere spostato sullo stesso PC. Dopo aver spostato il repository ricompila il pannello e aggiorna la registrazione MCP. Il test integrato --test simula risposta e timeout in cartelle temporanee e verifica i percorsi. L'eseguibile è locale e non firmato.

## Monitor di attività

La parte superiore segue il watcher dell’utente. Il comando più recente viene letto da bridge/activity.json ogni secondo. Il nome di un processo PJSR è indicativo quando ricavato dal codice. Le nuove composizioni OSC via watcher segnalano direttamente il passaggio prima di executeOn. Un passaggio più breve del campionamento può non essere visibile. Gli script eseguiti manualmente senza il watcher non inviano questi eventi. Lo scopo è una descrizione del processo. Nessun ragionamento privato viene raccolto.

La parte inferiore riguarda la sessione selezionata, anche storica. Nuove sessioni GIGA compaiono nel menu dopo alcuni secondi. Il programma legge solo i conteggi restituiti da Codex per le chiamate gestite da GIGA e dal suo critico. Le chiamate in corso o prive di usage, le altre conversazioni e i costi della licenza PixInsight restano fuori dal totale. Nei vecchi log degli agenti è disponibile solo l’ultimo snapshot per agente. Per le nuove sessioni gli eventi includono i turni successivi alla ripresa. Non sommare cached_input_tokens a cache_read_input_tokens, né reasoning_output_tokens agli output.

L’equivalente API usa come parametro di confronto GPT-5.4 standard a 2,50 USD per milione in ingresso, 0,25 per la cache e 15 in uscita. Si applica anche con modello non identificato o diverso. Non è un addebito né un calcolo dei crediti ChatGPT. Per i consumi del piano vedere Impostazioni > Utilizzo in ChatGPT.

https://developers.openai.com/api/docs/models/gpt-5.4
https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan
