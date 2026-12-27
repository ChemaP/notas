import * as K from './cofre.js';
import { transcribe, cancela, hayModelo, ocupado } from './voz.js';
const $ = i => document.getElementById(i), MAX_MIN = 20;
let bd, key = null, grab = null, urls = [], fallos = 0;
// ---- base de datos (solo guarda cosas cifradas) ----
const pide = r => new Promise((s, n) => { r.onsuccess = () => s(r.result); r.onerror = () => n(r.error); });
const abreBD = () => new Promise((s, n) => { const r = indexedDB.open('notas', 1); r.onupgradeneeded = () => { r.result.createObjectStore('cofre'); r.result.createObjectStore('notas', { keyPath: 'id' }); r.result.createObjectStore('audios', { keyPath: 'id' }); }; r.onsuccess = () => s(r.result); r.onerror = () => n(r.error); });
const lee = (t, id) => pide(bd.transaction(t).objectStore(t).get(id)), todo = t => pide(bd.transaction(t).objectStore(t).getAll());
const cambia = (tablas, f) => new Promise((s, n) => { const x = bd.transaction(tablas, 'readwrite'); f(t => x.objectStore(t)); x.oncomplete = () => s(); x.onerror = x.onabort = () => n(x.error); });
// ---- pantallas ----
const avisa = t => { $('aviso').textContent = t || ''; };
const ver = p => { for (const i of ['p-crear', 'p-abrir', 'p-dentro']) $(i).hidden = i !== p; };
const limpia = () => { document.querySelectorAll('input,textarea').forEach(e => e.value = ''); $('lista').replaceChildren(); urls.forEach(URL.revokeObjectURL); urls = []; document.querySelector('details').open = false; };
function cierra(t) { if (!key) return; key = null; cancela(); limpia(); ver('p-abrir'); avisa(t); }
async function entra(k) { key = k; limpia(); fallos = 0; $('hoy').textContent = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }); ver('p-dentro'); avisa(''); await pinta(); navigator.storage?.persist?.(); }
async function pinta() {
  const k = key; if (!k) return; const filas = [], rotas = [];
  for (const r of await todo('notas')) { try { filas.push([r.id, await K.descifrarObj(k, r)]); } catch { rotas.push(r.id); } }
  if (key !== k) return; // se ha cerrado mientras leía
  filas.sort((a, b) => b[1].t - a[1].t); $('lista').replaceChildren(...filas.map(([id, n]) => ficha(id, n)));
  if (rotas.length) avisa('Hay ' + rotas.length + ' notas que no se pueden leer.');
}
function ficha(id, n) {
  const a = document.createElement('article'), h = document.createElement('h2'), p = document.createElement('p'), b = document.createElement('button');
  h.textContent = new Date(n.t).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  p.textContent = n.texto || 'Grabación de ' + reloj(n.seg || 0) + ', todavía sin pasar a texto.'; a.append(h, p);
  if (n.audio) { const z = document.createElement('button'); z.textContent = 'Pasar a texto'; z.onclick = () => pasa(id, n, a); a.append(z); a.dataset.id = id; }
  if (n.audio) { const o = document.createElement('button'); o.textContent = 'Escuchar'; o.onclick = async () => { const k = key, r = await lee('audios', id); if (!k || !r) return; const d = await K.descifrar(k, r); if (key !== k) return; const u = URL.createObjectURL(new Blob([d], { type: n.audio })); urls.push(u); const s = document.createElement('audio'); s.controls = true; s.src = u; o.replaceWith(s); s.play().catch(() => {}); }; a.append(o); }
  b.textContent = 'Borrar'; let seguro = 0; b.onclick = async () => { if (!seguro) { seguro = 1; b.textContent = 'Pulsa otra vez para borrar'; setTimeout(() => { seguro = 0; b.textContent = 'Borrar'; }, 4000); return; } await cambia(['notas', 'audios'], t => { t('notas').delete(id); t('audios').delete(id); }); await pinta(); };
  a.append(b); return a;
}
async function guarda(k, n, audio) { const id = crypto.randomUUID(), r = await K.cifrarObj(k, id, n), s = audio && await K.cifrar(k, id, audio); await cambia(['notas', 'audios'], t => { t('notas').put(r); if (s) t('audios').put(s); }); }
// ---- voz a texto, dentro del móvil ----
async function pasa(id, n, a) {
  if (ocupado()) return avisa('Espera, estoy con otra grabación.'); const k = key, p = a.querySelector('p');
  try {
    if (!await hayModelo() && a.dataset.ok !== '1') { a.dataset.ok = '1'; p.textContent = 'La primera vez hay que descargar unos 95 MB. Mejor con wifi. Pulsa otra vez «Pasar a texto» para empezar.'; return; }
    p.textContent = 'Preparando…'; const r = await lee('audios', id); if (!r || key !== k) return; const d = await K.descifrar(k, r);
    const texto = await transcribe(d, m => { if (key === k) p.textContent = m; }); if (key !== k) return;
    const e = document.createElement('textarea'), l = document.createElement('label'), b = document.createElement('button'); e.id = 'rev-' + id; l.htmlFor = e.id; l.textContent = 'Corrige lo que haga falta'; e.value = texto; e.rows = 8; e.spellcheck = false; e.autocomplete = 'off'; b.textContent = 'Está bien: guardar y borrar el audio';
    b.onclick = async () => { const v = e.value.trim(); if (!v || key !== k) return; const nr = await K.cifrarObj(k, id, { t: n.t, texto: v }); await cambia(['notas', 'audios'], t => { t('notas').put(nr); t('audios').delete(id); }); if (key === k) { avisa('Guardado. El audio ya no existe.'); await pinta(); } };
    p.textContent = texto ? 'Esto es lo que he entendido:' : 'No he entendido nada. El audio sigue guardado.'; p.after(l, e, b); [...a.querySelectorAll(':scope > button')].find(x => x.textContent === 'Pasar a texto')?.remove();
  } catch (x) { if (key === k && x.message !== 'CANCELADO') p.textContent = 'No he podido pasarlo a texto. El audio sigue guardado. (' + String(x.message).slice(0, 80) + ')'; }
}
// ---- grabar ----
const reloj = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
async function graba() {
  if (grab) return para(); const k = key; let flujo; grab = { listo: 0 };
  try { flujo = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { grab = null; return avisa('No tengo permiso para usar el micrófono.'); }
  if (key !== k || !k) { flujo.getTracks().forEach(t => t.stop()); grab = null; return; }
  const m = new MediaRecorder(flujo), trozos = [], g = grab = { m, ini: Date.now(), listo: 1 };
  m.ondataavailable = e => { if (e.data.size) trozos.push(e.data); };
  m.onstop = async () => { clearInterval(g.reloj); g.luz?.release?.().catch(() => {}); flujo.getTracks().forEach(t => t.stop()); if (grab === g) grab = null; $('grabar').classList.remove('on'); $('g-t').textContent = 'Contar mi día'; $('g-r').textContent = '';
    try { const seg = (Date.now() - g.ini) / 1000, b = new Uint8Array(await new Blob(trozos).arrayBuffer()); if (!b.length) return avisa('No se ha grabado nada. Prueba otra vez.'); await guarda(k, { t: g.ini, texto: '', seg, audio: m.mimeType }, b); b.fill(0); if (key === k) { avisa('Guardado.'); await pinta(); } } catch { avisa('No se ha podido guardar la grabación.'); } };
  m.start(1000); $('grabar').classList.add('on'); $('g-t').textContent = 'Terminar'; avisa(''); $('g-r').textContent = '0:00';
  g.reloj = setInterval(() => { const s = (Date.now() - g.ini) / 1000; $('g-r').textContent = reloj(s); if (s > MAX_MIN * 60) para(); }, 500);
  try { g.luz = await navigator.wakeLock?.request('screen'); } catch {}
}
const para = () => { if (grab?.listo && grab.m.state !== 'inactive') grab.m.stop(); };
// ---- botones ----
const envia = (id, f) => $(id).addEventListener('submit', async e => { e.preventDefault(); const b = e.target.querySelector('button'); if (b.disabled) return; b.disabled = true; try { await f(); } catch (x) { avisa(x.message === 'CLAVE' ? 'Esa clave no es.' : 'Algo ha fallado. No se ha cambiado nada.'); } b.disabled = false; });
envia('f-crear', async () => { if ($('c1').value !== $('c2').value) return avisa('Las dos claves no son iguales.'); avisa('Preparando…'); const { cofre, key: k } = await K.crear($('c1').value); await new Promise((s, n) => { const x = bd.transaction('cofre', 'readwrite'); x.objectStore('cofre').add(cofre, 'yo'); x.oncomplete = s; x.onabort = () => n(x.error); }); await entra(k); });
envia('f-abrir', async () => { avisa('Abriendo…'); const c = $('c0').value; $('c0').value = ''; if (fallos > 2) await new Promise(s => setTimeout(s, Math.min(30, 2 ** (fallos - 2)) * 1000)); try { const k = await K.abrir(await lee('cofre', 'yo'), c); if (document.hidden) return avisa(''); await entra(k); } catch (x) { fallos++; throw x; } });
envia('f-nota', async () => { const t = $('texto').value.trim(); if (!t || !key) return; const k = key; await guarda(k, { t: Date.now(), texto: t }); if (key === k) { $('texto').value = ''; avisa('Guardado.'); await pinta(); } });
envia('f-cambiar', async () => { if ($('k1').value !== $('k2').value) return avisa('Las dos claves nuevas no son iguales.'); avisa('Cambiando…'); const c = await K.cambiar(await lee('cofre', 'yo'), $('k0').value, $('k1').value); await cambia(['cofre'], t => t('cofre').put(c, 'yo')); for (const i of ['k0', 'k1', 'k2']) $(i).value = ''; avisa('Clave cambiada. Las copias antiguas siguen con la clave de antes.'); });
$('grabar').onclick = graba; $('cerrar').onclick = () => { para(); cierra(''); };
$('exportar').onclick = async () => { const t = K.aTexto({ tipo: 'cuaderno', cofre: await lee('cofre', 'yo'), notas: await todo('notas'), audios: await todo('audios') }), a = document.createElement('a'), u = URL.createObjectURL(new Blob([t], { type: 'application/json' })); a.href = u; a.download = 'notas-copia.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
$('copia').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const c = K.deTexto(await f.text()); if (!K.valida(c)) throw 0; if (await lee('cofre', 'yo')) return avisa('Ya hay un cuaderno en este móvil.'); await cambia(['cofre', 'notas', 'audios'], t => { t('cofre').put(c.cofre, 'yo'); c.notas.forEach(r => t('notas').put(r)); c.audios.forEach(r => t('audios').put(r)); }); ver('p-abrir'); avisa('Copia recuperada. Abre con la clave que tenía.'); } catch { avisa('Ese archivo no es una copia de este cuaderno.'); } };
// Al salir de la app se guarda lo que se esté grabando y se cierra sola.
document.addEventListener('visibilitychange', () => { if (document.hidden) { para(); cierra(''); } });
let ultimo = Date.now(); for (const x of ['pointerdown', 'keydown', 'scroll']) addEventListener(x, () => { ultimo = Date.now(); }, { passive: true });
setInterval(() => { if (key && !grab && !ocupado() && ![...document.querySelectorAll('[id^=rev-]')].length && ![...document.querySelectorAll('audio')].some(a => !a.paused) && Date.now() - ultimo > 180000) cierra('Cerrado por inactividad.'); }, 5000);
try { bd = await abreBD(); ver(await lee('cofre', 'yo') ? 'p-abrir' : 'p-crear'); } catch { avisa('Este navegador no deja guardar datos. Abre la app en Chrome, sin modo incógnito.'); }
navigator.serviceWorker?.register('sw.js').catch(() => {});
