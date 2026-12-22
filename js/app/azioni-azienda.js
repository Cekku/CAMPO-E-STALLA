// Azioni di La mia azienda: account, sincronizzazione, copie, codice di blocco, IA, aggiornamenti.
// Ogni voce: data-act del pulsante → cosa fa, con (pulsante, i suoi data-…). Con await dentro: attesa(…)
import { S, COLS } from '../state.js';
import { $, today } from '../util.js';
import * as store from '../store.js';
import { sync } from '../store.js';
import { toast, arm } from '../ui.js';
import { promptInstall } from '../install.js';
import { exampleRows } from '../esempi.js';
import { clearFito } from '../fitodb.js';
import { resetNitrati } from '../views/nitrati.js';
import { blocca, disattivaDaForm } from '../lock.js';
import { avvisiEsci } from '../avvisi.js';
import { render } from './disegno.js';
import { drawer, setTab } from './naviga.js';
import { traduci, attesa } from './errori-azioni.js';
import { download } from './esporta.js';
import { cercaAggiornamenti } from './aggiornamenti.js';

export const AZIONI_AZIENDA = {
  llmAccendi: b => import('../ia-pc.js').then(m => m.accendiIaPC(b, render)),
  llmForget: () => { try { localStorage.removeItem('ces.llm'); } catch (e) { } toast('Modello sul PC scollegato'); return render(); },
  aiForget: () => { try { localStorage.removeItem('ces.ai'); } catch (e) { } toast('Chiave rimossa'); return render(); },
  nitReset: b => { return arm(b, 'Conferma: rimetti i valori di partenza', async () => { await resetNitrati(); toast('Rimessi i valori di partenza'); render(); }); },
  fitoClear: b => { return arm(b, 'Conferma: rimuovi la banca dati', async () => { await clearFito(); toast('Banca dati rimossa'); }); },
  install: () => { drawer(false); return promptInstall(); },
  cercaAgg: () => cercaAggiornamenti(),
  loadExamples: attesa(async () => { await store.bulkPut(exampleRows()); toast('Dati di esempio caricati'); return setTab('oggi'); }),
  delExamples: b => arm(b, 'Conferma: elimina gli esempi', delExamples),
  backup: attesa(async () => { const o = await store.exportAll(); download(`campo-e-stalla-${today()}.json`, JSON.stringify(o), 'application/json'); await store.segnaCopia(); toast('Copia scaricata: conservala anche fuori da questo dispositivo'); }),
  copiaPC: attesa(async b => {      // copia di sicurezza sul PC adesso (1.80.0, js/copia-pc.js)
    b.disabled = true; toast('Copia sul PC in corso…');
    try { const { copiaSulPC } = await import('../copia-pc.js'); const c = await copiaSulPC(); toast(`Copia sul PC fatta: ${c.registrazioni} registrazioni e ${c.allegati} allegati` + (c.mancati ? ` (${c.mancati} allegati non trovati)` : '')); }
    catch (err) { toast(err.message || String(err), 'err'); }
    b.disabled = false; return render();
  }),
  wipe: b => arm(b, 'Conferma: cancella tutto da questo dispositivo', () => store.wipeLocal()),
  syncNow: () => store.syncNow(),
  conflittiVisti: () => store.togliConflitti(),
  findFarms: () => store.findFarms(),
  attachFarm: (b, d) => {
    const go = async () => { try { await store.attachExisting(d.id, d.modo); toast('Collegato all\'azienda ' + sync.farm.name); } catch (err) { toast(traduci(err), 'err'); } render(); };
    return d.modo === 'sostituisci' && sync.locali ? arm(b, 'Conferma: togli i dati del dispositivo', go) : go();
  },
  syncTile: () => { if (sync.farm) { store.syncNow(); toast('Sincronizzazione avviata'); return drawer(false); } return setTab('impostazioni'); },
  signOut: attesa(async () => { await avvisiEsci(); await store.signOut(); toast('Disconnesso'); return render(); }),
  leaveFarm: b => { return arm(b, 'Conferma: scollega', async () => { await avvisiEsci(); await store.leaveFarm(); toast('Dispositivo scollegato dall\'azienda'); render(); }); },
  removeMember: (b, d) => { return arm(b, 'Conferma', async () => { await store.removeMember(d.id); toast('Persona rimossa'); }); },
  newCode: b => { return arm(b, 'Conferma: nuovo codice', async () => { try { await store.newJoinCode(); toast('Nuovo codice creato: quello vecchio non funziona più'); } catch (err) { toast(traduci(err), 'err'); } }); },
  resetPw: attesa(async () => { const em = $('#au_email').value.trim(); if (!em) return toast('Scrivi prima la tua email', 'err'); await store.resetPassword(em); return toast('Ti ho inviato una mail per reimpostare la password'); }),
  cloudForget: () => store.setCloudConfig(''),
  gpsAzienda: () => gpsAzienda(),
  lockNow: () => blocca(),
  lockOff: attesa(async () => { try { toast(await disattivaDaForm($)); } catch (err) { toast(err.message, 'err'); } return render(); }),
};

export async function restore(file) {
  try {
    const o = JSON.parse(await file.text()); const rows = [];
    COLS.filter(c => c !== 'errori').forEach(c => (o[c] || []).forEach(x => { if (x && x.id) { const { id, ...data } = x; rows.push({ col: c, id, data }); } }));   // gli errori dell'app non si ripristinano (1.77.0)
    if (!rows.length) throw new Error('Il file non contiene dati di Cecutti Hub.');
    await store.bulkPut(rows); toast('Caricate ' + rows.length + ' registrazioni');
  } catch (e) { toast(e.message || 'File non valido', 'err'); }
}
async function delExamples() {
  const order = ['movimenti', 'operazioni', 'eventi', 'latte', 'misure', 'razioni', 'note', 'manutenzioni', 'carichi', 'suolo', 'divisioni', 'silos', 'strutture', 'capi', 'campi', 'prodotti', 'mezzi', 'operatori'];
  const satellite = new Set(S.campi.filter(x => x.esempio).flatMap(x => ['vg-' + x.id, 'zn-' + x.id]));   // i conti del satellite su quei campi
  for (const x of S.satellite.filter(x => satellite.has(x.id))) await store.remove('satellite', x.id);
  for (const c of order) for (const x of S[c].filter(x => x.esempio)) await store.remove(c, x.id);
  toast('Dati di esempio eliminati');
}
function gpsAzienda() {
  if (!navigator.geolocation) return toast('Posizione non disponibile su questo dispositivo', 'err');
  navigator.geolocation.getCurrentPosition(p => { $('#az_lat').value = p.coords.latitude.toFixed(5); $('#az_lon').value = p.coords.longitude.toFixed(5); toast('Posizione rilevata: ricordati di salvare'); }, () => toast('Consenti l\'accesso alla posizione', 'err'), { enableHighAccuracy: true, timeout: 15000 });
}
