// Icona vicino all'orologio: quella dell'app con un pallino in basso a destra (verde ponte acceso, rosso spento, grigio spento da te).
'use strict';
const { nativeImage } = require('electron');
const path = require('node:path');

const COLORI = { verde: [46, 160, 67], rosso: [208, 52, 44], grigio: [140, 140, 140], giallo: [222, 160, 20] };
const cache = {};

function icona(colore) {
  if (cache[colore]) return cache[colore];
  const L = 32;
  const base = nativeImage.createFromPath(path.join(__dirname, 'sito', 'icons', 'icon-192.png')).resize({ width: L, height: L, quality: 'best' });
  const px = Buffer.from(base.toBitmap());                // BGRA
  const [r, g, b] = COLORI[colore] || COLORI.grigio;
  const cx = 24.5, cy = 24.5, rag = 7;
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d > rag + 1.5) continue;
    const i = (y * L + x) * 4;
    if (d <= rag) { px[i] = b; px[i + 1] = g; px[i + 2] = r; px[i + 3] = 255; }
    else { px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; px[i + 3] = 255; }   // bordo bianco
  }
  return (cache[colore] = nativeImage.createFromBitmap(px, { width: L, height: L }));
}

module.exports = { icona };
