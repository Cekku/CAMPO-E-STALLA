// Moduli di La mia azienda (data-form-act): accesso, azienda, chiavi, codice di blocco
import { azienda } from '../state.js';
import { $, N, lsSet } from '../util.js';
import * as store from '../store.js';
import { sync } from '../store.js';
import { toast } from '../ui.js';
import { dimentica, ricorda } from '../ridisegno.js';
import { salvaNitrati } from '../views/nitrati.js';
import { authUI } from '../views/impostazioni.js';
import { salvaBloccoDaForm } from '../lock.js';
import { render } from './disegno.js';
import { traduci } from './errori-azioni.js';

document.addEventListener('submit', async e => {
  const f = e.target; const k = f.dataset.formAct; if (!k) return; e.preventDefault(); const tolto = dimentica(f);   // prima del salvataggio: durante l'attesa la pagina si può ridisegnare
  const btn = f.querySelector('[type=submit]'); if (btn) btn.disabled = true;
  try {
    if (k === 'lockSet') { toast(await salvaBloccoDaForm($)); }
    if (k === 'nitrati') { await salvaNitrati($); toast('Valori di riferimento salvati'); }
    if (k === 'azienda') { const a = azienda(); await store.put('config', 'azienda', Object.assign({}, a, { nome: $('#az_nome').value.trim(), asl: $('#az_asl').value.trim(), iva: $('#az_iva').value.trim(), indirizzo: ($('#az_ind') || {}).value?.trim?.() || a.indirizzo || '', lat: $('#az_lat').value.trim().replace(',', '.'), lon: $('#az_lon').value.trim().replace(',', '.'), ettari: ($('#az_ha') || {}).value ? N($('#az_ha').value) : a.ettari || null })); toast('Dati aziendali salvati'); }
    if (k === 'llmSave') {
      const url = ($('#llm_url').value.trim() || 'http://localhost:1235').replace(/\/+$/, '');
      const { modelliLocali } = await import('../conti/importa.js'); const ms = await modelliLocali(url);
      const model = $('#llm_model').value.trim() || ms[0] || '';
      if (!model) throw new Error('LM Studio risponde ma non ha nessun modello caricato: caricane uno e riprova');
      lsSet('ces.llm', { url, model }); toast(`Collegato a ${model}`); render();
    }
    if (k === 'aiKey') { const key = $('#ai_key').value.trim(); if (key) lsSet('ces.ai', { key, model: $('#ai_model').value.trim() || 'claude-haiku-5-5' }); else try { localStorage.removeItem('ces.ai'); } catch (e) { } toast(key ? 'Chiave salvata su questo dispositivo' : 'Chiave rimossa'); }
    if (k === 'cloudCfg') { const u = $('#cfg_url').value.trim(), key = $('#cfg_key').value.trim(); if (!/^https:\/\/.+/.test(u) || key.length < 20) throw new Error('Controlla URL e chiave: li trovi in Supabase → Project Settings → API.'); store.setCloudConfig(u, key); }
    if (k === 'login') { await store.signIn($('#au_email').value.trim(), $('#au_pw').value); toast('Accesso eseguito'); }
    if (k === 'signup') { const r = await store.signUp($('#au_email').value.trim(), $('#au_pw').value); toast(r && r.session ? 'Account creato' : 'Account creato: conferma dalla mail che ti ho inviato, poi accedi.'); authUI.tab = 'login'; }
    if (k === 'createFarm') { await store.createFarm($('#farm_name').value.trim()); const a = azienda(); if (!a.nome) await store.put('config', 'azienda', Object.assign({}, a, { nome: sync.farm.name })); toast('Azienda creata: i dati sono online'); }
    if (k === 'joinFarm') { await store.joinFarm($('#farm_code').value.trim()); toast('Sei entrato nell\'azienda ' + sync.farm.name); }
  } catch (err) { ricorda(tolto); toast(traduci(err), 'err'); }   // non salvato: quello che è scritto resta nelle caselle
  if (btn && btn.isConnected) btn.disabled = false; render();
});
