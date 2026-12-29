// lib/recordarAjustes.js — dic 2026.
// "Recordar este celular por 30 días" en Ajustes de inventario: al poner la
// clave de administrador con esa casilla, el servidor deja una cookie
// firmada (httpOnly) en ese navegador. Mientras no venza, la pantalla no
// vuelve a pedir la clave. La firma depende de la clave de administrador
// guardada: si se cambia la clave (ej. se pierde el celular), todas las
// cookies dejan de servir.

import crypto from 'node:crypto';

export const COOKIE_RECORDAR = 'pos_ajustes_recordado';
export const DURACION_SEG = 60 * 60 * 24 * 30;

function secreto() {
  return `${process.env.ADMIN_CLAVE || ''}|${process.env.SESION_SECRETO || ''}|ajustes`;
}

function firma(vence, claveGuardada) {
  return crypto.createHmac('sha256', secreto()).update(`${vence}|${claveGuardada}`).digest('base64url');
}

export function crearRecordado(claveGuardada) {
  const vence = Math.floor(Date.now() / 1000) + DURACION_SEG;
  return `${vence}.${firma(vence, claveGuardada)}`;
}

export function recordadoValido(valor, claveGuardada) {
  const [vence, f] = String(valor || '').split('.');
  if (!vence || !f || !(Number(vence) > Date.now() / 1000)) return false;
  const esperada = Buffer.from(firma(vence, claveGuardada));
  const dada = Buffer.from(f);
  return esperada.length === dada.length && crypto.timingSafeEqual(esperada, dada);
}
