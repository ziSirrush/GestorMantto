'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('../src/modules/cobranza-cor/cobranza-cor-integral.domain');
const D=require('../src/modules/cobranza-cor/cobranza-cor-deuda.domain');
const fecha='2026-12-23';
const h=(id,subtotal=17250,fondo=true,moneda='USD')=>({id_fuente_cor:id,condicion:'Hito '+id,moneda,subtotal,iva:subtotal*.16,total:subtotal*1.16,porcentaje:.5,fondo_garantia:fondo?1:0,porcentaje_fondo_garantia:fondo?.05:0,deuda:1});
const f=(id,hito,subtotal=17250,moneda='USD',fecha='2026-12-01')=>({id_factura_cor:id,id_fuente_cor:hito,tipo_concepto:'HITO',factura:'F'+id,moneda,subtotal,iva:subtotal*.16,total:subtotal*1.16,fecha_vencimiento:fecha});
const m=(id,invoice,cash,covered=null,extra={})=>({id_rel_pago:id,id_factura_cor:invoice,importe_aplicado:cash,importe_cobertura:covered,moneda:'USD',fecha_pago:'2026-11-30',estatus_pago:'Pagado',...extra});
const snap=(hitos,facturas,movimientos,aditivas=[])=>F.snapshot({hitos,facturas,movimientos,aditivas,fecha});
const concept=(s,id)=>s.conceptos.get('HITO:'+id);
test('caso P123456: 95% es 100% cobrable; efectivo excedente no liquida garantía',()=>{
 const s=snap([h(1529),h(1530)],[f(1246,1529),f(1247,1530),f(1265,1530,6000)],[
  m(1538,1246,17250),
  m(1539,1247,100000,null,{fecha_pago:'2027-01-04'}),
  m(1540,1247,-100000,null,{id_rel_pago_origen:1539,estatus_pago:'Cancelado'}),
  m(1541,1247,10250,null,{fecha_pago:'2027-01-04'}),m(1542,1247,7000,null,{fecha_pago:'2027-01-06'}),
  m(1563,1265,6000),m(1564,1265,-6000,null,{id_rel_pago_origen:1563,estatus_pago:'Devuelto'})]);
 const a=concept(s,1529),b=concept(s,1530);
 assert.equal(a.cobrable,1638750);assert.equal(a.fondo,86250);assert.equal(a.cobertura,1638750);assert.equal(a.recibido,1725000);assert.equal(a.credito,86250);assert.equal(a.saldo,0);
 assert.equal(F.invoiceFields(s.invoices.get('1246')).estatus_factura,'Pagado');
 assert.equal(F.invoiceFields(s.invoices.get('1246')).puede_recibir_pago,false);
 assert.equal(b.saldo,1638750);assert.equal(b.recibido,0);
 assert.equal(s.errors.length,0);
 assert.match(F.closingReasons(s,[m(1541,1247,10250,null,{fecha_pago:'2027-01-04'})],fecha).join(' '),/fecha futura/);
});
test('liberar garantía no aplica automáticamente crédito; la aplicación explícita cierra',()=>{
 const invoice=f(1,1),payment=m(1,1,17250,16387.5);
 let s=snap([h(1,17250,false)],[invoice],[payment]);
 assert.equal(concept(s,1).saldo,86250);assert.equal(concept(s,1).credito,86250);
 s=snap([h(1,17250,false)],[invoice],[payment,m(2,1,0,862.5,{id_rel_pago_credito:1})]);
 assert.equal(concept(s,1).saldo,0);assert.equal(concept(s,1).credito,0);assert.deepEqual(F.closingReasons(s,[],fecha),[]);
});
test('transferencia entre hitos misma moneda, sin duplicar dinero; devolución disminuye crédito',()=>{
 const payment=m(1,1,17500,16387.5);
 const s=snap([h(1),h(2,1000,false)],[f(1,1),f(2,2,1000)],[payment,m(2,2,0,500,{id_rel_pago_credito:1}),m(3,1,-200,0,{id_rel_pago_credito:1,estatus_pago:'Devuelto'})]);
 assert.equal(concept(s,1).recibido,1730000);assert.equal(concept(s,2).recibido,0);assert.equal(concept(s,2).cobertura,50000);
 assert.equal(concept(s,1).credito,41250);assert.equal(s.errors.length,0);
 const bad=snap([h(1),h(2,1000,false,'MXN')],[f(1,1),f(2,2,1000,'MXN')],[payment,m(2,2,0,500,{id_rel_pago_credito:1,moneda:'MXN'})]);
 assert.match(bad.errors.join(' '),/crédito sin conciliar/);
});
test('vencimiento por factura y saldo sin doble cómputo de facturas',()=>{
 const s=snap([h(1,1000,false)],[f(1,1,400,'USD','2026-12-01'),f(2,1,600,'USD','2026-12-30'),f(3,1,200,'USD','2027-01-03')],[m(1,1,100)]);
 assert.deepEqual(concept(s,1).vencimientos.map(v=>[v.id_factura_cor,v.importe]),[[1,30000],[2,60000]]);
 assert.equal(concept(s,1).saldo,90000);
});
test('cierre rechaza saldo, garantía, crédito y folio provisional',()=>{
 const s=snap([h(1)],[{...f(1,1),es_provisional:1}],[m(1,1,17250)]);
 const r=F.closingReasons(s,[],fecha).join(' ');
 assert.match(r,/garantía/);assert.match(r,/saldo a favor/);assert.match(r,/provisional/);
});
test('aditiva tiene exactamente las reglas de subtotal, cobertura, fondo y crédito',()=>{
 const a={id_aditiva_cor:7,moneda:'USD',monto_subtotal:1000,monto_iva:160,monto_total:1160,fondo_garantia:1,porcentaje_fondo_garantia:.05,deuda:1};
 const s=snap([], [{...f(1,null,1000),tipo_concepto:'ADITIVA',id_aditiva_cor:7}],[m(1,1,1000)],[a]);
 const c=s.conceptos.get('ADITIVA:7');
 assert.equal(c.cobrable,95000);assert.equal(c.saldo,0);assert.equal(c.credito,5000);assert.equal(c.fondo,5000);
});
test('estructura de hito facturado no editable ni eliminable; fondo y deuda sí',()=>{
 const row={...h(1),orden_hito:1},invoice=f(1,1);
 for(const change of [{eliminar:true},{subtotal:10},{moneda:'MXN'},{condicion:'Nuevo'}])assert.throws(()=>D.protectHitos([row],[invoice],[{...row,...change}]),/facturas asociadas/);
 assert.doesNotThrow(()=>D.protectHitos([row],[invoice],[{...row,fondo_garantia:0,deuda:1}]));
});
test('redondeo comercial de centavos antes de aplicar porcentaje',()=>{
 assert.equal(F.cents('1.005'),101);assert.equal(F.cents('-1.005'),-101);
 assert.equal(F.cents('17250.0000'),1725000);
});
test('parcial físico legado sin base propia aplica al hito principal sin convertir el pago en crédito',()=>{
 const root={...h(1,1000,false),condicion:'Anticipo'},partial={...root,id_fuente_cor:2,condicion:'Parcial Anticipo 1',subtotal:0,total:0,porcentaje:0};
 const s=snap([root,partial],[f(1,1,1000),f(2,2,0)],[m(1,1,200),m(2,2,300)]);
 assert.equal(concept(s,1).cobertura,50000);assert.equal(concept(s,1).credito,0);assert.equal(concept(s,1).saldo,50000);
 assert.equal(s.errors.length,0);assert.equal(F.invoiceFields(s.invoices.get('2')).aplicado_a_condicion,'Anticipo');
});
