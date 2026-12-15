import { describe, it, expect } from 'vitest';
import { isPathAllowed, SYSTEM_ROLE_PATHS, SYSTEM_ROLE_HOME, ALL_MODULE_PATHS, cleanAllowedPaths, paginaInicial, puedeAbrir } from '../routes';

describe('isPathAllowed — la regla de acceso que usa el middleware', () => {
  it('el comodín abre todo', () => {
    expect(isPathAllowed(['*'], '/despacho/santiago')).toBe(true);
  });

  it('un permiso registrado NO se regala por prefijo', () => {
    // Es deliberado: tener el Enrutador no da Bodega RM/Costa. Por eso la pestaña necesitaba su
    // propio filtro (ver `tabsPermitidos`).
    expect(isPathAllowed(['/despacho'], '/despacho/santiago')).toBe(false);
    expect(isPathAllowed(['/despacho/congelados'], '/despacho/congelados/santiago')).toBe(false);
  });

  it('una sub-ruta NO registrada sí se hereda', () => {
    expect(isPathAllowed(['/despacho/santiago'], '/despacho/santiago/rutas')).toBe(true);
  });

  it('sin permisos no entra a ninguna parte', () => {
    expect(isPathAllowed([], '/despacho')).toBe(false);
  });
});

// El respaldo de los roles de sistema solo se usa cuando el token no trae `allowed_paths`. Se
// desincroniza de la tabla `roles` sin que nada falle, así que estos tests fijan lo que ya se
// verificó contra la base el 24/09 — si alguien lo cambia sin querer, salta acá.
describe('SYSTEM_ROLE_PATHS — respaldo coherente con lo verificado en la base', () => {
  it('el auditor va a /historial, no a /registros', () => {
    expect(SYSTEM_ROLE_PATHS['auditor']).toContain('/historial');
    expect(SYSTEM_ROLE_PATHS['auditor']).not.toContain('/registros');
  });

  it('el supervisor de Picking llega a Bodega, incluido RM/Costa', () => {
    const p = SYSTEM_ROLE_PATHS['supervisor-picking'];
    for (const r of ['/picking', '/despacho/regiones', '/despacho/santiago', '/despacho/congelados']) {
      expect(p).toContain(r);
    }
  });

  it('el conductor NO lleva /tiendas: se quitó a propósito en la Fase 5', () => {
    // La tabla `roles` todavía lo tiene; acá el código es el correcto y no hay que "sincronizarlo".
    expect(SYSTEM_ROLE_PATHS['conductor']).not.toContain('/tiendas');
  });

  it('cada rol de sistema tiene página inicial, y es una que puede abrir', () => {
    for (const [rol, paths] of Object.entries(SYSTEM_ROLE_PATHS)) {
      const home = SYSTEM_ROLE_HOME[rol];
      expect(home, `${rol} sin home`).toBeTruthy();
      expect(isPathAllowed(paths, home), `${rol}: su home ${home} no está permitido`).toBe(true);
    }
  });

  it('ninguna ruta del respaldo quedó fuera de las válidas', () => {
    // Un path que `cleanAllowedPaths` descarta es una ruta que ya no existe: si aparece acá, el
    // respaldo apunta a una pantalla borrada.
    for (const [rol, paths] of Object.entries(SYSTEM_ROLE_PATHS)) {
      if (paths.includes('*')) continue;
      expect(cleanAllowedPaths(paths), `${rol} tiene rutas inexistentes`).toEqual(paths);
    }
  });

  it('todas las rutas del sidebar son asignables', () => {
    expect(cleanAllowedPaths(ALL_MODULE_PATHS)).toEqual(ALL_MODULE_PATHS);
  });
});

describe('paginaInicial — nunca mandar a una página que el rol no puede abrir', () => {
  it('el bucle de redirección que había: home `/` fuera de los permisos', () => {
    // Era el caso real de `despachador`: `/` es su home, pero `cleanAllowedPaths` la borraba al
    // guardar el rol, y `roleHome` la devolvía igual → redirección infinita.
    const sinLaRaiz = ['/perfil', '/panel-choferes', '/despacho'];
    const destino = paginaInicial('despachador', sinLaRaiz, '/');
    expect(destino).not.toBe('/');
    expect(isPathAllowed(sinLaRaiz, destino)).toBe(true);
  });

  it('si la home del token sirve, se usa esa', () => {
    expect(paginaInicial('supervisor-picking', ['/picking', '/perfil'], '/picking')).toBe('/picking');
  });

  it('si la del token no sirve, cae a la del rol', () => {
    expect(paginaInicial('supervisor-picking', ['/picking', '/perfil'], '/auditoria')).toBe('/picking');
  });

  it('manda a Perfil como ÚLTIMO recurso, no como primero', () => {
    expect(paginaInicial('rol-raro', ['/perfil', '/incidencias'], undefined)).toBe('/incidencias');
    expect(paginaInicial('rol-raro', ['/perfil'], undefined)).toBe('/perfil');
    expect(paginaInicial('rol-raro', [], undefined)).toBe('/perfil');
  });

  it('con el token sin rutas usa el respaldo del rol', () => {
    expect(paginaInicial('auditor', undefined, undefined)).toBe('/auditoria');
  });

  it('para TODO rol de sistema devuelve algo abrible (con y sin token)', () => {
    for (const [rol, paths] of Object.entries(SYSTEM_ROLE_PATHS)) {
      for (const metaPaths of [undefined, paths]) {
        const destino = paginaInicial(rol, metaPaths, SYSTEM_ROLE_HOME[rol]);
        expect(isPathAllowed(paths, destino), `${rol} → ${destino} no es abrible`).toBe(true);
      }
    }
  });
});

describe('rutas vivas que cleanAllowedPaths ya no borra', () => {
  it('`/` y Control de Flota sobreviven a un guardado del rol', () => {
    // Las dos páginas EXISTEN (src/app/page.tsx, src/app/despacho/control-flota/page.tsx) y
    // faltaban en las rutas válidas: al guardar el rol desde el panel se caían sin aviso.
    const paths = ['/', '/despacho/control-flota', '/perfil'];
    expect(cleanAllowedPaths(paths)).toEqual(paths);
  });

  it('una ruta que de verdad ya no existe sigue cayéndose', () => {
    // `/recepcion-tienda` se eliminó junto con su rol; que se limpie es lo correcto.
    expect(cleanAllowedPaths(['/perfil', '/recepcion-tienda'])).toEqual(['/perfil']);
  });
});

describe('puedeAbrir — la página de inicio siempre se puede abrir', () => {
  it('el bucle /perfil → /perfil con un token sin rutas', () => {
    // `allowed_paths: []` no cae al respaldo del rol (`[] ?? x` es `[]`), así que paginaInicial
    // devuelve `/perfil`. Si el middleware no dejara abrir Perfil, redirigiría ahí para siempre.
    const destino = paginaInicial('asistente-despacho', [], undefined);
    expect(puedeAbrir('asistente-despacho', destino, [])).toBe(true);
  });

  it('para cualquier combinación de rol y rutas, el destino es abrible', () => {
    const casos: (string[] | undefined)[] = [undefined, [], ['/perfil'], ['/despacho/regiones'], ['/'], ['/no-existe']];
    for (const rol of [...Object.keys(SYSTEM_ROLE_PATHS), 'rol-raro']) {
      for (const metaPaths of casos) {
        for (const metaHome of [undefined, '/', '/despacho', '/auditoria']) {
          const destino = paginaInicial(rol, metaPaths, metaHome);
          expect(puedeAbrir(rol, destino, metaPaths), `${rol} ${JSON.stringify(metaPaths)} → ${destino}`).toBe(true);
        }
      }
    }
  });

  it('Perfil no abre nada más', () => {
    expect(puedeAbrir('asistente-despacho', '/admin/usuarios', [])).toBe(false);
  });
});

describe('Mantención — el supervisor de tienda tiene una sola página', () => {
  const supervisor = ['/mantencion/tienda', '/perfil'];

  it('abre su lista y la subpágina para crear una solicitud', () => {
    expect(isPathAllowed(supervisor, '/mantencion/tienda')).toBe(true);
    expect(isPathAllowed(supervisor, '/mantencion/tienda/nueva')).toBe(true);
  });

  it('no abre nada más de la app', () => {
    expect(isPathAllowed(supervisor, '/mantencion')).toBe(false);
    expect(isPathAllowed(supervisor, '/despacho')).toBe(false);
    expect(isPathAllowed(supervisor, '/admin/usuarios')).toBe(false);
  });

  it('su inicio es su lista, sin bucles', () => {
    expect(paginaInicial('supervisor-tienda', supervisor, '/mantencion/tienda')).toBe('/mantencion/tienda');
  });

  it('la ruta queda registrada para el panel de permisos', () => {
    expect(ALL_MODULE_PATHS).toContain('/mantencion/tienda');
    expect(cleanAllowedPaths(supervisor)).toEqual(supervisor);
  });
});

describe('Mantención — el técnico tiene una sola página (Fase 2)', () => {
  const tecnico = ['/mantencion/tecnico', '/perfil'];

  it('abre su ruta y nada más de Mantención', () => {
    expect(isPathAllowed(tecnico, '/mantencion/tecnico')).toBe(true);
    expect(isPathAllowed(tecnico, '/mantencion')).toBe(false);
    expect(isPathAllowed(tecnico, '/mantencion/tienda')).toBe(false);
  });

  it('el supervisor no abre la del técnico por prefijo', () => {
    expect(isPathAllowed(['/mantencion/tienda', '/perfil'], '/mantencion/tecnico')).toBe(false);
  });

  it('su inicio es su ruta, y queda registrada para el panel de permisos', () => {
    expect(paginaInicial('tecnico-mantencion', tecnico, '/mantencion/tecnico')).toBe('/mantencion/tecnico');
    expect(ALL_MODULE_PATHS).toContain('/mantencion/tecnico');
    expect(cleanAllowedPaths(tecnico)).toEqual(tecnico);
  });
});

describe('Mantención — el panel de Jesús', () => {
  const encargado = ['/mantencion', '/perfil'];

  it('abre el panel y el ingreso por WhatsApp', () => {
    expect(isPathAllowed(encargado, '/mantencion')).toBe(true);
    expect(isPathAllowed(encargado, '/mantencion/nueva')).toBe(true);
  });

  it('tener el panel no regala la pantalla de la tienda (es un permiso aparte)', () => {
    expect(isPathAllowed(encargado, '/mantencion/tienda')).toBe(false);
  });

  it('el supervisor de tienda no abre el panel ni el ingreso por WhatsApp', () => {
    const supervisor = ['/mantencion/tienda', '/perfil'];
    expect(isPathAllowed(supervisor, '/mantencion')).toBe(false);
    expect(isPathAllowed(supervisor, '/mantencion/nueva')).toBe(false);
  });

  it('su inicio es el panel', () => {
    expect(paginaInicial('encargado-mantencion', encargado, '/mantencion')).toBe('/mantencion');
  });
});
