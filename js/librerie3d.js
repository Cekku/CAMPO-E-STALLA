// Carica three.js e i suoi pezzi solo quando si apre un modello 3D (libretto dei trattori e stalla del progetto).
const BASE = new URL('../', import.meta.url).href;
function script(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Libreria 3D non caricata: controlla la connessione.')); document.head.appendChild(s); }); }
export async function librerie() {
  if (!window.THREE) await script(BASE + 'vendor/three/three.min.js');
  await Promise.all([THREE.GLTFLoader ? 0 : script(BASE + 'vendor/three/GLTFLoader.js'), THREE.OrbitControls ? 0 : script(BASE + 'vendor/three/OrbitControls.js'), THREE.RoomEnvironment ? 0 : script(BASE + 'vendor/three/RoomEnvironment.js')]);
}
