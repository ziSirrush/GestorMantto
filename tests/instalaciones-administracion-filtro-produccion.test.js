'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.resolve(__dirname,'../backend/src/modules/instalaciones-administracion');
const constants=require(path.join(dir,'instalaciones-administracion.constants.js'));
function loadMocked(file,mocks){
  const filename=path.join(dir,file),original=Module._load;
  try{
    delete require.cache[filename];
    Module._load=function(request,parent,isMain){
      if(parent?.filename===filename&&Object.hasOwn(mocks,request))return mocks[request];
      return original.call(this,request,parent,isMain);
    };
    return require(filename);
  }finally{Module._load=original;delete require.cache[filename];}
}
function setup(canViewProduction){
  const calls=[];
  const scope={mode:'LIMITED',advisorIds:[7]};
  const db={query:async(sql,params)=>{
    calls.push({sql,params});
    if(sql.includes('DISTINCT TRIM(f.estatus_produccion)'))return [[{value:'En Bodega'},{value:'Fabricacion'}]];
    if(sql.includes('DISTINCT TRIM(f.estatus)'))return [[{value:'04-M'}]];
    if(/SELECT COUNT/.test(sql))return [[{total:1}]];
    return [[{project_key:'P:100',id_proyecto:'100',proyecto:'A',equipos:2}]];
  }};
  const repo=loadMocked('instalaciones-administracion.repository.js',{'../../config/db':db});
  const service=loadMocked('instalaciones-administracion.service.js',{
    '../../config/db':db,'./instalaciones-administracion.repository':repo,
    '../instalaciones-programacion-personal/instalaciones-programacion-personal.conciliacion.service':{},
    '../instalaciones-programacion-personal/instalaciones-programacion-personal.montadores.service':{},
    '../ventas/ventas-visibility.service':{resolveVisibilityScope:async()=>scope},
    './instalaciones-administracion.audit-service':{},
    '../../services/permissions/effective-permission.service':{hasEffectivePermission:async(id,code)=>{
      assert.equal(id,7);
      return [constants.ACCESS_PERMISSION_COR,constants.LEGACY_GROUP_PERMISSIONS_COR.proyecto.view,
        ...(canViewProduction?[constants.LEGACY_GROUP_PERMISSIONS_COR.produccion_logistica.view]:[])].includes(code);
    }}
  });
  return {calls,repo,service,req:{user:{id_SB:7}},scope};
}
test('Filtro producción: carga opciones reales e históricos únicamente en alcance permitido',async()=>{
  const {service,req,calls}=setup(true);
  const result=await service.listBrowseFilters_cor(req);
  assert.deepEqual(result.estatus_produccion,['En Bodega','Fabricacion']);
  assert.equal(result.permisos.estatus_produccion,true);
  const query=calls.find(x=>x.sql.includes('DISTINCT TRIM(f.estatus_produccion)'));
  assert.match(query.sql,/f\.id_asesor IN \(\?\)/);
  assert.match(query.sql,/f\.id_sup IN \(\?\)/);
  assert.match(query.sql,/f\.id_admin IN \(\?\)/);
  assert.deepEqual(query.params,[7,7,7]);
});
test('Filtro producción: consulta y total usan las mismas condiciones SQL parametrizadas',async()=>{
  const {service,req,calls}=setup(true),value="En Bodega' OR 1=1 --";
  const data=await service.listProjects_cor(req,{q:'A',estatus:'04-M',estatus_produccion:value,limit:10,offset:20});
  assert.equal(data.total,1);assert.equal(data.data[0].equipos,2);assert.equal(calls.length,2);
  for(const query of calls){
    assert.match(query.sql,/TRIM\(f\.estatus_produccion\) = \?/);
    assert.match(query.sql,/TRIM\(f\.estatus\) = \?/);
    assert.match(query.sql,/f\.id_asesor IN \(\?\)/);
    assert.ok(!query.sql.includes(value));assert.ok(query.params.includes(value));
  }
  assert.deepEqual(calls[0].params,calls[1].params.slice(0,-2));
  assert.deepEqual(calls[1].params.slice(-2),[10,20]);
});
test('Filtro producción: no permite deducir datos de un grupo sin permiso de lectura',async()=>{
  const {service,repo,req,calls,scope}=setup(false);
  const result=await service.listBrowseFilters_cor(req);
  assert.deepEqual(result.estatus_produccion,[]);assert.equal(result.permisos.estatus_produccion,false);
  assert.ok(calls.every(q=>!q.sql.includes('estatus_produccion')));
  const count=calls.length;
  await assert.rejects(service.listProjects_cor(req,{estatus_produccion:'Fabricacion'}),{statusCode:403,code:'INSTALACIONES_ADMINISTRACION_FILTRO_DENEGADO'});
  await assert.rejects(repo.listProjects_cor({scope,productionStatus:'Fabricacion',visibleFields:['id_proyecto']}),/sin permiso/);
  assert.equal(calls.length,count);
});
test('Filtro producción: mantiene Todos y limita longitud; detalle continúa sin filtro de main',async()=>{
  const {service,req,calls}=setup(true);
  await assert.rejects(service.listProjects_cor(req,{estatus_produccion:'a'.repeat(256)}),{statusCode:400});
  await assert.rejects(service.listProjects_cor(req,{estatus_produccion:['Fabricacion','En Sitio']}),{statusCode:400});
  await assert.rejects(service.listProjects_cor(req,{estatus_produccion:{a:'Fabricacion'}}),{statusCode:400});
  await service.listProjects_cor(req,{estatus_produccion:''});
  assert.ok(calls.every(q=>!q.sql.includes('estatus_produccion')));
  calls.length=0;
  await service.listProjectEquipments_cor(req,'P:100',{limit:30,offset:0});
  assert.ok(calls.every(q=>!q.sql.includes('TRIM(f.estatus_produccion)')));
});
test('Filtro producción: frontend conserva valores válidos, limpia revocados y los envía con paginación',async()=>{
  const root=path.resolve(__dirname,'../modules/instalaciones-administracion');
  const source=fs.readFileSync(path.join(root,'instalaciones-administracion_cor.js'),'utf8');
  const html=fs.readFileSync(path.join(root,'instalaciones-administracion_cor.html'),'utf8');
  assert.match(html,/id="iadm-cor-filter-production"[^>]*disabled/);
  const nodes=Object.fromEntries(['iadm-cor-search-input','iadm-cor-filter-status','iadm-cor-filter-production','iadm-cor-filter-supervisor']
    .map(id=>[id,{value:'',disabled:false,innerHTML:''}]));
  let response={permisos:{estatus:true,supervisor:false,estatus_produccion:true},estatus:['04-M'],estatus_produccion:['Fabricacion','En Bodega']};
  const ctx={window:{ManttoInstalacionesSave_cor:{},ManttoInstalacionesGhost_cor:{create:()=>({})},ManttoAuth:{api:async()=>response}},
    document:{getElementById:id=>nodes[id]||null,addEventListener(){}},URLSearchParams};
  vm.runInNewContext(source.replace(/\}\)\(\);\s*$/, "window.qa={st,queryFilters_cor,loadFilterOptions_cor};})();"),ctx);
  const qa=ctx.window.qa;
  qa.st.contextKey='NO_SESSION';qa.st.contract={groups:[{key:'proyecto',permissions:{can_view:true}}]};
  await qa.loadFilterOptions_cor();
  const production=nodes['iadm-cor-filter-production'];
  assert.equal(production.disabled,false);assert.match(production.innerHTML,/Fabricación/);assert.match(production.innerHTML,/En Bodega/);
  production.value='En Bodega';nodes['iadm-cor-filter-status'].value='04-M';
  await qa.loadFilterOptions_cor();
  assert.equal(production.value,'En Bodega');
  let q=new URLSearchParams(qa.queryFilters_cor(20,20));
  assert.equal(q.get('estatus_produccion'),'En Bodega');assert.equal(q.get('estatus'),'04-M');assert.equal(q.get('offset'),'20');
  response={permisos:{estatus:true,estatus_produccion:false},estatus:['04-M'],estatus_produccion:[]};
  await qa.loadFilterOptions_cor();assert.equal(production.disabled,true);assert.equal(production.value,'');
  q=new URLSearchParams(qa.queryFilters_cor(0,20));assert.equal(q.has('estatus_produccion'),false);
  assert.equal((source.match(/\['iadm-cor-filter-status','iadm-cor-filter-production','iadm-cor-filter-supervisor'\]/g)||[]).length,3);
});
