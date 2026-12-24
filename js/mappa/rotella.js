// Mappa: zoom continuo con la rotella

// Zoom con la rotella continuo, come Google Maps (23/11/2026, Marco: prima "a ogni giro, anche lungo, fa solo uno zoom",
// poi "avanti e indietro veloce i poligoni restano in sovraimpressione o si sfocano").
// La rotella di Leaflet fa un'animazione per scatto e scarta gli scatti che arrivano mentre anima; accodando le animazioni
// i poligoni restavano a metà quando si cambiava verso. Qui, come fa Leaflet con il pizzico sul telefono, la mappa si
// sposta un poco a ogni fotogramma (_move) verso il livello obiettivo, con il punto sotto il mouse fermo; gli eventi
// zoomstart/zoomend partono una volta sola, all'inizio e alla fine del movimento. Uno scatto del mouse ≈ mezzo livello.
const PX_PER_LIVELLO = 100, MORBIDEZZA_MS = 80;
export function rotellaFluida(m) {
  let grezzo = 0, dest = 0, z = 0, punto = null, ancora = null, frame = null, tPrima = 0, ultimo = 0, zFermo = null;
  const fine = () => { cancelAnimationFrame(frame); frame = null; };
  const passo = t => {
    // uno zoom fatto da altro nel frattempo (aperto un campo, pizzico...): si lascia a lui
    if (Math.abs(m.getZoom() - z) > 1e-6 || m._animatingZoom) { fine(); m._moveEnd(true); return; }
    const dt = Math.max(0, Math.min(64, t - tPrima)); tPrima = t;
    let nz = z + (dest - z) * (1 - Math.exp(-dt / MORBIDEZZA_MS));
    if (Math.abs(dest - nz) < 0.004) nz = dest;
    // centro calcolato dal punto della mappa fissato sotto il mouse (ancora): così gli arrotondamenti di ogni fotogramma non si sommano
    const centro = m.unproject(m.project(ancora, nz).subtract(punto.subtract(m.getSize().divideBy(2))), nz);
    // durante il movimento le tessere si ingrandiscono soltanto (pinch: come col pizzico, niente scaricamenti a ogni
    // fotogramma); all'ultimo passo, senza pinch, gli strati scelgono il livello giusto e scaricano le tessere nitide
    z = nz;
    if (nz === dest) { fine(); zFermo = nz; m._move(centro, nz); m._moveEnd(true); }
    else { m._move(centro, nz, { pinch: true }); frame = requestAnimationFrame(passo); }
  };
  // trascinare la mappa ferma la rotella dove si trova (altrimenti i fotogrammi annullavano lo spostamento della mano)
  m.on('dragstart', () => { if (frame != null) { fine(); m._moveEnd(true); } });
  L.DomEvent.on(m.getContainer(), 'wheel', e => {
    L.DomEvent.preventDefault(e);
    const ora = performance.now();
    // grezzo somma anche gli scatti piccoli del touchpad (finché non fanno un quarto di livello la mappa non si muove);
    // si riparte dallo zoom vero se la mappa è cambiata o se la rotella è ferma da mezzo secondo
    if (frame == null && (ora - ultimo > 500 || m.getZoom() !== zFermo)) grezzo = m.getZoom();
    ultimo = ora;
    grezzo = Math.max(m.getMinZoom(), Math.min(m.getMaxZoom(), grezzo + L.DomEvent.getWheelDelta(e) / PX_PER_LIVELLO));
    dest = m._limitZoom(grezzo); // arrotondato a zoomSnap e fra i limiti
    // l'ancora si rifà solo se il mouse si è spostato: ricalcolata a metà movimento porterebbe con sé mezzo pixel di arrotondamento, poi ingrandito
    const p = m.mouseEventToContainerPoint(e);
    if (frame == null || !punto || p.distanceTo(punto) > 2) { punto = p; ancora = m.containerPointToLatLng(p); }
    zFermo = m.getZoom();
    if (frame == null && dest !== m.getZoom() && !m._animatingZoom) {
      m._stop(); z = m.getZoom(); m._moveStart(true, false);
      tPrima = ora; frame = requestAnimationFrame(passo);
    }
  });
}
