'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Module=require('node:module');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const backend='backend/src/modules/movimientos-criticos/movimientos-criticos.service.js';
const routes='backend/src/modules/movimientos-criticos/movimientos-criticos.routes.js';
const frontend='modules/movimientos-criticos/movimientos-criticos.js';
const html='modules/movimientos-criticos/movimientos-criticos.html';
const mode='MOVIMIENTOS_CRITICOS_RESUMEN_SEMANAL_V001';
function loadService(query){
  const target=path.join(root,backend);
  delete require.cache[require.resolve(target)];
  const old=Module._load;
  Module._load=function(name){
    if(name==='../../config/db')return{query};
    if(name==='../../services/information-record-scope-gnral.service')return{
      hasUnrestrictedUnitedScope_gnral:r=>r.master===true,
      zoneIds_gnral:r=>r.zones||[],
      buildPortafolioScopeSqlInline_gnral:r=>({sql:'p.zona_id IN ('+r.zones.join(', ')+')',params:[]})};
    return old.apply(this,arguments);
  };
  try{return require(target);}finally{Module._load=old;delete require.cache[require.resolve(target)];}
}
function response(){
  return {code:200,payload:null,status(code){this.code=code;return this;},json(payload){this.payload=payload;return this;}};
}
const sample=(week,total,critical)=>({id_corte:week,anio_iso:2026,semana_iso:week,fecha_inicio:'2026-11-02',fecha_fin:'2026-11-08',criterio_fallas:3,criterio_dias:35,equipos_totales:total,equipos_criticos:critical});
test('Movimientos críticos: agregado histórico corporativo sin leer snapshots ni modificar cortes',async()=>{
  const calls=[];
  const svc=loadService(async(sql,params)=>{calls.push({sql,params});return [[sample(45,'3500','23'),sample(47,0,0),sample(48,null,0),sample(49,1,2)]];});
  const res=response();
  await svc.getWeeklySummary({query:{anio:'2026'},master:true},res,e=>{throw e;});
  assert.equal(res.code,200);assert.equal(res.payload.mode,mode);assert.equal(res.payload.alcance,'CORPORATIVO_HISTORICO');
  assert.deepEqual(res.payload.data.map(r=>[r.semana_iso,r.equipos_totales,r.equipos_criticos]),[[45,3500,23],[47,0,0],[48,null,null],[49,null,null]]);
  assert.equal(calls.length,1);assert.deepEqual(calls[0].params,[2026]);
  assert.match(calls[0].sql,/c\.total_equipos_evaluados AS equipos_totales/);
  assert.match(calls[0].sql,/c\.total_equipos_criticos AS equipos_criticos/);
  assert.match(calls[0].sql,/c\.estado = 'CERRADO'/);
  assert.doesNotMatch(calls[0].sql,/snapshot_json|movimientos_json|INSERT|UPDATE|DELETE|JSON_TABLE/);
});
test('Movimientos críticos: conteo territorial por corte, sin exponer valores corporativos y fallo cerrado',async()=>{
  const calls=[];
  const svc=loadService(async(sql,params)=>{calls.push({sql,params});return [[{...sample(45,'21','2'),snapshot_json:'no debe viajar',total_equipos_evaluados:3000}]];});
  const res=response();
  await svc.getWeeklySummary({query:{anio:'2026'},zones:[7,9]},res,e=>{throw e;});
  assert.equal(res.code,200);assert.equal(res.payload.alcance,'EQUIPOS_VISIBLES_ACTUALES');
  assert.equal(res.payload.data[0].equipos_totales,21);assert.equal(res.payload.data[0].equipos_criticos,2);
  assert.equal(res.payload.data[0].snapshot_json,undefined);assert.equal(res.payload.data[0].total_equipos_evaluados,undefined);
  const sql=calls[0].sql;
  assert.match(sql,/LEFT JOIN JSON_TABLE\(c\.snapshot_json/);
  assert.match(sql,/p\.estado_registro = 1/);
  assert.match(sql,/p\.zona_id IN \(7, 9\)/);
  assert.match(sql,/COUNT\(DISTINCT p\.numero_equipo\)/);
  assert.match(sql,/j\.fallas >= c\.criterio_fallas/);
  assert.match(sql,/JSON_LENGTH\(c\.snapshot_json\) = c\.total_equipos_evaluados/);
  assert.match(sql,/GROUP BY c\.id_corte/);
  assert.deepEqual(calls[0].params,[2026]);
  for(const req of [{query:{anio:'2026'},zones:[]},{query:{anio:'2026'}},{query:{anio:'2026 OR 1=1'},zones:[7]},{query:{anio:['2026']},zones:[7]}]){
    const denied=response();await svc.getWeeklySummary(req,denied,e=>{throw e;});
    assert.equal(denied.code,typeof req.query.anio==='string'&&req.query.anio==='2026'?403:400);
  }
  assert.equal(calls.length,1);
  const route=read(routes);
  assert.match(route,/router\.get\('\/resumen-semanal', \.\.\.movimientosCriticosGuard, controller\.getWeeklySummary\)/);
  assert.match(route,/permissionCode: 'OPERACION_MOVIMIENTOS_CRITICOS_ACCESO_VISUAL_MODULO\.ACCESO_VISUAL'/);
  assert.match(route,/router\.post\('\/corte', \.\.\.movimientosCriticosGuard, requireProgrammerRole/);
});
test('Movimientos críticos: gráfica con dos series, cero real, huecos sin unir y tabla que conserva detalle',()=>{
  const source=read(frontend);
  const marker='  window.ManttoMovimientosCriticos={';
  const window={};
  const elements={};
  const document={getElementById:id=>elements[id]||(elements[id]={value:'',innerHTML:'',textContent:'',hidden:false}),addEventListener(){}};
  vm.runInNewContext(source.replace(marker,'  window.weeklyTest={parseWeeklyRows,chartWeeklyMarkup,renderWeeklySummary,state,clearContext};\n'+marker),{window,document,console});
  const f=window.weeklyTest;
  const payload={ok:true,mode,anio_iso:2026,alcance:'CORPORATIVO_HISTORICO',data:[sample(47,130,0),sample(45,100,10),sample(44,90,9),sample(48,null,null),sample(49,140,12)]};
  const rows=f.parseWeeklyRows(payload,'2026');
  assert.deepEqual(Array.from(rows,r=>r.semana_iso),[44,45,47,48,49]);
  const graph=f.chartWeeklyMarkup(rows);
  assert.equal((graph.match(/<polyline /g)||[]).length,2,'sólo 44-45 son consecutivas');
  assert.equal((graph.match(/<circle /g)||[]).length,8);
  assert.match(graph,/stroke="#15803d"/);assert.match(graph,/stroke="#dc2626"/);
  assert.match(graph,/Semana 47 · Equipos críticos: 0/);
  assert.doesNotMatch(graph,/Semana 48 · Equipos/);
  assert.doesNotMatch(graph,/NaN|Infinity/);
  assert.equal(f.chartWeeklyMarkup([sample(1,null,null)]),'');
  assert.doesNotMatch(f.chartWeeklyMarkup([sample(1,0,0)]),/NaN|Infinity/);
  f.state.weeklyRows=rows;f.state.weeklyYear='2026';f.state.weeklyScope=payload.alcance;f.state.catalog=rows;
  document.getElementById('mc-week').value='45';f.renderWeeklySummary();
  assert.match(elements['mc-weekly-body'].innerHTML,/data-mc-summary-week="45" aria-current="true"/);
  assert.match(elements['mc-weekly-body'].innerHTML,/mc-total-number">—<\/td>/);
  assert.match(elements['mc-weekly-status'].textContent,/1 sin conteos verificables/);
  const markup=read(html);
  for(const id of ['mc-weekly-chart','mc-weekly-body','mc-year','mc-week','mc-body','mc-kpi-evaluated','mc-manual-cut'])assert.ok(markup.includes('id="'+id+'"'),id);
  assert.match(source,/select\.value=week;loadSelectedCut\(\)/);
  assert.match(source,/revision!==state\.weeklyRevision\|\|context!==state\.contextRevision/);
});
