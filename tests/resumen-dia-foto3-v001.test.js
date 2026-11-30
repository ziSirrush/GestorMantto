'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Module=require('node:module');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const service='backend/src/modules/resumen-dia/resumen-dia.service.js';
const engine='backend/src/modules/experimental-resumen-dia/experimental-resumen-dia.service.js';
const frontend='modules/resumen-dia/resumen-dia.js';
const now=new Date('2026-11-30T18:00:00Z');
const day='2026-11-30',prev='2026-11-29';
const common={estado:'CDMX',zona:'Z1',supervisor:'SUP A',selected_filter:1,fecha_reporte_fecha:day};
const rows=[
 {...common,id:1,ticket:'T1',codigo_equipo:'E1',estado_ticket:'Abierto',tiempo_llegada:null,responsabilidad:null},
 {...common,id:2,ticket:'T2',codigo_equipo:'E1',estado_ticket:'En curso',tiempo_llegada:2,responsabilidad:'BLT'},
 {...common,id:3,ticket:'T3',codigo_equipo:'E2',estado_ticket:'Cerrado',tiempo_llegada:4,responsabilidad:'Cliente',estatus_equipo_final:'Funcionando'},
 {...common,id:4,ticket:'T4',codigo_equipo:'E3',estado_ticket:'Cerrado',tiempo_llegada:744,responsabilidad:'BLT',estatus_equipo_final:'No funcionando'},
 {...common,id:5,ticket:'T5',codigo_equipo:'E4',estado_ticket:'Cerrado',tiempo_llegada:0,causa_falla:'EQUIPO',estatus_equipo_final:''},
 {...common,id:6,ticket:'Y1',codigo_equipo:'E5',estado_ticket:'Abierto',fecha_reporte_fecha:prev},
 {...common,id:7,ticket:'Y2',codigo_equipo:'E6',estado_ticket:'En curso',fecha_reporte_fecha:prev},
 {...common,id:8,ticket:'OUT',codigo_equipo:'E7',estado_ticket:'Abierto',fecha_reporte_fecha:prev,selected_filter:0,estado:'PUEBLA',zona:'Z2',supervisor:'SUP B'}
];
function loadEngine(query){
 const target=path.join(root,engine);delete require.cache[require.resolve(target)];
 const old=Module._load;
 Module._load=function(name){
   if(name.includes('experimental-resumen-dia.repository'))return{query};
   if(name.includes('information-record-scope-gnral.service'))return{
     buildTicketScopeSql_gnral:()=>({sql:'t.id > ?',params:[0]}),
     buildPortafolioScopeSql_gnral:()=>({sql:'1 = 1',params:[]}),
     buildZoneIdScopeSql_gnral:()=>({sql:'1 = 1',params:[]}),
     zoneIds_gnral:()=>[1],zoneCodes_gnral:()=>['Z1']};
   return old.apply(this,arguments);
 };
 try{return require(target);}finally{Module._load=old;}
}
test('Foto 3: mismo motor, dos días acotados, sólo tickets del día y cohorte de entregas',async()=>{
 const calls=[];
 const svc=loadEngine(async(sql,params)=>{
   calls.push({sql,params});
   assert.equal((sql.match(/\?/g)||[]).length,params.length);
   if(sql.includes('ORDER BY t.fecha_reporte DESC'))return [rows];
   if(sql.includes('SELECT DISTINCT TRIM(p.estado)'))return [[]];
   if(sql.includes('COUNT(*) AS year_total'))return [[{month_total:20,year_total:80}]];
   throw Error('Consulta inesperada');
 });
 const result=await svc.getResumenDia_exp({query:{estado:'CDMX',zona:'Z1',supervisor:'SUP A'}},now,{fecha:day,soloDia:true,compararAyer:true,entregasRecientes:true});
 assert.equal(calls.length,3);
 assert.deepEqual(calls[0].params,['CDMX','Z1','SUP A',prev+' 00:00:00','2026-12-01 00:00:00',0,day,day]);
 assert.match(calls[0].sql,/p_sup_exp\.fecha_recepcion_mantenimiento/);
 assert.match(calls[2].sql,/p_sup_exp\.fecha_recepcion_mantenimiento/);
 assert.equal(result.tickets.length,5);
 assert.ok(result.tickets.every(t=>t.fecha_reporte===day));
 assert.equal(result.today.promedio_llegada_horas,3);
 assert.deepEqual(result.today.cierre_dia,{funcionando:1,no_funcionando:1,total:2,porcentaje_funcionando:50});
 assert.deepEqual(result.today.responsabilidad,{blt:2,cliente:1,porcentajes:{blt:40,cliente:20}});
 assert.equal(result.today.equipos_parados,1);
 assert.equal(result.yesterday.equipos_parados,2);
 assert.equal(result.comparisons.equipos_parados,-1);
 assert.deepEqual(result.filters.zonas,['Z1']);
 assert.deepEqual(result.filters.disponibilidad_contextual.supervisores,['SUP A']);
});
test('Foto 3: la modalidad ejecutiva devuelve agregados y no modifica SNAPSHOT_FULL',async()=>{
 const target=path.join(root,service);delete require.cache[require.resolve(target)];
 const old=Module._load;
 const today={promedio_llegada_horas:3,cierre_dia:{funcionando:1,no_funcionando:1,total:2,porcentaje_funcionando:50},responsabilidad:{blt:2,cliente:1,porcentajes:{blt:40,cliente:20}},equipos_parados:1};
 Module._load=function(name){
   if(name==='./resumen-dia.repository')return{getCriticosCodigos:async()=>[],getInitialData:async()=>({tickets:[],portafolio:[],criticidad:{},criticos_codigos:[]})};
   if(name.includes('information-record-scope-gnral.service'))return{hasUnrestrictedUnitedScope_gnral:()=>false};
   if(name==='../experimental-resumen-dia/experimental-resumen-dia.service')return{getResumenDia_exp:async(req,n,opts)=>{
     assert.equal(opts.soloDia,true);assert.equal(opts.compararAyer,true);
     return{today,yesterday:{equipos_parados:2},tickets:[{ticket:'T1',zona:'Z1'}],period:{today:day,yesterday:prev},filters:{},promedios:{}};
   }};
   return old.apply(this,arguments);
 };
 try{
   const svc=require(target),req={query:{vista:'ejecutiva'},informationAccess:{dominio:'UNITED',requiere_filtro_zona:true,zona_ids:[1],zona_codigos:['Z1']}};
   const r=await svc.getInitialData(req);
   assert.deepEqual(r.indicadores,{...today,equipos_parados_ayer:2});
   assert.equal(r.data.tickets.length,1);
   const legacy=await svc.getInitialData({...req,query:{}});
   assert.equal(legacy.mode,'SNAPSHOT_FULL');assert.equal(legacy.indicadores,undefined);
 }finally{Module._load=old;delete require.cache[require.resolve(target)];}
});
test('Foto 3: detalles y cálculos locales equivalentes al motor, sin inferir responsabilidad ni duplicar equipos',()=>{
 const elements={};
 const window={};
 const document={addEventListener(){},getElementById:id=>elements[id]||(elements[id]={textContent:'',dataset:{}})};
 const marker='  window.ManttoResumenDia = ';
 const source=read(frontend);
 vm.runInNewContext(source.replace(marker,'  window.photo3={mapTicket,restoredDetailsRd,localRestoredMetricsRd,renderRestoredRd,setData(rows,day){allTickets=rows;selectedDay=day;filtersRd={estado:"CDMX",zona:"Z1",supervisor:"SUP A"};}};\n'+marker),{window,document,console});
 const f=window.photo3;
 const mapped=rows.map(row=>f.mapTicket({...row,fecha_reporte:row.fecha_reporte_fecha,zona_oficial:row.zona}));
 const selected=mapped.filter(t=>t.fr===day);f.setData(mapped,day);
 const detail=f.restoredDetailsRd(selected);
 assert.equal(detail.conLlegada.length,2);assert.equal(detail.conLlegada[0].tll,2);
 assert.equal(detail.cierreFuncionando.length,1);assert.equal(detail.cierreNoFuncionando.length,1);
 assert.equal(detail.responsabilidadBlt.length,2);assert.equal(detail.responsabilidadCliente.length,1);
 assert.equal(detail.parados.length,2);
 const local=f.localRestoredMetricsRd(selected,detail);
 assert.equal(local.promedio_llegada_horas,3);assert.equal(local.equipos_parados,1);assert.equal(local.equipos_parados_ayer,2);
 assert.equal(local.responsabilidad.porcentajes.blt,40);
 f.renderRestoredRd(local);
 assert.equal(elements['rd-avg-llegada'].textContent,'3 h');
 assert.equal(elements['rd-parados-delta'].textContent,'-1 vs. ayer');
 assert.equal(elements['rd-parados-delta'].dataset.tone,'good');
 f.renderRestoredRd(null);assert.equal(elements['rd-avg-llegada'].textContent,'—');assert.equal(elements['rd-parados-delta'].textContent,'—');
 const html=read('index.html');
 const group=html.match(/<div class="rd-ex-restored"[\s\S]*?<div class="rd-card rd-section rd-ex-ticket-section"/);
 assert.ok(group);
 assert.equal((group[0].match(/<article class="rd-ex-card rd-ex-metric"/g)||[]).length,4);
 for(const key of ['conLlegada','cierreFuncionando','cierreNoFuncionando','responsabilidadBlt','responsabilidadCliente','parados']){
   const button=group[0].match(new RegExp('<button[^>]*data-rd-detail="'+key+'"[^>]*>'));
   assert.ok(button,key);assert.match(button[0],/data-rd-view-perm=/);assert.match(button[0],/data-rd-action-perm=/);
 }
});
