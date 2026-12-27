// Cofre: todo lo que se guarda va cifrado (AES-GCM 256). La clave sale de la contraseña (PBKDF2-SHA256).
// La contraseña no se guarda en ningún sitio: si se olvida, no hay forma de recuperar nada.
export const VUELTAS = 600000;
const te = new TextEncoder(), td = new TextDecoder(), C = globalThis.crypto;
const azar = n => C.getRandomValues(new Uint8Array(n));
async function llave(contra, sal, vueltas) {
  const b = await C.subtle.importKey('raw', te.encode(contra.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return C.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas }, b, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const importar = (raw, extraible) => C.subtle.importKey('raw', raw, 'AES-GCM', extraible, ['encrypt', 'decrypt']);
async function envolver(raw, contra) {
  const sal = azar(16), iv = azar(12), k = await llave(contra, sal, VUELTAS);
  return { v: 1, sal, iv, vueltas: VUELTAS, caja: new Uint8Array(await C.subtle.encrypt({ name: 'AES-GCM', iv }, k, raw)) };
}
async function desenvolver(cofre, contra) {
  const k = await llave(contra, cofre.sal, cofre.vueltas);
  try { return new Uint8Array(await C.subtle.decrypt({ name: 'AES-GCM', iv: cofre.iv }, k, cofre.caja)); }
  catch { throw new Error('CLAVE'); }
}
export async function crear(contra) { const raw = azar(32), cofre = await envolver(raw, contra), key = await importar(raw, false); raw.fill(0); return { cofre, key }; }
export async function abrir(cofre, contra) { const raw = await desenvolver(cofre, contra), key = await importar(raw, false); raw.fill(0); return key; }
export async function cambiar(cofre, vieja, nueva) { const raw = await desenvolver(cofre, vieja), c = await envolver(raw, nueva); raw.fill(0); return c; }
export async function cifrar(key, id, bytes) { const iv = azar(12); return { id, iv, ct: new Uint8Array(await C.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(id) }, key, bytes)) }; }
export async function descifrar(key, r) { return new Uint8Array(await C.subtle.decrypt({ name: 'AES-GCM', iv: r.iv, additionalData: te.encode(r.id) }, key, r.ct)); }
export const cifrarObj = (key, id, o) => cifrar(key, id, te.encode(JSON.stringify(o)));
export const descifrarObj = async (key, r) => JSON.parse(td.decode(await descifrar(key, r)));
// Copia de seguridad: los mismos datos ya cifrados, en texto.
const a64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const de64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const aTexto = o => JSON.stringify(o, (k, v) => v instanceof Uint8Array ? { $b: a64(v) } : v);
export const deTexto = s => JSON.parse(s, (k, v) => v && typeof v.$b === 'string' ? de64(v.$b) : v);
export const valida = c => { const u = x => x instanceof Uint8Array, r = x => x && typeof x.id === 'string' && u(x.iv) && u(x.ct);
  return !!c && c.tipo === 'cuaderno' && c.cofre && u(c.cofre.sal) && u(c.cofre.iv) && u(c.cofre.caja) && c.cofre.vueltas >= 100000 && c.cofre.vueltas <= 5000000 && Array.isArray(c.notas) && c.notas.every(r) && Array.isArray(c.audios) && c.audios.every(r); };
