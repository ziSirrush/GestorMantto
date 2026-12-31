'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const backend = path.join(root, 'backend/src/modules/instalaciones-dashboard');
const src = fs.readFileSync(path.join(backend,'instalaciones-dashboard.service.js'),'utf8');
const repoSrc = fs.readFileSync(path.join(backend,'instalaciones-dashboard.repository.js'),'utf8');
const front = fs.readFileSync(path.join(root,'modules/instalaciones-dashboard/instalaciones-dashboard_cor.js'),'utf8');
const policy = require('../backend/src/modules/instalaciones-administracion/instalaciones-administracion.field-policy');

function fixture(options={}) {
  const calls = [];
  const data = [
    {id_ins_fl:11, activo:1, estatus:'04-M', supervisor_fl:'AA', referencia_sitio:'E1', evaluacion_subcontrato:'Pendiente'},
    {id_ins_fl:12, activo:1, estatus:'04-M', supervisor_fl:'AA', referencia_sitio:'E2', evaluacion_subcontrato:'2026-12-31'},
    {id_ins_fl:13, activo:1, estatus:'04-M', supervisor_fl:'BB', referencia_sitio:'E3', evaluacion_subcontrato:''}
  ];
  if(options.patch) Object.assign(data[2],options.patch);
  let working;
  let audit=[];
  let persistedAudit=[];
  const conn={
    async beginTransaction(){calls.push('begin');working=data.map(r=>({...r}));audit=[];},
    async commit(){calls.push('commit');data.splice(0,data.length,...working);persistedAudit=audit;},
    async rollback(){calls.push('rollback');working=data.map(r=>({...r}));audit=[];},
    release(){calls.push('release');}
  };
  const mockRepo={
    async getRulesDate_cor(){calls.push('rules');return {fecha_actual:'2026-12-21'};},
    async getReportRowsByIds_cor(ids,connection,lock){
      assert.equal(connection,conn);calls.push(lock?'lock':'read');
      return working.filter(r=>ids.includes(r.id_ins_fl)).map(r=>({...r}));
    },
    async updateReportFieldsBulk_cor(ids,field,value,connection,allowed){
      assert.equal(connection,conn);assert.equal(allowed.has(field),true);calls.push('update');
      for(const row of working) if(ids.includes(row.id_ins_fl))row[field]=value;
      return options.shortUpdate?0:ids.length;
    }
  };
  const loaders={
    '../../config/db':{getConnection:async()=>conn},
    '../../services/interactions/interactions.service':{recordFromRequest_gnral:async(_req,payload,opts)=>{
      assert.equal(opts.executor,conn);calls.push('audit');if(options.auditFailure)throw Error('audit failed');audit.push(payload);return {id_interaccion:1};
    }},
    './instalaciones-dashboard.repository':mockRepo,
    '../instalaciones-programacion-personal/instalaciones-programacion-personal.conciliacion.service':{notifySaved:async()=>{calls.push('int9-adjust');return options.warning?{estado:'ERROR_PENDIENTE_CONCILIACION'}:null;}},
    '../instalaciones-programacion-personal/instalaciones-programacion-personal.montadores.service':{notifySaved:async()=>{calls.push('int9-mount');return null;}},
    '../instalaciones-documentacion/instalaciones-documentacion.repository':{},
    '../instalaciones-administracion/instalaciones-administracion.field-policy':policy,
    '../instalaciones-programacion-personal/instalaciones-programacion-personal.service':{catalogoAsignacion_cor:async()=>({ajustador:['A'],subcontratista:['SC']})}
  };
  const context={module:{exports:{}},require:id=>{assert.ok(Object.hasOwn(loaders,id),'unexpected require '+id);return loaders[id];},console};
  vm.runInNewContext(src,context);
  const service=context.module.exports;
  return {calls,data, audit:()=>persistedAudit, run:(body={},scope=()=>true,req={originalUrl:'/bulk'})=>service.updateBulkEdit_cor(req,1,{
    modo_junta:true,seccion:'04-M',campo:'evaluacion_subcontrato',valor:'2026-12-31',
    equipos:[{id_ins_fl:11,valor_anterior:'Pendiente'},{id_ins_fl:12,valor_anterior:'2026-12-31'},{id_ins_fl:13,valor_anterior:''}],...body
  },scope)};
}

test('lote usa un bloqueo, un UPDATE y una lectura, audita sólo cambios',async()=>{
  const f=fixture();const r=await f.run();
  assert.equal(r.changed,2);assert.equal(r.unchanged,1);assert.equal(r.rows.length,3);
  assert.deepEqual(f.data.map(row=>row.evaluacion_subcontrato),['2026-12-31','2026-12-31','2026-12-31']);
  assert.deepEqual(f.calls.slice(0,8),['rules','begin','lock','update','read','audit','audit','commit']);
  assert.equal(f.audit().length,2);assert.equal(f.audit()[0].detalle_json.source,'instalaciones-dashboard-modo-junta-masivo');
  assert.ok(f.calls.indexOf('release')<f.calls.indexOf('int9-adjust'));
});
test('conflicto concurrente revierte todas las filas sin UPDATE ni auditoría',async()=>{
  const f=fixture();await assert.rejects(f.run({equipos:[{id_ins_fl:11,valor_anterior:'Obsoleto'}]}),err=>err.code==='STALE_VALUE');
  assert.deepEqual(f.calls,['rules','begin','lock','rollback','release']);
  assert.equal(f.data[0].evaluacion_subcontrato,'Pendiente');
});
test('alcance, etapa e inactivos se validan antes de ejecutar UPDATE',async()=>{
  for(const [options,scope,code] of [[{},r=>r.supervisor_fl==='AA','SCOPE_FORBIDDEN'],[{patch:{estatus:'05-PA'}},()=>true,'SECTION_CHANGED'],[{patch:{activo:0}},()=>true,'SECTION_CHANGED']]){
    const f=fixture(options);await assert.rejects(f.run({},scope),err=>err.code===code);
    assert.ok(!f.calls.includes('update'));assert.ok(f.calls.includes('rollback'));
  }
});
test('fallos de UPDATE y auditoría revierten toda la transacción',async()=>{
  for(const options of [{shortUpdate:true},{auditFailure:true}]){
    const f=fixture(options);await assert.rejects(f.run());
    assert.equal(f.data[0].evaluacion_subcontrato,'Pendiente');assert.ok(f.calls.includes('rollback'));assert.ok(!f.calls.includes('commit'));assert.ok(!f.calls.includes('int9-adjust'));
  }
});
test('rechaza campos calculados, duplicados, modo normal, visor y valor faltante',async()=>{
  for(const [body,code,req] of [
    [{campo:'dias_restantes'},'FIELD_NOT_ALLOWED'],
    [{equipos:[{id_ins_fl:11,valor_anterior:''},{id_ins_fl:11,valor_anterior:''}]},'INVALID_EQUIPMENT'],
    [{modo_junta:false},'MEETING_MODE_REQUIRED'],
    [{},'VIEWER_READ_ONLY',{viewerContext:{active:true}}],
    [{equipos:[{id_ins_fl:11}]},'INVALID_EQUIPMENT'],
    [{valor:null},'INVALID_VALUE']
  ]){
    const f=fixture();await assert.rejects(f.run(body,()=>true,req),err=>err.code===code);assert.equal(f.calls.length,0);
  }
});
test('sin cambios no ejecuta UPDATE, auditoría ni conciliación',async()=>{
  const f=fixture();const r=await f.run({equipos:[{id_ins_fl:12,valor_anterior:'2026-12-31'}]});
  assert.equal(r.changed,0);assert.deepEqual(f.calls,['rules','begin','lock','commit','release']);
});
test('conciliación pendiente se informa después del commit',async()=>{
  const f=fixture({warning:true});const r=await f.run();assert.equal(r.reconciliation_warnings.length,2);
  assert.ok(f.calls.includes('commit'));assert.ok(!f.calls.includes('rollback'));
});
test('no devuelve datos que salieron del alcance tras cambiar supervisor',async()=>{
  const f=fixture();const r=await f.run({campo:'supervisor_fl',valor:'ZZ',equipos:[{id_ins_fl:11,valor_anterior:'AA'}]},r=>r.supervisor_fl==='AA');
  assert.equal(r.rows.length,0);assert.equal(r.removed_ids[0],11);
});
test('la columna nueva se encuentra en ambos SELECT y sólo en 04-M',()=>{
  assert.equal((repoSrc.match(/f\.evaluacion_subcontrato,/g)||[]).length,2);
  assert.match(front,/\['Liberado por Ajuste','fecha_liberacion_ajuste','texto'\],\s*\['Evaluación Subcontrato','evaluacion_subcontrato','fecha_pendiente'\]/);
});
test('guardado masivo aplica resultado local sin recargar reporte',()=>{
  const save=front.slice(front.indexOf('async function saveBulk_cor()'),front.indexOf('function bindBulk_cor()'));
  assert.match(save,/mutateJson_cor\('\/api\/instalaciones\/dashboard\/reporte\/edicion-masiva','PATCH'/);
  assert.match(save,/applyBulkResult_cor\(ctx,result\)/);
  assert.doesNotMatch(save,/loadReport_cor\(|reloadUniverse_cor\(|refresh_cor\(/);
});

test('render real: activa checks sólo para campos editables, modo junta y permiso',()=>{
  const ctx={window:{ManttoAuth:{isViewingAs:()=>false}},document:{addEventListener(){},getElementById(){return null;}},console};
  const instrumented=front.replace(/\}\)\(\);\s*$/,'window.qa={state,renderReportGroup_cor};})();');
  vm.runInNewContext(instrumented,ctx);
  const {state,renderReportGroup_cor}=ctx.window.qa;
  const section={codigo:'04-M',nombre:'Montaje',columnas:[['FIN',['fecha_fin_montaje_modificado','fecha_fin_montaje_planeado'],'fecha'],['DIAS','dias_restantes','texto']]};
  const rows=[{id_ins_fl:1,activo:1,estatus:'04-M',proyecto:'P',referencia_sitio:'E',evaluacion_subcontrato:'Pendiente',notificaciones:[]}];
  state.report={section,rows};
  state.permissions={reporte_editar:true,reporte_listado_ver:true};
  state.meetingMode=true;
  const html=renderReportGroup_cor(section,rows,{});
  assert.match(html,/data-idb-bulk-column[^>]*data-fields="evaluacion_subcontrato"/);
  assert.match(html,/data-idb-bulk-column[^>]*data-fields="fecha_fin_montaje_modificado,fecha_fin_montaje_planeado"/);
  assert.match(html,/data-idb-bulk-row/);
  assert.doesNotMatch(html,/data-idb-bulk-column[^>]*data-fields="dias_restantes"/);
  state.meetingMode=false;
  assert.doesNotMatch(renderReportGroup_cor(section,rows,{}),/data-idb-bulk-column|data-idb-bulk-row/);
  state.meetingMode=true;state.permissions.reporte_editar=false;
  assert.doesNotMatch(renderReportGroup_cor(section,rows,{}),/data-idb-bulk-column|data-idb-bulk-row/);
  state.permissions.reporte_editar=true;ctx.window.ManttoAuth.isViewingAs=()=>true;
  assert.doesNotMatch(renderReportGroup_cor(section,rows,{}),/data-idb-bulk-column|data-idb-bulk-row/);
});
