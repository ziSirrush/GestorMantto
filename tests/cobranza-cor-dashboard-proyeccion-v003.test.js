'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const ds=require('../backend/src/modules/cobranza-cor/cobranza-cor-dashboard.domain');
const projection=require('../modules/cobranza-cor/cobranza-cor-dashboard-proyeccion');
const fechaCorte='2026-12-03';
const projects=[{ppns:'P1',cliente:'Cliente A',proyecto:'Proyecto A',supervisor:'AB',asesor:'CD'},{ppns:'P2',cliente:'Cliente A',proyecto:'Proyecto B',supervisor:'EF',asesor:'CD'},{ppns:'P3',cliente:'Cliente B',proyecto:'Proyecto C',supervisor:'AB',asesor:'GH'}];
const row=(props={})=>({id_fuente_cor:1,condicion:'Anticipo',moneda:'MXN',pendiente_calculado:100,fecha_vencimiento:'2026-11-03',condiciones_pago_dias:0,...props});
const rowsByProject=new Map([
  ['P1',[row({pendiente_contabilizado:0}),row({id_fuente_cor:2,id_hito_principal:1,es_parcial_integrado:true,pendiente_contabilizado:50}),
    row({id_fuente_cor:3,moneda:'USD',pendiente_calculado:200,fecha_vencimiento:null}),row({id_fuente_cor:4,moneda:null,pendiente_calculado:9999}),
    row({id_fuente_cor:5,moneda:'EUR',pendiente_calculado:null})]],
  ['P2',[row({pendiente_calculado:10.01}),row({id_fuente_cor:2,moneda:'EUR',pendiente_calculado:60,fecha_vencimiento:'2026-12-03'})]],
  ['P3',[row({pendiente_calculado:70}),row({id_fuente_cor:2,moneda:'USD',pendiente_calculado:90,fecha_vencimiento:'2026-06-01'})]]
]);
const snapshot=()=>({ok:true,proyectos_consultados:projects.length,...ds.buildDashboardSnapshot_cor({projects,rowsByProject,fechaCorte})});
test('proyeccion local reproduce KPIs, anejamiento, calidad y rankings de API en todos los filtros',()=>{
  const data=snapshot();assert.equal(projection.validSnapshot(data),true);
  for(const filters of [{},{cliente:'cliente a'},{ppns:'P3'},{supervisor:'AB'},{asesor:'CD'},{cliente:'Cliente B',asesor:'CD'},{ppns:'inexistente'}]){
    const expected=ds.buildDashboard_cor({projects:ds.filterProjects_cor(projects,filters),rowsByProject,moneda:'TODAS',fechaCorte});
    const actual=projection.project(data,filters);
    assert.deepEqual(actual.desglose_monedas,expected.desglose_monedas);
    assert.deepEqual(actual.calidad,expected.calidad);
    assert.equal(actual.proyectos_consultados,ds.filterProjects_cor(projects,filters).length);
  }
  assert.equal(projection.filterKey({moneda:'MXN'}),projection.filterKey({moneda:'USD'}));
});
test('ranking combinado conserva hitos que individualmente no estaban en el top 10',()=>{
  const list=[{ppns:'P1',cliente:'A'},{ppns:'P2',cliente:'B'}];
  const rows=new Map(list.map((p,i)=>[p.ppns,[...Array.from({length:10},(_,j)=>row({id_fuente_cor:j+1,condicion:'Exclusivo '+i+'-'+j,pendiente_calculado:100})),
    row({id_fuente_cor:11,condicion:'Comun',pendiente_calculado:90})]]));
  const data={ok:true,proyectos_consultados:2,...ds.buildDashboardSnapshot_cor({projects:list,rowsByProject:rows,fechaCorte})};
  assert.equal(projection.project(data,{}).desglose_monedas[0].top_hitos[0].hito,'Comun');
  assert.equal(projection.project(data,{}).desglose_monedas[0].top_hitos[0].importe,180);
});
test('rechaza resumen incompleto o proyectos duplicados',()=>{
  const data=snapshot();
  assert.equal(projection.validSnapshot({...data,version_snapshot:2}),false);
  assert.equal(projection.validSnapshot({...data,proyectos_resumen:[data.proyectos_resumen[0],data.proyectos_resumen[0],data.proyectos_resumen[2]]}),false);
});
