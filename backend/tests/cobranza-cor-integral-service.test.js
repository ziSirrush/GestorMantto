'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const integrationPath=require.resolve('../src/modules/cobranza-cor/cobranza-cor-pagos-manuales.integration');
const repoPath=require.resolve('../src/modules/cobranza-cor/cobranza-cor.repository');
const pagosPath=require.resolve('../src/modules/cobranza-cor/cobranza-cor-pagos.repository');
const fake=(p,exports)=>{require.cache[p]={id:p,filename:p,loaded:true,exports};};
fake(repoPath,{});fake(pagosPath,{});
fake(integrationPath,{
  listMovements_cor:async connection=>structuredClone(connection.movements).map(m=>({...m,bloqueado:connection.movements.some(r=>String(r.id_rel_pago_origen)===String(m.id_rel_pago))})),
  dateReferences_cor:movements=>({payments:movements.map(m=>({id_pago_cor:m.id_rel_pago,fecha_pago:m.fecha_pago})),relations:movements.map(m=>({id_pago_cor:m.id_rel_pago,id_factura_cor:m.id_factura_cor,importe_aplicado:m.importe_aplicado}))})
});
const S=require('../src/modules/cobranza-cor/cobranza-cor-integral.service');
const {consolidarHitosEstadoCuenta_cor}=require('../src/modules/cobranza-cor/cobranza-cor.service');
const date=require('../src/modules/cobranza-cor/cobranza-cor-pagos-manuales.domain').fechaOperativa_cor();
function fixture(){
  const hitos=[{id_fuente_cor:1,condicion:'Anticipo',moneda:'USD',subtotal:17250,iva:2760,total:20010,porcentaje:1,fondo_garantia:1,porcentaje_fondo_garantia:.05,deuda:1}];
  const facturas=[{id_factura_cor:1,ppns:'P123456',id_fuente_cor:1,tipo_concepto:'HITO',factura:'F1',moneda:'USD',subtotal:17250,iva:2760,total:20010,pagado:0,estatus_factura:'No pagado'}];
  const events=[];
  const connection={movements:[],async query(sql,args){
    if(sql.startsWith('INSERT INTO cobranza_rel_pagos')){
      const names=sql.match(/\(id_pago_cor, (.*?)\) VALUES/)[1].split(',');
      const row=Object.fromEntries(names.map((key,i)=>[key,args[i]]));
      row.id_rel_pago=this.movements.length+1;this.movements.push(row);events.push('insert');return [{insertId:row.id_rel_pago}];
    }
    if(sql.startsWith('UPDATE cobranza_rel_pagos SET importe_cobertura')){
      this.movements.find(m=>m.id_rel_pago===args[1]).importe_cobertura=args[0];events.push('freeze');return [{affectedRows:1}];
    }
    if(sql.startsWith('UPDATE cobranza_facturas_cor')){
      const row=facturas.find(f=>f.id_factura_cor===args[3]);row.pagado=args[0];row.estatus_factura=args[1];return [{affectedRows:1}];
    }
    throw new Error('SQL inesperado '+sql);
  }};
  const repo={lockFuenteEstadoCuentaPpns_cor:async()=>{events.push('lock');return hitos;},listFuenteEstadoCuenta_cor:async()=>structuredClone(hitos),
    listFacturasEstadoCuenta_cor:async()=>structuredClone(facturas),listAditivasEstadoCuenta_cor:async()=>[]};
  return {hitos,facturas,connection,repo,events};
}
const payment={importe_aplicado:'17250.00',fecha_pago:date,estatus_pago:'Pagado'};
const mutate=(x,payload,action='crear',id=1,pagoId=null)=>S.mutate(x.connection,x.repo,'P123456',id,pagoId,8,payload,action);
test('captura integral: subtotal sin IVA, crédito excedente y bloqueos de hito, fecha y cierre',async()=>{
 const x=fixture();const out=await mutate(x,payment);
 assert.equal(out.importe_cobertura,16387.5);assert.equal(out.importe_pagado,17250);assert.equal(out.saldo_a_favor,862.5);
 assert.deepEqual(x.events,['lock','insert']);assert.equal(x.connection.movements[0].importe_cobertura,16387.5);
 await assert.rejects(mutate(x,payment),/cubierto/);
 x.hitos[0].fondo_garantia=0;x.hitos[0].porcentaje_fondo_garantia=0;
 const s=await S.load(x.connection,x.repo,'P123456');
 assert.equal(s.snap.conceptos.get('HITO:1').saldo,86250);
 await assert.rejects(mutate(x,{...payment,fecha_pago:'2999-01-01'}),/futura/);
 await assert.rejects(mutate(x,{importe:862.5,id_rel_pago_credito:1},'aplicarCredito'),/confirmación/);
 const applied=await mutate(x,{importe:862.5,id_rel_pago_credito:1,autorizado:true},'aplicarCredito');
 assert.equal(applied.saldo,0);assert.equal(applied.saldo_a_favor,0);assert.equal(applied.importe_pagado,17250);
 x.hitos[0].edo_cuenta_cerrado=1;
 await assert.rejects(mutate(x,payment),/cerrado/);
});
test('lectura integral de estado: summary contractual y desglose no suman IVA ni crédito',()=>{
 const x=fixture();
 const movements=[{id_rel_pago:1,id_factura_cor:1,importe_aplicado:17250,importe_cobertura:16387.5,fecha_pago:date,estatus_pago:'Pagado',moneda:'USD'}];
 x.facturas[0].pagado=17250;
 const out=consolidarHitosEstadoCuenta_cor({sourceRows:x.hitos,facturaRows:x.facturas,pagoRows:[],relacionPagoRows:[],movimientos:movements,manual:true,seccionD:true,integral:true,manualIntegration:require(integrationPath),fechaCorte:date});
 assert.equal(out.summary.monedas[0].total,16387.5);
 assert.equal(out.summary.monedas[0].cobrado,16387.5);
 assert.equal(out.summary.monedas[0].pendiente,0);
 assert.equal(out.detailRows[0].fondo_garantia_pendiente,862.5);assert.equal(out.detailRows[0].es_pagado,true);
 assert.equal(out.facturas[0].saldo_a_favor,862.5);
});
test('dos facturas y varios pagos no duplican base ni cobertura',()=>{
 const x=fixture();
 x.facturas[0].subtotal=10000;x.facturas[0].pagado=10000;
 x.facturas.push({...x.facturas[0],id_factura_cor:2,factura:'F2',subtotal:7250,pagado:7000});
 const movements=[{id_rel_pago:1,id_factura_cor:1,importe_aplicado:4000,importe_cobertura:4000,fecha_pago:date,estatus_pago:'Parcial',moneda:'USD'},
   {id_rel_pago:2,id_factura_cor:1,importe_aplicado:6000,importe_cobertura:6000,fecha_pago:date,estatus_pago:'Pagado',moneda:'USD'},
   {id_rel_pago:3,id_factura_cor:2,importe_aplicado:7000,importe_cobertura:6387.5,fecha_pago:date,estatus_pago:'Pagado',moneda:'USD'}];
 const out=consolidarHitosEstadoCuenta_cor({sourceRows:x.hitos,facturaRows:x.facturas,pagoRows:[],relacionPagoRows:[],movimientos:movements,manual:true,seccionD:true,integral:true,manualIntegration:require(integrationPath),fechaCorte:date});
 assert.equal(out.summary.monedas[0].total,16387.5);
 assert.equal(out.summary.monedas[0].cobrado,16387.5);
 assert.equal(out.summary.monedas[0].pendiente,0);
 assert.equal(out.facturas[1].saldo_a_favor,612.5);
});
