# GIGA Process Explorer e Target Intake

## Utilizzo in Windows

Apri un master RGB lineare in PixInsight e scegli **Script → NAAMAH Systems → GIGA Control Center**. Il pannello è modale. Per continuare a lavorare durante la diagnosi attendi la partenza del monitor separato. Per la sola consultazione dei processi puoi anche partire senza immagini.

1. Seleziona il master Hα/OIII e, se presente, il master SII/OIII. Verifica tu i ruoli e la registrazione. Il pannello considera le viste RGB aperte, senza scansionare le cartelle.
2. In **Target Intake** controlla oggetto, camera, filtro, telescopio, centro in gradi e scala. Ogni master ha una scheda. Conferma tutte le schede per applicare le correzioni. Le stelle indicano i suggerimenti dal database locale filters.xspd. Per aggiornare i suggerimenti dopo una modifica riapri Target Intake. Se una curva manca, lasciala non assegnata.
3. In **Process Explorer** scrivi parte del nome e scegli un processo. **Parametri** riporta i valori iniziali serializzati da PixInsight, categoria, ambito e costanti disponibili. Il catalogo è quello delle classi ProcessInstance visibili a PJSR. Gli script di menu e le Process Icons personali sono esclusi. La presenza di un processo non concede a Codex il permesso di eseguirlo.
4. **Preflight completo** legge Gaia nell'istanza principale, poi avvia un'istanza separata con watcher privato. Se PixInsight mostra un avviso sulla cartella temporanea, leggilo e confermalo per proseguire. Attendi il monitor. L'istanza dedicata può restare aperta dopo l'arresto del watcher. Chiudila solo quando è inattiva e vuota.
5. Riapri **Process Explorer → Ultimo esito** per il riepilogo storico o **Rapporti** per la cartella del lavoro. Ripeti il controllo quando cambiano campo, installazione, cataloghi o modelli. Un rapporto precedente non autorizza un'elaborazione.
6. Per elaborare riapri il pannello e verifica i dati. Le correzioni valgono nella sessione del pannello. Il file salvato è consultabile, senza ricaricamento automatico. **Elabora** lavora su copie. La [strategia adattiva](adaptive-osc.md) ripete il preflight completo. Disattivala per il controllo rapido e la ricetta classica.

## Interpretazione

- I test completi usano immagini sintetiche per BlurXTerminator, NoiseXTerminator e StarXTerminator. Registrano esecuzione, dispositivo, versione e modello ML dove disponibili. Nessuna chiamata al critico Codex durante il preflight.
- HOO ready indica la disponibilità degli strumenti controllati e dello spazio di lavoro. La qualità del master e il risultato finale richiedono l'elaborazione. SHO richiede anche il secondo master registrato. Il controllo rapido verifica i processi obbligatori, senza ripetere i test GPU. Il lavoro richiede almeno 10 GiB liberi sul volume di lavoro e su quello temporaneo. Sotto 16 GiB di RAM compare un avviso.
- I cataloghi delle due istanze possono differire. Il controllo SPCC considera la ricerca Gaia con spettri dell'istanza di lavoro. Una ricerca senza coordinate usa il punto di prova (0°, 0°). Le release non configurate possono stampare errori in console. Consulta la release effettivamente interrogata.
- MARS usa i percorsi salvati nelle preferenze Windows dell'istanza principale e cerca anche nella cartella locale dei cataloghi PixInsight. Il test di copertura MGC è indicativo per il centro del primo master e richiede coordinate note e file leggibili. Senza questi dati la copertura resta sconosciuta. Nessun cambio automatico di catalogo, calibrazione SPCC, riferimento del bianco o ripiego su ABE.
- Target Intake registra provenienza e campi mancanti. La scala WCS locale ha precedenza. La stima da pixel, binning e focale va controllata dopo ricampionamento. EXPTIME può riferirsi al singolo subframe. Le curve suggerite e le informazioni raccolte non cambiano la ricetta OSC. Il modulo non implementa il flusso LRGB del progetto di origine.

## Sincronizzazione Gaia/SP

Il Control Center legge i percorsi correnti con get-info. All'avvio del worker privato vuoto, sia con Elabora sia con Preflight completo, GIGA può assegnare i percorsi di DR4/SP e DR3/SP tramite configure. La configurazione è persistente nello slot di lavoro. Si condividono i file XPSD esistenti su unità Windows, senza copiare i cataloghi. L'istanza sorgente e lo slot 1 sono protetti. Nessun aggiornamento retroattivo delle istanze già aperte.

Per ogni release servono una sorgente valida con spettri medi e tutti i file accessibili. Una configurazione già uguale viene mantenuta (matched). Una diversa viene segnalata e conservata (preserved). Un'assegnazione nuova (assigned) viene riletta per verificare percorsi, validità e indice astrometrico. Il campo gaiaSync del rapporto riporta gli esiti. La ricerca prova la prima release valida disponibile. Il controllo SPCC verifica il prerequisito del catalogo, senza eseguire una calibrazione. MARS continua a essere passato alla prova MGC senza configurare preferenze.

## File e manutenzione

Sotto `%USERPROFILE%\.pixinsight-mcp\control` trovi l'ultima conferma in `intake/target-info.json`. Il puntatore `explorer.json` identifica la diagnosi completa, separata da `last.json` per l'elaborazione. Ogni lavoro genera `agentic/preflight.json` e `agentic/work/target-info.md` e `.json`. I rapporti possono contenere percorsi personali e coordinate. Controllali prima di condividerli.

Per ricostruire dalla radice del repository con PowerShell 7 e Node.js usa la cartella già registrata in PixInsight.

```powershell
./scripts/windows/build-center.ps1 -Destination (Join-Path $PWD '../outputs/GIGA-Control-Center')
node --test test/explorer.test.mjs
```

La build genera GigaGaia.jsh e collega la cartella del progetto. Mantieni il repository e il monitor Windows nelle posizioni configurate.

## Origine

Adattamento per il bridge GIGA delle procedure pixinsight-preflight e pixinsight-target-intake di [pixinsight-connector-skills](https://github.com/mxcoppell/pixinsight-connector-skills/tree/57d6a79b7ee6a9ae847e1ad08608478ed1d88296). Sonde e tabella Gaia derivate da [pixinsight-connector](https://github.com/mxcoppell/pixinsight-connector/tree/494fe69c5ca054962675739d22b289943fdecf56). Le licenze MIT sono incluse in agents/osc/vendor e nella cartella del pannello. Si usa il solo server MCP già configurato.
