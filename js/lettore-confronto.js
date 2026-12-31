// Una proposta del lettore dell'archivio confrontata con i Conti (1.116.0): se il documento è una fattura già registrata,
// data e numero nel nome sono quelli dei Conti, non quelli letti dalla scansione. Non rende mai "sicura" una proposta.
import { S } from './state.js';
import { contiVisibili } from './conti/visibili.js';
import { fd } from './util.js';

// un documento di altro tipo può citare la fattura (sollecito, bonifico, DDT): non lo si scambia per lei
const ALTRO = /sollecit|bonific|contabil|estratto|\bddt\b|trasporto|preventiv|offerta|ordine|contratto|avviso|comunicazion|lettera|distinta|ricevuta|quietanza|diffida|verbale/i;
const DATA = /^\d{4}(-\d\d){0,2}$/, NUM = /^n \S*\d/;
/** Nome proposto con la data e il numero della fattura f. "2026-01-02 - Ditta - n 5.pdf" */
export function nomeConFattura(nome, f) {
  const est = (/\.[a-z0-9]{2,5}$/i.exec(nome) || [''])[0], pezzi = nome.slice(0, nome.length - est.length).split(' - ').map(x => x.trim()).filter(Boolean);
  const num = 'n ' + String(f.numero || '').replace(/[^\p{L}\d]+/gu, '-').replace(/^-|-$/g, ''), conNum = /\d/.test(num);
  let d = pezzi.findIndex(x => DATA.test(x)), n = pezzi.findIndex(x => NUM.test(x));
  if (d >= 0) pezzi[d] = f.data;
  if (n >= 0 && conNum) pezzi[n] = num;
  if (n < 0 && conNum) pezzi.splice(d > 0 ? d : pezzi.length, 0, num);
  if (d < 0) pezzi.push(f.data);
  return pezzi.join(' - ') + est;
}

/** prop: { cartella, altre, nome, sicuro, motivo } → la stessa, corretta se la fattura è già nei Conti. Mai un errore, mai più di 6 secondi. */
export async function confronta(impronta, prop, tempo = 6000) {
  let orologio;
  try {
    if (!contiVisibili() || !S.fatture.length) return prop;
    const cerca = async () => {
      const [AD, AU] = await Promise.all([import('./views/archivio-dati.js'), import('./conti/automatico.js')]);
      return AU.fatturaNelTesto(await AD.testoIntero(impronta, { tempo }) || '');
    };
    const f = await Promise.race([cerca(), new Promise(r => { orologio = setTimeout(r, tempo, null); })]);
    if (!f || f.tipo === 'Vendita' || ALTRO.test(prop.nome)) return prop;           // le vendite hanno un nome loro (numero, mese e giorno)
    const nome = nomeConFattura(prop.nome, f);
    return { cartella: prop.cartella, altre: prop.altre, nome, sicuro: !!prop.sicuro && nome === prop.nome,
      motivo: (prop.sicuro || !prop.motivo ? '' : prop.motivo + '; ') + `è la fattura n. ${f.numero} del ${fd(f.data)} già nei Conti: ${nome === prop.nome ? 'data e numero tornano' : 'ho messo la sua data e il suo numero'}` };
  } catch (e) { console.warn('confronto con i Conti', e); return prop; } finally { clearTimeout(orologio); }
}
