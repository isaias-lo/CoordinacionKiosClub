// Ayudas del navegador que comparten los formularios de Mantención. No son puras (usan `crypto` y
// `FileReader`), por eso no van en `utils/`.

/** Un id para la idempotencia (`clientOpId`). Sin `crypto.randomUUID` (navegadores viejos), uno al azar. */
export function nuevoId(): string {
  try { return crypto.randomUUID(); }
  catch { return `op-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}

/** Una foto ya comprimida, como data URL: así viaja dentro del POST (ver `utils/fotos.ts`). */
export function aDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error('No se pudo leer la foto'));
    r.readAsDataURL(file);
  });
}
