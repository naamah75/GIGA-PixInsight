# GIGA 7 · Preferenze HOO

## Registrare una scelta

1. Apri **Script → NAAMAH Systems → GIGA Control Center → Preferenze HOO**. Puoi farlo anche senza un master aperto.
2. Scegli un lavoro dalla cronologia. **Confronta** apre il confronto salvato. Controlla oggetto, data UTC e attrezzatura. Se cambi lavoro prima di salvare perdi le modifiche alla scheda.
3. Scegli Natural, Dramatic o Deep tra le varianti con controlli obbligatori superati. Il numero accanto al nome indica il rumore misurato sul fondo. Può esserci un voto valido anche se una delle altre varianti ha fallito. Le copie di recupero NXT e le elaborazioni SHO sono escluse.
4. Scegli Riduci, Mantieni o Aumenta per OIII, saturazione, luminosità e contrasto locale. Le variazioni partono sempre dalla ricetta standard. Mantieni equivale alla ricetta standard, anche se il lavoro votato era personalizzato.
5. Se vuoi evitare lo sharpening BXT su tutti i canali, scegli **Solo correzione su tutte le varianti**. Le altre scelte estetiche riguardano solo lo stile preferito. La nota privata è un promemoria locale di massimo 500 caratteri. Non impartisce comandi.
6. Premi **Salva voto**. Per modificare il voto riapri lo stesso lavoro. Per sospenderlo togli la spunta a **Usa questo voto nei prossimi lavori compatibili** e salva. Annulla non registra modifiche.

## Applicazione

Al prossimo lavoro seleziona un solo master Hα/OIII, **Strategia adattiva** e **Usa preferenze HOO compatibili**. Verifica in Target Intake camera, telescopio e filtro. Devono coincidere dopo normalizzazione di maiuscole e punteggiatura. Una diversa attrezzatura, dati mancanti, la ricetta classica o un secondo master disattivano la personalizzazione. Puoi disattivarla anche per una singola elaborazione.

GIGA considera al massimo i 20 voti attivi più recenti dello stesso setup. Tra gli stili selezionati prevale quello più votato, con precedenza al voto più recente a parità di conteggio. Viene elaborato per primo. GIGA calcola la media dei quattro correttivi per quello stile e mantiene le altre ricette. Non crea varianti aggiuntive per la personalizzazione. La scelta BXT solo correzione vale per la preparazione comune quando supera metà dei voti dello stile preferito. La strategia può sempre escludere lo sharpening per ragioni tecniche.

I limiti per ricetta sono ±0,06 sul guadagno OIII, ±0,15 sulla saturazione, ±0,02 sui mezzitoni e ±0,05 sul contrasto locale. Se il rumore medio del fondo dei lavori votati supera 0,015, gli aumenti di luminosità e contrasto sono dimezzati. Il numero di voti non moltiplica questi limiti. I controlli finali restano obbligatori.

## Dati e verifiche

Il voto si trova in `%USERPROFILE%\.pixinsight-mcp\control\job-…\preference.json`. La cronologia dipende dai lavori conservati sul disco. Nei risultati personalizzati `preference-used.json` registra i voti usati, le misure e i parametri, senza le note. Il confronto HTML mostra i parametri e le Process Icons incorporano la ricetta. Il sistema usa regole locali. Il modello Codex non viene riaddestrato. In modalità assistita restano le consuete chiamate di critica visiva.

## Esempio NGC 2175

Il confronto della fase 7 usa i canali già preparati della fase 6. Il voto temporaneo aumenta OIII e riduce la saturazione di Natural. Per ottenere lo stesso profilo scegli il lavoro NGC 2175 con identificativo OSC-QhagZ7, seleziona Natural, imposta Segnale OIII su Aumenta e Saturazione su Riduci. Lascia luminosità e contrasto su Mantieni e BlurXTerminator su Strategia adattiva. Questo esempio non è registrato nella cronologia personale.
