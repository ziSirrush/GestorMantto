'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Module=require('node:module');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const engine='backend/src/modules/experimental-resumen-dia/experimental-resumen-dia.service.js';
const service='backend/src/modules/dashboard-callcenter/dashboard-callcenter.service.js';
const repository='backend/src/modules/dashboard-callcenter/dashboard-callcenter.repository.js';
const frontend='modules/callcenter/callcenter.js';
const html='modules/callcenter/callcenter.html';
const scope={
  buildTicketScopeSql_gnral:()=>({sql:'t.id > ?',params:[10]}),
  buildPortafolioScopeSql_gnral:()=>({sql:'p.zona_id IN (?)',params:[7]}),
  buildZoneIdScopeSql_gnral:()=>({sql:'z.id_zona IN (?)',params:[7]}),
  zoneIds_gnral:r=>r.zones||[7],zoneCodes_gnral:()=>['Z1'],
  hasUnrestrictedUnitedScope_gnral:r=>r.master===true
};
function loadWithMocks(relative,mocks){
  const target=path.join(root,relative);
  delete require.cache[require.resolve(target)];
  const old=Module._load;
  Module._load=function(name){
    if(Object.prototype.hasOwnProperty.call(mocks,name))return mocks[name];
    if(name.includes('information-record-scope-gnral.service'))return scope;
    return old.apply(this,arguments);
  };
  try{return require(target);}finally{Module._load=old;delete require.cache[require.resolve(target)];}
}
const base={estado:'CDMX',zona:'Z1',supervisor:'SUP A',fecha_reporte_fecha:'2026-11-25',codigo_equipo:'E1',selected_filter:1};
const rows=[
  {...base,id:11,ticket:'T1',estado_ticket:'Abierto',descripcion:'persona atrapada',tiempo_llegada:null},
  {...base,id:12,ticket:'T2',estado_ticket:'En curso',fecha_reporte_fecha:'2026-11-26',tiempo_llegada:2,responsabilidad:'BLT'},
  {...base,id:13,ticket:'T3',estado_ticket:'Cerrado',fecha_reporte_fecha:'2026-11-27',codigo_equipo:'E2',tiempo_llegada:4,responsabilidad:'Cliente',estatus_equipo_final:'Funcionando'},
  {...base,id:14,ticket:'OUT',estado:'PUEBLA',zona:'Z2',supervisor:'SUP B',codigo_equipo:'E3',selected_filter:0}
];
const now=new Date('2026-11-30T18:00:00Z'),query={from:'2026-11-25',to:'2026-11-27',estado:'CDMX',zona:'Z1',supervisor:'SUP A'};
test('Call Center ejecutivo: rango inclusivo, comparativo equivalente, filtros y promedios diarios sin transportar histórico',async()=>{
  const calls=[];
  const svc=loadWithMocks(engine,{'./experimental-resumen-dia.repository':{query:async(sql,params)=>{
    calls.push({sql,params});assert.equal((sql.match(/\?/g)||[]).length,params.length);
    if(sql.includes('ORDER BY t.fecha_reporte DESC'))return [rows];
    if(sql.includes('SELECT DISTINCT TRIM(p.estado)'))return [[base,{estado:'PUEBLA',zona:'Z2',supervisor:'SUP B'}]];
    if(sql.includes('COUNT(*) AS year_total'))return [[{month_total:48,year_total:328}]];
    if(sql.includes('AS equipos_parados'))return [[{equipos_parados:3}]];
    throw Error('SQL inesperado');
  }}});
  const result=await svc.getResumenPeriodo_exp({query},now);
  assert.deepEqual(result.period,{from:'2026-11-25',to:'2026-11-27',dias:3,previous_from:'2026-11-22',previous_to:'2026-11-24',operational_today:'2026-11-30'});
  assert.equal(calls.length,4);
  assert.deepEqual(calls[0].params,['CDMX','Z1','SUP A','2026-11-25 00:00:00','2026-11-28 00:00:00',10]);
  assert.match(calls[0].sql,/LIMIT 50001/);
  assert.deepEqual(calls[2].params,['2026-11-01 00:00:00','2026-01-01 00:00:00','2026-11-25 00:00:00',10,'CDMX','Z1','SUP A']);
  assert.deepEqual(calls[3].params,['2026-11-22 00:00:00','2026-11-25 00:00:00',10,'CDMX','Z1','SUP A']);
  assert.match(calls[3].sql,/COUNT\(DISTINCT CAST\(NULLIF\(TRIM\(t\.codigo_equipo\)/);
  assert.match(calls[3].sql,/NOT LIKE '%cerr%'/);
  assert.equal(result.tickets.length,3);assert.equal(result.today.total,3);
  assert.equal(result.today.promedio_llegada_horas,3);assert.equal(result.today.equipos_parados,1);
  assert.deepEqual(result.yesterday,{equipos_parados:3});
  assert.equal(result.promedios.mes.promedio,2);
  assert.deepEqual(result.filters.disponibilidad_contextual.supervisores,['SUP A']);
  for(const invalid of [{...query,from:'2026-11-28'},{...query,to:'2026-12-01'},{...query,from:'2026-02-30'},{...query,from:''},{...query,from:['2026-11-25']}]){
    await assert.rejects(svc.getResumenPeriodo_exp({query:invalid},now),{status:400});
  }
  assert.equal(calls.length,4);
});
test('Call Center ejecutivo: límite sin truncamiento silencioso y comparativo incompleto no se convierte en cero',async()=>{
  let oversized=true;
  const svc=loadWithMocks(engine,{'./experimental-resumen-dia.repository':{query:async(sql)=>{
    if(sql.includes('ORDER BY t.fecha_reporte DESC'))return [oversized?Array(50001).fill(base):[]];
    if(sql.includes('AS equipos_parados'))return [[]];
    if(sql.includes('COUNT(*) AS year_total'))return [[{month_total:0,year_total:0}]];
    return [[]];
  }}});
  await assert.rejects(svc.getResumenPeriodo_exp({query},now),{status:413,code:'CALLCENTER_PERIODO_LIMITE'});
  oversized=false;
  await assert.rejects(svc.getResumenPeriodo_exp({query},now),{status:503,code:'CALLCENTER_COMPARATIVO_INCOMPLETO'});
});
test('Call Center ejecutivo: MTBC de ventanas vigentes, agregados filtrados, guard UNITED y contrato antiguo intacto',async()=>{
  const analytics={criteria:{dias:35,minFallas:3},rows:[
    {codigo_equipo:'E1',proyecto:'P',estado:'CDMX',zona:'Z1',supervisor:'SUP A',fallas_blt_anio:4,fallas_blt_365:5,fallas_blt_periodo_critico:3},
    {codigo_equipo:'E2',proyecto:'P',estado:'CDMX',zona:'Z1',supervisor:'SUP A',fallas_blt_anio:0,fallas_blt_365:0,fallas_blt_periodo_critico:0},
    {codigo_equipo:'E3',proyecto:'Q',estado:'PUEBLA',zona:'Z2',supervisor:'SUP B',fallas_blt_anio:2,fallas_blt_365:2,fallas_blt_periodo_critico:4}]};
  let rangeCalls=0,analyticsCalls=0,legacyCalls=0;
  const svc=loadWithMocks(service,{
    '../../utils/temporal':{mexicoCityCivilDateUtc:()=>new Date('2026-11-30T00:00:00Z')},
    './dashboard-callcenter.repository':{getSnapshotAnalytics:async(req,unused,opts)=>{analyticsCalls++;assert.equal(opts.includeFilters,true);return analytics;},
      getInitialData:async()=>{legacyCalls++;return{tickets:[],portafolio:[],analytics};}},
    '../experimental-resumen-dia/experimental-resumen-dia.service':{getResumenPeriodo_exp:async(req)=>{rangeCalls++;return{
      tickets:[{ticket:'T1',codigo_equipo:'E1',zona:'Z1'}],period:{operational_today:'2026-11-30',from:req.query.from,to:req.query.to},selected_filters:{estado:'cdmx',zona:'Z1',supervisor:'sup a'},
      today:{total:1},yesterday:{equipos_parados:2},filters:{},promedios:{}};}}
  });
  // El require del motor es diferido dentro del servicio.
  const old=Module._load;
  Module._load=function(name){
    if(name==='../experimental-resumen-dia/experimental-resumen-dia.service')return{getResumenPeriodo_exp:async req=>{rangeCalls++;return{
      tickets:[{ticket:'T1',codigo_equipo:'E1',zona:'Z1'}],period:{operational_today:'2026-11-30',from:req.query.from,to:req.query.to},
      selected_filters:{estado:'cdmx',zona:'Z1',supervisor:'sup a'},today:{total:1},yesterday:{equipos_parados:2},filters:{},promedios:{}};}};
    return old.apply(this,arguments);
  };
  try{
    const req={query:{...query,vista:'ejecutiva'},informationAccess:{dominio:'UNITED'},zones:[7]};
    const result=await svc.getInitialData(req);
    assert.equal(result.mode,'CALLCENTER_EJECUTIVO_V001');assert.equal(result.mtbc.anio,83.5);assert.equal(result.mtbc.u365,73);
    assert.equal(result.mtbc.fecha_referencia,'2026-11-30');assert.deepEqual(result.data.criticos_codigos,['E1']);
    assert.equal(result.data.portafolio,undefined);assert.equal(result.data.mtbc_equipos,undefined);assert.equal(result.comparativo.equipos_parados,2);
    const oldResult=await svc.getInitialData({...req,query:{}});
    assert.equal(oldResult.mode,'SNAPSHOT_FULL');assert.equal(oldResult.data.mtbc_equipos.length,3);assert.equal(oldResult.data.mtbc_proyectos.length,2);
    await assert.rejects(svc.getInitialData({...req,zones:[]}),{status:403});
    await assert.rejects(svc.getInitialData({...req,informationAccess:{dominio:'CORELLIAN'},master:true}),{status:403});
    assert.equal(rangeCalls,1);assert.equal(analyticsCalls,1);assert.equal(legacyCalls,1);
  }finally{Module._load=old;}
});
test('Call Center U365D: proyecto conserva fórmula oficial con equipos que sí tienen falla BLT en cada ventana',async()=>{
  const calls=[];
  const repo=loadWithMocks(repository,{'../../config/db':{query:async(sql,params)=>{calls.push({sql,params});return sql.startsWith('SELECT COUNT(*) AS total')?[[{total:1}]]:[[{}]];}},
    '../../utils/temporal':{sqlMexicoCityToday:()=>"CAST('2026-11-30' AS DATE)"}});
  const result=await repo.getCallCenterU365Proyectos({query:{}});
  assert.equal(result.pagination.total,1);
  assert.equal(calls.length,2);
  assert.match(calls[1].sql,/SUM\(CASE WHEN COALESCE\(ta\.fallas_blt_anio,0\)>0 THEN 1 ELSE 0 END\)\)\/NULLIF\(SUM\(COALESCE\(ta\.fallas_blt_anio,0\)\),0\)/);
  assert.match(calls[1].sql,/365\*SUM\(CASE WHEN COALESCE\(ta\.fallas_blt_365,0\)>0 THEN 1 ELSE 0 END\)/);
  assert.match(calls[1].sql,/INTERVAL 364 DAY/);
  assert.match(calls[1].sql,/p\.zona_id IN \(\?\)/);
  assert.equal((calls[1].sql.match(/\?/g)||[]).length,calls[1].params.length);
});
test('Call Center ejecutivo: dos burbujas, indicadores recuperados, tablas estándar, permisos y navegación U365D',()=>{
  const markup=read(html),source=read(frontend);
  for(const id of ['cc-from','cc-to','cc-estado','cc-zona','cc-supervisor','cc-avg-llegada','cc-cierre-funcionando','cc-blt','cc-parados','cc-parados-ayer','cc-mtbc-anio','cc-mtbc-365','cc-u365-eq-open','cc-u365-proy-open','cc-tbody','cc-modal-tbody'])assert.ok(markup.includes('id="'+id+'"'),id);
  assert.equal((markup.match(/<section class="cc-ex-bubble-group"/g)||[]).length,2);
  assert.equal((markup.match(/<button type="button" class="cc-ex-bubble cc-ex-bubble-/g)||[]).length,6);
  assert.doesNotMatch(markup,/cc-svg-caf|cc-top-equipos-tbody|cc-top-proyectos-tbody|cc-avg-cierre|cc-sin-resp|cc-bar-tipo|id="rd-/);
  const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
  const elements={},grants=new Set();
  const window={ManttoPermissions:{state:code=>({efectivo:grants.has(code)})},ManttoRouter:{go:(route,payload)=>{window.last={route,payload};},back:opts=>{window.back=opts;}}};
  const document={getElementById:id=>elements[id]||null,addEventListener(){}};
  const marker='  window.ManttoCallCenter={';
  vm.runInNewContext(source.replace(marker,'  window.ccTest={mapTicket,detailRows,tableHead,canU365,openU365View,returnToCallCenterOrigin,canLinkCc,validateInitial,state};\n'+marker),{window,document,console});
  const f=window.ccTest;
  const mapped=rows.slice(0,3).map((row,i)=>f.mapTicket({...row,fecha_reporte:row.fecha_reporte_fecha,estado_ticket_normalizado:['abierto','en_curso','cerrado'][i],
    llegada_valida:i>0,responsabilidad_normalizada:['otro','blt','cliente'][i],estatus_final_normalizado:i===2?'funcionando':'sin_dato'}));
  const detail=f.detailRows(mapped,new Set(['E1']));
  assert.equal(detail.atrap.length,1);assert.equal(detail.conLlegada.length,2);assert.equal(detail.responsabilidadBlt.length,1);
  assert.equal(detail.parados.length,2);assert.equal(detail.criticos.length,2);assert.equal((f.tableHead().match(/<th>/g)||[]).length,18);
  assert.equal(f.canU365('u365-proyectos'),false);f.openU365View('u365-proyectos');assert.equal(window.last,undefined);
  grants.add('OPERACION_DASHBOARD_CALL_CENTER_U365D_LLAMADAS_U365D_PROYECTO.VER');
  f.openU365View('u365-proyectos');assert.equal(window.last,undefined);
  grants.add('OPERACION_DASHBOARD_CALL_CENTER_U365D_LLAMADAS_U365D_PROYECTO.ABRIR_DETALLE');
  f.openU365View('u365-proyectos');assert.equal(window.last.route,'callcenter');assert.equal(window.last.payload.view,'u365-proyectos');
  assert.equal(f.canLinkCc('ticket',{id:'cc-tbody'}),false);
  grants.add('OPERACION_DASHBOARD_CALL_CENTER_TABLA_TICKETS_TICKETS_DEL_PERIODO.VER_TICKET');assert.equal(f.canLinkCc('ticket',{id:'cc-tbody'}),true);
  f.returnToCallCenterOrigin();assert.equal(window.back.fallbackRoute,'callcenter');assert.equal(window.back.fallbackPayload.view,'dashboard');
  assert.throws(()=>f.validateInitial({mode:'SNAPSHOT_FULL'},'2026-11-25','2026-11-27'),/Respuesta ejecutiva incompleta/);
});
