import { env, pipeline } from './lib/transformers.min.js';
let tubo = null; const cola = [];
async function baja(raiz, dice) {
  const c = await caches.open('modelo-1'), pon = u => new URL(u, raiz).href; if (await c.match(pon('listo'))) return c;
  const L = await (await fetch(pon('lista.json'))).json(), total = L.reduce((s, x) => s + x.b, 0); let van = 0;
  for (const x of L) { const partes = []; for (let i = 0; i < x.n; i++) { const r = await fetch(pon(x.p ? x.p + '.' + i : x.f)); if (!r.ok) throw new Error('descarga ' + r.status); const l = r.body.getReader(); for (;;) { const { done, value } = await l.read(); if (done) break; partes.push(value); van += value.length; dice('Descargando… ' + Math.round(100 * van / total) + ' %'); } }
    const b = new Blob(partes); if (b.size !== x.b) throw new Error('descarga incompleta'); await c.put(pon(x.f), new Response(b, { headers: { 'content-length': String(b.size), 'content-type': x.f.endsWith('json') ? 'application/json' : 'application/octet-stream' } })); }
  await c.put(pon('listo'), new Response('ok')); return c;
}
async function prepara(base, dice) {
  const c = await baja(new URL('modelo/whisper-base/', base).href, dice); dice('Preparando… puede tardar un poco.');
  env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = new URL('modelo/', base).href; env.useBrowserCache = false; env.useWasmCache = false; env.useCustomCache = true; env.customCache = { match: u => c.match(String(u)), put: async () => {} };
  env.backends.onnx.wasm.wasmPaths = { mjs: new URL('lib/ort-wasm-simd-threaded.mjs', base).href };
  env.backends.onnx.wasm.wasmBinary = await (await c.match(new URL('modelo/whisper-base/motor.wasm', base).href)).arrayBuffer();
  tubo = await pipeline('automatic-speech-recognition', 'whisper-base', { dtype: 'q8', device: 'wasm' });
}
self.onmessage = async e => { const dice = t => postMessage({ dice: t }); try { if (!tubo) await prepara(e.data.base, dice); dice('Escuchando lo que has contado…'); const r = await tubo(e.data.pcm, { language: 'spanish', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5 }); postMessage({ texto: r.text.trim() }); } catch (x) { postMessage({ error: String(x && x.message || x) }); } };
