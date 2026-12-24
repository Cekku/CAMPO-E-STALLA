// Ore di un mezzo: le usano sia domain.js sia il libretto dei trattori (trattori.js)
import { S } from './state.js';
import { N, okD, sum } from './util.js';

export function mezzoOre(m) {
  const ops = S.operazioni.filter(o => o.mezzoId === m.id);
  const base = N(m.oreIniziali) + sum(ops, o => o.ore);
  const man = Math.max(0, ...S.manutenzioni.filter(x => x.mezzoId === m.id).map(x => N(x.ore)));
  // lettura del contaore ("Aggiorna ore" nel libretto): più le ore dei lavori registrati dopo quel giorno
  // vince sui conti fatti con le ore iniziali, che possono essere sbagliate; contano solo gli interventi successivi alla lettura
  if (N(m.oreLettura) && okD(m.oreLetturaData)) {
    const dopo = d => okD(d) && d > m.oreLetturaData;
    return Math.max(N(m.oreLettura) + sum(ops.filter(o => dopo(o.data)), o => o.ore), ...S.manutenzioni.filter(x => x.mezzoId === m.id && dopo(x.data)).map(x => N(x.ore)));
  }
  return Math.max(base, man);
}
