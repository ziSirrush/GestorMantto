'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const search=require('../modules/shared/select-search_gnral.js');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
function option(value,label,extra={}){
  return {value,label,textContent:label,disabled:false,hidden:false,getAttribute:()=>null,closest:()=>null,...extra};
}
function select(options,extra={}){
  const events=[];
  return {tagName:'SELECT',options,selectedIndex:0,disabled:false,multiple:false,size:0,hidden:false,events,
    getAttribute:()=>null,closest:()=>null,matches:()=>false,dispatchEvent:event=>events.push([event.type,event.bubbles]),...extra};
}
class FakeEvent{constructor(type,opts){this.type=type;this.bubbles=opts.bubbles;}}
test('C01: busca por etiqueta, codigo, varias palabras y acentos sin modificar opciones',()=>{
  const rows=[option('A','Árbol México'),option('PP-123','Proyecto Reforma'),option('B','Querétaro')],s=select(rows);
  assert.deepEqual(search.matches(s,'mexico arbol').items,[rows[0]]);
  assert.deepEqual(search.matches(s,'pp-123').items,[rows[1]]);
  assert.deepEqual(search.matches(s,'queretaro').items,[rows[2]]);
  assert.equal(search.matches(s,'ausente').total,0);
  assert.deepEqual(s.options,rows);
  assert.equal(s.selectedIndex,0);
  assert.deepEqual(s.events,[]);
});
test('C01: catalogos extensos se filtran completos sin renderizar mas de 50 resultados',()=>{
  const rows=Array.from({length:1000},(_,i)=>option(String(i),'Proyecto '+i)),s=select(rows);
  assert.equal(search.matches(s,'').total,1000);
  assert.equal(search.matches(s,'').items.length,50);
  assert.deepEqual(search.matches(s,'Proyecto 999').items,[rows[999]]);
  assert.equal(search.matches(s,'',0).total,1000);
  assert.equal(search.matches(s,'',0).items.length,0);
});
test('C01: conserva seleccion nativa y emite input/change una vez; protege duplicados y reemplazos',()=>{
  const a=option('X','Primero'),b=option('X','Segundo'),s=select([a,b]);
  assert.equal(search.choose(s,b,FakeEvent),true);
  assert.equal(s.selectedIndex,1);
  assert.deepEqual(s.events,[['input',true],['change',true]]);
  assert.equal(search.choose(s,b,FakeEvent),true);
  assert.equal(s.events.length,2);
  s.options=[a];
  assert.equal(search.choose(s,b,FakeEvent),false);
  assert.equal(s.events.length,2);
});
test('C01: respeta disabled, optgroup deshabilitado, oculto, readonly y multiselect',()=>{
  const a=option('1','A'),disabled=option('2','B',{disabled:true}),hidden=option('3','C',{hidden:true}),
    group=option('4','D',{closest:()=>({disabled:true})}),s=select([a,disabled,hidden,group]);
  assert.deepEqual(search.matches(s,'').items,[a]);
  for(const bad of [disabled,hidden,group])assert.equal(search.choose(s,bad,FakeEvent),false);
  for(const flags of [{disabled:true},{multiple:true},{size:4},{matches:()=>true},{closest:()=>({})},{hidden:true}]){
    const control=select([a,option('5','E')],flags);
    assert.equal(search.choose(control,control.options[1],FakeEvent),false);
    assert.deepEqual(control.events,[]);
  }
});
test('C01: las vistas United/Nevera y las mixtas quedan fuera; activos Corellian y transversales habilitados',()=>{
  for(const route of ['instalaciones-reporte','instalaciones-administracion','ventas-cotizaciones-nueva','logistica-produccion','cobranza-dashboard','cobranza-estados-cuenta','usuarios','panel-control','soporte-solicitudes'])assert.equal(search.routeAllowed(route),true,route);
  for(const route of ['resumen','criticos','operativo','callcenter','portafolio','proyectos','movimientos','cobranza-uni-dashboard','cobranza-uni-administracion','ventas-fotos-mapa','detalle','experimental-ns-resumen-dia','operacion-portal-resumen-dia'])assert.equal(search.routeAllowed(route),false,route);
});
test('C01: mejora progresiva no opera sin dialog nativo ni altera formularios o hace consultas',()=>{
  assert.equal(search.install({},{}),null);
  const src=read('modules/shared/select-search_gnral.js');
  assert.doesNotMatch(src,/\bfetch\s*\(|localStorage|sessionStorage|innerHTML|replaceWith\(/);
  assert.match(src,/button\.type='button'/);
  assert.match(src,/insertAdjacentElement\('afterend',button\)/);
  assert.match(src,/getUser\?\.\(\).*isViewingAs/);
  assert.match(src,/new win\.MutationObserver/);
  assert.match(src,/doc\.addEventListener\('mantto:logout',detach\)/);
  const index=read('index.html');
  assert.match(index,/modules\/shared\/select-search_gnral\.js\?v=20261215-c01-v001/);
  assert.match(index,/modules\/shared\/select-search_gnral\.css\?v=20261215-c01-v001/);
});
