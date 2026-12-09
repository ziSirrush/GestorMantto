'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ds=require('../backend/src/modules/cobranza-cor/cobranza-cor-dashboard.domain');
const projection=require('../modules/cobranza-cor/cobranza-cor-dashboard-proyeccion');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const projects=[{ppns:'P1',cliente:'A'},{ppns:'P2',cliente:'B'}];
const row=(moneda,importe)=>({id_fuente_cor:1,condicion:'Anticipo',moneda,seccion_d:true,adeudo_contabilizado:importe,fecha_deuda:'2026-12-10'});
const add=(moneda,total,paid,pending,missing=0)=>({moneda,registros:1,monto_total:total,monto_pagado:paid,pendiente_pago:pending,sin_total:0,sin_pagado:0,sin_pendiente:missing});
const data=()=>({ok:true,proyectos_consultados:2,...ds.buildDashboardSnapshot_cor({projects,fechaCorte:'2026-12-09',
 rowsByProject:new Map([['P1',[row('MXN',100),row('USD',20),row('EUR',10)]],['P2',[row('MXN',50)]]]),
 aditivasByProject:new Map([['P1',[add('USD',10,3,7),add('MXN',100,20,80),add('GBP',8,0,8)]],['P2',[add('USD',3,1,null,1)]]])
})});
test('E02: convierte los KPIs de hitos sin sumar aditivas ni modificar moneda original',()=>{
 const view=projection.project(data(),{cliente:'A'});
 const before=JSON.stringify(view);
 assert.equal(projection.consolidated(view,{USD:'20',EUR:''}).disponible,false);
 assert.equal(projection.consolidated(view,{USD:'-1',EUR:'22'}).disponible,false);
 assert.equal(projection.consolidated(view,{USD:'20',EUR:'22.1234567'}).disponible,false);
 assert.deepEqual(projection.consolidated(view,{USD:'20',EUR:'22'}).kpis,{total:720,corriente:720,vencido:0,sin_fecha:0});
 assert.equal(JSON.stringify(view),before);
 assert.equal(projection.consolidated(view,{USD:'20.000001',EUR:'22.005'}).kpis.total,720.05);
});
test('E03: aditivas respetan filtros, moneda, ausencia de importes y no contaminan deuda',()=>{
 const all=projection.project(data(),{}),filtered=projection.project(data(),{cliente:'A'});
 assert.equal(filtered.aditivas.monedas.find(b=>b.moneda==='USD').pendiente_pago,7);
 assert.equal(all.aditivas.monedas.find(b=>b.moneda==='USD').pendiente_pago,null);
 assert.equal(all.aditivas.monedas.find(b=>b.moneda==='USD').monto_total,13);
 assert.equal(all.aditivas.sin_moneda,1);
 assert.equal(all.desglose_monedas.find(b=>b.moneda==='USD').kpis.total,20);
 assert.equal(projection.project(data(),{cliente:'inexistente'}).aditivas.monedas.every(b=>b.registros===0&&b.monto_total===0),true);
});
test('E03: consulta agrupada acotada a PPNS autorizados y estados activos no cancelados',async()=>{
 const mod={exports:{}};vm.runInNewContext(read('backend/src/modules/cobranza-cor/cobranza-cor.repository.js'),{module:mod,require:()=>({})});
 let calls=0;
 const conn={query:async(sql,params)=>{calls++;assert.deepEqual(Array.from(params),['P1','P2']);assert.match(sql,/a\.activo=1/);assert.match(sql,/GROUP BY/);assert.match(sql,/estatus_trabajos.*NOT IN.*CANCELADA/);assert.match(sql,/estatus_cobranza.*NOT IN.*CANCELADA/);return [[{ppns:'P1',moneda:'MXN'}]];}};
 assert.equal((await mod.exports.listAditivasDashboard_cor(conn,['P1','P2'])).length,1);
 assert.equal((await mod.exports.listAditivasDashboard_cor(conn,[])).length,0);
 assert.equal(calls,1);
});
test('E01: tabla muestra fondos canónicos una sola vez, no recalcula ni muestra los liberados',()=>{
 const src=read('modules/cobranza-cor/cobranza-cor-estados-cuenta.js');
 const begin=src.indexOf('  function renderFondoGarantiaSection_cor('),end=src.indexOf('  function renderPagosSection_cor(',begin);
 assert.ok(begin>=0&&end>begin);
 const render=new Function('getMovements_cor','number_cor','escapeHtml_cor','text_cor','formatPercent_cor','formatAmount_cor',src.slice(begin,end)+'\nreturn renderFondoGarantiaSection_cor;')(
  d=>d.estado_cuenta,v=>v==null?null:Number(v),v=>String(v).replace(/</g,'&lt;'),v=>v??'—',v=>v*100+'%',v=>v==null?'—':Number(v).toFixed(2));
 const base={seccion_d:true,fondo_garantia:true,moneda:'USD',porcentaje_fondo_garantia:.05,fondo_garantia_importe:25,fondo_garantia_pendiente:10};
 const html=render({seccion_d:true,estado_cuenta:[{...base,condicion:'Anticipo <1>'},{...base,condicion:'Parcial duplicado',es_parcial_integrado:true},{...base,condicion:'Liberado',fondo_garantia:false},{...base,condicion:'Otro',moneda:'MXN',fondo_garantia_pendiente:5}]});
 assert.match(html,/Anticipo &lt;1>/);
 assert.doesNotMatch(html,/Parcial duplicado|Liberado/);
 assert.match(html,/TOTAL USD.*25\.00.*10\.00/);
 assert.match(html,/TOTAL MXN.*25\.00.*5\.00/);
 assert.equal(render({seccion_d:false,estado_cuenta:[]}), '');
 assert.ok(src.indexOf('\${renderPagosSection_cor(detail)}')<src.indexOf('\${renderFondoGarantiaSection_cor(detail)}'));
});
