'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dbPath=require.resolve('../src/config/db.js');
let calls=[],answers=[];
require.cache[dbPath]={id:dbPath,filename:dbPath,loaded:true,exports:{async query(sql,args){calls.push({sql,args});return [answers.shift()||[]];}}};
const service=require('../src/modules/almacen/almacen.prestamos-query-service');
const scope={subsidiaryIds:['2'],subsidiaries:[{id:'2',domain:'CORELLIAN',aliases:['Corellian']}]};
test('KPIs: saldo, devoluciones y daño, sin inventar comparativos',async()=>{
 calls=[];answers=[[{piezasPrestadas:'10',piezasDevueltas:'3',piezasPendientes:'7',piezasDanadas:'1'}],[]];
 const out=await service.getLoanMetrics(scope,{company:'Corellian'});
 assert.equal(out.kpis.piezasPendientes,7);assert.equal(out.kpis.piezasDanadas,1);
 assert.equal(out.comparativo.coberturaCompleta,false);assert.equal(out.comparativo.variacionPorcentual,null);
 assert.ok(calls.every(x=>x.sql.includes("p.estatus_operativo='ACTIVO'")&&x.args[0].includes('CORELLIAN')));
 assert.ok(calls[1].sql.includes('p.folio_prestamo IS NOT NULL'));
});
test('conciliación: falta de existencia no equivale a cero ni confirma salida',async()=>{
 calls=[];answers=[[{idPrestamo:'1',stockActual:null,loteSalida:'old'},{idPrestamo:'2',stockActual:'3.0000',loteSalida:'today'}],[{total:2}]];
 const out=await service.getLoanReconciliation(scope,{},async()=>({loaded:true,loteImportacion:'today'}));
 assert.equal(out.rows[0].estado,'SIN_EXISTENCIA_CONTRASTABLE');
 assert.equal(out.rows[1].estado,'MISMO_CORTE');
 assert.equal(out.pagination.total,2);assert.ok(calls.every(x=>x.sql.startsWith('SELECT')));
});
test('vale: todas las líneas autorizadas, folio histórico sin datos inventados y HTML escapado',async()=>{
 calls=[];answers=[[{empresa:'Corellian',idSubsidiariaNs:'2',articulo:'<script>alert(1)</script>',cantidad:'2.0000',almacenOrigen:null}]];
 const out=await service.getLoanVoucher(scope,'ENTREGA','HIST-11');
 const html=service.renderVoucherHtml(out);
 assert.equal(out.folio,'HIST-11');assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));
 assert.ok(calls[0].sql.includes('p.folio_prestamo IS NULL'));
 answers=[[{empresa:'United',idSubsidiariaNs:'5'}]];
 await assert.rejects(service.getLoanVoucher(scope,'ENTREGA','HIST-11'),{status:404});
});
