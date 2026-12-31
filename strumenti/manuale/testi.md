<!-- Testi scritti a mano del manuale PDF (strumenti/manuale/LEGGIMI.md).
     Quello che si può ricavare dal codice NON si scrive qui: entra da solo al posto di {{…}}.
     Ogni capitolo dichiara con "note:" le note di .claude/rules di cui parla: prove/manuale.test.mjs ferma il commit se una nota non è citata. -->

# In breve
<!-- note: struttura-app, interfaccia, codice-comune -->

**Cecutti Hub** è il gestionale dell'azienda: campi, stalla, magazzino, mezzi, fatture, bilancio, personale e documenti in un solo programma, sul telefono e sul computer. Fino alla versione 1.86 si chiamava "Campo e Stalla", nome che resta in qualche cartella e nel codice.

Le pagine sono divise in cinque aree:

| Area | A cosa serve | Chi la vede |
|---|---|---|
| Campagna | Campi, mappa, catasto, lavori, quaderno, magazzino, mezzi, meteo, fotovoltaico | Tutti |
| Stalla | Capi, parti, latte, razioni, box e silos, sanitario, tracciabilità | Tutti |
| Notizie e mercati | Rassegna del giorno e prezzi di latte, alimenti, concimi, gasolio | Tutti |
| Conti | Fatture, banca, bilancio, IVA, personale | Solo il titolare |
| Archivio | Tutti i documenti del PC, sicurezza, errori dell'app | Solo il titolare |

Cinque idee spiegano quasi tutto quello che l'app fa:

- **I dati stanno prima di tutto sul dispositivo.** L'app legge e scrive in un archivio suo dentro il telefono o il computer: per questo è veloce e funziona senza rete.
- **Internet serve a mettere d'accordo i dispositivi.** Appena c'è rete le modifiche passano per l'archivio online e arrivano agli altri.
- **I documenti restano sul PC.** L'archivio dei documenti è sul computer dell'ufficio; l'app lo legge attraverso un piccolo programma chiamato "ponte".
- **Quello che è sicuro si salva da solo, il resto lo decidi tu.** Ogni automazione mette i casi incerti in "Da controllare", con la proposta pronta.
- **Una versione nuova esce solo se passa le prove.** Se una prova fallisce, il sito resta alla versione di prima.

# L'infrastruttura
<!-- note: supabase-dati, app-pc, app-android, service-worker -->

L'infrastruttura è l'insieme dei pezzi che fanno funzionare l'app. Sono in tre posti: i tuoi dispositivi, il PC dell'ufficio e internet.

{{schema}}

## I pezzi, uno per uno

| Pezzo | Dove sta | Che cosa fa |
|---|---|---|
| App nel browser | Telefono e computer | È l'app vera e propria. Si apre dal sito e si può installare come un'app normale |
| App Android | Telefono | Un guscio che apre lo stesso sito, con in più la stampa, il salvataggio dei file e il tasto Indietro di Android |
| Programma per il PC | Computer dell'ufficio | La stessa app in una finestra sua. Parte con Windows, resta vicino all'orologio e tiene accesi il ponte e i lavori dell'archivio |
| Archivio sul dispositivo | Dentro il browser o il programma | La copia locale di tutte le registrazioni, delle mappe già viste e degli allegati già aperti |
| Supabase | Internet | L'archivio online: accessi, registrazioni di tutti i dispositivi, allegati. Fa anche i lavori della mattina, a PC spento |
| GitHub | Internet | Conserva il codice con tutta la sua storia, fa girare le prove e pubblica il sito e i programmi da installare |
| Archivio dei documenti | PC dell'ufficio | Il catalogo di tutti i documenti: dove sono, che cosa sono, il testo che contengono |
| Ponte dell'archivio | PC dell'ufficio | Fa parlare l'app con l'archivio dei documenti. Risponde solo a programmi dello stesso PC |
| IA sul PC (LM Studio) | PC dell'ufficio | Il modello di intelligenza artificiale locale: gratis, i dati non escono dal computer, ma è lento |
| Claude | Internet | L'intelligenza artificiale di Anthropic, a pagamento, usata per Chiedi, Registra con testo libero, la rassegna, il controllo della sicurezza, le categorie delle fatture e i preventivi |
| Sito di prova | Internet (Cloudflare) | Una copia dell'app con dati finti per provare le novità. È staccata dai dati dell'azienda |

## Che cosa succede se un pezzo si ferma

| Si ferma… | Continua a funzionare | Non funziona |
|---|---|---|
| La rete | Aprire l'app, leggere e registrare; mappe già viste, tranne le foto AGEA e della Regione | Sincronizzazione, meteo nuovo, mappe nuove, satellite, catasto, Claude. Le modifiche partono da sole quando la rete torna |
| Il PC dell'ufficio | Tutta l'app su telefono e altri computer, rassegna, avvisi | Archivio dei documenti, carico automatico dei documenti, IA sul PC, copia settimanale |
| Il ponte | Tutto il resto dell'app, anche sul PC | Come sopra: il collegamento con l'archivio e i documenti |
| Supabase | L'app sui singoli dispositivi con i dati già scaricati | Sincronizzazione, primo accesso, allegati non ancora scaricati, rassegna, avvisi, particelle nuove del catasto e, se la chiave non è sul dispositivo, Chiedi con Claude |
| GitHub | L'app già aperta almeno una volta, dalla sua copia | L'arrivo di versioni nuove |

## Di che cosa è fatto il programma

L'app è scritta in JavaScript semplice, senza strumenti che la trasformano prima di pubblicarla: il codice che si legge è quello che gira. Le funzioni che la rete non deve vedere (chiavi, invio degli avvisi) stanno nelle funzioni online di Supabase.

{{numeri}}

| Parte già pronta | A cosa serve |
|---|---|
| Leaflet e Geoman (`leaflet`, `geoman`) | La mappa e il disegno dei confini |
| PDF.js (`pdfjs`) | Leggere il testo dei PDF |
| Tesseract (`tesseract`) | Lettura ottica dei documenti scansionati, sul dispositivo |
| Supabase (`supabase`) | Il collegamento con l'archivio online |
| three.js (`three`) | I modelli in 3D del trattore e della stalla |
| shpjs (`shpjs`) | Leggere gli shapefile del CAA |

Le funzioni online su Supabase:

| Funzione | Che cosa fa |
|---|---|
| `avvisi` | Ogni mattina manda le notifiche ai telefoni, anche ad app chiusa |
| `catasto` | Passa all'app le mappe del catasto dell'Agenzia delle Entrate, che non si lascia interrogare direttamente dalle pagine web |
| `chiedi` | Porta le domande della chat a Claude tenendo nascosta la chiave; risponde solo a chi fa parte dell'azienda |
| `rassegna` | Ogni mattina legge i portali e i prezzi e scrive la pagina del giorno |
| `sicurezza` | Ogni lunedì cerca falle nelle librerie, nel database, nel sito e nelle notizie di sicurezza |

# Il viaggio di un dato
<!-- note: supabase-dati, avvio-veloce, service-worker -->

## Quando registri qualcosa

1. Tocchi Salva: la registrazione si scrive subito nell'archivio del dispositivo e la vedi nella pagina.
2. La modifica entra in una coda "da inviare", che resta lì anche se chiudi l'app.
3. Con la rete, dopo circa un secondo, parte verso l'archivio online.
4. Gli altri dispositivi accesi la ricevono in tempo reale. In più, ogni dispositivo ricontrolla ogni 90 secondi, quando torna la rete e quando riapri l'app.

## Se due persone cambiano la stessa cosa senza rete

L'app confronta casella per casella. Se uno ha cambiato il peso e l'altro il nome, restano tutte e due le modifiche. Se hanno cambiato proprio la stessa casella vale l'ultimo dispositivo che invia, e in "La mia azienda" compare un avviso con il valore dell'altro. Un dato cancellato da uno ma modificato dall'altro non si perde.

## Foto e documenti allegati

Gli allegati viaggiano separati dalle registrazioni: nella registrazione resta solo il riferimento e il file si scarica quando lo apri. Le foto si riducono prima dell'invio; i PDF restano come sono, fino a 12 MB.

## Come arriva una versione nuova

1. La modifica al codice passa le prove automatiche e il giro di tutte le pagine.
2. Il sito si pubblica da solo.
3. Ogni dispositivo controlla ogni ora, e quando torni sull'app, se c'è una versione nuova; la scarica mentre lavori.
4. La versione nuova si mette alla prossima apertura, oppure subito con "Aggiorna ora".

L'app si apre sempre dalla copia che ha sul dispositivo, quindi parte in fretta anche con poco segnale. Il programma per il PC controlla ogni 3 ore e si aggiorna quando la finestra è chiusa. L'app Android va reinstallata solo quando cambia la sua parte Android: le pagine si aggiornano da sole.

**Apertura veloce (in prova).** Si accende dispositivo per dispositivo: mostra subito campagna e stalla e carica i Conti un attimo dopo. Finché la lettura non è finita l'app non salva e non sincronizza niente, per non creare doppioni.

## I cassetti dei dati

Ogni registrazione sta in un "cassetto" (raccolta). Quelli riservati li legge solo il titolare.

| Cassetto | Contenuto | Chi lo legge |
|---|---|---|
| `campi` | Campi, confini, colture per annata | Tutti |
| `divisioni` | Campi divisi in parti e riuniti | Tutti |
| `operazioni` | Lavori, trattamenti, concimazioni, semine, raccolte | Tutti |
| `carichi` | Pesate del raccolto | Tutti |
| `suolo` | Analisi del terreno | Tutti |
| `pac` | Dati della domanda PAC e del piano colturale grafico | Tutti |
| `satellite` | Vigore dei campi già calcolato | Tutti |
| `prodotti` | Prodotti del magazzino | Tutti |
| `movimenti` | Carichi e scarichi del magazzino | Tutti |
| `mezzi` | Trattori e macchine | Tutti |
| `manutenzioni` | Tagliandi, riparazioni, pezzi cambiati | Tutti |
| `capi` | Animali | Tutti |
| `eventi` | Parti, fecondazioni, diagnosi, asciutte, cure | Tutti |
| `latte` | Latte di ogni giorno | Tutti |
| `razioni` | Razioni per gruppo | Tutti |
| `strutture` | Stalle e box | Tutti |
| `silos` | Silos e il loro contenuto | Tutti |
| `misure` | Dati importati da collari e sala di mungitura | Tutti |
| `invii` | Eventi da mandare ad altri programmi di stalla | Tutti |
| `tracciabilita` | Registri degli alimenti per il caseificio | Tutti |
| `note` | Appunti | Tutti |
| `operatori` | Persone che lavorano e patentini | Tutti |
| `fotovoltaico` | Produzione dell'impianto, giorno per giorno | Tutti |
| `fonti` | Portali scelti per la rassegna | Tutti |
| `rassegna` | Pagine della rassegna, una al giorno | Tutti |
| `mercati` | Serie dei prezzi | Tutti |
| `errori` | Errori dell'app, ripuliti dai dati | Tutti |
| `config` | Impostazioni dell'azienda e diario delle automazioni di campagna e stalla | Tutti |
| `fatture` | Fatture di acquisto e di vendita | Solo titolare |
| `bilanci` | Bilancini, conto economico, stato patrimoniale | Solo titolare |
| `paghe` | Cedolini e bilancini paghe | Solo titolare |
| `pagamenti` | Stipendi, anticipi, prestiti, F24, contributi | Solo titolare |
| `econfig` | Impostazioni dei Conti, proprietari dei terreni, collegamenti ai documenti, diario riservato | Solo titolare |
| `sicurezza` | Resoconto del controllo settimanale | Solo titolare |

# Chi vede che cosa
<!-- note: supabase-dati -->

Ognuno entra con il proprio account (email e password). I permessi li sceglie il titolare in "La mia azienda", sezione Persone.

| Persona | Campagna, Stalla, Notizie | Allegati dei mezzi | Conti e Archivio |
|---|---|---|---|
| Titolare | Legge e scrive | Sì | Sì |
| Collaboratore | Legge e scrive | Sì | No |
| Collaboratore senza allegati | Legge e scrive | No | No |
| Solo lettura | Legge soltanto | No | No |

- **Il divieto non è solo nascosto a video.** È l'archivio online che si rifiuta di consegnare i dati riservati a chi non è titolare.
- **Per entrare in azienda serve il codice di invito**, che vede solo il titolare. Quando un collaboratore lascia l'azienda si toglie la persona e si genera un codice nuovo.
- **Blocco con codice.** Su ogni dispositivo si può chiedere un codice all'apertura e dopo qualche minuto di inattività. Blocca l'app, ma non cifra i dati sul dispositivo: resta importante il blocco dello schermo del telefono. Il codice dimenticato non si recupera; si cancellano i dati del dispositivo e si riscaricano con l'accesso.

# Che cosa succede da solo
<!-- note: automazioni, avvisi, report, archivio-pc, organizzazione -->

## Una giornata tipo

| Quando | Che cosa succede | Dove |
|---|---|---|
| Ore 6 (7 con l'ora legale) | Rassegna del giorno e prezzi aggiornati | Supabase |
| Ore 7 (8 con l'ora legale) | Avvisi sul telefono, solo se c'è qualcosa da dire | Supabase |
| Dalle 7 alle 21:30, ogni 2 ore | Ricerca dei documenti nuovi sul PC, lettura, classificazione e proposte di cartella | PC |
| Una volta al giorno | Rilettura delle scansioni vecchie, al massimo 2 ore | PC |
| All'apertura dell'app e ogni 30 minuti | Giro del Centro automatico | App |
| Una volta al giorno | Controllo del vigore dei campi dal satellite, fermo in inverno | App |
| Lunedì | Controllo della sicurezza, controllo dell'app, ricerca di modelli IA migliori | PC e Supabase |
| Una volta alla settimana | Copia di sicurezza completa sul PC | App e PC |
| Il primo del mese | Report del mese finito | App |

## Il Centro automatico

È la pagina **Automatico**, il punto da cui partono e si controllano gli automatismi dell'app. Lavora solo mentre l'app è aperta e i dati sono sincronizzati.

- **Un dato incerto non si salva mai da solo.** Va in "Da controllare" con la proposta: Conferma, Scarta o, quando ci sono, le altre scelte. Uno scartato non torna.
- **C'è un diario.** Per 30 giorni ogni giro dice che cosa ha scritto. Con Annulla si torna a prima; quello che nel frattempo hai cambiato a mano non si tocca.
- **Un giro alla volta**, e niente parte se sei in sola lettura.

Le automazioni che ci sono adesso:

{{centro}}

## Tutte le automazioni, posto per posto

Con il programma per il PC installato, i primi tre lavori di Windows (file nuovi, scansioni vecchie, ponte) sono spenti: li fa il programma.

{{automazioni}}

# Come lavora dietro ogni parte

## Campi, mappa e catasto
<!-- note: mappa-catasto, proprieta -->

- **Superfici.** Gli ettari si calcolano dal confine disegnato o importato (KML, GeoJSON, shapefile). Importando di nuovo lo stesso file non si creano doppioni: un campo con lo stesso confine si riconosce.
- **Catasto.** Foglio, particella e confine arrivano dai servizi pubblici dell'Agenzia delle Entrate, attraverso la funzione online `catasto`.
- **Satellite.** Le immagini sono quelle di Sentinel-2, un passaggio ogni 2-5 giorni, dal 2017. L'app scarica solo il riquadro del campo e calcola vigore, acqua nelle piante, ristagni e terreno coperto; scarta le nuvole.
- **Avviso di calo del vigore.** Scatta solo se il vigore scende di colpo in due immagini di fila e nessun lavoro registrato lo spiega. È voluto che avvisi poco: meglio un avviso in meno che uno falso.
- **Proprietari dei terreni.** Vengono dalle visure caricate dal titolare. Sono dati di altre persone, quindi li vede solo il titolare.

## Quaderno di campagna, trattamenti e azoto
<!-- note: quaderno, nitrati -->

- **Controlli mentre registri.** L'app confronta il trattamento con la banca dati del Ministero della Salute e con i dati dell'azienda: coltura in etichetta, dose, numero di interventi, intervallo, carenza, giacenza, patentino, controllo dell'irroratrice, vento e pioggia.
- **Completamento da solo.** Dose e quantità si ricavano l'una dall'altra con gli ettari; il meteo si aggiunge se c'è l'ora di inizio. Gli altri dati mancanti si segnalano, non si inventano.
- **Registro digitale.** Dal 1° gennaio 2027 il registro dei trattamenti è obbligatorio in formato elettronico. L'app prepara già il file; il formato ufficiale di consegna va confermato con il CAA o il Ministero.
- **Azoto.** Il bilancio confronta l'azoto distribuito con i limiti della zona. I valori di partenza sono indicativi: vanno fatti controllare dal tecnico.

## Magazzino
<!-- note: magazzino -->

- **Entra** dalle fatture d'acquisto: le righe riconosciute con certezza (codice del fornitore, numero di registrazione, abbinamento già insegnato) si caricano da sole, le altre aspettano una conferma e insegnano per la volta dopo.
- **Esce** con i trattamenti e le concimazioni registrate, le razioni con lo scarico automatico e il gasolio dei lavori con le ore.
- **I prezzi restano riservati.** Un collaboratore vede il carico ma non il prezzo né il fornitore; al titolare l'app li ricostruisce dalla fattura.
- **Fitofarmaci.** Numero di registrazione, sostanze e scadenza arrivano dalla banca dati del Ministero.

## Stalla e latte
<!-- note: stalla, latte, tracciabilita -->

- **Stato della vacca.** Lattazione, gravidanza, parto previsto e cose da fare si calcolano dagli eventi registrati, completati con i report di Si@lleva.
- **Latte.** Dalla fattura mensile del caseificio l'app legge le consegne giorno per giorno, i premi, le trattenute e le analisi. Prima di salvare controlla che litri, righe e totale tornino.
- **Caldo.** Per ogni ora delle previsioni si calcola il THI, l'indice di temperatura e umidità: sotto 68 nessuno stress, 68-71 lieve, 72-78 moderato, 79-88 forte, da 89 grave.
- **Silos.** L'app stima i giorni di autonomia dalle razioni e distingue il prodotto aziendale da quello comprato.
- **Tracciabilità.** I registri per il caseificio si compilano dalle fatture dei mangimi e dalle raccolte rimaste in azienda.

## Mezzi e modelli in 3D
<!-- note: mezzi-3d -->

- **Ore.** Dopo l'ultima lettura del contaore, l'app aggiunge le ore dei lavori registrati con quel mezzo.
- **Manutenzioni.** Ogni pezzo ha un intervallo a ore e a mesi: vale quello che arriva prima. Gli intervalli di partenza sono indicativi e si possono cambiare.
- **3D.** I modelli del trattore e della nuova stalla si disegnano direttamente sul dispositivo.

## Fotovoltaico
<!-- note: fotovoltaico -->

La produzione entra caricando il file Excel del portale dell'inverter; ricaricarlo non crea doppioni. I giorni senza dati si elencano e non valgono come zero. Non c'è un collegamento automatico con il portale.

## Fatture
<!-- note: conti, conti-fatture, conti-controllo-rls, conti-automatico -->

1. Una fattura arriva perché la carichi tu o perché l'archivio del PC l'ha trovata.
2. L'app legge XML, P7M, ZIP del cassetto fiscale e PDF. Se il PDF è un'immagine usa la lettura ottica.
3. Controlla che le righe facciano il totale e che la fattura non ci sia già: è una copia solo se ha anche lo stesso numero.
4. Dà a ogni riga una categoria con le regole, che puoi cambiare.
5. La riga alimenta magazzino, tracciabilità, latte, centri di costo e conto economico: si carica una volta sola.

**Note di addebito.** Le note dell'azienda sanitaria e dell'associazione allevatori non passano dalla fattura elettronica: l'app le legge dal PDF, anche scansionato, e controlla che righe e totale tornino. Nel confronto con l'elenco del portale non contano come differenze. Un PDF in un formato sconosciuto si confronta con le fatture già caricate (partita IVA, numero, data e totale): se è una copia si collega a quella.

**Fatture mancanti** confronta quelle caricate con l'elenco dell'anno del portale e cerca nell'archivio del PC quelle che non ci sono. **Preventivi** porta le offerte alla stessa unità, con trasporto, sconto e giorni di pagamento.

## Banca e personale
<!-- note: conti-banca-paghe, conti-mutui -->

- **Estratti conto e contabili.** L'app riconosce ogni movimento da nome, IBAN, importo, data e causale e lo abbina a fatture, stipendi, F24 e contributi. Ricorda i giorni già letti, così un estratto ricaricato non fa doppioni.
- **Distinte RiBa.** La banca addebita gli effetti con un movimento solo, senza numeri di fattura. L'app legge la distinta dell'home banking: controlla che numero di effetti e totale tornino con quelli scritti dalla banca, poi cerca per ogni ditta la fattura con quell'importo e una scadenza vicina, oppure due o tre documenti (anche una nota di credito) che insieme fanno l'importo al centesimo. Il pagamento prende la data della scadenza. Se c'è più di un modo di arrivare all'importo la riga va in Da controllare. Le RiBa rifiutate non contano come pagate.
- **Stipendi.** Prima conta il mese scritto nella causale; se manca, il pagamento va al mese ancora aperto più adatto. Gli omonimi e i casi incerti li decidi tu.
- **Cedolini.** Si leggono dal PDF del consulente e si confrontano con il bilancino delle paghe.
- **Mutui.** L'app legge i piani di ammortamento di CrediFriuli e Banca 360 dall'archivio del PC, anche scansionati, e calcola debito residuo, prossime rate e interessi. Le rate si confrontano con gli addebiti in banca e con le certificazioni. Se una riga scansionata non si legge, il numero si ricava dalle righe vicine ed è segnato "circa". Con il tasso variabile valgono gli importi dell'ultimo piano letto.

L'app legge i documenti della banca, non entra nel conto e non può fare pagamenti.

## Bilancio e indici
<!-- note: conti-bilancio -->

- **Panoramica.** Divide gli acquisti fra spese correnti e investimenti, confronta con l'anno prima solo i mesi chiusi e mostra che cosa resta da incassare e da pagare dopo l'ultimo estratto conto.
- **Conto economico.** Parte dal bilancino del commercialista; quello che manca (personale, ammortamenti) si completa con le paghe e il registro dei beni.
- **Schema RICA.** Mette a confronto bilancino e fatture, voce per voce, nella forma dei bilanci agricoli.
- **Centri di costo.** Dividono costi e ricavi fra Stalla, Campagna, Spese generali e Banca e finanza.
- **I numeri si rifanno da soli** quando cambia un dato da cui dipendono.

Sono numeri per gestire l'azienda. Non sostituiscono il commercialista e non servono per le tasse.

## Archivio dei documenti
<!-- note: archivio-pc, archivio-ponte, archivio-app, scansioni -->

1. Il programma sul PC guarda le cartelle scelte e dà a ogni file un'impronta: così riconosce copie, spostamenti e file cambiati.
2. Legge il testo; per le scansioni usa la lettura ottica, prima veloce e poi, dove serve, più precisa.
3. Classifica in 17 aree con tipo, data, ditta o persona, e propone un nome senza importo: le fatture di acquisto con la data davanti ("2026-04-27 - Fornitore - n 123"), quelle di vendita con numero, mese e giorno ("16 - Aprile 27 - Cliente"), gli altri documenti con il contenuto davanti e la data in fondo ("Contratto - Ditta - Affitto terreni - 2026-04-27"). I file già nominati così nella cartella principale tengono il loro nome. Usa prima le cartelle e le regole, poi l'IA del PC per i casi incerti.
4. Dall'app confermi o correggi: ogni correzione diventa un esempio per le volte dopo.

**File nuovi.** Dopo ogni giro il programma propone una cartella e un nome per i documenti arrivati in Download. Impara da come sono sistemati quelli già in archivio: guarda i più simili, e per ditta e numero legge il documento, non il nome dello scaricamento.

Dai documenti simili impara anche come si chiamano: il tipo, chi è l'altra parte, e accanto a quali parole stanno il numero e la data giusti. Se una cartella porta il nome di una persona, il programma controlla con codice fiscale e nome che il documento sia proprio il suo. Visure del catasto, cedolini del mese, bilancini delle paghe e avvisi di addebito dello studio si leggono per intero e, se il PDF è l'originale, sono proposti come "Sicuro". Tutto quello che si impara resta sul PC.

La data di una legge o di un decreto citati nel testo non viene presa per la data del documento. Se una data non è confermata dalle parole vicine resta fuori dal nome e si chiede a te. Se due documenti hanno lo stesso tipo, la stessa ditta, numeri rari in comune e un testo simile, il programma avverte che potrebbero essere lo stesso foglio. Per le scansioni dal telefono l'app confronta anche le fatture già nei Conti e corregge data e numero nel nome. Ogni mese il Report conta quante proposte erano giuste e quante sono state corrette: dal PC escono solo i numeri, non i nomi dei documenti.

- Un file scaricato si sposta solo quando premi "Sposta in archivio" nella pagina File nuovi. Fanno eccezione le scansioni fatte con il telefono, descritte qui sotto.
- Prima di spostarlo il programma controlla che sia ancora lo stesso file e che non ci sia già in archivio. Non sovrascrive e non cancella mai.
- Ogni spostamento resta in un elenco con "Annulla", che rimette il file dov'era con il nome di prima.

A parte questi spostamenti chiesti da te, il catalogo non sposta e non copia i file. I documenti con password o PIN scritti dentro si segnano come riservati: il loro testo non si salva e non va a nessuna intelligenza artificiale.

Il **ponte** risponde solo dallo stesso PC e solo alle pagine dell'app. Per questo l'archivio non si apre dal telefono.

**Scansioni dal telefono.** Il documento fotografato diventa un PDF e fa questo giro:

1. Resta sul telefono finché non c'è rete, poi va nello spazio file online, nella cartella che vede solo il titolare.
2. Cecutti Hub aperto sul PC lo prende e lo consegna al collegamento con l'archivio, che lo mette in Download.
3. Il programma dell'archivio lo legge e propone il nome e le cartelle più probabili, al massimo quattro. Se dopo lo scatto hai toccato il tipo (Fattura, DDT, Bonifico, Stalla, Personale), cerca solo fra le cartelle adatte. Il tipo è facoltativo e si può cambiare anche dopo. Se l'anno del documento non si legge, lo scegli tu fra gli ultimi quattro.
4. Se è riconosciuto con certezza va in archivio da solo. Altrimenti la proposta compare sul telefono e aspetta la conferma. "Annulla" lo rimette in Download.
5. Se il PC ha già l'originale dello stesso foglio, in Download o in archivio, lo propone al posto della scansione, ma scegli sempre tu: timbri, firme e appunti stanno solo sulla scansione. Se tieni l'originale, la scansione resta in Download e non viene più proposta.
6. Quando è al suo posto sul PC, la copia online e quella sul telefono si cancellano.

Con l'app Android bordi, raddrizzamento e pulizia della pagina li fa lo scanner di Google che è già nel telefono, senza mandare la foto a nessuno. Se il PC è spento la scansione aspetta. Per inviare serve l'accesso con l'account del titolare anche sul telefono. Se l'invio non riesce, l'app riprova da sola dopo 15 secondi, 1, 3 e poi ogni 10 minuti, e anche quando la riapri o torna la rete. Il motivo è scritto sotto la scansione, con il pulsante "Riprova ora". Il PC non sostituisce e non cancella mai un file.

## Report del mese
<!-- note: report -->

Mette insieme i numeri delle altre pagine e in cima dice che cosa manca. Il primo del mese ne salva una fotografia, che resta uguale anche se i dati cambiano dopo. I collaboratori hanno la versione senza Conti.

## Notizie e mercati
<!-- note: notizie-mercati -->

La mattina la funzione online legge i portali scelti e i prezzi pubblicati da CLAL e Teseo. Con la chiave di Claude scrive riassunto, analisi e prospettive; senza chiave restano gli articoli e i prezzi, e il riassunto si può fare con l'IA del PC. I collegamenti agli articoli li mette il programma, non l'intelligenza artificiale, così non possono essere inventati.

## Chiedi e l'intelligenza artificiale
<!-- note: chiedi -->

- **Non riceve tutti i dati.** L'IA chiede all'app quello che le serve (per esempio "spese di mangime 2026") e l'app le passa solo quello che ha trovato: numeri, nomi di ditte, elenchi di fatture, titoli e brevi estratti dei documenti, mai quelli riservati. Vale per la chat Chiedi.
- **Non cambia niente:** è in sola lettura.
- **Due motori.** Claude è a pagamento, funziona anche dal telefono e richiede la chiave nelle impostazioni di Supabase o del dispositivo. Il modello sul PC è gratis e i dati non escono, ma è lento.
- Le domande su conti, personale e archivio funzionano solo per il titolare.
- **Registra con testo libero.** Se sul dispositivo c'è la chiave di Claude, la frase va a Claude insieme agli elenchi di campi, prodotti, mezzi, operatori e capi, che servono per riconoscere i nomi. Senza chiave la frase la interpreta l'app, e non esce niente.
- **Fatture e preventivi.** Per le categorie delle fatture Claude riceve ditta e descrizione delle righe; per un preventivo riceve il testo intero. Succede solo quando lo scegli tu.

# I servizi esterni
<!-- note: mappa-catasto, notizie-mercati -->

Questi sono i servizi di altri che l'app interroga. Dove c'è scritto "posizione", il servizio riceve le coordinate della zona e non i dati dell'azienda.

| Servizio | A cosa serve | Che cosa riceve |
|---|---|---|
| Supabase (`supabase.co`) | Archivio online, accessi, lavori della mattina | Le registrazioni e gli allegati dell'azienda |
| Anthropic, Claude (`anthropic.com`, `claude.ai`) | Chiedi, Registra con testo libero, rassegna, sicurezza, categorie delle fatture, preventivi | La domanda e i dati trovati per rispondere; per gli altri usi, la frase con gli elenchi dell'azienda, gli articoli, i problemi di sicurezza trovati, le righe delle fatture o il testo del preventivo |
| GitHub (`github.io`, `github.com`) | Sito, versioni nuove | Niente dei dati aziendali |
| Open-Meteo (`open-meteo.com`) | Previsioni e meteo passato | Posizione |
| Planetary Computer di Microsoft (`planetarycomputer.microsoft.com`) | Immagini Sentinel-2 | Posizione dei campi |
| Agenzia delle Entrate (`agenziaentrate`) | Mappa e particelle del catasto | Posizione |
| AGEA (`geoportale.agea.gov.it`) | Foto dall'alto del 2023, sfondo di partenza della mappa | Posizione |
| Regione FVG (`regione.fvg.it`) | Ortofoto 2017-2020, da scegliere nei livelli | Posizione |
| Esri (`arcgisonline.com`) | Foto dall'alto fuori regione o quando AGEA o la Regione non rispondono, e nomi dei luoghi | Posizione |
| OpenTopoMap (`opentopomap.org`) | Mappa del rilievo | Posizione |
| OpenStreetMap (`openstreetmap.org`) | Mappa stradale e ricerca dei luoghi | Posizione o luogo cercato |
| Ministero della Salute (`salute.gov.it`) | Banca dati dei fitofarmaci | Niente |
| CLAL e Teseo (`clal.it`) | Prezzi di latte, alimenti, concimi, gasolio | Niente |
| Notifiche di Google, Mozilla, Apple e Microsoft | Consegnano gli avvisi al telefono | Il testo dell'avviso, cifrato |
| Riconoscimento vocale del browser | Dettare in Registra | La voce, che di solito il browser manda al suo produttore (Chrome a Google) |
| Cataloghi John Deere e AGCO (`deere.com`, `agcopartsandservice.com`) | Ricambi dei trattori, si aprono nel browser | Quello che cerchi tu |

La rassegna legge anche i portali scelti nella pagina Portali; il controllo della sicurezza legge gli elenchi pubblici delle falle.

# Sicurezza, copie ed errori
<!-- note: sicurezza, errori, archivio-ponte, supabase-dati, prove -->

## Le protezioni

- Il codice dell'app è pubblico su internet, i dati no: nel codice non ci sono dati veri né chiavi segrete. Le chiavi stanno nelle impostazioni protette di Supabase e GitHub e, se le metti tu, sul tuo dispositivo o sul PC.
- I dati li protegge l'archivio online, che controlla chi sei a ogni richiesta.
- Il sito chiede ai motori di ricerca di non comparire.
- Ogni lunedì un controllo cerca falle in librerie, database, sito e PC. Il resoconto è in Archivio, pagina Sicurezza.

## Dove sono le copie

| Copia | Ogni quanto | Che cosa contiene |
|---|---|---|
| Ogni dispositivo collegato | Sempre | Tutte le registrazioni che quella persona può vedere |
| Supabase | Sempre | Registrazioni e allegati |
| Copia sul PC | Una volta alla settimana | Registrazioni e allegati: si tengono 8 copie settimanali e 12 mensili |
| Copia scaricata a mano | Quando vuoi, da "La mia azienda" | Le registrazioni, senza allegati |

Una volta al mese il PC prova davvero a rimettere l'ultima copia in un browser vuoto e conta che ci sia tutto. L'esito si legge in "La mia azienda", sezione Dati. Il codice dell'app ha la sua copia, con tutta la storia, su GitHub.

**Attenzione:** le copie proteggono i dati dell'app. I documenti originali dell'archivio stanno sul PC e vanno salvati a parte.

## Prove prima di pubblicare

A ogni modifica partono le prove automatiche su calcoli e lettori dei documenti, poi un giro di tutte le pagine su computer e telefono con un'azienda finta. Se qualcosa non torna, la versione non esce.

## Il registro degli errori

Quando l'app si blocca su un dispositivo, l'errore si annota, ripulito dai dati, in Archivio, pagina "Errori dell'app". Serve a correggere anche i problemi che nessuno ha segnalato.

## Se qualcosa non va

| Problema | Che cosa fare |
|---|---|
| Un dato inserito sul telefono non compare sul PC | Guarda lo stato della sincronizzazione su tutti e due. Se il telefono dice "Offline", basta la rete |
| L'app sembra vecchia | "La mia azienda", App sul telefono, "Cerca aggiornamenti" |
| L'archivio non risponde | Sul PC, dall'icona vicino all'orologio, riaccendi il ponte |
| Un'automazione ha caricato una cosa sbagliata | Pagina Automatico, diario, "Annulla il giro" |
| Un documento non entra nei Conti | Conti, "Dall'archivio del PC", Da controllare |
| Gli avvisi non arrivano | "La mia azienda", Avvisi sul telefono, "Prova un avviso"; poi il risparmio batteria di Chrome |
| Telefono perso o rubato | Cambia la password dell'account. I dati già scaricati restano sul telefono: li protegge il blocco dello schermo. Se era di un collaboratore, toglilo dalle persone e rigenera il codice di invito |

# Tutte le funzioni, pagina per pagina

Questo capitolo è la Guida dell'app, per intero. Nell'app la stessa scheda si apre con il punto di domanda in alto.

{{guida}}

# Le ultime modifiche

Le versioni più recenti, dalla storia del codice.

{{novita}}

# Parole usate in questo manuale

| Parola | Significato |
|---|---|
| Archivio online | Il computer su internet dove i dispositivi si scambiano i dati (Supabase) |
| Automazione | Un lavoro che l'app o il PC fanno senza che tu lo chieda |
| Copia (dell'app) | I file dell'app salvati sul dispositivo per aprirla senza rete |
| Funzione online | Un piccolo programma che gira su internet, anche a PC spento |
| IA | Intelligenza artificiale: Claude su internet, o un modello sul PC |
| Lettura ottica (OCR) | Trasformare la foto di un documento in testo |
| Ponte | Il programma del PC che collega l'app all'archivio dei documenti |
| PWA | Un sito che si installa e si usa come un'app |
| Sincronizzare | Mettere d'accordo i dati di tutti i dispositivi |
| THI | Indice che unisce temperatura e umidità e misura lo stress da caldo delle vacche |
