// Teléfonos para el botón «Llamar»: de lo que hay en la base a un `tel:` que funcione. Módulo puro.
//
// En `tiendas` conviven dos formas (medido el 26/12/2026 en las 70 activas): `tel_encargado` viene
// como «56971234567» (56 de 70 lo tienen) y `tel_supervisor` como «+56 9 7123 4567» (54 de 70). Un
// `tel:` con espacios o sin el «+» no marca igual en todos los celulares, así que se normaliza a
// «+56» y 9 dígitos. Lo que no calza con un número chileno no se ofrece: mejor no mostrar el botón
// que mostrar uno que llama a cualquier parte.

/** «+56971234567», o null si no es un número chileno que se pueda marcar. */
export function telefonoParaLlamar(crudo: string | null | undefined): string | null {
  if (typeof crudo !== 'string') return null;
  const digitos = crudo.replace(/\D/g, '');
  if (/^56\d{9}$/.test(digitos)) return `+${digitos}`;
  if (/^\d{9}$/.test(digitos)) return `+56${digitos}`;
  return null;
}

/** El de la tienda: primero el encargado (está en el local), si no, el supervisor. */
export function telefonoDeTienda(telEncargado: string | null | undefined, telSupervisor: string | null | undefined): string | null {
  return telefonoParaLlamar(telEncargado) ?? telefonoParaLlamar(telSupervisor);
}

/** «+56 9 7123 4567» para mostrar; lo que no se puede normalizar vuelve tal cual. */
export function telefonoLegible(tel: string): string {
  const n = telefonoParaLlamar(tel);
  if (!n) return tel;
  const d = n.slice(3);
  return `+56 ${d[0]} ${d.slice(1, 5)} ${d.slice(5)}`;
}

/**
 * Lo que escribe Jesús en Ajustes › Equipo. Vacío = sin teléfono (el botón «☎ Jesús» no aparece);
 * cualquier otra cosa tiene que ser un número chileno, y se guarda ya normalizado.
 */
export function leerTelefonoMantencion(entrada: unknown): { ok: true; telefono: string | null } | { ok: false } {
  if (entrada === null || entrada === undefined) return { ok: true, telefono: null };
  if (typeof entrada !== 'string' || entrada.length > 30) return { ok: false };
  if (!entrada.trim()) return { ok: true, telefono: null };
  const telefono = telefonoParaLlamar(entrada);
  return telefono ? { ok: true, telefono } : { ok: false };
}
