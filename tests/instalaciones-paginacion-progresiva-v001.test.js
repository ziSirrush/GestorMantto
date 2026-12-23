'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

function pageFactory(){
  const window={};
  vm.runInNewContext(read('modules/shared/instalaciones-project-pages_cor.js'),{window,console});
  return window.ManttoInstalacionesProjectPages_cor;
}

test('primera página inmediata; precarga todos los proyectos sin duplicar solicitudes',async()=>{
  const calls=[],data=Array.from({length:5047},(_,i)=>({project_key:'P:'+i}));
  const pages=pageFactory().create(async(key,offset,metadata,limit)=>{
    calls.push({key,offset,metadata,limit});
    return {data:data.slice(offset,offset+limit),total:data.length,offset,limit,scope_signature:'scope'};
  });
  pages.reset('vista=activos');
  const first=await pages.request(0,true);
  assert.equal(first.data.length,30);
  assert.equal(calls.length,1);
  const loading=pages.prefetch();
  const third=await pages.request(60);
  assert.equal(third.data.length,30);
  assert.equal(await loading,true);
  assert.equal(calls[0].limit,30);
  assert.equal(calls.length,1+Math.ceil((data.length-30)/300));
  assert.ok(calls.slice(1).every(call=>call.limit<=300));
  assert.equal(new Set(calls.map(call=>call.offset)).size,calls.length);
  assert.equal((await pages.request(5040)).data.length,7);
  assert.equal(calls.filter(call=>call.metadata).length,1);
});

test('reiniciar filtros descarta respuesta anterior y no mezcla alcances',async()=>{
  let resolveOld;const calls=[];
  const pages=pageFactory().create((key,offset)=>{
    calls.push(key);
    if(key==='anterior')return new Promise(resolve=>{resolveOld=resolve;});
    return Promise.resolve({data:[],total:0,offset,limit:30,scope_signature:'new'});
  });
  pages.reset('anterior');
  const old=pages.request(0);
  await Promise.resolve();
  pages.reset('actual');
  assert.equal((await pages.request(0)).scope_signature,'new');
  resolveOld({data:[],total:0,offset:0,limit:30,scope_signature:'old'});
  await assert.rejects(old,/reemplazada/);
  assert.equal((await pages.request(0)).scope_signature,'new');
  assert.deepEqual(calls,['anterior','actual']);
});

test('controlador pagina por proyecto, conserva alcance y calcula metadatos globales',async()=>{
  const queries=[];
  const db={query:async(sql,params)=>{
    queries.push({sql,params});
    if(sql.includes('SELECT t.total, p.*'))return [[{total:5230,project_key:'P:1',equipos:4,equipos_terminados:2,activo:1,cerrado:0}]];
    return [[{campo:'__summary',valor:JSON.stringify({proyectos:7000,cerrados:1770,equipos:12345})},{campo:'activo',valor:'1'}]];
  }};
  const requireMock=name=>{
    if(name==='crypto')return require('node:crypto');
    if(name==='../config/db')return db;
    if(name.includes('ventas-visibility'))return {resolveVisibilityScope:async()=>({mode:'LIMITED',advisorIds:[77],actorId:88})};
    return {};
  };
  const module={exports:{}};
  vm.runInNewContext(read('backend/src/controllers/ins-fl-read-cor.controller.js'),{require:requireMock,module});
  const res={statusCode:200,status(n){this.statusCode=n;return this;},json(body){this.body=body;return body;}};
  await module.exports.getInsFlProjectPage_cor({query:{vista:'activos',offset:30,metadata:1,q:'A%_!'}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.total,5230);
  assert.equal(res.body.limit,30);
  assert.equal(res.body.summary.equipos,12345);
  assert.deepEqual(Array.from(queries[0].params),[77,77,77,0,'%A!%!_!!%','%A!%!_!!%','%A!%!_!!%',30,30]);
  assert.match(queries[0].sql,/f\.id_asesor IN \(\?\)/);
  assert.match(queries[0].sql,/f\.id_sup IN \(\?\)/);
  assert.match(queries[0].sql,/f\.id_admin IN \(\?\)/);
  assert.match(queries[0].sql,/g\.equipos=g\.equipos_terminados/);
  assert.match(queries[0].sql,/LIMIT \? OFFSET \?/);
  assert.equal(queries.length,2);
  assert.match(queries[1].sql,/JSON_OBJECT/);
  assert.match(queries[1].sql,/UNION ALL/);
  queries.length=0;
  await module.exports.getInsFlProjectPage_cor({query:{vista:'cerrados',offset:60,anio:'2026'}},res);
  assert.equal(res.statusCode,200);
  assert.deepEqual(Array.from(queries[0].params),[77,77,77,1,'2026',30,60]);
  assert.equal(queries.length,1);
});

test('las dos vistas usan el recurso nuevo y la precarga compartida',()=>{
  for(const file of ['modules/instalaciones-proyectos/instalaciones-proyectos.js','modules/instalaciones-cerrados/instalaciones-cerrados.js']){
    const source=read(file);
    assert.match(source,/\/api\/ins-fl\/proyectos\/paginados\?/);
    assert.match(source,/ManttoInstalacionesProjectPages_cor\.create/);
    assert.match(source,/\.prefetch\(\)/);
    assert.doesNotMatch(source,/\/api\/ins-fl\?limit=5000/);
  }
  assert.match(read('backend/src/routes/ins-fl.routes.js'),/router\.get\('\/proyectos\/paginados',\s*\.\.\.instalacionesGuard/);
});
