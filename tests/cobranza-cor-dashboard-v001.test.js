'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ds=require('../backend/src/modules/cobranza-cor/cobranza-cor-dashboard.domain');
const project={ppns:'P1',proyecto:'Proyecto A',cliente:'Cliente A',supervisor:'AB',asesor:'CD'};
const row=(props={})=>({id_fuente_cor:1,condicion:'Finiquito',moneda:'MXN',pendiente_calculado:100,fecha_vencimiento:'2026-11-03',condiciones_pago_dias:0,...props});
const build=(rows,moneda='MXN',projects=[project])=>ds.buildDashboard_cor({
  projects,rowsByProject:new Map([['P1',rows]]),moneda,fechaCorte:'2026-12-03'
});
test('clasifica corriente, vencido y sin fecha sin inventar fechas',()=>{
  const r=build([row(),row({id_fuente_cor:2,fecha_vencimiento:'2026-12-03'}),row({id_fuente_cor:3,fecha_vencimiento:null})]);
  assert.deepEqual(r.kpis,{total:300,corriente:100,vencido:100,sin_fecha:100});
  assert.equal(r.calidad.hitos_sin_fecha,1);
});
test('usa el mismo plazo del hito contractual',()=>{
  assert.equal(ds.daysOverdue_cor(row({condiciones_pago_dias:30}),Date.parse('2026-12-03')),0);
  assert.equal(ds.daysOverdue_cor(row({condiciones_pago_dias:null}),Date.parse('2026-12-03')),null);
  assert.equal(ds.daysOverdue_cor(row({fecha_vencimiento:'2026-02-30'}),Date.parse('2026-12-03')),null);
});
test('todos los limites de anejamiento son excluyentes',()=>{
  const cut=Date.parse('2026-12-03');
  const days=[1,30,31,60,61,90,91,180,181];
  const r=build(days.map((d,i)=>row({id_fuente_cor:i+1,fecha_vencimiento:new Date(cut-d*86400000).toISOString().slice(0,10)})));
  assert.deepEqual(r.anejamiento.map(x=>x.importe),[200,200,200,200,100]);
  assert.equal(r.kpis.vencido,900);
});
test('un parcial integrado usa el saldo y fecha del hito principal una sola vez',()=>{
  const r=build([row({condicion:'Anticipo',pendiente_calculado:900,pendiente_contabilizado:0}),row({id_fuente_cor:2,id_hito_principal:1,condicion:'Parcial Anticipo 1',fecha_vencimiento:null,pendiente_calculado:550,pendiente_contabilizado:550,es_parcial_integrado:true})]);
  assert.equal(r.kpis.total,550);assert.equal(r.kpis.vencido,550);
  assert.equal(r.top_hitos[0].hito,'Anticipo');assert.equal(r.top_hitos.length,1);
});
test('no mezcla monedas ni suma importes sin moneda',()=>{
  const rows=[row(),row({id_fuente_cor:2,moneda:'USD',pendiente_calculado:500}),row({id_fuente_cor:3,moneda:null,pendiente_calculado:5000})];
  assert.equal(build(rows).kpis.total,100);assert.equal(build(rows,'USD').kpis.total,500);
  assert.equal(build(rows).calidad.sin_moneda,1);
});
test('centavos exactos, importe ausente y ranking agrupado',()=>{
  const r=build([row({pendiente_calculado:.1}),row({id_fuente_cor:2,pendiente_calculado:.2}),row({id_fuente_cor:3,pendiente_calculado:null})]);
  assert.equal(r.kpis.total,.3);assert.equal(r.top_hitos[0].importe,.3);assert.equal(r.calidad.sin_importe,1);
});
test('filtros, catalogos y ausencia de proyectos',()=>{
  assert.equal(ds.filterProjects_cor([project],{cliente:'CLIENTE A',asesor:'cd'}).length,1);
  assert.equal(ds.filterProjects_cor([project],{ppns:'P2'}).length,0);
  assert.equal(build([row()],'MXN',[]).kpis.total,0);
  assert.equal(ds.catalog_cor([project]).proyectos[0].ppns,'P1');
});
test('fecha de corte CDMX y rechazo de moneda no soportada',()=>{
  assert.equal(ds.today_cor(new Date('2026-12-03T03:00:00Z')),'2026-12-02');
  assert.throws(()=>build([row()],'TODAS'));
});
test('ruta protegida por guard general; carga perezosa y motor compartido',()=>{
  const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
  const routes=read('backend/src/modules/cobranza-cor/cobranza-cor.routes.js');
  assert.match(routes,/permissionCode: 'COBRANZA_DASHBOARD_ACCESO_VISUAL_MODULO\.ACCESO_VISUAL'/);
  assert.match(routes,/router\.get\('\/dashboard', \.\.\.requireDashboardCor, controller\.dashboard_cor\)/);
  const svc=read('backend/src/modules/cobranza-cor/cobranza-cor.service.js');
  assert.equal((svc.match(/consolidarHitosEstadoCuenta_cor\(/g)||[]).length,3);
  assert.match(svc,/START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY/);
  assert.match(read('core/module-loader.js'),/'cobranza-dashboard':\{css:/);
});
