// Validación de datos de entrada: no se convierte "lo que sea" a texto o número.
import { HttpError } from './http.js';

export function texto(v, nombre, max, req) {
  if (v !== undefined && v !== null && typeof v !== 'string') throw new HttpError(400, `${nombre}: debe ser texto.`);
  const s = (v ?? '').trim();
  if (req && !s) throw new HttpError(400, `Falta ${nombre}.`);
  if (s.length > max) throw new HttpError(400, `${nombre}: máximo ${max} caracteres.`);
  return s || null;
}

export function entero(v, nombre, max, min = 0) {
  const n = typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : v;
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${nombre} debe ser un número entero entre ${min} y ${max}.`);
  return n;
}

export function enlace(v, nombre, max) {
  const s = texto(v, nombre, max, true);
  let url;
  try { url = new URL(s); } catch { url = null; }
  if (!url || url.protocol !== 'https:' || !url.hostname.includes('.')) throw new HttpError(400, `${nombre} debe ser un enlace completo que empiece con https://`);
  return s;
}

// Sin %, ?, & ni comas: el correo termina en un enlace mailto: del panel.
export const esCorreo = (s) => /^[\p{L}\p{N}._+'-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}$/u.test(s);

/** Correo en minúsculas o teléfono solo con dígitos, para que el límite por hora no se evada. */
export function contacto(v) {
  const s = texto(v, 'tu WhatsApp o correo', 120, true);
  if (esCorreo(s)) return s.toLowerCase();
  const digitos = s.replace(/[\s().+-]/g, '');
  if (/^\d{10,15}$/.test(digitos)) return digitos;
  throw new HttpError(400, 'Escribe un correo válido o un WhatsApp de 10 dígitos.');
}
