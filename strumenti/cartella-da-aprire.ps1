$ErrorActionPreference = 'Stop'
# Crea (o rifa') nella cartella del progetto "00 DA APRIRE": i collegamenti a quello che si apre a mano, numerati,
# e la nota "cosa apro e quando"; sposta in "appunti-locali" i file di prova sparsi. Tutte e due escluse dal repository.
# Uso: tasto destro, Esegui con PowerShell (o: powershell -ExecutionPolicy Bypass -File strumenti/cartella-da-aprire.ps1)
$R = Split-Path $PSScriptRoot
$A = Join-Path $env:USERPROFILE 'ArchivioAzienda'
$D = Join-Path $R '00 DA APRIRE'
New-Item -ItemType Directory -Force $D | Out-Null
$sh = New-Object -ComObject WScript.Shell
function Collega($nome, $dest, $descr) {
  $l = $sh.CreateShortcut((Join-Path $D ($nome + '.lnk')))
  $l.TargetPath = $dest
  if (Test-Path $dest -PathType Leaf) { $l.WorkingDirectory = Split-Path $dest }
  $l.Description = $descr
  $l.Save()
}
$exe = Join-Path $env:LOCALAPPDATA 'Programs\campo-e-stalla-pc\Cecutti Hub.exe'
if (-not (Test-Path $exe)) { $exe = Join-Path $env:LOCALAPPDATA 'Programs\campo-e-stalla-pc\Campo e Stalla.exe' }
$urlSito = Join-Path $D '01 Apri Cecutti Hub (sito).url'
$urlVecchio = Join-Path $D '01 Apri Campo e Stalla (sito).url'
if (Test-Path $urlVecchio) { Remove-Item $urlVecchio }
if (Test-Path $exe) {
  $lnkVecchio = Join-Path $D '01 Apri Campo e Stalla (programma).lnk'
  if (Test-Path $lnkVecchio) { Remove-Item $lnkVecchio }
  Collega '01 Apri Cecutti Hub (programma)' $exe "Il programma per il PC: finestra dell'app e icona vicino all'orologio"
  if (Test-Path $urlSito) { Remove-Item $urlSito }
} else {
  Set-Content -Encoding ASCII $urlSito "[InternetShortcut]`r`nURL=https://cekku.github.io/CAMPO-E-STALLA/`r`n"
}
$S = Join-Path $R 'strumenti\archivio'
Collega '02 Ponte del PC - riaccendi' (Join-Path $S 'Archivio - ponte riaccendi.bat') "Spegne e riaccende il collegamento fra l'app e l'archivio del PC"
Collega '03 Ponte del PC - spegni' (Join-Path $S 'Archivio - ponte spegni.bat') "Spegne il ponte (riparte da solo entro 15 minuti)"
Collega '04 Archivio - leggi i file nuovi' (Join-Path $S 'Archivio - aggiorna.bat') "Trova, legge e classifica i documenti nuovi (lo fa anche da solo ogni 2 ore)"
Collega '05 Archivio - scansiona tutto' (Join-Path $S 'Archivio - scansiona.bat') "Rifà l'elenco di tutti i file delle cartelle"
Collega '06 Archivio - rileggi le scansioni (di notte)' (Join-Path $S 'Archivio - rileggi scansioni.bat') "Rilegge le scansioni vecchie per 10 ore: lascialo andare di notte"
Collega '07 IA sul PC - avvia il ponte di LM Studio' (Join-Path $R 'strumenti\Avvia ponte LM Studio.bat') "Serve solo se l'app non riesce ad accendere da sola l'IA sul PC"
Collega '08 Archivio classificato (Excel)' (Join-Path $A 'archivio-classificato.xlsx') "Tutti i documenti con area e nome proposto; colonna Correzione per correggere"
Collega '09 Copie di sicurezza' (Join-Path $A 'copie-sicurezza') "Copie settimanali dell'app (da copiare ogni tanto su una chiavetta)"
Collega '10 Cartella ArchivioAzienda' $A "Catalogo dei documenti, registri e copie (fuori da OneDrive)"
Collega '11 Piano 10 su 10 - a che punto siamo' (Join-Path $A 'piano-10\stato.md') "Stato dei passi del piano e domande per te"
Collega '12 Guida completa (LEGGIMI)' (Join-Path $R 'LEGGIMI.md') "Guida del progetto"
Collega '13 Registro del ponte (se qualcosa non va)' (Join-Path $A 'ponte-log.txt') "Errori del ponte, da guardare se l'app dice che il ponte non risponde"
$testo = @'
COSA APRO E QUANDO (Cecutti Hub)
===================================

Tutto il resto della cartella è il programma: non serve aprirlo e non va spostato
(il sito e le attività di Windows lo cercano lì).

01  Il programma (o il sito). Il programma parte da solo con Windows: icona vicino
    all'orologio con lo stato del ponte e i comandi qui sotto.
    Sul telefono usa l'app o il sito installato.
    Le voci 02-07 si trovano anche nel menu dell'icona del programma.
02  Quando l'app dice "il ponte del PC non risponde" o "versione vecchia",
    oppure dopo un aggiornamento del ponte.
03  Solo se vuoi fermare il ponte (riparte da solo entro 15 minuti).
04  Per far leggere subito i documenti nuovi (lo fa già da solo ogni 2 ore).
05  Raramente: rifà l'elenco completo dei file.
06  Di sera, con il PC acceso tutta la notte e attaccato alla corrente.
07  Solo se l'IA sul PC non si accende dal pulsante dell'app.
08  Per guardare o correggere la classificazione dei documenti.
09  Ogni tanto: copia questa cartella su una chiavetta tenuta fuori dall'azienda.
10  La cartella con il catalogo e i registri (non spostarla).
11  A che punto è il piano 10 su 10 e cosa aspetta una tua risposta.
12  La guida completa del progetto.
13  Se qualcosa del ponte non va: le ultime righe dicono l'errore.

Nella cartella "appunti-locali" ci sono file di prova e appunti che restano
solo su questo PC (non vanno su internet).
'@
Set-Content -Encoding UTF8 (Join-Path $D 'LEGGIMI - cosa apro e quando.txt') $testo
# file sparsi di prova e appunti (già esclusi dal repository) in una cartella sola
$P = Join-Path $R 'appunti-locali'
New-Item -ItemType Directory -Force $P | Out-Null
foreach ($f in 'prova-cruscotto.html', 'prova-mercati', 'xfarm-api-appunti.md', 'xfarm-colture-2026.csv', 'xfarm-colture-2026.geojson') {
  $x = Join-Path $R $f
  if (Test-Path $x) { Move-Item $x $P }
}
"Fatto: $D"
