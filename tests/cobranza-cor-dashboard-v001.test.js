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
  assert.throws(()=>build([row()],'GBP'));
  assert.throws(()=>build([row()],'ALL'));
  assert.equal(build([row()],'TODAS').desglose_monedas.length,3);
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

test('TODAS: tres bloques independientes equivalentes al filtro individual, con calidad global',()=>{
  const rows=[row({pendiente_calculado:100}),row({id_fuente_cor:2,moneda:'USD',pendiente_calculado:200,fecha_vencimiento:null}),
    row({id_fuente_cor:3,moneda:'EUR',pendiente_calculado:50,fecha_vencimiento:'2026-12-03'}),
    row({id_fuente_cor:4,moneda:'USD',pendiente_calculado:null}),row({id_fuente_cor:5,moneda:null,pendiente_calculado:5000})];
  const result=build(rows,'TODAS');
  assert.equal(result.kpis,undefined);
  assert.equal(result.top_hitos,undefined);
  assert.deepEqual(result.desglose_monedas.map(x=>x.moneda),['MXN','USD','EUR']);
  assert.deepEqual(result.desglose_monedas.map(x=>x.kpis.total),[100,200,50]);
  for(const block of result.desglose_monedas){
    const single=build(rows,block.moneda);
    assert.deepEqual(block.kpis,single.kpis);
    assert.deepEqual(block.anejamiento,single.anejamiento);
    assert.deepEqual(block.top_deudores,single.top_deudores);
    assert.deepEqual(block.top_hitos,single.top_hitos);
    assert.equal(block.calidad.sin_moneda,0);
  }
  assert.deepEqual(result.calidad,{sin_moneda:1,sin_importe:1,hitos_con_saldo:3,hitos_sin_fecha:1,proyectos_con_saldo:1});
});
test('TODAS: incluye monedas sin saldo, conserva parciales y no duplica proyectos',()=>{
  const rows=[row({condicion:'Anticipo',moneda:'USD',pendiente_calculado:900,pendiente_contabilizado:0}),
    row({id_fuente_cor:2,id_hito_principal:1,condicion:'Parcial Anticipo 1',moneda:'USD',fecha_vencimiento:null,pendiente_calculado:550,pendiente_contabilizado:550,es_parcial_integrado:true})];
  const result=build(rows,'TODAS');
  assert.deepEqual(result.desglose_monedas.map(x=>x.kpis.total),[0,550,0]);
  assert.equal(result.desglose_monedas[1].top_hitos[0].hito,'Anticipo');
  assert.equal(result.calidad.proyectos_con_saldo,1);
  assert.deepEqual(build([],'TODAS',[]).desglose_monedas.map(x=>x.kpis.total),[0,0,0]);
});
test('TODAS: el filtro de proyectos se mantiene y el conteo global es unico',()=>{
  const p2={ppns:'P2',proyecto:'Proyecto B',cliente:'Cliente B'};
  const projects=[project,p2],rowsByProject=new Map([['P1',[row(),row({id_fuente_cor:2,moneda:'USD'})]],['P2',[row({moneda:'EUR'})]]]);
  const r=ds.buildDashboard_cor({projects,rowsByProject,moneda:'TODAS',fechaCorte:'2026-12-03'});
  assert.equal(r.calidad.proyectos_con_saldo,2);
  assert.deepEqual(r.desglose_monedas.map(x=>x.calidad.proyectos_con_saldo),[1,1,1]);
  const filtered=ds.buildDashboard_cor({projects:ds.filterProjects_cor(projects,{cliente:'Cliente B'}),rowsByProject,moneda:'TODAS',fechaCorte:'2026-12-03'});
  assert.deepEqual(filtered.desglose_monedas.map(x=>x.kpis.total),[0,0,100]);
});

test('snapshot local: solo agregados, tres monedas y ranking completo por proyecto',()=>{
  const rows=Array.from({length:15},(_,i)=>row({id_fuente_cor:i+1,condicion:'Hito '+i,pendiente_calculado:i+1,fecha_pago:'2026-01-01',factura:'NO_EXPORTAR'}));
  const r=ds.buildDashboardSnapshot_cor({projects:[{...project,administrativo:'NO_EXPORTAR'}],rowsByProject:new Map([['P1',rows]]),fechaCorte:'2026-12-03'});
  assert.equal(r.version_snapshot,1);assert.equal(r.moneda,'TODAS');
  assert.equal(r.proyectos_resumen[0].monedas[0].kpis.total,120);
  assert.equal(r.proyectos_resumen[0].monedas[0].hitos.length,15);
  assert.equal(r.proyectos_resumen[0].monedas.length,3);
  assert.equal(JSON.stringify(r).includes('NO_EXPORTAR'),false);
  assert.equal(JSON.stringify(r).includes('fecha_pago'),false);
});
