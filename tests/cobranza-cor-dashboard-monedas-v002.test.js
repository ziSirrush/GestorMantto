'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const projection=require('../modules/cobranza-cor/cobranza-cor-dashboard-proyeccion');
const code=fs.readFileSync(path.join(__dirname,'..','modules/cobranza-cor/cobranza-cor-dashboard.js'),'utf8');
const currencies=['MXN','USD','EUR'],displayCurrencies=['USD','EUR','MXN'];
function block(moneda,total){
  return {moneda,kpis:{total,corriente:0,vencido:total,sin_fecha:0},
    calidad:{hitos_sin_fecha:0,sin_importe:0,hitos_con_saldo:1},
    anejamiento:[{rango:'1-30',importe:total}],hitos:[{hito:'Anticipo',importe:total}]};
}
function fixture({deferred=false}={}){
  const elements=new Map(),listeners={},events={},calls=[],cuts=[];
  let projections=0,actor=7,allowed=true,route='cobranza-dashboard',resolveRequest;
  let now='2026-12-03T21:00:00Z',hidden=false,nextTimer=0;
  const timers=new Map();
  class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return new Date(now).getTime();}}
  const serverDay=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now)).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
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
    ok:true,moneda:'TODAS',version_snapshot:1,monedas:currencies,fecha_corte:serverDay(),proyectos_consultados:2,
    catalogos:{cliente:['Cliente A','Cliente B'],proyectos:[{ppns:'P1',proyecto:'A'},{ppns:'P2',proyecto:'B'}],supervisor:['AB','CD'],asesor:['EF','GH']},
    proyectos_resumen:[
      {ppns:'P1',proyecto:'A',cliente:'Cliente A',supervisor:'AB',asesor:'EF',sin_moneda:2,monedas:currencies.map((c,i)=>block(c,100*(i+1)))},
      {ppns:'P2',proyecto:'B',cliente:'Cliente B',supervisor:'CD',asesor:'GH',sin_moneda:0,monedas:currencies.map((c,i)=>block(c,10*(i+1)))}
    ]
  });
  const document={get hidden(){return hidden;},getElementById:()=>root,addEventListener:(name,fn)=>{events[name]=fn;}};
  const window={setTimeout:fn=>{const id=++nextTimer;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),addEventListener:(name,fn)=>{events[name]=fn;},ManttoRouter:{getCurrent:()=>({route})},ManttoPermissions:{canNavigate:()=>allowed},
    ManttoAuth:{getActorUser:()=>({id_SB:actor}),getUser:()=>({id_SB:actor})},
    ManttoCobranzaCorProyeccion:{...projection,project(...args){projections++;cuts.push(args[0].fecha_corte);return projection.project(...args);}},
    ManttoHttp:{get:async url=>{calls.push(url);const data=response();if(deferred)return new Promise(resolve=>{resolveRequest=()=>resolve(data);});return data;}}};
  vm.runInNewContext(code,{window,document,Intl,Date:Clock});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  return {window,node,listeners,events,calls,tick,projections:()=>projections,visible:()=>blocks.filter(b=>!b.hidden).map(b=>b.dataset.dsCurrency),
    select:async(k,value)=>{listeners.change({target:{dataset:{dsFilter:k},value}});await tick();},
    click:async key=>{listeners.click({target:{closest:()=>({hasAttribute:k=>k===key,dataset:{}})}});await tick();},
    changeIdentity:v=>{actor=v;},setRoute:v=>{route=v;},setAllowed:v=>{allowed=v;},resolve:()=>resolveRequest(),
    root,cuts,setNow:v=>{now=v;},setHidden:v=>{hidden=v;},timerCount:()=>timers.size,
    fireTimers:async()=>{const due=[...timers];for(const [id,fn] of due){if(timers.delete(id))fn();}await tick();}};
}
test('Todas por defecto: una consulta; cambiar moneda solo oculta bloques sin recalcular ni renderizar',async()=>{
  const f=fixture();assert.equal(f.window.ManttoCobranzaCorDashboard.init(),true);await f.tick();
  assert.equal(f.node('#ccor-ds-moneda').value,'TODAS');
  assert.match(f.node('#ccor-ds-moneda').innerHTML,/<option value="TODAS">Todas<\/option>/);
  assert.deepEqual(f.visible(),displayCurrencies);
  const html=f.node('.ccor-ds-body').innerHTML;
  assert.equal((html.match(/class="ccor-ec-card ccor-ds-kpi /g)||[]).length,16);
  assert.ok(html.indexOf('Resumen General')<html.indexOf('data-ds-currency="USD"'));
  assert.ok(html.indexOf('data-ds-currency="MXN"')<html.indexOf('aria-label="Aditivas"'));
  assert.equal((html.match(/Top 10 deudores por hito/g)||[]).length,3);
  assert.equal((html.match(/Top 10 hitos con mayor deuda/g)||[]).length,3);
  for(const c of ['MXN','EUR','USD','TODAS']){
    await f.select('moneda',c);assert.deepEqual(f.visible(),c==='TODAS'?displayCurrencies:[c]);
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
  await f.click('data-ds-reset');assert.deepEqual(f.visible(),displayCurrencies);assert.equal(f.node('#ccor-ds-moneda').value,'TODAS');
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

test('no muestra filtro ni fecha de corte, conserva el corte interno y descarta el campo anterior del historial',async()=>{
  const f=fixture();f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  assert.doesNotMatch(f.root.innerHTML,/ccor-ds-fecha|type="date"|Fecha de corte/);
  assert.doesNotMatch(f.node('.ccor-ds-body').innerHTML,/03\/12\/2026|2026-12-03|Corte /);
  assert.deepEqual(f.cuts,['2026-12-03']);
  f.events['mantto:navigation-restore']({detail:{route:'cobranza-dashboard',context:{controls:{'id:ccor-ds-fecha':{value:'2026-11-30'}}}}});
  await f.tick();assert.equal(f.calls.length,1);assert.deepEqual(f.cuts,['2026-12-03']);
});
test('cambio de dia CDMX renueva el resumen una vez, conservando filtros locales',async()=>{
  const f=fixture();f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  await f.select('moneda','EUR');await f.select('cliente','Cliente A');
  f.setNow('2026-12-04T05:59:59Z');await f.fireTimers();assert.equal(f.calls.length,1);
  f.setNow('2026-12-04T06:00:01Z');await f.fireTimers();assert.equal(f.calls.length,2);
  assert.equal(f.cuts.at(-1),'2026-12-04');
  assert.deepEqual(f.visible(),['EUR']);
  assert.match(f.node('.ccor-ds-status').textContent,/1 proyectos filtrados/);
  await f.fireTimers();await f.select('moneda','MXN');await f.select('asesor','EF');
  assert.equal(f.calls.length,2);assert.equal(f.timerCount(),1);
});
test('pestana oculta y ruta inactiva no consultan; se renueva al volver si cambio el dia',async()=>{
  const f=fixture();f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  f.setHidden(true);f.events.visibilitychange();assert.equal(f.timerCount(),0);
  f.setNow('2026-12-04T06:00:01Z');await f.fireTimers();assert.equal(f.calls.length,1);
  f.setHidden(false);f.events.visibilitychange();await f.tick();assert.equal(f.calls.length,2);
  f.setRoute('home');f.events['mantto:navigation']();assert.equal(f.timerCount(),0);
  f.setNow('2026-12-05T06:00:01Z');await f.fireTimers();assert.equal(f.calls.length,2);
  f.setRoute('cobranza-dashboard');f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  assert.equal(f.calls.length,3);assert.equal(f.cuts.at(-1),'2026-12-05');
  assert.equal(f.timerCount(),1);
});
test('lectura iniciada antes de medianoche renueva el corte solo si quedo anterior',async()=>{
  const f=fixture({deferred:true});f.window.ManttoCobranzaCorDashboard.init();
  assert.equal(f.node('.ccor-ds-status').dataset.loading,'true');assert.equal(f.calls.length,1);
  f.setNow('2026-12-04T06:00:01Z');await f.fireTimers();assert.equal(f.calls.length,1);
  f.resolve();await f.tick();assert.equal(f.calls.length,2);
  f.resolve();await f.tick();assert.equal(f.cuts.at(-1),'2026-12-04');
  await f.fireTimers();assert.equal(f.calls.length,2);
});

test('tipo de cambio calcula solo el resumen local sin consultas ni reproyecciones',async()=>{
  const f=fixture();f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  const original=f.node('.ccor-ds-body').innerHTML;
  f.listeners.change({target:{dataset:{dsFx:'USD'},value:'20'}});
  assert.match(f.node('#ccor-ds-general-values').innerHTML,/Captura ambos tipos/);
  f.listeners.input({target:{dataset:{dsFx:'EUR'},value:'22'}});
  const updated=f.node('#ccor-ds-general-values').innerHTML;
  assert.match(updated,/11,770\.00/);
  assert.equal(f.node('.ccor-ds-body').innerHTML,original);
  assert.equal(f.calls.length,1);assert.equal(f.projections(),1);
  f.listeners.input({target:{dataset:{dsFx:'USD'},value:'0'}});
  assert.match(f.node('#ccor-ds-general-values').innerHTML,/Captura ambos tipos/);
});
