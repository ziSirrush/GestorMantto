'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'..','modules/cobranza-cor/cobranza-cor-dashboard.js'),'utf8');
const currencies=['MXN','USD','EUR'];
function block(moneda,total){
  return {moneda,fecha_corte:'2026-12-03',kpis:{total,corriente:0,vencido:total,sin_fecha:0},
    calidad:{hitos_sin_fecha:0,sin_moneda:0,sin_importe:0,proyectos_con_saldo:1},
    anejamiento:[{rango:'1-30',importe:total}],
    top_deudores:[{cliente:'Cliente '+moneda,ppns:'P1',proyecto:'Proyecto',hito:'Anticipo',importe:total}],
    top_hitos:[{hito:'Anticipo',importe:total}]};
}
function fixture(){
  const elements=new Map(),listeners={},calls=[];
  const node=selector=>{
    if(!elements.has(selector))elements.set(selector,{value:'',innerHTML:'',textContent:'',addEventListener:(kind,fn)=>{listeners[kind]=fn;}});
    return elements.get(selector);
  };
  const root={innerHTML:'',querySelector:node};
  const response=(moneda)=>{
    const blocks=currencies.map((c,i)=>block(c,100*(i+1)));
    const common={ok:true,monedas:currencies,catalogos:{cliente:['Cliente'],proyectos:[],supervisor:[],asesor:[]},proyectos_consultados:1,fecha_corte:'2026-12-03'};
    return moneda==='TODAS'?{...common,moneda,calidad:{sin_moneda:2,proyectos_con_saldo:1},desglose_monedas:blocks}:{...common,...blocks.find(b=>b.moneda===moneda)};
  };
  const document={getElementById:()=>root,addEventListener(){}};
  const window={ManttoRouter:{getCurrent:()=>({route:'cobranza-dashboard'})},ManttoPermissions:{canNavigate:()=>true},
    ManttoAuth:{getActorUser:()=>({id_SB:7}),getUser:()=>({id_SB:7})},
    ManttoHttp:{get:async url=>{calls.push(url);return response(new URL(url,'https://example.invalid').searchParams.get('moneda'));}}};
  vm.runInNewContext(code,{window,document,Intl,URLSearchParams});
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  return {window,node,listeners,calls,tick,select:async value=>{listeners.change({target:{dataset:{dsFilter:'moneda'},value}});await tick();}};
}
test('selector Todas renderiza las cuatro tarjetas, graficas y rankings de cada moneda',async()=>{
  const f=fixture();assert.equal(f.window.ManttoCobranzaCorDashboard.init(),true);await f.tick();
  assert.match(f.node('#ccor-ds-moneda').innerHTML,/<option value="TODAS">Todas<\/option>/);
  assert.equal(f.node('#ccor-ds-moneda').value,'MXN');
  assert.equal((f.node('.ccor-ds-body').innerHTML.match(/class="ccor-ec-card ccor-ds-kpi /g)||[]).length,4);
  await f.select('TODAS');
  const html=f.node('.ccor-ds-body').innerHTML;
  assert.equal(f.calls.length,2);
  assert.match(f.calls[1],/moneda=TODAS/);
  assert.equal((html.match(/class="ccor-ec-card ccor-ds-kpi /g)||[]).length,12);
  assert.equal((html.match(/Composición de deuda/g)||[]).length,6);
  assert.equal((html.match(/Añejamiento de deuda vencida/g)||[]).length,3);
  assert.equal((html.match(/Top 10 deudores por hito/g)||[]).length,3);
  assert.equal((html.match(/Top 10 hitos con mayor deuda/g)||[]).length,3);
  for(const c of currencies)assert.match(html,new RegExp('Saldos '+c));
  assert.equal((html.match(/registros sin moneda identificada/g)||[]).length,1);
  assert.match(f.node('.ccor-ds-status').textContent,/1 con saldo en alguna moneda/);
  await f.select('USD');
  assert.equal((f.node('.ccor-ds-body').innerHTML.match(/class="ccor-ec-card ccor-ds-kpi /g)||[]).length,4);
  assert.match(f.node('.ccor-ds-body').innerHTML,/Saldos USD/);
  assert.equal(f.calls.length,3);
});
test('Limpiar filtros elimina tambien la restriccion de moneda',async()=>{
  const f=fixture();f.window.ManttoCobranzaCorDashboard.init();await f.tick();
  f.listeners.click({target:{closest:()=>({hasAttribute:key=>key==='data-ds-reset'})}});await f.tick();
  assert.equal(f.node('#ccor-ds-moneda').value,'TODAS');
  assert.match(f.calls.at(-1),/moneda=TODAS/);
});
