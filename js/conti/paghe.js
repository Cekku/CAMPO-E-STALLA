// Personale: porta unica del calcolo delle paghe (chi ne ha bisogno importa da qui). Dal 24/12/2026 è diviso in parti:
// paghe-base (mesi, tipi, nomi) → paghe-calcolo (dovuto, abbinamenti, controlli) → paghe-cedolini, paghe-movimenti, paghe-doppi
export { periodo, nomeMese, meseCorto, chiaveDip, TIPI_PAG, CON_DIP, RECUPERO, COME_RIMB, MODALITA, cfgPaghe, nomeChiave, inCorso, stessoMovimento, pagamentiDistinti, idCoppia, aliasDi } from './paghe-base.js';
export { compCausale, cedolini, bilanciniPaghe, dipendenti, verifica, anomalie, periodi, pagamenti, prestiti, dubbiAbbinamento, nomeDi, doppi, pagabileDa, versamenti, costiAnno } from './paghe-calcolo.js';
export { quadraBilancino, cedoliniInAttesa, salvaCedolini, confermaCedolino, scartaCedolino, salvaBilancinoPaghe } from './paghe-cedolini.js';
export { segnaDoppi, movimentiDaRighe, movimentiCsv, leggiMovimenti, riconosci, idPagamento, righeBonifici, datiPagamento, salvaNomi, imparaNomi } from './paghe-movimenti.js';
export { unisci, separa, analizzaDoppi, unisciPagamenti, togliPagamentoFattura, eliminaDoppi } from './paghe-doppi.js';
export { meseSucc, inizioPeriodo, finePeriodo } from './paghe-base.js';
export { mesePrima as mesePrec } from '../util.js';
