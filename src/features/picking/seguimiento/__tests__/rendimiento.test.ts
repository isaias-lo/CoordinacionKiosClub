import { describe, it, expect } from 'vitest';
import { rendimientoPorPicker, type OperacionCruda } from '../rendimiento';

function op(p: Partial<OperacionCruda> = {}): OperacionCruda {
  return {
    userId: 1, userName: 'Pickers 15',
    asignadoEn: '2026-11-03 11:00:00', validadoEn: '2026-11-03 12:00:00',
    units: 100, lines: 10, ...p,
  };
}

describe('rendimientoPorPicker: de dónde sale la duración', () => {
  it('mide desde que se le asignó, no desde la fecha planificada', () => {
    // 11:00 → 12:00 UTC es una hora. El campo planificado no entra en la cuenta.
    const { filas } = rendimientoPorPicker([op()]);
    expect(filas[0].totalMinutes).toBe(60);
    expect(filas[0].avgMinutesPerOp).toBe(60);
  });

  it('una operación sin hora de asignación no se mide, pero SÍ se cuenta y se informa', () => {
    // Antes desaparecía en silencio y además inflaba el divisor del promedio.
    const { filas, sinMedir } = rendimientoPorPicker([
      op(),
      op({ asignadoEn: null }),
    ]);
    expect(filas[0].ops).toBe(2);          // las dos son trabajo de esa persona
    expect(filas[0].opsMedidas).toBe(1);   // solo una tiene duración
    expect(filas[0].avgMinutesPerOp).toBe(60);  // 60 / 1, no 60 / 2
    expect(sinMedir).toBe(1);
  });

  it('Odoo manda `false` cuando el campo está vacío, no null', () => {
    const { filas, sinMedir } = rendimientoPorPicker([op({ asignadoEn: false })]);
    expect(filas[0].opsMedidas).toBe(0);
    expect(filas[0].avgMinutesPerOp).toBe(0);
    expect(sinMedir).toBe(1);
  });

  it('una validación anterior a la asignación no se mide', () => {
    // Dato corrupto o movimiento reasignado: un negativo arruinaría el promedio de todos.
    const { filas, sinMedir } = rendimientoPorPicker([
      op({ asignadoEn: '2026-11-03 14:00:00', validadoEn: '2026-11-03 11:00:00' }),
    ]);
    expect(filas[0].opsMedidas).toBe(0);
    expect(sinMedir).toBe(1);
  });

  it('NO descarta las operaciones largas: una tanda de más de 7 h suma y se informa, solo su tiempo no cuenta', () => {
    // El cálculo viejo tiraba en silencio cada operación de más de 8 h: 126 de 885 en una semana,
    // porque medía pedido por pedido. Desde el 24/12/2026 el tope es de la TANDA (7 h, decisión del
    // coordinador), la operación sigue en los totales y la tanda queda en la lista de «no validadas a
    // tiempo». Lo que no cuenta es su tiempo. Ver `tandasDeTrabajo.ts`.
    const { filas, sinMedir, fueraDeTope } = rendimientoPorPicker([
      op({ asignadoEn: '2026-11-03 08:00:00', validadoEn: '2026-11-03 22:00:00' }),
    ]);
    expect(filas[0].ops).toBe(1);              // sigue siendo trabajo de esa persona
    expect(filas[0].lineCount).toBe(10);
    expect(filas[0].totalMinutes).toBe(0);     // las 14 h abiertas no se cuentan como trabajo
    expect(filas[0].noValidadasATiempo).toBe(1);
    expect(fueraDeTope).toBe(1);
    expect(sinMedir).toBe(0);
  });
});

describe('rendimientoPorPicker: los ritmos se calculan sobre lo medido', () => {
  it('el tiempo por SKU usa las líneas de las operaciones medidas, no de todas', () => {
    // Un ritmo con numerador de un subconjunto y denominador de otro no significa nada.
    const { filas } = rendimientoPorPicker([
      op({ lines: 10, units: 100 }),                      // 60 min, 10 líneas
      op({ lines: 90, units: 900, asignadoEn: null }),     // sin medir
    ]);
    expect(filas[0].lineCount).toBe(100);           // el TOTAL sigue sumando las 100 líneas
    expect(filas[0].units).toBe(1000);              // y las 1000 unidades
    expect(filas[0].avgSecondsPerLine).toBe(360);   // 60 min × 60 / 10 líneas medidas
    expect(filas[0].cph).toBe(100);                 // 100 unidades medidas en 1 h
    expect(filas[0].lph).toBe(10);                  // 10 líneas medidas en 1 h, no 100
  });

  it('los SKU por hora salen exactos, sin el redondeo del tiempo por SKU', () => {
    // 140 líneas en 2 h son 70 por hora. El tiempo por SKU, 51,4 s, se guarda como 51, y sacar
    // el ritmo de ahí daría 3.600 / 51 = 70,6 → 71: un puesto de diferencia en un empate.
    const { filas } = rendimientoPorPicker([op({ lines: 140, units: 1400, validadoEn: '2026-11-03 13:00:00' })]);
    expect(filas[0].avgSecondsPerLine).toBe(51);
    expect(filas[0].lph).toBe(70);
  });

  it('sin ninguna operación medida, los ritmos son 0 y no NaN ni Infinity', () => {
    const { filas } = rendimientoPorPicker([op({ asignadoEn: null })]);
    expect(filas[0].avgMinutesPerOp).toBe(0);
    expect(filas[0].avgSecondsPerLine).toBe(0);
    expect(filas[0].cph).toBe(0);
    expect(filas[0].lph).toBe(0);
  });
});

describe('rendimientoPorPicker: agrupación', () => {
  it('junta por persona y ordena por nombre', () => {
    const { filas } = rendimientoPorPicker([
      op({ userId: 2, userName: 'Pickers 7' }),
      op({ userId: 1, userName: 'Pickers 15' }),
      op({ userId: 1, userName: 'Pickers 15' }),
    ]);
    expect(filas.map(f => f.name)).toEqual(['Pickers 15', 'Pickers 7']);
    expect(filas[0].ops).toBe(2);
    expect(filas[1].ops).toBe(1);
  });

  it('una operación sin responsable no se le cuenta a nadie', () => {
    const { filas, sinResponsable } = rendimientoPorPicker([
      op(),
      op({ userId: 0, userName: '' }),
    ]);
    expect(filas).toHaveLength(1);
    expect(sinResponsable).toBe(1);
  });
});

describe('rendimientoPorPicker: una persona, una fila', () => {
  // En Odoo el responsable es la CUENTA de la pistola. Una persona que usó dos pistolas en el
  // período salía en dos filas con el mismo nombre en pantalla, porque la traducción pasaba
  // recién al dibujar. Dos filas de la misma persona no se comparan con nada.
  const CANON = { 'Pickers 15': 'Cristobal Labra', 'Inventario': 'Cristobal Labra',
                  'Pickers 7': 'Marcelo Vergara' };

  it('junta las dos cuentas de la misma persona en una sola fila', () => {
    const { filas } = rendimientoPorPicker([
      op({ userId: 1, userName: 'Pickers 15', units: 100, lines: 10 }),
      op({ userId: 2, userName: 'Inventario', units: 300, lines: 30 }),
    ], CANON);
    expect(filas).toHaveLength(1);
    expect(filas[0].name).toBe('Cristobal Labra');
    expect(filas[0].ops).toBe(2);
    expect(filas[0].units).toBe(400);
    expect(filas[0].lineCount).toBe(40);
  });

  it('la fila dice de qué cuentas salió', () => {
    const { filas } = rendimientoPorPicker([
      op({ userId: 2, userName: 'Inventario' }),
      op({ userId: 1, userName: 'Pickers 15' }),
    ], CANON);
    expect(filas[0].cuentas).toEqual(['Inventario', 'Pickers 15']);
  });

  it('el ritmo se calcula sobre la suma, no promediando dos promedios', () => {
    // 100 unidades en 60 min y 300 en 60 min. Lo correcto es 400/120 = 200/h.
    // Promediar los dos CPH (100 y 300) daría 200 por casualidad; con tiempos distintos no.
    const { filas } = rendimientoPorPicker([
      op({ userId: 1, userName: 'Pickers 15', units: 100,
           asignadoEn: '2026-11-03 10:00:00', validadoEn: '2026-11-03 11:00:00' }),
      op({ userId: 2, userName: 'Inventario', units: 300,
           asignadoEn: '2026-11-03 11:00:00', validadoEn: '2026-11-03 14:00:00' }),
    ], CANON);
    // 400 unidades en 240 minutos = 100 por hora. El promedio de 100 y 100 sería 100 también,
    // así que se afina: 100 en 1 h y 300 en 3 h → 400/4 h = 100/h.
    expect(filas[0].cph).toBe(100);
    expect(filas[0].totalMinutes).toBe(240);
  });

  it('sin tabla de nombres agrupa por cuenta, como antes', () => {
    const { filas } = rendimientoPorPicker([
      op({ userId: 1, userName: 'Pickers 15' }),
      op({ userId: 2, userName: 'Inventario' }),
    ]);
    expect(filas.map(f => f.name).sort()).toEqual(['Inventario', 'Pickers 15']);
  });

  it('una cuenta que no está en la tabla conserva su nombre crudo', () => {
    // Así se ve cuál falta configurar, en vez de que desaparezca.
    const { filas } = rendimientoPorPicker([op({ userName: 'Pickers 99' })], CANON);
    expect(filas[0].name).toBe('Pickers 99');
  });

  it('dos personas distintas siguen siendo dos filas', () => {
    const { filas } = rendimientoPorPicker([
      op({ userId: 1, userName: 'Pickers 15' }),
      op({ userId: 3, userName: 'Pickers 7' }),
    ], CANON);
    expect(filas.map(f => f.name)).toEqual(['Cristobal Labra', 'Marcelo Vergara']);
  });
});

describe('rendimientoPorPicker: la tanda no se cuenta dos veces', () => {
  it('tres pedidos de la misma tanda son UN lapso de trabajo', () => {
    // El caso real de Odoo: BATCH/54939, tres pedidos asignados y validados juntos. Antes de
    // mirar la tanda esto devolvía 180 minutos por una hora de trabajo.
    const { filas } = rendimientoPorPicker([
      op({ tanda: 'BATCH/54939' }), op({ tanda: 'BATCH/54939' }), op({ tanda: 'BATCH/54939' }),
    ]);
    expect(filas[0].totalMinutes).toBe(60);
    expect(filas[0].tandas).toBe(1);
    expect(filas[0].ops).toBe(3);           // los totales siguen contando los tres pedidos
    expect(filas[0].opsMedidas).toBe(3);
  });

  it('el ritmo se calcula sobre el tiempo real, no sobre el inflado', () => {
    // 3 pedidos × 100 unidades = 300 unidades en 1 hora → 300 u/h. Antes salía 100.
    const { filas } = rendimientoPorPicker([
      op({ tanda: 'BATCH/1' }), op({ tanda: 'BATCH/1' }), op({ tanda: 'BATCH/1' }),
    ]);
    expect(filas[0].cph).toBe(300);
    expect(filas[0].avgMinutesPerOp).toBe(20);        // 60 min / 3 pedidos
    expect(filas[0].avgSecondsPerLine).toBe(120);     // 3600 s / 30 líneas
  });

  it('tandas distintas sí suman', () => {
    const { filas } = rendimientoPorPicker([
      op({ tanda: 'BATCH/1' }),
      op({ tanda: 'BATCH/2', asignadoEn: '2026-11-03 14:00:00', validadoEn: '2026-11-03 15:30:00' }),
    ]);
    expect(filas[0].totalMinutes).toBe(150);
    expect(filas[0].tandas).toBe(2);
  });

  it('sueltos en horarios distintos: cada uno con su duración', () => {
    // Quien trabaja suelto y de corrido sigue dando el mismo número de siempre.
    const { filas } = rendimientoPorPicker([
      op(),                                                                         // 11:00 → 12:00
      op({ asignadoEn: '2026-11-03 13:00:00', validadoEn: '2026-11-03 13:30:00' }),
      op({ asignadoEn: '2026-11-03 15:00:00', validadoEn: '2026-11-03 15:15:00' }),
    ]);
    expect(filas[0].totalMinutes).toBe(105);
    expect(filas[0].tandas).toBe(0);
  });

  it('tres sueltos en la MISMA hora son una hora, no tres', () => {
    // Este test decía antes que daban 180 minutos, con el argumento de que «los pedidos sueltos
    // no tienen nada que des-duplicar». Es falso con estos datos: son tres pedidos ocupando el
    // mismo 11:00 → 12:00. Lo que no hay que des-duplicar es una tanda; el solape en el reloj
    // existe igual, con tanda o sin ella. Ver `tandasDeTrabajo.ts`.
    const { filas } = rendimientoPorPicker([op(), op(), op()]);
    expect(filas[0].totalMinutes).toBe(60);
    expect(filas[0].totalMinutesSumados).toBe(180);   // lo que daba antes, publicado para comparar
    expect(filas[0].tandasSolapadas).toBe(2);
    expect(filas[0].tandas).toBe(0);
    expect(filas[0].ops).toBe(3);                    // los totales cuentan los tres igual
  });

  it('la cuenta compartida es el caso extremo y queda acotado', () => {
    // «Mario Patiño»: dos personas en un usuario. Diez pedidos de la misma tanda daban 10 veces
    // el tiempo; ahora dan el lapso de la tanda y nada más.
    const diez = Array.from({ length: 10 }, () => op({ userName: 'Mario Patiño', tanda: 'BATCH/C' }));
    const { filas } = rendimientoPorPicker(diez);
    expect(filas[0].totalMinutes).toBe(60);
    expect(filas[0].ops).toBe(10);
  });

  it('dos pickers con la misma tanda no se mezclan', () => {
    // La tanda es de Odoo y en teoría es de una sola persona, pero si dos cuentas comparten una
    // el tiempo tiene que medirse por persona y no una sola vez para las dos.
    const { filas } = rendimientoPorPicker([
      op({ userId: 1, userName: 'Pickers 15', tanda: 'BATCH/X' }),
      op({ userId: 2, userName: 'Pickers 7',  tanda: 'BATCH/X' }),
    ]);
    expect(filas).toHaveLength(2);
    for (const f of filas) expect(f.totalMinutes).toBe(60);
  });
});

describe('rendimientoPorPicker: el nombre no lo deciden las mayúsculas', () => {
  it('Odoo manda «Control Interno» y la tabla dice «control interno»', () => {
    // Medido el 17/11/2026: es la única de las 30 cuentas con trabajo que no calzaba. En octubre
    // esa cuenta hizo 54 tandas y 139,1 h. Ver `nombreDeCuenta.ts`.
    const { filas } = rendimientoPorPicker(
      [op({ userId: 9, userName: 'Control Interno' })],
      { 'control interno': 'Francisca Farias' },
    );
    expect(filas).toHaveLength(1);
    expect(filas[0].name).toBe('Francisca Farias');
    expect(filas[0].cuentas).toEqual(['Control Interno']);   // la cuenta se guarda como vino
  });

  it('las dos grafías de la misma cuenta caen en UNA fila, no en dos', () => {
    // Es lo que de verdad importa: el nombre es la clave con la que se agrupa. Partido en dos
    // filas, el ritmo de la persona no está en ninguna de las dos.
    const { filas } = rendimientoPorPicker([
      op({ userId: 9, userName: 'Control Interno',  units: 100 }),
      op({ userId: 9, userName: 'control interno',  units: 300,
           asignadoEn: '2026-11-03 15:00:00', validadoEn: '2026-11-03 16:00:00' }),
    ], { 'control interno': 'Francisca Farias' });
    expect(filas).toHaveLength(1);
    expect(filas[0].ops).toBe(2);
    expect(filas[0].units).toBe(400);
    expect(filas[0].cuentas).toEqual(['Control Interno', 'control interno']);
  });

  it('sin nombre configurado la fila se llama como la cuenta, con su grafía de Odoo', () => {
    const { filas } = rendimientoPorPicker(
      [op({ userId: 7, userName: 'Mario Patiño' })], { 'control interno': 'Francisca Farias' });
    expect(filas[0].name).toBe('Mario Patiño');
  });
});

describe('rendimientoPorPicker: la persona del registro de olas', () => {
  it('la persona atribuida gana al dueño actual de la cuenta', () => {
    // Pickers 1 pasó a Marjorie Arriagada el 30/11; el registro dice que en noviembre era Maria Camila.
    const { filas } = rendimientoPorPicker(
      [op({ userName: 'Pickers 1', persona: 'Maria Camila Gonzalez', via: 'registro' })],
      { 'Pickers 1': 'Marjorie Arriagada' },
    );
    expect(filas.map(f => f.name)).toEqual(['Maria Camila Gonzalez']);
    expect(filas[0].atribucion).toEqual({ registro: 1 });
  });

  it('repartido: cada persona se lleva la mitad del trabajo y el reloj completo', () => {
    // Congelados: Joe y Haisemberg trabajan en paralelo todo el día con la misma cuenta.
    const base = { userName: 'Mario Patiño', tanda: 'BATCH/DT/1', units: 100, lines: 10 };
    const { filas } = rendimientoPorPicker([
      op({ ...base, persona: 'Joe Idrovo', peso: 0.5, via: 'repartido' }),
      op({ ...base, persona: 'Haisemberg Garmendia', peso: 0.5, via: 'repartido' }),
    ]);
    for (const f of filas) {
      expect(f.ops).toBe(0.5);
      expect(f.units).toBe(50);
      expect(f.lineCount).toBe(5);
      expect(f.totalMinutes).toBe(60);   // el lapso completo, no la mitad
      expect(f.atribucion).toEqual({ repartido: 0.5 });
    }
  });

  it('un movimiento repartido sin hora de asignación es UNA operación sin medir', () => {
    const base = { userName: 'Mario Patiño', asignadoEn: null };
    const { sinMedir } = rendimientoPorPicker([
      op({ ...base, persona: 'Joe Idrovo', peso: 0.5 }),
      op({ ...base, persona: 'Haisemberg Garmendia', peso: 0.5 }),
    ]);
    expect(sinMedir).toBe(1);
  });
});

describe('rendimientoPorPicker: las unidades como la hoja del bono', () => {
  it('sin `conPacks` la fila queda como antes: no trae unidades de la hoja', () => {
    // Un cero ahí parecería un dato. Si no se pidieron, los campos no existen.
    const { filas } = rendimientoPorPicker([op()]);
    expect('unidadesHoja' in filas[0]).toBe(false);
    expect('cphHoja' in filas[0]).toBe(false);
  });

  it('suma las unidades de la hoja y las de todos los packs', () => {
    const { filas } = rendimientoPorPicker([
      op({ unitsHoja: 10, unitsTodosLosPacks: 8 }),
      op({ unitsHoja: 5, unitsTodosLosPacks: 5, asignadoEn: '2026-11-03 13:00:00', validadoEn: '2026-11-03 14:00:00' }),
    ]);
    expect(filas[0].unidadesHoja).toBe(15);
    expect(filas[0].unidadesTodosLosPacks).toBe(13);
  });

  it('el ritmo de la hoja usa solo lo medido, como el `cph`', () => {
    // Una hora medida con 30 unidades; la otra operación no tiene hora de asignación.
    const { filas } = rendimientoPorPicker([
      op({ unitsHoja: 30 }),
      op({ unitsHoja: 100, asignadoEn: null }),
    ]);
    expect(filas[0].unidadesHoja).toBe(130);
    expect(filas[0].cphHoja).toBe(30);
  });

  it('repartido: cada persona se lleva su parte de las unidades de la hoja', () => {
    const { filas } = rendimientoPorPicker([
      op({ unitsHoja: 40, unitsTodosLosPacks: 20, persona: 'Ana', peso: 0.5 }),
      op({ unitsHoja: 40, unitsTodosLosPacks: 20, persona: 'Beto', peso: 0.5 }),
    ]);
    expect(filas.map(f => [f.name, f.unidadesHoja, f.unidadesTodosLosPacks])).toEqual([
      ['Ana', 20, 10], ['Beto', 20, 10],
    ]);
  });
});

describe('rendimientoPorPicker: la marca de apoyo', () => {
  it('la fila dice APOYO cuando lo anotado era un apoyo de otra área', () => {
    const { filas } = rendimientoPorPicker([op({ persona: 'Geraldine Guerra', apoyo: true })]);
    expect(filas[0].apoyo).toBe(true);
  });

  it('sin apoyo, la fila no trae la marca', () => {
    const { filas } = rendimientoPorPicker([op()]);
    expect('apoyo' in filas[0]).toBe(false);
  });
});

describe('rendimientoPorPicker: una tanda abierta más de 7 h (24/12/2026)', () => {
  // Una tanda normal de 2 h con 100 SKU, y otra que quedó abierta de noche (19,6 h) con 8 SKU.
  const normal = op({ tanda: 'BATCH/A', asignadoEn: '2026-12-14 12:00:00', validadoEn: '2026-12-14 14:00:00', lines: 100, units: 1000 });
  const olvidada = op({ tanda: 'BATCH/B', asignadoEn: '2026-12-14 16:42:00', validadoEn: '2026-12-15 12:21:00', lines: 8, units: 40 });

  it('sus SKU y unidades suman en los totales', () => {
    const { filas } = rendimientoPorPicker([normal, olvidada]);
    expect(filas[0].lineCount).toBe(108);
    expect(filas[0].units).toBe(1040);
    expect(filas[0].ops).toBe(2);
  });

  it('su tiempo NO entra al reloj ni al SKU por hora', () => {
    const { filas } = rendimientoPorPicker([normal, olvidada]);
    expect(filas[0].totalMinutes).toBe(120);
    expect(filas[0].lph).toBe(50);              // 100 SKU en 2 h, sin los 8 de la tanda olvidada
    expect(filas[0].cph).toBe(500);
    expect(filas[0].opsMedidas).toBe(1);
  });

  it('la fila dice cuántas tandas no validó a tiempo, y el total se informa', () => {
    const { filas, fueraDeTope, sinMedir } = rendimientoPorPicker([normal, olvidada]);
    expect(filas[0].noValidadasATiempo).toBe(1);
    expect(fueraDeTope).toBe(1);
    expect(sinMedir).toBe(0);                    // no es «sin medir»: tenía sus dos horas
  });

  it('sin tandas largas la fila queda como antes, sin el campo', () => {
    const { filas, fueraDeTope } = rendimientoPorPicker([normal]);
    expect(filas[0].noValidadasATiempo).toBeUndefined();
    expect(fueraDeTope).toBe(0);
  });
});

// El 17/12/2026 una persona salió en dos filas porque en la hoja de olas estaba escrita en minúsculas.
describe('rendimientoPorPicker: la misma persona escrita de dos formas', () => {
  const escritas = ['Ana Núñez', 'ana nunez', 'Ana Núñez (Apoyo)'];

  it('es una sola fila, con la suma', () => {
    const r = rendimientoPorPicker(escritas.map(persona => op({ persona, units: 10 })));
    expect(r.filas).toHaveLength(1);
    expect(r.filas[0]).toMatchObject({ ops: 3, units: 30 });
  });

  it('se muestra como está en Ajustes, aunque la otra forma traiga más trabajo', () => {
    const r = rendimientoPorPicker(
      [op({ persona: 'ana nunez' }), op({ persona: 'ana nunez' }), op({ persona: 'Ana Núñez' })], { 'Pickers 99': 'Ana Núñez' });
    expect(r.filas.map(f => f.name)).toEqual(['Ana Núñez']);
  });
});
