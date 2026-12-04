// Portal de inquilinos — recuperación de contraseña y guardado de la clave en el navegador:
//  - "¿Olvidaste tu contraseña?" ya no dice "recibirás el link" cuando Supabase devolvió un error;
//  - Safari / Firefox (sin la API de credenciales): el formulario real se envía de forma nativa a un iframe oculto
//    "about:blank" para que el navegador ofrezca guardar la clave; Chrome / Android siguen con la API de credenciales.
// El portal vive en otro repo (carpeta hermana: "inquilinos" o "inquilinos-repo"): si no está, se saltea.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargar } from './helpers.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = ['inquilinos', 'inquilinos-repo'].find(c => fs.existsSync(path.join(RAIZ, '..', c, 'index.html')));
const skip = carpeta ? false : 'el repo del portal de inquilinos no está al lado (solo corre en la PC de trabajo)';
const PORTAL = `../${carpeta}/index.html`;
const fn = (nombres, env = {}) => cargar(PORTAL, nombres, env);

// ---------- mensajes de error de la recuperación ----------
test('recuperación: cada error de Supabase tiene su mensaje (no el de éxito)', { skip }, () => {
  const { mensajeErrorRecuperacion: m } = fn(['mensajeErrorRecuperacion']);
  assert.match(m(429, {}), /demasiados links/);
  assert.match(m(400, { error_code: 'over_email_send_rate_limit' }), /demasiados links/);   // el código manda sobre el estado
  assert.match(m(400, { error_code: 'validation_failed' }), /no parece válido/);
  assert.match(m(422, {}), /no parece válido/);
  assert.match(m(500, {}), /No pudimos enviar el email/);
  assert.match(m(503, {}), /No pudimos enviar el email/);
  assert.match(m(404, {}), /error 404/);
});

function montarForgot(respuesta) {
  const campos = { 'forgot-email': { value: 'inquilino@ejemplo.com' }, 'forgot-msg': { textContent: '', className: '' } };
  const env = {
    SB_AUTH: 'https://x.supabase.co/auth/v1', SB_KEY: 'k',
    document: { getElementById: id => campos[id] },
    fetch: async () => respuesta,
  };
  const { doForgot, mensajeErrorRecuperacion } = fn(['mensajeErrorRecuperacion', 'doForgot'], env);
  return { doForgot, msg: campos['forgot-msg'] };
}
const resp = (status, cuerpo = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => cuerpo });

test('recuperación: si Supabase acepta el pedido, se muestra el aviso de éxito', { skip }, async () => {
  const t = montarForgot(resp(200, {}));
  await t.doForgot();
  assert.match(t.msg.textContent, /recibirás el link/);
  assert.equal(t.msg.className, 'login-msg success');
});

test('recuperación: si Supabase rechaza el pedido, se muestra el error y NO el aviso de éxito', { skip }, async () => {
  const t = montarForgot(resp(429, { error_code: 'over_email_send_rate_limit' }));
  await t.doForgot();
  assert.doesNotMatch(t.msg.textContent, /recibirás el link/);
  assert.match(t.msg.textContent, /demasiados links/);
  assert.equal(t.msg.className, 'login-msg error');
});

// ---------- mensajes en español cuando Supabase rechaza la clave nueva ----------
// Reglas del servidor (comprobadas el 4/12/2026): mínimo 6 caracteres y que no sea una clave filtrada / muy común.
test('clave nueva: los rechazos de Supabase se muestran en español', { skip }, () => {
  const { mensajeErrorClave: m } = fn(['mensajeErrorClave']);
  const pwned = { error_code: 'weak_password', msg: 'Password is known to be weak and easy to guess, please choose a different one.', weak_password: { reasons: ['pwned'] } };
  assert.match(m(422, pwned), /muy común o ya apareció en filtraciones/);
  assert.doesNotMatch(m(422, pwned), /Password/);                                       // nunca el texto en inglés
  assert.match(m(422, { error_code: 'weak_password', weak_password: { reasons: ['length'] } }), /al menos 6 caracteres/);
  const ambos = m(422, { error_code: 'weak_password', weak_password: { reasons: ['length', 'pwned'] } });
  assert.match(ambos, /al menos 6 caracteres/); assert.match(ambos, /muy común/);
  assert.match(m(422, { error_code: 'weak_password' }), /no cumple los requisitos/);    // motivo desconocido
  assert.match(m(422, { error_code: 'same_password' }), /distinta a la anterior/);
  assert.match(m(429, {}), /Demasiados intentos/);
  assert.match(m(401, {}), /link venció o ya se usó/);
  assert.match(m(403, { error_code: 'bad_jwt' }), /link venció o ya se usó/);
  assert.match(m(500, {}), /error 500/);
});

const rechazo = (status, cuerpo) => ({ ok: false, status, json: async () => cuerpo });
const CLAVE_COMUN = { error_code: 'weak_password', msg: 'Password is known to be weak and easy to guess, please choose a different one.', weak_password: { reasons: ['pwned'] } };

test('clave nueva por el link de recuperación: si es muy común, el aviso sale en español', { skip }, async () => {
  const campos = { 'nueva-pass': { value: 'abcdef' }, 'nueva-pass-confirm': { value: 'abcdef' }, 'nueva-pass-msg': { textContent: '', className: '' } };
  const { guardarNuevaContrasena } = fn(['mensajeErrorClave', 'guardarNuevaContrasena'], {
    SB_URL: 'https://x.supabase.co', SB_KEY: 'k', document: { getElementById: id => campos[id] || null },
    fetch: async () => rechazo(422, CLAVE_COMUN), setTimeout: () => 0,
  });
  const log = console.error; console.error = () => {};
  try { await guardarNuevaContrasena('token'); } finally { console.error = log; }
  const m = campos['nueva-pass-msg'];
  assert.match(m.textContent, /muy común o ya apareció en filtraciones/);
  assert.doesNotMatch(m.textContent, /Password is known/);
  assert.equal(m.className, 'login-msg error');
});

test('cambio de la clave temporal: si es muy común, el aviso sale en español', { skip }, async () => {
  const campos = { 'nueva-pass': { value: 'abcdef' }, 'confirmar-pass': { value: 'abcdef' }, 'cambio-pass-msg': { textContent: '', style: {} } };
  const { confirmarCambioContrasena } = fn(['mensajeErrorClave', 'confirmarCambioContrasena'], {
    SB_URL: 'https://x.supabase.co', SB_KEY: 'k', document: { getElementById: id => campos[id] || null },
    fetch: async () => rechazo(422, CLAVE_COMUN), setTimeout: () => 0,
  });
  await confirmarCambioContrasena('token', 'uid');
  assert.match(campos['cambio-pass-msg'].textContent, /muy común o ya apareció en filtraciones/);
  assert.doesNotMatch(campos['cambio-pass-msg'].textContent, /Password is known/);
});

// ---------- guardar la clave en el navegador ----------
function documentoFalso() {
  const hijos = [];
  return {
    hijos,
    getElementById: id => hijos.find(h => h.id === id) || null,
    createElement: () => ({ style: {}, setAttribute() {} }),
    body: { appendChild: el => hijos.push(el) },
  };
}
const formularioFalso = ({ falla = false } = {}) => ({ enviado: 0, submit() { if (falla) throw new Error('no se pudo'); this.enviado++; } });

test('Chrome / Android: se entrega la credencial con la API y no se envía ningún formulario', { skip }, () => {
  const guardadas = [];
  class PasswordCredential { constructor(d) { guardadas.push(d); } }
  const doc = documentoFalso();
  const env = { window: { PasswordCredential }, PasswordCredential, navigator: { credentials: { store: async () => {} } }, document: doc };
  const { ofrecerGuardarContrasena } = fn(['ofrecerGuardarContrasena', 'enviarFormularioAIframeOculto'], env);
  const form = formularioFalso();
  assert.equal(ofrecerGuardarContrasena('a@b.com', 'clave123', 'Ana', form), 'api');
  assert.equal(form.enviado, 0);
  assert.deepEqual(guardadas, [{ id: 'a@b.com', password: 'clave123', name: 'Ana' }]);
});

test('Safari / Firefox: el formulario real se envía a un iframe oculto about:blank (la clave no sale del dispositivo)', { skip }, () => {
  const doc = documentoFalso();
  const env = { window: {}, navigator: {}, document: doc };
  const { ofrecerGuardarContrasena } = fn(['ofrecerGuardarContrasena', 'enviarFormularioAIframeOculto'], env);
  const form = formularioFalso();
  assert.equal(ofrecerGuardarContrasena('a@b.com', 'clave123', 'Ana', form), 'iframe');
  assert.equal(form.enviado, 1);
  assert.equal(form.method, 'post');
  assert.equal(form.action, 'about:blank');        // sin pedido de red: la contraseña no viaja a ningún servidor
  assert.equal(form.target, 'cred-frame');
  const iframe = doc.hijos.find(h => h.id === 'cred-frame');
  assert.ok(iframe, 'se creó el iframe');
  assert.equal(iframe.name, 'cred-frame');
  assert.equal(iframe.src, 'about:blank');
});

test('Safari / Firefox: el iframe se crea una sola vez aunque se envíe más de un formulario', { skip }, () => {
  const doc = documentoFalso();
  const { ofrecerGuardarContrasena } = fn(['ofrecerGuardarContrasena', 'enviarFormularioAIframeOculto'], { window: {}, navigator: {}, document: doc });
  ofrecerGuardarContrasena('a@b.com', 'x', '', formularioFalso());
  ofrecerGuardarContrasena('a@b.com', 'y', '', formularioFalso());
  assert.equal(doc.hijos.filter(h => h.id === 'cred-frame').length, 1);
});

test('si no hay formulario o el envío falla, queda la recarga de antes (nunca rompe el ingreso)', { skip }, () => {
  const env = { window: {}, navigator: {}, document: documentoFalso() };
  const { ofrecerGuardarContrasena } = fn(['ofrecerGuardarContrasena', 'enviarFormularioAIframeOculto'], env);
  assert.equal(ofrecerGuardarContrasena('a@b.com', 'x', '', null), 'recargar');
  assert.equal(ofrecerGuardarContrasena('a@b.com', 'x', '', formularioFalso({ falla: true })), 'recargar');
});

// ---------- el cambio de clave por el link de recuperación ofrece guardar la clave nueva ----------
test('clave nueva por el link de recuperación: se ofrece guardarla recién cuando el cambio salió bien', { skip }, async () => {
  const llamadas = [];
  const panel = { id: 'nueva-pass-panel', remove() {} };
  const campos = {
    'nueva-pass': { value: 'miClaveNueva1' }, 'nueva-pass-confirm': { value: 'miClaveNueva1' }, 'nueva-pass-msg': { textContent: '', className: '' },
    'nueva-pass-panel': panel,
  };
  const armar = fetchImpl => fn(['guardarNuevaContrasena'], {
    SB_URL: 'https://x.supabase.co', SB_KEY: 'k',
    document: { getElementById: id => campos[id] || null, querySelector: () => ({ style: {}, classList: { add() {} } }), querySelectorAll: () => [] },
    fetch: fetchImpl, setTimeout: () => 0, emailDelToken: () => 'a@b.com',
    ofrecerGuardarContrasena: (email, pass, nombre, form) => { llamadas.push([email, pass, form]); return 'iframe'; },
  }).guardarNuevaContrasena;

  // Supabase rechaza el cambio: no se ofrece guardar nada
  await armar(async () => ({ ok: false, status: 422, json: async () => ({ msg: 'clave débil' }) }))('token');
  assert.deepEqual(llamadas, []);
  // Supabase acepta el cambio
  await armar(async () => ({ ok: true, status: 200, json: async () => ({ email: 'a@b.com' }) }))('token');
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0][0], 'a@b.com');
  assert.equal(llamadas[0][1], 'miClaveNueva1');
  assert.equal(llamadas[0][2], panel);
});
