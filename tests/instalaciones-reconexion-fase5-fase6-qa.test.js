'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ROOT=path.resolve(__dirname,'..');

function read(file){return fs.readFileSync(path.join(ROOT,file),'utf8');}

test('F5: Proyectos reconecta sin F5 y serializa una sola sincronizacion',()=>{
  const src=read('modules/instalaciones-proyectos/instalaciones-proyectos.js');
  assert.match(src,/let PY_SYNC_IN_FLIGHT=null/);
  assert.match(src,/async function pySynchronizeLive\(/);
  assert.match(src,/if\(PY_SYNC_IN_FLIGHT\)return PY_SYNC_IN_FLIGHT/);
  assert.match(src,/window\.addEventListener\('online',pyScheduleReconnectSync\)/);
  assert.match(src,/pyReconnectDelayMs\(\)/);
  assert.doesNotMatch(src,/location\.(?:reload|replace)\(/);
});

test('F5: reconexion de Proyectos conserva filtros y página con la consulta progresiva',async()=>{
  const vm=require('node:vm');
  const elements=new Map();
  function element(id){
    if(!elements.has(id)){
      let html='';
      const node={value:'',options:[{value:''}],textContent:'',disabled:false,
        classList:{toggle(){},contains(){return false;}},addEventListener(){}};
      Object.defineProperty(node,'innerHTML',{get(){return html;},set(value){
        html=value;
        const options=[...value.matchAll(/<option value="([^"]*)"/g)].map(match=>({value:match[1]}));
        if(options.length){node.options=options;node.value=options[0].value;}
      }});
      elements.set(id,node);
    }
    return elements.get(id);
  }
  const document={getElementById:element,addEventListener(){}};
  const window={ManttoHttp:{scopeKey:()=> 'actor:effective'},ManttoAuth:{authHeaders:()=>({}),getUser:()=>({})}};
  const calls=[];
  const rows=Array.from({length:65},(_,i)=>({project_key:'P:'+i,id_proyecto:'ID'+i,proyecto:'Proyecto '+i,
    estado:'México',ciudad:'CDMX',activo:1,equipos:2}));
  const fetch=async url=>{
    const params=new URL(url).searchParams,offset=Number(params.get('offset')),limit=Number(params.get('limit'));
    calls.push(Object.fromEntries(params.entries()));
    const response={ok:true,data:rows.slice(offset,offset+limit),total:rows.length,limit,offset,scope_signature:'scope',
      ...(params.has('metadata')?{summary:{proyectos:65,cerrados:0,equipos:130},
        options:{estado:['México'],asesor:['A'],supervisor:['S'],activo:['1']}}:{})};
    return {ok:true,text:async()=>JSON.stringify(response)};
  };
  const ctx=vm.createContext({window,document,navigator:{onLine:true},fetch,URLSearchParams,console});
  vm.runInContext(read('modules/shared/instalaciones-project-pages_cor.js'),ctx);
  vm.runInContext(read('modules/instalaciones-proyectos/instalaciones-proyectos.js'),ctx);
  await window.pyRenderProyectos(true);
  element('py-f-supervisor').value='S';
  await window.pyRenderProyectos();
  window.pyCambiarPaginaProyectos(1);
  await new Promise(resolve=>setImmediate(resolve));
  const before=calls.length;
  await window.ManttoInstalacionesProyectos.reload();
  assert.equal(calls[before].offset,'30');
  assert.equal(calls[before].limit,'30');
  assert.equal(calls[before].supervisor,'S');
  assert.equal(calls[before].metadata,'1');
  assert.equal(element('py-proyectos-range').textContent,'Mostrando 31-60 de 65');
  assert.equal(element('py-f-supervisor').value,'S');
});

test('F5: Altas confirma borrador antes de revalidar autorizacion al reconectar',()=>{
  const src=read('modules/instalaciones-administracion/instalaciones-administracion-altas-captura_cor.js');
  const start=src.indexOf('function reconnectAuthorization()');
  const end=src.indexOf('function watch()',start);
  assert.ok(start>=0&&end>start);
  const block=src.slice(start,end);
  assert.ok(block.indexOf('await persistDraftImmediately()')<block.indexOf('await refreshAuthorization()'));
  assert.doesNotMatch(block,/saveBatch\(/);
  assert.match(src,/window\.addEventListener\('online',\(\)=>\{void reconnectAuthorization\(\);\}\)/);
});

test('F6 QA: continuidad previa sigue protegida despues de integrar main',()=>{
  const update=read('core/app-update.js');
  const projects=read('modules/instalaciones-proyectos/instalaciones-proyectos.js');
  assert.match(update,/await flushBeforeReload\(\)/);
  assert.match(projects,/mantto:view-user-changed/);
  assert.match(projects,/PY_PROJECT_PAGES\.reset\(''\)/);
  assert.match(projects,/scope_signature/);
});


test('F6 QA: sync de Sheets conserva endpoints y desacopla conciliaciones',()=>{
  const routes=read('backend/src/routes/ins-fl.routes.js');
  assert.match(routes,/return await insFlController\.syncInsFl\(req,res\)/);
  assert.doesNotMatch(routes,/ejecutarSyncConMontadores|ejecutarSyncConAjustadores/);
  assert.match(routes,/router\.get\('\/cache-state'/);
  assert.match(routes,/router\.get\('\/changes'/);
  assert.match(routes,/protectManualAltasCor/);
});
