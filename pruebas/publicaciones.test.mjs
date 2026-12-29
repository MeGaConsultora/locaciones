// Publicar inmuebles en la web: lectura de precios y enlaces, y lo que se guarda.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const f = cargar('index.html', ['leerImporte', 'idYoutube', 'armarPublicacion', 'direccionPublica'], {});

test('el precio se lee como se escribe en Argentina y rechaza lo ambiguo', () => {
  assert.deepEqual(['98.000', '98000', 'US$ 98.000', '$ 450.000,50', ''].map(f.leerImporte), [98000, 98000, 98000, 450000.5, null]);
  for (const mal of ['98.5', '98,000', 'consultar', '1.00.000', '-5']) assert.ok(Number.isNaN(f.leerImporte(mal)), mal);
});

test('acepta los distintos enlaces de YouTube y ningún otro', () => {
  const id = 'dQw4w9WgXcQ';
  for (const e of [`https://youtu.be/${id}?si=abc`, `https://www.youtube.com/watch?v=${id}&t=3`, `youtube.com/shorts/${id}`, `https://m.youtube.com/watch?app=desktop&v=${id}`])
    assert.equal(f.idYoutube(e), id, e);
  for (const e of ['https://vimeo.com/123', `https://otro.com/?u=youtube.com/watch?v=${id}`, `javascript:alert(1)//youtu.be/${id}`, ''])
    assert.equal(f.idYoutube(e), null, e);
});

const formulario = { operacion: 'venta', titulo: ' Casa ', precio: '98.000', moneda: 'USD', dormitorios: '3', banos: '', sup_cubierta: '145', sup_terreno: '1.200', publicado: true };

test('arma la publicación con los números convertidos; precio vacío queda como "Consultar"', () => {
  const { datos } = f.armarPublicacion(formulario);
  assert.deepEqual([datos.titulo, datos.precio, datos.dormitorios, datos.banos, datos.sup_terreno, datos.publicado, datos.estado], ['Casa', 98000, 3, null, 1200, true, 'disponible']);
  assert.equal(f.armarPublicacion({ ...formulario, precio: '' }).datos.precio, null);
});

test('no guarda datos mal escritos', () => {
  for (const cambio of [{ titulo: ' ' }, { operacion: '' }, { precio: '98.5' }, { dormitorios: '2,5' }, { video_url: 'https://vimeo.com/1' }])
    assert.ok(f.armarPublicacion({ ...formulario, ...cambio }).error, JSON.stringify(cambio));
});

test('la dirección pública no depende de datos del contrato', () => {
  assert.equal(f.direccionPublica({ calle: 'Sarmiento', numero: '167', piso: '1', dpto: 'A', descripcion: 'nota interna' }), 'Sarmiento 167, piso 1, dpto. A');
});
