'use strict';

// Préstamos: lectura independiente de la tabla oficial en Aiven.
// Saldo oficial en Aiven: las devoluciones válidas no alteran la cantidad
// original. La condición física se valida al registrar la devolución;
// los registros rechazados, cancelados o pendientes no descuentan.
const db = require('../../config/db');
const {companyKey,parseOv,authorizedLoan,exactTransferReference} = require('./almacen.prestamos-operation-service');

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
    SELECT id_prestamo, SUM(cantidad_devuelta) AS cantidad_devuelta,
      SUM(CASE WHEN condicion_material='DAÑADO' THEN cantidad_devuelta ELSE 0 END) AS cantidad_danada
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
  const clauses = [COMPANY_SQL + ' IN (?)','(p.id_subsidiaria_ns IS NULL OR p.id_subsidiaria_ns IN (?))'];
  const args = [companies,scope.subsidiaryIds];
  const status = String(query.status || 'ACTIVOS').toUpperCase();
  if (status === 'ACTIVOS') clauses.push("p.estatus_operativo='ACTIVO'",ACTIVE_SQL);
  else if (status === 'DEVUELTOS') clauses.push("p.estatus_operativo='ACTIVO'",CLOSED_SQL);
  else if (status === 'CANCELADOS') clauses.push("p.estatus_operativo='CANCELADO'");
  else if (status !== 'TODOS') throw assignmentError('Estatus de préstamo inválido.', 400, 'ALMACEN_PRESTAMOS_ESTATUS_INVALID');
  if(query.conOv==='1'||query.conOv===true)clauses.push('JSON_LENGTH(p.ov_referencias_json)>0');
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
  const folio=String(query.folio||'').trim();
  if(folio){
    if(folio.length>100)throw assignmentError('Folio inválido.',400,'ALMACEN_PRESTAMOS_FOLIO_INVALID');
    clauses.push("(p.folio_prestamo=? OR (p.folio_prestamo IS NULL AND CONCAT('HIST-',p.id_prestamo)=?))");
    args.push(folio,folio);
  }
  for(const [field,operator] of [['fechaDesde','>='],['fechaHasta','<=']]){
    const v=String(query[field]||'').trim();
    if(v){
      const parsed=new Date(v+'T00:00:00Z');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(parsed.valueOf())||parsed.toISOString().slice(0,10)!==v)
        throw assignmentError('Fecha inválida.',400,'ALMACEN_PRESTAMOS_FECHA_INVALID');
      clauses.push('p.fecha_evento '+operator+' ?');args.push(v);
    }
  }
  const sitio=String(query.sitio||'').trim().slice(0,500);
  if(sitio){clauses.push('p.sitio=?');args.push(sitio);}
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
    db.query('SELECT CAST(p.id_prestamo AS CHAR) AS id, CAST(p.id_articulo_ns AS CHAR) AS idArticuloNs, ' +
      'p.nombre_articulo AS articulo, p.codigo, p.ag, p.empresa, ' +
      "COALESCE(p.folio_prestamo,CONCAT('HIST-',p.id_prestamo)) AS folio,p.linea_folio AS linea, " +
      'p.id_subsidiaria_ns AS idSubsidiariaNs,p.id_ubicacion_origen_ns AS idUbicacionNs,p.almacen_origen AS almacenOrigen,p.almacen_destino AS almacenDestino,CAST(p.id_usuario_responsable AS CHAR) AS idUsuarioResponsable,p.ov_referencias_json AS referenciasOv,p.id_lote_inventario_conciliado AS loteConciliado, ' +
      'p.responsable, p.sitio, p.cantidad AS cantidadPrestada, CAST(p.cantidad AS CHAR) AS cantidadPrestadaExacta, ' +
      RETURN_QTY_SQL + ' AS cantidadDevuelta, ' + BALANCE_SQL + ' AS cantidad, ' +
      BALANCE_SQL + ' AS saldoPendiente, CAST('+BALANCE_SQL+' AS CHAR) AS saldoPendienteExacto, ' + RAW_BALANCE_SQL + ' AS saldoCalculado, ' +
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
  const clauses = [COMPANY_SQL + ' IN (?)','(p.id_subsidiaria_ns IS NULL OR p.id_subsidiaria_ns IN (?))'];
  const args = [companies,scope.subsidiaryIds];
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
    db.query('SELECT CAST(r.id_devolucion AS CHAR) AS id, CAST(r.id_prestamo AS CHAR) AS idPrestamo, r.folio_devolucion AS folio, ' +
      'r.fecha_devolucion AS fecha, r.cantidad_devuelta AS cantidadDevuelta, CAST(r.cantidad_devuelta AS CHAR) AS cantidadExacta, r.personal_devuelve AS personalDevuelve, ' +
      'r.sitio_origen AS sitioOrigen, r.condicion_material AS condicion, r.observaciones, ' +
      'r.estatus_validacion AS estatus, r.fecha_resolucion AS fechaResolucion, r.observaciones_validacion AS observacionesValidacion, ' +
      'r.linea_folio AS linea,r.id_ubicacion_receptora_ns AS idUbicacionReceptoraNs,r.almacen_receptor AS almacenReceptor, ' +
      'p.empresa, p.responsable, p.nombre_articulo AS articulo, CAST(p.id_articulo_ns AS CHAR) AS idArticuloNs, p.ag,p.id_subsidiaria_ns AS idSubsidiariaNs' +
      from + ' ORDER BY r.fecha_devolucion DESC,r.id_devolucion DESC LIMIT ? OFFSET ?', [...args,PAGE_SIZE,offset]),
    db.query('SELECT COUNT(*) AS total' + from,args)
  ]);
  const total = Number(count[0][0]?.total || 0);
  return {ok:true, available:total > 0, kind:'DEVOLUCIONES',
    rows:data[0].map(row => ({...row,cantidadDevuelta:numeric(row.cantidadDevuelta)})),
    pagination:{page,pageSize:PAGE_SIZE,total,pages:Math.max(1,Math.ceil(total/PAGE_SIZE))}};
}


async function getLoanHistory(scope,idValue){
  const id=String(idValue||'');
  const f=loanWhere(scope,{status:'TODOS'});
  if(!/^[1-9]\d{0,19}$/.test(id)||BigInt(id)>18446744073709551615n)
    throw assignmentError('Préstamo inválido.',400,'ALMACEN_PRESTAMOS_ID_INVALID');
  const [rows]=await db.query('SELECT CAST(p.id_prestamo AS CHAR) AS id,p.empresa,p.id_subsidiaria_ns AS idSubsidiariaNs,'+
    "COALESCE(p.folio_prestamo,CONCAT('HIST-',p.id_prestamo)) AS folio,p.historial_operativo AS historial "+
    'FROM almacen_ns_prestamos p '+f.where+' AND p.id_prestamo=CAST(? AS UNSIGNED)',[...f.args,id]);
  if(rows.length!==1)throw assignmentError('Préstamo no disponible.',404,'ALMACEN_PRESTAMOS_NOT_FOUND');
  const p=rows[0];authorizedLoan(scope,p);
  const [returns]=await db.query('SELECT CAST(id_devolucion AS CHAR) AS id,folio_devolucion AS folio,historial_operativo AS historial '+
    'FROM almacen_ns_prestamos_devoluciones WHERE id_prestamo=CAST(? AS UNSIGNED) ORDER BY id_devolucion DESC LIMIT 101',[id]);
  return {ok:true,folio:p.folio,historial:parseOv(p.historial),devoluciones:returns.slice(0,100).map(row=>({...row,historial:parseOv(row.historial)})),
    devolucionesTruncadas:returns.length>100};
}

async function getLoanMetrics(scope,query={}){
  const f=loanWhere(scope,{company:query.company,status:'TODOS'});
  const from=' FROM almacen_ns_prestamos p '+RETURN_JOIN+' '+CATALOG_COST_JOIN+' '+f.where+" AND p.estatus_operativo='ACTIVO'";
  const [rows]=await db.query("SELECT COUNT(*) AS lineas,COUNT(DISTINCT COALESCE(p.folio_prestamo,CONCAT('HIST-',p.id_prestamo))) AS folios,"+
    'SUM(p.cantidad) AS piezasPrestadas,SUM(p.cantidad*cat.costo_unitario_catalogo) AS montoPrestado, '+
    'SUM('+RETURN_QTY_SQL+') AS piezasDevueltas,SUM(COALESCE(d.cantidad_danada,0)) AS piezasDanadas, '+
    'SUM(COALESCE(d.cantidad_danada,0)*cat.costo_unitario_catalogo) AS valorDanado, '+
    'SUM('+BALANCE_SQL+') AS piezasPendientes,SUM('+CATALOG_TOTAL_COST_SQL+') AS valorPendiente, '+
    'SUM(CASE WHEN cat.costo_unitario_catalogo IS NULL THEN 1 ELSE 0 END) AS sinCosto, '+
    'SUM(CASE WHEN '+INVALID_SQL+' THEN 1 ELSE 0 END) AS inconsistencias, '+
    'SUM(CASE WHEN '+RAW_BALANCE_SQL+' > 0 AND JSON_LENGTH(p.ov_referencias_json)>0 THEN 1 ELSE 0 END) AS lineasConOvPendiente'+from,f.args);
  const today=cdmxDate(),current=today.slice(0,7)+'-01',prevDate=new Date(current+'T00:00:00Z');
  prevDate.setUTCMonth(prevDate.getUTCMonth()-1);
  const previous=prevDate.toISOString().slice(0,10);
  const [months]=await db.query("SELECT DATE_FORMAT(p.fecha_evento,'%Y-%m') AS mes,COUNT(DISTINCT p.folio_prestamo) AS folios, "+
    'SUM(p.cantidad) AS piezas,SUM(p.cantidad*cat.costo_unitario_catalogo) AS valor'+from+
    ' AND p.folio_prestamo IS NOT NULL AND p.fecha_evento>=? AND p.fecha_evento<=? GROUP BY 1 ORDER BY 1',[...f.args,previous,today]);
  return {ok:true,fecha:today,kpis:Object.fromEntries(Object.entries(rows[0]||{}).map(([k,v])=>[k,numeric(v)])),
    comparativo:{mesActual:current.slice(0,7),mesAnterior:previous.slice(0,7),
      observado:months.map(row=>({...row,folios:Number(row.folios),piezas:numeric(row.piezas),valor:numeric(row.valor)})),
      coberturaCompleta:false,variacionPorcentual:null,
      nota:'Altas operativas observadas; los históricos importados contienen saldos, no el universo de operaciones anteriores.'}};
}
async function getLoanReconciliation(scope,query,activeSource){
  const f=loanWhere(scope,{company:query.company,status:'TODOS',folio:query.folio});
  const source=await activeSource(scope);
  if(!source?.loaded)return {ok:true,source:null,rows:[],pagination:{page:1,pageSize:PAGE_SIZE,total:0,pages:1}};
  const n=Number(query.page),page=Number.isInteger(n)&&n>0?Math.min(n,1000000):1;
  const where=f.where+" AND p.estatus_operativo='ACTIVO' AND p.folio_prestamo IS NOT NULL AND p.id_lote_inventario_conciliado IS NULL";
  const [rows]=await db.query('SELECT CAST(p.id_prestamo AS CHAR) AS idPrestamo,p.folio_prestamo AS folio,p.empresa,p.nombre_articulo AS articulo,'+
    'CAST(p.id_articulo_ns AS CHAR) AS idArticuloNs,p.id_subsidiaria_ns AS idSubsidiariaNs,p.id_ubicacion_origen_ns AS idUbicacionNs,'+
    'p.almacen_origen AS almacenOrigen,p.fecha_evento AS fecha,p.cantidad,p.id_lote_inventario_salida AS loteSalida,p.stock_corte_salida AS stockSalida,'+
    'i.fisico AS stockActual,CASE WHEN i.fisico IS NULL THEN NULL ELSE i.fisico-p.stock_corte_salida END AS diferencia '+
    'FROM almacen_ns_prestamos p LEFT JOIN almacen_ns_inventario i ON i.id_lote=? AND i.id_articulo_ns=p.id_articulo_ns '+
    'AND i.id_subsidiaria_ns=p.id_subsidiaria_ns AND i.id_ubicacion_ns=p.id_ubicacion_origen_ns '+where+
    ' ORDER BY p.id_prestamo DESC LIMIT ? OFFSET ?',[source.loteImportacion,...f.args,PAGE_SIZE,(page-1)*PAGE_SIZE]);
  const [count]=await db.query('SELECT COUNT(*) AS total FROM almacen_ns_prestamos p '+where,f.args);
  const total=Number(count[0]?.total||0);
  return {ok:true,source,rows:rows.map(row=>({...row,estado:row.stockActual==null?'SIN_EXISTENCIA_CONTRASTABLE':
    row.loteSalida===source.loteImportacion?'MISMO_CORTE':'PENDIENTE_CONTRASTE_433'})),
    pagination:{page,pageSize:PAGE_SIZE,total,pages:Math.max(1,Math.ceil(total/PAGE_SIZE))}};
}
async function getReconciliationMovements(scope,id,activeSource){
  const f=loanWhere(scope,{status:'TODOS'});
  if(!/^[1-9]\d{0,19}$/.test(String(id))||BigInt(id)>18446744073709551615n)
    throw assignmentError('Préstamo inválido.',400,'ALMACEN_PRESTAMOS_ID_INVALID');
  const [parents]=await db.query('SELECT p.folio_prestamo AS folio,CAST(p.id_articulo_ns AS CHAR) AS idArticuloNs,p.empresa,'+
    'p.id_subsidiaria_ns AS idSubsidiariaNs,p.id_ubicacion_origen_ns AS idUbicacionNs,p.fecha_evento AS fecha,p.cantidad '+
    'FROM almacen_ns_prestamos p '+f.where+' AND p.id_prestamo=CAST(? AS UNSIGNED)',[...f.args,String(id)]);
  if(parents.length!==1)throw assignmentError('Préstamo no disponible.',404,'ALMACEN_PRESTAMOS_NOT_FOUND');
  const p=parents[0];authorizedLoan(scope,p);const source=await activeSource(scope);
  if(!source?.loaded||!p.folio||!p.fecha)return {ok:true,source,rows:[]};
  const [rows]=await db.query('SELECT CAST(m.id_movimiento AS CHAR) AS idMovimiento,m.tipo_transaccion AS tipo,m.numero_documento AS documento,'+
    'm.descripcion,m.fecha_transaccion AS fecha,m.cantidad,m.motivo_salida AS motivo,'+
    'CASE WHEN used.id_prestamo IS NULL THEN 0 ELSE 1 END AS aplicado '+
    'FROM almacen_ns_movimientos m INNER JOIN almacen_ns_lotes l ON l.id_lote=m.ultimo_lote_id '+
    'LEFT JOIN almacen_ns_prestamos used ON used.id_movimiento_conciliado=m.id_movimiento '+
    "WHERE m.estado_origen='VIGENTE' AND l.tipo_fuente='MOVIMIENTOS_433' AND l.estado='PUBLICADO' AND l.es_completo=1 "+
    'AND m.id_articulo_ns=CAST(? AS UNSIGNED) AND m.id_subsidiaria_ns=? AND m.id_ubicacion_ns=? AND m.fecha_transaccion>=? AND m.fecha_transaccion<? '+
    'ORDER BY m.fecha_transaccion DESC,m.id_movimiento DESC LIMIT 100',[p.idArticuloNs,p.idSubsidiariaNs,p.idUbicacionNs,p.fecha,source.fechaCorte]);
  return {ok:true,source,rows:rows.map(row=>({...row,clasificacion:exactTransferReference(row,p.folio)?'REFERENCIA_PRESTAMO':
    String(row.tipo||'').toUpperCase().includes('TRANSFERENCIA')?'TRANSFERENCIA_SIN_VINCULO':'MOVIMIENTO_NS_NO_VINCULADO'}))};
}
function htmlEscape(value){return String(value??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderVoucherHtml(voucher){
  const rows=voucher.rows.map(row=>'<tr>'+[row.articulo,row.ag,row.cantidad,row.almacenOrigen,row.almacenReceptor||row.almacenDestino,row.condicion,row.estatus].map(v=>'<td>'+htmlEscape(v)+'</td>').join('')+'</tr>').join('');
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>'+htmlEscape(voucher.folio)+'</title>'+
    '<style>body{font:14px Arial,sans-serif;margin:32px;color:#222}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:7px;text-align:left}small{color:#555}footer{margin-top:72px;display:flex;justify-content:space-around}@media print{body{margin:10mm}}</style></head><body>'+
    '<h1>'+htmlEscape(voucher.tipo==='ENTREGA'?'Vale de entrega':'Vale de entrada por devolución')+'</h1><p>Folio: '+htmlEscape(voucher.folio)+'</p>'+
    '<p>Empresa: '+htmlEscape(voucher.rows[0]?.empresa)+' · Fecha: '+htmlEscape(voucher.rows[0]?.fecha)+'</p>'+
    '<p>Personal: '+htmlEscape(voucher.rows[0]?.personalDevuelve||voucher.rows[0]?.responsable)+' · Sitio: '+htmlEscape(voucher.rows[0]?.sitio)+'</p>'+
    '<table><thead><tr><th>Artículo</th><th>AG</th><th>Cantidad</th><th>Origen</th><th>Destino</th><th>Condición</th><th>Estado</th></tr></thead><tbody>'+rows+'</tbody></table>'+
    '<p><small>Registro vigente en Aiven. No acredita un movimiento físico confirmado por NetSuite.</small></p>'+
    '<footer><span>__________________<br>Entrega</span><span>__________________<br>Recepción</span></footer></body></html>';
}
async function getLoanVoucher(scope,tipo,folio){
  if(!['ENTREGA','DEVOLUCION'].includes(tipo)||!(/^(?:PRE|DEV)-[A-F0-9]{32}$/.test(folio)||/^HIST-[1-9]\d{0,19}$/.test(folio)))
    throw assignmentError('Vale inválido.',400,'ALMACEN_PRESTAMOS_FOLIO_INVALID');
  const historic=folio.startsWith('HIST-'),id=historic?folio.slice(5):null;
  if(id&&BigInt(id)>18446744073709551615n)throw assignmentError('Folio inválido.',400,'ALMACEN_PRESTAMOS_FOLIO_INVALID');
  let rows;
  if(tipo==='ENTREGA'){
    [rows]=await db.query('SELECT p.empresa,p.id_subsidiaria_ns AS idSubsidiariaNs,p.nombre_articulo AS articulo,p.ag,p.cantidad,'+
      'p.fecha_evento AS fecha,p.sitio,p.responsable,p.almacen_origen AS almacenOrigen,p.almacen_destino AS almacenDestino,p.estatus_operativo AS estatus '+
      'FROM almacen_ns_prestamos p WHERE '+(historic?'p.folio_prestamo IS NULL AND p.id_prestamo=CAST(? AS UNSIGNED)':'p.folio_prestamo=?')+
      ' ORDER BY p.linea_folio,p.id_prestamo',[historic?id:folio]);
  }else{
    [rows]=await db.query('SELECT p.empresa,p.id_subsidiaria_ns AS idSubsidiariaNs,p.nombre_articulo AS articulo,p.ag,r.cantidad_devuelta AS cantidad,'+
      'r.fecha_devolucion AS fecha,r.sitio_origen AS sitio,r.personal_devuelve AS personalDevuelve,p.almacen_origen AS almacenOrigen,'+
      'r.almacen_receptor AS almacenReceptor,r.condicion_material AS condicion,r.estatus_validacion AS estatus '+
      'FROM almacen_ns_prestamos_devoluciones r INNER JOIN almacen_ns_prestamos p ON p.id_prestamo=r.id_prestamo WHERE r.folio_devolucion=? ORDER BY r.linea_folio,r.id_devolucion',[folio]);
  }
  if(!rows.length)throw assignmentError('Vale no disponible.',404,'ALMACEN_PRESTAMOS_NOT_FOUND');
  for(const row of rows)authorizedLoan(scope,row);
  return {ok:true,tipo,folio,rows};
}

// Uso exclusivamente interno del job. Los candidatos se vuelven a validar
// contra el Guard de dominio y el permiso visual antes de emitir.
async function getLoanReminderCandidates(conn=db){
  const [rows]=await conn.query('SELECT DISTINCT CAST(p.id_usuario_responsable AS CHAR) AS idUsuario,p.empresa,'+
    'p.id_subsidiaria_ns AS idSubsidiariaNs FROM almacen_ns_prestamos p '+RETURN_JOIN+
    ' INNER JOIN usuarios u ON u.id_SB=p.id_usuario_responsable AND u.estado=1 '+
    "WHERE p.estatus_operativo='ACTIVO' AND "+RAW_BALANCE_SQL+' > 0 AND p.id_usuario_responsable IS NOT NULL');
  return rows;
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
  getLoanMetrics,getLoanReconciliation,getReconciliationMovements,getLoanVoucher,renderVoucherHtml,getLoanReminderCandidates,getLoanHistory,
  getPendingCompanyAssignments,
  assignLoanCompany
};
