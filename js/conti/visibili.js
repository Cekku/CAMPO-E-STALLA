// Chi può vedere i Conti: un file da solo, perché lo chiedono tutte le aree dell'app e non deve portarsi dietro le pagine dei Conti
import { sync } from '../store.js';

/** Chi può vedere i conti: in locale sempre; con il cloud solo il titolare dell'azienda. */
export function contiVisibili() {
  if (sync.mode !== 'cloud' || !sync.farm || !sync.user) return true;
  const me = (sync.members || []).find(m => m.user_id === sync.user.id);
  if (me) { try { localStorage.setItem('ces.role.' + sync.farm.id, me.role); } catch (e) { } return me.role === 'titolare'; }
  try { return localStorage.getItem('ces.role.' + sync.farm.id) === 'titolare'; } catch (e) { return false; }
}
