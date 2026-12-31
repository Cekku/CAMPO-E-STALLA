// Foto in un solo PDF, una pagina A4 per foto (scansione dal telefono dove manca lo scanner di Android: js/scansioni.js).
// Solo quello che serve: le foto entrano come JPEG così come sono, senza librerie.
const A4 = [595.28, 841.89], MARGINE = 14;

/** pagine: [{ jpg: Uint8Array, w, h }] in pixel → Uint8Array del PDF */
export function pdfDaFoto(pagine) {
  const enc = new TextEncoder(), pezzi = [], dove = []; let n = 0;
  const metti = x => { const b = typeof x === 'string' ? enc.encode(x) : x; pezzi.push(b); n += b.length; };
  const oggetto = (i, testa, corpo) => { dove[i] = n; metti(`${i} 0 obj\n${testa}`); if (corpo) { metti('\nstream\n'); metti(corpo); metti('\nendstream'); } metti('\nendobj\n'); };
  metti('%PDF-1.4\n'); metti(new Uint8Array([37, 226, 227, 207, 211, 10]));
  oggetto(1, '<< /Type /Catalog /Pages 2 0 R >>');
  oggetto(2, `<< /Type /Pages /Count ${pagine.length} /Kids [${pagine.map((p, i) => 3 + i * 3 + ' 0 R').join(' ')}] >>`);
  pagine.forEach((p, i) => {
    const k = 3 + i * 3, [W, H] = p.w > p.h ? [A4[1], A4[0]] : A4;
    const s = Math.min((W - 2 * MARGINE) / p.w, (H - 2 * MARGINE) / p.h), w = p.w * s, h = p.h * s;
    const disegna = enc.encode(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((W - w) / 2).toFixed(2)} ${((H - h) / 2).toFixed(2)} cm /F Do Q`);
    oggetto(k, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /F ${k + 2} 0 R >> >> /Contents ${k + 1} 0 R >>`);
    oggetto(k + 1, `<< /Length ${disegna.length} >>`, disegna);
    oggetto(k + 2, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>`, p.jpg);
  });
  const xref = n, tot = 3 + pagine.length * 3;
  metti(`xref\n0 ${tot}\n0000000000 65535 f \n` + Array.from({ length: tot - 1 }, (x, i) => String(dove[i + 1]).padStart(10, '0') + ' 00000 n \n').join(''));
  metti(`trailer\n<< /Size ${tot} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(n); let k = 0; for (const b of pezzi) { out.set(b, k); k += b.length; }
  return out;
}

/** Una foto ridotta a 2200 punti e a colori pieni (il canvas dà sempre un JPEG RGB, girato come si vede). */
export async function paginaDaFoto(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 2200 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  if (img.close) img.close();
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)); if (!b) throw new Error('foto non leggibile');
  return { jpg: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height };
}
