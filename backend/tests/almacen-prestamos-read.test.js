'use strict';

// Préstamos Aiven: regresión de lectura, alcance estricto y clasificación manual controlada.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '../..');
const dbPath = require.resolve(path.join(root, 'backend/src/config/db.js'));
const queries = [];
const fakeDb = {
  async query(sql, params = []) {
    queries.push({sql, params});
    if (sql.includes('FROM almacen_ns_prestamos_devoluciones r INNER JOIN')) {
      if (sql.startsWith('SELECT COUNT')) return [[{total:1}]];
      return [[{id:20,idPrestamo:10,folio:'DEV-1',cantidadDevuelta:'2.5000',estatus:'VALIDADA',condicion:'FUNCIONAL'}]];
    }
    if (sql.includes("WHERE (p.empresa IS NULL OR TRIM(p.empresa) = '')") && sql.includes('GROUP BY TRIM(p.responsable)')) {
      return [[{responsable:'WILLIAM ALVAREZ',registros:18},{responsable:'CARLOS LOPEZ',registros:11}]];
    }
    if (sql.startsWith('UPDATE almacen_ns_prestamos')) {
      return [{affectedRows:18}];
    }
    if (/SELECT p.empresa AS empresa, COUNT\(\*\) AS total/.test(sql)) {
      return [[{empresa:'Corellian', total: 2}]];
    }
    if (sql.startsWith('SELECT DISTINCT') && sql.includes('AS responsable')) {
      return [[{responsable:'ANA'}, {responsable:'SIN RESPONSABLE'}]];
    }
    if (sql.startsWith('SELECT DISTINCT') && sql.includes('AS antiguedad')) {
      return [[{antiguedad:'31-60 DIAS'}]];
    }
    if (sql.startsWith('SELECT COUNT(*) AS articulos') && sql.includes('AS piezas')) {
      return [[{articulos:2,piezas:'3.5000',valorTotal:'100.0000',responsables:1,discrepanciasCosto:1}]];
    }
    if (sql.startsWith('SELECT COUNT(*) AS articulos') && sql.includes('AS cantidad')) {
      return [[{articulos:2,cantidad:'3.5000',valorTotal:'100.0000',discrepanciasCosto:1}]];
    }
    if (sql.includes('GROUP BY 1 ORDER BY antiguedad')) {
      return [[{antiguedad:'31-60 DIAS',articulos:2,valorTotal:'100.0000'}]];
    }
    if (sql.includes('GROUP BY responsable')) {
      return [[{responsable:'ANA',articulos:2,cantidad:'3.5000',valorTotal:'100.0000',discrepanciasCosto:1,desde:'2026-11-01',diasPrestamo:4,sitios:1}]];
    }
    if (sql.includes('ORDER BY p.id_prestamo DESC')) {
      return [[{id:10,idArticuloNs:'3',articulo:'Pieza de prueba',codigo:'AB3',ag:'AG3',
        empresa:'Corellian',responsable:'ANA',sitio:'AD 2',cantidad:'2.5000',cantidadPrestada:'5.0000',cantidadDevuelta:'2.5000',saldoPendiente:'2.5000',saldoCalculado:'2.5000',estatus:'PARCIAL',costo:null,
        costoUnitario:null,costosCatalogo:2,costoDiscrepante:1,fecha:'2026-11-01',dias:4,antiguedad:'31-60 DIAS'}]];
    }
    throw new Error('SQL no reconocido: '+sql.slice(0,100));
  }
};
require.cache[dbPath] = {id:dbPath,filename:dbPath,loaded:true,exports:fakeDb};
const loans = require('../src/modules/almacen/almacen.prestamos-query-service.js');

const scope = {
  subsidiaryIds:['2'],
  domains:['CORELLIAN'],
  subsidiaries:[{id:'2',domain:'CORELLIAN',aliases:['Corellian','Corellian SA de CV']}]
};
const dualScope = {
  subsidiaryIds:['2','3','5'],
  domains:['CORELLIAN','UNITED'],
  subsidiaries:[
    {id:'2',domain:'CORELLIAN',aliases:['Corellian','Corellian SA de CV']},
    {id:'3',domain:'NUBIAN',aliases:['Nubian']},
    {id:'5',domain:'UNITED',aliases:['United','United Elevadores']}
  ]
};

function assertSecurity() {
  for (const q of queries) {
    assert.match(q.sql,/FROM almacen_ns_prestamos p/);
    assert.match(q.sql,/IN \(\?\)/);
    const allowedCompanies = q.params.find(value => Array.isArray(value));
    assert.ok(Array.isArray(allowedCompanies),'Los permisos se aplican en SQL.');
    assert.ok(allowedCompanies.includes('CORELLIAN'));
    assert.ok(!allowedCompanies.includes('UNITED'));
    assert.doesNotMatch(q.sql,/\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE)\b/i);
  }
}

test('catálogos: Aiven independiente del lote Inventario y con alcance seguro', async () => {
  queries.length=0;
  const out=await loans.getLoanCatalogs(scope);
  assert.equal(out.ok,true);
  assert.equal(out.available,true);
  assert.equal(out.source.provider,'AIVEN');
  assert.equal(out.source.filas,2);
  assert.equal(out.source.datasets.PRESTAMO.filas,2);
  assert.deepEqual(out.companies,['Corellian']);
  assert.deepEqual(out.responsibles,['ANA','SIN RESPONSABLE']);
  assert.deepEqual(out.ages,['31-60 DIAS']);
  assertSecurity();
});

test('resumen: valor total suma cantidad por precio unitario de catálogo según AG', async () => {
  queries.length=0;
  const out=await loans.getLoanSummary(scope,{company:'Corellian'});
  assert.deepEqual(out.kpis,{articulos:2,piezas:3.5,valorTotal:100,responsables:1,discrepanciasCosto:1,inconsistenciasSaldo:0});
  assert.equal(out.rows[0].discrepanciasCosto,1);
  assert.equal(out.rows[0].porcentaje,100);
  assert.equal(out.rows[0].cantidad,3.5);
  assert.equal(out.rows[0].sitios,1);
  assert.equal(out.ages[0].articulos,2);
  assert.ok(queries.every(x=>x.params.includes('Corellian')));
  assert.ok(queries.every(x=>x.sql.includes('almacen_ns_catalogo_articulos')));
  assert.ok(queries.every(x=>x.sql.includes('ultimo_precio_compra')));
  assert.ok(queries.every(x=>x.sql.includes('p.cantidad - COALESCE(d.cantidad_devuelta, 0)') && x.sql.includes('* cat.costo_unitario_catalogo')));
  assert.ok(queries.every(x=>!x.sql.includes('SUM(p.valor)')));
  assertSecurity();
});

test('detalle: parámetros SQL, filtros y paginación por 30', async () => {
  queries.length=0;
  const out=await loans.getLoans(scope,{
    company:'Corellian',responsible:'ANA',age:'31-60 DIAS',q:'AG3',page:2
  });
  assert.equal(out.pagination.page,2);
  assert.equal(out.pagination.pageSize,30);
  assert.equal(out.pagination.total,2);
  assert.equal(out.rows[0].costo,null);
  assert.equal(out.rows[0].costoUnitario,null);
  assert.equal(out.rows[0].costosCatalogo,2);
  assert.equal(out.rows[0].costoDiscrepante,true);
  assert.equal(out.summary.discrepanciasCosto,1);
  assert.equal(out.rows[0].cantidad,2.5);
  assert.equal(out.rows[0].cantidadPrestada,5);
  assert.equal(out.rows[0].cantidadDevuelta,2.5);
  assert.equal(out.rows[0].saldoPendiente,2.5);
  assert.equal(out.rows[0].estatus,'PARCIAL');
  assert.equal(queries.length,2);
  assert.deepEqual(queries[0].params.slice(-2),[30,30]);
  assert.ok(queries.every(x=>x.params.includes('Corellian')&&x.params.includes('ANA')&&x.params.includes('31-60 DIAS')));
  assert.ok(queries.every(x=>x.sql.includes('almacen_ns_catalogo_articulos')));
  assert.ok(queries.every(x=>x.sql.includes('ultimo_precio_compra')));
  assert.ok(queries.every(x=>x.sql.includes('costos_distintos_catalogo')));
  assert.ok(queries[0].sql.includes('p.cantidad - COALESCE(d.cantidad_devuelta, 0)') && queries[0].sql.includes('* cat.costo_unitario_catalogo'));
  assert.doesNotMatch(queries[0].sql,/p\.valor AS costo/);
  assert.doesNotMatch(queries[0].sql,/p\.costo_unitario AS costoUnitario/);
  assertSecurity();
});

test('sin subsidiarias, no se ejecuta ninguna consulta ni se filtra solo en frontend', async () => {
  queries.length=0;
  await assert.rejects(loans.getLoanCatalogs({subsidiaryIds:[],subsidiaries:[]}),{status:403,code:'ALMACEN_NS_SCOPE_UNRESOLVED'});
  await assert.rejects(loans.getLoans({subsidiaryIds:['2'],subsidiaries:[{id:'5',domain:'UNITED',aliases:[]}]}),{status:403,code:'ALMACEN_NS_SCOPE_UNRESOLVED'});
  assert.equal(queries.length,0);
});

test('pendientes de empresa: se exponen con el permiso normal de Préstamos', async () => {
  queries.length=0;
  const out=await loans.getPendingCompanyAssignments(scope);
  assert.equal(out.available,true);
  assert.deepEqual(out.rows,[
    {responsable:'WILLIAM ALVAREZ',registros:18},
    {responsable:'CARLOS LOPEZ',registros:11}
  ]);
  assert.equal(queries.length,1);
  assert.match(queries[0].sql,/empresa IS NULL/);
  assert.match(queries[0].sql,/GROUP BY TRIM\(p\.responsable\)/);
});

test('asignacion manual: actualiza solo pendientes del mismo nombre y empresa permitida', async () => {
  queries.length=0;
  await assert.rejects(
    loans.assignLoanCompany(scope,{responsable:'WILLIAM ALVAREZ',empresa:'Otra empresa'}),
    {status:400,code:'ALMACEN_PRESTAMOS_EMPRESA_INVALID'}
  );
  const out=await loans.assignLoanCompany(
    scope,
    {responsable:'WILLIAM ALVAREZ',empresa:'United Elevadores'}
  );
  assert.equal(out.actualizados,18);
  assert.equal(queries.length,1);
  assert.match(queries[0].sql,/UPDATE almacen_ns_prestamos/);
  assert.match(queries[0].sql,/id_prestamo > 0/);
  assert.match(queries[0].sql,/empresa IS NULL/);
  assert.match(queries[0].sql,/TRIM\(responsable\) = \?/);
  assert.deepEqual(queries[0].params,['United Elevadores','WILLIAM ALVAREZ']);
});

test('contrato: backend conecta rutas de préstamo y frontend abandona Excel', () => {
  const query = fs.readFileSync(path.join(root,'backend/src/modules/almacen/almacen.ns-query-service.js'),'utf8');
  const frontend=fs.readFileSync(path.join(root,'modules/almacen/almacen.js'),'utf8');
  const routes=fs.readFileSync(path.join(root,'backend/src/modules/almacen/almacen.routes.js'),'utf8');
  const loader=fs.readFileSync(path.join(root,'core/module-loader.js'),'utf8');
  assert.match(query,/loanQueries\.getLoanCatalogs\(scope\)/);
  assert.match(query,/loanQueries\.getLoanSummary\(scope,query\)/);
  assert.match(query,/loanQueries\.getLoans\(scope,query\)/);
  assert.match(frontend,/Tabla: almacen_ns_prestamos/);
  assert.match(frontend,/Fuente Aiven/);
  assert.match(frontend,/Pendientes de asignar empresa/);
  assert.match(frontend,/Estos usuarios no están en nuestra BD/);
  assert.match(frontend,/Discrepancia de costos en catálogo/);
  assert.match(frontend,/valor parcial/);
  assert.match(routes,/prestamos\/pendientes-empresa/);
  assert.match(routes,/router\.patch\('\/prestamos\/pendientes-empresa'/);
  assert.match(routes,/router\.get\('\/prestamos\/devoluciones'/);
  assert.match(query,/loanQueries\.getLoanReturns\(scope,query\)/);
  assert.doesNotMatch(frontend,/statusPill\('Fuente Excel','ok'\)/);
  assert.match(loader,/20261110-prestamos-costo-discrepancia-v001/);
});

test('saldo: agregar devoluciones válidas antes de unir, excluir rechazadas y evitar saldo negativo en KPIs', async () => {
  queries.length=0;
  await loans.getLoans(scope,{status:'ACTIVOS'});
  for (const {sql} of queries) {
    assert.match(sql,/WHERE estatus_validacion='VALIDADA'\s+GROUP BY id_prestamo/);
    assert.match(sql,/LEFT JOIN \(/);
    assert.ok(sql.includes('p.cantidad - COALESCE(d.cantidad_devuelta, 0)'));
    assert.match(sql,/THEN NULL ELSE/);
    assert.ok(sql.includes('p.cantidad <= 0'));
  }
  queries.length=0;
  await loans.getLoans(scope,{status:'DEVUELTOS'});
  assert.ok(queries.every(q=>q.sql.includes('p.cantidad > 0 AND (p.cantidad - COALESCE(d.cantidad_devuelta, 0)) = 0')));
  queries.length=0;
  await assert.rejects(loans.getLoans(scope,{status:'INVALIDO'}),{status:400});
  assert.equal(queries.length,0);
});

test('antigüedad: cálculo por fecha civil, rangos 30/60/90, no clasificación heredada', async () => {
  queries.length=0;
  await loans.getLoanCatalogs(scope);
  const ageQuery=queries.find(q=>q.sql.includes(' AS antiguedad'));
  assert.ok(ageQuery);
  for (const age of ['0-30 DIAS','31-60 DIAS','61-90 DIAS','+90 DIAS']) assert.ok(ageQuery.sql.includes(age));
  assert.ok(ageQuery.sql.includes('DATEDIFF('));
  assert.ok(!ageQuery.sql.includes('p.antiguedad'));
});

test('historial: folio multiartículo, filtros parametrizados y alcance del préstamo padre', async () => {
  queries.length=0;
  const result=await loans.getLoanReturns(scope,{folio:'DEV-1',loanId:'10',status:'VALIDADA',page:2});
  assert.equal(result.rows[0].cantidadDevuelta,2.5);
  assert.equal(result.rows[0].folio,'DEV-1');
  assert.equal(result.pagination.page,2);
  assert.equal(queries.length,2);
  for(const q of queries){
    assert.match(q.sql,/INNER JOIN almacen_ns_prestamos p ON p.id_prestamo=r.id_prestamo/);
    assert.match(q.sql,/IN \(\?\)/);
    assert.ok(q.params[0].includes('CORELLIAN')&&!q.params[0].includes('UNITED'));
    assert.ok(q.params.includes('DEV-1')&&q.params.includes('10')&&q.params.includes('VALIDADA'));
    assert.doesNotMatch(q.sql,/\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE)\b/i);
  }
  assert.deepEqual(queries[0].params.slice(-2),[30,30]);
  queries.length=0;
  await assert.rejects(loans.getLoanReturns({subsidiaryIds:[],subsidiaries:[]}),{status:403});
  await assert.rejects(loans.getLoanReturns(scope,{loanId:'x'}),{status:400});
  await assert.rejects(loans.getLoanReturns(scope,{status:'x'}),{status:400});
  assert.equal(queries.length,0);
});
