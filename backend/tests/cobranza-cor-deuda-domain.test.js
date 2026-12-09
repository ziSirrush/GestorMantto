'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/modules/cobranza-cor/cobranza-cor-deuda.domain');
const ds=require('../src/modules/cobranza-cor/cobranza-cor-dashboard.domain');
const f=(id,extra={})=>({id_factura_cor:id,id_fuente_cor:1,tipo_concepto:'HITO',factura:'F'+id,fecha_factura:'2026-12-0'+id,fecha_vencimiento:'2026-12-1'+id,activo:1,...extra});
test('D: retencion, pagos previos, liberacion y check independiente',()=>{
 const g=D.config(true,.05);assert.equal(D.calculate(500,500,g,true).adeudo,475);
 assert.equal(D.calculate(500,25,g,true).adeudo,0);
 assert.equal(D.calculate(500,25,D.config(false,0),true).adeudo,25);
 assert.equal(D.calculate(500,500,g,false).adeudo,0);
 assert.equal(D.calculate(500,25,D.config(true,.03),true).adeudo,10);
});
test('D: ultima factura vigente; sin fecha no se inventa un vencimiento',()=>{
 assert.equal(D.due([f(1),f(2)],null),'2026-12-12');
 assert.equal(D.due([f(1),f(2,{estatus_factura_origen:'CANCELADA'})].filter(D.current),null),'2026-12-11');
 assert.equal(D.due([f(1),f(2,{fecha_factura:null})],null),null);
 assert.equal(D.due([],'2026-12-15'),'2026-12-15');
});
test('D: retencion una vez por grupo; la ultima parcial determina la fecha del dashboard',()=>{
 const a={id_fuente_cor:1,condicion:'Anticipo',moneda:'MXN',porcentaje:.5,total:500,subtotal:500,iva:0,fondo_garantia:1,porcentaje_fondo_garantia:.05,deuda:1};
 const b={id_fuente_cor:2,condicion:'Parcial Anticipo 1',moneda:'MXN',porcentaje:0,total:500,fondo_garantia:1,porcentaje_fondo_garantia:.05};
 const rows=[{...a,pendiente_calculado:300,pendiente_contabilizado:0,pago_contabilizado:200},{...b,es_parcial_integrado:true,id_hito_principal:1,pendiente_calculado:100,pendiente_contabilizado:100,pago_contabilizado:200}];
 D.decorate(rows,[a,b],[f(1),f(2,{id_fuente_cor:2})],'2026-12-09');
 assert.deepEqual(rows.map(r=>r.adeudo_contabilizado),[0,75]);
 assert.deepEqual(rows.map(r=>r.fondo_garantia_pendiente),[25,0]);
 assert.equal(rows[1].fecha_deuda,'2026-12-12');
 assert.equal(ds.buildDashboard_cor({projects:[{ppns:'P'}],rowsByProject:new Map([['P',rows]]),moneda:'MXN',fechaCorte:'2026-12-09'}).kpis.corriente,75);
});
test('D: configuracion individual no cambia la general ni los otros hitos',()=>{
 const g=D.config(true,.05);assert.deepEqual(D.fund({fondo_garantia_individual:1,fondo_garantia:0},g),D.config(false,0));
 assert.deepEqual(D.fund({fondo_garantia_individual:0},g),g);
 assert.deepEqual(D.general([{fondo_garantia:0},{fondo_garantia:1,porcentaje_fondo_garantia:.05}]),D.config(false,0));
});
