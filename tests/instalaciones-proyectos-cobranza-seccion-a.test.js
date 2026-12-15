'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../core/details.js'),'utf8');
const begin=source.indexOf('  let projectCobranzaEpoch=0;');
const end=source.indexOf('  // No conservar informacion financiera',begin);
assert.ok(begin>=0&&end>begin);
const make=(deps={})=>new Function('window','document','currentDetailMatches','fetchJson','esc','fmtDate','valueOf',source.slice(begin,end)+
  '\nreturn {projectCobranzaData,projectCobranzaId,projectCobranzaPanel,projectCobranzaIndicator,initProjectCobranza,clearProjectCobranza};')(
    deps.window||{},deps.document||{},deps.matches||(()=>true),deps.fetch||(()=>{throw Error('unexpected fetch');}),
    v=>String(v??'—').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),v=>String(v??'—'),
    (r,fields)=>fields.map(f=>r[f]).find(v=>v!=null)||''
  );
const detail=rows=>({ok:true,domain:'CORELLIAN',seccion_d:true,proyecto:{ppns:'P100'},estado_cuenta:rows,resumen:{monedas:[{moneda:'MXN',total:1000,cobrado:900,pendiente:100}]}});
const row=(more={})=>({id_fuente_cor:1,condicion:'Anticipo',moneda:'MXN',seccion_d:true,adeudo_contabilizado:0,estado_deuda:'SIN ADEUDO',...more});
test('A01: verde sin adeudo, amarillo corriente, rojo vencido, neutral si no se puede verificar',()=>{
  const {projectCobranzaData:data}=make();
  assert.equal(data(detail([row()]),'P100').state,'green');
  assert.equal(data(detail([row({adeudo_contabilizado:100,estado_deuda:'CORRIENTE'})]),'P100').state,'yellow');
  assert.equal(data(detail([row({adeudo_contabilizado:100,estado_deuda:'VENCIDO'})]),'P100').state,'red');
  assert.equal(data(detail([row({adeudo_contabilizado:100,estado_deuda:'SIN FECHA'})]),'P100').state,'unknown');
  assert.equal(data(detail([row({adeudo_contabilizado:null,estado_deuda:'SIN IMPORTE'})]),'P100').state,'unknown');
  assert.equal(data(detail([]),'P100').state,'unknown');
  assert.equal(data({...detail([row()]),seccion_d:false},'P100'),null);
  assert.equal(data(detail([row()]),'P101'),null);
  assert.equal(data({...detail([row()]),domain:'UNITED'},'P100'),null);
});
test('A02: utiliza saldo contabilizado de D, no duplica parcialidades, conserva moneda y escapa hitos',()=>{
  const {projectCobranzaData:data,projectCobranzaPanel:render}=make();
  const rows=[row({condicion:'Anticipo <x>',adeudo_contabilizado:0,pendiente_calculado:700,fondo_garantia_pendiente:50}),
    row({id_fuente_cor:2,id_hito_principal:1,es_parcial_integrado:true,condicion:'Parcial',adeudo_contabilizado:50,estado_deuda:'VENCIDO',fecha_deuda:'2026-12-01'}),
    row({id_fuente_cor:3,moneda:'USD',adeudo_contabilizado:20,estado_deuda:'CORRIENTE'}),
    row({id_fuente_cor:4,moneda:'EUR',adeudo_contabilizado:10,estado_deuda:'SIN FECHA'})];
  const result=data(detail(rows),'P100');
  assert.equal(result.state,'red');assert.equal(result.incomplete,true);
  assert.equal(result.debt.length,3);assert.equal(result.debt[0].hito,'Anticipo <x>');
  assert.equal(result.monedas.find(b=>b.moneda==='MXN').vencida,5000);
  assert.equal(result.monedas.find(b=>b.moneda==='USD').corriente,2000);
  assert.equal(result.monedas.find(b=>b.moneda==='EUR').sinFecha,1000);
  assert.match(render(result),/Anticipo &lt;x&gt;/);
  assert.doesNotMatch(render(result),/700\.00|Anticipo <x>/);
});
test('A: vincula solo PPNS exacto, nunca un nombre ambiguo',()=>{
  const {projectCobranzaId:id}=make();
  const rows=[{id_proyecto:'P100',proyecto:'Mismo'},{id_proyecto:'P101',proyecto:'Mismo'}];
  assert.equal(id(rows,'p100'),'P100');assert.equal(id(rows,'Mismo'),'');assert.equal(id(rows,'P102'),'');
});
function fixture({allowed=true}={}){
  let scope='actor:7',matches=true,can=allowed,resolveRequest;
  const calls=[],nav=[];
  const element=()=>{const listeners=[];return {innerHTML:'',listeners,querySelectorAll:()=>[{addEventListener:(_event,fn)=>listeners.push(fn)}]};};
  const indicator=element(),panel=element(),root={querySelector:s=>s.includes('indicator')?indicator:panel};
  const window={ManttoPermissions:{canNavigate:()=>can},ManttoHttp:{scopeKey:()=>scope,get:(p,options)=>{calls.push([p,options]);return new Promise(resolve=>{resolveRequest=resolve;});}},ManttoRouter:{go:(...args)=>nav.push(args)}};
  const helpers=make({window,document:{getElementById:()=>root},matches:()=>matches});
  return {helpers,root,indicator,panel,calls,nav,resolve:()=>resolveRequest(detail([row()])),setScope:v=>{scope=v;},setMatches:v=>{matches=v;},setAllowed:v=>{can=v;}};
}
test('A: consulta una vez con PPNS y permiso; semaforo y boton abren el mismo Estado de Cuenta',async()=>{
  const f=fixture(),promise=f.helpers.initProjectCobranza(f.root,'P100','P100');
  assert.deepEqual(f.calls,[['/api/cobranza-cor/estados-cuenta/P100',{force:true,cacheTtlMs:0}]]);
  f.resolve();await promise;
  assert.match(f.indicator.innerHTML,/is-green/);
  assert.match(f.panel.innerHTML,/Ver Estado de Cuenta/);
  f.indicator.listeners[0]();f.panel.listeners[0]();
  assert.deepEqual(f.nav,[['cobranza-estados-cuenta',{ppns:'P100'}],['cobranza-estados-cuenta',{ppns:'P100'}]]);
  f.setAllowed(false);f.indicator.listeners[0]();assert.equal(f.nav.length,2);
  f.helpers.clearProjectCobranza();assert.doesNotMatch(f.panel.innerHTML,/Ver Estado de Cuenta/);
});
test('A: sin permiso o PPNS no consulta; respuestas tardias no muestran informacion financiera',async()=>{
  const denied=fixture({allowed:false});
  await denied.helpers.initProjectCobranza(denied.root,'P100','P100');assert.equal(denied.calls.length,0);
  const unknown=fixture();
  await unknown.helpers.initProjectCobranza(unknown.root,'','Mismo');assert.equal(unknown.calls.length,0);
  for(const change of [f=>f.setScope('actor:8'),f=>f.setMatches(false),f=>f.helpers.clearProjectCobranza(),f=>f.setAllowed(false)]){
    const f=fixture(),p=f.helpers.initProjectCobranza(f.root,'P100','P100');
    change(f);f.resolve();await p;assert.doesNotMatch(f.indicator.innerHTML,/is-green/);assert.doesNotMatch(f.panel.innerHTML,/Ver Estado de Cuenta/);
  }
});
test('A03: datos, cobranza, logistica, operaciones; conserva plantilla United y PVO',()=>{
  assert.match(source,/overview\+cobranza\+logistica\+stageBars\+folderManager\+bitacoraObra/);
  assert.match(source,/const logistica='<section class="mg-cor-logistica" aria-label="Logística">/);
  assert.match(source,/initProjectPvoProduction\(detailRoot,pvoRecords\)/);
  assert.match(source,/coreHtml\+unitedHtml/);
  assert.match(source,/if\(options\.template==='cliente-unificado'\|\|options\.source==='instalaciones-concentrado-cliente'\)/);
  assert.match(fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),/core\/details\.js\?v=20261215-seccion-a-v001/);
});
