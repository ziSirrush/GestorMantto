'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

test('consolida Facturas duplicadas sin duplicar Pagado y aplica Parciales al Anticipo principal', async () => {
  const connection = { release() {} };
  const repository = {
    getConnection_cor: async () => connection,
    getEstadoCuentaByPpns_cor: async () => ({
      ppns: 'P-1', proyecto: 'Proyecto', cliente: 'Cliente',
      registros_estado_cuenta: 3
    }),
    listFuenteEstadoCuenta_cor: async () => [
      {
        id_fuente_cor: 1, id_proyecto_origen: 'P-1', condicion: 'Anticipo',
        moneda: 'USD', subtotal: 56823, iva: 9091.68, total: 65914.68,
        porcentaje: 0.5, orden_hito: 1, fecha_pago: '2026-09-01'
      },
      {
        id_fuente_cor: 2, id_proyecto_origen: 'P-1', condicion: 'Parcial Anticipo 1',
        moneda: 'USD', subtotal: 0, iva: 0, total: 0, orden_hito: 2, fecha_pago: '2026-09-15'
      },
      {
        id_fuente_cor: 3, id_proyecto_origen: 'P-1', condicion: 'Parcial Anticipo 2',
        moneda: 'USD', subtotal: 0, iva: 0, total: 0, orden_hito: 3, fecha_pago: '2026-09-30'
      }
    ],
    listFacturasEstadoCuenta_cor: async () => [
      {
        id_factura_cor: 101, ppns: 'P-1', tipo_concepto: 'HITO',
        id_fuente_cor: 1, factura: 'CFV-9131', moneda: 'USD',
        subtotal: 56823, iva: 9091.68, total: 65914.68, pagado: 1163.46,
        orden_hito: 1, hito_condicion: 'Anticipo'
      },
      {
        id_factura_cor: 102, ppns: 'P-1', tipo_concepto: 'HITO',
        id_fuente_cor: 1, factura: 'cfv-9131', moneda: 'USD',
        subtotal: 56823, iva: 9091.68, total: 65914.68, pagado: 1163.46,
        orden_hito: 1, hito_condicion: 'Anticipo'
      },
      {
        id_factura_cor: 201, ppns: 'P-1', tipo_concepto: 'HITO',
        id_fuente_cor: 2, factura: 'CFV-9242', moneda: 'USD',
        subtotal: 0, iva: 0, total: 0, pagado: 30590.72,
        orden_hito: 2, hito_condicion: 'Parcial Anticipo 1'
      },
      {
        id_factura_cor: 202, ppns: 'P-1', tipo_concepto: 'HITO',
        id_fuente_cor: 2, factura: 'CFV-9242', moneda: 'USD',
        subtotal: 0, iva: 0, total: 0, pagado: 30590.72,
        orden_hito: 2, hito_condicion: 'Parcial Anticipo 1'
      }
    ],
    listAditivasEstadoCuenta_cor: async () => [],
    listPagosEstadoCuenta_cor: async () => [],
    listRelacionesEstadoCuenta_cor: async () => []
  };

  const serviceModule = { exports: {} };
  vm.runInNewContext(read('backend/src/modules/cobranza-cor/cobranza-cor.service.js'), {
    module: serviceModule,
    require: () => repository
  });
  const detail = await serviceModule.exports.detalleEstadoCuenta_cor(
    'P-1',
    { dominio: 'CORELLIAN' }
  );

  assert.equal(detail.facturas.length, 2);
  const anticipoFactura = detail.facturas.find((row) => row.factura === 'CFV-9131');
  const parcialFactura = detail.facturas.find((row) => row.factura === 'CFV-9242');
  assert.deepEqual(Array.from(anticipoFactura.ids_factura_cor), [101, 102]);
  assert.equal(anticipoFactura.importe_pagado, 1163.46);
  assert.equal(anticipoFactura.saldo, 64751.22);
  assert.equal(anticipoFactura.estatus_factura, 'Parcial');
  assert.equal(parcialFactura.importe_pagado, 30590.72);
  assert.equal(parcialFactura.saldo, null);
  assert.equal(parcialFactura.estatus_factura, 'Aplicado a Anticipo');

  const anticipo = detail.estado_cuenta.find((row) => row.condicion === 'Anticipo');
  const parcial = detail.estado_cuenta.find((row) => row.condicion === 'Parcial Anticipo 1');
  assert.equal(anticipo.factura, 'CFV-9131');
  assert.equal(anticipo.pago_contabilizado, 1163.46);
  assert.equal(anticipo.pago_consolidado_anticipo, 31754.18);
  assert.equal(anticipo.pendiente_calculado, 64751.22);
  assert.equal(anticipo.saldo_final_hito, 34160.5);
  assert.equal(anticipo.pendiente_contabilizado, 0);
  assert.equal(anticipo.fecha_pago, '2026-09-01');
  assert.equal(anticipo.pago_desglose_principal, true);
  assert.equal(anticipo.desglose_pagos.length, 3);
  assert.equal(anticipo.desglose_pagos[0].etiqueta, 'Pago inicial');
  assert.equal(anticipo.desglose_pagos[0].importe, 1163.46);
  assert.equal(anticipo.desglose_pagos[0].fechas_pago[0], '2026-09-01');
  assert.equal(anticipo.desglose_pagos[1].etiqueta, 'Parcial Anticipo 1');
  assert.equal(anticipo.desglose_pagos[1].importe, 30590.72);
  assert.equal(anticipo.desglose_pagos[1].fechas_pago[0], '2026-09-15');
  assert.equal(anticipo.desglose_pagos[2].etiqueta, 'Parcial Anticipo 2');
  assert.equal(anticipo.desglose_pagos[2].importe, 0);
  assert.equal(anticipo.desglose_pagos[2].fechas_pago[0], '2026-09-30');
  assert.equal(parcial.factura, 'CFV-9242');
  assert.equal(parcial.pago_contabilizado, 30590.72);
  assert.equal(parcial.pago_aplicado_a_principal, 30590.72);
  assert.equal(parcial.pendiente_calculado, 34160.5);
  assert.equal(parcial.pendiente_contabilizado, 0);
  assert.equal(detail.estado_cuenta[2].pendiente_calculado, 34160.5);
  assert.equal(detail.estado_cuenta[2].pendiente_contabilizado, 34160.5);
  assert.equal(parcial.aplicado_a_condicion, 'Anticipo');

  const usd = detail.resumen.monedas.find((row) => row.moneda === 'USD');
  assert.equal(usd.cobrado, 31754.18);
  assert.equal(usd.pendiente, 34160.5);
});

test('la tabla Facturas muestra Total interactivo, Pagado, Diferencia y Estatus real', async () => {
  const handlers = {};
  const view = {
    dataset: {},
    innerHTML: '',
    addEventListener(type, handler) { handlers[type] = handler; },
    querySelectorAll() { return []; }
  };
  const detail = {
    proyecto: { ppns: 'P-1', proyecto: 'Proyecto' },
    resumen: { monedas: [] },
    estado_cuenta: [{
      id_fuente_cor: 1,
      condicion: 'Anticipo',
      factura: 'CFV-9131',
      moneda: 'USD',
      porcentaje: 0.5,
      subtotal: 56823,
      iva: 9091.68,
      total: 65914.68,
      pago_total: 1163.46,
      pago_contabilizado: 1163.46,
      pago_consolidado_anticipo: 31754.18,
      pendiente_calculado: 64751.22,
      pendiente_contabilizado: 0,
      saldo_final_hito: 34160.5,
      fecha_pago: '2026-09-01',
      fechas_pago: ['2026-09-01'],
      pago_desglose_principal: true,
      desglose_pagos: [
        { etiqueta: 'Pago inicial', factura: 'CFV-9131', importe: 1163.46, fechas_pago: ['2026-09-01'] },
        { etiqueta: 'Parcial Anticipo 1', factura: 'CFV-9242', importe: 30590.72, fechas_pago: ['2026-09-15'] },
        { etiqueta: 'Parcial Anticipo 2', factura: null, importe: 0, fechas_pago: ['2026-09-30'] }
      ]
    },{
      id_fuente_cor: 2,
      condicion: 'Parcial Anticipo 1',
      factura: 'CFV-9242',
      moneda: 'USD',
      porcentaje: 0,
      subtotal: 0,
      iva: 0,
      total: 0,
      pago_total: 30590.72,
      pago_contabilizado: 30590.72,
      pago_aplicado_a_principal: 30590.72,
      es_parcial_integrado: true,
      pendiente_calculado: 34160.5,
      pendiente_contabilizado: 0,
      fecha_pago: '2026-09-15',
      fechas_pago: ['2026-09-15'],
      aplicado_a_condicion: 'Anticipo'
    },{
      id_fuente_cor: 3,
      condicion: 'Parcial Anticipo 2',
      factura: null,
      moneda: 'USD',
      porcentaje: 0,
      subtotal: 0,
      iva: 0,
      total: 0,
      pago_total: 0,
      pago_contabilizado: 0,
      pago_aplicado_a_principal: 0,
      es_parcial_integrado: true,
      pendiente_calculado: 34160.5,
      pendiente_contabilizado: 34160.5,
      fecha_pago: '2026-09-30',
      fechas_pago: ['2026-09-30'],
      aplicado_a_condicion: 'Anticipo'
    }],
    aditivas: [],
    pagos: [],
    relaciones_pagos: [],
    facturacion_catalogo: {},
    facturas: [{
      id_factura_cor: 101,
      ids_factura_cor: [101, 102],
      factura: 'CFV-9131',
      tipo_concepto: 'HITO',
      concepto: 'Hito 1 · Anticipo',
      moneda: 'USD',
      subtotal: 56823,
      iva: 9091.68,
      total: 65914.68,
      importe_pagado: 1163.46,
      saldo: 64751.22,
      estatus_factura: 'Parcial'
    }]
  };
  const window = {
    ManttoRouter: { getCurrent: () => ({ route: 'cobranza-estados-cuenta', payload: { ppns: 'P-1' } }) },
    ManttoHttp: { get: async () => detail },
    scrollTo() {},
    innerWidth: 1024,
    innerHeight: 768
  };
  const document = {
    getElementById: (id) => id === 'view-placeholder' ? view : null,
    createElement: () => ({}),
    head: { appendChild() {} },
    documentElement: { clientWidth: 1024, clientHeight: 768 }
  };
  vm.runInNewContext(read('modules/cobranza-cor/cobranza-cor-estados-cuenta.js'), {
    window,
    document
  });
  await window.ManttoCobranzaCorEstadosCuenta.init();

  const section = view.innerHTML.split('class="ccor-ec-card ccor-ec-facturas-section"')[1];
  assert.ok(section);
  for (const heading of ['Factura', 'Tipo', 'Concepto', 'Fecha', 'Mon', 'Total', 'Pagado', 'Diferencia', 'Estatus', 'Vencimiento']) {
    assert.match(section, new RegExp(`<th>${heading}</th>`));
  }
  assert.doesNotMatch(section, /<th>Subtotal<\/th>|<th>IVA<\/th>|<th>Estatus cobranza<\/th>/);
  assert.match(section, /data-factura-total-toggle/);
  assert.match(section, /data-subtotal="56823"/);
  assert.match(section, /data-iva="9091.68"/);
  assert.match(section, />1,163\.46<\/b>/);
  assert.match(section, /64,751\.22/);
  assert.match(section, />Parcial<\/span>/);
  const supplySection = view.innerHTML.split('class="ccor-ec-account-section is-supply"')[1] || '';
  const initialPaidIndex = supplySection.indexOf('1,163.46');
  const partialPaidIndex = supplySection.indexOf('30,590.72');
  const pendingButtonIndex = supplySection.indexOf('data-payment-breakdown-toggle');
  const pendingValueIndex = supplySection.indexOf('64,751.22');
  assert.ok(initialPaidIndex >= 0);
  assert.ok(partialPaidIndex >= 0);
  assert.ok(pendingButtonIndex > initialPaidIndex);
  assert.ok(pendingValueIndex > pendingButtonIndex);
  assert.ok(supplySection.indexOf('34,160.50') > partialPaidIndex);
  assert.doesNotMatch(supplySection, /Aplicado a Anticipo/);
  assert.match(view.innerHTML, /01\/09\/2026/);

  const frontendSource = read('modules/cobranza-cor/cobranza-cor-estados-cuenta.js');
  assert.match(frontendSource, /<span>Por cobrar<\/span>/);
  assert.match(frontendSource, /formatMoney_cor\(row\.saldo_final_hito \?\? row\.pendiente_calculado,currency\)/);
  assert.match(frontendSource, /formatMoney_cor\(row\.saldo_por_cobrar_final,currency\)/);
  const start=frontendSource.indexOf('  function formatSaldoFinalHito_cor(');
  const end=frontendSource.indexOf('\n  }',start);
  assert.ok(start>=0&&end>start);
  const format=new Function('formatMoney_cor',frontendSource.slice(start,end+4)+'\nreturn formatSaldoFinalHito_cor;')((amount,currency)=>[amount,currency]);
  assert.deepEqual(format({saldo_final_hito:34160.5,pendiente_calculado:64751.22},'USD'),[34160.5,'USD']);
  assert.deepEqual(format({pendiente_calculado:64751.22},'USD'),[64751.22,'USD']);
  assert.deepEqual(format({seccion_d:true,saldo_por_cobrar_final:0,saldo_final_hito:25},'USD'),[0,'USD']);
  assert.deepEqual(format({seccion_d:true,saldo_por_cobrar_final:75,saldo_final_hito:100},'USD'),[75,'USD']);
  assert.match(frontendSource, /const backendPending = number_cor/);
  assert.match(frontendSource, /backendPending !== null/);

  const loaderSource = read('core/module-loader.js');
  assert.match(loaderSource, /cobranza-cor-estados-cuenta\.js\?v=20261209-seccion-e-v001/);

  const workerSource = read('service-worker.js');
  assert.ok(workerSource.includes('function isLazyModuleAsset_gnral(url)'));
  assert.ok(workerSource.includes("return /^modules\\/.+\\.(?:js|css)$/i.test(path);"));
  assert.match(workerSource, /isLazyModuleAsset_gnral\(url\)/);
  assert.equal((section.match(/CFV-9131/g) || []).length, 1);
  assert.ok(handlers.click);
  assert.ok(handlers.keydown);
});
