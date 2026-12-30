# GIGA 6 · Strategia adattiva OSC

## Uso

In PixInsight apri **Script → NAAMAH Systems → GIGA Control Center**. Seleziona un master RGB lineare Hα/OIII e, solo per SHO, anche un secondo SII/OIII registrato. Controlla **Target Intake** e in particolare la scala in secondi d'arco per pixel. Premi **Elabora** con **Strategia adattiva** selezionata. Togli la spunta per ripetere la ricetta classica.

Il pannello effettua una ricerca locale Gaia nell'istanza principale e prepara le copie. Nell'istanza separata GIGA ripete l'inventario Process Explorer e il preflight completo. Se PixInsight mostra l'avviso sulla cartella temporanea, leggilo e confermalo per proseguire. Il monitor Windows mostra il processo in corso, le misure e le motivazioni. **Confronta → Strategia adattiva** riporta le scelte accanto alle varianti.

**Locale** usa regole deterministiche. **Assistita** aggiunge la critica visiva Codex sulle anteprime finali. Le scelte di preparazione sono locali in entrambe le modalità. La CLI OSC classica, le ricette precedenti e il provider Claude restano disponibili. La modalità adattiva si attiva dal pannello. I processi censiti rimangono soggetti all'elenco di operazioni implementate.

## Scelte per canale

Dopo PixelMath GIGA misura ciascuna stima H, O ed eventualmente S prima dell'elaborazione lineare. Richiede PixelMath, Convolution e test riusciti dei tre RC Astro. I dati della scheda HaO valgono per H e O, quelli della scheda SO per S. La scala incide sul dettaglio. Filtro e camera restano tracciati, senza ricavare una falsa calibrazione dalle curve suggerite.

- **Fondo**. GIGA misura 28 celle sul bordo della griglia 8 × 8. Registra l'intervallo completo e quello ottenuto escludendo dal calcolo le due mediane più alte e le due più basse. Misura anche le differenze delle mediane fra lati opposti e ne calcola la lunghezza vettoriale. Le misure sono espresse in unità di 1,4826 × MAD del canale. La prova di GradientCorrection richiede che entrambe le misure robuste superino 1,5 σ. Nessun pixel viene tagliato. Il criterio privilegia i gradienti direzionali, può trascurare vignettatura simmetrica e non identifica con certezza la natura di un segnale esteso.
- **Prova su copia**. La correzione avviene su una vista temporanea. GIGA la trasferisce al canale di lavoro solo se il minimo delle due misure robuste scende di oltre il 5%, cala anche in intensità assoluta, nessuna delle due misure peggiora, il rumore stimato cresce al massimo del 10% e la mediana resta fra 0 e 0,2. Altrimenti scarta la prova e prosegue con il canale invariato. Il file gradient-H.json (o O, S) e il monitor riportano l'esito. Una disconnessione o un errore nel trasferimento al canale restano bloccanti. I controlli finali restano invariati.
- **Rumore relativo**. La mediana delle differenze assolute fra pixel orizzontali adiacenti, divisa per √2 e per la deviazione assoluta mediana del canale, è un indicatore empirico. Varia anche con ricampionamento, dettaglio e correlazione del rumore. Non è una misura del rapporto segnale/rumore.
- **Sotto 0,12** si omette NoiseXTerminator. **Da 0,12 a meno di 0,55** si applica NoiseXTerminator dopo StarXTerminator sulla sola nebulosa lineare. **Da 0,55** si tratta il rumore prima della separazione e di nuovo dopo lo stretch, senza sharpening.
- **Dettaglio**. BlurXTerminator in correzione precede la separazione. Lo sharpening aggiuntivo richiede una scala nota positiva fino a 2″/px e rumore relativo inferiore a 0,55. Le soglie sono iniziali, da valutare su altri oggetti.
- **Controlli**. Mediana fuori dall'intervallo aperto (0, 0,2), dispersione nulla, misure non valide o processi obbligatori falliti interrompono la preparazione. Il limite di mediana è prudenziale e non prova la linearità. Restano attivi i controlli finali di qualità. Le Process Icons ripartono dai canali preparati per quella specifica esecuzione.

## Gaia, MARS e rapporti

GIGA [sincronizza i percorsi Gaia/SP mancanti](process-explorer.md) e distingue disponibilità su disco, assegnazione in ogni istanza e interrogazione reale. **UNASSIGNED** indica file Gaia/SP rilevati senza catalogo assegnato nell'istanza interrogata. Il solver installato prevede anche cataloghi online. La rete non viene interrogata dal preflight. Una soluzione WCS già presente non richiede un nuovo solve per questo flusso.

MARS viene cercato sia nelle impostazioni sia in AppData/Local/PixInsight/Catalogs. La prova passa ciascun file a MGC su un'immagine sintetica centrata sulle coordinate del primo master. La copertura riguarda quel campo di prova. Il test MARS non configura le preferenze e non autorizza MGC su dati privi di calibrazione fotometrica. SPCC e MGC restano esclusi nella preparazione dei canali OSC sintetici.

Nella cartella di lavoro si trovano agentic/preflight.json e agentic/work/target-info.json. Nella cartella dei risultati decision-H.json, decision-O.json e l'eventuale decision-S.json riportano il piano prima dell'esecuzione. decisions.json è il riepilogo della preparazione. Verificare anche lo stato finale del lavoro. La modalità adattiva salva direttamente i canali nel proprio spazio e non riusa la cache classica.

## Recupero del rumore

In modalità adattiva locale, se una variante HOO fallisce soltanto il controllo del rumore del fondo, GIGA crea una copia RGB con suffisso _NXT. Esegue un solo passaggio NoiseXTerminator (denoise 0,32 e detail 0,15) e ripete i controlli sulla copia. Un ulteriore fallimento lascia il lavoro da rivedere. Questa funzione non genera nuove chiamate Codex e rimane disattivata in modalità assistita.

Il confronto conserva entrambe le versioni. Il rapporto originale resta visibile con il suo errore anche dopo un recupero riuscito. La cartella ProcessIcons-NXT comprende la sequenza con la copia e il passaggio aggiuntivo. Usa questa cartella al posto di ProcessIcons per riprodurre anche la correzione, in uno spazio di lavoro vuoto. I dati dei canali sono inclusi nella sottocartella inputs. Il file repairs.json identifica ogni tentativo e il relativo esito.
