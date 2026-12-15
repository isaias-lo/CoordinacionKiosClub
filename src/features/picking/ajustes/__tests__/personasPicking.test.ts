import { describe, it, expect } from 'vitest';
import {
  candidatasParaCuenta, claveDeNombre, claveSinMarcas, debeRecargar, elegibles, esDuenoDe, filtrarPersonas,
  nombreEnEtiqueta, nombreLimpio, opcionesDeCuenta, personaDeEtiqueta, personasDeCuenta,
  personasParecidas, ultimoUsoDe, validarPersonaNueva,
  type PersonaPicking, type VinculoCuenta,
} from '../personasPicking';

// Dueños reales de `picker_canonical_names` (02/12/2026) y los apoyos de las etiquetas del 01/12.
const duenos = {
  'Isaac Henriquez': 'Matias Pereira', 'Pickers 4': 'Simon Sabathier', 'Pickers 11': 'Diego Farr',
  'Laura Roiatti Finato': 'Diego Echeverria', 'Movimiento interno': 'Josue Suazo',
  'Supervisor Web': 'Francisca Marivil', 'Mario Patiño': '', 'control interno': '',
};
const persona = (id: number, nombre: string, p: Partial<PersonaPicking> = {}): PersonaPicking =>
  ({ id, nombre, clave: claveDeNombre(nombre), apoyo: true, area: null, activo: true, ...p });
const personas = [
  persona(1, 'Manuel Castillo'), persona(2, 'Joshua Ortiz'), persona(3, 'Benjamín Leiva'),
  persona(4, 'Johan Cáceres', { area: 'Etiquetado' }),
];
const lista = elegibles(duenos, personas);

describe('claveDeNombre y claveSinMarcas', () => {
  it('compara sin tildes, mayúsculas ni espacios de más', () => {
    expect(claveDeNombre('  Simón   Sabathier ')).toBe('simon sabathier');
    expect(claveDeNombre('Benjamín Leiva')).toBe(claveDeNombre('BENJAMIN LEIVA'));
  });

  it('las tres grafías de Manuel Castillo del 01/12 son la misma clave', () => {
    for (const t of ['MANUEL CASTILLO (APOYO)', 'MANUEL CASTILLO APOYO)', 'MANUEL CASTILLO']) {
      expect(claveSinMarcas(t)).toBe('manuel castillo');
    }
  });

  it('saca también el área escrita a mano: «JOHAN APOYO ETIQUETADO» → «johan»', () => {
    expect(claveSinMarcas('JOHAN APOYO ETIQUETADO')).toBe('johan');
  });
});

describe('nombreLimpio y nombreEnEtiqueta', () => {
  it('lo escrito en mayúsculas vuelve con mayúscula inicial y sin la marca', () => {
    expect(nombreLimpio('MANUEL CASTILLO (APOYO)')).toBe('Manuel Castillo');
  });

  it('lo escrito con mayúsculas y minúsculas se respeta tal cual', () => {
    expect(nombreLimpio('  Johan   Cáceres ')).toBe('Johan Cáceres');
  });

  it('la marca «(Apoyo)» la pone el sistema, no se escribe', () => {
    expect(nombreEnEtiqueta({ nombre: 'Manuel Castillo', apoyo: true })).toBe('Manuel Castillo (Apoyo)');
    expect(nombreEnEtiqueta({ nombre: 'Matias Pereira', apoyo: false })).toBe('Matias Pereira');
  });
});

describe('elegibles', () => {
  it('junta dueños y apoyos, sin las pistolas sin nombre, por orden alfabético', () => {
    expect(lista.map(e => e.nombre)).toEqual([
      'Benjamín Leiva', 'Diego Echeverria', 'Diego Farr', 'Francisca Marivil', 'Johan Cáceres',
      'Joshua Ortiz', 'Josue Suazo', 'Manuel Castillo', 'Matias Pereira', 'Simon Sabathier',
    ]);
  });

  it('un dueño sabe de qué cuenta es; un apoyo no tiene cuenta', () => {
    expect(lista.find(e => e.nombre === 'Matias Pereira')?.duenoDe).toEqual(['isaac henriquez']);
    expect(lista.find(e => e.nombre === 'Johan Cáceres')).toMatchObject({ duenoDe: [], apoyo: true, area: 'Etiquetado', id: 4 });
  });

  it('una persona dada de baja no se puede elegir', () => {
    const sin = elegibles(duenos, [persona(1, 'Manuel Castillo', { activo: false })]);
    expect(sin.some(e => e.nombre === 'Manuel Castillo')).toBe(false);
  });

  it('una persona dueña de dos cuentas sale una sola vez', () => {
    const dos = elegibles({ 'Pickers 3': 'Jhon Negrete', 'Pickers 30': 'Jhon Negrete' }, []);
    expect(dos).toHaveLength(1);
    expect(dos[0].duenoDe).toEqual(['pickers 3', 'pickers 30']);
  });
});

describe('personasParecidas', () => {
  it('lo escrito a mano encuentra a la persona igual', () => {
    expect(personasParecidas('manuel castillo apoyo)', lista).igual?.nombre).toBe('Manuel Castillo');
  });

  it('un nombre solo encuentra a quien lo contiene: «Johan» → Johan Cáceres', () => {
    const r = personasParecidas('JOHAN APOYO ETIQUETADO', lista);
    expect(r.igual).toBeNull();
    expect(r.parecidas.map(e => e.nombre)).toEqual(['Johan Cáceres']);
  });

  it('con dos posibles no elige: «Diego» trae a los dos Diegos', () => {
    expect(personasParecidas('Diego', lista).parecidas.map(e => e.nombre)).toEqual(['Diego Echeverria', 'Diego Farr']);
  });

  it('alguien nuevo no se parece a nadie', () => {
    expect(personasParecidas('Constanza Huinca', lista)).toEqual({ igual: null, parecidas: [] });
  });
});

describe('validarPersonaNueva', () => {
  it('no deja agregar a alguien que ya está, y dice quién es', () => {
    const r = validarPersonaNueva('MANUEL CASTILLO APOYO)', lista);
    expect(r).toMatchObject({ ok: false, motivo: 'Ya está en la lista: Manuel Castillo.' });
  });

  it('tampoco a un dueño de cuenta con otra grafía', () => {
    expect(validarPersonaNueva('matías pereira', lista).ok).toBe(false);
  });

  it('pide nombre y apellido', () => {
    expect(validarPersonaNueva('  (apoyo) ', lista)).toMatchObject({ ok: false, motivo: 'Escribe el nombre y el apellido.' });
  });

  it('deja agregar a alguien nuevo, con el nombre limpio y su clave', () => {
    expect(validarPersonaNueva('CONSTANZA HUINCA', lista)).toEqual(
      { ok: true, nombre: 'Constanza Huinca', clave: 'constanza huinca', parecidas: [] });
  });

  it('con parecidas deja agregar, pero las devuelve para mostrarlas antes', () => {
    const r = validarPersonaNueva('Diego Rojas', lista);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.parecidas).toEqual([]);
    const s = validarPersonaNueva('Johan', lista);
    expect(s.ok && s.parecidas.map(e => e.nombre)).toEqual(['Johan Cáceres']);
  });
});

describe('personasDeCuenta y candidatasParaCuenta', () => {
  const vinculos: VinculoCuenta[] = [
    { cuenta: 'isaac henriquez', persona: 'manuel castillo', origen: 'manual', ultimoUso: '2026-12-01' },
    { cuenta: 'isaac henriquez', persona: 'joshua ortiz', origen: 'aprendido', ultimoUso: '2026-11-28' },
    { cuenta: 'control interno', persona: 'manuel castillo', origen: 'manual', ultimoUso: null },
    { cuenta: 'supervisor web', persona: 'josue suazo', origen: 'manual', ultimoUso: null },
  ];

  it('los chips de una cuenta, aunque Odoo la escriba con otras mayúsculas', () => {
    expect(personasDeCuenta('Isaac Henriquez', vinculos, lista).map(p => [p.nombre, p.origen]))
      .toEqual([['Joshua Ortiz', 'aprendido'], ['Manuel Castillo', 'manual']]);
    expect(personasDeCuenta('Control Interno', vinculos, lista).map(p => p.nombre)).toEqual(['Manuel Castillo']);
  });

  it('el dueño de otra cuenta también puede usar esta: Josue Suazo en Supervisor Web', () => {
    expect(personasDeCuenta('Supervisor Web', vinculos, lista).map(p => p.nombre)).toEqual(['Josue Suazo']);
  });

  it('el dueño de la cuenta no sale como «también la usa»', () => {
    const conDueno = [...vinculos, { cuenta: 'isaac henriquez', persona: 'matias pereira', origen: 'manual' as const, ultimoUso: null }];
    expect(personasDeCuenta('Isaac Henriquez', conDueno, lista).map(p => p.nombre)).not.toContain('Matias Pereira');
  });

  it('una clave sin persona se muestra igual, para poder quitarla', () => {
    const huerfano: VinculoCuenta[] = [{ cuenta: 'pickers 4', persona: 'fernanda mardones', origen: 'manual', ultimoUso: null }];
    expect(personasDeCuenta('Pickers 4', huerfano, lista).map(p => p.nombre)).toEqual(['Fernanda Mardones']);
  });

  it('«+ Persona» ofrece a todos menos el dueño y quienes ya la usan', () => {
    const c = candidatasParaCuenta('Isaac Henriquez', vinculos, lista).map(e => e.nombre);
    expect(c).not.toContain('Matias Pereira');
    expect(c).not.toContain('Manuel Castillo');
    expect(c).not.toContain('Joshua Ortiz');
    expect(c).toContain('Johan Cáceres');
    expect(c).toContain('Simon Sabathier');
  });

  it('el último día de un apoyo es el más reciente de sus cuentas', () => {
    expect(ultimoUsoDe('manuel castillo', vinculos)).toBe('2026-12-01');
    expect(ultimoUsoDe('benjamin leiva', vinculos)).toBeNull();
  });
});

describe('el selector: personaDeEtiqueta', () => {
  it('lo que eligió el selector y lo escrito a mano antes son la misma persona', () => {
    expect(personaDeEtiqueta('Manuel Castillo (Apoyo)', lista)?.nombre).toBe('Manuel Castillo');
    expect(personaDeEtiqueta('MANUEL CASTILLO APOYO)', lista)?.nombre).toBe('Manuel Castillo');
  });

  it('un dueño se reconoce por su nombre de etiqueta', () => {
    expect(personaDeEtiqueta('Matias Pereira', lista)?.duenoDe).toEqual(['isaac henriquez']);
  });

  it('dos personas escritas juntas no son nadie de la lista: se muestra tal cual', () => {
    expect(personaDeEtiqueta('Marjorie Arriagada y Steven', lista)).toBeNull();
    expect(personaDeEtiqueta('', lista)).toBeNull();
  });
});

describe('el selector: opcionesDeCuenta y esDuenoDe', () => {
  const vinculos: VinculoCuenta[] = [
    { cuenta: 'isaac henriquez', persona: 'joshua ortiz', origen: 'aprendido', ultimoUso: '2026-11-28' },
    { cuenta: 'isaac henriquez', persona: 'manuel castillo', origen: 'manual', ultimoUso: '2026-12-01' },
    { cuenta: 'isaac henriquez', persona: 'benjamin leiva', origen: 'manual', ultimoUso: null },
  ];

  it('primero el dueño; después quienes la usan, el más reciente arriba', () => {
    const o = opcionesDeCuenta('Isaac Henriquez', vinculos, lista);
    expect(o.dueno?.nombre).toBe('Matias Pereira');
    expect(o.usan.map(p => p.nombre)).toEqual(['Manuel Castillo', 'Joshua Ortiz', 'Benjamín Leiva']);
  });

  it('una cuenta compartida sin dueño, como Mario Patiño, no tiene dueño que ofrecer', () => {
    expect(opcionesDeCuenta('Mario Patiño', [], lista).dueno).toBeNull();
  });

  it('elegir al dueño no enseña nada; elegir a un apoyo, sí', () => {
    expect(esDuenoDe('Isaac Henriquez', 'matias pereira', lista)).toBe(true);
    expect(esDuenoDe('Isaac Henriquez', 'manuel castillo', lista)).toBe(false);
    expect(esDuenoDe('Pickers 4', 'matias pereira', lista)).toBe(false);
  });
});

describe('el selector: filtrarPersonas', () => {
  it('cada palabra es el comienzo de una palabra del nombre, sin tildes', () => {
    expect(filtrarPersonas('man cas', lista).map(e => e.nombre)).toEqual(['Manuel Castillo']);
    expect(filtrarPersonas('benjamin', lista).map(e => e.nombre)).toEqual(['Benjamín Leiva']);
  });

  it('una parte del medio no cuenta: «tillo» no es Castillo', () => {
    expect(filtrarPersonas('tillo', lista)).toEqual([]);
  });

  it('sin texto, devuelve todos', () => {
    expect(filtrarPersonas('  ', lista)).toHaveLength(lista.length);
  });
});

describe('debeRecargar', () => {
  it('al volver a la pestaña, recarga si pasaron 15 segundos desde el último pedido', () => {
    expect(debeRecargar(0, 15_000)).toBe(true);
    expect(debeRecargar(0, 60_000)).toBe(true);
  });

  it('no recarga dos veces seguidas: focus y visibilitychange llegan juntos', () => {
    expect(debeRecargar(10_000, 10_050)).toBe(false);
    expect(debeRecargar(10_000, 24_999)).toBe(false);
  });

  it('el mínimo se puede cambiar', () => {
    expect(debeRecargar(0, 5_000, 5_000)).toBe(true);
    expect(debeRecargar(0, 4_999, 5_000)).toBe(false);
  });
});
