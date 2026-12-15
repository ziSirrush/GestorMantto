'use strict';

// Préstamos: lectura independiente de la tabla oficial en Aiven.
// Saldo oficial en Aiven: las devoluciones válidas no alteran la cantidad
// original. La condición física se valida al registrar la devolución;
// los registros rechazados, cancelados o pendientes no descuentan.
const db = require('../../config/db');
const {companyKey,parseOv} = require('./almacen.prestamos-operation-service');

const COMPANY_SQL = "REPLACE(REPLACE(REPLACE(UPPER(CONVERT(TRIM(p.empresa) USING utf8mb4)) COLLATE utf8mb4_unicode_ci, '.', ''), ' ', ''), ',', '')";
const RESPONSIBLE_SQL = "COALESCE(NULLIF(CONVERT(TRIM(p.responsable) USING utf8mb4) COLLATE utf8mb4_unicode_ci, ''), 'SIN RESPONSABLE')";
const MAX_QUERY = 120;
const PAGE_SIZE = 30;

// Costo oficial de Préstamos: ultimo precio de compra del catálogo publicado,
// relacionado exclusivamente por AG (numero_parte_fabricante_original).
// Si un mismo AG tiene precios distintos dentro del catálogo activo, el costo
// queda NULL para evitar escoger un valor arbitrario.
const CATALOG_COST_JOIN = `LEFT JOIN (
    SELECT
      UPPER(CONVERT(TRIM(c.numero_parte_fabricante_original) USING utf8mb4))
        COLLATE utf8mb4_unicode_ci AS ag_key,
      CASE
        WHEN COUNT(DISTINCT c.ultimo_precio_compra)=1
        THEN MAX(c.ultimo_precio_compra)
        ELSE NULL
      END AS costo_unitario_catalogo,
      COUNT(DISTINCT c.ultimo_precio_compra) AS costos_distintos_catalogo
    FROM almacen_ns_catalogo_articulos c
    WHERE c.id_lote=(
      SELECT l.id_lote
      FROM almacen_ns_lotes l
      WHERE l.tipo_fuente='CATALOGO_ARTICULOS'
        AND l.modo_carga='COMPLETA'
        AND l.estado='PUBLICADO'
        AND l.es_completo=1
        AND l.publicado_en IS NOT NULL
        AND l.filas_esperadas>0
        AND l.filas_esperadas=l.filas_recibidas
        AND l.filas_validas=l.filas_recibidas
      ORDER BY l.publicado_en DESC,l.id_lote DESC
      LIMIT 1
    )
      AND c.numero_parte_fabricante_original IS NOT NULL
      AND TRIM(c.numero_parte_fabricante_original)<>''
      AND c.ultimo_precio_compra IS NOT NULL
    GROUP BY
      UPPER(CONVERT(TRIM(c.numero_parte_fabricante_original) USING utf8mb4))
        COLLATE utf8mb4_unicode_ci
  ) cat
    ON cat.ag_key=
      UPPER(CONVERT(TRIM(p.ag) USING utf8mb4)) COLLATE utf8mb4_unicode_ci`;

const CATALOG_UNIT_COST_SQL = 'cat.costo_unitario_catalogo';
// Agregar por préstamo antes del JOIN: evita multiplicar cantidades e importes.
const RETURN_JOIN = `LEFT JOIN (
    SELECT id_prestamo, SUM(cantidad_devuelta) AS cantidad_devuelta
    FROM almacen_ns_prestamos_devoluciones
    WHERE estatus_validacion='VALIDADA'
    GROUP BY id_prestamo
  ) d ON d.id_prestamo=p.id_prestamo`;
const RETURN_QTY_SQL = 'COALESCE(d.cantidad_devuelta, 0)';
const RAW_BALANCE_SQL = '(p.cantidad - ' + RETURN_QTY_SQL + ')';
const INVALID_SQL = '(p.cantidad IS NULL OR p.cantidad <= 0 OR ' + RAW_BALANCE_SQL + ' < 0)';
const BALANCE_SQL = "(CASE WHEN p.estatus_operativo='CANCELADO' THEN 0 WHEN " + INVALID_SQL + ' THEN NULL ELSE ' + RAW_BALANCE_SQL + ' END)';
const CATALOG_TOTAL_COST_SQL = '(' + BALANCE_SQL + ' * cat.costo_unitario_catalogo)';
const CLOSED_SQL = '(p.cantidad > 0 AND ' + RAW_BALANCE_SQL + ' = 0)';
const ACTIVE_SQL = '(' + INVALID_SQL + ' OR ' + RAW_BALANCE_SQL + ' > 0)';
const AGE_ORDER = ['0-30 DIAS', '31-60 DIAS', '61-90 DIAS', '+90 DIAS', 'SIN CLASIFICAR'];
// today se construye exclusivamente con cdmxDate(), nunca desde una petición.
const AGE_SQL = today => `CASE
  WHEN p.fecha_evento IS NULL OR DATEDIFF('${today}', p.fecha_evento) < 0 THEN 'SIN CLASIFICAR'
  WHEN DATEDIFF('${today}', p.fecha_evento) <= 30 THEN '0-30 DIAS'
  WHEN DATEDIFF('${today}', p.fecha_evento) <= 60 THEN '31-60 DIAS'
  WHEN DATEDIFF('${today}', p.fecha_evento) <= 90 THEN '61-90 DIAS'
  ELSE '+90 DIAS' END`;
const STATUS_SQL = `CASE WHEN p.estatus_operativo='CANCELADO' THEN 'CANCELADO'
  WHEN ${INVALID_SQL} THEN 'INCONSISTENTE'
  WHEN ${RAW_BALANCE_SQL} = 0 THEN 'DEVUELTO'
  WHEN ${RETURN_QTY_SQL} > 0 THEN 'PARCIAL'
  ELSE 'ACTIVO' END`;
function sortAges(rows, label) {
  return rows.sort((a,b) => AGE_ORDER.indexOf(label(a)) - AGE_ORDER.indexOf(label(b)));
}

function failScope() {
  const e = new Error('No existe un alcance autorizado para consultar Préstamos.');
  e.status = 403;
  e.code = 'ALMACEN_NS_SCOPE_UNRESOLVED';
  throw e;
}

function authorizedCompanies(scope) {
  const ids = new Set((scope && Array.isArray(scope.subsidiaryIds)
    ? scope.subsidiaryIds : []).map(String));
  if (!ids.size || !Array.isArray(scope.subsidiaries)) failScope();
  const values = [];
  for (const item of scope.subsidiaries) {
    if (!ids.has(String(item.id))) failScope();
    for (const alias of [item.domain, ...(item.aliases || []), String(item.id)]) {
      const key = companyKey(alias);
      if (key && !values.includes(key)) values.push(key);
    }
  }
  if (!values.length) failScope();
  return values;
}

function loanWhere(scope, query = {}, today = cdmxDate()) {
  const companies = authorizedCompanies(scope);
  const clauses = [COMPANY_SQL + ' IN (?)'];
  const args = [companies];
  const status = String(query.status || 'ACTIVOS').toUpperCase();
  if (status === 'ACTIVOS') clauses.push("p.estatus_operativo='ACTIVO'",ACTIVE_SQL);
  else if (status === 'DEVUELTOS') clauses.push("p.estatus_operativo='ACTIVO'",CLOSED_SQL);
  else if (status === 'CANCELADOS') clauses.push("p.estatus_operativo='CANCELADO'");
  else if (status !== 'TODOS') throw assignmentError('Estatus de préstamo inválido.', 400, 'ALMACEN_PRESTAMOS_ESTATUS_INVALID');
  const company = String(query.company || '').trim().slice(0, 255);
  if (company && company !== 'todas') {
    clauses.push('p.empresa = ?');
    args.push(company);
  }
  const responsible = String(query.responsible || '').trim().slice(0, 255);
  if (responsible && responsible !== 'todos') {
    clauses.push(RESPONSIBLE_SQL + ' = ?');
    args.push(responsible);
  }
  const age = String(query.age || '').trim().slice(0, 80);
  if (age && age !== 'todas') {
    clauses.push('(' + AGE_SQL(today) + ') = ?');
    args.push(age);
  }
  const search = String(query.q || '').trim().slice(0, MAX_QUERY);
  if (search) {
    clauses.push('(p.nombre_articulo LIKE ? OR p.codigo LIKE ? OR p.ag LIKE ? OR p.sitio LIKE ? OR p.responsable LIKE ?)');
    for (let i = 0; i < 5; i++) args.push('%' + search + '%');
  }
  return { where: 'WHERE ' + clauses.join(' AND '), args };
}

function numeric(value) {
  return value == null ? null : Number(value);
}

const MANUAL_COMPANIES = Object.freeze([
  'United Elevadores',
  'Corellian SA de CV'
]);

function assignmentError(message, status, code) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}

function loanSource(scope, count) {
  const total = Number(count || 0);
  return {
    provider: 'AIVEN',
    tipoFuente: 'PRESTAMOS_AIVEN',
    archivoOrigen: 'Aiven · almacen_ns_prestamos',
    activo: true,
    loaded: total > 0,
    filas: total,
    datasets: {
      PRESTAMO: { filas: total, available: total > 0, hojaOrigen: 'Tabla almacen_ns_prestamos' }
    },
    scopeDomains: scope.domains || []
  };
}

const cdmxFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit'
});
function cdmxDate() {
  const parts = Object.fromEntries(cdmxFormatter.formatToParts(new Date())
    .filter(item => ['year', 'month', 'day'].includes(item.type))
    .map(item => [item.type, item.value]));
  return [parts.year, parts.month, parts.day].join('-');
}

async function getLoanCatalogs(scope) {
  const today = cdmxDate();
  const f = loanWhere(scope, {}, today);
  const [companies, responsibles, ages] = await Promise.all([
    db.query('SELECT p.empresa AS empresa, COUNT(*) AS total FROM almacen_ns_prestamos p ' + RETURN_JOIN + ' ' +
      f.where + ' GROUP BY p.empresa ORDER BY p.empresa', f.args),
    db.query('SELECT DISTINCT ' + RESPONSIBLE_SQL + ' AS responsable FROM almacen_ns_prestamos p ' + RETURN_JOIN + ' ' +
      f.where + ' ORDER BY responsable', f.args),
    db.query('SELECT DISTINCT ' + AGE_SQL(today) + ' AS antiguedad ' +
      'FROM almacen_ns_prestamos p ' + RETURN_JOIN + ' ' + f.where + ' ORDER BY antiguedad', f.args)
  ]);
  const total = companies[0].reduce((sum, row) => sum + Number(row.total || 0), 0);
  return {
    ok: true, available: total > 0, kind: 'PRESTAMOS',
    source: loanSource(scope, total),
    companies: companies[0].map(row => row.empresa),
    responsibles: responsibles[0].map(row => row.responsable),
    ages: sortAges(ages[0].map(row => row.antiguedad), x => x)
  };
}

async function getLoanSummary(scope, query = {}) {
  const today = cdmxDate();
  const f = loanWhere(scope, { company: query.company }, today);
  const [stats, ages, responsibles] = await Promise.all([
    db.query('SELECT COUNT(*) AS articulos, SUM(' + BALANCE_SQL + ') AS piezas, ' +
      'SUM(CASE WHEN ' + INVALID_SQL + ' THEN 1 ELSE 0 END) AS inconsistenciasSaldo, ' +
      'SUM(' + CATALOG_TOTAL_COST_SQL + ') AS valorTotal, COUNT(DISTINCT NULLIF(TRIM(p.responsable), \'\')) AS responsables, ' +
      'SUM(CASE WHEN COALESCE(cat.costos_distintos_catalogo,0)>1 THEN 1 ELSE 0 END) AS discrepanciasCosto ' +
      'FROM almacen_ns_prestamos p ' + RETURN_JOIN + ' ' + CATALOG_COST_JOIN + ' ' + f.where, f.args),
    db.query('SELECT ' + AGE_SQL(today) + ' AS antiguedad, ' +
      'COUNT(*) AS articulos, SUM(' + CATALOG_TOTAL_COST_SQL + ') AS valorTotal ' +
      'FROM almacen_ns_prestamos p ' + RETURN_JOIN + ' ' + CATALOG_COST_JOIN + ' ' + f.where + ' GROUP BY 1 ORDER BY antiguedad', f.args),
    db.query('SELECT ' + RESPONSIBLE_SQL + ' AS responsable, COUNT(*) AS articulos, ' +
      'SUM(' + BALANCE_SQL + ') AS cantidad, SUM(' + CATALOG_TOTAL_COST_SQL + ') AS valorTotal, ' +
      'SUM(CASE WHEN COALESCE(cat.costos_distintos_catalogo,0)>1 THEN 1 ELSE 0 END) AS discrepanciasCosto, ' +
      'MIN(p.fecha_evento) AS desde, ' +
      'CASE WHEN MIN(p.fecha_evento) IS NULL THEN NULL ELSE GREATEST(0, DATEDIFF(?, MIN(p.fecha_evento))) END AS diasPrestamo, ' +
      "COUNT(DISTINCT NULLIF(TRIM(p.sitio), '')) AS sitios " +
      'FROM almacen_ns_prestamos p ' + RETURN_JOIN + ' ' + CATALOG_COST_JOIN + ' ' + f.where +
      ' GROUP BY responsable ORDER BY valorTotal DESC, responsable', [today, ...f.args])
  ]);
  const k = stats[0][0] || {};
  const totalValue = numeric(k.valorTotal);
  return {
    ok: true, available: Number(k.articulos || 0) > 0,
    kind: 'PRESTAMOS',
    source: loanSource(scope, k.articulos),
    kpis: {
      articulos: Number(k.articulos || 0),
      piezas: numeric(k.piezas),
      valorTotal: totalValue,
      responsables: Number(k.responsables || 0),
      discrepanciasCosto: Number(k.discrepanciasCosto || 0),
      inconsistenciasSaldo: Number(k.inconsistenciasSaldo || 0)
    },
    ages: sortAges(ages[0].map(row => ({
      antiguedad: row.antiguedad,
      articulos: Number(row.articulos || 0),
      valorTotal: numeric(row.valorTotal)
    })), row => row.antiguedad),
    rows: responsibles[0].map(row => ({
      responsable: row.responsable,
      articulos: Number(row.articulos || 0),
      cantidad: numeric(row.cantidad),
      valorTotal: numeric(row.valorTotal),
      discrepanciasCosto: Number(row.discrepanciasCosto || 0),
      porcentaje: totalValue > 0 && row.valorTotal != null
        ? (Number(row.valorTotal) / totalValue) * 100 : null,
      diasPrestamo: numeric(row.diasPrestamo),
      desde: row.desde,
      sitios: Number(row.sitios || 0)
    }))
  };
}

async function getLoans(scope, query = {}) {
  const today = cdmxDate();
  const f = loanWhere(scope, query, today);
  const pg = Number(query.page);
  const page = Number.isInteger(pg) && pg >= 1 ? Math.min(pg, 1000000) : 1;
  const offset = (page - 1) * PAGE_SIZE;
  const [data, stats] = await Promise.all([
    db.query('SELECT p.id_prestamo AS id, p.id_articulo_ns AS idArticuloNs, ' +
      'p.nombre_articulo AS articulo, p.codigo, p.ag, p.empresa, ' +
      "COALESCE(p.folio_prestamo,CONCAT('HIST-',p.id_prestamo)) AS folio,p.linea_folio AS linea, " +
      'p.id_subsidiaria_ns AS idSubsidiariaNs,p.id_ubicacion_origen_ns AS idUbicacionNs,p.almacen_origen AS almacenOrigen,p.almacen_destino AS almacenDestino,p.id_usuario_responsable AS idUsuarioResponsable,p.ov_referencias_json AS referenciasOv,p.id_lote_inventario_conciliado AS loteConciliado, ' +
      'p.responsable, p.sitio, p.cantidad AS cantidadPrestada, ' +
      RETURN_QTY_SQL + ' AS cantidadDevuelta, ' + BALANCE_SQL + ' AS cantidad, ' +
      BALANCE_SQL + ' AS saldoPendiente, ' + RAW_BALANCE_SQL + ' AS saldoCalculado, ' +
      STATUS_SQL + ' AS estatus, ' + CATALOG_TOTAL_COST_SQL + ' AS costo, ' +
      CATALOG_UNIT_COST_SQL + ' AS costoUnitario, ' +
      'COALESCE(cat.costos_distintos_catalogo,0) AS costosCatalogo, ' +
      'CASE WHEN COALESCE(cat.costos_distintos_catalogo,0)>1 THEN 1 ELSE 0 END AS costoDiscrepante, ' +
      'p.fecha_evento AS fecha, ' +
      'CASE WHEN p.fecha_evento IS NULL THEN NULL ELSE GREATEST(0, DATEDIFF(?, p.fecha_evento)) END AS dias, ' +
      AGE_SQL(today) + ' AS antiguedad FROM almacen_ns_prestamos p ' + RETURN_JOIN + ' ' + CATALOG_COST_JOIN + ' ' + f.where +
      ' ORDER BY p.id_prestamo DESC LIMIT ? OFFSET ?', [today, ...f.args, PAGE_SIZE, offset]),
    db.query('SELECT COUNT(*) AS articulos, SUM(' + BALANCE_SQL + ') AS cantidad, ' +
      'SUM(CASE WHEN ' + INVALID_SQL + ' THEN 1 ELSE 0 END) AS inconsistenciasSaldo, ' +
      'SUM(' + CATALOG_TOTAL_COST_SQL + ') AS valorTotal, ' +
      'SUM(CASE WHEN COALESCE(cat.costos_distintos_catalogo,0)>1 THEN 1 ELSE 0 END) AS discrepanciasCosto ' +
      'FROM almacen_ns_prestamos p ' + RETURN_JOIN + ' ' + CATALOG_COST_JOIN + ' ' + f.where, f.args)
  ]);
  const row = stats[0][0] || {};
  const total = Number(row.articulos || 0);
  return {
    ok: true, available: total > 0, kind: 'PRESTAMOS',
    source: loanSource(scope, total),
    rows: data[0].map(item => ({
      ...item, referenciasOv:parseOv(item.referenciasOv), cantidad: numeric(item.cantidad),
      cantidadPrestada: numeric(item.cantidadPrestada),
      cantidadDevuelta: numeric(item.cantidadDevuelta),
      saldoPendiente: numeric(item.saldoPendiente),
      saldoCalculado: numeric(item.saldoCalculado),
      costo: numeric(item.costo), costoUnitario: numeric(item.costoUnitario),
      costosCatalogo: Number(item.costosCatalogo || 0),
      costoDiscrepante: Number(item.costoDiscrepante || 0) > 0,
      dias: numeric(item.dias)
    })),
    summary: {
      articulos: total,
      cantidad: numeric(row.cantidad),
      valorTotal: numeric(row.valorTotal),
      discrepanciasCosto: Number(row.discrepanciasCosto || 0),
      inconsistenciasSaldo: Number(row.inconsistenciasSaldo || 0)
    },
    pagination: {
      page, pageSize: PAGE_SIZE, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE))
    }
  };
}

// El historial de entradas usa el alcance del préstamo padre, no el folio
// aportado por el cliente. No hay escritura ni aprobación adicional aquí.
async function getLoanReturns(scope, query = {}) {
  const companies = authorizedCompanies(scope);
  const clauses = [COMPANY_SQL + ' IN (?)'];
  const args = [companies];
  const company = String(query.company || '').trim();
  if (company && company !== 'todas') {
    if (company.length > 255) throw assignmentError('Empresa inválida.',400,'ALMACEN_PRESTAMOS_EMPRESA_INVALID');
    clauses.push('p.empresa = ?'); args.push(company);
  }
  const folio = String(query.folio || '').trim();
  if (folio) {
    if (folio.length > 100) throw assignmentError('Folio inválido.',400,'ALMACEN_PRESTAMOS_FOLIO_INVALID');
    clauses.push('r.folio_devolucion = ?'); args.push(folio);
  }
  const loanId = String(query.loanId || '').trim();
  if (loanId) {
    if (!/^[1-9]\d{0,19}$/.test(loanId) || BigInt(loanId) > 18446744073709551615n) {
      throw assignmentError('Préstamo inválido.',400,'ALMACEN_PRESTAMOS_ID_INVALID');
    }
    clauses.push('r.id_prestamo = ?'); args.push(loanId);
  }
  const status = String(query.status || 'TODOS').toUpperCase();
  if (status !== 'TODOS') {
    if (!['PENDIENTE','VALIDADA','RECHAZADA','CANCELADA'].includes(status)) {
      throw assignmentError('Estatus de devolución inválido.',400,'ALMACEN_PRESTAMOS_ESTATUS_INVALID');
    }
    clauses.push('r.estatus_validacion = ?'); args.push(status);
  }
  const pg = Number(query.page);
  const page = Number.isInteger(pg) && pg >= 1 ? Math.min(pg,1000000) : 1;
  const offset = (page - 1) * PAGE_SIZE;
  const from = ' FROM almacen_ns_prestamos_devoluciones r INNER JOIN almacen_ns_prestamos p ON p.id_prestamo=r.id_prestamo WHERE ' + clauses.join(' AND ');
  const [data, count] = await Promise.all([
    db.query('SELECT r.id_devolucion AS id, r.id_prestamo AS idPrestamo, r.folio_devolucion AS folio, ' +
      'r.fecha_devolucion AS fecha, r.cantidad_devuelta AS cantidadDevuelta, r.personal_devuelve AS personalDevuelve, ' +
      'r.sitio_origen AS sitioOrigen, r.condicion_material AS condicion, r.observaciones, ' +
      'r.estatus_validacion AS estatus, r.fecha_resolucion AS fechaResolucion, r.observaciones_validacion AS observacionesValidacion, ' +
      'r.linea_folio AS linea,r.id_ubicacion_receptora_ns AS idUbicacionReceptoraNs,r.almacen_receptor AS almacenReceptor, ' +
      'p.empresa, p.responsable, p.nombre_articulo AS articulo, p.id_articulo_ns AS idArticuloNs, p.ag' +
      from + ' ORDER BY r.fecha_devolucion DESC,r.id_devolucion DESC LIMIT ? OFFSET ?', [...args,PAGE_SIZE,offset]),
    db.query('SELECT COUNT(*) AS total' + from,args)
  ]);
  const total = Number(count[0][0]?.total || 0);
  return {ok:true, available:total > 0, kind:'DEVOLUCIONES',
    rows:data[0].map(row => ({...row,cantidadDevuelta:numeric(row.cantidadDevuelta)})),
    pagination:{page,pageSize:PAGE_SIZE,total,pages:Math.max(1,Math.ceil(total/PAGE_SIZE))}};
}

async function getPendingCompanyAssignments(scope) {
  const [rows] = await db.query(
    `SELECT TRIM(p.responsable) AS responsable, COUNT(*) AS registros
       FROM almacen_ns_prestamos p
      WHERE (p.empresa IS NULL OR TRIM(p.empresa) = '')
        AND p.responsable IS NOT NULL
        AND TRIM(p.responsable) <> ''
      GROUP BY TRIM(p.responsable)
      ORDER BY registros DESC, responsable`
  );

  return {
    ok: true,
    available: true,
    rows: rows.map(row => ({
      responsable: row.responsable,
      registros: Number(row.registros || 0)
    }))
  };
}

async function assignLoanCompany(scope, input = {}) {
  const responsable = String(input.responsable || '').trim();
  const empresa = String(input.empresa || '').trim();

  if (!responsable || responsable.length > 255) {
    throw assignmentError(
      'Responsable requerido.',
      400,
      'ALMACEN_PRESTAMOS_RESPONSABLE_REQUIRED'
    );
  }
  if (!MANUAL_COMPANIES.includes(empresa)) {
    throw assignmentError(
      'Empresa no permitida para la asignacion manual.',
      400,
      'ALMACEN_PRESTAMOS_EMPRESA_INVALID'
    );
  }

  const [result] = await db.query(
    `UPDATE almacen_ns_prestamos
        SET empresa = ?
      WHERE id_prestamo > 0
        AND (empresa IS NULL OR TRIM(empresa) = '')
        AND TRIM(responsable) = ?`,
    [empresa, responsable]
  );

  const updated = Number(result && result.affectedRows || 0);
  if (!updated) {
    throw assignmentError(
      'No existen registros pendientes para este responsable.',
      404,
      'ALMACEN_PRESTAMOS_PENDIENTE_NOT_FOUND'
    );
  }

  return {ok:true, responsable, empresa, actualizados:updated};
}

module.exports = {
  getLoanCatalogs,
  getLoanSummary,
  getLoans,
  getLoanReturns,
  getPendingCompanyAssignments,
  assignLoanCompany
};
