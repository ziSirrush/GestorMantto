'use strict';

const repository = require('./cobranza-cor.repository');
const pagosRepository = require('./cobranza-cor-pagos.repository');
const deudaDomain = require('./cobranza-cor-deuda.domain');
const integralDomain=require('./cobranza-cor-integral.domain');
const integralService=require('./cobranza-cor-integral.service');
async function seccionDMode_cor(connection) {
  return typeof repository.seccionDSchemaReady_cor === 'function' && await repository.seccionDSchemaReady_cor(connection);
}

const BATCH_SIZE = 300;
const MAX_RECORDS = 5000;
async function manualMode_cor(connection) {
  return typeof repository.pagosManualesSchemaReady_cor === 'function'
    && await repository.pagosManualesSchemaReady_cor(connection);
}

async function estadoCuentaModes_cor(connection) {
  if(typeof repository.estadoCuentaSchemaModes_cor==='function'){
    const modes=await repository.estadoCuentaSchemaModes_cor(connection);
    return {...modes,integral:modes.manual&&modes.seccionD&&typeof repository.estadoCuentaIntegralReady_cor==='function'&&await repository.estadoCuentaIntegralReady_cor(connection)};
  }
  // Compatibilidad con repositorios anteriores y adaptadores de prueba.
  return {manual:await manualMode_cor(connection),seccionD:await seccionDMode_cor(connection)};
}

const ROUTES_COR = Object.freeze({
  carga_fuente: '/api/cobranza-cor/carga/fuente',
  carga_aditivas: '/api/cobranza-cor/carga/aditivas',
  carga_facturas: '/api/cobranza-cor/carga/facturas',
  dashboard: '/api/cobranza-cor/dashboard',
  estados_cuenta: '/api/cobranza-cor/estados-cuenta',
  estado_cuenta_detalle: '/api/cobranza-cor/estados-cuenta/:ppns',
  estado_cuenta_crear_catalogo: '/api/cobranza-cor/estados-cuenta/crear-nuevo/catalogo',
  estado_cuenta_formulario: '/api/cobranza-cor/estados-cuenta/:ppns/formulario',
  estado_cuenta_crear: '/api/cobranza-cor/estados-cuenta',
  estado_cuenta_actualizar: '/api/cobranza-cor/estados-cuenta/:ppns',
  factura_crear: '/api/cobranza-cor/estados-cuenta/:ppns/facturas',
  pago_facturas: '/api/cobranza-cor/estados-cuenta/:ppns/pagos/:idPagoCor/facturas/:idFacturaCor',
  aditivas: '/api/cobranza-cor/aditivas',
  aditiva_detalle: '/api/cobranza-cor/aditivas/:idAditivaCor',
  aditiva_crear: '/api/cobranza-cor/aditivas',
  aditiva_actualizar: '/api/cobranza-cor/aditivas/:idAditivaCor',
  adeudos_contractuales: '/api/cobranza-cor/adeudos-contractuales'
});

function httpError(statusCode, message, detalles, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.detalles = detalles;
  if (code) error.code = code;
  return error;
}

function badRequest(message, detalles) {
  return httpError(400, message, detalles);
}

function normalizeKey_cor(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/%/g, ' PCT ')
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function buildFieldMap_cor(row) {
  const map = new Map();
  for (const [key, value] of Object.entries(row || {})) {
    map.set(normalizeKey_cor(key), value);
  }
  return map;
}

function field_cor(map, ...aliases) {
  for (const alias of aliases) {
    const key = normalizeKey_cor(alias);
    if (map.has(key)) return map.get(key);
  }
  return undefined;
}

function cleanText_cor(value, maxLength = null) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!text) return null;
  return maxLength ? text.slice(0, maxLength) : text;
}

function requiredText_cor(value, fieldName, maxLength = null) {
  const text = cleanText_cor(value, maxLength);
  if (!text) throw new Error(`${fieldName} es obligatorio.`);
  return text;
}

function decimal_cor(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${fieldName} debe ser numerico.`);
    return value;
  }

  let text = String(value).trim();
  if (!text || text === '-') return null;
  text = text.replace(/\u00a0/g, '').replace(/\s+/g, '').replace(/[\$€£]/g, '');

  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) {
    text = text.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d+$/.test(text)) {
    text = text.replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) {
    text = text.replace(/,/g, '');
  }

  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error(`${fieldName} debe ser numerico.`);
  const number = Number(text);
  if (!Number.isFinite(number)) throw new Error(`${fieldName} debe ser numerico.`);
  return number;
}

function percent_cor(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${fieldName} debe ser numerico.`);
    return value;
  }
  const text = String(value).trim();
  if (!text || text === '-') return null;
  if (text.endsWith('%')) {
    const number = decimal_cor(text.slice(0, -1), fieldName);
    return number === null ? null : number / 100;
  }
  return decimal_cor(text, fieldName);
}

function percentage01_cor(value, fieldName) {
  const number = percent_cor(value, fieldName);
  if (number === null) return null;
  if (number < 0 || number > 1) throw new Error(`${fieldName} debe estar entre 0% y 100%.`);
  return number;
}

function integer_cor(value, fieldName, { min = null, max = null } = {}) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string' && value.trim() === '-') return null;
  const number = Number(value);
  if (!Number.isInteger(number)) throw new Error(`${fieldName} debe ser un entero.`);
  if (min !== null && number < min) throw new Error(`${fieldName} debe ser mayor o igual a ${min}.`);
  if (max !== null && number > max) throw new Error(`${fieldName} debe ser menor o igual a ${max}.`);
  return number;
}

function year_cor(value, fieldName) {
  return integer_cor(value, fieldName, { min: 1900, max: 2500 });
}

function boolean_cor(value, fieldName, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' && (value === 0 || value === 1)) return value;
  const text = normalizeKey_cor(value);
  if (['1', 'TRUE', 'SI', 'S', 'YES', 'Y', 'X'].includes(text)) return 1;
  if (['0', 'FALSE', 'NO', 'N'].includes(text)) return 0;
  throw new Error(`${fieldName} debe representar SI/NO o 1/0.`);
}

function date_cor(value, fieldName) {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new Error(`${fieldName} no es una fecha valida.`);
    return value.toISOString().slice(0, 10);
  }
  if (typeof value !== 'string') throw new Error(`${fieldName} debe enviarse como fecha.`);

  const text = String(value).trim();
  if (!text || text === '-') return null;
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (iso) return validateDateParts_cor(Number(iso[3]), Number(iso[2]), Number(iso[1]), fieldName);
  const dmy = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (dmy) {
    const year = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    return validateDateParts_cor(Number(dmy[1]), Number(dmy[2]), year, fieldName);
  }
  const named = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .match(/^(\d{1,2})-([a-z]{3})-(\d{2}|\d{4})$/);
  if (named) {
    const months = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12 };
    const month = months[named[2]];
    if (!month) throw new Error(`${fieldName} no es una fecha valida.`);
    const year = named[3].length === 2 ? 2000 + Number(named[3]) : Number(named[3]);
    return validateDateParts_cor(Number(named[1]), month, year, fieldName);
  }
  throw new Error(`${fieldName} debe usar YYYY-MM-DD, DD/MM/YYYY o DD-mmm-AA en espanol.`);
}

function validateDateParts_cor(day, month, year, fieldName) {
  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (candidate.getUTCFullYear() !== year || candidate.getUTCMonth() !== month - 1 || candidate.getUTCDate() !== day) {
    throw new Error(`${fieldName} no es una fecha valida.`);
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isEmptyRow_cor(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
  const values = Object.values(row);
  return !values.length || values.every((value) => value === null || value === undefined || String(value).trim() === '');
}

function extractRecords_cor(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.registros)) return payload.registros;
  if (Array.isArray(payload?.records)) return payload.records;
  return null;
}

function splitBatches_cor(records) {
  const batches = [];
  for (let start = 0; start < records.length; start += BATCH_SIZE) {
    batches.push(records.slice(start, start + BATCH_SIZE));
  }
  return batches;
}

function normalizeFuente_cor(row) {
  const map = buildFieldMap_cor(row);
  return {
    proyecto: requiredText_cor(field_cor(map, 'PROYECTO', 'proyecto'), 'PROYECTO', 255),
    id_proyecto_origen: requiredText_cor(
      field_cor(map, 'PPNS', 'PP_NS', 'ID_PROYECTO', 'id_proyecto_origen'),
      'PPNS / ID_PROYECTO',
      100
    ),
    cliente: cleanText_cor(field_cor(map, 'CLIENTE', 'cliente'), 500),
    contractual: cleanText_cor(field_cor(
      map,
      'CONTRACTUAL',
      'ESTATUS_CONTRACTUAL',
      'ESTATUS_EDO_DE_CTA',
      'ESTATUS_DEL_EDO_DE_CTA',
      'ESTATUS_ESTADO_DE_CUENTA',
      'contractual'
    ), 150),
    porcentaje: percentage01_cor(field_cor(map, 'PCT', 'porcentaje'), '%'),
    condicion: cleanText_cor(field_cor(map, 'CONDICION', 'condicion'), 500),
    moneda: cleanText_cor(field_cor(map, 'MONEDA', 'moneda'), 10),
    subtotal: decimal_cor(field_cor(map, 'SUBTOTAL', 'subtotal'), 'SUBTOTAL'),
    iva: decimal_cor(field_cor(map, 'IVA', 'iva'), 'IVA'),
    total: decimal_cor(field_cor(map, 'TOTAL', 'total'), 'TOTAL'),
    factura: cleanText_cor(field_cor(map, 'FACTURA', 'factura'), 150),
    pago_total: decimal_cor(field_cor(map, 'PAGO_TOTAL', 'pago_total'), 'PAGO (TOTAL)'),
    estatus_factura: cleanText_cor(field_cor(
      map,
      'ESTATUS_DE_FACTURA',
      'ESTATUS_FACTURA',
      'estatus_factura'
    ), 100),
    fecha_pago: date_cor(field_cor(map, 'FECHA_DE_PAGO', 'fecha_pago'), 'FECHA DE PAGO'),
    fecha_vencimiento: date_cor(field_cor(map, 'FECHA_DE_VENCIMIENTO_HITO', 'FECHA_DE_VENCIMIENTO', 'fecha_vencimiento'), 'FECHA DE VENCIMIENTO'),
    condiciones_pago_dias: integer_cor(
      field_cor(map, 'CONDICIONES', 'CONDICIONES_PAGO_DIAS', 'condiciones_pago_dias'),
      'CONDICIONES', { min: 0 }
    ),
    dias_vencimiento: integer_cor(
      field_cor(map, 'DIAS_DE_VENCIDO', 'DIAS_DE_VENCIMEINTO', 'DIAS_DE_VENCIMIENTO', 'dias_vencimiento'),
      'DIAS DE VENCIMIENTO'
    ),
    estimado_pago: cleanText_cor(field_cor(map, 'ESTIMADO_DE_PAGO', 'estimado_pago'), 100),
    estatus_vencimiento: cleanText_cor(field_cor(map, 'ESTATUS_DE_VENCIMIENTO', 'estatus_vencimiento'), 100),
    anio_proyecto: year_cor(field_cor(map, 'ANO_DEL_PROYECTO', 'anio_proyecto'), 'ANO DEL PROYECTO'),
    activo: 1
  };
}

function normalizeAditiva_cor(row) {
  const map = buildFieldMap_cor(row);
  const record = {
    anio_cot: year_cor(field_cor(map, 'ANO_COT', 'anio_cot'), 'ANO COT'),
    departamento: cleanText_cor(field_cor(map, 'DEPARTAMENTO', 'departamento'), 100),
    categoria: cleanText_cor(field_cor(map, 'CATEGORIA', 'categoria'), 100),
    fecha_cot: date_cor(field_cor(map, 'FECHA_COT', 'fecha_cot'), 'FECHA COT'),
    firma_cot: cleanText_cor(field_cor(map, 'FIRMA_COT', 'firma_cot'), 100),
    no_cot: cleanText_cor(field_cor(map, 'NO_COT', 'no_cot'), 100),
    ov: cleanText_cor(field_cor(map, 'OV', 'ov'), 100),
    factura: cleanText_cor(field_cor(map, 'FACTURA', 'factura'), 150),
    estatus_trabajos: cleanText_cor(field_cor(map, 'ESTATUS_TRABAJOS', 'estatus_trabajos'), 100),
    estatus_cobranza: cleanText_cor(field_cor(map, 'ESTATUS_COBRANZA', 'estatus_cobranza'), 100),
    sup: cleanText_cor(field_cor(map, 'SUP', 'sup'), 50),
    pp_ns: cleanText_cor(field_cor(map, 'PP_NS', 'PPNS', 'pp_ns'), 100),
    proyecto: cleanText_cor(field_cor(map, 'PROYECTO', 'proyecto'), 255),
    equipo: cleanText_cor(field_cor(map, 'EQUIPO', 'equipo'), 255),
    descripcion: cleanText_cor(field_cor(map, 'DESCRIPCION', 'descripcion')),
    comentario_fuente: cleanText_cor(field_cor(map, 'COMENTARIO', 'comentario_fuente')),
    monto_subtotal: decimal_cor(field_cor(map, 'MONTO_SUBTOTAL', 'monto_subtotal'), 'MONTO SUBTOTAL'),
    iva_pct: percent_cor(field_cor(map, 'IVA_PCT', 'IVA', 'iva_pct'), 'IVA [%]'),
    monto_iva: decimal_cor(field_cor(map, 'MONTO_IVA', 'monto_iva'), 'MONTO IVA'),
    monto_total: decimal_cor(field_cor(map, 'MONTO_TOTAL', 'monto_total'), 'MONTO TOTAL'),
    gasto_subtotal: decimal_cor(field_cor(map, 'GASTO_SUBTOTAL', 'gasto_subtotal'), 'GASTO SUBTOTAL'),
    oc: cleanText_cor(field_cor(map, 'OC', 'oc'), 100),
    diferencia: decimal_cor(field_cor(map, 'DIFERENCIA', 'diferencia'), 'DIFERENCIA'),
    utilidad_real_pct: percent_cor(field_cor(map, 'UTILIDAD_REAL_PCT', 'utilidad_real_pct'), 'UTILIDAD REAL (%)'),
    monto_pagado: decimal_cor(field_cor(map, 'MONTO_PAGADO', 'monto_pagado'), 'MONTO PAGADO'),
    pagado_sin_iva: decimal_cor(field_cor(map, 'PAGADO_SIN_IVA', 'pagado_sin_iva'), 'PAGADO SIN IVA'),
    pendiente_pago: decimal_cor(field_cor(map, 'PENDIENTE_DE_PAGO', 'pendiente_pago'), 'PENDIENTE DE PAGO'),
    fecha_pago: date_cor(field_cor(map, 'FECHA_DE_PAGO', 'fecha_pago'), 'FECHA DE PAGO'),
    semana_pago: cleanText_cor(field_cor(map, 'SEMANA_DE_PAGO', 'semana_pago'), 30),
    moneda: cleanText_cor(field_cor(map, 'MONEDA', 'moneda'), 10),
    gasto_ejercido: cleanText_cor(field_cor(map, 'GASTO_EJERCIDO', 'gasto_ejercido'), 50),
    activo: 1
  };

  if (!record.proyecto && !record.pp_ns && !record.no_cot && !record.ov && !record.factura && !record.descripcion) {
    throw new Error('La fila de ADITIVAS no contiene identificadores ni descripcion util.');
  }
  return record;
}

function normalizeRows_cor(input, normalizer) {
  const valid = [];
  const rejected = [];
  input.forEach((row, index) => {
    const fila = index + 2;
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      rejected.push({ fila, motivo: 'Cada registro debe ser un objeto JSON.' });
      return;
    }
    if (isEmptyRow_cor(row)) {
      rejected.push({ fila, motivo: 'Fila vacia.' });
      return;
    }
    try {
      valid.push({ fila, record: normalizer(row) });
    } catch (error) {
      rejected.push({ fila, motivo: error.message });
    }
  });
  return { valid, rejected };
}

async function loadTable_cor(payload, config) {
  const input = extractRecords_cor(payload);
  if (!input) throw badRequest('El cuerpo debe ser un arreglo o contener registros: [...].');
  if (!input.length) throw badRequest('No se recibieron registros para cargar.');
  if (input.length > MAX_RECORDS) throw badRequest(`La peticion excede el maximo de ${MAX_RECORDS} registros.`);

  const normalized = normalizeRows_cor(input, config.normalizer);
  const rejected = [...normalized.rejected];
  let inserted = 0;
  let processedBatches = 0;
  const connection = await repository.getConnection_cor();

  try {
    const integral=config.kind==='aditivas'&&await integralService.ready(connection,repository);
    for (const batch of splitBatches_cor(normalized.valid)) {
      await connection.beginTransaction();
      try {
        for (let position = 0; position < batch.length; position += 1) {
          const item = batch[position];
          const savepoint = `cob_cor_${config.kind}_${position}`;
          try {
            await connection.query(`SAVEPOINT ${savepoint}`);
            if(integral&&item.record.pp_ns){
              const locked=await repository.lockFuenteEstadoCuentaPpns_cor(connection,item.record.pp_ns);
              if(locked.length)throw httpError(409,'Aditivas de Estado de Cuenta integral: use el formulario manual.');
            }
            await repository.insertRecord_cor(connection, config.tableName, { ...item.record });
            inserted += 1;
            await connection.query(`RELEASE SAVEPOINT ${savepoint}`);
          } catch (rowError) {
            try { await connection.query(`ROLLBACK TO SAVEPOINT ${savepoint}`); } catch (_rollbackError) {}
            try { await connection.query(`RELEASE SAVEPOINT ${savepoint}`); } catch (_releaseError) {}
            rejected.push({
              fila: item.fila,
              proyecto: item.record.proyecto || null,
              ppns: item.record.id_proyecto_origen || item.record.pp_ns || null,
              motivo: rowError.message
            });
          }
        }
        await connection.commit();
        processedBatches += 1;
      } catch (error) {
        await connection.rollback();
        error.message = `Fallo estructuralmente el bloque ${processedBatches + 1}: ${error.message}`;
        throw error;
      }
    }
  } finally {
    connection.release();
  }

  return {
    ok: true,
    source: 'aiven',
    domain: 'CORELLIAN',
    tabla: config.tableName,
    modo: 'insert_only',
    relacion_main: 'PPNS',
    total_recibidos: input.length,
    insertados: inserted,
    rechazados: rejected.length,
    bloques_procesados: processedBatches,
    tamano_bloque: BATCH_SIZE,
    errores: rejected
  };
}

async function cargarFuente_cor(payload) {
  return loadTable_cor(payload, {
    kind: 'fuente',
    tableName: repository.TABLES_COR.fuente,
    normalizer: normalizeFuente_cor
  });
}

async function cargarAditivas_cor(payload) {
  return loadTable_cor(payload, {
    kind: 'aditivas',
    tableName: repository.TABLES_COR.aditivas,
    normalizer: normalizeAditiva_cor
  });
}

function facturaCargaText_cor(value, fieldName, maxLength, required = false) {
  const text = cleanText_cor(value);
  if (required && !text) throw new Error(`${fieldName} es obligatorio.`);
  if (text && text.length > maxLength) throw new Error(`${fieldName} excede ${maxLength} caracteres.`);
  return text;
}

function normalizeFacturaCarga_cor(row, { permitirHistoricoSheets = false, recibirPagado = false } = {}) {
  const ppns = facturaCargaText_cor(row.ppns, 'ppns', 100, true);
  const factura = facturaCargaText_cor(row.factura, 'factura', 150, true);
  const moneda = facturaCargaText_cor(row.moneda, 'moneda', 3)?.toUpperCase() || null;
  const subtotal = decimal_cor(row.subtotal, 'subtotal');
  const iva = decimal_cor(row.iva, 'iva');
  const total = decimal_cor(row.total, 'total');
  const pagado = recibirPagado
    ? decimal_cor(row.pagado !== undefined ? row.pagado : row.PAGADO, 'pagado')
    : undefined;
  for (const [field, value] of [['subtotal', subtotal], ['iva', iva], ['total', total]]) {
    if (value !== null && value < 0) throw new Error(`${field} no puede ser negativo.`);
  }
  // Las facturas historicas de Sheets conservan sus importes originales, incluso
  // cuando el origen trae diferencias entre total y subtotal + IVA.
  // En el resto de flujos esta validacion financiera no cambia.
  if (!permitirHistoricoSheets && subtotal !== null && iva !== null && total !== null && Math.abs(total - (subtotal + iva)) > 0.05) {
    throw new Error('total no coincide con subtotal + iva.');
  }
  if (row.tipo_concepto !== undefined && canonicalText_cor(row.tipo_concepto) !== 'HITO') {
    throw new Error('tipo_concepto debe ser HITO.');
  }
  if (row.origen_registro !== undefined && canonicalText_cor(row.origen_registro) !== 'LEGACY_HITO') {
    throw new Error('origen_registro debe ser LEGACY_HITO.');
  }
  if (row.activo !== undefined && row.activo !== true && row.activo !== 1 &&
      !['1', 'TRUE'].includes(String(row.activo).trim().toUpperCase())) {
    throw new Error('activo debe ser 1 o true.');
  }
  return {
    ppns,
    porcentaje: percentage01_cor(row.porcentaje, 'porcentaje'),
    condicion: facturaCargaText_cor(row.condicion, 'condicion', 500),
    moneda,
    subtotal,
    iva,
    total,
    factura,
    ...(recibirPagado ? { pagado } : {}),
    estatus_factura_origen: cleanText_cor(row.estatus_factura_origen, 30)
  };
}

// [Aster | 2026-11-05 | ASTER-MG | COBRANZA COR ESTATUS HISTORICO V002]
// La ruta /carga/facturas ya valida HMAC de Ventas. No depender de un flag
// de Azure: solo una identidad M2M validada puede reconocer pagos historicos.
// Los registros creados manualmente continuan exigiendo pagos aplicados.
function permitePagadasIniciales_cor(integrationAuth) {
  const integrationId = String(process.env.INTEGRATION_VENTAS_ID || '').trim();
  return integrationId.length > 0
    && integrationAuth?.integrationId === integrationId;
}

// [Aster | 2026-11-06 | COBRANZA COR | VALIDACION PAGADOS SIN ALTAS V001]
// Operacion separada de la carga maestra: actualiza exclusivamente Facturas
// LEGACY_HITO ya existentes; no inserta Hitos, Facturas ni relaciones de pagos.
async function validarPagadasHistoricas_cor(input) {
  const estatusPagados = new Set(['PAGADA', 'PAGADO', 'COBRADA']);
  const candidatos = [];
  const errores = [];
  let omitidosNoPagados = 0;

  input.forEach((row, index) => {
    const fila = index + 2;
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      errores.push({ fila, code: 'COBRANZA_VALIDACION_FILA_INVALIDA', motivo: 'Cada registro debe ser un objeto JSON.' });
      return;
    }
    if (!estatusPagados.has(canonicalText_cor(row.estatus_factura_origen))) {
      omitidosNoPagados += 1;
      return;
    }
    try {
      candidatos.push({ fila, record: normalizeFacturaCarga_cor(row, { permitirHistoricoSheets: true }) });
    } catch (error) {
      errores.push({ fila, code: 'COBRANZA_VALIDACION_FILA_INVALIDA', motivo: error.message });
    }
  });

  let actualizados = 0;
  let yaPagados = 0;
  let bloquesProcesados = 0;
  if (candidatos.length) {
    const connection = await repository.getConnection_cor();
    try {
      for (const batch of splitBatches_cor(candidatos)) {
        let actualizadosBloque = 0;
        let yaPagadosBloque = 0;
        await connection.beginTransaction();
        try {
          for (let position = 0; position < batch.length; position += 1) {
            const item = batch[position];
            const savepoint = `cob_cor_validar_pagados_${position}`;
            await connection.query(`SAVEPOINT ${savepoint}`);
            try {
              const hitos = await repository.findHitosFacturaCarga_cor(connection, item.record);
              if (hitos.length !== 1) {
                const error = new Error(hitos.length ? 'Mas de un Hito coincide con la Factura.' : 'No existe un Hito coincidente.');
                error.code = hitos.length ? 'COBRANZA_VALIDACION_HITO_AMBIGUO' : 'COBRANZA_VALIDACION_HITO_NO_ENCONTRADO';
                throw error;
              }

              const facturas = await repository.findFacturasHistoricasParaValidar_cor(
                connection, item.record.ppns, hitos[0].id_fuente_cor, item.record.factura
              );
              if (facturas.length !== 1) {
                const error = new Error(facturas.length ? 'Hay varias Facturas historicas con el mismo folio y Hito.' : 'La Factura historica aun no existe.');
                error.code = facturas.length ? 'COBRANZA_VALIDACION_FACTURA_AMBIGUA' : 'COBRANZA_VALIDACION_FACTURA_NO_ENCONTRADA';
                throw error;
              }

              const factura = facturas[0];
              if (canonicalText_cor(factura.estatus_factura) === 'PAGADO') {
                yaPagadosBloque += 1;
              } else {
                const affected = await repository.marcarFacturaHistoricaPagada_cor(
                  connection, factura.id_factura_cor, item.record.ppns
                );
                if (affected !== 1) {
                  const error = new Error('La Factura historica no pudo actualizarse de manera exclusiva.');
                  error.code = 'COBRANZA_VALIDACION_ACTUALIZACION_NO_CONFIRMADA';
                  throw error;
                }
                actualizadosBloque += 1;
              }
              await connection.query(`RELEASE SAVEPOINT ${savepoint}`);
            } catch (rowError) {
              await connection.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
              await connection.query(`RELEASE SAVEPOINT ${savepoint}`);
              errores.push({
                fila: item.fila,
                ppns: item.record.ppns,
                factura: item.record.factura,
                code: rowError.code || 'COBRANZA_VALIDACION_FALLIDA',
                motivo: rowError.message
              });
            }
          }
          await connection.commit();
          actualizados += actualizadosBloque;
          yaPagados += yaPagadosBloque;
          bloquesProcesados += 1;
        } catch (error) {
          await connection.rollback();
          throw error;
        }
      }
    } finally {
      connection.release();
    }
  }

  return {
    ok: true,
    source: 'aiven',
    domain: 'CORELLIAN',
    tabla: repository.TABLES_COR.facturas,
    modo: 'validar_pagados',
    total_recibidos: input.length,
    pagados_evaluados: candidatos.length,
    actualizados,
    ya_pagados: yaPagados,
    omitidos_no_pagados: omitidosNoPagados,
    insertados: 0,
    rechazados: errores.length,
    bloques_procesados: bloquesProcesados,
    errores
  };
}

async function cargarFacturas_cor(payload, integrationAuth = null) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Array.isArray(payload.registros)) {
    throw badRequest('El cuerpo debe contener registros: [...].');
  }
  const input = payload.registros;
  if (!input.length) throw badRequest('No se recibieron registros para cargar.');
  if (input.length > MAX_RECORDS) throw badRequest(`La peticion excede el maximo de ${MAX_RECORDS} registros.`);

  // La carga maestra conserva su contrato; la validacion historica debe
  // solicitar expresamente este modo y jamas ejecutar INSERT.
  const modo = canonicalText_cor(payload.modo);
  if (modo && modo !== 'CARGA_MAESTRA' && modo !== 'VALIDAR_PAGADOS') {
    throw badRequest('modo debe ser carga_maestra o validar_pagados.');
  }
  if (modo === 'VALIDAR_PAGADOS') {
    if (!permitePagadasIniciales_cor(integrationAuth)) {
      throw httpError(403, 'La validacion de pagados requiere la integracion M2M autorizada de Ventas.',
        null, 'COBRANZA_VALIDACION_PAGADOS_NO_AUTORIZADA');
    }
    return validarPagadasHistoricas_cor(input);
  }

  const permitirPagadasIniciales = permitePagadasIniciales_cor(integrationAuth);
  // Excepcion exclusiva de la carga inicial autenticada HMAC de Ventas.
  const normalized = normalizeRows_cor(input, (row) =>
    normalizeFacturaCarga_cor(row, { permitirHistoricoSheets: permitirPagadasIniciales, recibirPagado: true }));
  const rejected = normalized.rejected.map((error) => ({
    ...error,
    ppns: cleanText_cor(input[error.fila - 2]?.ppns),
    factura: cleanText_cor(input[error.fila - 2]?.factura),
    code: 'COBRANZA_FACTURA_REGISTRO_INVALIDO',
    detalles: null
  }));
  let inserted = 0;
  let pagadasHistoricas = 0;
  let sinVinculoHito = 0;
  let vinculoHitoAmbiguo = 0;
  let processedBatches = 0;
  const connection = await repository.getConnection_cor();
  try {
    const seccionD=await seccionDMode_cor(connection);
    for (const batch of splitBatches_cor(normalized.valid)) {
      const deudaCache=new Map();
      await connection.beginTransaction();
      try {
        for (let position = 0; position < batch.length; position += 1) {
          const item = batch[position];
          const savepoint = `cob_cor_facturas_${position}`;
          await connection.query(`SAVEPOINT ${savepoint}`);
          try {
            const hitos = await repository.findHitosFacturaCarga_cor(connection, item.record);
            if (!hitos.length || (!permitirPagadasIniciales && hitos.length !== 1)) {
              const code = hitos.length ? 'COBRANZA_FACTURA_HITO_AMBIGUO' : 'COBRANZA_FACTURA_HITO_NO_ENCONTRADO';
              const error = new Error(hitos.length ? 'Mas de un Hito coincide con la Factura.' : 'No se encontro un Hito para la Factura.');
              error.code = code;
              if (hitos.length) error.detalles = { id_fuente_cor_candidatos: hitos.map((hito) => hito.id_fuente_cor) };
              throw error;
            }
            // En la carga inicial Sheets, varias coincidencias con las siete
            // mismas claves representan hitos historicos equivalentes en Fuente.
            // La consulta los ordena por id_fuente_cor ASC: preferir el mas antiguo
            // sin alterar la unicidad exigida para el resto de las importaciones.
            const hito = hitos[0];
            const estatusOrigen = canonicalText_cor(item.record.estatus_factura_origen);
            const pagadaHistorica = permitirPagadasIniciales
              && ['COBRADA', 'PAGADA', 'PAGADO'].includes(estatusOrigen);
            const estatusCobranzaOrigen = estatusOrigen === 'EN COBRANZA'
              ? 'En Cobranza'
              : estatusOrigen === 'PENDIENTE' ? 'Pendiente' : null;
            if (pagadaHistorica && (hito.total === null || hito.total === undefined
              || !Number.isFinite(Number(hito.total)) || Number(hito.total) < 0)) {
              const error = new Error('Factura PAGADA historica sin total verificable en Fuente.');
              error.code = 'COBRANZA_FACTURA_TOTAL_HISTORICO_INVALIDO';
              throw error;
            }
            await repository.insertRecord_cor(connection, repository.TABLES_COR.facturas, {
              ppns: item.record.ppns,
              tipo_concepto: 'HITO',
              id_fuente_cor: hito.id_fuente_cor,
              id_aditiva_cor: null,
              factura: item.record.factura,
              fecha_factura: null,
              moneda: cleanText_cor(hito.moneda, 3)?.toUpperCase() || null,
              subtotal: hito.subtotal,
              iva: hito.iva,
              total: hito.total,
              ...(item.record.pagado !== null ? { pagado: item.record.pagado } : {}),
              estatus_factura: pagadaHistorica ? 'Pagado' : 'No pagado',
              estatus_factura_origen: item.record.estatus_factura_origen,
              fecha_vencimiento: null,
              estatus_cobranza: estatusCobranzaOrigen,
              origen_registro: 'LEGACY_HITO',
              activo: 1,
              created_by: null,
              updated_by: null
            });
            if(seccionD&&deudaDomain.current({factura:item.record.factura,estatus_factura_origen:item.record.estatus_factura_origen})) await activarDeudaFactura_cor(connection,item.record.ppns,hito.id_fuente_cor,deudaCache);
            await connection.query(`RELEASE SAVEPOINT ${savepoint}`);
            inserted += 1;
            if (pagadaHistorica) pagadasHistoricas += 1;
          } catch (rowError) {
            await connection.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
            await connection.query(`RELEASE SAVEPOINT ${savepoint}`);
            if (rowError.code === 'COBRANZA_FACTURA_HITO_NO_ENCONTRADO') sinVinculoHito += 1;
            if (rowError.code === 'COBRANZA_FACTURA_HITO_AMBIGUO') vinculoHitoAmbiguo += 1;
            rejected.push({
              fila: item.fila,
              ppns: item.record.ppns,
              factura: item.record.factura,
              motivo: rowError.message,
              code: rowError.code || 'COBRANZA_FACTURA_INSERCION_FALLIDA',
              detalles: rowError.detalles || null
            });
          }
        }
        await connection.commit();
        processedBatches += 1;
      } catch (error) {
        await connection.rollback();
        error.message = `Fallo estructuralmente el bloque ${processedBatches + 1}: ${error.message}`;
        throw error;
      }
    }
  } finally {
    connection.release();
  }
  return {
    ok: true,
    source: 'aiven',
    domain: 'CORELLIAN',
    tabla: repository.TABLES_COR.facturas,
    modo: 'insert_only',
    relacion_main: 'HITO',
    total_recibidos: input.length,
    insertados: inserted,
    rechazados: rejected.length,
    vinculados_hito: inserted,
    pagadas_historicas: pagadasHistoricas,
    sin_vinculo_hito: sinVinculoHito,
    vinculo_hito_ambiguo: vinculoHitoAmbiguo,
    bloques_procesados: processedBatches,
    tamano_bloque: BATCH_SIZE,
    errores: rejected
  };
}

function numberOrNull_cor(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function integerOrNull_cor(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function positiveId_cor(value, fieldName = 'id') {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw badRequest(`${fieldName} debe ser un entero positivo.`);
  return parsed;
}

function roundAmount_cor(value) {
  const number = Number(value || 0);
  return Math.round((number + Number.EPSILON) * 100) / 100;
}

const PAYMENT_TOLERANCE_COR = 0.005;

function facturaPaymentState_cor(totalValue, appliedValue, pagadaHistorica = false) {
  const total = numberOrNull_cor(totalValue);
  const applied = numberOrNull_cor(appliedValue) ?? 0;
  const hasPayment = applied > PAYMENT_TOLERANCE_COR;
  const paid = (pagadaHistorica && total !== null && total >= 0)
    || (hasPayment && total !== null && total > PAYMENT_TOLERANCE_COR
      && applied >= total - PAYMENT_TOLERANCE_COR);
  const partial = !paid && hasPayment;
  return {
    importe_pagado: roundAmount_cor(applied),
    saldo: total === null ? null : Math.max(roundAmount_cor(total - applied), 0),
    estatus_factura: paid ? 'Pagado' : (partial ? 'Parcial' : 'No pagado'),
    es_pagado: paid
  };
}

const IVA_GENERAL_ALLOWED_COR = Object.freeze([0, 0.08, 0.16]);
const PARTIDA_CURRENCIES_COR = new Set(['MXN', 'USD', 'EUR']);

function normalizeIvaGeneralPct_cor(value, fieldName = 'IVA general') {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  let parsed;
  if (typeof value === 'string' && value.trim().endsWith('%')) {
    parsed = decimal_cor(value.trim().slice(0, -1), fieldName);
    parsed = parsed === null ? null : parsed / 100;
  } else {
    parsed = decimal_cor(value, fieldName);
  }
  const matched = IVA_GENERAL_ALLOWED_COR.find((candidate) => Math.abs(candidate - parsed) < 0.0000005);
  if (matched === undefined) throw badRequest(`${fieldName} debe ser 0%, 8% o 16%.`);
  return matched;
}

function canonicalText_cor(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase().replace(/\s+/g, ' ');
}

function businessReferenceKey_cor(value) {
  return canonicalText_cor(value).replace(/[\s_-]*MXN$/, '').trim();
}

function resolveVisibleUserIds_cor(informationAccess) {
  const context = informationAccess || null;
  if (!context) throw httpError(403, 'No fue posible resolver el alcance de informacion de CORELLIAN.');
  const domain = String(context.dominio || context.empresa || '').trim().toUpperCase();
  if (domain !== 'CORELLIAN') throw httpError(403, 'El alcance de informacion no corresponde a CORELLIAN.');
  if (context.requiere_filtro_usuario !== true) return null;
  return [...new Set((Array.isArray(context.usuarios_visibles) ? context.usuarios_visibles : [])
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0))]
    .sort((a, b) => a - b);
}

function normalizeEstadosCuentaFilters_cor(query = {}) {
  const buscar = cleanText_cor(query.q ?? query.buscar, 200);
  const contractual = cleanText_cor(query.contractual ?? query.estatus, 150);
  let anio = null;
  if (query.anio !== undefined && query.anio !== null && String(query.anio).trim() !== '') {
    anio = year_cor(query.anio, 'anio');
  }
  return { buscar, contractual, anio };
}

function splitDashValues_cor(value) {
  const text = cleanText_cor(value);
  if (!text) return [];
  return String(text).split('-').map((item) => item.trim()).filter(Boolean);
}

function serializeEstadoCuentaMain_cor(row) {
  const registros = integerOrNull_cor(row?.registros_estado_cuenta) || 0;
  return {
    ppns: cleanText_cor(row?.ppns),
    proyecto: cleanText_cor(row?.proyecto),
    cliente: cleanText_cor(row?.cliente),
    supervisor: cleanText_cor(row?.supervisor_iniciales),
    asesor: cleanText_cor(row?.asesor_iniciales),
    administrativo: cleanText_cor(row?.administrativo_iniciales),
    hitos_suministro: integerOrNull_cor(row?.hitos_suministro) || 0,
    hitos_mxn: integerOrNull_cor(row?.hitos_mxn) || 0,
    aditivas: integerOrNull_cor(row?.aditivas) || 0,
    monedas: splitDashValues_cor(row?.monedas),
    estado_cuenta_disponible: registros > 0,
    estado_cuenta: registros > 0 ? 'Disponible' : 'No disponible',
    contractual: cleanText_cor(row?.contractual),
    registros_estado_cuenta: registros,
    anios: splitDashValues_cor(row?.anios).map(Number).filter(Number.isInteger)
  };
}

function serializeFuenteEstadoCuenta_cor(row, applied = 0, pagadaHistorica = false) {
  const total = numberOrNull_cor(row?.total);
  const payment = facturaPaymentState_cor(total, applied, pagadaHistorica);

  return {
    id_fuente_cor: integerOrNull_cor(row?.id_fuente_cor),
    ppns: cleanText_cor(row?.id_proyecto_origen),
    proyecto: cleanText_cor(row?.proyecto),
    cliente: cleanText_cor(row?.cliente),
    contractual: cleanText_cor(row?.contractual),
    porcentaje: numberOrNull_cor(row?.porcentaje),
    fondo_garantia: Number(row?.fondo_garantia) === 1,
    porcentaje_fondo_garantia: numberOrNull_cor(row?.porcentaje_fondo_garantia) ?? 0,
    ...(Object.prototype.hasOwnProperty.call(row||{},'deuda') ? {
      deuda: row.deuda==null?null:Number(row.deuda)===1,
      fecha_promesa_pago: cleanText_cor(row.fecha_promesa_pago),
      fondo_garantia_general: row.fondo_garantia_general==null?null:Number(row.fondo_garantia_general)===1,
      porcentaje_fondo_garantia_general: numberOrNull_cor(row.porcentaje_fondo_garantia_general),
      fondo_garantia_individual: row.fondo_garantia_individual==null?null:Number(row.fondo_garantia_individual)===1
    } : {}),
    iva_general_pct: numberOrNull_cor(row?.iva_general_pct),
    condicion: cleanText_cor(row?.condicion),
    moneda: cleanText_cor(row?.moneda)?.toUpperCase() || null,
    subtotal: numberOrNull_cor(row?.subtotal),
    iva: numberOrNull_cor(row?.iva),
    total,
    factura: cleanText_cor(row?.factura),
    factura_fuente: cleanText_cor(row?.factura),
    pago_total_fuente: numberOrNull_cor(row?.pago_total),
    estatus_factura_fuente: cleanText_cor(row?.estatus_factura),
    pago_total: payment.importe_pagado,
    estatus_factura: payment.estatus_factura,
    fecha_pago: cleanText_cor(row?.fecha_pago),
    fecha_vencimiento: cleanText_cor(row?.fecha_vencimiento),
    condiciones_pago_dias: integerOrNull_cor(row?.condiciones_pago_dias),
    dias_vencimiento: integerOrNull_cor(row?.dias_vencimiento),
    estimado_pago: cleanText_cor(row?.estimado_pago),
    estatus_vencimiento: cleanText_cor(row?.estatus_vencimiento),
    orden_hito: integerOrNull_cor(row?.orden_hito),
    fecha_programada: cleanText_cor(row?.fecha_programada),
    fecha_notificada: cleanText_cor(row?.fecha_notificada),
    estatus_hito: cleanText_cor(row?.estatus_hito),
    anio_proyecto: integerOrNull_cor(row?.anio_proyecto),
    es_pagado: payment.es_pagado,
    pago_contabilizado: payment.importe_pagado,
    pendiente_calculado: payment.saldo
  };
}

function serializeEstadoCuentaPartida_cor(row) {
  return {
    id_partida_cor: integerOrNull_cor(row?.id_partida_cor),
    ppns: cleanText_cor(row?.ppns),
    orden: integerOrNull_cor(row?.orden),
    moneda: cleanText_cor(row?.moneda)?.toUpperCase() || null,
    monto_base: numberOrNull_cor(row?.monto_base),
    activo: Number(row?.activo) === 1
  };
}

function resolveIvaGeneralFromRows_cor(rows) {
  const tokens = (Array.isArray(rows) ? rows : []).map((row) => {
    const value = numberOrNull_cor(row?.iva_general_pct);
    return value === null ? 'NULL' : String(Math.round(value * 1000000) / 1000000);
  });
  const unique = [...new Set(tokens)];
  if (!unique.length || (unique.length === 1 && unique[0] === 'NULL')) return { value: null, mixed: false };
  if (unique.length === 1) return { value: Number(unique[0]), mixed: false };
  return { value: null, mixed: true };
}

function buildEstadoCuentaSummary_cor(rows) {
  const buckets = new Map();
  rows.forEach((row) => {
    const currency = row.moneda || 'SIN_MONEDA';
    if (!buckets.has(currency)) {
      buckets.set(currency, { moneda: currency, registros: 0, pagados: 0, no_pagados: 0, subtotal: 0, iva: 0, total: 0, cobrado: 0, pendiente: 0 });
    }
    const bucket = buckets.get(currency);
    bucket.registros += 1;
    const paid=row.seccion_d&&row.es_parcial_integrado!==true&&row.saldo_por_cobrar_final!=null ? row.saldo_por_cobrar_final===0 : row.es_pagado;
    bucket.pagados += paid ? 1 : 0;
    bucket.no_pagados += paid ? 0 : 1;
    // Los parciales integrados no representan otra base contractual.
    if (row.es_parcial_integrado !== true) {
      bucket.subtotal += (row.seccion_d ? row.subtotal_cobranza : row.subtotal) || 0;
      bucket.iva += (row.seccion_d ? row.iva_cobranza : row.iva) || 0;
      bucket.total += (row.seccion_d ? row.total_cobranza : row.total) || 0;
    }
    bucket.cobrado += (row.seccion_d ? row.pago_cobranza : row.pago_contabilizado) || 0;
    // Un grupo aporta solo su ultimo saldo, no sus saldos intermedios.
    bucket.pendiente += (row.seccion_d ? row.pendiente_cobranza : (row.pendiente_contabilizado ?? row.pendiente_calculado)) ?? 0;
  });

  const priority = new Map([['USD', 1], ['MXN', 2], ['EUR', 3], ['SIN_MONEDA', 99]]);
  const monedas = [...buckets.values()].map((bucket) => {
    const total = roundAmount_cor(bucket.total);
    const cobrado = roundAmount_cor(bucket.cobrado);
    return {
      ...bucket,
      subtotal: roundAmount_cor(bucket.subtotal),
      iva: roundAmount_cor(bucket.iva),
      total,
      cobrado,
      pendiente: roundAmount_cor(bucket.pendiente),
      porcentaje_cobrado_calculado: total > 0 ? Math.round((cobrado / total) * 1000000) / 1000000 : null
    };
  }).sort((a, b) => {
    const left = priority.get(a.moneda) ?? 50;
    const right = priority.get(b.moneda) ?? 50;
    if (left !== right) return left - right;
    return a.moneda.localeCompare(b.moneda);
  });

  return { registros: rows.length, monedas, nota: 'Los importes se resumen por moneda; no se suman monedas diferentes.' };
}

function buildEstadoCuentaQuality_cor(rows) {
  let filasSinMoneda = 0;
  let filasTotalInconsistente = 0;
  let filasPagadasSinFecha = 0;
  rows.forEach((row) => {
    if (!row.moneda) filasSinMoneda += 1;
    if (row.es_pagado && !row.fecha_pago && !(Array.isArray(row.fechas_pago) && row.fechas_pago.length)) filasPagadasSinFecha += 1;
    if (row.subtotal !== null && row.iva !== null && row.total !== null) {
      if (Math.abs(roundAmount_cor(row.subtotal + row.iva - row.total)) > 0.05) filasTotalInconsistente += 1;
    }
  });
  return {
    tiene_estado_cuenta: rows.length > 0,
    filas_sin_moneda: filasSinMoneda,
    filas_total_inconsistente: filasTotalInconsistente,
    filas_pagadas_sin_fecha_pago: filasPagadasSinFecha
  };
}

function normalizeEstatusFacturaRegistro_cor(value) {
  const normalized = canonicalText_cor(value);
  if (!normalized || normalized === 'NULL') return 'No pagado';
  if (normalized === 'NO PAGADO') return 'No pagado';
  if (normalized === 'PAGADO') {
    throw badRequest('El estatus Pagado se determina automaticamente a partir de los Pagos aplicados a la Factura.');
  }
  throw badRequest('Estatus factura debe ser No pagado o quedar vacio.');
}

function facturaLogicalKey_cor(row) {
  const tipo = canonicalText_cor(row?.tipo_concepto);
  const idConcepto = tipo === 'HITO'
    ? integerOrNull_cor(row?.id_fuente_cor)
    : integerOrNull_cor(row?.id_aditiva_cor);
  const folio = businessReferenceKey_cor(row?.factura);
  const id = integerOrNull_cor(row?.id_factura_cor);
  return folio
    ? [tipo || 'SIN_TIPO', idConcepto ?? 'SIN_CONCEPTO', folio].join('|')
    : ['ID', id ?? 'SIN_ID'].join('|');
}

function buildFacturaGroups_cor(facturaRows, relacionPagoRows, ledgerAuthoritative = false) {
  const relacionesPorFactura = new Map();
  for (const relation of Array.isArray(relacionPagoRows) ? relacionPagoRows : []) {
    const id = integerOrNull_cor(relation?.id_factura_cor);
    if (id === null) continue;
    relacionesPorFactura.set(
      id,
      (relacionesPorFactura.get(id) || 0)
        + (numberOrNull_cor(relation?.importe_aplicado) ?? 0)
    );
  }

  const groupsByKey = new Map();
  for (const row of Array.isArray(facturaRows) ? facturaRows : []) {
    const key = facturaLogicalKey_cor(row);
    if (!groupsByKey.has(key)) groupsByKey.set(key, []);
    groupsByKey.get(key).push(row);
  }

  return [...groupsByKey.values()].map((rows) => {
    const sortedRows = [...rows].sort((left, right) =>
      (integerOrNull_cor(left?.id_factura_cor) || Number.MAX_SAFE_INTEGER)
      - (integerOrNull_cor(right?.id_factura_cor) || Number.MAX_SAFE_INTEGER)
    );
    const representative = sortedRows[0] || {};
    const ids = sortedRows
      .map((row) => integerOrNull_cor(row?.id_factura_cor))
      .filter((id) => id !== null);
    const hasRelations = ids.some((id) => relacionesPorFactura.has(id));
    const relationPaid = ids.reduce(
      (sum, id) => sum + (relacionesPorFactura.get(id) || 0),
      0
    );
    const sourcePayments = sortedRows
      .map((row) => numberOrNull_cor(row?.pagado))
      .filter((value) => value !== null);
    const historicalFallback = !ledgerAuthoritative && !hasRelations
      && sourcePayments.length === 0
      && sortedRows.some((row) =>
        canonicalText_cor(row?.tipo_concepto) === 'HITO'
        && canonicalText_cor(row?.origen_registro) === 'LEGACY_HITO'
        && canonicalText_cor(row?.estatus_factura) === 'PAGADO'
      );
    const total = numberOrNull_cor(representative?.total);
    // Una Factura logica consolidada puede contener filas historicas duplicadas.
    // El campo pagado historico no debe sumarse por duplicado. Tras migrar,
    // REL Pagos es la unica fuente del neto, incluso cuando no tiene movimientos.
    const applied = hasRelations
      ? relationPaid
      : !ledgerAuthoritative && sourcePayments.length
        ? sourcePayments[0]
        : historicalFallback && total !== null && total >= 0
          ? total
          : 0;

    return {
      row: representative,
      ids,
      applied: roundAmount_cor(applied),
      historicalFallback,
      duplicates: Math.max(sortedRows.length - 1, 0)
    };
  });
}

function buildPaymentMaps_cor(facturaRows, relacionPagoRows, ledgerAuthoritative = false) {
  const facturaGroups = buildFacturaGroups_cor(facturaRows, relacionPagoRows, ledgerAuthoritative);
  const aplicadoPorFactura = new Map();
  const aplicadoPorHito = new Map();
  const historicasSinRelacion = new Set();
  const hitosHistoricosSinRelacion = new Set();

  for (const group of facturaGroups) {
    const primaryId = group.ids[0] ?? null;
    if (primaryId !== null) aplicadoPorFactura.set(primaryId, group.applied);
    const idHito = integerOrNull_cor(group.row?.id_fuente_cor);
    if (canonicalText_cor(group.row?.tipo_concepto) === 'HITO' && idHito !== null) {
      aplicadoPorHito.set(
        idHito,
        (aplicadoPorHito.get(idHito) || 0) + group.applied
      );
      if (group.historicalFallback) hitosHistoricosSinRelacion.add(idHito);
    }
    if (group.historicalFallback && primaryId !== null) {
      historicasSinRelacion.add(primaryId);
    }
  }

  return {
    facturaGroups,
    aplicadoPorFactura,
    aplicadoPorHito,
    historicasSinRelacion,
    hitosHistoricosSinRelacion
  };
}

function paymentDetailLabel_cor(condition) {
  return canonicalText_cor(condition) === 'ANTICIPO'
    ? 'Pago inicial'
    : (cleanText_cor(condition) || 'Pago');
}

function buildPaymentDetailsByHito_cor(sourceRows, facturaGroups, pagoRows, relacionPagoRows, separarMovimientos = false) {
  const sourceByHito = new Map();
  for (const row of Array.isArray(sourceRows) ? sourceRows : []) {
    const id = integerOrNull_cor(row?.id_fuente_cor);
    if (id !== null) sourceByHito.set(id, row);
  }

  const pagoById = new Map();
  const pagosByFolio = new Map();
  for (const pago of Array.isArray(pagoRows) ? pagoRows : []) {
    const idPago = integerOrNull_cor(pago?.id_pago_cor);
    if (idPago !== null) pagoById.set(idPago, pago);
    const folioKey = businessReferenceKey_cor(pago?.no_factura);
    if (!folioKey) continue;
    if (!pagosByFolio.has(folioKey)) pagosByFolio.set(folioKey, []);
    pagosByFolio.get(folioKey).push(pago);
  }

  const relations = Array.isArray(relacionPagoRows) ? relacionPagoRows : [];
  // Indexar relaciones una sola vez evita recorrer todos los pagos por factura.
  // El indice conserva la posicion original para no alterar el orden de fechas.
  const indexed=typeof process!=='undefined' && process.env.BLT_OPT_COBRANZA_COR_PAYMENT_INDEX_V1==='1';
  const relatedByInvoice=new Map();
  if(indexed)relations.forEach((relation,index)=>{
    const id=integerOrNull_cor(relation?.id_factura_cor);
    if(id===null)return;
    if(!relatedByInvoice.has(id))relatedByInvoice.set(id,[]);
    relatedByInvoice.get(id).push({index,relation});
  });
  const buckets = new Map();

  for (const group of Array.isArray(facturaGroups) ? facturaGroups : []) {
    const idHito = integerOrNull_cor(group?.row?.id_fuente_cor);
    if (canonicalText_cor(group?.row?.tipo_concepto) !== 'HITO' || idHito === null) continue;

    const source = sourceByHito.get(idHito) || {};
    if (!buckets.has(idHito)) {
      buckets.set(idHito, {
        etiqueta: paymentDetailLabel_cor(source?.condicion ?? group?.row?.hito_condicion),
        condicion: cleanText_cor(source?.condicion ?? group?.row?.hito_condicion),
        facturas: new Map(),
        facturas_detalle: [],
        importe: 0,
        fechas: new Set()
      });
    }

    const bucket = buckets.get(idHito);
    bucket.importe += numberOrNull_cor(group?.applied) ?? 0;

    const folio = cleanText_cor(group?.row?.factura);
    const folioKey = businessReferenceKey_cor(folio);
    if (folio && folioKey && !bucket.facturas.has(folioKey)) bucket.facturas.set(folioKey, folio);

    const fechasFactura = new Set();
    const movimientosFactura = [];
    if ((numberOrNull_cor(group?.applied) ?? 0) > PAYMENT_TOLERANCE_COR) {
      const ids = new Set((Array.isArray(group?.ids) ? group.ids : []).map(Number).filter(Number.isInteger));
      let relatedDateFound = false;

      const selectedRelations=indexed
        ? [...ids].flatMap(id=>relatedByInvoice.get(id)||[])
            .sort((a,b)=>a.index-b.index).map(item=>item.relation)
        : relations;
      for (const relation of selectedRelations) {
        const idFactura = integerOrNull_cor(relation?.id_factura_cor);
        if (idFactura === null || !ids.has(idFactura)) continue;
        const pago = pagoById.get(integerOrNull_cor(relation?.id_pago_cor));
        const date = cleanText_cor(pago?.fecha_pago);
        if (date) {
          bucket.fechas.add(date);
          fechasFactura.add(date);
          relatedDateFound = true;
        }
        // En REL manual las referencias corresponden a movimientos vigentes,
        // no al total de la factura ni a pagos ya revertidos.
        if (separarMovimientos) {
          const idPago = integerOrNull_cor(relation?.id_pago_cor);
          const importe = numberOrNull_cor(relation?.importe_aplicado);
          movimientosFactura.push({
            id_rel_pago: idPago,
            importe: roundAmount_cor(importe),
            fecha_pago: date || null
          });
        }
      }

      if (!relatedDateFound && folioKey) {
        for (const pago of pagosByFolio.get(folioKey) || []) {
          const date = cleanText_cor(pago?.fecha_pago);
          if (date) { bucket.fechas.add(date); fechasFactura.add(date); }
        }
      }

      if (!bucket.fechas.size) {
        const sourceDate = cleanText_cor(source?.fecha_pago);
        if (sourceDate) bucket.fechas.add(sourceDate);
      }
      // La fecha de FUENTE solo corresponde a esta factura si el folio coincide.
      if (!fechasFactura.size && folioKey && businessReferenceKey_cor(source?.factura) === folioKey) {
        const sourceDate = cleanText_cor(source?.fecha_pago);
        if (sourceDate) fechasFactura.add(sourceDate);
      }
    }
    // Solo separar si cada movimiento se identifica y su suma en centavos
    // coincide con el neto autoritativo. Una inconsistencia conserva el
    // renglon agregado: nunca se inventa una asignacion ni se pierde saldo.
    const netoCentavos = Math.round(roundAmount_cor(group.applied) * 100);
    const centavos = movimientosFactura.map(item => Math.round(item.importe * 100));
    const movimientosConciliados = movimientosFactura.length > 1
      && Number.isSafeInteger(netoCentavos)
      && movimientosFactura.every((item, i) =>
        Number.isSafeInteger(item.id_rel_pago) && item.id_rel_pago > 0
        && Number.isSafeInteger(centavos[i]) && centavos[i] > 0)
      && new Set(movimientosFactura.map(item => item.id_rel_pago)).size === movimientosFactura.length
      && centavos.reduce((sum, value) => sum + value, 0) === netoCentavos;
    const movimientosDetalle = movimientosConciliados
      ? movimientosFactura.sort((left, right) =>
          (left.fecha_pago || '9999-12-31').localeCompare(right.fecha_pago || '9999-12-31')
          || left.id_rel_pago - right.id_rel_pago)
      : [];
    bucket.facturas_detalle.push({
      id_factura_cor: group.ids[0] ?? null,
      ids_factura_cor: [...group.ids],
      factura: folio,
      moneda: cleanText_cor(group.row?.moneda)?.toUpperCase() || null,
      importe: roundAmount_cor(numberOrNull_cor(group.applied) ?? 0),
      fechas_pago: [...fechasFactura],
      pagada_historica: group.historicalFallback === true,
      total_factura: numberOrNull_cor(group.row?.total),
      movimientos_detalle: movimientosDetalle
    });
  }

  const details = new Map();
  for (const [idHito, bucket] of buckets) {
    details.set(idHito, {
      etiqueta: bucket.etiqueta,
      condicion: bucket.condicion,
      factura: [...bucket.facturas.values()].join(', ') || null,
      importe: roundAmount_cor(bucket.importe),
      fechas_pago: [...bucket.fechas],
      facturas_detalle: bucket.facturas_detalle
    });
  }
  return details;
}

function attachPaymentDetailsToHitos_cor(hitos, detailsByHito) {
  return (Array.isArray(hitos) ? hitos : []).map((row) => {
    const idHito = integerOrNull_cor(row?.id_fuente_cor);
    const detail = idHito === null ? null : detailsByHito.get(idHito);
    const sourceDate = cleanText_cor(row?.fecha_pago);
    const dates = detail && Array.isArray(detail.fechas_pago) && detail.fechas_pago.length
      ? [...detail.fechas_pago]
      : (sourceDate ? [sourceDate] : []);
    const normalizedDetail = detail
      ? [{ ...detail, fechas_pago: dates }]
      : [];
    return {
      ...row,
      fecha_pago: sourceDate || (dates.length === 1 ? dates[0] : null),
      fechas_pago: dates,
      desglose_pago_directo: normalizedDetail
    };
  });
}

function serializeFacturaEstadoCuenta_cor(row, applied = 0, pagadaHistorica = false) {
  const tipo = cleanText_cor(row?.tipo_concepto)?.toUpperCase() || null;
  const payment = facturaPaymentState_cor(row?.total, applied, pagadaHistorica);
  let concepto = null;
  if (tipo === 'HITO') {
    const orden = integerOrNull_cor(row?.orden_hito);
    const condicion = cleanText_cor(row?.hito_condicion);
    concepto = [orden ? `Hito ${orden}` : 'Hito', condicion].filter(Boolean).join(' · ');
  } else if (tipo === 'ADITIVA') {
    const noCot = cleanText_cor(row?.aditiva_no_cot);
    const descripcion = cleanText_cor(row?.aditiva_descripcion);
    concepto = [noCot ? `Aditiva ${noCot}` : 'Aditiva', descripcion].filter(Boolean).join(' · ');
  }
  return {
    id_factura_cor: integerOrNull_cor(row?.id_factura_cor),
    ppns: cleanText_cor(row?.ppns),
    tipo_concepto: tipo,
    id_fuente_cor: integerOrNull_cor(row?.id_fuente_cor),
    id_aditiva_cor: integerOrNull_cor(row?.id_aditiva_cor),
    factura: cleanText_cor(row?.factura),
    fecha_factura: cleanText_cor(row?.fecha_factura),
    moneda: cleanText_cor(row?.moneda)?.toUpperCase() || null,
    subtotal: numberOrNull_cor(row?.subtotal),
    iva: numberOrNull_cor(row?.iva),
    total: numberOrNull_cor(row?.total),
    pagado: payment.importe_pagado,
    importe_pagado: payment.importe_pagado,
    saldo: payment.saldo,
    estatus_factura: payment.estatus_factura,
    fecha_vencimiento: cleanText_cor(row?.fecha_vencimiento),
    estatus_cobranza: cleanText_cor(row?.estatus_cobranza),
    origen_registro: cleanText_cor(row?.origen_registro),
    concepto
  };
}

function serializeFacturaGroup_cor(group) {
  const serialized = serializeFacturaEstadoCuenta_cor(
    group.row,
    group.applied,
    group.historicalFallback
  );
  const partialAnticipo = /^PARCIAL ANTICIPO(?:\s+\d+)?$/.test(
    canonicalText_cor(group.row?.hito_condicion)
  );
  const appliedToAnticipo = partialAnticipo
    && (numberOrNull_cor(group.row?.total) ?? 0) === 0
    && group.applied > PAYMENT_TOLERANCE_COR;

  return {
    ...serialized,
    id_factura_cor: group.ids[0] ?? serialized.id_factura_cor,
    ids_factura_cor: group.ids,
    duplicados_consolidados: group.duplicates,
    saldo: appliedToAnticipo ? null : serialized.saldo,
    estatus_factura: appliedToAnticipo
      ? 'Aplicado a Anticipo'
      : serialized.estatus_factura,
    aplicado_a_condicion: appliedToAnticipo ? 'Anticipo' : null
  };
}

function rollupPartialHitos_cor(rows, detailsByHito = new Map()) {
  const result = (Array.isArray(rows) ? rows : []).map((row) => ({
    ...row,
    fechas_pago: Array.isArray(row?.fechas_pago) ? [...row.fechas_pago] : [],
    desglose_pago_directo: Array.isArray(row?.desglose_pago_directo)
      ? row.desglose_pago_directo.map((item) => ({
          ...item,
          fechas_pago: Array.isArray(item?.fechas_pago) ? [...item.fechas_pago] : []
        }))
      : []
  }));
  const parents = new Map();
  const parentKey = (currency, condition) => JSON.stringify([currency, condition]);
  for (const row of result) {
    const condition = canonicalText_cor(row?.condicion);
    const currency = canonicalText_cor(row?.moneda);
    if (!condition || !currency || /^PARCIAL(?:\s|$)/.test(condition)) continue;
    const key = parentKey(currency, condition);
    if (!parents.has(key)) parents.set(key, []);
    parents.get(key).push(row);
  }

  const groups = new Map();
  const parentOf = new Map();
  for (const row of result) {
    const condition = canonicalText_cor(row?.condicion);
    const currency = canonicalText_cor(row?.moneda);
    if (!currency || !/^PARCIAL\s+/.test(condition)) continue;
    // Un porcentaje contractual propio no debe desaparecer del contrato.
    if ((numberOrNull_cor(row?.porcentaje) ?? 0) !== 0) continue;
    const name = condition.replace(/^PARCIAL\s+/, '');
    const withoutDe = name.replace(/^DE\s+/, '');
    const candidates = [...new Set([
      name, withoutDe,
      name.replace(/\s+(?:\d+|\(\d+\))$/, ''),
      withoutDe.replace(/\s+(?:\d+|\(\d+\))$/, '')
    ])];
    let matches = [];
    for (const candidate of candidates) {
      matches = parents.get(parentKey(currency, candidate)) || [];
      if (matches.length) break;
    }
    // No inferir vinculaciones ambiguas ni usar una base desconocida.
    if (matches.length !== 1) continue;
    const parent = matches[0];
    if (!(numberOrNull_cor(parent?.total) > 0)) continue;
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(row);
    parentOf.set(row, parent);
  }

  // Los renglones derivados se generan exclusivamente para el detalle.
  // Cada factura logica conserva sus movimientos y fechas, sin crear FUENTE.
  const extrasByRow = new Map();
  const usedLabels = new Map();
  const groupCounters = new Map();
  function partialLabel(parent) {
    const currency = canonicalText_cor(parent.moneda);
    if (!usedLabels.has(currency)) {
      usedLabels.set(currency, new Set(result
        .filter(row => canonicalText_cor(row.moneda) === currency)
        .map(row => canonicalText_cor(row.condicion))));
    }
    const used = usedLabels.get(currency);
    // Continuar la numeracion historica sin renombrar los hitos de FUENTE.
    let index = groupCounters.get(parent);
    if (index === undefined) {
      const historical = groups.get(parent) || [];
      const baseName = canonicalText_cor(parent.condicion);
      index = historical.reduce((max, row) => {
        const name = canonicalText_cor(row.condicion).replace(/^PARCIAL\s+/, '');
        for (const candidate of [name, name.replace(/^DE\s+/, '')]) {
          if (!candidate.startsWith(baseName + ' ')) continue;
          const match = candidate.slice(baseName.length).trim().match(/^(?:([0-9]+)|\(([0-9]+)\))$/);
          if (!match) continue;
          const ordinal = Number(match[1] || match[2]);
          if (Number.isSafeInteger(ordinal) && ordinal < Number.MAX_SAFE_INTEGER - 100000) {
            max = Math.max(max, ordinal);
          }
        }
        return max;
      }, historical.length);
    }
    let label;
    do {
      index += 1;
      label = 'Parcial ' + (cleanText_cor(parent.condicion) || 'Hito') + ' ' + index;
    } while (used.has(canonicalText_cor(label)));
    groupCounters.set(parent, index);
    used.add(canonicalText_cor(label));
    return label;
  }
  function applyInvoice(row, invoice) {
    const payment = facturaPaymentState_cor(row.total, invoice.importe, invoice.pagada_historica);
    return {
      ...row,
      factura: invoice.factura,
      id_factura_cor: invoice.id_factura_cor,
      ids_factura_cor: [...invoice.ids_factura_cor],
      id_rel_pago: invoice.id_rel_pago ?? null,
      pago_total: payment.importe_pagado,
      pago_contabilizado: payment.importe_pagado,
      pendiente_calculado: payment.saldo,
      estatus_factura: payment.estatus_factura,
      es_pagado: payment.es_pagado,
      fecha_pago: invoice.fechas_pago.length === 1 ? invoice.fechas_pago[0] : null,
      fechas_pago: [...invoice.fechas_pago],
      desglose_pago_directo: [{
        condicion: row.condicion,
        factura: invoice.factura,
        importe: invoice.importe,
        fechas_pago: [...invoice.fechas_pago]
      }]
    };
  }
  const originals = [...result];
  for (const row of originals) {
    const invoices = detailsByHito.get(row.id_fuente_cor)?.facturas_detalle || [];
    if (invoices.length < 2 && !invoices.some(invoice => invoice.movimientos_detalle?.length > 1)) continue;
    const currency = canonicalText_cor(row.moneda);
    // No separar registros historicos sin folio o con moneda incompatible.
    if (!currency || invoices.some(invoice => !businessReferenceKey_cor(invoice.factura)
        || invoice.id_factura_cor == null
        || canonicalText_cor(invoice.moneda) !== currency)) continue;
    // Primero el orden estable de factura; dentro de cada factura, la
    // fecha de pago y el identificador del movimiento desempatan.
    const sorted = [...invoices].sort((left, right) => left.id_factura_cor - right.id_factura_cor)
      .flatMap(invoice => {
        const movimientos = invoice.movimientos_detalle || [];
        if (movimientos.length < 2) return [invoice];
        let accumulated = 0;
        return movimientos.map((movement, index) => {
          accumulated = roundAmount_cor(accumulated + movement.importe);
          return {
            ...invoice,
            importe: movement.importe,
            fechas_pago: movement.fecha_pago ? [movement.fecha_pago] : [],
            id_rel_pago: movement.id_rel_pago,
            pago_acumulado_factura: accumulated,
            es_pago_adicional: index > 0,
            pagada_historica: false
          };
        });
      });
    const parent = parentOf.get(row) || row;
    Object.assign(row, applyInvoice(row, sorted[0]));
    for (const invoice of sorted.slice(1)) {
      // Si el parcial fisico ya existe, no tiene facturas y su folio coincide
      // inequivocamente, reutilizar su renglon visible en lugar de duplicarlo.
      const matches = (groups.get(parent) || []).filter(candidate =>
        !extrasByRow.has(candidate) && candidate.id_fuente_cor !== row.id_fuente_cor
        && !(detailsByHito.get(candidate.id_fuente_cor)?.facturas_detalle || []).length
        && candidate.id_factura_cor == null
        && businessReferenceKey_cor(candidate.factura_fuente || candidate.factura) === businessReferenceKey_cor(invoice.factura));
      if (matches.length === 1) {
        Object.assign(matches[0], applyInvoice(matches[0], invoice));
        matches[0].id_hito_factura = row.id_fuente_cor;
        continue;
      }
      const derived = applyInvoice({
        ...row,
        id_fuente_cor: null,
        id_hito_factura: row.id_fuente_cor,
        id_renglon_estado_cuenta: invoice.es_pago_adicional
          ? 'pago:' + invoice.id_rel_pago
          : 'factura:' + invoice.id_factura_cor,
        condicion: partialLabel(parent),
        porcentaje: null,
        subtotal: null,
        iva: null,
        total: null,
        es_parcial_automatico: true,
        es_parcial_integrado: true,
        total_factura_derivada: invoice.total_factura,
        pago_acumulado_factura_derivada: invoice.pago_acumulado_factura ?? invoice.importe,
        es_parcial_por_pago: invoice.es_pago_adicional === true,
        // El renglon virtual no tiene valores originales de FUENTE.
        // Mantener el plazo del hito contractual; las fechas de pago son propias.
        factura_fuente: null,
        pago_total_fuente: null,
        estatus_factura_fuente: null
      }, invoice);
      if (!extrasByRow.has(row)) extrasByRow.set(row, []);
      extrasByRow.get(row).push(derived);
      parentOf.set(derived, parent);
    }
  }

  // Reconstruir los grupos en orden de presentacion: principal, parciales
  // historicos y facturas adicionales de cada concepto.
  const orderedGroups = new Map();
  for (const row of originals) {
    for (const item of [row, ...(extrasByRow.get(row) || [])]) {
      const parent = parentOf.get(item);
      if (!parent) continue;
      if (!orderedGroups.has(parent)) orderedGroups.set(parent, []);
      orderedGroups.get(parent).push(item);
    }
  }
  // Conservar primero los parciales fisicos en su orden original; los
  // nuevos renglones aparecen despues, sin renumerar los historicos.
  for (const [parent, children] of orderedGroups) {
    orderedGroups.set(parent, [
      ...children.filter(row => row.es_parcial_automatico !== true),
      ...children.filter(row => row.es_parcial_automatico === true)
    ]);
  }

  function detailItem(row, label) {
    const direct = row.desglose_pago_directo[0] || null;
    return {
      etiqueta: label,
      condicion: cleanText_cor(row?.condicion),
      factura: cleanText_cor(direct?.factura ?? row?.factura),
      importe: roundAmount_cor(numberOrNull_cor(row?.pago_contabilizado) ?? 0),
      fechas_pago: Array.isArray(direct?.fechas_pago) && direct.fechas_pago.length
        ? [...direct.fechas_pago]
        : [...row.fechas_pago]
    };
  }

  for (const [parent, partials] of orderedGroups) {
    const parentLabel = cleanText_cor(parent.condicion);
    let accumulated = roundAmount_cor(numberOrNull_cor(parent.pago_contabilizado) ?? 0);
    const initial = facturaPaymentState_cor(parent.total, accumulated);
    // La fila principal muestra el saldo despues de su propio pago.
    parent.pendiente_calculado = initial.saldo;
    parent.pendiente_contabilizado = 0;
    parent.desglose_pagos = [detailItem(parent, 'Pago inicial')];
    parent.pago_desglose_principal = true;
    for (const row of partials) {
      const applied = roundAmount_cor(numberOrNull_cor(row.pago_contabilizado) ?? 0);
      accumulated = roundAmount_cor(accumulated + applied);
      const progressive = facturaPaymentState_cor(parent.total, accumulated);
      row.es_parcial_integrado = true;
      row.id_hito_principal = parent.id_fuente_cor;
      row.pago_aplicado_a_principal = applied;
      row.aplicado_a_condicion = parentLabel;
      row.pendiente_calculado = progressive.saldo;
      row.pendiente_contabilizado = 0;
      row.estatus_factura = 'Aplicado a ' + parentLabel;
      // Un parcial automatico sin pagos no es una factura pagada.
      if (row.es_parcial_automatico === true) {
        row.es_pagado = facturaPaymentState_cor(
          row.total_factura_derivada, row.pago_acumulado_factura_derivada ?? applied
        ).es_pagado;
      } else {
        row.es_pagado = true;
      }
      parent.desglose_pagos.push(detailItem(row, cleanText_cor(row.condicion) || 'Parcial'));
    }
    const final = facturaPaymentState_cor(parent.total, accumulated);
    partials[partials.length - 1].pendiente_contabilizado = final.saldo;
    parent.pago_consolidado_hito = final.importe_pagado;
    if (canonicalText_cor(parent.condicion) === 'ANTICIPO') {
      parent.pago_consolidado_anticipo = final.importe_pagado;
    }
    parent.saldo_final_hito = final.saldo;
    // El estatus del grupo depende de su saldo final, no de una fila intermedia.
    parent.estatus_factura = final.estatus_factura;
    parent.es_pagado = final.es_pagado;
  }

  const presentation = [];
  for (const row of originals) {
    if (parentOf.has(row)) continue;
    presentation.push(row, ...(orderedGroups.get(row) || []));
  }
  for (const row of presentation) delete row.desglose_pago_directo;
  return presentation;
}

function serializeFacturaHitoCatalogo_cor(row) {
  const orden = integerOrNull_cor(row?.orden_hito);
  const condicion = cleanText_cor(row?.condicion);
  return {
    tipo_concepto: 'HITO',
    id_concepto: integerOrNull_cor(row?.id_fuente_cor),
    label: [orden ? `Hito ${orden}` : 'Hito', condicion].filter(Boolean).join(' · '),
    moneda: cleanText_cor(row?.moneda)?.toUpperCase() || null,
    subtotal: numberOrNull_cor(row?.subtotal),
    iva: numberOrNull_cor(row?.iva),
    total: numberOrNull_cor(row?.total)
  };
}

function serializeFacturaAditivaCatalogo_cor(row) {
  const noCot = cleanText_cor(row?.no_cot);
  const descripcion = cleanText_cor(row?.descripcion);
  return {
    tipo_concepto: 'ADITIVA',
    id_concepto: integerOrNull_cor(row?.id_aditiva_cor),
    label: [noCot ? `Aditiva ${noCot}` : 'Aditiva', descripcion].filter(Boolean).join(' · '),
    moneda: cleanText_cor(row?.moneda)?.toUpperCase() || null,
    subtotal: numberOrNull_cor(row?.monto_subtotal),
    iva: numberOrNull_cor(row?.monto_iva),
    total: numberOrNull_cor(row?.monto_total)
  };
}

function serializeAditivaEstadoCuenta_cor(row) {
  return {
    no_cot: cleanText_cor(row?.no_cot),
    fecha_cot: cleanText_cor(row?.fecha_cot),
    departamento: cleanText_cor(row?.departamento),
    equipo: cleanText_cor(row?.equipo),
    descripcion: cleanText_cor(row?.descripcion),
    estatus_trabajos: cleanText_cor(row?.estatus_trabajos),
    moneda: cleanText_cor(row?.moneda)?.toUpperCase() || null,
    monto_total: numberOrNull_cor(row?.monto_total),
    monto_pagado: numberOrNull_cor(row?.monto_pagado),
    pendiente_pago: numberOrNull_cor(row?.pendiente_pago)
  };
}

function serializePagoEstadoCuenta_cor(row, relaciones) {
  const facturas = relaciones.filter((item) => Number(item.id_pago_cor) === Number(row.id_pago_cor));
  return {
    id_pago_cor: integerOrNull_cor(row?.id_pago_cor),
    no_factura: cleanText_cor(row?.no_factura),
    id_pp: cleanText_cor(row?.id_pp),
    complemento_pago: cleanText_cor(row?.complemento_pago),
    fecha_pago: cleanText_cor(row?.fecha_pago),
    importe_complemento_pago: numberOrNull_cor(row?.importe_complemento_pago),
    facturas: facturas.map((item) => ({
      id_factura_cor: integerOrNull_cor(item.id_factura_cor),
      importe_aplicado: numberOrNull_cor(item.importe_aplicado)
    })),
    estado: facturas.length ? 'Alineado' : 'Pendiente'
  };
}

function attachFacturaRefsToHitos_cor(hitos, facturas) {
  const byHito = new Map();
  (Array.isArray(facturas) ? facturas : []).forEach((row) => {
    const idHito = integerOrNull_cor(row?.id_fuente_cor);
    const folio = cleanText_cor(row?.factura);
    const key = businessReferenceKey_cor(folio);
    if (canonicalText_cor(row?.tipo_concepto) !== 'HITO' || idHito === null || !folio || !key) return;
    if (!byHito.has(idHito)) byHito.set(idHito, new Map());
    if (!byHito.get(idHito).has(key)) byHito.get(idHito).set(key, folio);
  });
  return (Array.isArray(hitos) ? hitos : []).map((row) => {
    const refs = byHito.has(row.id_fuente_cor)
      ? [...byHito.get(row.id_fuente_cor).values()]
      : [];
    return refs.length ? { ...row, factura: refs.join(', ') } : row;
  });
}

function normalizeFacturaMutation_cor(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw badRequest('El cuerpo de la Factura debe ser un objeto JSON.');
  }
  const tipo = canonicalText_cor(payload.tipo_concepto);
  if (!['HITO', 'ADITIVA'].includes(tipo)) throw badRequest('Selecciona si la Factura corresponde a un Hito o una Aditiva.');
  const idConcepto = positiveId_cor(payload.id_concepto ?? (tipo === 'HITO' ? payload.id_fuente_cor : payload.id_aditiva_cor), 'id_concepto');
  const provisional=payload.es_provisional===true;
  const factura = provisional&&!cleanText_cor(payload.factura)?'PROVISIONAL-'+require('node:crypto').randomUUID():requiredText_cor(payload.factura, 'Factura', 150);
  const fechaFactura = date_cor(payload.fecha_factura, 'Fecha factura');
  const fechaVencimiento = date_cor(payload.fecha_vencimiento, 'Fecha vencimiento');
  const subtotal = decimal_cor(payload.subtotal, 'Subtotal factura');
  const iva = decimal_cor(payload.iva, 'IVA factura');
  const totalEnviado = decimal_cor(payload.total, 'Total factura');
  for (const [label, value] of [['Subtotal', subtotal], ['IVA', iva], ['Total', totalEnviado]]) {
    if (value !== null && value < 0) throw badRequest(`${label} factura no puede ser negativo.`);
  }
  let total = totalEnviado;
  if (subtotal !== null || iva !== null) {
    const calculado = roundAmount_cor((subtotal || 0) + (iva || 0));
    if (totalEnviado !== null && Math.abs(roundAmount_cor(totalEnviado) - calculado) > 0.05) {
      throw badRequest('El Total de la Factura no coincide con Subtotal + IVA.');
    }
    total = calculado;
  }
  return {
    tipo_concepto: tipo,
    id_concepto: idConcepto,
    factura,
    es_provisional:provisional,
    fecha_factura: fechaFactura,
    subtotal,
    iva,
    total,
    estatus_factura: normalizeEstatusFacturaRegistro_cor(payload.estatus_factura),
    fecha_vencimiento: fechaVencimiento
  };
}

function consolidarHitosEstadoCuenta_cor({ sourceRows, facturaRows, pagoRows, relacionPagoRows, movimientos, manual, manualIntegration, seccionD = false, integral=false, aditivaRows=[], fechaCorte }) {
  // Incluir los contramovimientos negativos en el neto. Las referencias de
  // fechas (solo movimientos vigentes) son un conjunto separado del calculo.
  const snap=integral?integralDomain.snapshot({hitos:sourceRows,aditivas:aditivaRows,facturas:facturaRows,movimientos,fecha:fechaCorte}):null;
  // El desglose contractual recibe cobertura, nunca el efectivo excedente.
  const ledger=snap?movimientos.filter(m=>snap.asignaciones.get(String(m.id_rel_pago))>0).map(m=>({...m,importe_aplicado:integralDomain.money(snap.asignaciones.get(String(m.id_rel_pago)))})):movimientos;
  const usableInvoices=snap?facturaRows.filter(f=>deudaDomain.current(f)):facturaRows;
  const paymentMaps = buildPaymentMaps_cor(usableInvoices, manual ? ledger : relacionPagoRows, manual);
  const facturas = snap?facturaRows.map(row=>({...serializeFacturaEstadoCuenta_cor(row),...integralDomain.invoiceFields(snap.invoices.get(String(row.id_factura_cor)))})):paymentMaps.facturaGroups.map(group => {
    const serialized = serializeFacturaGroup_cor(group);
    return manual ? manualIntegration.invoiceFields_cor(serialized, group.row) : serialized;
  });
  const refs = manual ? manualIntegration.dateReferences_cor(ledger) : { payments: pagoRows, relations: relacionPagoRows };
  // En modo manual no recuperar fechas antiguas de Fuente tras una reversion.
  const paymentSourceRows = manual ? sourceRows.map(item => ({ ...item, fecha_pago: null })) : sourceRows;
  const paymentDetailsByHito = buildPaymentDetailsByHito_cor(
    paymentSourceRows,
    paymentMaps.facturaGroups,
    refs.payments,
    refs.relations,
    manual
  );
  const serializedRows = attachPaymentDetailsToHitos_cor(
    paymentSourceRows.map((item) => {
      const id = integerOrNull_cor(item.id_fuente_cor);
      return serializeFuenteEstadoCuenta_cor(
        item,
        paymentMaps.aplicadoPorHito.get(id) || 0,
        paymentMaps.hitosHistoricosSinRelacion.has(id)
      );
    }),
    paymentDetailsByHito
  );
  const physicalRows = attachFacturaRefsToHitos_cor(serializedRows, facturas);
  const detailRows = rollupPartialHitos_cor(physicalRows, paymentDetailsByHito);
  if(snap){
    const groups=new Map(),cut=fechaCorte||require('./cobranza-cor-dashboard.domain').today_cor();
    for(const r of detailRows){
      const k=snap.hitoKey.get(String(r.id_hito_principal??r.id_fuente_cor));
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(r);
    }
    for(const [k,group] of groups){
      const c=snap.conceptos.get(k);
      if(!c)continue;
      const cfg=deudaDomain.fund(c.row,deudaDomain.general(sourceRows));
      const enabled=deudaDomain.yes(c.row.deuda);
      const first=group[0],last=group[group.length-1];
      let cumulative=0;
      group.forEach(r=>{
        const paid=integralDomain.cents(r.pago_contabilizado)||0;
        cumulative+=paid;
        const saldo=c.cobrable==null?null:Math.max(0,c.cobrable-cumulative);
        const pending=r===last?c.saldo:0;
        const ages=c.vencimientos;
        const dated=ages.filter(a=>a.fecha).map(a=>a.fecha).sort();
        const due=dated[0]||null;
        const days=due?Math.round((Date.parse(cut)-Date.parse(due))/86400000):null;
        Object.assign(r,{seccion_d:true,deuda:enabled,fondo_garantia:cfg.activo,porcentaje_fondo_garantia:cfg.porcentaje,
          fondo_garantia_importe:r===first?integralDomain.money(c.fondo):0,
          fondo_garantia_pendiente:r===first?integralDomain.money(c.fondo):0,
          subtotal_cobranza:r===first?integralDomain.money(c.cobrable):null,iva_cobranza:r===first?numberOrNull_cor(c.row.iva):null,total_cobranza:r===first?integralDomain.money(c.cobrable):null,
          pago_cobranza:integralDomain.money(paid),saldo_por_cobrar:integralDomain.money(saldo),saldo_por_cobrar_final:r===first?integralDomain.money(c.saldo):null,
          pendiente_cobranza:integralDomain.money(pending),adeudo_contabilizado:enabled?integralDomain.money(pending):0,
          saldo_a_favor:r===first?integralDomain.money(c.credito):0,fecha_deuda:due,dias_deuda:days,
          estado_deuda:!enabled||c.saldo===0?'SIN ADEUDO':c.saldo==null?'SIN IMPORTE':days===null?'SIN FECHA':days>0?'VENCIDO':'CORRIENTE'});
      });
      first.es_pagado=c.saldo===0;
      first.estatus_factura=c.saldo===0?'Pagado':c.cobertura>0?'Parcial':'No pagado';
      first.pago_consolidado_hito=integralDomain.money(c.cobertura);
      first.saldo_final_hito=integralDomain.money(c.saldo);
      first.vencimientos=c.vencimientos.map(v=>({...v,importe:integralDomain.money(v.importe)}));
    }
  }else if(seccionD) deudaDomain.decorate(detailRows,sourceRows,facturaRows,fechaCorte||require('./cobranza-cor-dashboard.domain').today_cor());
  const summary = buildEstadoCuentaSummary_cor(detailRows);
  return { facturas, physicalRows, detailRows, summary, snap };
}

async function dashboard_cor(query = {}, informationAccess) {
  const ds = require('./cobranza-cor-dashboard.domain');
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const localSnapshot = query.vista === 'local';
  if (query.vista != null && !localSnapshot) throw httpError(400, 'Vista no soportada.');
  const moneda = String(query.moneda ?? (localSnapshot ? 'TODAS' : 'MXN')).trim().toUpperCase();
  if (!ds.CURRENCY_FILTERS_COR.includes(moneda) || (localSnapshot && moneda !== 'TODAS')) {
    throw httpError(400, 'Moneda no soportada para esta vista.');
  }
  const fechaCorte = ds.today_cor();
  if (query.fecha_corte != null && String(query.fecha_corte) !== fechaCorte) {
    throw httpError(400, 'Solo esta disponible el saldo al corte actual.');
  }
  const filtros = Object.fromEntries(['cliente','ppns','supervisor','asesor'].map(k=>[k,cleanText_cor(query[k],200)]));
  const connection = await repository.getConnection_cor();
  let readTransaction = false;
  try {
    const {manual,seccionD,integral}=await estadoCuentaModes_cor(connection);
    const manualIntegration = manual ? require('./cobranza-cor-pagos-manuales.integration') : null;
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    readTransaction = true;
    const allProjects = (await repository.listEstadosCuenta_cor(connection, {}, visibleUserIds)).map(serializeEstadoCuentaMain_cor);
    const projects = ds.filterProjects_cor(allProjects, filtros);
    const rowsByProject = new Map();
    const aditivasByProject=localSnapshot?new Map():null;
    const group = (rows,field) => {
      const map=new Map();
      for(const row of rows){
        const key=ds.key_cor(row[field]);
        if(!map.has(key))map.set(key,[]);
        map.get(key).push(row);
      }
      return map;
    };
    // Un lote de PPNS autorizados, no una solicitud ni consulta por proyecto.
    for(let i=0;i<projects.length;i+=BATCH_SIZE){
      const batch=projects.slice(i,i+BATCH_SIZE);
      const keys=batch.map(p=>p.ppns);
      const [sourceRows,facturaRows,pagoRows,relacionPagoRows,aditivaRows]=await Promise.all([
        repository.listFuenteEstadoCuenta_cor(connection,keys,seccionD,integral),
        repository.listFacturasEstadoCuenta_cor(connection,keys,integral),
        manual?Promise.resolve([]):pagosRepository.listPagosEstadoCuenta_cor(connection,keys),
        manual?Promise.resolve([]):pagosRepository.listRelacionesEstadoCuenta_cor(connection,keys),
        integral?repository.listAditivasEstadoCuenta_cor(connection,keys,true):localSnapshot?repository.listAditivasDashboard_cor(connection,keys):Promise.resolve([])
      ]);
      const movimientos=manual?await manualIntegration.listMovements_cor(connection,keys,integral):[];
      const sourceByProject=group(sourceRows,'id_proyecto_origen');
      const facturaByProject=group(facturaRows,'ppns');
      const pagosByProject=group(pagoRows,'ppns');
      const relacionesByProject=group(relacionPagoRows,'ppns');
      const movimientosByProject=group(movimientos,'ppns');
      const aditivasGrouped=group(aditivaRows,'ppns');
      if(aditivasByProject&&!integral)for(const [key,rows] of aditivasGrouped)aditivasByProject.set(key,rows);
      for(const project of batch){
        const k=ds.key_cor(project.ppns);
        const detail=consolidarHitosEstadoCuenta_cor({
          sourceRows:sourceByProject.get(k)||[],facturaRows:facturaByProject.get(k)||[],
          pagoRows:pagosByProject.get(k)||[],relacionPagoRows:relacionesByProject.get(k)||[],
          movimientos:movimientosByProject.get(k)||[],manual,manualIntegration,seccionD,integral,aditivaRows:aditivasGrouped.get(k)||[],fechaCorte
        });
        if(detail.snap){
          const aging=[],aditivas=[];
          for(const c of detail.snap.conceptos.values()){
            if(c.tipo==='ADITIVA'){
              aditivas.push({moneda:c.moneda,registros:1,monto_total:integralDomain.money(c.cobrable),monto_pagado:integralDomain.money(c.cobertura),pendiente_pago:integralDomain.money(c.saldo),sin_total:c.cobrable==null?1:0,sin_pagado:0,sin_pendiente:c.saldo==null?1:0});
            }
            if(!deudaDomain.yes(c.row.deuda))continue;
            const base={seccion_d:true,moneda:c.moneda,condicion:c.tipo==='HITO'?c.row.condicion:'Aditiva '+(c.row.no_cot||c.id)};
            if(c.saldo==null)aging.push({...base,adeudo_contabilizado:null});
            else for(const v of c.vencimientos)aging.push({...base,adeudo_contabilizado:integralDomain.money(v.importe),fecha_deuda:v.fecha});
          }
          rowsByProject.set(k,aging);
          if(aditivasByProject)aditivasByProject.set(k,aditivas);
        }else rowsByProject.set(k,detail.detailRows);
      }
    }
    const result=localSnapshot
      ? ds.buildDashboardSnapshot_cor({projects,rowsByProject,fechaCorte,aditivasByProject})
      : ds.buildDashboard_cor({projects,rowsByProject,moneda,fechaCorte});
    await connection.commit();
    readTransaction=false;
    return {
      ok:true,source:'aiven',domain:'CORELLIAN',route:ROUTES_COR.dashboard,
      scope_aplicado:visibleUserIds===null?'DOMINIO_COMPLETO':'USUARIOS_VISIBLES',
      catalogos:ds.catalog_cor(allProjects),monedas:[...ds.CURRENCIES_COR],filtros,
      proyectos_consultados:projects.length,
      base:'SALDO_CONTRACTUAL_HITOS',historico_disponible:false,
      pagos_manuales:manual,...result
    };
  }finally{
    try{if(readTransaction)await connection.rollback();}finally{connection.release();}
  }
}

async function listarEstadosCuenta_cor(query = {}, informationAccess) {
  const filters = normalizeEstadosCuentaFilters_cor(query);
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const connection = await repository.getConnection_cor();
  try {
    const rows = await repository.listEstadosCuenta_cor(connection, filters, visibleUserIds);
    const data = rows.map(serializeEstadoCuentaMain_cor);
    return {
      ok: true,
      source: 'aiven',
      domain: 'CORELLIAN',
      route: ROUTES_COR.estados_cuenta,
      source_table: repository.TABLES_COR.fuente,
      grouped_by: 'PPNS',
      scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES',
      total: data.length,
      filtros: { q: filters.buscar, anio: filters.anio, contractual: filters.contractual },
      data
    };
  } finally {
    connection.release();
  }
}

async function detalleEstadoCuenta_cor(ppnsValue, informationAccess) {
  const ppns = requiredText_cor(ppnsValue, 'ppns', 100);
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const connection = await repository.getConnection_cor();
  let readTransaction = false;
  try {
    const {manual,seccionD,integral}=await estadoCuentaModes_cor(connection);
    const manualIntegration = manual ? require('./cobranza-cor-pagos-manuales.integration') : null;
    if (manual) {
      await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
      readTransaction = true;
    }
    const row = await repository.getEstadoCuentaByPpns_cor(connection, ppns, visibleUserIds);
    if (!row) throw httpError(404, 'PPNS no encontrado o fuera del alcance autorizado.');
    const project = serializeEstadoCuentaMain_cor(row);
    const [sourceRows, facturaRows, aditivaRows, pagoRows, relacionPagoRows] = await Promise.all([
      repository.listFuenteEstadoCuenta_cor(connection, ppns, seccionD, integral),
      repository.listFacturasEstadoCuenta_cor(connection, ppns, integral),
      repository.listAditivasEstadoCuenta_cor(connection, project.ppns, integral),
      manual ? Promise.resolve([]) : pagosRepository.listPagosEstadoCuenta_cor(connection, project.ppns),
      manual ? Promise.resolve([]) : pagosRepository.listRelacionesEstadoCuenta_cor(connection, project.ppns)
    ]);
    const movimientos = manual ? await manualIntegration.listMovements_cor(connection, project.ppns, integral) : [];
    const { facturas, physicalRows, detailRows, summary, snap } = consolidarHitosEstadoCuenta_cor({
      sourceRows, facturaRows, pagoRows, relacionPagoRows, movimientos, manual, manualIntegration, seccionD, integral, aditivaRows
    });
    const cerrado=integral&&sourceRows.some(h=>Number(h.edo_cuenta_cerrado)===1);
    const puedeEditar = !cerrado&&manual && await manualIntegration.canEdit_cor({ actor: informationAccess?.actor_user_id, informationAccess, connection });
    if (readTransaction) { await connection.commit(); readTransaction = false; }
    return {
      ok: true,
      seccion_d: seccionD,
      integral:{habilitado:!!snap,cerrado:!!cerrado,motivos_cierre:snap?integralDomain.closingReasons(snap,movimientos):[],creditos:snap?[...snap.creditos.values()].filter(v=>v.disponible>0).map(v=>({id_rel_pago:v.row.id_rel_pago,id_factura_cor:v.invoice.row.id_factura_cor,moneda:v.invoice.concept.moneda,factura:v.invoice.row.factura,disponible:integralDomain.money(v.disponible)})):[]},
      pagos_manuales: { habilitado: true, estructura_lista: manual, puede_editar: puedeEditar, movimientos },
      source: 'aiven',
      domain: 'CORELLIAN',
      route: ROUTES_COR.estado_cuenta_detalle,
      scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES',
      proyecto: project,
      resumen: summary,
      calidad: buildEstadoCuentaQuality_cor(detailRows),
      estado_cuenta: detailRows,
      aditivas: aditivaRows.map(row=>{
        const a=serializeAditivaEstadoCuenta_cor(row);
        const c=snap?.conceptos.get(integralDomain.conceptKey('ADITIVA',row.id_aditiva_cor));
        return c?{...a,id_aditiva_cor:row.id_aditiva_cor,monto_total:integralDomain.money(c.cobrable),monto_pagado:integralDomain.money(c.cobertura),pendiente_pago:integralDomain.money(c.saldo),saldo_a_favor:integralDomain.money(c.credito),fondo_garantia:deudaDomain.yes(row.fondo_garantia),porcentaje_fondo_garantia:Number(row.porcentaje_fondo_garantia||0),fondo_garantia_importe:integralDomain.money(c.fondo),fondo_garantia_pendiente:integralDomain.money(c.fondo),deuda:deudaDomain.yes(row.deuda),conciliacion:c.errores}:a;
      }),
      facturas,
      pagos: pagoRows.map((item) => serializePagoEstadoCuenta_cor(item, relacionPagoRows)),
      relaciones_pagos: relacionPagoRows.map((item) => ({
        id_factura_cor: integerOrNull_cor(item.id_factura_cor),
        id_pago_cor: integerOrNull_cor(item.id_pago_cor),
        importe_aplicado: numberOrNull_cor(item.importe_aplicado)
      })),
      facturacion_catalogo: {
        // Solo conceptos reales: un renglon derivado nunca es facturable por si mismo.
        hitos: physicalRows.map(row=>{const a=serializeFacturaHitoCatalogo_cor(row);const c=snap?.conceptos.get(snap.hitoKey.get(String(row.id_fuente_cor)));return snap?{...a,puede_facturar:!!c&&c.saldo>0&&!c.errores.length,saldo_por_cobrar:integralDomain.money(c?.saldo)}:a;}),
        aditivas: aditivaRows.map(row=>{const a=serializeFacturaAditivaCatalogo_cor(row);const c=snap?.conceptos.get(integralDomain.conceptKey('ADITIVA',row.id_aditiva_cor));return snap?{...a,puede_facturar:!!c&&c.saldo>0&&!c.errores.length,saldo_por_cobrar:integralDomain.money(c?.saldo)}:a;})
      }
    };
  } finally {
    try { if (readTransaction) await connection.rollback(); } finally { connection.release(); }
  }
}

/* [Aster | 2026-09-30 | ASTER-MG | COBRANZA COR FASE 3 CONSOLIDACION CREAR EDITAR V001] */

function serializeEstadoCuentaProyectoForm_cor(row) {
  return {
    ppns: cleanText_cor(row?.ppns),
    proyecto: cleanText_cor(row?.proyecto),
    cliente: cleanText_cor(row?.cliente),
    contractual: cleanText_cor(row?.contractual),
    supervisor: cleanText_cor(row?.supervisor_iniciales ?? row?.supervisor),
    asesor: cleanText_cor(row?.asesor_iniciales ?? row?.asesor),
    administrativo: cleanText_cor(row?.administrativo_iniciales ?? row?.administrativo),
    equipos_total: integerOrNull_cor(row?.equipos_total) || 0,
    anios: Array.isArray(row?.anios) ? row.anios : splitDashValues_cor(row?.anios).map(Number).filter(Number.isInteger)
  };
}

function serializeEstadoCuentaEquipoDisponible_cor(row) {
  return {
    id_ins_fl: integerOrNull_cor(row?.id_ins_fl),
    ppns: cleanText_cor(row?.ppns),
    referencia_sitio: cleanText_cor(row?.referencia_sitio),
    capacidad_kg: cleanText_cor(row?.capacidad_kg),
    numero_desembarques: cleanText_cor(row?.numero_desembarques),
    estatus: cleanText_cor(row?.estatus),
    estatus_produccion: cleanText_cor(row?.estatus_produccion),
    estatus_equipo_entrega: cleanText_cor(row?.estatus_equipo_entrega)
  };
}

function serializeEstadoCuentaLogOps_cor(row) {
  return {
    id_log_ops: integerOrNull_cor(row?.id_log_ops),
    ppns: cleanText_cor(row?.ppns),
    ph_ns: cleanText_cor(row?.ph_ns),
    no_control: cleanText_cor(row?.no_control),
    marca: cleanText_cor(row?.marca),
    estatus: cleanText_cor(row?.estatus),
    cantidad: integerOrNull_cor(row?.cantidad)
  };
}

function serializeEstadoCuentaEquipoRelacion_cor(row) {
  return {
    id_equipo_cor: integerOrNull_cor(row?.id_equipo_cor),
    ppns: cleanText_cor(row?.ppns),
    id_ins_fl: integerOrNull_cor(row?.id_ins_fl),
    id_log_ops: integerOrNull_cor(row?.id_log_ops),
    orden: integerOrNull_cor(row?.orden),
    ubicacion_torre: cleanText_cor(row?.ubicacion_torre),
    activo: Number(row?.activo) === 1,
    referencia_sitio: cleanText_cor(row?.referencia_sitio),
    capacidad_kg: cleanText_cor(row?.capacidad_kg),
    numero_desembarques: cleanText_cor(row?.numero_desembarques),
    estatus: cleanText_cor(row?.estatus_equipo_entrega ?? row?.ins_fl_estatus),
    ph_ns: cleanText_cor(row?.ph_ns),
    no_control: cleanText_cor(row?.no_control),
    marca: cleanText_cor(row?.marca),
    log_ops_estatus: cleanText_cor(row?.log_ops_estatus)
  };
}

async function catalogoCrearEstadoCuenta_cor(query = {}, informationAccess) {
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const requestedPpns = cleanText_cor(query?.ppns, 100);
  const connection = await repository.getConnection_cor();
  try {
    const seccionD = await seccionDMode_cor(connection);
    const projectRows = await repository.listCrearEstadoCuentaProyectos_cor(connection, visibleUserIds);
    const proyectos = projectRows.map(serializeEstadoCuentaProyectoForm_cor);
    if (!requestedPpns) {
      return {
        ok: true,
        seccion_d: seccionD,
        source: 'aiven',
        domain: 'CORELLIAN',
        route: ROUTES_COR.estado_cuenta_crear_catalogo,
        scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES',
        proyectos
      };
    }

    if (!await repository.canAccessPpns_cor(connection, requestedPpns, visibleUserIds)) {
      throw httpError(403, 'El PPNS queda fuera de tu alcance autorizado.');
    }
    if (await repository.existeFuentePpns_cor(connection, requestedPpns)) {
      throw httpError(409, 'El PPNS ya cuenta con un Estado de Cuenta activo.');
    }

    const selectedRows = await repository.listCrearEstadoCuentaProyectos_cor(connection, visibleUserIds, requestedPpns);
    const project = selectedRows.length ? serializeEstadoCuentaProyectoForm_cor(selectedRows[0]) : null;
    if (!project || !project.ppns) {
      throw httpError(404, 'El PPNS no existe en Instalaciones o no está disponible para crear Estado de Cuenta.');
    }

    const [equipmentRows, logOpsRows] = await Promise.all([
      repository.listCrearEstadoCuentaEquipos_cor(connection, requestedPpns),
      repository.listCrearEstadoCuentaLogOps_cor(connection, requestedPpns)
    ]);

    return {
      ok: true,
      seccion_d: seccionD,
      source: 'aiven',
      domain: 'CORELLIAN',
      route: ROUTES_COR.estado_cuenta_crear_catalogo,
      scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES',
      proyectos,
      seleccion: {
        proyecto: project,
        equipos: equipmentRows.map(serializeEstadoCuentaEquipoDisponible_cor),
        log_ops: logOpsRows.map(serializeEstadoCuentaLogOps_cor)
      }
    };
  } finally {
    connection.release();
  }
}

async function formularioEstadoCuenta_cor(ppnsValue, informationAccess) {
  const ppns = requiredText_cor(ppnsValue, 'ppns', 100);
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const connection = await repository.getConnection_cor();
  try {
    const row = await repository.getEstadoCuentaByPpns_cor(connection, ppns, visibleUserIds);
    if (!row) throw httpError(404, 'PPNS no encontrado o fuera del alcance autorizado.');

    const {manual,seccionD,integral}=await estadoCuentaModes_cor(connection);
    const [sourceRows, equipmentRows, logOpsRows, relationRows, partidaRows, facturaRows, relacionPagoRows] = await Promise.all([
      repository.listFuenteEstadoCuenta_cor(connection, ppns, seccionD, integral),
      repository.listCrearEstadoCuentaEquipos_cor(connection, ppns),
      repository.listCrearEstadoCuentaLogOps_cor(connection, ppns),
      repository.listEquiposEstadoCuenta_cor(connection, ppns),
      repository.listPartidasEstadoCuenta_cor(connection, ppns),
      repository.listFacturasEstadoCuenta_cor(connection, ppns, integral),
      manual ? require('./cobranza-cor-pagos-manuales.integration').listMovements_cor(connection, ppns,integral) : pagosRepository.listRelacionesEstadoCuenta_cor(connection, ppns)
    ]);
    if (!sourceRows.length) throw httpError(404, 'El PPNS no tiene un Estado de Cuenta activo para editar.');
    if(integral&&sourceRows.some(h=>Number(h.edo_cuenta_cerrado)===1))throw httpError(409,'Estado de Cuenta cerrado; solo consulta.');

    const project = serializeEstadoCuentaMain_cor(row);
    const ivaGeneral = resolveIvaGeneralFromRows_cor(sourceRows);
    const paymentMaps = buildPaymentMaps_cor(facturaRows, relacionPagoRows, manual);
    const lockedHitos=deudaDomain.lockedHitoIds(sourceRows,facturaRows);
    const formRows=attachFacturaRefsToHitos_cor(sourceRows.map((item) => {
        const id = integerOrNull_cor(item.id_fuente_cor);
        return serializeFuenteEstadoCuenta_cor(
          item,
          paymentMaps.aplicadoPorHito.get(id) || 0,
          paymentMaps.hitosHistoricosSinRelacion.has(id)
        );
      }), paymentMaps.facturaGroups.map((group) => group.row));
    for(const item of formRows)item.bloqueado_por_factura=lockedHitos.has(String(item.id_fuente_cor));
    if(integral){
      const aditivas=await repository.listAditivasEstadoCuenta_cor(connection,ppns,true);
      const snap=integralDomain.snapshot({hitos:sourceRows,facturas:facturaRows,aditivas,movimientos:relacionPagoRows});
      const g=deudaDomain.general(sourceRows);
      for(const item of formRows){
        const c=snap.conceptos.get(snap.hitoKey.get(String(item.id_fuente_cor)));
        if(!c)continue;
        const cfg=deudaDomain.fund(c.row,g);
        Object.assign(item,{deuda:deudaDomain.yes(c.row.deuda),fecha_promesa_pago:c.row.fecha_promesa_pago,
          tiene_factura_vigente:c.facturas.length>0,fondo_garantia:cfg.activo,porcentaje_fondo_garantia:cfg.porcentaje,
          fondo_garantia_general:g.activo,porcentaje_fondo_garantia_general:g.porcentaje,fondo_garantia_individual:deudaDomain.individual(c.row,g),
          id_hito_principal:String(c.id)===String(item.id_fuente_cor)?null:c.id,saldo_por_cobrar_final:integralDomain.money(c.saldo),pago_total:integralDomain.money(c.cobertura)});
      }
    }else if(seccionD){
      const decorated=deudaDomain.decorate(rollupPartialHitos_cor(formRows),sourceRows,facturaRows,require('./cobranza-cor-dashboard.domain').today_cor());
      const map=new Map(decorated.filter(row=>row.id_fuente_cor!=null).map(row=>[row.id_fuente_cor,row]));
      for(const item of formRows){
        const value=map.get(item.id_fuente_cor);
        if(!value)continue;
        for(const field of ['deuda','fecha_promesa_pago','tiene_factura_vigente','fondo_garantia','porcentaje_fondo_garantia','fondo_garantia_general','porcentaje_fondo_garantia_general','fondo_garantia_individual','id_hito_principal','saldo_por_cobrar_final']) item[field]=value[field]??null;
      }
    }
    return {
      ok: true,
      source: 'aiven',
      domain: 'CORELLIAN',
      route: ROUTES_COR.estado_cuenta_formulario,
      scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES',
      ppns,
      proyecto: {
        ...project,
        equipos_total: equipmentRows.length
      },
      hitos: formRows,
      seccion_d: seccionD,
      ...(seccionD ? { fondo_general: deudaDomain.general(sourceRows) } : {}),
      iva_general_pct: ivaGeneral.value,
      iva_general_mixed: ivaGeneral.mixed,
      partidas: partidaRows.map(serializeEstadoCuentaPartida_cor),
      equipos_disponibles: equipmentRows.map(serializeEstadoCuentaEquipoDisponible_cor),
      equipos_relacionados: relationRows.map(serializeEstadoCuentaEquipoRelacion_cor),
      log_ops: logOpsRows.map(serializeEstadoCuentaLogOps_cor)
    };
  } finally {
    connection.release();
  }
}

function optionalPositiveId_cor(value, fieldName) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  return positiveId_cor(value, fieldName);
}

function optionalYearForm_cor(value, fieldName) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  return year_cor(value, fieldName);
}

function activePartidaTotals_cor(partidas) {
  const totals = new Map();
  (Array.isArray(partidas) ? partidas : []).forEach((partida) => {
    if (!partida || partida.eliminar === true) return;
    const currency = String(partida.moneda || '').trim().toUpperCase();
    const amount = numberOrNull_cor(partida.monto_base);
    if (!currency || amount === null) return;
    totals.set(currency, roundAmount_cor((totals.get(currency) || 0) + amount));
  });
  return totals;
}

function applyHitoFinancialRules_cor(input) {
  if (!input || input.partidas_presentes !== true) return input;
  const totals = activePartidaTotals_cor(input.partidas);
  const percentageByCurrency = new Map([...totals.keys()].map((currency) => [currency, 0]));

  input.hitos.forEach((hito, index) => {
    if (!hito || hito.eliminar === true) return;
    const fila = index + 1;
    const currency = String(hito.moneda || '').trim().toUpperCase() || null;
    if (!currency) {
      if (hito.porcentaje !== null) throw badRequest(`Selecciona la moneda del hito ${fila} para aplicar su porcentaje.`);
      hito.subtotal = null;
      hito.iva = null;
      hito.total = null;
      return;
    }
    if (!totals.has(currency)) {
      throw badRequest(`La moneda ${currency} del hito ${fila} no existe entre las Partidas de General.`);
    }
    if (hito.porcentaje === null) {
      hito.subtotal = null;
      hito.iva = null;
      hito.total = null;
      return;
    }

    percentageByCurrency.set(currency, (percentageByCurrency.get(currency) || 0) + hito.porcentaje);
    const subtotal = roundAmount_cor(totals.get(currency) * hito.porcentaje);
    hito.subtotal = subtotal;
    if (input.iva_general_pct_present === true && input.iva_general_pct !== null) {
      hito.iva = roundAmount_cor(subtotal * input.iva_general_pct);
      hito.total = roundAmount_cor(subtotal + hito.iva);
    } else {
      hito.iva = null;
      hito.total = null;
    }
  });

  for (const [currency] of totals) {
    const totalPct = percentageByCurrency.get(currency) || 0;
    if (Math.abs(totalPct - 1) > 0.000001) {
      const display = Math.round(totalPct * 1000000) / 10000;
      throw badRequest(`Los porcentajes de los hitos en ${currency} deben sumar exactamente 100%. Actualmente suman ${display}%.`);
    }
  }
  return input;
}

function normalizeEstadoCuentaMutation_cor(payload, mode) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw badRequest('El cuerpo del Estado de Cuenta debe ser un objeto JSON.');
  }

  const ppns = requiredText_cor(payload.ppns, 'PPNS', 100);
  const proyecto = cleanText_cor(payload.proyecto, 255) || '';
  const cliente = cleanText_cor(payload.cliente, 500) || '';
  const contractual = cleanText_cor(payload.contractual, 150);
  if (!Array.isArray(payload.hitos) || !payload.hitos.length) {
    throw badRequest('Agrega al menos un hito de cobranza.');
  }

  const firstActiveRawHito = payload.hitos.find((raw) => !(
    raw?.eliminar === true ||
    raw?.eliminar === 1 ||
    String(raw?.eliminar || '').toLowerCase() === 'true'
  )) || null;
  const fondoGarantiaRaw = payload.fondo_garantia !== undefined
    ? payload.fondo_garantia
    : firstActiveRawHito?.fondo_garantia;
  const porcentajeFondoGarantiaRaw = payload.porcentaje_fondo_garantia !== undefined
    ? payload.porcentaje_fondo_garantia
    : firstActiveRawHito?.porcentaje_fondo_garantia;
  const fondoGarantia = boolean_cor(fondoGarantiaRaw, 'Fondo de garantia', 0);
  let porcentajeFondoGarantia = percentage01_cor(
    porcentajeFondoGarantiaRaw,
    'Porcentaje de fondo de garantia'
  );
  if (fondoGarantia !== 1) porcentajeFondoGarantia = 0;
  if (fondoGarantia === 1 && porcentajeFondoGarantia === null) porcentajeFondoGarantia = 0;
  if (fondoGarantia === 1 && porcentajeFondoGarantia > 0.10) {
    throw httpError(
      422,
      'El Fondo de Garantia supera el tope de 10%. Requiere autorizacion antes de guardar.',
      {
        maximo_sin_autorizacion_pct: 10,
        porcentaje_solicitado_pct: Math.round(porcentajeFondoGarantia * 10000) / 100
      },
      'FONDO_GARANTIA_AUTORIZACION_REQUERIDA'
    );
  }

  const ivaGeneralPresent = Object.prototype.hasOwnProperty.call(payload, 'iva_general_pct');
  const ivaGeneralPct = ivaGeneralPresent
    ? normalizeIvaGeneralPct_cor(payload.iva_general_pct, 'IVA general')
    : undefined;

  const hitos = payload.hitos.map((raw, index) => {
    const fila = index + 1;
    const idFuenteCor = optionalPositiveId_cor(raw?.id_fuente_cor, `id_fuente_cor del hito ${fila}`);
    const eliminar = raw?.eliminar === true || raw?.eliminar === 1 || String(raw?.eliminar || '').toLowerCase() === 'true';
    if (eliminar) {
      if (!idFuenteCor) throw badRequest(`El hito ${fila} no puede eliminarse porque no tiene id_fuente_cor.`);
      return { id_fuente_cor: idFuenteCor, eliminar: true };
    }

    const porcentaje = percentage01_cor(raw?.porcentaje, `Porcentaje del hito ${fila}`);
    const monedaRaw = cleanText_cor(raw?.moneda, 10);
    const moneda = monedaRaw ? monedaRaw.toUpperCase() : null;
    const subtotal = decimal_cor(raw?.subtotal, `Subtotal del hito ${fila}`);
    const iva = decimal_cor(raw?.iva, `IVA del hito ${fila}`);
    const total = decimal_cor(raw?.total, `Total del hito ${fila}`);

    const condicion = cleanText_cor(raw?.condicion, 500);

    return {
      id_fuente_cor: idFuenteCor,
      eliminar: false,
      deuda: raw?.deuda==null?null:boolean_cor(raw.deuda,'Deuda'),
      fecha_promesa_pago: date_cor(raw?.fecha_promesa_pago,'Fecha de promesa de pago'),
      fondo_garantia_individual: raw?.fondo_garantia_individual==null?null:boolean_cor(raw.fondo_garantia_individual,'Fondo individual'),
      fondo_garantia: raw?.fondo_garantia==null?null:boolean_cor(raw.fondo_garantia,'Fondo del hito'),
      porcentaje_fondo_garantia: percentage01_cor(raw?.porcentaje_fondo_garantia,'Porcentaje de fondo del hito'),
      orden_hito: integer_cor(raw?.orden_hito ?? fila, `Orden del hito ${fila}`, { min: 1 }),
      porcentaje,
      condicion,
      moneda,
      subtotal,
      iva,
      total,
      fecha_vencimiento: date_cor(raw?.fecha_vencimiento, `Fecha de vencimiento del hito ${fila}`),
      condiciones_pago_dias: integer_cor(raw?.condiciones_pago_dias, `Condiciones de pago del hito ${fila}`, { min: 0 }),
      dias_vencimiento: integer_cor(raw?.dias_vencimiento, `Días de vencimiento del hito ${fila}`),
      estimado_pago: cleanText_cor(raw?.estimado_pago, 100),
      fecha_programada: date_cor(raw?.fecha_programada, `Fecha programada del hito ${fila}`),
      fecha_notificada: date_cor(raw?.fecha_notificada, `Fecha notificada del hito ${fila}`),
      anio_proyecto: optionalYearForm_cor(raw?.anio_proyecto, `Año del proyecto del hito ${fila}`)
    };
  });

  if (!hitos.some((row) => row.eliminar !== true)) {
    throw badRequest('El Estado de Cuenta debe conservar al menos un hito activo.');
  }

  const partidasPresentes = Array.isArray(payload.partidas);
  const partidasRaw = partidasPresentes ? payload.partidas : [];
  const partidas = partidasRaw.map((raw, index) => {
    const fila = index + 1;
    const idPartidaCor = optionalPositiveId_cor(raw?.id_partida_cor, `id_partida_cor de la partida ${fila}`);
    const eliminar = raw?.eliminar === true || raw?.eliminar === 1 || String(raw?.eliminar || '').toLowerCase() === 'true';
    if (eliminar) {
      if (!idPartidaCor) throw badRequest(`La partida ${fila} no puede eliminarse porque no tiene id_partida_cor.`);
      return { id_partida_cor: idPartidaCor, eliminar: true };
    }
    const moneda = cleanText_cor(raw?.moneda, 3)?.toUpperCase() || null;
    if (!moneda || !PARTIDA_CURRENCIES_COR.has(moneda)) {
      throw badRequest(`La moneda de la partida ${fila} debe ser MXN, USD o EUR.`);
    }
    const montoBase = decimal_cor(raw?.monto_base, `Monto base de la partida ${fila}`);
    if (montoBase === null || montoBase < 0) {
      throw badRequest(`El monto base de la partida ${fila} debe ser numerico y mayor o igual a 0.`);
    }
    return {
      id_partida_cor: idPartidaCor,
      eliminar: false,
      orden: integer_cor(raw?.orden ?? fila, `Orden de la partida ${fila}`, { min: 1 }),
      moneda,
      monto_base: roundAmount_cor(montoBase)
    };
  });

  const equiposRaw = Array.isArray(payload.equipos) ? payload.equipos : [];
  const equipos = equiposRaw.map((raw, index) => {
    const fila = index + 1;
    const idEquipoCor = optionalPositiveId_cor(raw?.id_equipo_cor, `id_equipo_cor del equipo ${fila}`);
    const idInsFl = optionalPositiveId_cor(raw?.id_ins_fl, `id_ins_fl del equipo ${fila}`);
    const idLogOps = optionalPositiveId_cor(raw?.id_log_ops, `id_log_ops del equipo ${fila}`);
    const activo = !(raw?.activo === false || raw?.activo === 0 || String(raw?.activo || '').toLowerCase() === 'false');
    if (activo && !idInsFl) throw badRequest(`El equipo ${fila} activo requiere id_ins_fl.`);
    return {
      id_equipo_cor: idEquipoCor,
      id_ins_fl: idInsFl,
      id_log_ops: idLogOps,
      orden: integer_cor(raw?.orden ?? fila, `Orden del equipo ${fila}`, { min: 1 }),
      ubicacion_torre: cleanText_cor(raw?.ubicacion_torre, 255),
      activo: activo ? 1 : 0
    };
  });

  const activeInsFlIds = new Set();
  equipos.forEach((equipment, index) => {
    if (equipment.activo !== 1) return;
    if (activeInsFlIds.has(equipment.id_ins_fl)) {
      throw badRequest(`El id_ins_fl ${equipment.id_ins_fl} esta repetido entre los equipos activos.`);
    }
    activeInsFlIds.add(equipment.id_ins_fl);
  });

  const normalized = {
    ppns,
    proyecto,
    cliente,
    contractual,
    fondo_garantia: fondoGarantia,
    porcentaje_fondo_garantia: porcentajeFondoGarantia,
    seccion_d: payload.seccion_d===true,
    iva_general_pct_present: ivaGeneralPresent,
    iva_general_pct: ivaGeneralPct,
    partidas_presentes: partidasPresentes,
    partidas,
    hitos,
    equipos
  };
  return applyHitoFinancialRules_cor(normalized);
}

async function configurarHitosD_cor(connection,input,editing){
  const ready=await seccionDMode_cor(connection);
  if(!ready){if(input.seccion_d)throw httpError(409,'La estructura de Seccion D aun no esta disponible.');return;}
  const previous=editing?await repository.listFuenteEstadoCuenta_cor(connection,input.ppns,true):[];
  const previousById=new Map(previous.map(row=>[Number(row.id_fuente_cor),row]));
  // Un cliente anterior no puede borrar las excepciones individuales ni los checks.
  if(!input.seccion_d){
    if(previous.some(row=>row.fondo_garantia_general!=null||row.deuda!=null))throw httpError(409,'Recarga BLT NOW antes de editar los hitos de Cobranza.');
    return;
  }
  const invoiceRows=editing?await repository.listFacturasEstadoCuenta_cor(connection,input.ppns):[];
  const oldGeneral=deudaDomain.general(previous),oldIndex=deudaDomain.invoiceIndex(previous,invoiceRows);
  const g=deudaDomain.config(input.fondo_garantia,input.porcentaje_fondo_garantia);
  const active=input.hitos.filter(row=>!row.eliminar),parent=deudaDomain.parents(active);
  const settings=new Map();
  for(const h of active){
    if(parent.has(h))continue;
    const old=previousById.get(h.id_fuente_cor);
    const oldFund=old?deudaDomain.fund(old,oldGeneral):deudaDomain.config(false,0);
    const override=h.fondo_garantia_individual===1;
    if(override&&h.fondo_garantia===1&&(h.porcentaje_fondo_garantia===null||h.porcentaje_fondo_garantia<=0))throw badRequest('Captura el porcentaje del Fondo de Garantia individual.');
    const cfg=override?deudaDomain.config(h.fondo_garantia,h.porcentaje_fondo_garantia):g;
    if(cfg.porcentaje>0.10||cfg.porcentaje<0)throw httpError(422,'El Fondo de Garantia supera el tope de 10%. Requiere autorizacion.');
    const invoiceList=oldIndex.grouped.get(String(h.id_fuente_cor))||[];
    let deuda=h.deuda;
    if(oldFund.activo&&!cfg.activo)deuda=1;
    if(deuda===1&&!invoiceList.length&&!h.fecha_promesa_pago)throw badRequest('La deuda sin factura vigente requiere fecha de promesa de pago.');
    settings.set(h,{deuda,fecha_promesa_pago:h.fecha_promesa_pago,fondo_garantia:cfg.activo?1:0,porcentaje_fondo_garantia:cfg.porcentaje,
      fondo_garantia_general:g.activo?1:0,porcentaje_fondo_garantia_general:g.porcentaje,fondo_garantia_individual:override?1:0});
  }
  for(const h of active){h.seccion_d_record=settings.get(parent.get(h)||h);}
}
async function activarDeudaFactura_cor(connection,ppns,id,cache){
  if(!cache.has(ppns))cache.set(ppns,await repository.listFuenteEstadoCuenta_cor(connection,ppns,true));
  const rows=cache.get(ppns),row=rows.find(x=>Number(x.id_fuente_cor)===Number(id));
  if(!row)return;
  const root=deudaDomain.parents(rows).get(row)||row;
  await repository.updateFuenteEstadoCuenta_cor(connection,Number(root.id_fuente_cor),ppns,{deuda:1});
}

function fuenteMutationRecord_cor(input, hito) {
  const record = {
    proyecto: input.proyecto,
    cliente: input.cliente,
    contractual: input.contractual,
    porcentaje: hito.porcentaje,
    fondo_garantia: input.fondo_garantia,
    porcentaje_fondo_garantia: input.porcentaje_fondo_garantia,
    condicion: hito.condicion,
    moneda: hito.moneda,
    subtotal: hito.subtotal,
    iva: hito.iva,
    total: hito.total,
    fecha_vencimiento: hito.fecha_vencimiento,
    condiciones_pago_dias: hito.condiciones_pago_dias,
    dias_vencimiento: hito.dias_vencimiento,
    estimado_pago: hito.estimado_pago,
    orden_hito: hito.orden_hito,
    fecha_programada: hito.fecha_programada,
    fecha_notificada: hito.fecha_notificada,
    anio_proyecto: hito.anio_proyecto,
    activo: 1
  };
  if (input.iva_general_pct_present === true) record.iva_general_pct = input.iva_general_pct;
  if(hito.seccion_d_record) Object.assign(record,hito.seccion_d_record);
  return record;
}


async function validateEstadoCuentaEquipos_cor(connection, input) {
  const equipmentRows = await repository.listCrearEstadoCuentaEquipos_cor(connection, input.ppns);
  const validInsFl = new Set(equipmentRows.map((row) => Number(row.id_ins_fl)).filter(Number.isInteger));
  const logOpsRows = await repository.listCrearEstadoCuentaLogOps_cor(connection, input.ppns);
  const validLogOps = new Set(logOpsRows.map((row) => Number(row.id_log_ops)).filter(Number.isInteger));

  input.equipos.forEach((equipment) => {
    if (equipment.activo === 1 && !validInsFl.has(equipment.id_ins_fl)) {
      throw badRequest(`El id_ins_fl ${equipment.id_ins_fl} no pertenece al PPNS seleccionado.`);
    }
    if (equipment.activo === 1 && equipment.id_log_ops !== null && !validLogOps.has(equipment.id_log_ops)) {
      throw badRequest(`El id_log_ops ${equipment.id_log_ops} no pertenece al PPNS seleccionado.`);
    }
  });
  return { equipmentRows, logOpsRows };
}

async function crearEstadoCuenta_cor(payload, informationAccess, actorUserIdValue) {
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const input = normalizeEstadoCuentaMutation_cor(payload, 'create');
  const actorUserId = positiveId_cor(actorUserIdValue, 'actorUserId');
  const connection = await repository.getConnection_cor();
  try {
    if (!await repository.canAccessPpns_cor(connection, input.ppns, visibleUserIds)) {
      throw httpError(403, 'El PPNS queda fuera de tu alcance autorizado.');
    }

    await connection.beginTransaction();
    try {
      const locked = await repository.lockCrearEstadoCuentaPpns_cor(connection, input.ppns);
      if (!locked.length) throw httpError(404, 'El PPNS no existe o no tiene equipos activos en Instalaciones.');
      if (await repository.existeFuentePpns_cor(connection, input.ppns)) {
        throw httpError(409, 'El PPNS ya cuenta con un Estado de Cuenta activo.');
      }

      const projectRows = await repository.listCrearEstadoCuentaProyectos_cor(connection, visibleUserIds, input.ppns);
      if (!projectRows.length) throw httpError(404, 'No fue posible resolver los datos del PPNS en Instalaciones.');
      if (input.equipos.length) await validateEstadoCuentaEquipos_cor(connection, input);

      await configurarHitosD_cor(connection,input,false);
      for (const hito of input.hitos) {
        if (hito.eliminar) continue;
        await repository.insertRecord_cor(connection, repository.TABLES_COR.fuente, {
          id_proyecto_origen: input.ppns,
          ...fuenteMutationRecord_cor(input, hito)
        });
      }

      if (input.partidas_presentes) {
        for (const partida of input.partidas) {
          if (partida.eliminar) continue;
          await repository.insertRecord_cor(connection, repository.TABLES_COR.partidas, {
            ppns: input.ppns,
            orden: partida.orden,
            moneda: partida.moneda,
            monto_base: partida.monto_base,
            activo: 1,
            created_by: actorUserId,
            updated_by: actorUserId
          });
        }
      }

      for (const equipment of input.equipos) {
        if (equipment.activo !== 1) continue;
        await repository.insertRecord_cor(connection, repository.TABLES_COR.equipos, {
          ppns: input.ppns,
          id_ins_fl: equipment.id_ins_fl,
          id_log_ops: equipment.id_log_ops,
          orden: equipment.orden,
          ubicacion_torre: equipment.ubicacion_torre,
          activo: 1,
          created_by: actorUserId,
          updated_by: actorUserId
        });
      }

      await connection.commit();
      return {
        ok: true,
        source: 'aiven',
        domain: 'CORELLIAN',
        route: ROUTES_COR.estado_cuenta_crear,
        ppns: input.ppns,
        proyecto: input.proyecto,
        hitos_creados: input.hitos.filter((row) => !row.eliminar).length,
        partidas_creadas: input.partidas_presentes ? input.partidas.filter((row) => !row.eliminar).length : 0,
        equipos_relacionados: input.equipos.filter((row) => row.activo === 1).length
      };
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      throw error;
    }
  } finally {
    connection.release();
  }
}

async function actualizarEstadoCuenta_cor(ppnsValue, payload, informationAccess, actorUserIdValue) {
  const ppns = requiredText_cor(ppnsValue, 'ppns', 100);
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const input = normalizeEstadoCuentaMutation_cor({ ...(payload || {}), ppns }, 'edit');
  const actorUserId = positiveId_cor(actorUserIdValue, 'actorUserId');
  const connection = await repository.getConnection_cor();
  try {
    const current = await repository.getEstadoCuentaByPpns_cor(connection, ppns, visibleUserIds);
    if (!current) throw httpError(404, 'PPNS no encontrado o fuera del alcance autorizado.');

    if(await integralService.ready(connection,repository))await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    try {
      const lockedFuente = await repository.lockFuenteEstadoCuentaPpns_cor(connection, ppns);
      if (!lockedFuente.length) throw httpError(404, 'El PPNS no tiene un Estado de Cuenta activo para editar.');
      const validFuenteIds = new Set(lockedFuente.map((row) => Number(row.id_fuente_cor)).filter(Number.isInteger));
      // El alta de facturas usa el mismo bloqueo de fuente, para que una
      // factura no quede asociada a un hito eliminado o modificado a la vez.
      const integral=await integralService.ready(connection,repository);
      const stateIntegral=integral?await integralService.load(connection,repository,ppns,{lock:false}):null;
      if(stateIntegral)await integralService.freeze(connection,stateIntegral);
      const currentHitos=await repository.listFuenteEstadoCuenta_cor(connection,ppns);
      const currentFacturas=await repository.listFacturasEstadoCuenta_cor(connection,ppns);
      deudaDomain.protectHitos(currentHitos,currentFacturas,input.hitos);

      const lockedEquipos = await repository.lockEquiposEstadoCuentaPpns_cor(connection, ppns);
      const validEquipoIds = new Set(lockedEquipos.map((row) => Number(row.id_equipo_cor)).filter(Number.isInteger));
      const lockedPartidas = input.partidas_presentes
        ? await repository.lockPartidasEstadoCuentaPpns_cor(connection, ppns)
        : [];
      const validPartidaIds = new Set(lockedPartidas.map((row) => Number(row.id_partida_cor)).filter(Number.isInteger));
      if (input.equipos.length) await validateEstadoCuentaEquipos_cor(connection, input);

      await configurarHitosD_cor(connection,input,true);
      if(stateIntegral)for(const h of input.hitos){
        if(h.eliminar||!h.seccion_d_record)continue;
        const c=stateIntegral.snap.conceptos.get(stateIntegral.snap.hitoKey.get(String(h.id_fuente_cor)));
        if(!c||String(c.id)!==String(h.id_fuente_cor))continue;
        const pct=Number(h.seccion_d_record.porcentaje_fondo_garantia||0);
        if(c.errores.length&&Math.round(c.base*pct)!==c.fondo)throw httpError(409,'Concilia los pagos antes de cambiar el fondo.');
        const next=integralDomain.cents(h.subtotal);
        if(c.cobertura>next-Math.round(next*pct))throw httpError(409,'El nuevo fondo dejaría cobertura aplicada por encima del cobrable; concilia primero.');
      }
      let hitosActualizados = 0;
      let hitosCreados = 0;
      let hitosDesactivados = 0;
      for (const hito of input.hitos) {
        if (hito.id_fuente_cor !== null) {
          if (!validFuenteIds.has(hito.id_fuente_cor)) {
            throw badRequest(`El id_fuente_cor ${hito.id_fuente_cor} no pertenece al Estado de Cuenta activo del PPNS.`);
          }
          if (hito.eliminar) {
            await repository.updateFuenteEstadoCuenta_cor(connection, hito.id_fuente_cor, ppns, { activo: 0 });
            hitosDesactivados += 1;
          } else {
            await repository.updateFuenteEstadoCuenta_cor(connection, hito.id_fuente_cor, ppns, fuenteMutationRecord_cor(input, hito));
            hitosActualizados += 1;
          }
        } else if (!hito.eliminar) {
          await repository.insertRecord_cor(connection, repository.TABLES_COR.fuente, {
            id_proyecto_origen: ppns,
            ...fuenteMutationRecord_cor(input, hito)
          });
          hitosCreados += 1;
        }
      }

      let partidasActualizadas = 0;
      let partidasCreadas = 0;
      let partidasDesactivadas = 0;
      if (input.partidas_presentes) {
        for (const partida of input.partidas) {
          if (partida.id_partida_cor !== null) {
            if (!validPartidaIds.has(partida.id_partida_cor)) {
              throw badRequest(`El id_partida_cor ${partida.id_partida_cor} no pertenece al Estado de Cuenta activo del PPNS.`);
            }
            if (partida.eliminar) {
              await repository.updatePartidaEstadoCuenta_cor(connection, partida.id_partida_cor, ppns, { activo: 0, updated_by: actorUserId });
              partidasDesactivadas += 1;
            } else {
              await repository.updatePartidaEstadoCuenta_cor(connection, partida.id_partida_cor, ppns, {
                orden: partida.orden,
                moneda: partida.moneda,
                monto_base: partida.monto_base,
                activo: 1,
                updated_by: actorUserId
              });
              partidasActualizadas += 1;
            }
          } else if (!partida.eliminar) {
            await repository.insertRecord_cor(connection, repository.TABLES_COR.partidas, {
              ppns,
              orden: partida.orden,
              moneda: partida.moneda,
              monto_base: partida.monto_base,
              activo: 1,
              created_by: actorUserId,
              updated_by: actorUserId
            });
            partidasCreadas += 1;
          }
        }
      }

      let equiposActualizados = 0;
      let equiposCreados = 0;
      let equiposDesactivados = 0;
      for (const equipment of input.equipos) {
        if (equipment.id_equipo_cor !== null) {
          if (!validEquipoIds.has(equipment.id_equipo_cor)) {
            throw badRequest(`El id_equipo_cor ${equipment.id_equipo_cor} no pertenece al PPNS activo.`);
          }
          await repository.updateEquipoEstadoCuenta_cor(connection, equipment.id_equipo_cor, ppns, {
            id_ins_fl: equipment.id_ins_fl,
            id_log_ops: equipment.id_log_ops,
            orden: equipment.orden,
            ubicacion_torre: equipment.ubicacion_torre,
            activo: equipment.activo,
            updated_by: actorUserId
          });
          if (equipment.activo === 1) equiposActualizados += 1;
          else equiposDesactivados += 1;
        } else if (equipment.activo === 1) {
          await repository.insertRecord_cor(connection, repository.TABLES_COR.equipos, {
            ppns,
            id_ins_fl: equipment.id_ins_fl,
            id_log_ops: equipment.id_log_ops,
            orden: equipment.orden,
            ubicacion_torre: equipment.ubicacion_torre,
            activo: 1,
            created_by: actorUserId,
            updated_by: actorUserId
          });
          equiposCreados += 1;
        }
      }

      const remaining = lockedFuente.length - hitosDesactivados + hitosCreados;
      if (remaining <= 0) throw badRequest('El Estado de Cuenta debe conservar al menos un hito activo.');

      await connection.commit();
      return {
        ok: true,
        source: 'aiven',
        domain: 'CORELLIAN',
        route: ROUTES_COR.estado_cuenta_actualizar,
        ppns,
        hitos_actualizados: hitosActualizados,
        hitos_creados: hitosCreados,
        hitos_desactivados: hitosDesactivados,
        partidas_actualizadas: partidasActualizadas,
        partidas_creadas: partidasCreadas,
        partidas_desactivadas: partidasDesactivadas,
        equipos_actualizados: equiposActualizados,
        equipos_creados: equiposCreados,
        equipos_desactivados: equiposDesactivados
      };
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      throw error;
    }
  } finally {
    connection.release();
  }
}

async function crearFacturaEstadoCuenta_cor(ppnsValue, payload, informationAccess, actorUserIdValue) {
  const ppns = requiredText_cor(ppnsValue, 'ppns', 100);
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const actorUserId = positiveId_cor(actorUserIdValue, 'actorUserId');
  const input = normalizeFacturaMutation_cor(payload);
  const connection = await repository.getConnection_cor();
  try {
    const estado = await repository.getEstadoCuentaByPpns_cor(connection, ppns, visibleUserIds);
    if (!estado) throw httpError(404, 'PPNS no encontrado o fuera del alcance autorizado.');

    if(await integralService.ready(connection,repository))await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    try {
      const integral=await integralService.ready(connection,repository);
      if(input.es_provisional&&!integral)throw httpError(503,'Migración integral pendiente.');
      if(integral){
        const state=await integralService.load(connection,repository,ppns);
        const c=integralService.ensureConcept(state,input.tipo_concepto,input.id_concepto);
        if(c.saldo<=0)throw httpError(409,'Hito/aditiva cubierto; no se pueden asignar más facturas.');
        if(!(input.subtotal>0))throw badRequest('Subtotal de factura debe ser positivo.');
        if(state.facturas.some(f=>f.tipo_concepto===input.tipo_concepto&&Number(input.tipo_concepto==='HITO'?f.id_fuente_cor:f.id_aditiva_cor)===input.id_concepto&&businessReferenceKey_cor(f.factura)===businessReferenceKey_cor(input.factura)))throw httpError(409,'La Factura ya está relacionada con este concepto.');
        await integralService.freeze(connection,state);
      }else if(input.tipo_concepto==='HITO') await repository.lockFuenteEstadoCuentaPpns_cor(connection,ppns);
      const concepto = input.tipo_concepto === 'HITO'
        ? await repository.getHitoFacturable_cor(connection, ppns, input.id_concepto)
        : await repository.getAditivaFacturable_cor(connection, ppns, input.id_concepto);
      if (!concepto) throw badRequest(`${input.tipo_concepto === 'HITO' ? 'Hito' : 'Aditiva'} no pertenece al Estado de Cuenta activo del PPNS.`);

      const duplicate = await repository.findFacturaDuplicada_cor(
        connection,
        ppns,
        input.tipo_concepto,
        input.id_concepto,
        input.factura
      );
      if (duplicate) throw httpError(409, 'La Factura ya está relacionada con este concepto.');

      const moneda = cleanText_cor(concepto?.moneda, 10)?.toUpperCase() || null;
      const record = {
        ppns,
        tipo_concepto: input.tipo_concepto,
        id_fuente_cor: input.tipo_concepto === 'HITO' ? input.id_concepto : null,
        id_aditiva_cor: input.tipo_concepto === 'ADITIVA' ? input.id_concepto : null,
        factura: input.factura,
        ...(integral?{es_provisional:input.es_provisional?1:0}:{}),
        fecha_factura: input.fecha_factura,
        moneda,
        subtotal: input.subtotal,
        iva: input.iva,
        total: input.total,
        estatus_factura: 'No pagado',
        fecha_vencimiento: input.fecha_vencimiento,
        estatus_cobranza: null,
        origen_registro: 'MANUAL',
        activo: 1,
        created_by: actorUserId,
        updated_by: actorUserId
      };
      const result = await repository.insertRecord_cor(connection, repository.TABLES_COR.facturas, record);
      if(!integral&&input.tipo_concepto==='HITO'&&await seccionDMode_cor(connection)) await activarDeudaFactura_cor(connection,ppns,input.id_concepto,new Map());
      const idFacturaCor = Number(result.insertId);
      if (!Number.isInteger(idFacturaCor) || idFacturaCor <= 0) throw new Error('No fue posible obtener el identificador de la Factura creada.');
      await connection.commit();
      const created = await repository.getFacturaEstadoCuentaById_cor(connection, ppns, idFacturaCor,integral);
      if (!created) throw httpError(500, 'La Factura fue creada, pero no pudo recuperarse para confirmar el resultado.');
      return {
        ok: true,
        source: 'aiven',
        domain: 'CORELLIAN',
        route: ROUTES_COR.factura_crear,
        ppns,
        factura: serializeFacturaEstadoCuenta_cor(created)
      };
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      throw error;
    }
  } finally {
    connection.release();
  }
}

// Edición de facturas conserva el identificador y sus movimientos. El retiro
// de una factura con pagos requiere revertir/conciliar primero, nunca borrarlos.
async function mutarFacturaIntegral_cor(ppnsValue,idValue,payload,informationAccess,actorValue,remove=false){
  const ppns=requiredText_cor(ppnsValue,'ppns',100),id=positiveId_cor(idValue,'idFacturaCor'),actor=positiveId_cor(actorValue,'actorUserId');
  const visible=resolveVisibleUserIds_cor(informationAccess),connection=await repository.getConnection_cor();
  try{
    if(!await integralService.ready(connection,repository))throw httpError(503,'Migración integral pendiente.');
    if(!await repository.getEstadoCuentaByPpns_cor(connection,ppns,visible))throw httpError(404,'PPNS fuera del alcance.');
    if(await integralService.ready(connection,repository))await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    try{
      const state=await integralService.load(connection,repository,ppns);
      const row=state.facturas.find(f=>Number(f.id_factura_cor)===id);
      if(!row)throw httpError(404,'Factura no encontrada.');
      const f=state.snap.invoices.get(String(id));
      const movements=state.movimientos.filter(m=>Number(m.id_factura_cor)===id);
      if(remove){
        // Conservar todos los historiales, incluso las reversiones.
        if(movements.some(m=>m.id_rel_pago_origen==null&&!movements.some(r=>String(r.id_rel_pago_origen)===String(m.id_rel_pago)&&['Cancelado','Devuelto'].includes(r.estatus_pago)&&r.fecha_pago<=require('./cobranza-cor-pagos-manuales.domain').fechaOperativa_cor()&&integralDomain.cents(r.importe_aplicado)===-integralDomain.cents(m.importe_aplicado))))throw httpError(409,'Factura con movimientos vigentes: revierte o concilia sus pagos primero.');
        if(f?.recibido||f?.cobertura||f?.credito)throw httpError(409,'Factura con saldo aplicado: concilia primero.');
        await connection.query('UPDATE cobranza_facturas_cor SET activo=0,updated_by=? WHERE id_factura_cor=?',[actor,id]);
      }else{
        const input=normalizeFacturaMutation_cor({...payload,es_provisional:Object.hasOwn(payload,'es_provisional')?payload.es_provisional:Number(row.es_provisional)===1});
        if(!(input.subtotal>0))throw badRequest('Subtotal de factura debe ser positivo.');
        if(!input.es_provisional&&/^PROVISIONAL-/i.test(input.factura))throw badRequest('Captura el folio definitivo para retirar la marca provisional.');
        const type=String(row.tipo_concepto).toUpperCase(),conceptId=type==='HITO'?row.id_fuente_cor:row.id_aditiva_cor;
        if(type!==input.tipo_concepto||Number(conceptId)!==input.id_concepto)throw httpError(409,'No se puede cambiar el concepto de una factura existente.');
        if(integralDomain.cents(input.subtotal)<(f?.cobertura||0))throw httpError(409,'El subtotal no puede ser menor que la cobertura aplicada.');
        const folioKey=v=>businessReferenceKey_cor(v);
        if(state.facturas.some(other=>Number(other.id_factura_cor)!==id&&other.tipo_concepto===row.tipo_concepto&&Number(type==='HITO'?other.id_fuente_cor:other.id_aditiva_cor)===Number(conceptId)&&folioKey(other.factura)===folioKey(input.factura)))throw httpError(409,'Folio ya relacionado con el concepto.');
        await integralService.freeze(connection,state);
        await connection.query('UPDATE cobranza_facturas_cor SET factura=?,fecha_factura=?,subtotal=?,iva=?,total=?,fecha_vencimiento=?,es_provisional=?,updated_by=? WHERE id_factura_cor=?',
          [input.factura,input.fecha_factura,input.subtotal,input.iva,input.total,input.fecha_vencimiento,input.es_provisional?1:0,actor,id]);
      }
      await connection.commit();
      return {ok:true,id_factura_cor:id};
    }catch(error){await connection.rollback();throw error;}
  }finally{connection.release();}
}

async function cerrarEstadoCuenta_cor(ppnsValue,informationAccess,actorValue){
  const ppns=requiredText_cor(ppnsValue,'ppns',100),actor=positiveId_cor(actorValue,'actorUserId');
  const visible=resolveVisibleUserIds_cor(informationAccess),connection=await repository.getConnection_cor();
  try{
    if(!await integralService.ready(connection,repository))throw httpError(503,'Migración integral pendiente.');
    if(!await repository.getEstadoCuentaByPpns_cor(connection,ppns,visible))throw httpError(404,'PPNS fuera del alcance.');
    if(await integralService.ready(connection,repository))await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    try{
      const state=await integralService.load(connection,repository,ppns);
      const reasons=integralDomain.closingReasons(state.snap,state.movimientos);
      if(reasons.length)throw httpError(409,'No puede cerrar: '+reasons.join(' '));
      await integralService.freeze(connection,state);
      await connection.query('UPDATE cobranza_fuente_cor SET edo_cuenta_cerrado=1,edo_cuenta_cerrado_en=UTC_TIMESTAMP(),edo_cuenta_cerrado_por=? WHERE activo=1 AND UPPER(TRIM(id_proyecto_origen))=UPPER(TRIM(?))',[actor,ppns]);
      await connection.commit();
      return {ok:true,cerrado:true,ppns};
    }catch(error){await connection.rollback();throw error;}
  }finally{connection.release();}
}

function importeAplicadoCentavos_cor(value) {
  const raw = String(value ?? '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) throw badRequest('Importe aplicado debe ser positivo y tener hasta dos decimales.');
  const cents = Math.round(Number(raw) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) throw badRequest('Importe aplicado está fuera del rango permitido.');
  return cents;
}

async function syncFacturaEstatus_cor(connection, idFacturaCor, ppns, total) {
  const relaciones = await pagosRepository.listRelacionesFacturaForUpdate_cor(connection, idFacturaCor);
  const aplicado = relaciones.reduce((sum, item) => sum + (numberOrNull_cor(item.importe_aplicado) ?? 0), 0);
  const { estatus_factura } = facturaPaymentState_cor(total, aplicado);
  await repository.updateFacturaEstatus_cor(connection, idFacturaCor, ppns, estatus_factura);
}

async function guardarRelacionPagoFacturaEstadoCuenta_cor(ppnsValue, idPagoValue, idFacturaValue, payload, informationAccess) {
  const ppns = requiredText_cor(ppnsValue, 'ppns', 100);
  const idPagoCor = positiveId_cor(idPagoValue, 'idPagoCor');
  const idFacturaCor = positiveId_cor(idFacturaValue, 'idFacturaCor');
  const cents = importeAplicadoCentavos_cor(payload?.importe_aplicado);
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const connection = await repository.getConnection_cor();
  try {
    const estado = await repository.getEstadoCuentaByPpns_cor(connection, ppns, visibleUserIds);
    if (!estado) throw httpError(404, 'PPNS no encontrado o fuera del alcance autorizado.');
    const ppnsFuente = serializeEstadoCuentaMain_cor(estado).ppns;
    await connection.beginTransaction();
    try {
      const pago = await pagosRepository.lockPagoEstadoCuenta_cor(connection, idPagoCor, ppnsFuente);
      const factura = await pagosRepository.lockFacturaEstadoCuenta_cor(connection, idFacturaCor, ppnsFuente);
      if (!pago || !factura) throw httpError(404, 'Pago o Factura no pertenece a este Estado de Cuenta.');
      if (
        !businessReferenceKey_cor(pago.no_factura) ||
        businessReferenceKey_cor(pago.no_factura) !== businessReferenceKey_cor(factura.factura)
      ) {
        throw badRequest('La Factura seleccionada no coincide con la Factura de origen del Pago.');
      }

      const relacionesPago = await pagosRepository.listRelacionesPagoForUpdate_cor(connection, idPagoCor);
      const relacionesFactura = await pagosRepository.listRelacionesFacturaForUpdate_cor(connection, idFacturaCor);
      if (relacionesPago.some((item) => String(item.ppns || '').trim().toUpperCase() !== ppnsFuente.toUpperCase())) {
        throw httpError(409, 'El Pago ya está relacionado con otro Estado de Cuenta.');
      }
      if (relacionesFactura.some((item) => Number(item.id_pago_cor) !== idPagoCor)) {
        throw httpError(409, 'La Factura ya está seleccionada en otro Pago.');
      }

      const importePago = numberOrNull_cor(pago.importe_complemento_pago);
      if (importePago === null || importePago === 0) throw badRequest('El Pago necesita un importe para asignar Facturas.');
      const disponibleCentavos = Math.round(Math.abs(importePago) * 100);
      const otrosCentavos = relacionesPago
        .filter((item) => Number(item.id_factura_cor) !== idFacturaCor)
        .reduce((sum, item) => sum + Math.round(Number(item.importe_aplicado || 0) * 100), 0);
      if (otrosCentavos + cents > disponibleCentavos) {
        throw badRequest('La suma de importes aplicados supera el importe del Pago.');
      }

      await pagosRepository.guardarRelacionPagoFactura_cor(
        connection, idPagoCor, idFacturaCor, cents / 100, relacionesFactura.length > 0
      );
      await syncFacturaEstatus_cor(connection, idFacturaCor, ppnsFuente, factura.total);
      await connection.commit();
      return { ok: true, ppns: ppnsFuente, id_pago_cor: idPagoCor, id_factura_cor: idFacturaCor, importe_aplicado: cents / 100 };
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      throw error;
    }
  } finally {
    connection.release();
  }
}

async function quitarRelacionPagoFacturaEstadoCuenta_cor(ppnsValue, idPagoValue, idFacturaValue, informationAccess) {
  const ppns = requiredText_cor(ppnsValue, 'ppns', 100);
  const idPagoCor = positiveId_cor(idPagoValue, 'idPagoCor');
  const idFacturaCor = positiveId_cor(idFacturaValue, 'idFacturaCor');
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const connection = await repository.getConnection_cor();
  try {
    const estado = await repository.getEstadoCuentaByPpns_cor(connection, ppns, visibleUserIds);
    if (!estado) throw httpError(404, 'PPNS no encontrado o fuera del alcance autorizado.');
    const ppnsFuente = serializeEstadoCuentaMain_cor(estado).ppns;
    await connection.beginTransaction();
    try {
      const pago = await pagosRepository.lockPagoEstadoCuenta_cor(connection, idPagoCor, ppnsFuente);
      const factura = await pagosRepository.lockFacturaEstadoCuenta_cor(connection, idFacturaCor, ppnsFuente);
      if (!pago || !factura) throw httpError(404, 'Pago o Factura no pertenece a este Estado de Cuenta.');
      const relacionesFactura = await pagosRepository.listRelacionesFacturaForUpdate_cor(connection, idFacturaCor);
      if (!relacionesFactura.some((item) => Number(item.id_pago_cor) === idPagoCor)) {
        throw httpError(404, 'La Factura no está asignada a este Pago.');
      }
      await pagosRepository.quitarRelacionPagoFactura_cor(connection, idPagoCor, idFacturaCor);
      await syncFacturaEstatus_cor(connection, idFacturaCor, ppnsFuente, factura.total);
      await connection.commit();
      return { ok: true, ppns: ppnsFuente, id_pago_cor: idPagoCor, id_factura_cor: idFacturaCor };
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      throw error;
    }
  } finally {
    connection.release();
  }
}

function booleanQuery_cor(value, fieldName, fallback = false) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const normalized = canonicalText_cor(value);
  if (['1', 'TRUE', 'SI', 'S', 'YES', 'Y'].includes(normalized)) return true;
  if (['0', 'FALSE', 'NO', 'N'].includes(normalized)) return false;
  throw badRequest(`${fieldName} debe representar SI/NO o 1/0.`);
}

function normalizeAditivasFilters_cor(query = {}) {
  const filters = {
    buscar: cleanText_cor(query.q ?? query.buscar, 200),
    departamento: cleanText_cor(query.departamento, 100),
    categoria: cleanText_cor(query.categoria, 100),
    firmaCot: cleanText_cor(query.firma_cot ?? query.firmaCot, 100),
    estatusTrabajos: cleanText_cor(query.estatus_trabajos ?? query.estatusTrabajos, 100),
    estatusCobranza: cleanText_cor(query.estatus_cobranza ?? query.estatusCobranza, 100),
    supervisor: cleanText_cor(query.sup ?? query.supervisor, 50),
    moneda: cleanText_cor(query.moneda, 10),
    soloPendientes: booleanQuery_cor(query.solo_pendientes ?? query.soloPendientes, 'solo_pendientes', false)
  };
  filters.anio = query.anio !== undefined && query.anio !== null && String(query.anio).trim() !== ''
    ? year_cor(query.anio, 'anio')
    : null;
  const page = integer_cor(query.page ?? query.pagina, 'page', { min: 1 }) || 1;
  const pageSize = integer_cor(query.page_size ?? query.pageSize ?? query.tamano, 'page_size', { min: 1, max: 100 }) || 50;
  return { ...filters, page, pageSize };
}

function serializeAditiva_cor(row) {
  const linked = Number(row?.fuente_ppns_existe || 0) === 1;
  const reference = linked ? {
    ppns: cleanText_cor(row?.pp_ns),
    proyecto: cleanText_cor(row?.fuente_proyecto) || cleanText_cor(row?.proyecto),
    anio: integerOrNull_cor(row?.fuente_anio)
  } : null;

  return {
    id_aditiva_cor: integerOrNull_cor(row?.id_aditiva_cor),
    anio_cot: integerOrNull_cor(row?.anio_cot),
    departamento: cleanText_cor(row?.departamento),
    categoria: cleanText_cor(row?.categoria),
    fecha_cot: cleanText_cor(row?.fecha_cot),
    firma_cot: cleanText_cor(row?.firma_cot),
    no_cot: cleanText_cor(row?.no_cot),
    ov: cleanText_cor(row?.ov),
    factura: cleanText_cor(row?.factura),
    estatus_trabajos: cleanText_cor(row?.estatus_trabajos),
    estatus_cobranza: cleanText_cor(row?.estatus_cobranza),
    sup: cleanText_cor(row?.sup),
    pp_ns: cleanText_cor(row?.pp_ns),
    proyecto: cleanText_cor(row?.proyecto),
    equipo: cleanText_cor(row?.equipo),
    descripcion: cleanText_cor(row?.descripcion),
    comentario_fuente: cleanText_cor(row?.comentario_fuente),
    monto_subtotal: numberOrNull_cor(row?.monto_subtotal),
    iva_pct: numberOrNull_cor(row?.iva_pct),
    monto_iva: numberOrNull_cor(row?.monto_iva),
    monto_total: numberOrNull_cor(row?.monto_total),
    gasto_subtotal: numberOrNull_cor(row?.gasto_subtotal),
    oc: cleanText_cor(row?.oc),
    diferencia: numberOrNull_cor(row?.diferencia),
    utilidad_real_pct: numberOrNull_cor(row?.utilidad_real_pct),
    monto_pagado: numberOrNull_cor(row?.monto_pagado),
    pagado_sin_iva: numberOrNull_cor(row?.pagado_sin_iva),
    pendiente_pago: numberOrNull_cor(row?.pendiente_pago),
    fecha_pago: cleanText_cor(row?.fecha_pago),
    semana_pago: cleanText_cor(row?.semana_pago),
    moneda: cleanText_cor(row?.moneda)?.toUpperCase() || null,
    gasto_ejercido: cleanText_cor(row?.gasto_ejercido),
    vinculo_ppns: linked,
    ...(Object.hasOwn(row||{},'fondo_garantia')?{integral:true,fondo_garantia:deudaDomain.yes(row.fondo_garantia),porcentaje_fondo_garantia:numberOrNull_cor(row.porcentaje_fondo_garantia),deuda:deudaDomain.yes(row.deuda),fecha_promesa_pago:cleanText_cor(row.fecha_promesa_pago),edo_cuenta_cerrado:deudaDomain.yes(row.edo_cuenta_cerrado)}:{}),
    saldo_a_favor:numberOrNull_cor(row?.saldo_a_favor),conciliacion_pendiente:row?.conciliacion_pendiente===true,
    ppns_referencia: reference
  };
}

function countByText_cor(rows, fieldName) {
  const counts = new Map();
  rows.forEach((row) => {
    const value = cleanText_cor(row?.[fieldName]);
    if (value) counts.set(value, (counts.get(value) || 0) + 1);
  });
  return [...counts.entries()].map(([valor, registros]) => ({ valor, registros }))
    .sort((a, b) => b.registros - a.registros || a.valor.localeCompare(b.valor, 'es'));
}

function buildAditivasSummary_cor(rows) {
  const buckets = new Map();
  let conPendiente = 0;
  let conPpns = 0;
  let sinPpns = 0;
  rows.forEach((row) => {
    const currency = cleanText_cor(row?.moneda)?.toUpperCase() || 'SIN_MONEDA';
    if (!buckets.has(currency)) {
      buckets.set(currency, { moneda: currency, registros: 0, monto_subtotal: 0, monto_iva: 0, monto_total: 0, gasto_subtotal: 0, diferencia: 0, monto_pagado: 0, pagado_sin_iva: 0, pendiente_pago: 0 });
    }
    const bucket = buckets.get(currency);
    bucket.registros += 1;
    bucket.monto_subtotal += Number(row?.monto_subtotal || 0);
    bucket.monto_iva += Number(row?.monto_iva || 0);
    bucket.monto_total += Number(row?.monto_total || 0);
    bucket.gasto_subtotal += Number(row?.gasto_subtotal || 0);
    bucket.diferencia += Number(row?.diferencia || 0);
    bucket.monto_pagado += Number(row?.monto_pagado || 0);
    bucket.pagado_sin_iva += Number(row?.pagado_sin_iva || 0);
    bucket.pendiente_pago += Number(row?.pendiente_pago || 0);
    if (Number(row?.pendiente_pago || 0) > 0) conPendiente += 1;
    if (Number(row?.fuente_ppns_existe || 0) === 1) conPpns += 1;
    else sinPpns += 1;
  });

  const porMoneda = [...buckets.values()].map((bucket) => ({
    ...bucket,
    monto_subtotal: roundAmount_cor(bucket.monto_subtotal),
    monto_iva: roundAmount_cor(bucket.monto_iva),
    monto_total: roundAmount_cor(bucket.monto_total),
    gasto_subtotal: roundAmount_cor(bucket.gasto_subtotal),
    diferencia: roundAmount_cor(bucket.diferencia),
    monto_pagado: roundAmount_cor(bucket.monto_pagado),
    pagado_sin_iva: roundAmount_cor(bucket.pagado_sin_iva),
    pendiente_pago: roundAmount_cor(bucket.pendiente_pago)
  })).sort((a, b) => a.moneda.localeCompare(b.moneda));

  return {
    registros: rows.length,
    con_pendiente: conPendiente,
    con_ppns: conPpns,
    sin_ppns: sinPpns,
    por_moneda: porMoneda,
    por_estatus_cobranza: countByText_cor(rows, 'estatus_cobranza'),
    por_estatus_trabajos: countByText_cor(rows, 'estatus_trabajos'),
    por_firma_cot: countByText_cor(rows, 'firma_cot'),
    nota: 'Los importes se resumen por moneda. No se suman monedas diferentes entre si.'
  };
}

function distinctValues_cor(rows, fieldName, { numeric = false } = {}) {
  const values = new Set();
  rows.forEach((row) => {
    if (numeric) {
      const value = integerOrNull_cor(row?.[fieldName]);
      if (value !== null) values.add(value);
      return;
    }
    const value = cleanText_cor(row?.[fieldName]);
    if (value) values.add(value);
  });
  return [...values].sort((a, b) => numeric ? Number(b) - Number(a) : String(a).localeCompare(String(b), 'es'));
}

function buildAditivasCatalogs_cor(rows) {
  return {
    anios: distinctValues_cor(rows, 'anio_cot', { numeric: true }),
    departamentos: distinctValues_cor(rows, 'departamento'),
    categorias: distinctValues_cor(rows, 'categoria'),
    firmas_cot: distinctValues_cor(rows, 'firma_cot'),
    estatus_trabajos: distinctValues_cor(rows, 'estatus_trabajos'),
    estatus_cobranza: distinctValues_cor(rows, 'estatus_cobranza'),
    supervisores: distinctValues_cor(rows, 'sup'),
    monedas: distinctValues_cor(rows, 'moneda').map((value) => value.toUpperCase())
  };
}

async function decorarAditivasIntegrales_cor(connection,rows){
  const key=v=>String(v??'').trim().toUpperCase();
  const buckets=new Map(), result=new Map();
  for(const row of rows)if(row.fuente_ppns_existe){
    const k=key(row.pp_ns);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(row);
  }
  const keys=[...buckets.keys()];
  const mi=require('./cobranza-cor-pagos-manuales.integration');
  const group=(rows,k)=>{const out=new Map();for(const r of rows){const id=key(r[k]);if(!out.has(id))out.set(id,[]);out.get(id).push(r);}return out;};
  for(let i=0;i<keys.length;i+=BATCH_SIZE){
    const batch=keys.slice(i,i+BATCH_SIZE);
    const [h,f,a,m]=await Promise.all([repository.listFuenteEstadoCuenta_cor(connection,batch,true,true),repository.listFacturasEstadoCuenta_cor(connection,batch,true),repository.listAditivasEstadoCuenta_cor(connection,batch,true),mi.listMovements_cor(connection,batch,true)]);
    const hmap=group(h,'id_proyecto_origen'),fmap=group(f,'ppns'),amap=group(a,'ppns'),mmap=group(m,'ppns');
    for(const ppns of batch){
      const snap=integralDomain.snapshot({hitos:hmap.get(ppns)||[],facturas:fmap.get(ppns)||[],aditivas:amap.get(ppns)||[],movimientos:mmap.get(ppns)||[]});
      for(const row of buckets.get(ppns)){
        const c=snap.conceptos.get(integralDomain.conceptKey('ADITIVA',row.id_aditiva_cor));
        if(!c)continue;
        result.set(String(row.id_aditiva_cor),c.errores.length?{...row,conciliacion_pendiente:true}:{...row,monto_pagado:integralDomain.money(c.recibido),pagado_sin_iva:integralDomain.money(c.cobertura),pendiente_pago:integralDomain.money(c.saldo),saldo_a_favor:integralDomain.money(c.credito),conciliacion_pendiente:false});
      }
    }
  }
  return rows.map(r=>result.get(String(r.id_aditiva_cor))||r);
}

async function listarAditivas_cor(query = {}, informationAccess) {
  const filters = normalizeAditivasFilters_cor(query);
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const connection = await repository.getConnection_cor();
  try {
    const integral=await integralService.ready(connection,repository);
    const queryFilters=integral?{...filters,soloPendientes:false}:filters;
    let filteredRows = await repository.listAditivas_cor(connection, queryFilters, visibleUserIds,integral);
    const catalogRows = await repository.listAditivas_cor(connection, {}, visibleUserIds,integral);
    if(integral){
      filteredRows=await decorarAditivasIntegrales_cor(connection,filteredRows);
      if(filters.soloPendientes)filteredRows=filteredRows.filter(r=>Number(r.pendiente_pago)>0||r.conciliacion_pendiente);
    }
    const total = filteredRows.length;
    const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));
    const page = Math.min(filters.page, totalPages);
    const start = (page - 1) * filters.pageSize;
    return {
      ok: true,
      source: 'aiven',
      domain: 'CORELLIAN',
      route: ROUTES_COR.aditivas,
      integral,
      scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES',
      filtros: {
        q: filters.buscar, anio: filters.anio, departamento: filters.departamento, categoria: filters.categoria,
        firma_cot: filters.firmaCot, estatus_trabajos: filters.estatusTrabajos,
        estatus_cobranza: filters.estatusCobranza, sup: filters.supervisor,
        moneda: filters.moneda, solo_pendientes: filters.soloPendientes
      },
      paginacion: { pagina: page, tamano: filters.pageSize, total_registros: total, total_paginas: totalPages },
      resumen: buildAditivasSummary_cor(filteredRows),
      catalogos: buildAditivasCatalogs_cor(catalogRows),
      data: filteredRows.slice(start, start + filters.pageSize).map(serializeAditiva_cor)
    };
  } finally {
    connection.release();
  }
}

async function detalleAditiva_cor(idAditivaCorValue, informationAccess) {
  const idAditivaCor = positiveId_cor(idAditivaCorValue, 'idAditivaCor');
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const connection = await repository.getConnection_cor();
  try {
    const integral=await integralService.ready(connection,repository);
    const row = await repository.getAditiva_cor(connection, idAditivaCor, visibleUserIds,integral);
    if (!row) throw httpError(404, 'Aditiva no encontrada o fuera del alcance autorizado.');
    const result=integral?(await decorarAditivasIntegrales_cor(connection,[row]))[0]:row;
    return { ok: true, source: 'aiven', domain: 'CORELLIAN', route: ROUTES_COR.aditiva_detalle, scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES', aditiva: serializeAditiva_cor(result) };
  } finally {
    connection.release();
  }
}

function normalizeManualAditiva_cor(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw badRequest('El cuerpo de la Aditiva debe ser un objeto JSON.');
  try { return normalizeAditiva_cor(payload); }
  catch (error) { throw badRequest(error?.message || 'La Aditiva contiene datos invalidos.'); }
}

async function assertManualAditivaScope_cor(connection, record, visibleUserIds) {
  if (visibleUserIds === null) return;
  if (!record.pp_ns) {
    throw httpError(403, 'La Aditiva requiere PPNS para validar el alcance CORELLIAN antes de guardarse.');
  }
  if (!await repository.canAccessPpns_cor(connection, record.pp_ns, visibleUserIds)) {
    throw httpError(403, 'El PPNS relacionado con la Aditiva queda fuera de tu alcance autorizado.');
  }
}

async function aditivaIntegralConfig_cor(connection,record,payload,previous,informationAccess){
  if(!await integralService.ready(connection,repository))return;
  const keys=[...new Set([previous?.pp_ns,record.pp_ns].filter(Boolean).map(v=>String(v).trim().toUpperCase()))].sort();
  let state=null;
  for(const ppns of keys){
    const locked=await repository.lockFuenteEstadoCuentaPpns_cor(connection,ppns);
    if(!locked.length)continue;
    if(!await require('./cobranza-cor-pagos-manuales.integration').canEdit_cor({actor:informationAccess?.actor_user_id,informationAccess,connection}))throw httpError(403,'Edición de Estado de Cuenta no autorizada.');
    const data=await integralService.load(connection,repository,ppns,{lock:false});
    if(previous?.pp_ns&&canonicalText_cor(previous.pp_ns)===ppns)state=data;
    await integralService.freeze(connection,data);
  }
  if(previous){
    const [rows]=await connection.query('SELECT pp_ns FROM cobranza_aditivas_cor WHERE id_aditiva_cor=? AND activo=1 FOR UPDATE',[previous.id_aditiva_cor]);
    if(!rows.length||canonicalText_cor(rows[0].pp_ns)!==canonicalText_cor(previous.pp_ns))throw httpError(409,'La aditiva cambió de PPNS; recarga.');
  }
  const old=state?.aditivas.find(a=>Number(a.id_aditiva_cor)===Number(previous?.id_aditiva_cor));
  const c=old&&state.snap.conceptos.get(integralDomain.conceptKey('ADITIVA',old.id_aditiva_cor));
  if(old&&state.facturas.some(f=>Number(f.id_aditiva_cor)===Number(old.id_aditiva_cor))){
    for(const field of ['moneda','monto_subtotal','monto_iva','monto_total']){
      if(field==='moneda'?canonicalText_cor(old[field])!==canonicalText_cor(record[field]):integralDomain.cents(old[field])!==integralDomain.cents(record[field]))throw httpError(409,'Aditiva con facturas: no se puede cambiar su estructura.');
    }
    if(canonicalText_cor(previous.pp_ns)!==canonicalText_cor(record.pp_ns))throw httpError(409,'Aditiva con facturas: no se puede mover de PPNS.');
    if(c?.cobertura>0&&[record.estatus_trabajos,record.estatus_cobranza].some(v=>/^(CANCEL|ANUL)/.test(canonicalText_cor(v))))throw httpError(409,'Aditiva con cobertura: concilia los pagos antes de cancelar.');
  }
  const active=booleanQuery_cor(payload.fondo_garantia,'Fondo de garantía',deudaDomain.yes(old?.fondo_garantia));
  const pct=active?(payload.porcentaje_fondo_garantia!=null?percent_cor(payload.porcentaje_fondo_garantia,'Fondo de garantía'):Number(old?.porcentaje_fondo_garantia||0)):0;
  if(active&&(!(pct>0)||pct>.10))throw badRequest('Fondo de garantía debe estar entre 0 y 10%.');
  const debt=deudaDomain.yes(old?.fondo_garantia)&&!active?true:booleanQuery_cor(payload.deuda,'Deuda',deudaDomain.yes(old?.deuda));
  const date=Object.hasOwn(payload,'fecha_promesa_pago')?date_cor(payload.fecha_promesa_pago,'Fecha promesa'):old?.fecha_promesa_pago??null;
  if(debt&&!date&&!c?.facturas.length)throw badRequest('La deuda sin factura requiere fecha de promesa.');
  const base=integralDomain.cents(record.monto_subtotal),net=base==null?null:base-Math.round(base*pct);
  if(c?.errores.length&&Math.round(base*pct)!==c.fondo)throw httpError(409,'Concilia los pagos antes de cambiar el fondo.');
  if(c&&c.cobertura>net)throw httpError(409,'El nuevo fondo deja cobertura por encima del cobrable.');
  Object.assign(record,{fondo_garantia:active?1:0,porcentaje_fondo_garantia:pct,deuda:debt?1:0,fecha_promesa_pago:date});
  // No permitir otra fuente de pagos para una aditiva vinculada al Estado.
  if(keys.length&&record.pp_ns&&await repository.getEstadoCuentaByPpns_cor(connection,record.pp_ns,null)){
    if(!old&&[record.monto_pagado,record.pagado_sin_iva,previous?.monto_pagado,previous?.pagado_sin_iva].some(v=>Number(v)>0))throw badRequest('Registra el cobro en Pagos del Estado de Cuenta.');
    if(old){record.monto_pagado=old.monto_pagado;record.pagado_sin_iva=old.pagado_sin_iva;record.pendiente_pago=old.pendiente_pago;record.fecha_pago=previous.fecha_pago;record.semana_pago=previous.semana_pago;}
  }
}

async function crearAditiva_cor(payload, informationAccess) {
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const record = normalizeManualAditiva_cor(payload);
  const connection = await repository.getConnection_cor();
  let idAditivaCor;
  try {
    if(await integralService.ready(connection,repository))await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    try {
      await assertManualAditivaScope_cor(connection, record, visibleUserIds);
      await aditivaIntegralConfig_cor(connection,record,payload,null,informationAccess);
      const result = await repository.insertRecord_cor(connection, repository.TABLES_COR.aditivas, record);
      idAditivaCor = Number(result.insertId);
      if (!Number.isInteger(idAditivaCor) || idAditivaCor <= 0) throw new Error('No fue posible obtener el identificador de la Aditiva creada.');
      await connection.commit();
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      throw error;
    }
    const created = await repository.getAditiva_cor(connection, idAditivaCor, visibleUserIds);
    if (!created) throw httpError(500, 'La Aditiva fue creada, pero no pudo recuperarse para confirmar el resultado.');
    return { ok: true, source: 'aiven', domain: 'CORELLIAN', route: ROUTES_COR.aditiva_crear, scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES', aditiva: serializeAditiva_cor(created) };
  } finally {
    connection.release();
  }
}

async function actualizarAditiva_cor(idAditivaCorValue, payload, informationAccess) {
  const idAditivaCor = positiveId_cor(idAditivaCorValue, 'idAditivaCor');
  const visibleUserIds = resolveVisibleUserIds_cor(informationAccess);
  const record = normalizeManualAditiva_cor(payload);
  const connection = await repository.getConnection_cor();
  try {
    const existing = await repository.getAditiva_cor(connection, idAditivaCor, visibleUserIds);
    if (!existing) throw httpError(404, 'Aditiva no encontrada o fuera del alcance autorizado.');
    if(await integralService.ready(connection,repository))await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    try {
      await assertManualAditivaScope_cor(connection, record, visibleUserIds);
      await aditivaIntegralConfig_cor(connection,record,payload,existing,informationAccess);
      await repository.updateAditiva_cor(connection, idAditivaCor, record);
      await connection.commit();
    } catch (error) {
      try { await connection.rollback(); } catch (_rollbackError) {}
      throw error;
    }
    const updated = await repository.getAditiva_cor(connection, idAditivaCor, visibleUserIds);
    if (!updated) throw httpError(500, 'La Aditiva fue actualizada, pero no pudo recuperarse para confirmar el resultado.');
    return { ok: true, source: 'aiven', domain: 'CORELLIAN', route: ROUTES_COR.aditiva_actualizar, scope_aplicado: visibleUserIds === null ? 'DOMINIO_COMPLETO' : 'USUARIOS_VISIBLES', aditiva: serializeAditiva_cor(updated) };
  } finally {
    connection.release();
  }
}

function getAdeudosContractuales_cor() {
  return {
    available: false,
    supported: false,
    domain: 'CORELLIAN',
    route: ROUTES_COR.adeudos_contractuales,
    source_table: repository.TABLES_COR.fuente,
    status: 'PENDING_COBRANZA_COR_FUNCTIONAL_READ',
    label: 'Adeudos contractuales',
    message: `La tabla ${repository.TABLES_COR.fuente} ya existe; la lectura funcional de Adeudos contractuales se implementa en una fase posterior.`,
    data: []
  };
}

module.exports = {
  ROUTES_COR,
  dashboard_cor,
  cargarFuente_cor,
  cargarAditivas_cor,
  cargarFacturas_cor,
  listarEstadosCuenta_cor,
  detalleEstadoCuenta_cor,
  buildPaymentDetailsByHito_cor,
  buildFacturaGroups_cor,
  consolidarHitosEstadoCuenta_cor,
  catalogoCrearEstadoCuenta_cor,
  formularioEstadoCuenta_cor,
  crearEstadoCuenta_cor,
  actualizarEstadoCuenta_cor,
  crearFacturaEstadoCuenta_cor,
  mutarFacturaIntegral_cor,
  cerrarEstadoCuenta_cor,
  guardarRelacionPagoFacturaEstadoCuenta_cor,
  quitarRelacionPagoFacturaEstadoCuenta_cor,
  listarAditivas_cor,
  detalleAditiva_cor,
  crearAditiva_cor,
  actualizarAditiva_cor,
  getAdeudosContractuales_cor
};
