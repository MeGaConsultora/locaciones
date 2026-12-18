// Al guardar un contrato con porcentajes de servicios que no suman 100%, el sistema preguntaba "¿Guardar igual?" DOS veces:
// una en validarPctAlGuardar (antes de guardar el contrato) y otra en guardarSuministros (al final). Ahora, si el usuario ya
// aceptó en la primera, la segunda no vuelve a preguntar. Caso real: agua 205402 / TGIU 161285U compartidas entre dos contratos.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

function montar({ pctEsteContrato = 50, respuestas = [true] } = {}) {
  const preguntas = [];
  const DB_SUMINISTROS = [
    // el otro contrato vigente que comparte la cuenta 205402 con el 30%: 50 + 30 = 80 -> no suma 100
    { id: 7, contrato_id: 2, tipo: 'agua', nro_cuenta: '205402', pct_inquilino: 30, pct_propietario: 0 },
  ];
  const formulario = [{ tipo: 'agua', nombre: 'Agua', nro_cuenta: '205402', pct_inquilino: pctEsteContrato, pct_propietario: 0 }];
  const env = {
    _pctYaConfirmadoAlGuardar: false,
    leerSuministros: () => formulario,
    DB_SUMINISTROS,
    DB: { contratos: [{ id: 1 }, { id: 2 }] },
    getEstado: () => 'vigente',
    confirm: texto => { preguntas.push(texto); return respuestas.length ? respuestas.shift() : true; },
    toast() {}, console: { error() {}, warn() {}, log() {} },
    sbDelete: async () => {}, sbPatch: async () => {}, sbPost: async (t, body) => [{ id: 99, ...body }],
  };
  const f = cargar('index.html', ['validarPctAlGuardar', 'guardarSuministros'], env);
  return { ...f, preguntas, DB_SUMINISTROS };
}

test('aceptar el aviso al validar: guardarSuministros NO vuelve a preguntar (una sola pregunta en total)', async () => {
  const t = montar();
  assert.equal(t.validarPctAlGuardar(1), true);
  await t.guardarSuministros(1);
  assert.equal(t.preguntas.length, 1);
  assert.match(t.preguntas[0], /no suman 100%/);
  assert.ok(t.DB_SUMINISTROS.some(s => s.id === 99), 'igual guarda los suministros');
});

test('cancelar el aviso al validar: devuelve false y no se guarda nada', async () => {
  const t = montar({ respuestas: [false] });
  assert.equal(t.validarPctAlGuardar(1), false);
  assert.equal(t.preguntas.length, 1);
});

test('la confirmación vale una sola vez: otro guardado sin pasar por validar vuelve a preguntar', async () => {
  const t = montar();
  t.validarPctAlGuardar(1);
  await t.guardarSuministros(1);            // consume la confirmación
  await t.guardarSuministros(1);            // otro guardado: tiene que preguntar de nuevo
  assert.equal(t.preguntas.length, 2);
});

test('una confirmación vieja se borra al validar de nuevo (si cancela la segunda vez, no queda el visto bueno anterior)', async () => {
  const t = montar({ respuestas: [true, false] });
  t.validarPctAlGuardar(1);                 // aceptó
  assert.equal(t.validarPctAlGuardar(1), false);   // en un segundo intento cancela
  const antes = t.preguntas.length;
  await t.guardarSuministros(1);            // sin confirmación vigente: pregunta (y acá contesta que sí, el mock se quedó sin respuestas)
  assert.equal(t.preguntas.length, antes + 1);
});

test('si los porcentajes suman 100%, no pregunta nunca', async () => {
  const t = montar({ pctEsteContrato: 70 });   // 70 + 30 = 100
  assert.equal(t.validarPctAlGuardar(1), true);
  await t.guardarSuministros(1);
  assert.equal(t.preguntas.length, 0);
});

test('contrato nuevo (validar con contratoId null y guardar con el id recién creado): también una sola pregunta', async () => {
  const t = montar();
  assert.equal(t.validarPctAlGuardar(null), true);
  await t.guardarSuministros(1);
  assert.equal(t.preguntas.length, 1);
});
