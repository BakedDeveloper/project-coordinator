# Le viste da costruire

Il 25/11/2026 l'app passa dagli elenchi per priorità alle **board con colonne**, come i software di gestione task (Azure DevOps, Trello, Zistemo). Ci sono tre viste:

- **Board condivisa**: tutti i progetti, è la pagina iniziale dopo il login.
- **Board del progetto**: una per progetto, con la scheda **Cronologia** accanto.
- **Oggi**: per decidere e mettere in ordine il lavoro della giornata.

Il disegno di riferimento della prima versione, a elenchi verticali, è il canvas **"Mappa del fico — idee per la parte centrale"**: https://claude.ai/artifact/JUwj91JExMRw9gR6ex2LTP. Vale ancora per la Cronologia e per la mappa di un progetto con piano (E).

## Regole comuni

### Colonne

Le board hanno sei colonne, sempre in quest'ordine (issue #39):

| Colonna | Quali task |
|---|---|
| **Da fare** | `status = 'todo'` e non bloccati |
| **In corso** | `status = 'in_progress'` e non bloccati. Se è vuota, la colonna lo dice e indica il prossimo task da iniziare |
| **Bloccato** | `is_blocked` vero, **qualunque sia lo stato aperto** (anche `on_hold`): un blocco è la prima cosa da vedere |
| **Sospeso** | `status = 'on_hold'` e non bloccati: una modifica messa da parte. La mettono Simone o i progetti; esce dalle priorità. I task che aspettano qualcuno **non** vanno qui: restano nella loro colonna con l'etichetta "aspetta …" |
| **Fatto** | `status = 'done'` con `completed_at` negli ultimi 14 giorni, i più recenti in alto |
| **Annullato** | `status = 'cancelled'`, tutti, l'ultimo modificato in alto. Non si fa più ma resta registrato |

- Sospeso e Annullato mostrano l'ultimo task modificato in alto (`updated_at`), dei progetti attivi.
- Il menu **"Colonne"** sopra la board sceglie quali colonne vedere, con una casella per colonna; almeno una resta visibile. La scelta si salva in `user_preferences.board_columns` e vale su ogni dispositivo. Di base si vedono tutte tranne Annullato.
- Dentro Da fare, In corso e Bloccato l'ordine è **`priority_rank`**, calcolato dal database (`v_priorities`). L'app ordina esplicitamente per quella colonna, perché l'ordine scritto in una vista non è garantito quando la si legge dall'API, e non ricalcola niente.
- `v_priorities` contiene solo i task aperti dei progetti attivi: i task fatti si leggono da `v_tasks`.
- Ogni colonna mostra nell'intestazione quanti task contiene; se è vuota lo dice.

### Ordinare a mano

- In Da fare, In corso e Bloccato si trascina una scheda **in alto o in basso** per cambiarne la priorità (issue #55); da tastiera, nel popup, i bottoni **Su** e **Giù**.
- Il nuovo ordine si salva in `tasks.manual_rank` per le schede della colonna (1 = in alto). `v_priorities` mette prima i task ordinati a mano, nel loro ordine, poi gli altri con la regola automatica: l'app continua a leggere solo `priority_rank`.
- **"Torna automatico"** nel popup toglie l'ordine a mano a un task.
- Con la colonna raggruppata non si riordina. Fatto, Sospeso e Annullato non hanno priorità: lì non si riordina.
- Anche i task GitHub si riordinano: l'ordine è del coordinatore. Gli account dei progetti non scrivono mai `manual_rank`.

### Raggruppare le colonne

- Ogni colonna ha il bottone **"Raggruppa"** (issue #67, bozza del 28/11/2026), che dice i livelli in uso ("Progetto › Canale"). Apre un pannello con tre livelli da spuntare: **Progetto**, **Canale** e **Fonte specifica** (canale + data + chi, "Email del 11/04 · Alfredo"). I livelli **si sommano** nell'ordine scelto, che si cambia con Su e Giù. Esc chiude il pannello.
- Raggruppata, la colonna mostra i gruppi uno sotto l'altro, ognuno con il numero di task; sono chiusi e si aprono con un clic o da tastiera. Dalla issue #130 (tavola E2, variante A «Card asciutte», scelta il 10/12/2026) ogni livello è un'**intestazione piatta**, senza bordo né sfondo e senza rientro, così la colonna non perde larghezza: il progetto è il suo badge (con il sole se è a fuoco oggi) sopra una linea, canale e fonte sono intestazioni con l'icona del canale. Le card sotto un progetto **non ripetono il progetto**.
- I gruppi seguono l'ordine della colonna: in Fatto prima quello con il task finito più di recente, nelle colonne aperte prima quello con la priorità più alta. I task senza canale o senza fonte vanno in fondo, in "Senza canale" e "Senza fonte". Due richieste sono la stessa fonte se hanno canale, giorno e persona uguali (maiuscole e spazi non contano).
- Di base è raggruppata solo **Fatto**, per progetto. La scelta si salva in `user_preferences.column_grouping` e vale su ogni dispositivo; i gruppi aperti no.
- Sulla board di un progetto il livello Progetto non c'è: restano Canale e Fonte specifica.

- **«Usa per tutte le colonne»** (issue #103), in fondo al menu «Raggruppa» di ogni colonna: accesa, tutte le colonne partono da un elenco semplice e il raggruppamento scelto in una colonna vale per tutte; spenta, ogni colonna ritrova il suo. Salvata in `user_preferences.grouping_all` (null = spenta), uguale su ogni dispositivo.

### Solo chiusi oggi

- In cima a **Fatto**, accanto a "Raggruppa", il bottone **"Solo chiusi oggi"** (issue #68, bozza del 30/11/2026). Acceso, Fatto mostra solo i task con `completed_at` nella giornata di oggi (ora locale) e il contatore diventa "2 di 5 task"; se oggi non è stato chiuso niente, "Nessun task chiuso oggi.". Spento, restano gli ultimi 14 giorni.
- La scelta si salva in `user_preferences.done_today_only`, come le altre della board.

### Filtri

- Sotto il titolo della board c'è il bottone **"Filtri"** (issue #69, bozza A del 01/12/2026), che dice quanti filtri sono attivi ("Filtri · 4"). Apre un pannello con cinque sezioni:
  - **Progetti**: uno o più, con il colore del progetto.
  - **Ambito**: Tutti, Lavoro o Personale.
  - **Scadenza**: Oggi, Questa settimana (fino a domenica) o Scaduti (data passata e task non fatto né annullato). Ripremere la scelta la toglie.
  - **Fonte**: le persone scritte sui task, i canali, oppure **"Senza fonte"**, che esclude persone e canali.
  - **Segnali**: Con domande aperte (nelle note di chiusura), Aspetta qualcuno, Bloccato, Domanda da fare (anche quelle per Simone), Cambiati dai progetti nelle ultime 24 ore (`last_changed_by` work o personal).
- Filtri diversi si sommano; dentro un filtro basta un valore (Reply **o** Casa, Bloccato **o** Aspetta qualcuno).
- I filtri attivi restano sotto il titolo come **chip**, ognuna con la ×, più **"Azzera tutto"**. Le colonne dicono "5 di 18 task"; una colonna svuotata dai filtri dice "Nessun task con questi filtri.". In fondo al pannello, "Mostra 12 task" lo chiude.
- Su telefono il pannello sale dal basso e solo la prima sezione è aperta.
- La scelta si salva in `user_preferences.task_filters` e vale per Board, Task e Calendario. Sulla board di un progetto non ci sono Progetti e Ambito, e "Azzera" non li tocca.
- Anche i progetti sospesi in cima a Sospeso seguono Progetti e Ambito.
- **Filtro per richiesta** (issue #134): «+ Richiesta» accanto ai filtri elenca le richieste dei task in vista (biglietto R13, titolo, progetto); quella scelta diventa la chip «R13 <titolo> ×». Vale in Board, Elenco e Calendario. Non si salva con gli altri filtri: sta nell'indirizzo (`?filtro-richiesta=<id>`), così un link mostra gli stessi task. Lo aggiungono anche «Mostra i suoi task nel Lavoro» nel menu ⋮ accanto all'intestazione di una richiesta (Board, Elenco) e nel popup della richiesta. Con questo filtro i progetti sospesi non compaiono in Sospeso.

### Spostare i task

- Si cambia stato trascinando una card fra Da fare, In corso, Sospeso, Fatto e Annullato (`@angular/cdk`), oppure con il bottone **"Sposta in…"** della card, che funziona da tastiera e su telefono. Il menu offre anche le colonne nascoste.
- **Colonne nascoste** (issue #120, bozza A con le modifiche di Simone del 02/12/2026): mentre si trascina una card, sul bordo destro compare una striscia stretta con una casella per ogni colonna nascosta (non Bloccato), con l'etichetta dello stato scritta in verticale. La casella sotto la card si accende; lasciandola lì il task va in quello stato, come su una colonna (anche più card selezionate, con Annulla e Ripeti). Fuori dal trascinamento la striscia non c'è.
- **Bloccato non si raggiunge trascinando**: un blocco ha bisogno di sapere da cosa dipende (`blocks`). Si blocca e si sblocca dal pannello di dettaglio.
- Un task bloccato si sposta solo in Fatto o in Annullato: altrove resterebbe comunque in Bloccato.
- Se il salvataggio non riesce, la card torna al suo posto e un messaggio lo dice.
- I task **di origine GitHub** (`origin = 'github'`, oggi Nutrirea) non si spostano: stato e titolo li decide GitHub. La card mostra un lucchetto e lo spiega.
- Dopo uno spostamento l'ordine torna a essere quello di `priority_rank`, riletto dal database.
- **Tutti i task di una richiesta insieme** (issue #136): l'intestazione di una richiesta in una colonna (R13, «4 task qui») si trascina in un'altra colonna, e porta con sé i suoi task di quella colonna; gli altri task della richiesta restano dove sono. Da tastiera e su telefono lo stesso dal menu ⋮ dell'intestazione: «Sposta i 4 task qui in:» e una voce per colonna. Valgono le regole di sempre (GitHub e bloccati restano, e il messaggio dice quanti e perché), il messaggio conta solo i task salvati, ed è una sola mossa per Annulla e Ripeti.

### Selezionare più task

- Scelto il 01/12/2026 dalla bozza B (issue #82). Il bottone **"Seleziona"** accende la modalità selezione: solo allora le card mostrano una casella, e un clic seleziona invece di aprire il dettaglio. Shift+clic seleziona un intervallo nella colonna. Sul telefono una pressione lunga su una card accende la modalità e la seleziona. "Fine" o Esc la chiudono.
- In basso una barra dice quanti task sono selezionati e offre **"Sposta in…"**, **"Seleziona la colonna"** (quella dell'ultima card toccata), **"Elimina"** e **"Fine"**. Sul telefono "Sposta in…" si apre come foglio dal basso.
- **Trascinando** una card selezionata si portano anche le altre. In un'altra colonna cambiano stato tutte quelle che possono andarci. Nella stessa colonna si mettono dove cade la card, nel loro ordine di prima, e la colonna prende l'ordine a mano (`manual_rank`), anche per i task di GitHub.
- Senza trascinare, "Sposta in…" elenca le colonne (anche quelle nascoste) e, se la selezione sta tutta in una colonna con priorità, "In cima" e "In fondo".
- I task di GitHub e quelli bloccati che non possono andare nella colonna scelta restano dove sono, e la barra dice quanti e perché.
- **"Elimina"** manda i task selezionati nel cestino dopo una conferma («Mettere 4 task nel cestino?»). I task di GitHub e quelli con ore registrate restano, e la conferma dice quanti.

### Annullare e ripetere

- Scelto il 01/12/2026 dalla bozza A (issue #85). Due frecce accanto a "Seleziona": **Annulla** e **Ripeti**. Il suggerimento dice quale passo annullano o ripetono («Annulla: sposta 2 task in In corso») e la scorciatoia; una freccia senza passi è spenta.
- **Ctrl+Z** annulla, **Ctrl+Shift+Z** o **Ctrl+Y** ripete (Cmd sul Mac). Non mentre si scrive in un campo, né con un popup aperto.
- Si annullano lo spostamento tra colonne, l'ordine a mano (anche "ordine automatico") e il cestino (annullare = ripristinare). Un'operazione su più task è un passo solo. Le modifiche dal dettaglio del task verranno in un secondo momento.
- La cronologia vale per tutte le board finché la pagina resta aperta, fino a 50 passi; ricaricando si azzera. Una nuova operazione cancella i passi da ripetere.
- Dopo un annulla o un ripeti un avviso in basso dice cosa è successo e offre il passo opposto; sparisce da solo. Le card tornate hanno il bordo tratteggiato per qualche secondo.
- Un task cambiato dopo l'operazione (per esempio da un account di progetto) resta com'è: l'app confronta il suo `updated_at` con quello lasciato dall'operazione. L'avviso lo nomina e resta finché non si chiude.
- Eliminare per sempre dal Cestino non si annulla, e la conferma lo dice.

### Ordine dei progetti e focus di oggi

- Scelto il 01/12/2026 dalla bozza B (issue #70, canvas pagina «Priorità progetti»). Sulla board condivisa, accanto a «Seleziona», il bottone **«Ordine progetti»** apre un pannello con i progetti attivi: si ordinano trascinandoli o con Su e Giù (bottoni veri, per la tastiera). Ogni cambio si salva subito con `set_project_order` e la board si ricarica. Un progetto mai ordinato mostra «–» e viene dopo gli altri.
- Il sole mette un progetto **a fuoco per oggi** (`set_project_focus`): i suoi task vanno in cima finché a Roma non è mezzanotte. Accanto al bottone si legge «Focus di oggi: …»; le card di quel progetto hanno il sole accanto al nome e il bordo ambra.
- L'ordine delle priorità (`v_priorities`): focus di oggi, poi l'ordine a mano dei task, poi l'ordine fisso dei progetti, poi la regola automatica.
- Al telefono il pannello si apre dal basso. Gli account dei progetti non toccano né l'ordine né il focus (riga `project_priority` di `agent_instructions`).

### Sospendere un progetto

- Il bottone **"Sospendi progetto"** nella pagina del progetto mette `projects.status = 'paused'` (issue #46); **"Riprendi progetto"** lo rimette `active`. Gli stati dei task non cambiano: alla ripresa ogni task torna dov'era.
- I task di un progetto sospeso escono da tutte le colonne della board condivisa e dalle priorità (le letture prendono solo i progetti attivi).
- In cima alla colonna **Sospeso** c'è una voce per ogni progetto sospeso: badge con il link al progetto, numero di task aperti, bottone **"Riprendi"**. Segue i filtri Progetti e Ambito.
- Nella pagina di un progetto sospeso un avviso lo dice; i task restano visibili sulla sua board, in ordine di creazione. Un progetto chiuso non si sospende né si riprende.

### Creare un task

- Il bottone **"Nuovo task"** sopra la board apre un modulo (issue #42): progetto (solo sulla board condivisa, fra i progetti attivi), titolo, colonna di partenza (Da fare, In corso, Sospeso), importanza (di base Media), scadenza e prossima azione facoltative. Ogni campo ha la sua etichetta; Esc chiude il modulo.
- L'app scrive solo questi campi: `origin = 'coordinator'`, le date e `last_changed_by = 'manual'` li mette il database. Dopo il salvataggio la board si rilegge.
- Se il salvataggio non riesce, il modulo resta compilato e un messaggio lo dice.
- I progetti lavorano questi task come gli altri (istruzione `manual_tasks` in `agent_instructions`).
- In fondo, richiusa, la **fonte della richiesta** (facoltativa), con gli stessi campi del popup.

### Eliminare un task: il cestino

- Scelto il 01/12/2026 dalle bozze (issue #84). Il bottone **"Elimina"** manda il task nel **cestino**, dopo una conferma (`<dialog>` modale) che lo nomina: «Mettere il task nel cestino?». Il focus parte da Annulla, Esc chiude.
- Nel cestino il task esce da board e priorità (`v_tasks` e `v_priorities` lo escludono), ma tiene la sua colonna: ripristinato torna dov'era. L'app passa dalle funzioni del database `trash_tasks` e `restore_tasks`; non scrive mai `trashed_at`.
- **Un task con ore registrate non va nel cestino**: le ore restano. La conferma diventa «Questo task ha ore registrate» e offre "Sposta in Annullato".
- I task di origine GitHub non hanno il bottone, e il database li esclude comunque.
- La pagina **Cestino** (`/cestino`, in fondo al menu con il numero dei task) elenca i task, il più recente in alto, con progetto, colonna di provenienza e giorno. Per ognuno "Ripristina" e "Elimina per sempre"; in alto "Svuota cestino". Le due eliminazioni chiedono conferma, in rosso, e non si annullano: il task sparisce con i suoi blocchi e le sue attese, e la cancellazione resta in `activity_log`.
- Il cestino **si svuota solo a mano**. Solo i task nel cestino si possono eliminare per sempre (policy del database).

### Scheda di un task

- Sulla board la scheda è **compatta** (issue #57): badge del progetto (solo sulla board condivisa), **titolo sempre intero**, che va a capo quanto serve (scelta del 02/12/2026, issue #110), data ("scade 24 nov", in rosso "scaduto il 24 nov"; in Fatto "fatto il 24 nov") e piccole icone per "sblocca altri", "aspetta qualcuno", "domanda da fare" e "bloccato", con il testo per i lettori di schermo.
- Stile scelto il 28/11/2026 dalle bozze (issue #66): scheda bianca con il **bordo nel colore del progetto** e il nome del progetto scritto nel suo colore, accanto al riquadro colorato con il logo o l'icona. Le tonalità del bordo e del nome vengono dal tema (`--project-*` in `src/styles.css`), così restano leggibili in chiaro e in scuro. I task bloccati hanno il bordo tratteggiato.
- Sui task fatti, a destra nel piede, le **note di chiusura** (issue #68): "2 domande aperte" in ambra quando ce ne sono (una per riga), altrimenti una piccola icona "note" se le note esistono; senza note niente.
- Nel piede, accanto alla data, **chi ha chiesto e come** ("Alfredo · Teams", con l'icona del canale), tagliato se lungo.
- In alto a destra il **numero di priorità** (`#3`, da `priority_rank`), che si nasconde da Personalizzazione o dal menu "Colonne".
- In Personalizzazione si può scegliere anche lo stile **Pulita**: bordo neutro, il colore solo nel riquadro del logo.
- Tutta la scheda è un bottone: apre il **popup di dettaglio**. Il trascinamento resta sulla scheda.
- L'elenco per priorità e la Cronologia usano ancora la card estesa, con prossima azione e checkpoint.

### Popup di dettaglio

- **Si apre da tutta l'app** (issue #106): l'indirizzo della pagina più `?task=<id>`. Un clic su un task (card della board, riga della pagina Oggi, nella Cronologia, nelle schede Richieste, Sezioni e Incroci, nella scheda della richiesta e in «Collegati») aggiunge il parametro e il popup si apre sopra la pagina, che resta com'era. Chiudi, Esc o Indietro lo chiudono e il focus torna dov'era; ricaricando, o aprendo un link salvato, si riapre. **«Copia link»** copia l'indirizzo. Dopo ogni modifica fatta nel popup la pagina sotto si ricarica.
- **Orizzontale** (issue #138, tavola T2 variante A, scelta l'11/12/2026; prima due colonne, bozza B del 02/12/2026): largo circa 72rem e alto l'80% dello schermo, la pagina resta visibile intorno. A sinistra, e scorre, il contenuto: progetto e sezione, titolo, le azioni rapide (**Inizia**, **Fatto**, **Sposta in…**), la prossima azione in evidenza, la descrizione, le note di chiusura (solo sui task fatti), la frase della fonte e la **cronologia** (da `activity_log`: chi ha cambiato cosa e quando, Claude lavoro, Claude personale o tu). A destra, ferma: **Copia link**, **Elimina** e Chiudi; la **scheda della richiesta**; **«Collegati»**; le proprietà: stato, priorità con il suo perché («#2 · scade tra 2 giorni», dal livello di `v_priorities`), scadenza (rossa se passata, ambra se vicina), checkpoint, importanza, ore registrate sulle stimate, fonte, chi si aspetta. Al telefono è a tutto schermo, in una colonna sola: i bottoni, il contenuto, poi la colonna destra.
- **Scheda della richiesta**: «Richiesta · task 9 di 10», il biglietto R13 con il titolo, canale · persona · data e «4 aperte con Marco e Laura»; poi tutti i task della richiesta in ordine, con l'icona del gruppo, «.n» e il titolo: questo evidenziato, i fatti barrati. Un clic apre quel task al posto di questo. «Apri la richiesta →» apre il popup della richiesta.
- **«Collegati»**: «Bloccato da» (i task aperti da cui dipende) e «Blocca», con il biglietto R13.3 quando hanno una richiesta; un clic li apre. Le persone bloccate restano un nome.
- **Descrizione in breve** (tavola T1 variante B, «In breve, poi apri»): l'app legge le etichette che scrivono gli account (COSA, FONTE, DOVE SIAMO, COSA MANCA / DA CHIARIRE, DETTAGLI; altre in maiuscolo da almeno 5 lettere, come CONTRATTO, finiscono in Fonte e dettagli) e le righe che iniziano con una data («10/12:», «10/12 12:12:»). In alto Cosa e Dove siamo, la chip «2 cose da chiarire» (i punti di Cosa manca, divisi per riga, «- », «1.» o «;»; un clic apre la sezione) e «aggiornato 10/12 16:05». Chiuse: Cosa manca, Fonte e dettagli, Diario (il più recente in cima). Sotto, l'ultimo aggiornamento. Un testo con meno di due etichette e senza date si vede com'è scritto. Il testo salvato non cambia: **Modifica** apre tutto il testo.
- **Si modifica sul posto**: un clic su un valore (titolo, prossima azione, descrizione o il suo «Modifica», scadenza, importanza, fonte, note) apre solo quel campo, con Salva e Annulla, e salva solo quello. Il titolo di un task GitHub non si cambia, e il popup dice perché. «Fatto» apre subito le note di chiusura.
- **Spostamenti e cestino** con le regole di sempre: GitHub decide stato e titolo dei suoi task; un task con ore non va nel cestino e la conferma propone Annullato. Gli spostamenti valgono per Annulla e Ripeti (#85). **Su, Giù e Torna automatico** compaiono solo quando il popup è aperto sopra una board.

### Da quando: l'età delle informazioni

- Issue #140, variante A scelta l'11/12/2026 (canvas «Riorganizzazione», tavola T3). Ogni parte dice quando è stata scritta e da chi; ora esatta passando sopra le date brevi («oggi 10:26», «ieri», «4 dic»).
- **Dettaglio del task**: sotto il titolo «Aggiornato oggi 10:26 da Claude lavoro · creato il 1 dic»; accanto a Prossima azione e Descrizione la data dell'ultima modifica di quel campo, presa dalla cronologia già caricata. In «Aspetta» ogni attesa dice quando è stata chiesta.
- **Popup della richiesta**: sotto il sottotitolo «Ultimo cambiamento oggi 10:26: task 13.5 da Claude lavoro». In *Chiesto, aspetto risposta* ogni attesa dice anche «guardato 2 dic»: la sua ultima modifica o l'ultimo controllo della richiesta (`requests.reviewed_at`), il più recente dei due.
- **«Da ricontrollare»**: un'attesa chiesta e guardata l'ultima volta in un giorno precedente all'ultimo cambiamento fatto da un account sui task (della richiesta, o del task nel dettaglio). Nessuna soglia di giorni: un progetto fermo non si riempie di avvisi, e quello che l'account aggiorna nella stessa sessione non è mai indietro. Nel popup un avviso giallo riassume: «Attese guardate l'ultima volta: 2 dic; ultimo messaggio: 4 dic. I task sono cambiati dopo (11 dic): può esserci una risposta non ancora registrata.» L'ultimo messaggio conta solo se c'è qualcosa in attesa.
- **Gli account**: l'istruzione `followups` chiede di leggere le attese aperte con una sola query su `v_open_followups` (una riga corta per attesa) e di scrivere `requests.reviewed_at` per le richieste di cui hanno controllato le fonti. Così le date si aggiornano senza far leggere agli account messaggi e descrizioni.

### Riferimento fonte → task

- Issue #110, scelto il 02/12/2026 (canvas, pagina «Numero della fonte», tavola «Riferimento fonte → task»). Ogni richiesta (fonte specifica) ha un **numero nel suo progetto** (`requests.number`): lo dà il database quando nasce e non cambia più. Le richieste che c'erano sono state numerate per data.
- **Il biglietto R** (issue #128, scelto il 09/12/2026, canvas «Riorganizzazione», tavole D2 e D3): una «R» piena, poi il numero su fondo chiaro con lo stesso bordo. **R13** è la richiesta 13, **R13.3** il suo terzo task. Prende il posto di `[💬3 | 8/10]`. Due misure: 12 px su card e righe, 14 px nei titoli. Un lettore di schermo legge «Richiesta 13, task 3 di 10».
- **Il task porta sempre il numero della sua richiesta**, anche sotto il titolo della richiesta: lo stesso biglietto si legge e si cerca uguale ovunque. Sotto la sua richiesta un task senza numero non ha il biglietto (sarebbe solo «R13», già nell'intestazione).
- **Card**: il biglietto prima del titolo e sotto il titolo della richiesta intero (va a capo). Nella board raggruppata per fonte specifica la card non ripete la richiesta. La data in fondo non va mai a capo.
- Dove compare: intestazioni dei gruppi per fonte, card, pagina Task (albero ed elenco), schede Richieste e Incroci, dettaglio del task e la sua scheda della richiesta, popup della richiesta.

### Lo stato: contatori al posto della barra

- Issue #128, scelto il 09/12/2026 (tavola D3). Dove prima c'era la barra a colori: il **totale** («10 task»), poi un contatore per ogni gruppo che ha almeno un task, con la sua icona: ✓ fatti, ○ si possono fare, ? aspettano una risposta, lucchetto bloccati, pausa sospesi. I gruppi sono quelli del database (`v_task_groups`): l'app non li ricalcola. Tutto fatto: un anello verde pieno con la spunta e «tutto fatto».
- **Al passaggio del mouse** (o quando il pulsante che li contiene ha il focus da tastiera) i contatori diventano **un'icona per task**, nell'ordine della richiesta, con «.1», «.2»… sotto. La fila sta **esattamente nello stesso spazio** dei contatori: è disegnata sopra di loro e le icone si stringono, niente si sposta. Per un progetto o una sezione le icone sono divise per richiesta («R13», «R14», «altri»). I task si leggono la prima volta che il puntatore ci passa sopra, dove non sono già caricati.
- **Negli elenchi dei task di una richiesta** (popup della richiesta): l'icona del gruppo a sinistra, il gruppo in parole a destra, i fatti barrati e in grigio, sempre nell'ordine della richiesta.
- Dove compare: la scheda della richiesta nel dettaglio del task, scheda Richieste, mappa delle sezioni (progetto e riquadri), popup della richiesta.
- **Sulla board, il cerchietto** (issue #130, tavola E2): nell'intestazione di una richiesta, al posto dei contatori, un cerchietto che si riempie con i task fatti di tutta la richiesta, «2/10», in fondo alla riga di canale · persona · data. Il colore dice quanti ne mancano: verde nessuno, blu 1–2, ambra 3–5, rosso 6 o più. Al passaggio del mouse (o con il focus da tastiera sull'intestazione) si apre sotto l'intestazione, sopra la board, un riquadro con «2 di 10 fatti · ne mancano 8», i contatori in parole e un'icona per task: niente sotto si sposta. Solo sulla board: altrove restano i contatori.
- Sotto l'intestazione della sua richiesta la card mostra solo **«.3»**: «R13» è scritto subito sopra. Il lettore di schermo sente comunque «Richiesta 13, task 3 di 10».

### Popup della richiesta

- Issue #110 (canvas, «Popup della richiesta»). Si apre da tutta l'app con `?richiesta=<id>`, come `?task=` per i task: dal bottone accanto all'intestazione di un gruppo per fonte, da «Apri la richiesta» nel dettaglio del task e nella pagina Task, dai titoli delle richieste nella pagina Task.
- In alto progetto, riferimento della fonte, titolo, «Copia link» e Chiudi, e sotto «Richiesta · persona · canale · data». Titolo e schede restano fermi, scorre il contenuto.
- **Tre schede** (issue #124, canvas «Conversazione della richiesta», variante C con la chat della B, scelta il 03/12/2026). Si apre su **Aperto** quando c'è qualcosa di aperto, altrimenti su **Conversazione**; ←/→ passano da una scheda all'altra.
  - **Aperto**: per ogni persona, *Da chiedere* (con una casella per sceglierle) e *Chiesto, aspetto risposta* («da 3 giorni», a giorni di calendario). Le domande scelte diventano un messaggio pronto da incollare, sempre in italiano perché va alle persone: «Copia come messaggio». Dopo averlo mandato, «Segna come chieste» lo registra nella conversazione e collega le domande (il database mette la data). Restano fuori i task fatti, annullati o nel cestino.
  - **Conversazione**: prima il testo della richiesta, poi ogni comunicazione in ordine di tempo, con un separatore per giorno. Messaggi e mail come bolle (Simone a destra, gli altri a sinistra con il nome in un colore per persona; oggetto e destinatari sopra il testo); trascrizioni di call e appunti a voce come riquadri larghi. Ognuna mostra le domande che ha fatto, con lo stato, e le risposte che ha dato («✓ Risponde a 2/10»). I testi lunghi si aprono con «Mostra tutto». «Aggiungi comunicazione» apre il modulo (cos'è, chi, destinatari, canale, quando, oggetto, testo).
  - **Task**: avanzamento, sezioni toccate, nota e tutti i task numerati: un clic apre il dettaglio del task.

### Etichette degli stati

- Issue #116, varianti sulla tela, pagina «Etichette degli stati». Uno stato si disegna sempre con lo stesso componente (`app-status`): un'icona con una forma propria (Da fare cerchio vuoto, In corso mezzo pieno, Bloccato lucchetto, Sospeso pausa, Fatto spunta, Annullato croce in un cerchio tratteggiato), il colore della colonna e la parola. Il colore non è mai l'unico segnale.
- **In Personalizzazione si sceglie lo stile**, con l'anteprima dei sei stati: icona e parola (predefinito), pillola tenue, pallino, anello di avanzamento, badge pieno, percorso a tappe, cartellino, tessera. Salvato su questo dispositivo.
- Dove: titoli delle colonne e linguette del telefono, menu Colonne, Sposta in…, bottoni Inizia e Fatto (solo l'icona), Stato nel dettaglio, cronologia («l'ha spostato da ○ Da fare a ◐ In corso»), pagina Task.

### Aggiornamenti dei progetti

- Issue #115, bozza **B** del 02/12/2026 (tela, pagina «Aggiornamenti dei progetti»). Un **aggiornamento** è l'insieme delle modifiche di un account di Claude (lavoro o personale) a un progetto senza pause di più di 30 minuti. Lo calcola il database (`v_project_updates` su `v_project_activity`, dal registro `activity_log`). Le modifiche fatte da Simone nell'app non contano.
- **Sulla board**, nell'intestazione di ogni progetto (con il raggruppamento per progetto) c'è la pillola «↻ 2 ore fa», evidenziata se l'aggiornamento è delle ultime 24 ore. Nella pagina del progetto, accanto al titolo, «↻ Aggiornato 2 ore fa da Claude lavoro».
- Un clic apre il popup **«Aggiornamenti del progetto»** (`?aggiornamenti=<progetto>`): a sinistra gli ultimi aggiornamenti (quando, chi, quante modifiche); a destra cosa ha fatto quello scelto. Prima le richieste nuove con il biglietto **R15**, poi una riga per task con **R13.9**: «Nuovo», oppure il cambio di stato con le etichette degli stati e i campi cambiati, le attese e i blocchi. In fondo il resto del progetto (sezioni, checkpoint, persone). I titoli aprono il dettaglio del task o il popup della richiesta.

### Lingua

- Issue #73. L'interfaccia è in **inglese** (predefinito) o **italiano**: menu, etichette, messaggi, titoli delle pagine, date e numeri. I contenuti dei task, delle richieste e dei progetti restano come sono scritti.
- Si sceglie in **Personalizzazione › Lingua** («English» / «Italiano», ognuna nella sua lingua) e cambia subito, senza ricaricare. La scelta resta su questo dispositivo e nelle preferenze dell'account (`user_preferences.language`).
- Come funziona: ogni testo passa da `t()` o dalle pipe `t` e `tp` (plurali); la chiave è il testo italiano, l'inglese sta in `src/app/i18n/en.ts` e si carica a parte, solo quando serve. `pnpm lint` controlla che ogni testo abbia l'inglese.

### Icona del progetto

- Ogni progetto ha un'**icona disegnata** presa da una libreria (proposta: Lucide, da confermare nella sua issue). Nel database se ne salva il nome (`projects.icon`).
- Se l'icona manca o il nome è sconosciuto, al suo posto c'è un'**icona generica** (una cartella): mai le iniziali (issue #50).
- Un logo basta: se c'è il logo del progetto o quello del cliente, l'icona non si mostra (issue #66).
- L'icona è decorativa: il testo per i lettori di schermo resta il nome del progetto.

### Sfondo

- Dietro le board si può scegliere uno **sfondo**: prima una serie di sfondi predefiniti, poi anche un'immagine propria (serve Supabase Storage).
- La scelta sta in `user_preferences`: uno sfondo generale, eventualmente uno per progetto.
- Le colonne restano su un fondo pieno, così il testo mantiene il contrasto di almeno 4.5:1 con qualsiasi sfondo, in entrambi i temi.

### Menu laterale

- Scelto il 28/11/2026 dalle bozze (issue #66): a sinistra un **menu con etichette** (Board, Priorità), poi i **progetti** con il loro colore e un selettore Tutti / Lavoro / Personale; i progetti in pausa e chiusi stanno chiusi sotto. In fondo Cestino (con il numero dei task), Personalizza ed Esci.
- "Riduci il menu" lo trasforma in una **barra di icone** con una piccola etichetta; nella barra restano solo i riquadri dei progetti attivi.
- Sul telefono il menu si apre dal pulsante in alto, sopra la pagina; Esc o un clic fuori lo chiudono.
- Le sezioni, in ordine: Oggi (#31, al posto di Priorità), Lavoro (#134: Board, Elenco e Calendario in una pagina). Gli indirizzi `/`, `/task` e `/calendario` funzionano ancora, fino al menu nuovo (passo 8 della #127).
- Con molti progetti l'elenco non si stringe: scorre tutto il menu, e Cestino, Personalizza ed Esci restano sotto, mai coperti.

### Personalizzazione

- Pagina `/personalizzazione`: tema (Come il sistema, Chiaro, Scuro Grafite), stile delle schede (Bordo del progetto, Pulita) e numero di priorità.
- Il tema si salva nel database; stile delle schede, numero di priorità, menu ridotto e selettore dei progetti solo su questo dispositivo.
- La galleria con altri temi arriva con la issue #74.

### Telefono

- Le board non scorrono di lato: su un telefono si vede **una colonna alla volta**, con le schede delle colonne in alto (con il numero di task di ognuna).
- Le altre viste restano verticali: il tempo scorre dall'alto in basso, si scorre con la rotella o il dito, mai di lato.

### Colori e testi

- **Colori dal database**: `projects.color` (scuro, testo bianco sopra) e `features.color` (chiaro, testo `#3a1f45` sopra). Le feature di Nutrirea ce l'hanno già; le prime tre sono quelle del pavimento della v2: Pazienti `#f4bdd1`, Fondamenta `#c6abe3`, Accesso e sicurezza `#a5c9ed`.
- **Palette** (issue #66): tema chiaro grigio-ardesia (fondo `#f4f5f7`, testo `#1b1f24`, accento blu `#2f5bd3`) e tema scuro **Grafite** (fondo `#1b1c1f`, schede `#26272b`, testo `#ececee`). **Colori di stato** del chiaro: fatto `#2a6f1f`, in corso `#a86f00` (testo `#855800`), da fare `#2f5bd3`, bloccato `#b42328`. Carattere Plus Jakarta Sans. Il contrasto di ogni coppia è verificato da `pnpm lint`.
- Testi in italiano. Date brevi all'italiana ("24 nov").

## Lavoro

- Issue #134, tavola «Lavoro» del canvas. Voce **Lavoro** nel menu, `/lavoro`.
- Tre modi della stessa pagina: **Board · Elenco · Calendario**. Il modo sta nell'indirizzo (`?modo=elenco`, `?modo=calendario`; senza, la Board). Cambiando modo restano i filtri, il filtro per richiesta e il resto dell'indirizzo.
- Board, Elenco e Calendario sono le pagine qui sotto (Board condivisa, Task, Calendario), con il titolo «Lavoro» al posto del loro.

## Board condivisa (pagina iniziale)

La pagina di ogni mattina: tutti i task aperti di tutti i progetti, divisi per stato.

- Le quattro colonne delle regole comuni, con i task di tutti i progetti attivi.
- Filtri: Tutti, Lavoro, Personale (`project_scope`) e per progetto.
- In seguito, come opzione: righe per progetto (swimlane), che si possono chiudere.

## Board del progetto

- `/progetti/:id` si apre sulla scheda **Board**: le stesse colonne, solo con i task del progetto.
- Le altre schede sono **Cronologia**, **Sezioni**, **Richieste** e **Incroci** (sotto). La scheda scelta sta nell'indirizzo (`?vista=cronologia`, `?vista=sezioni`, `?vista=richieste`, `?vista=incroci`), così ricaricando la pagina resta quella.
- Le schede sono veri link o bottoni, con quella attiva segnalata ai lettori di schermo.

## Cronologia di un progetto senza stime (ex vista G)

- Solo vista compatta.
- Righe con una data (scadenza effettiva) in ordine di data; tra le righe le linee di oggi e dei checkpoint, in base alla data.
- Sotto, i task senza data, per priorità e impatto, con l'intestazione "Senza data · non collegati a nessun checkpoint".
- Linee orizzontali che attraversano tutto: i checkpoint (rosso, tratteggiato) e oggi (viola).

## Sezioni di un progetto

- Idea 1 della issue #88 (bozza «Mappa delle sezioni», canvas pagina «Richieste»). In alto quanto è fatto di tutto il progetto: la percentuale e i contatori (issue #128), da `v_project_progress`.
- Sotto, un riquadro per sezione (`features`, in ordine di posizione), più largo quanto più task ha: il colore della sezione, il nome, «10 task · 2 richieste», la percentuale fatta, i contatori e fino a tre task che aspettano una risposta o sono bloccati. I task senza sezione hanno un riquadro tratteggiato, in fondo. I conteggi vengono da `v_section_progress`.
- Un clic su un riquadro (un bottone vero, `aria-expanded`) elenca sotto tutti i task della sezione, anche quelli chiusi: gruppo, titolo, una riga di nota e la richiesta con il numero del task. «Chiudi» o un altro clic sul riquadro lo chiudono.
- Al telefono i riquadri vanno uno sotto l'altro.

## Incroci: sezioni × richieste

- Idea 3 della issue #88 (bozza «Sezioni × richieste», canvas pagina «Richieste»). Una tabella vera: le sezioni con task in riga («Senza sezione» in fondo), le richieste con task in colonna, dalla più recente, e «Senza richiesta» per ultima.
- In ogni casella un quadratino per task, nel colore del suo gruppo (dal database); passando sopra si legge il titolo. Le caselle con un task che aspetta una risposta hanno lo sfondo ambra chiaro.
- In fondo a ogni riga la percentuale fatta della sezione (`v_section_progress`), in fondo a ogni colonna quella della richiesta (`v_request_progress`), nell'angolo quella del progetto (`v_project_progress`). La colonna «Senza richiesta» non ha percentuale: il database non la calcola.
- Una casella è un bottone («Export, Mail di Alfredo: 1 fatto, 1 aspetta una risposta»): elenca sotto i suoi task, con il numero nella richiesta e una riga di nota.
- Con tante richieste la tabella scorre di lato dentro il suo riquadro, mai la pagina. Senza richieste dice che si riempie quando gli account le creano.

## Richieste di un progetto

- Scelta il 01/12/2026, idea 2 della issue #88. Una riga per richiesta (una mail, una riunione, una chiamata: tabella `requests`, issue #87): titolo; canale, persona e data; i contatori dei gruppi (issue #128); quello che è ancora aperto con le persone, «4 aperte con Marco» (domande e materiali senza risposta, `waiting_items` con `received_at` vuoto, issue #132) e, se ci sono, i task fatti con domande aperte.
- Prima le richieste con qualcosa da fare, poi le altre; dentro, dalla più recente.
- I gruppi e i conteggi li calcola il database (`v_request_progress`, `v_task_groups`): l'app li mostra e basta. Colori delle icone: Fatto (verde), Si può fare (blu), Manca una risposta (ambra), Bloccato (rosso), Sospeso (verde acqua).
- **La richiesta in un posto solo** (issue #132, tavola D, scelta il 03/12/2026): la riga non si apre qui. Tutta la riga è un bottone con la freccia che apre il **popup della richiesta** (Aperto, Conversazione, Task): testo, conversazione e task stanno solo lì. «Prepara la risposta» non c'è più: nel popup c'è «Copia come messaggio».
- I contatori si leggono come una frase («10 task: 3 fatti, 1 si può fare…») e al passaggio del mouse, o con il focus sulla riga, diventano un'icona per task. Al telefono vanno sotto il titolo.

### Stessa richiesta: card e dettaglio (idea 4 della issue #88)

- I task della stessa fonte sono **numerati** (scelto il 01/12/2026, bozza «Numeri B», canvas pagina «Numeri», anche al telefono): un riquadro «4/7» prima del titolo, il quarto dei sette task della richiesta. Il numero è `tasks.request_position`, scritto dagli account nell'ordine del testo della fonte; il «di 7» è il numero più alto della richiesta (`v_request_progress.last_position`), contando anche i task annullati o nel cestino.
- Sulla card di un task con una richiesta, al posto della fonte del task: il biglietto **R3.8** prima del titolo e, sotto, il titolo intero della richiesta (issue #110). Quanti sono fatti non c'è (sarebbe ridondante): sta nel dettaglio e nella scheda Richieste. Ogni card è alta quanto il suo contenuto.
- **Raggruppando per «Fonte specifica»** (scelto il 01/12/2026, bozza «Fonti A», canvas pagina «Fonti»): i task con una richiesta stanno nel gruppo della richiesta. L'intestazione ha il titolo della richiesta; sotto canale · persona · data, «N task qui» e il cerchietto di tutta la richiesta, anche dei task in altre colonne (dal database, issue #130). I task senza richiesta restano raggruppati per canale, data e persona, senza barra; «Senza fonte» resta in fondo. Le richieste dei task già presenti le creano gli account (riga `requests` di `agent_instructions`).
- Nel dettaglio, a sinistra: la frase della fonte da cui nasce il task, parola per parola («Da «Mail di Alfredo…» · Email · Alfredo · 12 nov»). A destra, dalla issue #138, la **scheda della richiesta** con tutti i suoi task (vedi «Popup di dettaglio»); prende il posto della riga «Stessa richiesta» della issue #132.

## Mappa di un progetto con piano (E, oggi solo Nutrirea)

Prende il posto della Cronologia nei progetti con un piano (`projects.weekly_hours` impostato).

- Fonte: `v_tasks` del progetto, ordinati per `position`; `checkpoints`; `features`; `projects.weekly_hours`; `projects.start_date` o il primo giorno del piano.
- **Pause del piano nel database** (per esempio le feste dal 21/12/2026 al 3/1/2027), non scritte nel codice dell'app: si aggiungono con una migrazione quando si costruisce la mappa.
- **Vista proporzionale** (predefinita): 1 ora = 48 px in verticale; ogni scheda è alta quanto le sue ore e sta all'altezza in cui cade nel piano.
  - Binari a sinistra: giorni (tessere con giorno della settimana e numero, weekend in grigio, oggi bordato), mese, righello delle ore (tacca ogni ora, etichetta ogni 5), feature.
  - Il calendario del piano: 10 ore a settimana a partire dal 25/10/2026 (come nella v2), saltando le pause.
  - Ore fatte = somma delle stime dei task chiusi; "oggi" = ore che il piano prevede alla data di oggi.
  - Linee: checkpoint (rosso, tratteggiato), oggi (viola), ore fatte (verde). Lo scarto tra fatto e piano è una fascia arancio chiaro.
- **Vista compatta** (pulsante "Altezza dei task: Proporzionale alle ore | Compatta"): tutte le righe uguali, stesso ordine. I binari mostrano data di inizio nel piano e ore di ogni task; checkpoint, ore fatte e oggi si posizionano dentro la riga giusta. Va detto chiaramente che l'altezza non è più la durata.
- Pulsanti "Vai a oggi" e "Vai al prossimo checkpoint".

## Task

- Issue #72, bozza **B** del 02/12/2026 (canvas, pagina «Task ad albero»). Voce **Task** nel menu, `/task`.
- **A sinistra un albero** (`role="tree"`): i progetti attivi nell'ordine dei progetti (#70), con quanti task hanno, e sotto ciascuno i suoi rami. In fondo a ogni progetto «Senza sezione» o «Senza richiesta». Progetti e rami senza task non compaiono. I titoli vanno a capo, non si tagliano.
- **«Dividi per: Richieste | Sezioni | Persone»** (scelta di Simone del 02/12/2026, Persone e Richieste come predefinito dalla #134): i rami sono le richieste (`requests`, la più recente prima), le sezioni (`features`, nella loro posizione, col loro colore) oppure le persone della fonte (per nome, poi «Senza persona»).
- Divise per richiesta, ogni richiesta ha i suoi contatori (passandoci sopra, un'icona per task) e il menu ⋮ (apri la richiesta, mostra i suoi task nel Lavoro); sotto, i task sono «.3».
- **A destra i task del ramo scelto**: titolo, stato, fonte, scadenza («Scaduto il 26 nov» in rosso se è aperto e passato). Scegliendo un progetto, tutti i suoi task divisi per ramo. Per una richiesta, sotto il titolo chi l'ha chiesta, come e quando, e i task col loro numero nella richiesta, in quell'ordine.
- Tastiera: ↑ ↓ cambiano riga, → apre il progetto o entra nei rami, ← risale o chiude, Home e Fine, Invio sceglie il ramo. Un clic sulla freccia apre o chiude il progetto senza sceglierlo.
- Un clic sul titolo apre il dettaglio del task (`?task=`, issue #106); dopo una modifica la pagina si ricarica.
- Valgono i filtri condivisi (issue #69). Di base solo i task aperti (Da fare, In corso, Sospeso); **«Anche fatti e annullati»** aggiunge gli altri. I task nel cestino non ci sono mai.
- Divisione, ramo e chiusi stanno nell'indirizzo: `?dividi=sezioni&ramo=<progetto>/<sezione>&chiusi=1`.
- Al telefono l'albero viene prima e l'elenco sotto.

## Calendario

- Issue #71, bozze nel canvas, pagina «Calendario». Voce **Calendario** nel menu, `/calendario`.
- Mostra solo ciò che è aperto (scelta del 02/12/2026):
  - la scadenza effettiva dei task aperti (Da fare, In corso, Sospeso) dei progetti attivi;
  - i checkpoint non completati, con la bandierina;
  - le attese con una domanda ancora da fare, nel giorno entro cui chiederla, con la clessidra («Chiedere a Alfredo: …»).
- Ogni voce comincia con il nome breve del progetto nel suo colore. Ciò che è scaduto è rosso e in alto c'è «N in ritardo». Il bottone **«Progetti (N)»** apre l'elenco dei progetti con scadenze nel periodo e quante ne hanno.
- **Mese**: una tabella da lunedì, oggi evidenziato, i giorni fuori mese sbiaditi, al massimo tre voci per giorno e «+N altri», che apre la settimana di quel giorno. **Settimana**: sette colonne con i titoli interi.
- Frecce e «Oggi» cambiano periodo; da tastiera ← → e T. Vista e giorno stanno nell'indirizzo (`?vista=settimana&giorno=2026-12-02`).
- Un clic su un task o su una domanda apre il dettaglio del task (`?task=`, issue #106); i checkpoint sono solo testo. Dopo una modifica fatta nel dettaglio il calendario si ricarica.
- Al telefono un elenco per giorno: prima «In ritardo», poi «Oggi» e i giorni successivi del periodo che hanno qualcosa.
- Valgono i filtri condivisi e il filtro per richiesta (issue #134): task e domande seguono il loro task, come sulla board; i checkpoint seguono solo Progetti e Ambito e spariscono con ogni altro filtro. Nella settimana e nell'elenco del telefono i task hanno il biglietto R13.3.

## Oggi

Per decidere cosa fare oggi in tutti i progetti e in che ordine (issue #31, board «Oggi» del canvas approvata il 03/12/2026). Prende il posto dell'elenco per priorità (ex vista F): `/priorita` porta a `/oggi`, prima voce del menu.

- In alto la data, il focus di oggi e due bottoni con il numero: **Checkpoint** (giorni che mancano, task da chiudere prima; rosso entro 2 giorni, ambra entro 7) e **Da chiedere** (persone con domande da fare e attese). Si aprono in un riquadro che Esc chiude.
- **Suggeriti** (a sinistra): i task di livello 1 e 2 di `v_priorities`, raggruppati per richiesta. Le richieste vengono nell'ordine del loro suggerito migliore, i task sempre nell'ordine della richiesta; quelli senza richiesta in fondo. Ogni task ha il suo numero (#1 = il primo per `priority_rank`) e il perché in parole (focus di oggi, scadenza, sblocca altri task, da chiedere a…). Un suggerito già nel piano resta, segnato «✓ Nel piano». Filtri Tutti / Lavoro / Personale e per progetto, solo sui suggeriti. La colonna si riduce a una striscia con i totali.
- **Piano di oggi** (a destra): i task scelti, anche fuori dai filtri, raggruppati per richiesta; una richiesta sta dove sta il suo primo task. Ogni task con stato, «suggerito #n» o «aggiuntivo», e × per toglierlo.
- **Intestazione della richiesta**: progetto, R13, titolo e gli anelli «5/7 da fare» (grigio), «4/6 da fare oggi 2+2» (blu i suggeriti, viola gli aggiuntivi) e, nel piano, «1/4 fatti oggi» (verde). Sotto, «Tutti i N task della richiesta» elenca ogni task per aggiungere anche gli altri.
- Si riordinano le richieste del piano trascinandole o con Su e Giù (bottoni veri, per la tastiera).
- Il piano sta in `day_plan` (migrazione `20261221095955_day_plan.sql`): giorno, task, posizione. L'app legge e scrive solo `v_day_plan_today`, così la data è quella di Roma e la mette il database. Un task fatto resta nel piano del giorno; un task non fatto non passa da solo al giorno dopo. L'ordine scelto a mano è una decisione per la giornata, non una priorità: l'unica regola di priorità resta `v_priorities`.

## Ordine di costruzione

Fatto:

1. Login (email e password) e guardia sulle pagine.
2. Elenco per priorità di tutti i progetti (ex vista F), in sola lettura.
3. Vista di un progetto senza stime (ex vista G), in sola lettura, e menu dei progetti.

Epic #32, board:

4. Board condivisa in sola lettura, pagina iniziale (#30).
5. Board del progetto con la scheda Cronologia (#27).
6. Icona disegnata per ogni progetto (#28).
7. Spostare i task tra le colonne: la prima scrittura dall'app (#29).
8. Oggi, che sostituisce l'elenco per priorità (#31).
9. Sfondo personalizzato (#25).

Dopo:

10. Mappa di un progetto con piano (E), proporzionale e compatta, con le pause nel database.
11. Altre modifiche a mano dal pannello di dettaglio: prossima azione, impatto, blocchi, attese chieste o ricevute.
12. Pubblicazione su Netlify.
