// Guardar un contrato nuevo (guardarContrato) cuando algo falla a mitad de camino.
// Caso real (15/12/2026): Corroquer-Dentesani. La base no admitía el rol "garante" en contrato_personas; el guardado se
// cortó justo en los garantes, el contrato quedó creado SIN meses de pagos ni suministros, y al volver a apretar
// Guardar el formulario chocó con el título repetido ("duplicate key ... contratos_titulo_unique").
//  - cada paso posterior a crear el contrato se intenta por separado y se avisa qué faltó;
//  - un segundo intento desde el mismo formulario completa el contrato en vez de intentar crear otro;
//  - el cartel de título repetido está en español y distingue un contrato incompleto de otro distinto.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const ERR_GARANTE = JSON.stringify({ code: '23514', details: null, hint: null, message: 'new row for relation "contrato_personas" violates check constraint "contrato_personas_rol_check"' });
const ERR_TITULO = JSON.stringify({ code: '23505', details: null, hint: null, message: 'duplicate key value violates unique constraint "contratos_titulo_unique"' });

function montar({ contratos = [], pagos = [], garanteFalla = false, formulario = {}, confirmar = true, marca = undefined } = {}) {
  const db = { contratos: contratos.map(c => ({ ...c })), pagos: pagos.map(p => ({ ...p })), contrato_personas: [] };
  let proximo = 5000;
  const avisos = [], alertas = [], llamadas = { suministros: [], gastos: [], abierto: [] };
  const campos = {
    'f-titulo': 'Corroquer-Dentesani', 'f-desde': '2026-12-01', 'f-hasta': '2027-02-28', 'f-comision-pct': '8', 'f-modalidad': 'ADELANTADO',
    'f-periodicidad': 'Trimestral', 'f-indice': 'ICL', 'f-dia-venc': '10', 'f-interes': '0.5', 'f-importe-inicial': '430000', 'f-notas': '',
    'f-gastos-inicio': '0', 'f-gastos-cuotas': '1', 'f-gastos-desde': '', 'f-gastos-pct-inq': '100', 'f-gastos-pct-prop': '0', 'f-inmueble-id': '3333',
    ...formulario,
  };
  const item = (personaId, pct) => ({ dataset: { personaId: String(personaId) }, querySelector: () => ({ value: pct ?? '' }) });
  const porRol = { propietario: [item(5966, '100')], inquilino: [item(6379)], garante: [item(6380), item(6381)] };
  const env = {
    DB: { contratos: db.contratos, pagos: db.pagos },
    DB_PERSONAS: [{ id: 5966 }, { id: 6379 }, { id: 6380 }, { id: 6381 }], DB_INMUEBLES: [{ id: 3333, tipo: 'Casa/Habitación' }],
    window: { _contratoCreadoEnFormulario: marca },
    document: {
      getElementById: id => (id in campos ? { value: campos[id], checked: false } : null),
      querySelectorAll: sel => { const m = /data-rol="(\w+)"/.exec(sel); return m ? (porRol[m[1]] || []) : []; },
    },
    sessionStorage: { removeItem() {} },
    parseMonto: v => parseFloat(v) || 0,
    validarPctAlGuardar: () => true, leerSuministros: () => [], suministrosToServiciosStr: () => '', formatPersonasFromCP: () => 'X',
    toast: (m, t) => avisos.push([m, t]), alert: m => alertas.push(m), confirm: () => confirmar,
    closeModal() {}, loadAll: async () => {}, openContrato: id => llamadas.abierto.push(id),
    guardarSuministros: async id => { llamadas.suministros.push(id); }, generarGastosCuotas: async id => { llamadas.gastos.push(id); },
    proyectarPeriodo: async () => {}, encodeURIComponent,
    sbGet: async (tabla, q) => {
      const eq = [...q.matchAll(/(\w+)=eq\.([^&]+)/g)].map(m => [m[1], decodeURIComponent(m[2])]);
      return (db[tabla] || []).filter(f => eq.every(([k, v]) => String(f[k]) === v)).map(f => ({ ...f }));
    },
    sbPost: async (tabla, cuerpo) => {
      const filas = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
      if (tabla === 'contratos' && db.contratos.some(c => c.titulo === filas[0].titulo)) throw new Error(ERR_TITULO);
      if (tabla === 'contrato_personas' && filas[0].rol === 'garante' && garanteFalla) throw new Error(ERR_GARANTE);
      const nuevas = filas.map(f => ({ id: proximo++, ...f }));
      db[tabla].push(...nuevas);
      return nuevas;
    },
    sbPatch: async (tabla, id, cambios) => { Object.assign(db[tabla].find(f => f.id === id), cambios); },
    sbDelete: async (tabla, id) => { db[tabla].splice(db[tabla].findIndex(f => f.id === id), 1); },
    sbDeleteWhere: async (tabla, q) => {
      const eq = [...q.matchAll(/(\w+)=eq\.([^&]+)/g)].map(m => [m[1], decodeURIComponent(m[2])]);
      db[tabla] = db[tabla].filter(f => !eq.every(([k, v]) => String(f[k]) === v));
    },
  };
  const { guardarContrato, mensajeErrorGuardado } = cargar('index.html', ['mensajeErrorGuardado', 'guardarContrato'], env);
  return { guardarContrato, mensajeErrorGuardado, db, env, avisos, alertas, llamadas };
}
const roles = t => t.db.contrato_personas.map(c => c.rol).sort();

test('un fallo en los garantes ya no corta el guardado: se crean los meses y los suministros, y se avisa qué faltó', async () => {
  const t = montar({ garanteFalla: true });
  await t.guardarContrato();
  assert.equal(t.db.contratos.length, 1);
  assert.deepEqual(roles(t), ['inquilino', 'propietario']);                       // sin garantes, como falló
  assert.equal(t.db.pagos.length, 3);                                              // dic, ene, feb: los meses SÍ se generaron
  assert.equal(t.db.pagos[0].importe_alquiler, 430000);                            // el importe inicial va en el primer mes
  assert.deepEqual(t.llamadas.suministros, [t.db.contratos[0].id]);               // los suministros SÍ se guardaron
  assert.equal(t.alertas.length, 1);
  assert.match(t.alertas[0], /se creó, pero no se pudo guardar/);
  assert.match(t.alertas[0], /garantes: la base de datos todavía no admite garantes.*script 20/);
  assert.deepEqual(t.llamadas.abierto, [t.db.contratos[0].id]);                    // y se abre el contrato para completarlo
});

test('con la base ya habilitada para garantes, el contrato queda completo y no hay ningún aviso', async () => {
  const t = montar({ garanteFalla: false });
  await t.guardarContrato();
  assert.deepEqual(roles(t), ['garante', 'garante', 'inquilino', 'propietario']);
  assert.equal(t.db.pagos.length, 3);
  assert.deepEqual(t.alertas, []);
});

test('volver a guardar desde el mismo formulario completa el contrato ya creado (no choca con el título)', async () => {
  // Estado tras el primer intento fallido: el contrato existe, sin garantes ni meses, y el formulario lo recuerda.
  const t = montar({ contratos: [{ id: 4573, titulo: 'Corroquer-Dentesani', hoja: 'Corroquer-Dentesani' }], marca: { id: 4573, titulo: 'Corroquer-Dentesani' } });
  await t.guardarContrato();
  assert.equal(t.db.contratos.length, 1);                                          // no se creó un segundo contrato
  assert.equal(t.db.pagos.length, 3);
  assert.deepEqual(roles(t), ['garante', 'garante', 'inquilino', 'propietario']);
  assert.deepEqual(t.alertas, []);
  assert.deepEqual(t.llamadas.abierto, [4573]);
});

test('un contrato con el mismo título pero incompleto (sin meses), de otra sesión: se ofrece completarlo', async () => {
  const t = montar({ contratos: [{ id: 4573, titulo: 'Corroquer-Dentesani', hoja: 'Corroquer-Dentesani' }] });
  await t.guardarContrato();
  assert.equal(t.db.contratos.length, 1);
  assert.equal(t.db.pagos.length, 3);
  // si la persona elige Cancelar (es otro contrato), no se toca nada
  const u = montar({ contratos: [{ id: 4573, titulo: 'Corroquer-Dentesani', hoja: 'Corroquer-Dentesani' }], confirmar: false });
  await u.guardarContrato();
  assert.equal(u.db.pagos.length, 0);
  assert.deepEqual(u.llamadas.suministros, []);
});

test('un contrato con el mismo título y ya completo: cartel en español, sin error técnico y sin crear nada', async () => {
  const t = montar({ contratos: [{ id: 4573, titulo: 'Corroquer-Dentesani', hoja: 'Corroquer-Dentesani' }], pagos: [{ id: 1, hoja: 'Corroquer-Dentesani', mes: '2026-12-01' }] });
  await t.guardarContrato();
  assert.equal(t.db.contratos.length, 1);
  assert.equal(t.alertas.length, 1);
  assert.match(t.alertas[0], /Ya existe un contrato con el título «Corroquer-Dentesani»/);
  assert.match(t.alertas[0], /otro inquilino con el mismo apellido/);
  assert.doesNotMatch(t.alertas[0], /23505|duplicate key/);
  assert.equal(t.db.pagos.length, 1);                                              // no se tocó nada
});

test('el contrato aún no está en la memoria de la pantalla pero sí en la base: se detecta igual', async () => {
  const t = montar({ contratos: [{ id: 4573, titulo: 'Corroquer-Dentesani', hoja: 'Corroquer-Dentesani' }], pagos: [{ id: 1, hoja: 'Corroquer-Dentesani', mes: '2026-12-01' }] });
  t.env.DB.contratos = [];                                                         // DB.contratos desactualizado (como en el caso real); la base sigue teniéndolo
  await t.guardarContrato();
  assert.equal(t.db.contratos.length, 1);
  assert.match(t.alertas[0], /Ya existe un contrato con el título/);
});

test('completar un contrato no repite los meses que ya existen', async () => {
  const t = montar({ contratos: [{ id: 4573, titulo: 'Corroquer-Dentesani', hoja: 'Corroquer-Dentesani' }], marca: { id: 4573, titulo: 'Corroquer-Dentesani' },
    pagos: [{ id: 1, hoja: 'Corroquer-Dentesani', mes: '2026-12-01' }] });
  await t.guardarContrato();
  assert.deepEqual(t.db.pagos.map(p => String(p.mes).substring(0, 7)).sort(), ['2026-12', '2027-01', '2027-02']);   // sin repetir diciembre
});

test('una marca ajena (otro flujo que usa _contratoIdEditar) no hace que un contrato nuevo pise a otro', async () => {
  const t = montar({ contratos: [{ id: 999, titulo: 'Otro-Contrato', hoja: 'Otro-Contrato' }] });
  t.env.window._contratoIdEditar = 999;                                            // quedó de la pantalla de inmuebles
  await t.guardarContrato();
  assert.equal(t.db.contratos.length, 2);
  assert.equal(t.db.contratos.find(c => c.id === 999).titulo, 'Otro-Contrato');    // el otro contrato quedó intacto
});

test('mensajeErrorGuardado traduce los errores de la base', () => {
  const { mensajeErrorGuardado: m } = montar();
  assert.match(m(new Error(ERR_TITULO), 'Corroquer-Dentesani'), /ya existe un contrato con ese título \(«Corroquer-Dentesani»\)/);
  assert.match(m(new Error(ERR_GARANTE)), /todavía no admite garantes.*script 20/);
  assert.match(m(new Error(JSON.stringify({ code: '23503', message: 'x' }))), /ya no existe/);
  assert.equal(m(new Error('sin conexión')), 'sin conexión');                      // lo que no es de la base, tal cual
});
