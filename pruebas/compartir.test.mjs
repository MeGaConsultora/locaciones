// Compartir en redes: el texto que se arma, el corte de renglones y el recorte de la foto.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { RAIZ } from './helpers.mjs';

// El bloque entero, tal como está en la app (usa constantes y expresiones con comillas)
const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
const ini = html.indexOf('// ---------- Compartir una publicación en redes');
const fin = html.indexOf('// ---------- Listado de inmuebles');
const ctx = vm.createContext({});
vm.runInContext(html.slice(ini, fin), ctx);

const alquiler = { id: 7, operacion: 'alquiler', titulo: 'Departamento de 1 dormitorio', localidad: 'Humberto Primo', direccion: 'Rivadavia esq San Juan - Humberto 1º',
  precio: 280000, moneda: 'ARS', dormitorios: 1, banos: 1, sup_cubierta: 35, sup_terreno: null, cochera: false, estado: 'disponible' };

test('el texto de un alquiler lleva a la web (requisitos) y no publica el teléfono', () => {
  const t = ctx.textoParaCompartir(alquiler);
  assert.match(t, /EN ALQUILER · Departamento de 1 dormitorio/);
  assert.match(t, /📍 Rivadavia esq San Juan, Humberto 1°\n/);
  assert.match(t, /\$ 280\.000 por mes/);
  assert.match(t, /1 dormitorio · 1 baño · 35 m² cubiertos/);
  assert.match(t, /requisitos para alquilar:\nhttps:\/\/megaconsultora\.github\.io\/#\/propiedad\/7/);
  assert.match(t, /#HumbertoPrimo #Alquiler #Inmobiliaria$/);
  assert.doesNotMatch(t, /457147|false|undefined|null|\n\n\n/);
});

test('en una venta va el WhatsApp; sin precio dice "Consultar precio" y sin datos no quedan renglones sueltos', () => {
  const t = ctx.textoParaCompartir({ id: 3, operacion: 'venta', titulo: 'Casa', precio: null, estado: 'reservada' });
  assert.match(t, /EN VENTA \(RESERVADA\) · Casa\n💰 Consultar precio\n\nMás fotos/);
  assert.match(t, /📲 WhatsApp \+54 9 3493 457147/);
  assert.doesNotMatch(t, /📍|✅|undefined|null|false/);
  assert.equal(ctx.datosParaCompartir({ ...alquiler, operacion: 'venta', precio: 98000, moneda: 'USD' }).precio, 'US$ 98.000');
});

test('parte el texto en renglones y avisa con "…" lo que no entra', () => {
  const medir = t => t.length;
  assert.deepEqual([...ctx.partirEnRenglones('uno dos tres cuatro', 8, medir, 3)], ['uno dos', 'tres', 'cuatro']);
  assert.deepEqual([...ctx.partirEnRenglones('uno dos tres cuatro', 8, medir, 2)], ['uno dos', 'tres…']);
  assert.deepEqual([...ctx.partirEnRenglones('superlarguísima', 6, medir, 2)], ['super…']);
  assert.deepEqual([...ctx.partirEnRenglones('', 6, medir, 2)], []);
});

test('la foto llena el recuadro sin deformarse, recortada al centro', () => {
  assert.deepEqual([...ctx.recorteCubrir(1600, 1200, 1080, 1080)], [200, 0, 1200, 1200]);
  assert.deepEqual([...ctx.recorteCubrir(1200, 1600, 1080, 1080)], [0, 200, 1200, 1200]);
});
