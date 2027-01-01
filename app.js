import * as K from './cofre.js';
import { transcribe, cancela, hayModelo, ocupado } from './voz.js';
import { escucha, contesta, habla, separa, encaja, resumeDia, resumeSemana, MEDITACIONES } from './responde.js';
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
const ver = p => { for (const i of ['p-crear', 'p-abrir', 'p-dentro', 'p-pide', 'p-camino']) $(i).hidden = i !== p; };
// ---- el repaso del día: lo bueno, lo mejorable, mañana ----
let paso = 1; const PIDE = ['', '¿Qué ha ido bien hoy?', '¿Qué podría haber ido mejor?', '¿Qué te preocupa?', '¿Qué harás mejor mañana?', 'Buenas noches.'];
function guia(p) { paso = p; $('guia').hidden = !p || !llaves.claude; $('pide').textContent = PIDE[p] || ''; [...$('pasos').children].forEach((e, i) => { e.className = i + 1 < p ? 'hecho' : i + 1 === p ? 'ahora' : ''; if (i + 1 === p) e.setAttribute('aria-current', 'step'); else e.removeAttribute('aria-current'); }); }
// ---- lo que te preocupa: vive en la nota donde salió (n.sigue), así va cifrado y entra en la copia ----
let foco = ''; const codigo = id => id.slice(0, 4), hace = t => { const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d < 1 ? 'hoy' : d === 1 ? 'ayer' : 'hace ' + d + ' días'; };
async function asuntos(k) { const l = []; for (const r of await todo('notas')) try { const n = await K.descifrarObj(k, r); if (n.sigue) l.push({ id: r.id, que: n.sigue, t: n.sigueT || n.t }); } catch {} return l.sort((a, b) => a.t - b.t); }
// Las tarjetas de las dos últimas despedidas, de la más reciente a la más antigua
async function vistas(k, id) { const l = []; for (const r of await todo('notas')) if (r.id !== id) try { const n = await K.descifrarObj(k, r); if (n.tarjetas?.length) l.push(n); } catch {} return [...new Set(l.sort((a, b) => b.t - a.t).slice(0, 2).flatMap(n => n.tarjetas.map(x => x[0])))]; }
async function apunta(k, id, que) { const r = await lee('notas', id); if (!r) return; const n = await K.descifrarObj(k, r); if (que) { n.sigue = que; n.sigueT = Date.now(); } else { delete n.sigue; delete n.sigueT; } await cambiaNota(k, id, n); return n; }
async function pintaAsuntos(k) {
  if (!camino) { $('temas-l').replaceChildren(); $('temas').hidden = true; return; } // solo se cargan dentro de «Mi camino»
  const l = await asuntos(k); if (key !== k || !camino) return; $('temas').hidden = !l.length; $('temas-l').replaceChildren(...l.map(({ id, que, t }) => {
    const d = document.createElement('div'), p = document.createElement('p'), s = document.createElement('small'); d.className = 'tema'; p.textContent = que; s.textContent = 'Última vez: ' + hace(t);
    d.append(p, s, boton('Hablar de esto', () => { if (grab) return; dejaCamino(); foco = id; if (llaves.claude) guia(3); graba(); }), boton('Ya está', async () => { const n = await apunta(k, id, ''); if (key !== k) return; if (n && cual(id) && !enCola.has(id)) pon(id, n); await pintaAsuntos(k); avisa('Quitado del seguimiento. La nota sigue guardada.'); })); return d; }));
}
const limpia = () => { camino = false; cuantos = 14; abiertos.clear(); fallo = ''; pintaSemana(''); $('c-estado').replaceChildren(); sesion.clear(); $('dias').replaceChildren(); $('hist-todo').replaceChildren(); document.querySelectorAll('input,textarea').forEach(e => e.value = ''); $('lista').replaceChildren(); urls.forEach(URL.revokeObjectURL); urls = []; document.querySelectorAll('details').forEach(d => { d.open = false; }); };
function cierra(t) { if (!key) return; $('cancelar').hidden = true; $('cerrar').hidden = false; key = null; llaves = {}; charla = []; guia(0); foco = ''; $('temas-l').replaceChildren(); $('temas').hidden = true; corte.abort(); corte = new AbortController(); calla(); voces.clear(); cancela(); enCola.clear(); for (const i in estado) delete estado[i]; limpia(); ver('p-abrir'); avisa(t); }
async function entra(k) { key = k; limpia(); fallos = 0; try { const r = await lee('cofre', 'llaves'); if (r) { const l = await K.descifrarObj(k, r); if (key === k) llaves = l; } } catch {} if (key !== k) return; pintaLlaves(); $('hoy').textContent = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }); guia(charla.length ? paso : 1); ver('p-dentro'); avisa(''); await pinta(); navigator.storage?.persist?.(); alDia(k); }
async function pinta() {
  const k = key; if (!k) return; const filas = [], rotas = [];
  for (const r of await todo('notas')) { try { filas.push([r.id, await K.descifrarObj(k, r)]); } catch { rotas.push(r.id); } }
  if (key !== k) return; // se ha cerrado mientras leía
  filas.sort((a, b) => b[1].t - a[1].t); $('dias').replaceChildren(); $('lista').replaceChildren(...filas.filter(([id]) => sesion.has(id)).map(([id, n]) => ficha(id, n))); if (camino) await pintaDias(); await pintaAsuntos(k); if (key !== k) return;
  for (const [id, n] of [...filas].reverse()) if (n.audio && !n.texto && !llaves.google) { procesa(id, k); pon(id, n); }
  if (rotas.length) avisa('Hay ' + rotas.length + ' notas que no se pueden leer.');
}
// ---- al abrir la app no se ve nada escrito; solo lo último hablado desde que se abrió (sesion) sale en la pantalla principal ----
const sesion = new Set(), dia = t => new Date(t).setHours(0, 0, 0, 0), nombreDia = t => new Date(t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
async function delDia(k, d) { const l = []; for (const r of await todo('notas')) try { const n = await K.descifrarObj(k, r); if (d === undefined || dia(n.t) === d) l.push([r.id, n]); } catch {} return l.sort((a, b) => b[1].t - a[1].t); }
async function borra(ids) {
  const k = key, dias = new Set(['semana']); for (const id of ids) try { dias.add(claveDia((await K.descifrarObj(k, await lee('notas', id))).t)); } catch {}
  await cambia(['notas', 'audios', 'cofre'], t => { for (const id of ids) { t('notas').delete(id); t('audios').delete(id); } for (const d of dias) t('cofre').delete(d); }); // el resumen se va con lo borrado
  for (const id of ids) { if (sonando?.id === id) calla(); voces.delete(id); delete estado[id]; sesion.delete(id); if (foco === id) foco = ''; cual(id)?.remove(); }
  charla = charla.filter(c => !ids.includes(c.id)); if (key !== k || !k) return; await pintaAsuntos(k); if (camino) { pintaSemana(''); await pintaDias(); alDia(k, true); }
}
// ---- memoria: un resumen cifrado por día (en 'cofre', con clave dia-AAAA-MM-DD) y otro de la semana ----
let camino = false, cuantos = 14, fallo = '', resumiendo = Promise.resolve(); const abiertos = new Set();
const claveDia = t => 'dia-' + new Date(t).toLocaleDateString('sv');
const huella = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return s.length + '.' + h.toString(36); };
const firma = l => l.filter(([, n]) => n.texto).map(([id, n]) => id + ':' + huella(n.texto)).sort().join('|');
const guardaMem = async (k, id, o) => { const r = await K.cifrarObj(k, id, o); await cambia(['cofre'], t => t('cofre').put(r, id)); };
const filasMem = () => pide(bd.transaction('cofre').objectStore('cofre').getAll(IDBKeyRange.bound('dia-', 'dia-\uffff')));
async function recuerdos(k) { const m = new Map(); for (const r of await filasMem()) try { m.set(r.id, await K.descifrarObj(k, r)); } catch {} return m; }
const enTexto = l => l.map(m => '- ' + nombreDia(m.d) + ' (' + hace(m.d) + '): ' + m.resumen.replace(/\s+/g, ' ')).join('\n');
// Lo que se le pasa a Claude en cada charla: los últimos 30 días con resumen
const paraCharla = async k => enTexto([...(await recuerdos(k)).values()].filter(m => m.resumen).sort((a, b) => a.d - b.d).slice(-30));
const porDias = l => { const m = new Map(); for (const x of l) { const d = dia(x[1].t); m.has(d) ? m.get(d).push(x) : m.set(d, [x]); } return m; };
// Resume lo que falte o haya cambiado, de uno en uno y empezando por lo más reciente. Hoy solo al despedirse o al entrar en «Mi camino».
function alDia(k, conHoy) { resumiendo = resumiendo.then(() => resume(k, conHoy)).catch(() => {}); return resumiendo; }
async function resume(k, conHoy) {
  if (key !== k || !llaves.claude) return pintaEstado(''); fallo = '';
  const mem = await recuerdos(k), faltan = [...porDias(await delDia(k))].filter(([d, l]) => firma(l) && mem.get(claveDia(d))?.firma !== firma(l) && (conHoy || d !== dia(Date.now()))); let quedan = faltan.length;
  for (const [d, l] of faltan) {
    if (key !== k) return; const id = claveDia(d), v = mem.get(id), f = firma(l); pintaEstado('Resumiendo tus días… ' + (quedan === 1 ? 'Queda 1.' : 'Quedan ' + quedan + '.')); let resumen = '';
    try { resumen = await resumeDia(llaves.claude, nombreDia(d), [...l].reverse().filter(([, n]) => n.texto).map(([, n]) => ({ yo: n.texto, ella: n.ella })), v?.editado ? v.resumen : '', corte.signal); }
    catch (e) { if (key !== k) return; if (e.message !== 'SIN_RESUMEN') { fallo = e.message; break; } if (v?.editado) resumen = v.resumen; }
    if (key !== k) return; const ahora = (await recuerdos(k)).get(id); if (firma(await delDia(k, d)) !== f || ahora?.resumen !== v?.resumen) { quedan--; continue; } // ha cambiado mientras tanto: se hará en otra vuelta
    await guardaMem(k, id, { d, resumen, firma: f, editado: !!v?.editado }); if (firma(await delDia(k, d)) !== f) await cambia(['cofre'], t => t('cofre').delete(id));
    quedan--; if (key === k && camino) await pintaDias();
  }
  if (key !== k) return; pintaEstado(''); if (camino && !fallo) await semana(k);
}
function pintaEstado(t) { if (!camino) return; const e = $('c-estado'); e.replaceChildren(!llaves.claude ? 'Para resumir tus días hace falta la clave de Claude, en Ajustes.' : fallo ? 'No he podido resumir ahora. (' + fallo + ') ' : t); if (fallo && llaves.claude) e.append(boton('Probar otra vez', () => alDia(key, true))); }
const pintaSemana = t => { $('semana').hidden = !t; $('semana-t').textContent = t; };
async function semana(k) {
  const desde = new Date(); desde.setHours(0, 0, 0, 0); desde.setDate(desde.getDate() - 6);
  const lista = async () => [...(await recuerdos(k)).values()].filter(m => m.resumen && m.d >= +desde).sort((a, b) => a.d - b.d), l = await lista(), f = huella(enTexto(l)); if (key !== k) return; if (l.length < 2) return pintaSemana('');
  try { const r = await lee('cofre', 'semana'), v = r && await K.descifrarObj(k, r); if (key !== k) return; if (v?.firma === f) return pintaSemana(v.texto); } catch {}
  pintaEstado('Mirando cómo va la semana…');
  try { const texto = await resumeSemana(llaves.claude, enTexto(l), corte.signal); if (key !== k) return; if (huella(enTexto(await lista())) === f) { await guardaMem(k, 'semana', { texto, firma: f }); if (key === k && camino) pintaSemana(texto); } }
  catch (e) { if (key !== k) return; if (e.message !== 'SIN_RESUMEN') fallo = e.message; }
  if (key === k) pintaEstado('');
}
// Pregunta antes de borrar: el primer toque explica qué se va a borrar y el segundo lo borra.
function borraPreguntando(t, explica, f) {
  const c = document.createElement('div'), b = boton(t, async () => { const k = key, x = await explica(); if (key !== k || !b.isConnected) return; const q = document.createElement('div'), p = document.createElement('p'); q.className = 'confirma'; p.textContent = x; const si = boton('Sí, borrar', async () => { si.disabled = true; try { await f(); } catch { si.disabled = false; avisa('No se ha podido borrar.'); } }), no = boton('No, dejarlo', () => { c.replaceChildren(b); b.focus(); }); si.className = 'si'; q.append(p, no, si); c.replaceChildren(q); no.focus(); });
  c.append(b); return c;
}
const cuenta = l => { const s = l.filter(([, n]) => n.sigue).length; return (l.length === 1 ? '1 nota' : l.length + ' notas') + (s ? ' y ' + (s === 1 ? '1 asunto que sigues' : s + ' asuntos que sigues') : ''); };
const NO_VUELVE = ' No se puede recuperar. Las copias que hayas guardado aparte no cambian.';
async function pintaDias() {
  const k = key; if (!k) return; const dias = porDias(await delDia(k)), mem = await recuerdos(k), hay = (await todo('notas')).length; if (key !== k || !camino) return;
  $('hist-vacio').hidden = !!hay; const l = [...dias].slice(0, cuantos).map(([d, notas]) => tarjetaDia(k, d, notas, mem.get(claveDia(d))));
  if (dias.size > cuantos) l.push(boton('Ver días anteriores', async () => { cuantos += 14; await pintaDias(); }));
  $('dias').replaceChildren(...l);
  $('hist-todo').replaceChildren(...hay ? [borraPreguntando('Borrar todo el diario', async () => 'Se va a borrar todo lo guardado, con sus resúmenes: ' + cuenta(await delDia(k)) + '.' + NO_VUELVE, async () => { const ids = (await todo('notas')).map(r => r.id), mem = (await filasMem()).map(r => r.id); await cambia(['cofre'], t => mem.forEach(i => t('cofre').delete(i))); await borra(ids); if (key === k) avisa('Diario borrado.'); })] : []);
}
// Un día: el resumen a la vista y, si se quiere, la conversación completa.
function tarjetaDia(k, d, notas, m) {
  const id = claveDia(d), vieja = document.querySelector('[data-dia="' + id + '"]'); if (vieja?.querySelector('.res-edita')) return vieja; // se está corrigiendo: no se toca
  const o = document.createElement('div'), h = document.createElement('h3'), p = document.createElement('p'), x = document.createElement('details'), s = document.createElement('summary'), c = document.createElement('div'); o.className = 'dia'; o.dataset.dia = id; h.textContent = nombreDia(d); p.className = 'res';
  p.textContent = m?.resumen || (!firma(notas) ? 'Hay grabaciones sin pasar a texto.' : m ? 'Este día no se ha podido resumir. La conversación está guardada.' : 'Todavía sin resumen.');
  const llena = () => { if (!c.childElementCount) c.append(...[...notas].reverse().map(([i, n]) => cual(i) || ficha(i, n))); }; s.textContent = 'Ver la conversación completa'; x.append(s, c); if (abiertos.has(d)) { llena(); x.open = true; }
  x.ontoggle = e => { if (e.target !== x) return; if (x.open) { abiertos.add(d); llena(); } else abiertos.delete(d); };
  o.append(h, p); if (m?.resumen) o.append(boton('Corregir el resumen', e => { const b = e.target, t = document.createElement('textarea'), l = document.createElement('label'); t.id = 'rev-' + id; t.className = 'res-edita'; l.htmlFor = t.id; l.textContent = 'Corrige lo que recuerdo de este día'; t.rows = 7; t.value = m.resumen; b.hidden = true;
    const g = boton('Guardar', async () => { const v = t.value.trim(); if (!v || key !== k) return; const z = (await recuerdos(k)).get(id); if (z) await guardaMem(k, id, { ...z, resumen: v, editado: true }); if (key !== k) return; t.className = ''; await pintaDias(); avisa('Corregido.'); alDia(k, true); }), n = boton('Dejarlo como estaba', () => { for (const y of [l, t, g, n]) y.remove(); b.hidden = false; }); p.after(l, t, g, n); t.focus(); }));
  o.append(x, borraPreguntando('Borrar este día', async () => 'Se va a borrar todo lo del ' + nombreDia(d) + ', con su resumen: ' + cuenta(await delDia(k, d)) + '.' + NO_VUELVE, async () => { await borra((await delDia(k, d)).map(([i]) => i)); if (key === k) avisa('Día borrado.'); })); return o;
}
// Para entrar en «Mi camino» se vuelve a pedir la clave. Al salir, lo de ahora vuelve a la pantalla principal y lo demás se quita.
const aMedias = () => !!$('p-camino').querySelector('textarea');
function dejaCamino() { if (!$('p-pide').hidden) { $('c9').value = ''; ver('p-dentro'); } if (!camino) return; camino = false; cuantos = 14; abiertos.clear(); $('lista').append(...[...$('dias').querySelectorAll('article')].filter(a => sesion.has(a.dataset.id))); $('dias').replaceChildren(); $('hist-todo').replaceChildren(); $('c-estado').replaceChildren(); pintaSemana(''); $('temas-l').replaceChildren(); $('temas').hidden = true; $('temas').open = false; if (key) ver('p-dentro'); }
let avisado = 0;
$('a-camino').onclick = () => { if (grab || !key) return; calla(); avisa(''); ver('p-pide'); $('c9').focus(); };
$('no-pide').onclick = () => { avisa(''); dejaCamino(); };
$('deja-camino').onclick = () => { if (aMedias() && Date.now() - avisado > 8000) { avisado = Date.now(); return avisa('Tienes una corrección sin guardar. Guárdala, o pulsa «Cerrar» otra vez para salir sin ella.'); } avisado = 0; avisa(''); dejaCamino(); scrollTo(0, 0); };
const boton = (t, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = f; return b; };
const cual = id => document.querySelector('[data-id="' + id + '"]');
function ficha(id, n) {
  const a = document.createElement('article'), h = document.createElement('h2'), p = document.createElement('p'), o = document.createElement('details'), s = document.createElement('summary'); a.dataset.id = id;
  h.textContent = new Date(n.t).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  p.textContent = estado[id] || n.texto || 'Grabación de ' + reloj(n.seg || 0) + '.'; a.append(h, p); if (n.ella) { const q = document.createElement('p'); q.className = 'ella'; q.textContent = n.ella; a.append(q); if (llaves.google) a.append(boton(sonando?.id === id ? 'Parar' : 'Escuchar respuesta', () => sonando?.id === id ? calla() : di(id, n.ella, key))); } else if (n.texto && llaves.claude && !enCola.has(id)) a.append(boton('Contéstame', () => { sesion.add(id); procesa(id, key, false, true); }));
  if (n.ella && Object.hasOwn(MEDITACIONES, n.medita || '')) { const [t, v] = MEDITACIONES[n.medita], e = document.createElement('a'); e.className = 'medita'; e.href = 'https://youtu.be/' + v; e.target = '_blank'; e.rel = 'noopener noreferrer'; e.textContent = '▶ ' + t; e.onclick = () => calla(); a.append(e); }
  if (n.ella && Array.isArray(n.tarjetas) && n.tarjetas.length) a.append(tarjetas(n));
  if (n.audio && !n.texto && !enCola.has(id)) a.append(boton('Pasar a texto', () => { permiso = true; procesa(id, key); pon(id, n); }));
  s.textContent = 'Opciones'; o.append(s);
  if (n.audio) o.append(boton('Escuchar', async e => { const b = e.target, k = key, r = await lee('audios', id); if (!k || !r) return; const d = await K.descifrar(k, r); if (key !== k) return; const u = URL.createObjectURL(new Blob([d], { type: n.audio })); urls.push(u); const x = document.createElement('audio'); x.controls = true; x.src = u; b.replaceWith(x); x.play().catch(() => {}); }));
  if (n.texto && !n.sigue) o.append(boton('Me preocupa: dar seguimiento', async () => { const k = key, m = await apunta(k, id, n.texto.length > 90 ? n.texto.slice(0, 90).trim() + '…' : n.texto); if (key !== k || !m) return; pon(id, m); await pintaAsuntos(k); avisa('Apuntado. Te preguntará por esto otra noche.'); }));
  if (n.texto) o.append(boton('Corregir', () => corrige(id, n, a, p)));
  if (n.audio && n.texto) { o.append(boton('Volver a pasar a texto', () => { permiso = true; procesa(id, key, true); }));
    o.append(dosVeces('Borrar solo el audio', async () => { const k = key, m = { ...n }; delete m.audio; delete m.seg; await cambiaNota(k, id, m, true); if (key === k) pon(id, m); })); }
  o.append(dosVeces('Borrar', () => borra([id])));
  a.append(o); return a;
}
// Al despedirse: tarjetas de la lista revisada. Si la noche ha sido dolorosa, detrás de un botón.
function tarjetas(n) {
  const c = document.createElement('div'); c.className = 'tarjetas';
  c.append(...n.tarjetas.filter(([q]) => Object.hasOwn(MEDITACIONES, q)).map(([q, por]) => { const [t, v, canal] = MEDITACIONES[q], e = document.createElement('a'), b = document.createElement('b'), p = document.createElement('span'), s = document.createElement('small'); e.className = 'tarjeta'; e.href = 'https://youtu.be/' + v; e.target = '_blank'; e.rel = 'noopener noreferrer'; b.textContent = '▶ ' + t; p.textContent = por; s.textContent = canal ? 'De ' + canal + ', en YouTube' : 'De tu canal'; const m = +(t.match(/\((\d+) min\)/)?.[1] || 0); e.append(b, p); if (m > 20) { const g = document.createElement('strong'); g.textContent = '⏱ Es largo: dura ' + m + ' minutos'; e.append(g); } e.append(s); e.onclick = () => calla(); return e; }));
  if (!n.delicado) return c; c.hidden = true; const x = document.createElement('div'), b = boton('Ver meditaciones', () => { c.hidden = false; b.remove(); }); x.append(b, c); return x;
}
const pon = (id, n) => { const v = cual(id); if (v) v.replaceWith(ficha(id, n)); else if (sesion.has(id)) { for (const a of [...$('lista').children]) if (!enCola.has(a.dataset.id) && !a.querySelector('textarea')) { sesion.delete(a.dataset.id); a.remove(); } $('lista').prepend(ficha(id, n)); } }; // en la pantalla principal solo queda lo último
function dosVeces(t, f) { let seguro = 0; const b = boton(t, async () => { if (!seguro) { seguro = 1; b.textContent = 'Pulsa otra vez para borrar'; setTimeout(() => { seguro = 0; b.textContent = t; }, 4000); return; } await f(); }); return b; }
function corrige(id, n, a, p) {
  if (a.querySelector('textarea')) return; const k = key, e = document.createElement('textarea'), l = document.createElement('label'); e.id = 'rev-' + id; l.htmlFor = e.id; l.textContent = 'Corrige lo que haga falta'; e.value = n.texto; e.rows = 8; e.spellcheck = false; e.autocomplete = 'off';
  p.after(l, e, boton('Guardar', async () => { const v = e.value.trim(); if (!v || key !== k) return; const v0 = await lee('notas', id); if (!v0) return; const m = { ...await K.descifrarObj(k, v0), texto: v }; await cambiaNota(k, id, m); if (key === k) { pon(id, m); if (camino) alDia(k, true); } })); e.focus();
}
// Solo cambia la nota si sigue existiendo: así no reaparece una que se haya borrado mientras tanto.
async function cambiaNota(k, id, n, sinAudio) { const r = await K.cifrarObj(k, id, n); await cambia(['notas', 'audios'], t => { t('notas').get(id).onsuccess = e => { if (!e.target.result) return; t('notas').put(r); if (sinAudio) t('audios').delete(id); }; }); }
async function guarda(k, n, audio) { const id = crypto.randomUUID(), r = await K.cifrarObj(k, id, n), s = audio && await K.cifrar(k, id, audio); await cambia(['notas', 'audios'], t => { t('notas').put(r); if (s) t('audios').put(s); }); return id; }
// ---- voz a texto, sola y por orden ----
const estado = {}, enCola = new Set(); let turno = Promise.resolve(), permiso = false;
function dice(id, m) { estado[id] = m; const p = cual(id)?.querySelector('p'); if (p) p.textContent = m; }
// ---- la voz de ella ----
let salidaAudio = null; const voces = new Map();
const despierta = () => { salidaAudio ||= new AudioContext(); salidaAudio.resume().catch(() => {}); };
for (const x of ['pointerup', 'keyup']) addEventListener(x, despierta, { passive: true });
const rotula = (id, de, a) => { const b = [...(cual(id)?.querySelectorAll('button') || [])].find(x => x.textContent === de); if (b) b.textContent = a; };
const grande = (t, r) => { if (grab) return; $('g-t').textContent = t; $('g-r').textContent = r; };
function calla(entera) { const s = sonando; sonando = null; if (!s) return; clearTimeout(s.t); s.corte.abort(); for (const f of s.f) { f.onended = null; try { f.stop(); } catch {} } rotula(s.id, 'Parar', 'Escuchar respuesta'); grande('Hablar', ''); s.fin(entera === true); }
async function di(id, texto, k) {
  calla(); despierta(); const x = salidaAudio, s = sonando = { id, f: new Set(), corte: new AbortController(), t: 0 }, acaba = new Promise(f => { s.fin = f; });
  rotula(id, 'Escuchar respuesta', 'Parar'); grande('Interrumpir', 'Toca para hablar tú'); let cuando = 0, resto = new Uint8Array(0); const partes = [], hecha = voces.get(id);
  try {
    for await (const p of hecha || habla(llaves.google, texto, AbortSignal.any([corte.signal, s.corte.signal]))) {
      if (sonando !== s) return false; if (!hecha) partes.push(p); const u = new Uint8Array(resto.length + p.length); u.set(resto); u.set(p, resto.length); const n = u.length >> 1; resto = u.slice(n * 2); if (!n) continue;
      const v = new DataView(u.buffer), b = x.createBuffer(1, n, 24000), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = v.getInt16(i * 2, true) / 32768;
      const f = x.createBufferSource(); f.buffer = b; f.connect(x.destination); cuando = Math.max(cuando, x.currentTime + (cuando ? .05 : .25)); f.start(cuando); cuando += b.duration; s.f.add(f); f.onended = () => s.f.delete(f);
    }
  } catch (e) { if (sonando === s) { calla(); if (key === k && e.message !== 'CANCELADO') avisa(e.message + '. La respuesta está escrita.'); } return false; }
  if (sonando !== s) return false; if (!hecha) voces.set(id, partes);
  if (x.state !== 'running') { calla(); avisa('Pulsa «Escuchar respuesta» para oírla.'); return false; }
  s.t = setTimeout(() => { if (sonando === s) calla(true); }, Math.max(0, cuando - x.currentTime) * 1000 + 300);
  const entera = await acaba; ultimo = Date.now(); return entera;
}
// Suena aparte, sin parar la cola; al acabar vuelve a escuchar.
async function suena(id, texto, k, fin) { if (key === k && !grab && await di(id, texto, k) && !fin && key === k && manos() && !grab && !document.hidden) graba(); }
const nuevas = new Set();
function procesa(id, k, otraVez, responde) { if (responde) nuevas.add(id); if (enCola.has(id)) return; enCola.add(id); dice(id, 'Un momento…'); turno = turno.then(() => pasa(id, k, otraVez)).catch(() => {}); }
async function pasa(id, k, otraVez) {
  if (key !== k) return; let n, luz, voz, fin, tarea = 'pasarlo a texto';
  try {
    const r = await lee('notas', id); if (!r) return; n = await K.descifrarObj(k, r); const toca = !n.texto || otraVez; if (toca && !n.audio) { delete estado[id]; return; }
    if (toca && !llaves.google && !permiso && !await hayModelo()) { estado[id] = 'Guardado. La primera vez hay que descargar unos 95 MB para pasarlo a texto. Mejor con wifi.'; return; }
    try { luz = await navigator.wakeLock?.request('screen'); } catch {}
    if (toca) { const d = await K.descifrar(k, await lee('audios', id)); if (key !== k) return; let texto;
      if (llaves.google) { dice(id, 'Escuchando lo que has contado…'); texto = await escucha(llaves.google, d, n.audio, corte.signal); } else texto = await transcribe(d, m => { if (key === k) dice(id, m); });
      if (key !== k) return; if (!texto) { estado[id] = 'No he entendido nada. El audio sigue guardado.'; return; }
      const m = { ...n, texto }; delete m.ella; delete m.medita; delete m.tarjetas; delete m.delicado; await cambiaNota(k, id, m); n = m; delete estado[id]; }
    if (!nuevas.has(id) || !llaves.claude) return; tarea = 'contestarte';
    dice(id, n.texto + '\n\nPensando…'); const c = [...charla, { yo: n.texto }], l = await asuntos(k), ya = await vistas(k, id), mem = await paraCharla(k); if (key !== k || !await lee('notas', id)) return; const crudo = await contesta(llaves.claude, c, corte.signal, l.map(a => '- Código ' + codigo(a.id) + ' (última vez: ' + hace(a.t) + '): ' + a.que + (a.id === foco ? ' ← Acaba de elegir hablar de este: ve directo a él.' : '')).join('\n'), ya, mem); foco = ''; if (key !== k || !await lee('notas', id)) return; const d = separa(crudo), ella = d.texto; d.tarjetas = d.tarjetas.filter(([q]) => encaja(q, c.map(x => x.yo).join(' '))); if (!ella) throw new Error('Claude no ha contestado nada');
    charla = [...charla, { id, yo: n.texto, ella: crudo }]; fin = d.fin; if (fin) guia(5); else if (d.paso) guia(d.paso); const m = { ...n, ella }; if (d.tarjetas.length) { m.tarjetas = d.tarjetas; m.delicado = d.delicado; } else if (d.medita) m.medita = d.medita;
    for (const [q, que] of d.seguir) { const a = l.find(a => codigo(a.id) === q); if (a) await apunta(k, a.id, que); else if (q === 'nuevo') { m.sigue = que; m.sigueT = Date.now(); } }
    for (const q of d.resuelto) { const a = l.find(a => codigo(a.id) === q); if (a) await apunta(k, a.id, ''); }
    if (key !== k) return; await cambiaNota(k, id, m); n = m; delete estado[id]; if (d.seguir.length || d.resuelto.length) await pintaAsuntos(k); if (llaves.google && cual(id)) voz = ella;
  } catch (x) { if (key === k) { delete estado[id]; const m = 'No he podido ' + tarea + '. (' + String(x.message).slice(0, 80) + ')'; estado[id] = n?.texto ? n.texto + '\n\n⚠️ ' + m : m + ' El audio sigue guardado.'; } }
  finally { luz?.release?.().catch(() => {}); if (key === k) { ultimo = Date.now(); enCola.delete(id); nuevas.delete(id); if (n && cual(id)) { pon(id, n); if (fin) cual(id).querySelector('.ella')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); } } }
  if (fin) alDia(k, true); if (voz) suena(id, voz, k, fin);
}
// ---- grabar ----
const reloj = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
// Manos libres: nota cuándo hay voz. Tras un rato callado se envía solo; si no se oye a nadie, no guarda nada.
const CALLADO = 9, NADIE = 40, manos = () => localStorage.getItem('manos') !== '0';
let alto = 0; // lo fuerte que habla; se recuerda entre turnos para no confundir el ruido con su voz
function oido(flujo, g) {
  const x = new AudioContext(), an = x.createAnalyser(), v = new Float32Array(an.fftSize = 2048); x.createMediaStreamSource(flujo).connect(an); x.resume().catch(() => {});
  let suelo = 1, seguidos = 0; g.voz = 0; g.ultima = Date.now();
  const t = setInterval(() => { if (x.state !== 'running') { g.ultima = Date.now(); return; } an.getFloatTimeDomainData(v); let e = 0; for (const y of v) e += y * y; e = Math.sqrt(e / v.length); if (!e) return;
    suelo = e < suelo ? e : Math.min(suelo * 1.01, .05); // cuenta como voz lo que destaca del fondo y no queda muy por debajo de quien habla
    seguidos = e > Math.max(.006, suelo * 2.5, alto * .06) ? seguidos + 1 : 0; alto *= .999; if (seguidos >= 2) { alto = Math.max(alto, e); g.voz++; g.ultima = Date.now(); } }, 100);
  return () => { clearInterval(t); x.close().catch(() => {}); };
}
async function graba() {
  if (grab) return para(); calla(); dejaCamino(); const k = key; let flujo; grab = { listo: 0 };
  try { flujo = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { grab = null; return avisa('No tengo permiso para usar el micrófono.'); }
  if (key !== k || !k) { flujo.getTracks().forEach(t => t.stop()); grab = null; return; }
  const m = new MediaRecorder(flujo, { audioBitsPerSecond: 32000 }), trozos = [], g = grab = { m, ini: Date.now(), listo: 1 };
  m.ondataavailable = e => { if (e.data.size) trozos.push(e.data); };
  m.onstop = async () => { clearInterval(g.reloj); g.sordo?.(); g.luz?.release?.().catch(() => {}); flujo.getTracks().forEach(t => t.stop()); if (grab === g) grab = null; $('grabar').classList.remove('on'); $('cancelar').hidden = true; $('cerrar').hidden = false; $('g-t').textContent = 'Hablar'; $('g-r').textContent = '';
    if (g.tira) { trozos.length = 0; if (key === k) avisa(g.tira === 2 ? 'Cancelado. No se ha guardado.' : 'No he oído nada, así que no he guardado nada. Pulsa «Hablar» cuando quieras.'); return; }
    try { const seg = (Date.now() - g.ini) / 1000, b = new Uint8Array(await new Blob(trozos).arrayBuffer()); if (!b.length) return avisa('No se ha grabado nada. Prueba otra vez.'); const n = { t: g.ini, texto: '', seg, audio: m.mimeType }, id = await guarda(k, n, b); b.fill(0); if (key === k) { sesion.add(id); procesa(id, k, false, true); pon(id, n); } } catch { avisa('No se ha podido guardar la grabación.'); } };
  m.start(1000); $('grabar').classList.add('on'); $('cancelar').hidden = false; $('cerrar').hidden = true; $('g-t').textContent = 'Enviar'; avisa(''); $('g-r').textContent = '0:00';
  if (manos()) try { g.sordo = oido(flujo, g); } catch {}
  g.reloj = setInterval(() => { const s = (Date.now() - g.ini) / 1000; let t = reloj(s); if (s > MAX_MIN * 60) return para();
    if (g.sordo) { const c = (Date.now() - g.ultima) / 1000; if (!g.voz) { t = 'Te escucho, habla cuando quieras'; if (c > NADIE) { g.tira = 1; return para(); } } else if (c >= CALLADO) return para(); else if (c > CALLADO - 4) t = 'Se envía en ' + Math.ceil(CALLADO - c) + '… sigue hablando si no has terminado'; else t = 'Te oigo · ' + t; }
    $('g-r').textContent = t; }, 250);
  try { g.luz = await navigator.wakeLock?.request('screen'); } catch {}
}
const para = () => { if (grab?.listo && grab.m.state !== 'inactive') grab.m.stop(); };
// ---- botones ----
const envia = (id, f) => $(id).addEventListener('submit', async e => { e.preventDefault(); const b = e.target.querySelector('button'); if (b.disabled) return; b.disabled = true; try { await f(); } catch (x) { avisa(x.message === 'CLAVE' ? 'Esa clave no es.' : 'Algo ha fallado. No se ha cambiado nada.'); } b.disabled = false; });
envia('f-crear', async () => { if ($('c1').value !== $('c2').value) return avisa('Las dos claves no son iguales.'); avisa('Preparando…'); const { cofre, key: k } = await K.crear($('c1').value); await new Promise((s, n) => { const x = bd.transaction('cofre', 'readwrite'); x.objectStore('cofre').add(cofre, 'yo'); x.oncomplete = s; x.onabort = () => n(x.error); }); await entra(k); });
envia('f-abrir', async () => { avisa('Abriendo…'); const c = $('c0').value; $('c0').value = ''; if (fallos > 2) await new Promise(s => setTimeout(s, Math.min(30, 2 ** (fallos - 2)) * 1000)); try { const k = await K.abrir(await lee('cofre', 'yo'), c); if (document.hidden) return avisa(''); await entra(k); } catch (x) { fallos++; throw x; } });
envia('f-camino', async () => { const c = $('c9').value, k = key; $('c9').value = ''; avisa('Abriendo…'); if (fallos > 2) await new Promise(s => setTimeout(s, Math.min(30, 2 ** (fallos - 2)) * 1000)); try { await K.abrir(await lee('cofre', 'yo'), c); } catch (x) { fallos++; throw x; } fallos = 0; avisa(''); if (key !== k || !k || $('p-pide').hidden || document.hidden) return; camino = true; ver('p-camino'); scrollTo(0, 0); await pintaDias(); await pintaAsuntos(k); alDia(k, true); });
envia('f-nota', async () => { const t = $('texto').value.trim(); if (!t || !key) return; const k = key; const n = { t: Date.now(), texto: t }, id = await guarda(k, n); if (key === k) { sesion.add(id); $('texto').value = ''; avisa('Guardado.'); if (llaves.claude) procesa(id, k, false, true); pon(id, n); } });
envia('f-cambiar', async () => { if ($('k1').value !== $('k2').value) return avisa('Las dos claves nuevas no son iguales.'); avisa('Cambiando…'); const c = await K.cambiar(await lee('cofre', 'yo'), $('k0').value, $('k1').value); await cambia(['cofre'], t => t('cofre').put(c, 'yo')); for (const i of ['k0', 'k1', 'k2']) $(i).value = ''; avisa('Clave cambiada. Las copias antiguas siguen con la clave de antes.'); });
const pintaLlaves = () => { $('estado-llaves').textContent = 'Claude: ' + (llaves.claude ? 'puesta' : 'falta') + ' · Google: ' + (llaves.google ? 'puesta' : 'falta'); };
envia('f-llaves', async () => { const k = key, l = { ...llaves }, c = $('l-claude').value.trim(), g = $('l-google').value.trim(); if (!k || (!c && !g)) return; if (c && !c.startsWith('sk-ant-')) return avisa('La clave de Claude empieza por sk-ant-. Revisa que no estén cambiadas.'); if (g.startsWith('sk-ant-')) return avisa('Esa es la de Claude: va en la otra casilla.');
  const ya = await lee('cofre', 'llaves'); if (ya) Object.assign(l, await K.descifrarObj(k, ya)); // por si se guardó una desde otra ventana
  if (c) l.claude = c; if (g) l.google = g; const r = await K.cifrarObj(k, 'llaves', l); await cambia(['cofre'], t => t('cofre').put(r, 'llaves')); if (key !== k) return; llaves = l; $('l-claude').value = $('l-google').value = ''; pintaLlaves(); guia(paso || 1); await pinta(); avisa('Claves guardadas, cifradas en este móvil.'); });
$('quita-llaves').onclick = async () => { await cambia(['cofre'], t => t('cofre').delete('llaves')); llaves = {}; pintaLlaves(); guia(paso); await pinta(); avisa('Claves quitadas. Ya no sale nada de este móvil.'); };
$('grabar').onclick = graba; $('cancelar').onclick = () => { if (grab) grab.tira = 2; para(); }; $('manos').checked = manos(); $('manos').onchange = e => localStorage.setItem('manos', e.target.checked ? '1' : '0'); $('cerrar').onclick = () => { para(); cierra(''); };
$('exportar').onclick = async () => { const t = K.aTexto({ tipo: 'cuaderno', cofre: await lee('cofre', 'yo'), notas: await todo('notas'), audios: await todo('audios'), memoria: await filasMem() }), a = document.createElement('a'), u = URL.createObjectURL(new Blob([t], { type: 'application/json' })); a.href = u; a.download = 'notas-copia.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
$('copia').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const c = K.deTexto(await f.text()); if (!K.valida(c)) throw 0; if (await lee('cofre', 'yo')) return avisa('Ya hay un cuaderno en este móvil.'); await cambia(['cofre', 'notas', 'audios'], t => { t('cofre').put(c.cofre, 'yo'); c.notas.forEach(r => t('notas').put(r)); c.audios.forEach(r => t('audios').put(r)); if (Array.isArray(c.memoria)) for (const r of c.memoria) if (/^dia-[\d-]+$/.test(r?.id) && r.iv instanceof Uint8Array && r.ct instanceof Uint8Array) t('cofre').put(r, r.id); }); ver('p-abrir'); avisa('Copia recuperada. Abre con la clave que tenía.'); } catch { avisa('Ese archivo no es una copia de este cuaderno.'); } };
// Al salir de la app se guarda lo que se esté grabando.
// Al volver antes de media hora sigue abierta; mientras está fuera, lo escrito se tapa para que no se vea en la lista de aplicaciones.
const FUERA = 1800000; let salida = 0, espera;
document.addEventListener('visibilitychange', () => { clearTimeout(espera); document.body.classList.toggle('tapada', document.hidden);
  if (document.hidden) { para(); if (!aMedias()) dejaCamino(); salida = Date.now(); espera = setTimeout(() => cierra('Cerrado por seguridad.'), FUERA); }
  else { if (salida && Date.now() - salida > FUERA) cierra('Cerrado por seguridad.'); salida = 0; ultimo = Date.now(); } });
let ultimo = Date.now(); for (const x of ['pointerdown', 'keydown', 'scroll']) addEventListener(x, () => { ultimo = Date.now(); }, { passive: true });
setInterval(() => { if (key && !grab && !sonando && !enCola.size && !ocupado() && ![...document.querySelectorAll('[id^=rev-]')].length && ![...document.querySelectorAll('audio')].some(a => !a.paused) && Date.now() - ultimo > FUERA) cierra('Cerrado por inactividad.'); }, 5000);
try { bd = await abreBD(); ver(await lee('cofre', 'yo') ? 'p-abrir' : 'p-crear'); } catch { avisa('Este navegador no deja guardar datos. Abre la app en Chrome, sin modo incógnito.'); }
navigator.serviceWorker?.register('sw.js').catch(() => {});
