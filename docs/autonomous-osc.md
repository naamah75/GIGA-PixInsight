# GIGA Autonomous Processing · fase 8

## Uso in PixInsight

1. Apri **Script → NAAMAH Systems → GIGA Control Center**. Se il pannello era aperto durante l’aggiornamento riaprilo.
2. Scegli il master lineare RGB Hα/OIII e, per SHO, il secondo master SII/OIII già registrato. Controlla il Target Intake e le varianti.
3. Seleziona **Autonoma · GIGA Autonomous Processing**. Il preflight adattivo è obbligatorio. Scegli da una a tre prove per variante e una soglia di token per l’intero lavoro. Lascia attivo il monitor separato.
4. Per il controllo manuale attiva **Approva ogni prova**. Dopo l’avvio riapri il pannello PI nella tua istanza e premi **Valuta prova** quando compare una proposta. Il pulsante riguarda la preparazione proposta e ogni nuovo intervento estetico. Il rifiuto della preparazione mantiene i valori standard. Il rifiuto di un intervento interrompe le prove per quella variante. La proposta scade dopo dieci minuti.
5. Con **Elabora** GIGA salva copie, avvia un worker separato e apre il monitor. **Decisioni e controlli** mostra le osservazioni sintetiche, le misure e la selezione. **Confronta** apre il confronto tra le basi e le prove. Controlla gli avvisi anche quando le soglie obbligatorie sono superate.

## Cosa decide Codex

Le anteprime locali dei canali H, O e, se presente, S sono rese visibili con uno stretch temporaneo. Le statistiche includono mediana e MAD dei lineari. Il primo turno sceglie una mediana comune fra 0,10 e 0,12 e il parametro non stellare di BlurXTerminator fra 0,28 e 0,38. Il preflight, i limiti tecnici, le preferenze compatibili, la valutazione del gradiente e la separazione delle stelle restano in vigore. Un canale su cui lo sharpening è escluso resta protetto.

Per ciascuna composizione HOO o SHO Codex riceve l’anteprima e le misure. Può fermarsi o scegliere una prova. Il catalogo è l’intersezione tra i processi installati e quelli integrati. Non vengono eseguiti script proposti dal modello. La CLI richiede login ChatGPT, sandbox in sola lettura e nessuno strumento operativo. La generazione delle anteprime e l’esecuzione dei processi sono locali. Le anteprime vengono inviate a Codex.

| Intervento | Parametro selezionabile |
|---|---|
| NoiseXTerminator | Denoise 0,22–0,35, Detail fisso a 0,15 |
| LocalHistogramEqualization | Amount 0,08–0,24, raggio 96, slope limit 1,6 |
| HDRMultiscaleTransform | 5–8 livelli, una iterazione sulla luminosità |
| CurvesTransformation | Intensità della curva di contrasto 0,02–0,08 |
| ColorSaturation | Incremento 0,05–0,20 |
| GeneralizedHyperbolicStretch | Stretch factor 0,06–0,22 per una rifinitura non lineare |
| SCNR | Solo SHO, verde 0,20–0,65 con preservazione della luminosità |
| SHO_Hue | Solo SHO, curva H di CurvesTransformation per orientare il verde verso l’oro, intensità 0,4–1 |

La maschera opzionale usa RangeSelection con lowRange 0,16, highRange 1, fuzziness 0,16 e smoothness 8. Per il cielo viene invertita. Una stessa azione può essere provata una volta per variante. Le ricette di base e lo stretch lineare comune restano deterministici a parametri scelti. Le scelte successive dipendono dal confronto visivo e numerico.

## Regole di selezione

Ogni tentativo parte dall’ultima versione accettata. Si salva una nuova coppia XISF e PNG con suffisso AI e numero progressivo, insieme al rapporto JSON. La copia precedente rimane disponibile. Il confronto visivo richiede una preferenza esplicita per la prova. Il controllo numerico richiede un miglioramento misurabile e impedisce nuovi tipi di errore obbligatorio. Scarta inoltre aumenti del rumore oltre l’8%, un aumento della frazione bianca del nucleo oltre 0,01, perdite di contrasto del nucleo oltre il 10% o del dettaglio oltre il 30%. Una prova può diventare la migliore disponibile pur restando da rivedere se un controllo rimane fallito. Il risultato selezionato è registrato in autonomous.json sotto selected. Il flag passed distingue le due situazioni. Le valutazioni comparative non sono voti indipendenti confrontabili con la critica della modalità assistita.

## Limiti e riproducibilità

La soglia riguarda tutti i token comunicati dalla CLI, inclusa la cache. Il sistema riserva 15.000 token prima di un turno. La CLI restituisce il conteggio a fine turno, quindi la soglia può essere superata dall’ultima chiamata. In tal caso la decisione viene rifiutata. Un conteggio mancante blocca nuove richieste. La pausa e l’annullamento sono verificati tra le operazioni. Il timeout di una richiesta è 150 secondi. Il costo è una stima API e non certifica addebiti Plus.

Nella cartella ProcessIcons il file GIGA.xpsm contiene la composizione di base. ReplayAutonomous.js ricostruisce le basi dai canali preparati in inputs e riapplica la sequenza accettata senza ulteriori chiamate AI. Va eseguito in un’istanza libera con i processi necessari. Non ripete la preparazione lineare. I file precedenti e i master non vengono sostituiti.
