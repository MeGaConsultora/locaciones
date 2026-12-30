// Pestaña Inmuebles: de dónde sale el propietario, y los filtros y el orden del listado.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const personas = [{ id: 1, n: 'Pérez Ana' }, { id: 2, n: 'Gómez Luis' }, { id: 3, n: 'Viejo Dueño' }];
const contratos = [
  { id: 10, inmueble_id: 100, vigencia_desde: '2025-01-01', estado: 'vigente' },
  { id: 11, inmueble_id: 100, vigencia_desde: '2020-01-01', estado: 'vencido' },
  { id: 12, inmueble_id: 200, vigencia_desde: '2019-01-01', estado: 'vencido' },
  { id: 13, inmueble_id: 200, vigencia_desde: '2022-01-01', estado: 'vencido' },
  { id: 14, inmueble_id: 300, vigencia_desde: '2025-01-01', estado: 'vigente', locador: 'Nombre escrito' },
];
const cp = (contrato_id, persona_id) => ({ contrato_id, persona_id, rol: 'propietario' });

const f = cargar('index.html', ['propietariosDeInmueble', 'codigoPublicacion', 'pasaFiltroWeb', 'filtrarYOrdenarInmuebles'], {
  DB: { contratos }, DB_PERSONAS: personas, DB_CONTRATO_PERSONAS: [cp(10, 1), cp(10, 2), cp(11, 3), cp(12, 3), cp(13, 2)],
  getEstado: c => c.estado, formatNombrePersona: p => p.n
});

test('el propietario sale del contrato vigente; si no hay, del más reciente; si no, queda vacío', () => {
  assert.deepEqual(f.propietariosDeInmueble(100), { nombres: ['Pérez Ana', 'Gómez Luis'], anterior: false });
  assert.deepEqual(f.propietariosDeInmueble(200), { nombres: ['Gómez Luis'], anterior: true });
  assert.deepEqual(f.propietariosDeInmueble(300), { nombres: ['Nombre escrito'], anterior: false });
  assert.deepEqual(f.propietariosDeInmueble(999), { nombres: [], anterior: false });
});

const fila = (direccion, propietarios, pubs = [], localidad = 'Humberto 1°') => ({ inm: { localidad }, direccion, propietarios, pubs });
const filas = [
  fila('Calle 10', ['Pérez Ana'], [{ operacion: 'alquiler', publicado: true }]),
  fila('Calle 9', [], [{ operacion: 'venta', publicado: false }]),
  fila('Belgrano 1', ['Gómez Luis'], [], 'Ataliva'),
];
const ver = (filtros, orden = { campo: '', asc: true }) => f.filtrarYOrdenarInmuebles(filas, filtros, orden).map(x => x.direccion);

test('filtra por texto (sin importar acentos), propietario y estado en la web', () => {
  assert.deepEqual(ver({ q: 'gomez' }), ['Belgrano 1']);
  assert.deepEqual(ver({ propietario: 'Pérez Ana' }), ['Calle 10']);
  assert.deepEqual(ver({ web: 'visibles' }), ['Calle 10']);
  assert.deepEqual(ver({ web: 'venta' }), []);           // la venta está oculta
  assert.deepEqual(ver({ web: 'ocultas' }), ['Calle 9']);
  assert.deepEqual(ver({ web: 'sin' }), ['Belgrano 1']);
});

test('un código trae justo esa publicación', () => {
  const con = (direccion, operacion, id) => fila(direccion, [], [{ operacion, id, publicado: true }]);
  const lista = [con('Uno', 'venta', 3), con('Dos', 'venta', 30), con('Tres', 'alquiler', 3)];
  const buscar = q => f.filtrarYOrdenarInmuebles(lista, { q }, { campo: '', asc: true }).map(x => x.direccion);
  for (const q of ['V-3', 'v3', ' v 3 ']) assert.deepEqual(buscar(q), ['Uno'], q);
  assert.deepEqual(buscar('A-3'), ['Tres']);
  assert.deepEqual(buscar('V-99'), []);
});

test('ordena con números en su lugar y deja los vacíos al final en los dos sentidos', () => {
  assert.deepEqual(ver({}, { campo: 'direccion', asc: true }), ['Belgrano 1', 'Calle 9', 'Calle 10']);
  assert.deepEqual(ver({}, { campo: 'propietario', asc: true }), ['Belgrano 1', 'Calle 10', 'Calle 9']);
  assert.deepEqual(ver({}, { campo: 'propietario', asc: false }), ['Calle 10', 'Belgrano 1', 'Calle 9']);
  assert.deepEqual(ver({}, { campo: 'web', asc: true }), ['Calle 10', 'Calle 9', 'Belgrano 1']);
});
