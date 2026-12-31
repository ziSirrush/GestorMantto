'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const backend = path.join(root, 'backend/src/modules/instalaciones-dashboard');
const src = fs.readFileSync(path.join(backend, 'instalaciones-dashboard.service.js'), 'utf8');
const front = fs.readFileSync(path.join(root, 'modules/instalaciones-dashboard/instalaciones-dashboard_cor.js'), 'utf8');
const policy = require('../backend/src/modules/instalaciones-administracion/instalaciones-administracion.field-policy');
const estados = require('../backend/src/modules/instalaciones-administracion/instalaciones-administracion.estados.service');

function fixture(rows) {
  const data = rows.map(row => ({ activo: 1, ...row }));
  const calls = [];
  let working;
  const conn = {
    async beginTransaction() { calls.push('begin'); working = data.map(row => ({ ...row })); },
    async commit() { calls.push('commit'); data.splice(0, data.length, ...working); },
    async rollback() { calls.push('rollback'); },
    release() { calls.push('release'); }
  };
  const repo = {
    async getRulesDate_cor() { return { fecha_actual: '2026-12-31' }; },
    async getReportRowsByIds_cor(ids) { return working.filter(row => ids.includes(row.id_ins_fl)).map(row => ({ ...row })); },
    async updateReportFieldsBulk_cor(ids, field, value, connection, allowed) {
      assert.equal(allowed.has(field), true);
      calls.push('update');
      for (const row of working) if (ids.includes(row.id_ins_fl)) row[field] = value;
      return ids.length;
    }
  };
  const loaders = {
    '../../config/db': { getConnection: async () => conn },
    '../../services/interactions/interactions.service': { recordFromRequest_gnral: async () => ({ id_interaccion: 1 }) },
    './instalaciones-dashboard.repository': repo,
    '../instalaciones-programacion-personal/instalaciones-programacion-personal.conciliacion.service': { notifySaved: async () => null },
    '../instalaciones-programacion-personal/instalaciones-programacion-personal.montadores.service': { notifySaved: async () => null },
    '../instalaciones-documentacion/instalaciones-documentacion.repository': {},
    '../instalaciones-administracion/instalaciones-administracion.field-policy': policy,
    '../instalaciones-administracion/instalaciones-administracion.estados.service': estados
  };
  const context = {
    module: { exports: {} },
    require: id => {
      assert.ok(Object.hasOwn(loaders, id), 'require inesperado ' + id);
      return loaders[id];
    },
    console
  };
  vm.runInNewContext(src, context);
  return { data, calls, service: context.module.exports };
}

const bulk = (campo, seccion, valor, equipos) => ({ modo_junta: true, seccion, campo, valor, equipos });
const noScope = () => true;

test('evaluación masiva: solo fecha ISO válida o vacío (NULL); Pendiente no llega al backend', async () => {
  const row = { id_ins_fl: 1, estatus: '04-M', supervisor_fl: 'AA', referencia_sitio: 'E1', evaluacion_subcontrato: 'Lista' };
  const equipos = [{ id_ins_fl: 1, valor_anterior: 'Lista' }];

  let f = fixture([row]);
  await assert.rejects(f.service.updateBulkEdit_cor({}, 1, bulk('evaluacion_subcontrato', '04-M', 'Pendiente', equipos), noScope),
    err => err.code === 'INSTALACIONES_DASHBOARD_VALUE_INVALID');
  await assert.rejects(f.service.updateBulkEdit_cor({}, 1, bulk('evaluacion_subcontrato', '04-M', '2026-02-31', equipos), noScope),
    err => err.code === 'INSTALACIONES_DASHBOARD_VALUE_INVALID');
  assert.equal(f.data[0].evaluacion_subcontrato, 'Lista');
  assert.ok(!f.calls.includes('update'));

  f = fixture([row]);
  await f.service.updateBulkEdit_cor({}, 1, bulk('evaluacion_subcontrato', '04-M', '2026-12-31', equipos), noScope);
  assert.equal(f.data[0].evaluacion_subcontrato, '2026-12-31');

  f = fixture([row]);
  const r = await f.service.updateBulkEdit_cor({}, 1, bulk('evaluacion_subcontrato', '04-M', '', equipos), noScope);
  assert.equal(r.changed, 1);
  assert.equal(f.data[0].evaluacion_subcontrato, null);
});

test('evaluación masiva: sin cambio real (fecha igual o NULL igual a vacío) no ejecuta UPDATE', async () => {
  let f = fixture([{ id_ins_fl: 1, estatus: '04-M', supervisor_fl: 'AA', referencia_sitio: 'E1', evaluacion_subcontrato: '2026-12-31' }]);
  let r = await f.service.updateBulkEdit_cor({}, 1, bulk('evaluacion_subcontrato', '04-M', '2026-12-31', [{ id_ins_fl: 1, valor_anterior: '2026-12-31' }]), noScope);
  assert.equal(r.changed, 0);
  assert.ok(!f.calls.includes('update'));

  f = fixture([{ id_ins_fl: 1, estatus: '04-M', supervisor_fl: 'AA', referencia_sitio: 'E1', evaluacion_subcontrato: null }]);
  r = await f.service.updateBulkEdit_cor({}, 1, bulk('evaluacion_subcontrato', '04-M', '', [{ id_ins_fl: 1, valor_anterior: '' }]), noScope);
  assert.equal(r.changed, 0);
  assert.ok(!f.calls.includes('update'));
});

test('estatus de producción masivo: misma regla de Administración y "Sin asignar" vacía el campo', async () => {
  const row = { id_ins_fl: 1, estatus: '01-SUS', supervisor_fl: 'AA', referencia_sitio: 'E1', estatus_produccion: 'Fabricacion' };
  const f = fixture([row]);

  await assert.rejects(f.service.updateBulkEdit_cor({}, 1,
    bulk('estatus_produccion', '01-SUS', 'En Bodega', [{ id_ins_fl: 1, valor_anterior: 'Fabricacion' }]), noScope),
    err => err.code === 'INSTALACIONES_ESTATUS_PRODUCCION_INVALIDO');
  assert.equal(f.data[0].estatus_produccion, 'Fabricacion');

  await f.service.updateBulkEdit_cor({}, 1,
    bulk('estatus_produccion', '01-SUS', 'En Sitio', [{ id_ins_fl: 1, valor_anterior: 'Fabricacion' }]), noScope);
  assert.equal(f.data[0].estatus_produccion, 'En Sitio');

  await f.service.updateBulkEdit_cor({}, 1,
    bulk('estatus_produccion', '01-SUS', '', [{ id_ins_fl: 1, valor_anterior: 'En Sitio' }]), noScope);
  assert.equal(f.data[0].estatus_produccion, '');
});

test('el campo de producción solo se permite en las secciones que lo muestran en Modo Junta', async () => {
  const f = fixture([{ id_ins_fl: 1, estatus: '04-M', supervisor_fl: 'AA', referencia_sitio: 'E1', estatus_produccion: 'Fabricacion' }]);
  await assert.rejects(f.service.updateBulkEdit_cor({}, 1,
    bulk('estatus_produccion', '04-M', 'En Sitio', [{ id_ins_fl: 1, valor_anterior: 'Fabricacion' }]), noScope),
    err => err.code === 'FIELD_NOT_ALLOWED');
});

test('catálogo de producción: origen del filtro de Administración, sin alcance por asesor', () => {
  assert.match(src, /listProductionStatusValues_cor/);
  const repoSrc = fs.readFileSync(path.join(root, 'backend/src/modules/instalaciones-administracion/instalaciones-administracion.repository.js'), 'utf8');
  const fn = repoSrc.slice(repoSrc.indexOf('async function listProductionStatusValues_cor('), repoSrc.indexOf('module.exports = {'));
  assert.match(fn, /SELECT DISTINCT TRIM\(f\.estatus_produccion\) AS value FROM ins_fl f/);
  assert.doesNotMatch(fn, /scopeClause_cor|advisorIds/);
});

test('cliente: Pendiente marcado cuando el valor guardado no es fecha; fecha ISO deja el calendario', () => {
  const fragment = front.slice(front.indexOf('function pendienteFechaParts_cor('), front.indexOf('function bindPendienteFecha_cor('));
  const { pendienteFechaParts_cor } = new Function('raw', fragment + '\nreturn { pendienteFechaParts_cor };')(
    value => (value === null || value === undefined ? '' : String(value).trim()));
  assert.deepEqual(pendienteFechaParts_cor('2026-12-31'), { date: '2026-12-31', pendiente: false });
  assert.deepEqual(pendienteFechaParts_cor('Lista'), { date: '', pendiente: true });
  assert.deepEqual(pendienteFechaParts_cor('Pendiente'), { date: '', pendiente: true });
  assert.deepEqual(pendienteFechaParts_cor(null), { date: '', pendiente: false });
});

test('cliente: opciones de producción con "Sin asignar" primero y etiquetas del filtro', () => {
  const fragment = front.slice(front.indexOf('function productionOptions_cor('), front.indexOf('async function loadProductionCatalog_cor('));
  const esc = value => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const { productionOptions_cor } = new Function('raw', 'esc', fragment + '\nreturn { productionOptions_cor };')(
    value => (value === null || value === undefined ? '' : String(value).trim()), esc);
  const html = productionOptions_cor([{ value: 'Fabricacion', label: 'Fabricación' }, { value: 'En Sitio', label: 'En sitio' }], 'En Sitio');
  assert.match(html, /^<option value="">Sin asignar<\/option><option value="Fabricacion">Fabricación<\/option><option value="En Sitio" selected>En sitio<\/option>/);
});

test('cliente: columnas Fabricación y Evaluación Subcontrato usan el editor nuevo', () => {
  assert.match(front, /'01-SUS': Object\.freeze\(\{\s*estatus:\{ label:'Estatus', type:'select' \},\s*estatus_produccion:\{ label:'Fabricación', type:'produccion' \}/);
  assert.match(front, /evaluacion_subcontrato:\{ label:'Evaluación Subcontrato', type:'fecha_pendiente' \}/);
  assert.match(front, /if\(type === 'fecha' \|\| type === 'fecha_pendiente'\) return formatDate_cor\(value\);/);
});
