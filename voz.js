// Pasa la voz a texto dentro del móvil. El hilo se crea desde un blob para que herede las reglas de seguridad de la página: no puede hablar con otras webs.
let hilo = null, corta = null;
export const ocupado = () => !!corta;
export const hayModelo = async () => !!await (await caches.open('modelo-1')).match(new URL('modelo/whisper-base/listo', document.baseURI).href);
export function cancela() { if (hilo) hilo.terminate(); hilo = null; const c = corta; corta = null; if (c) c(new Error('CANCELADO')); }
export async function transcribe(bytes, dice) {
  let rechaza; const fin = new Promise((_, n) => { rechaza = n; }); fin.catch(() => {}); corta = rechaza;
  try {
    const x = new OfflineAudioContext(1, 1, 16000), b = await Promise.race([x.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), fin]);
    const pcm = new Float32Array(b.length); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) pcm[i] += d[i] / b.numberOfChannels; }
    if (!hilo) { const u = URL.createObjectURL(new Blob(['import ' + JSON.stringify(new URL('voz-hilo.js', document.baseURI).href)], { type: 'text/javascript' })); hilo = new Worker(u, { type: 'module' }); }
    const h = hilo; return await Promise.race([fin, new Promise((s, n) => { h.onmessage = e => { const m = e.data; if (m.dice) dice(m.dice); else if (m.error) n(new Error(m.error)); else if ('texto' in m) s(m.texto); }; h.onerror = e => n(new Error(e.message || 'el hilo no arranca')); h.postMessage({ pcm, base: document.baseURI }, [pcm.buffer]); })]);
  } catch (e) { if (hilo && e.message !== 'CANCELADO') { hilo.terminate(); hilo = null; } throw e; } finally { if (corta === rechaza) corta = null; }
}
