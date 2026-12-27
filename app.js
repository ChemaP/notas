import * as K from './cofre.js';
import { transcribe, cancela, hayModelo, ocupado } from './voz.js';
import { escucha, contesta, habla } from './responde.js';
const $ = i => document.getElementById(i), MAX_MIN = 20;
let llaves = {}, corte = new AbortController(), charla = [], sonando = null;
let bd, key = null, grab = null, urls = [], fallos = 0;
// ---- base de datos (solo guarda cosas cifradas) ----
const pide = r => new Promise((s, n) => { r.onsuccess = () => s(r.result); r.onerror = () => n(r.error); });
const abreBD = () => new Promise((s, n) => { const r = indexedDB.open('notas', 1); r.onupgradeneeded = () => { r.result.createObjectStore('cofre'); r.result.createObjectStore('notas', { keyPath: 'id' }); r.result.createObjectStore('audios', { keyPath: 'id' }); }; r.onsuccess = () => s(r.result); r.onerror = () => n(r.error); });
const lee = (t, id) => pide(bd.transaction(t).objectStore(t).get(id)), todo = t => pide(bd.transaction(t).objectStore(t).getAll());
const cambia = (tablas, f) => new Promise((s, n) => { const x = bd.transaction(tablas, 'readwrite'); f(t => x.objectStore(t)); x.oncomplete = () => s(); x.onerror = x.onabort = () => n(x.error); });
// ---- pantallas ----
const avisa = t => { $('aviso').textContent = t || ''; };
const ver = p => { for (const i of ['p-crear', 'p-abrir', 'p-dentro']) $(i).hidden = i !== p; };
const limpia = () => { document.querySelectorAll('input,textarea').forEach(e => e.value = ''); $('lista').replaceChildren(); urls.forEach(URL.revokeObjectURL); urls = []; document.querySelectorAll('details').forEach(d => { d.open = false; }); };
function cierra(t) { if (!key) return; key = null; llaves = {}; charla = []; corte.abort(); corte = new AbortController(); calla(); cancela(); enCola.clear(); for (const i in estado) delete estado[i]; limpia(); ver('p-abrir'); avisa(t); }
async function entra(k) { key = k; limpia(); fallos = 0; try { const r = await lee('cofre', 'llaves'); if (r) { const l = await K.descifrarObj(k, r); if (key === k) llaves = l; } } catch {} if (key !== k) return; pintaLlaves(); $('hoy').textContent = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }); ver('p-dentro'); avisa(''); await pinta(); navigator.storage?.persist?.(); if (key === k && !document.hidden && manos() && !grab) graba(); }
async function pinta() {
  const k = key; if (!k) return; const filas = [], rotas = [];
  for (const r of await todo('notas')) { try { filas.push([r.id, await K.descifrarObj(k, r)]); } catch { rotas.push(r.id); } }
  if (key !== k) return; // se ha cerrado mientras leía
  filas.sort((a, b) => b[1].t - a[1].t); $('lista').replaceChildren(...filas.map(([id, n]) => ficha(id, n)));
  for (const [id, n] of [...filas].reverse()) if (n.audio && !n.texto && !llaves.google) { procesa(id, k); pon(id, n); }
  if (rotas.length) avisa('Hay ' + rotas.length + ' notas que no se pueden leer.');
}
const boton = (t, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = f; return b; };
const cual = id => document.querySelector('[data-id="' + id + '"]');
function ficha(id, n) {
  const a = document.createElement('article'), h = document.createElement('h2'), p = document.createElement('p'), o = document.createElement('details'), s = document.createElement('summary'); a.dataset.id = id;
  h.textContent = new Date(n.t).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  p.textContent = estado[id] || n.texto || 'Grabación de ' + reloj(n.seg || 0) + '.'; a.append(h, p); if (n.ella) { const q = document.createElement('p'); q.className = 'ella'; q.textContent = n.ella; a.append(q); if (llaves.google) a.append(boton(sonando?.id === id ? 'Parar' : 'Escuchar respuesta', () => sonando?.id === id ? calla() : di(id, n.ella, key))); } else if (n.texto && llaves.claude && !enCola.has(id)) a.append(boton('Contéstame', () => { procesa(id, key, false, true); }));
  if (n.audio && !n.texto && !enCola.has(id)) a.append(boton('Pasar a texto', () => { permiso = true; procesa(id, key); pon(id, n); }));
  s.textContent = 'Opciones'; o.append(s);
  if (n.audio) o.append(boton('Escuchar', async e => { const b = e.target, k = key, r = await lee('audios', id); if (!k || !r) return; const d = await K.descifrar(k, r); if (key !== k) return; const u = URL.createObjectURL(new Blob([d], { type: n.audio })); urls.push(u); const x = document.createElement('audio'); x.controls = true; x.src = u; b.replaceWith(x); x.play().catch(() => {}); }));
  if (n.texto) o.append(boton('Corregir', () => corrige(id, n, a, p)));
  if (n.audio && n.texto) { o.append(boton('Volver a pasar a texto', () => { permiso = true; procesa(id, key, true); }));
    o.append(dosVeces('Borrar solo el audio', async () => { const k = key, m = { ...n }; delete m.audio; delete m.seg; await cambiaNota(k, id, m, true); if (key === k) pon(id, m); })); }
  o.append(dosVeces('Borrar', async () => { await cambia(['notas', 'audios'], t => { t('notas').delete(id); t('audios').delete(id); }); cual(id)?.remove(); }));
  a.append(o); return a;
}
const pon = (id, n) => { const v = cual(id); if (v) v.replaceWith(ficha(id, n)); else $('lista').prepend(ficha(id, n)); };
function dosVeces(t, f) { let seguro = 0; const b = boton(t, async () => { if (!seguro) { seguro = 1; b.textContent = 'Pulsa otra vez para borrar'; setTimeout(() => { seguro = 0; b.textContent = t; }, 4000); return; } await f(); }); return b; }
function corrige(id, n, a, p) {
  if (a.querySelector('textarea')) return; const k = key, e = document.createElement('textarea'), l = document.createElement('label'); e.id = 'rev-' + id; l.htmlFor = e.id; l.textContent = 'Corrige lo que haga falta'; e.value = n.texto; e.rows = 8; e.spellcheck = false; e.autocomplete = 'off';
  p.after(l, e, boton('Guardar', async () => { const v = e.value.trim(); if (!v || key !== k) return; const m = { ...n, texto: v }; await cambiaNota(k, id, m); if (key === k) pon(id, m); })); e.focus();
}
// Solo cambia la nota si sigue existiendo: así no reaparece una que se haya borrado mientras tanto.
async function cambiaNota(k, id, n, sinAudio) { const r = await K.cifrarObj(k, id, n); await cambia(['notas', 'audios'], t => { t('notas').get(id).onsuccess = e => { if (!e.target.result) return; t('notas').put(r); if (sinAudio) t('audios').delete(id); }; }); }
async function guarda(k, n, audio) { const id = crypto.randomUUID(), r = await K.cifrarObj(k, id, n), s = audio && await K.cifrar(k, id, audio); await cambia(['notas', 'audios'], t => { t('notas').put(r); if (s) t('audios').put(s); }); return id; }
// ---- voz a texto, sola y por orden ----
const estado = {}, enCola = new Set(); let turno = Promise.resolve(), permiso = false;
function dice(id, m) { estado[id] = m; const p = cual(id)?.querySelector('p'); if (p) p.textContent = m; }
// ---- la voz de ella ----
const altavoz = new Audio();
function calla() { const s = sonando; sonando = null; altavoz.pause(); if (s) { URL.revokeObjectURL(s.u); s.fin(); const b = [...(cual(s.id)?.querySelectorAll('button') || [])].find(x => x.textContent === 'Parar'); if (b) b.textContent = 'Escuchar respuesta'; } }
async function di(id, texto, k) {
  calla(); avisa('Preparando la voz…'); let d; try { d = await habla(llaves.google, texto, corte.signal); } catch (x) { if (key === k && x.message !== 'CANCELADO') avisa(x.message + '. La respuesta está escrita.'); return false; } if (key !== k) return false; if (grab) { avisa(''); return false; }
  avisa(''); let fin; const acaba = new Promise(s => { fin = s; }), u = URL.createObjectURL(new Blob([d], { type: 'audio/wav' })); sonando = { id, u, fin };
  const b = [...(cual(id)?.querySelectorAll('button') || [])].find(x => x.textContent === 'Escuchar respuesta'); if (b) b.textContent = 'Parar';
  let entera = false; altavoz.onended = () => { entera = true; calla(); }; altavoz.onerror = () => calla(); altavoz.src = u; try { await altavoz.play(); } catch { calla(); avisa('Pulsa «Escuchar respuesta» para oírla.'); return false; } await acaba; ultimo = Date.now(); return entera;
}
const nuevas = new Set();
function procesa(id, k, otraVez, responde) { if (responde) nuevas.add(id); if (enCola.has(id)) return; enCola.add(id); dice(id, 'Un momento…'); turno = turno.then(() => pasa(id, k, otraVez)).catch(() => {}); }
async function pasa(id, k, otraVez) {
  if (key !== k) return; let n, luz, voz, paso = 'pasarlo a texto';
  try {
    const r = await lee('notas', id); if (!r) return; n = await K.descifrarObj(k, r); const toca = !n.texto || otraVez; if (toca && !n.audio) { delete estado[id]; return; }
    if (toca && !llaves.google && !permiso && !await hayModelo()) { estado[id] = 'Guardado. La primera vez hay que descargar unos 95 MB para pasarlo a texto. Mejor con wifi.'; return; }
    try { luz = await navigator.wakeLock?.request('screen'); } catch {}
    if (toca) { const d = await K.descifrar(k, await lee('audios', id)); if (key !== k) return; let texto;
      if (llaves.google) { dice(id, 'Escuchando lo que has contado…'); texto = await escucha(llaves.google, d, n.audio, corte.signal); } else texto = await transcribe(d, m => { if (key === k) dice(id, m); });
      if (key !== k) return; if (!texto) { estado[id] = 'No he entendido nada. El audio sigue guardado.'; return; }
      const m = { ...n, texto }; delete m.ella; await cambiaNota(k, id, m); n = m; delete estado[id]; }
    if (!nuevas.has(id) || !llaves.claude) return; paso = 'contestarte';
    dice(id, n.texto + '\n\nPensando…'); const c = [...charla, { yo: n.texto }], ella = await contesta(llaves.claude, c, corte.signal); if (key !== k) return;
    charla = [...charla, { yo: n.texto, ella }]; const m = { ...n, ella }; await cambiaNota(k, id, m); n = m; delete estado[id]; if (llaves.google && cual(id)) voz = ella;
  } catch (x) { if (key === k) { delete estado[id]; const m = 'No he podido ' + paso + '. (' + String(x.message).slice(0, 80) + ')'; if (n?.texto) avisa(m); else estado[id] = m + ' El audio sigue guardado.'; } }
  finally { luz?.release?.().catch(() => {}); if (key === k) { ultimo = Date.now(); enCola.delete(id); nuevas.delete(id); if (n && cual(id)) pon(id, n); } }
  if (voz && key === k && !grab && await di(id, voz, k) && key === k && manos() && !grab && !document.hidden) graba();
}
// ---- grabar ----
const reloj = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
// Manos libres: nota cuándo hay voz. Tras un rato callado se envía solo; si no se oye a nadie, no guarda nada.
const CALLADO = 12, NADIE = 40, manos = () => localStorage.getItem('manos') !== '0';
function oido(flujo, g) {
  const x = new AudioContext(), an = x.createAnalyser(), v = new Float32Array(an.fftSize = 2048); x.createMediaStreamSource(flujo).connect(an); x.resume().catch(() => {});
  let suelo = 1, seguidos = 0; g.voz = 0; g.ultima = Date.now();
  const t = setInterval(() => { if (x.state !== 'running') { g.ultima = Date.now(); return; } an.getFloatTimeDomainData(v); let e = 0; for (const y of v) e += y * y; e = Math.sqrt(e / v.length); if (!e) return;
    suelo = e < suelo ? e : Math.min(suelo * 1.01, .05); seguidos = e > Math.max(.006, suelo * 2.5) ? seguidos + 1 : 0; if (seguidos >= 2) { g.voz++; g.ultima = Date.now(); } }, 100);
  return () => { clearInterval(t); x.close().catch(() => {}); };
}
async function graba() {
  if (grab) return para(); calla(); const k = key; let flujo; grab = { listo: 0 };
  try { flujo = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { grab = null; return avisa('No tengo permiso para usar el micrófono.'); }
  if (key !== k || !k) { flujo.getTracks().forEach(t => t.stop()); grab = null; return; }
  const m = new MediaRecorder(flujo, { audioBitsPerSecond: 32000 }), trozos = [], g = grab = { m, ini: Date.now(), listo: 1 };
  m.ondataavailable = e => { if (e.data.size) trozos.push(e.data); };
  m.onstop = async () => { clearInterval(g.reloj); g.sordo?.(); g.luz?.release?.().catch(() => {}); flujo.getTracks().forEach(t => t.stop()); if (grab === g) grab = null; $('grabar').classList.remove('on'); $('g-t').textContent = 'Hablar'; $('g-r').textContent = '';
    if (g.tira) { trozos.length = 0; if (key === k) avisa('No he oído nada, así que no he guardado nada. Pulsa «Hablar» cuando quieras.'); return; }
    try { const seg = (Date.now() - g.ini) / 1000, b = new Uint8Array(await new Blob(trozos).arrayBuffer()); if (!b.length) return avisa('No se ha grabado nada. Prueba otra vez.'); const n = { t: g.ini, texto: '', seg, audio: m.mimeType }, id = await guarda(k, n, b); b.fill(0); if (key === k) { procesa(id, k, false, true); pon(id, n); } } catch { avisa('No se ha podido guardar la grabación.'); } };
  m.start(1000); $('grabar').classList.add('on'); $('g-t').textContent = 'Enviar'; avisa(''); $('g-r').textContent = '0:00';
  if (manos()) try { g.sordo = oido(flujo, g); } catch {}
  g.reloj = setInterval(() => { const s = (Date.now() - g.ini) / 1000; let t = reloj(s); if (s > MAX_MIN * 60) return para();
    if (g.sordo) { const c = (Date.now() - g.ultima) / 1000; if (!g.voz) { t = 'Te escucho, habla cuando quieras'; if (c > NADIE) { g.tira = 1; return para(); } } else if (c >= CALLADO) return para(); else if (c > CALLADO - 5) t = 'Se envía en ' + Math.ceil(CALLADO - c) + '… sigue hablando si no has terminado'; else t = 'Te oigo · ' + t; }
    $('g-r').textContent = t; }, 250);
  try { g.luz = await navigator.wakeLock?.request('screen'); } catch {}
}
const para = () => { if (grab?.listo && grab.m.state !== 'inactive') grab.m.stop(); };
// ---- botones ----
const envia = (id, f) => $(id).addEventListener('submit', async e => { e.preventDefault(); const b = e.target.querySelector('button'); if (b.disabled) return; b.disabled = true; try { await f(); } catch (x) { avisa(x.message === 'CLAVE' ? 'Esa clave no es.' : 'Algo ha fallado. No se ha cambiado nada.'); } b.disabled = false; });
envia('f-crear', async () => { if ($('c1').value !== $('c2').value) return avisa('Las dos claves no son iguales.'); avisa('Preparando…'); const { cofre, key: k } = await K.crear($('c1').value); await new Promise((s, n) => { const x = bd.transaction('cofre', 'readwrite'); x.objectStore('cofre').add(cofre, 'yo'); x.oncomplete = s; x.onabort = () => n(x.error); }); await entra(k); });
envia('f-abrir', async () => { avisa('Abriendo…'); const c = $('c0').value; $('c0').value = ''; if (fallos > 2) await new Promise(s => setTimeout(s, Math.min(30, 2 ** (fallos - 2)) * 1000)); try { const k = await K.abrir(await lee('cofre', 'yo'), c); if (document.hidden) return avisa(''); await entra(k); } catch (x) { fallos++; throw x; } });
envia('f-nota', async () => { const t = $('texto').value.trim(); if (!t || !key) return; const k = key; const n = { t: Date.now(), texto: t }, id = await guarda(k, n); if (key === k) { $('texto').value = ''; avisa('Guardado.'); if (llaves.claude) procesa(id, k, false, true); pon(id, n); } });
envia('f-cambiar', async () => { if ($('k1').value !== $('k2').value) return avisa('Las dos claves nuevas no son iguales.'); avisa('Cambiando…'); const c = await K.cambiar(await lee('cofre', 'yo'), $('k0').value, $('k1').value); await cambia(['cofre'], t => t('cofre').put(c, 'yo')); for (const i of ['k0', 'k1', 'k2']) $(i).value = ''; avisa('Clave cambiada. Las copias antiguas siguen con la clave de antes.'); });
const pintaLlaves = () => { $('estado-llaves').textContent = 'Claude: ' + (llaves.claude ? 'puesta' : 'falta') + ' · Google: ' + (llaves.google ? 'puesta' : 'falta'); };
envia('f-llaves', async () => { const k = key, l = { ...llaves }, c = $('l-claude').value.trim(), g = $('l-google').value.trim(); if (!k || (!c && !g)) return; if (c && !c.startsWith('sk-ant-')) return avisa('La clave de Claude empieza por sk-ant-. Revisa que no estén cambiadas.'); if (g.startsWith('sk-ant-')) return avisa('Esa es la de Claude: va en la otra casilla.');
  const ya = await lee('cofre', 'llaves'); if (ya) Object.assign(l, await K.descifrarObj(k, ya)); // por si se guardó una desde otra ventana
  if (c) l.claude = c; if (g) l.google = g; const r = await K.cifrarObj(k, 'llaves', l); await cambia(['cofre'], t => t('cofre').put(r, 'llaves')); if (key !== k) return; llaves = l; $('l-claude').value = $('l-google').value = ''; pintaLlaves(); await pinta(); avisa('Claves guardadas, cifradas en este móvil.'); });
$('quita-llaves').onclick = async () => { await cambia(['cofre'], t => t('cofre').delete('llaves')); llaves = {}; pintaLlaves(); await pinta(); avisa('Claves quitadas. Ya no sale nada de este móvil.'); };
$('grabar').onclick = graba; $('manos').checked = manos(); $('manos').onchange = e => localStorage.setItem('manos', e.target.checked ? '1' : '0'); $('cerrar').onclick = () => { para(); cierra(''); };
$('exportar').onclick = async () => { const t = K.aTexto({ tipo: 'cuaderno', cofre: await lee('cofre', 'yo'), notas: await todo('notas'), audios: await todo('audios') }), a = document.createElement('a'), u = URL.createObjectURL(new Blob([t], { type: 'application/json' })); a.href = u; a.download = 'notas-copia.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
$('copia').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const c = K.deTexto(await f.text()); if (!K.valida(c)) throw 0; if (await lee('cofre', 'yo')) return avisa('Ya hay un cuaderno en este móvil.'); await cambia(['cofre', 'notas', 'audios'], t => { t('cofre').put(c.cofre, 'yo'); c.notas.forEach(r => t('notas').put(r)); c.audios.forEach(r => t('audios').put(r)); }); ver('p-abrir'); avisa('Copia recuperada. Abre con la clave que tenía.'); } catch { avisa('Ese archivo no es una copia de este cuaderno.'); } };
// Al salir de la app se guarda lo que se esté grabando.
// Al volver antes de 3 minutos sigue abierta; mientras está fuera, lo escrito se tapa para que no se vea en la lista de aplicaciones.
const FUERA = 180000; let salida = 0, espera;
document.addEventListener('visibilitychange', () => { clearTimeout(espera); document.body.classList.toggle('tapada', document.hidden);
  if (document.hidden) { para(); salida = Date.now(); espera = setTimeout(() => cierra('Cerrado por seguridad.'), FUERA); }
  else { if (salida && Date.now() - salida > FUERA) cierra('Cerrado por seguridad.'); salida = 0; ultimo = Date.now(); } });
let ultimo = Date.now(); for (const x of ['pointerdown', 'keydown', 'scroll']) addEventListener(x, () => { ultimo = Date.now(); }, { passive: true });
setInterval(() => { if (key && !grab && !sonando && !enCola.size && !ocupado() && ![...document.querySelectorAll('[id^=rev-]')].length && ![...document.querySelectorAll('audio')].some(a => !a.paused) && Date.now() - ultimo > 180000) cierra('Cerrado por inactividad.'); }, 5000);
try { bd = await abreBD(); ver(await lee('cofre', 'yo') ? 'p-abrir' : 'p-crear'); } catch { avisa('Este navegador no deja guardar datos. Abre la app en Chrome, sin modo incógnito.'); }
navigator.serviceWorker?.register('sw.js').catch(() => {});
