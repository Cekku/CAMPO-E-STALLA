// Pagine dell'app: chi le disegna, titolo in alto, quali seguono l'annata, in che pagina si apre ogni scheda
import { render as vOggi } from '../views/oggi.js';
import { render as vCampi } from '../views/campi.js';
import { render as vAtt } from '../views/attivita.js';
import { render as vQuad } from '../views/quaderno.js';
import { render as vNote } from '../views/note.js';
import { render as vMeteo } from '../views/meteo.js';
import { render as vStalla } from '../views/stalla.js';
import { render as vMag } from '../views/magazzino.js';
import { render as vCar } from '../views/carichi.js';
import { render as vNit } from '../views/nitrati.js';
import { render as vMezzi } from '../views/mezzi.js';
import { render as vFv } from '../views/fotovoltaico.js';
import { render as vImp } from '../views/impostazioni.js';
import { render as vConti } from '../views/conti.js';
import { render as vArchivio } from '../views/archivio.js';
import { render as vProp } from '../views/proprieta.js';
import { render as vGuida } from '../views/guida.js';
import { render as vAuto } from '../views/automatico.js';
import { render as vReport } from '../views/report.js';
import { render as vNotizie } from '../views/notizie.js';
import { render as vSicurezza } from '../views/sicurezza.js';
import { render as vErrori } from '../views/errori.js';

export const VIEWS = { proprieta: vProp, errori: vErrori, sicurezza: vSicurezza, oggi: vOggi, campi: vCampi, attivita: vAtt, quaderno: vQuad, carichi: vCar, note: vNote, meteo: vMeteo, stalla: vStalla, magazzino: vMag, mezzi: vMezzi, fotovoltaico: vFv, nitrati: vNit, impostazioni: vImp, conti: vConti, archivio: vArchivio, guida: vGuida, automatico: vAuto, report: vReport, notizie: vNotizie };
export const TITLES = { proprieta: 'Proprietari', errori: "Errori dell'app", sicurezza: 'Sicurezza', oggi: 'Dashboard', mappa: 'Mappa', campi: 'Campi', attivita: 'Attività', quaderno: 'Quaderno', carichi: 'Pesate del raccolto', note: 'Note', meteo: 'Meteo', stalla: 'Stalla', magazzino: 'Magazzino', mezzi: 'Mezzi', fotovoltaico: 'Fotovoltaico', nitrati: 'Azoto e nitrati', impostazioni: 'La mia azienda', conti: 'Conti', archivio: 'Archivio', guida: 'Guida', automatico: 'Automatico', report: 'Report del mese', notizie: 'Notizie e mercati' };
export const YEARLY = new Set(['oggi', 'mappa', 'campi', 'attivita', 'quaderno', 'carichi', 'stalla', 'magazzino', 'mezzi', 'nitrati', 'fotovoltaico', 'conti']);
export const TAB_OF = { campo: 'campi', capo: 'stalla', prodotto: 'magazzino', mezzo: 'mezzi', struttura: 'stalla' };
