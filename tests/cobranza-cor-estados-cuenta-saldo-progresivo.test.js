'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ROOT = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

const service = read('backend/src/modules/cobranza-cor/cobranza-cor.service.js');
const frontend = read('modules/cobranza-cor/cobranza-cor-estados-cuenta.js');
const m = { exports: {} };
const api = new Function('module','require','process',service +
  '\nreturn {serializeFuenteEstadoCuenta_cor,rollupPartialHitos_cor,buildEstadoCuentaSummary_cor};'
)(m,()=>({}),{env:{}});
const number = value => value===null||value===undefined||value===''?null:
  Number.isFinite(Number(value))?Number(value):null;
const front = new Function('number_cor',
  frontend.slice(frontend.indexOf('  const DAY_MS_COR ='),frontend.indexOf('  function renderSummaryMini_cor'))+
  '\nreturn {applyFuenteRules_cor,buildFrontendSummary_cor};'
)(number);
function row(id,condition,total,paid,pct=null,currency='USD'){
  return {id_fuente_cor:id,condicion:condition,total,subtotal:total,iva:0,paid,porcentaje:pct,moneda:currency};
}
function result(rows){
  const detail=api.rollupPartialHitos_cor(rows.map(r=>api.serializeFuenteEstadoCuenta_cor(r,r.paid)));
  const backend=api.buildEstadoCuentaSummary_cor(detail).monedas;
  const ui=front.applyFuenteRules_cor({estado_cuenta:detail},new Date('2026-12-01T12:00:00Z'));
  const totals=front.buildFrontendSummary_cor(ui);
  for(const b of backend){
    const f=totals.find(r=>r.moneda===b.moneda);
    for(const k of ['total','subtotal','iva','cobrado','pendiente','porcentaje_cobrado_calculado']){
      assert.equal(f[k],b[k],b.moneda+' '+k);
    }
  }
  return {detail,ui,backend,totals};
}
test('ejemplo acordado: saldos 20,10,5; total 30, cobrado 25, por pagar 5',()=>{
  const {detail,backend}=result([
    row(1,'Hito 1',30,10,0.3),row(2,'Parcial Hito 1',30,10),row(3,'Parcial Hito 1 (2)',30,5)
  ]);
  assert.deepEqual(detail.map(r=>r.pendiente_calculado),[20,10,5]);
  assert.deepEqual(detail.map(r=>r.pendiente_contabilizado),[0,0,5]);
  assert.deepEqual(detail.map(r=>r.pago_contabilizado),[10,10,5]);
  assert.deepEqual(detail.slice(1).map(r=>r.es_parcial_integrado),[true,true]);
  assert.equal(detail[0].saldo_final_hito,5);
  assert.equal(detail[0].pago_consolidado_hito,25);
  assert.equal(detail[1].total,30,'conservar original para referencias de facturacion');
  assert.equal(backend[0].total,30);
  assert.equal(backend[0].cobrado,25);
  assert.equal(backend[0].pendiente,5);
});
test('duplicado contractual sin porcentaje no duplica subtotal, IVA ni total',()=>{
  const {detail,backend}=result([
    {...row(1,'Anticipo',116,90,0.5),subtotal:100,iva:16},
    {...row(2,'Parcial Anticipo 1',116,26),subtotal:100,iva:16}
  ]);
  assert.deepEqual(detail.map(r=>r.pendiente_calculado),[26,0]);
  assert.equal(backend[0].subtotal,100);
  assert.equal(backend[0].iva,16);
  assert.equal(backend[0].total,116);
  assert.equal(backend[0].cobrado,116);
  assert.equal(backend[0].pendiente,0);
  assert.equal(backend[0].porcentaje_cobrado_calculado,1);
});
test('parcial contractual independiente conserva base y saldo propios',()=>{
  const {detail,backend}=result([row(1,'Finiquito',30,10,0.3),row(2,'Parcial Finiquito 1',20,5,0.2)]);
  assert.equal(detail[1].es_parcial_integrado,undefined);
  assert.deepEqual(detail.map(r=>r.pendiente_calculado),[20,15]);
  assert.equal(backend[0].total,50);
  assert.equal(backend[0].pendiente,35);
});
test('otros hitos, acentos, DE y monedas se vinculan por nombre exacto',()=>{
  const {detail,backend}=result([
    row(1,'Término de fabricación',100,10,0.5,'USD'),
    row(2,'Parcial término de fabricación 1',0,20,null,'USD'),
    row(3,'Finiquito',200,30,0.5,'MXN'),
    row(4,'Parcial de finiquito 1',0,40,null,'MXN'),
    row(5,'Parcial Finiquito 2',50,5,null,'USD')
  ]);
  assert.deepEqual(detail.map(r=>r.pendiente_calculado),[90,70,170,130,45]);
  assert.equal(detail[1].id_hito_principal,1);
  assert.equal(detail[3].id_hito_principal,3);
  assert.equal(detail[4].es_parcial_integrado,undefined);
  assert.equal(backend.find(r=>r.moneda==='USD').pendiente,115);
  assert.equal(backend.find(r=>r.moneda==='MXN').pendiente,130);
});
test('dos principales homonimos no permiten una asociacion automatica ambigua',()=>{
  const {detail,backend}=result([
    row(1,'Anticipo',30,10,0.3),row(2,'Anticipo',30,5,0.3),row(3,'Parcial Anticipo 1',20,10)
  ]);
  assert.equal(detail[2].es_parcial_integrado,undefined);
  assert.equal(backend[0].total,80);
  assert.equal(backend[0].pendiente,55);
});
test('una reversion y un exceso mantienen el saldo progresivo sin negativos',()=>{
  const {detail,backend}=result([
    row(1,'Hito 1',30,10,0.3),row(2,'Parcial Hito 1',0,25),
    row(3,'Parcial Hito 1 (2)',0,-10)
  ]);
  assert.deepEqual(detail.map(r=>r.pendiente_calculado),[20,0,5]);
  assert.equal(backend[0].cobrado,25);
  assert.equal(backend[0].pendiente,5);
});
test('un principal sin parcial mantiene sus calculos originales',()=>{
  const {detail,backend}=result([row(1,'Hito 1',30,10,0.3)]);
  assert.equal(detail[0].pendiente_calculado,20);
  assert.equal(detail[0].pendiente_contabilizado,undefined);
  assert.equal(backend[0].pendiente,20);
});
test('la tabla oculta importes contractuales de los parciales y muestra el saldo progresivo',()=>{
  const {ui}=result([row(1,'Hito 1',30,10,0.3),row(2,'Parcial Hito 1',30,10)]);
  const code=frontend.slice(frontend.indexOf('  function renderPaymentValue_cor('),frontend.indexOf('  function renderTotalsRows_cor('));
  const render=new Function('number_cor','formatAmount_cor','formatPercent_cor','escapeHtml_cor','text_cor','isKnownForeign_cor','isMxn_cor','renderVencido_cor','formatDate_cor',
    code+'\nreturn renderMovementRows_cor;'
  )(number,v=>v==null?'—':Number(v).toFixed(2),v=>v==null?'—':v*100+'%',String,v=>v??'—',v=>v==='USD',v=>v==='MXN',()=> '—',String);
  const html=render(ui,'supply');
  const partial=html.split('<tr>')[2];
  assert.ok(partial.includes('Parcial Hito 1'));
  assert.doesNotMatch(partial,/>30\.00</);
  assert.doesNotMatch(partial,/Aplicado a Hito 1/);
  assert.match(partial,/10\.00/);
  assert.equal((partial.match(/10\.00/g)||[]).length,2,'pago directo y saldo progresivo');
});
