'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const projection=require('../modules/cobranza-cor/cobranza-cor-dashboard-proyeccion');
const code=fs.readFileSync(path.join(__dirname,'..','modules/cobranza-cor/cobranza-cor-dashboard.js'),'utf8');
const currencies=['MXN','USD','EUR'];
function block(moneda,total){
  return {moneda,kpis:{total,corriente:0,vencido:total,sin_fecha:0},
    calidad:{hitos_sin_fecha:0,sin_importe:0,hitos_con_saldo:1},
    anejamiento:[{rango:'1-30',importe:total}],hitos:[{hito:'Anticipo',importe:total}]};
}
function fixture({deferred=false}={}){
  const elements=new Map(),listeners={},events={},calls=[];
  let projections=0,actor=7,allowed=true,route='cobranza-dashboard',resolveRequest;
  const node=selector=>{
    if(!elements.has(selector))elements.set(selector,{value:'',dataset:{},innerHTML:'',textContent:'',addEventListener:(kind,fn)=>{listeners[kind]=fn;}});
    return elements.get(selector);
  };
  const body=node('.ccor-ds-body');let html='',blocks=[];
  Object.defineProperty(body,'innerHTML',{get:()=>html,set:v=>{
    html=v;blocks=[...v.matchAll(/data-ds-currency="([^"]+)"/g)].map(m=>({hidden:false,dataset:{dsCurrency:m[1]}}));
  }});
  body.querySelectorAll=()=>blocks;
  const root={innerHTML:'',querySelector:node};
  const response=()=>({
    ok:true,moneda:'TODAS',version_snapshot:1,monedas:currencies,fecha_corte:'2026-12-03',proyectos_consultados:2,
    catalogos:{cliente:['Cliente A','Cliente B'],proyectos:[{ppns:'P1',proyecto:'A'},{ppns:'P2',proyecto:'B'}],supervisor:['AB','CD'],asesor:['EF','GH']},
    proyectos_resumen:[
      {ppns:'P1',proyecto:'A',cliente:'Cliente A',supervisor:'AB',asesor:'EF',sin_moneda:2,monedas:currencies.map((c,i)=>block(c,100*(i+1)))},
      {ppns:'P2',proyecto:'B',cliente:'Cliente B',supervisor:'CD',asesor:'GH',sin_moneda:0,monedas:currencies.map((c,i)=>block(c,10*(i+1)))}
    ]
  });
  const document={getElementById:()=>root,addEventListener:(name,fn)=>{events[name]=fn;}};
  const window={ManttoRouter:{getCurrent:()=>({route})},ManttoPermissions:{canNavigate:()=>allowed},
    ManttoAuth:{getActorUser:()=>({id_SB:actor}),getUser:()=>({id_SB:actor})},
    ManttoCobranzaCorProyeccion:{...projection,project(...args){projections++;return projection.project(...args);}},
    ManttoHttp:{get:async url=>{calls.push(url);if(deferred)return new Promise(resolve=>{resolveRequest=()=>resolve(response());});return response();}}};
  vm.runInNewContext(code,{window,document,Intl});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  return {window,node,listeners,events,calls,tick,projections:()=>projections,visible:()=>blocks.filter(b=>!b.hidden).map(b=>b.dataset.dsCurrency),
    select:async(k,value)=>{listeners.change({target:{dataset:{dsFilter:k},value}});await tick();},
    click:async key=>{listeners.click({target:{closest:()=>({hasAttribute:k=>k===key,dataset:{}})}});await tick();},
    changeIdentity:v=>{actor=v;},setRoute:v=>{route=v;},setAllowed:v=>{allowed=v;},resolve:()=>resolveRequest()};
}
test('Todas por defecto: una consulta; cambiar moneda solo oculta bloques sin recalcular ni renderizar',async()=>{
  const f=fixture();assert.equal(f.window.ManttoCobranzaCorDashboard.init(),true);await f.tick();
  assert.equal(f.node('#ccor-ds-moneda').value,'TODAS');
  assert.match(f.node('#ccor-ds-moneda').innerHTML,/<option value="TODAS">Todas<\/option>/);
  assert.deepEqual(f.visible(),currencies);
  const html=f.node('.ccor-ds-body').innerHTML;
  assert.equal((html.match(/class="ccor-ec-card ccor-ds-kpi /g)||[]).length,12);
  assert.equal((html.match(/Top 10 deudores por hito/g)||[]).length,3);
  assert.equal((html.match(/Top 10 hitos con mayor deuda/g)||[]).length,3);
  for(const c of ['MXN','EUR','USD','TODAS']){
    await f.select('moneda',c);assert.deepEqual(f.visible(),c==='TODAS'?currencies:[c]);
    assert.equal(f.node('.ccor-ds-body').innerHTML,html);
  }
  assert.equal(f.projections(),1);assert.deepEqual(f.calls,['/api/cobranza-cor/dashboard?moneda=TODAS&vista=local']);
});
test('cliente, proyecto, supervisor, vendedor y limpiar son locales; se conserva cache de proyeccion',async()=>{
  const f=fixture();f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  await f.select('cliente','Cliente A');assert.match(f.node('.ccor-ds-status').textContent,/1 proyectos filtrados/);
  const n=f.projections();await f.select('moneda','EUR');assert.equal(f.projections(),n);
  await f.select('ppns','P1');await f.select('supervisor','AB');await f.select('asesor','EF');
  await f.select('asesor','GH');assert.match(f.node('.ccor-ds-status').textContent,/0 proyectos filtrados/);
  await f.click('data-ds-reset');assert.deepEqual(f.visible(),currencies);assert.equal(f.node('#ccor-ds-moneda').value,'TODAS');
  const before=f.projections();await f.select('cliente','Cliente A');assert.equal(f.projections(),before);
  assert.equal(f.calls.length,1);
  await f.click('data-ds-refresh');assert.equal(f.calls.length,2);
});
test('reentrada y restauracion reutilizan snapshot; cambio de identidad y permisos lo invalidan',async()=>{
  const f=fixture();f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  f.setRoute('home');f.setRoute('cobranza-dashboard');f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  f.events['mantto:navigation-restore']({detail:{route:'cobranza-dashboard',context:{controls:{'id:ccor-ds-moneda':{value:'USD'}}}}});
  await f.tick();assert.equal(f.calls.length,1);assert.deepEqual(f.visible(),['USD']);
  f.events['mantto:permissions-updated']();await f.tick();assert.equal(f.calls.length,2);
  f.changeIdentity(8);f.events['mantto:view-user-changed']();f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  assert.equal(f.calls.length,3);
  f.setAllowed(false);f.events['mantto:permissions-updated']();await f.tick();assert.equal(f.calls.length,3);
});
test('filtros durante la carga inicial no disparan solicitudes adicionales',async()=>{
  const f=fixture({deferred:true});f.window.ManttoCobranzaCorDashboard.init();
  assert.equal(f.node('.ccor-ds-status').dataset.loading,'true');
  await f.select('moneda','USD');await f.select('moneda','EUR');assert.equal(f.calls.length,1);
  f.resolve();await f.tick();assert.deepEqual(f.visible(),['EUR']);assert.equal(f.node('.ccor-ds-status').dataset.loading,'false');
});
