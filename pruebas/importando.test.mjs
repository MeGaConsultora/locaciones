import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

function ventana() {
  const boton = { textContent: '✓ Cargar seleccionados', disabled: false };
  const cancelar = { textContent: 'Cancelar', disabled: false };
  const sinContrato = { disabled: true };   // casilla que ya estaba deshabilitada
  const document = { querySelectorAll: () => [cancelar, boton, sinContrato] };
  const { marcarImportando } = cargar('index.html', ['marcarImportando'], { document });
  return { boton, cancelar, sinContrato, marcarImportando };
}

test('al importar, el botón muestra el avance y toda la ventana queda bloqueada', () => {
  const v = ventana();
  const progreso = v.marcarImportando(v.boton);
  assert.equal(v.boton.textContent, '⏳ Procesando…');
  assert.equal(v.boton.disabled, true);
  assert.equal(v.cancelar.disabled, true);
  progreso.avance(12, 151);
  assert.equal(v.boton.textContent, '⏳ Procesando 12 de 151…');
});

test('al terminar, cada control vuelve a como estaba', () => {
  const v = ventana();
  v.marcarImportando(v.boton).terminar();
  assert.equal(v.boton.textContent, '✓ Cargar seleccionados');
  assert.equal(v.boton.disabled, false);
  assert.equal(v.cancelar.disabled, false);
  assert.equal(v.sinContrato.disabled, true);
});
