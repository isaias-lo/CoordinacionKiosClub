// ¿Le toca al cron de Control Cruce exportar ahora? Puro: recibe la configuración y la hora, y decide.
//
// ── POR QUÉ «DESDE LA HORA» Y NO «A LA HORA» (30/12/2026) ─────────────────────────────────────
//
// Antes se exportaba solo si la hora de Santiago era IGUAL a la configurada (07). Eso servía con el
// cron cada hora. Desde el 16/06/2026 el proyecto está en el plan Hobby de Vercel, que solo permite un
// cron diario (`vercel.json`: 11:00 UTC), y las 11:00 UTC son las 07:00 de Santiago en invierno pero
// las 08:00 en verano. Desde que empezó el horario de verano, el cron llegaba a las 08 y contestaba
// «not time yet» todos los días. Ahora exporta en la primera pasada desde la hora configurada; que no
// exporte dos veces el mismo día lo cuida `ultima_fecha`.

export type Decision =
  | { exportar: true }
  | { exportar: false; motivo: 'disabled' }
  | { exportar: false; motivo: 'not time yet'; horaActual: number; horaConfigurada: number }
  | { exportar: false; motivo: 'already exported today' };

/** La hora configurada («07:00» → 7). Una hora que no se entiende vale 7, la de siempre. */
export function horaDeConfig(hora: string | null | undefined): number {
  const h = Number.parseInt(String(hora ?? '').split(':')[0], 10);
  return Number.isInteger(h) && h >= 0 && h <= 23 ? h : 7;
}

export function cuandoExportar(p: {
  habilitado: boolean;
  /** La de la configuración, «HH:MM» en hora de Santiago. */
  hora: string;
  /** La hora actual en Santiago, 0 a 23. */
  horaActual: number;
  /** El último día exportado, YYYY-MM-DD. */
  ultimaFecha: string | null;
  /** El día que se exportaría: ayer en Santiago, YYYY-MM-DD. */
  ayer: string;
}): Decision {
  if (!p.habilitado) return { exportar: false, motivo: 'disabled' };
  const horaConfigurada = horaDeConfig(p.hora);
  if (p.horaActual < horaConfigurada) {
    return { exportar: false, motivo: 'not time yet', horaActual: p.horaActual, horaConfigurada };
  }
  if (p.ultimaFecha === p.ayer) return { exportar: false, motivo: 'already exported today' };
  return { exportar: true };
}
