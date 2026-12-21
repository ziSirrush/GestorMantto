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
test('C01: mejora progresiva no opera sin popover nativo ni altera formularios o hace consultas',()=>{
  assert.equal(search.install({},{}),null);
  const src=read('modules/shared/select-search_gnral.js');
  assert.doesNotMatch(src,/\bfetch\s*\(|localStorage|sessionStorage|innerHTML|replaceWith\(/);
  assert.match(src,/button\.type='button'/);
  assert.doesNotMatch(src,/insertAdjacentElement|mg-select-search-trigger|showModal\(/);
  assert.match(src,/showPopover\(/);
  assert.match(src,/node\.append\(search,results,status\)/);
  assert.match(src,/getUser\?\.\(\).*isViewingAs/);
  assert.match(src,/new win\.MutationObserver/);
  assert.match(src,/doc\.addEventListener\('mantto:logout',detach\)/);
  const index=read('index.html');
  assert.match(index,/modules\/shared\/select-search_gnral\.js\?v=20261221-c01-lista-v003/);
  assert.match(index,/modules\/shared\/select-search_gnral\.css\?v=20261221-c01-lista-v002/);
});

// DOM mínimo de prueba: los eventos disparan los listeners REALES del motor.
// La posición y el render de capa superior se validan aparte en navegador.
function browserFixture(){
  let doc,win,permitted=true,route='instalaciones-administracion',frame=0,queued=new Map();
  class Node {
    constructor(tag='div'){
      this.tagName=tag.toUpperCase();this.nodeType=1;this.children=[];this.listeners=new Map();
      this.attributes=new Map();this.style={};this.className='';this.value='';this.selectedIndex=0;
      this.scrollTop=0;this.clientHeight=200;this.scrollHeight=1200;
      this.classList={contains:c=>this.className.split(' ').includes(c),add:c=>{this.className+=' '+c;},
        toggle:(c,on)=>{const a=this.className.split(' ').filter(x=>x&&x!==c);if(on)a.push(c);this.className=a.join(' ');}};
    }
    get isConnected(){return doc.contains(this);}
    get options(){return this.children.filter(c=>c.tagName==='OPTION');}
    getClientRects(){return this.hidden?[]:[this.getBoundingClientRect()];}
    getBoundingClientRect(){return {top:120,bottom:160,left:100,right:350,width:250};}
    setAttribute(k,v){this.attributes.set(k,String(v));}
    getAttribute(k){return this.attributes.get(k)??null;}
    removeAttribute(k){this.attributes.delete(k);}
    closest(){return null;}
    matches(q){return q===':popover-open'?!!this.open:false;}
    appendChild(n){if(n.isFragment){this.append(...n.children);return n;}n.parent=this;this.children.push(n);return n;}
    append(...nodes){nodes.forEach(n=>this.appendChild(n));}
    remove(){if(this.parent){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}}
    replaceChildren(...nodes){this.children.forEach(n=>n.parent=null);this.children=[];this.append(...nodes);}
    contains(n){return this===n||this.children.some(c=>c.contains(n));}
    querySelectorAll(q){return this.children.flatMap(c=>[...(q==='select'&&c.tagName==='SELECT'?[c]:[]),...c.querySelectorAll(q)]);}
    addEventListener(type,fn){const list=this.listeners.get(type)||[];list.push(fn);this.listeners.set(type,list);}
    removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)||[]).filter(f=>f!==fn));}
    dispatchEvent(e){return emit(this,e.type,e);}
    showPopover(){this.open=true;}hidePopover(){this.open=false;}
    scrollIntoView(){}
    focus(){
      const before=doc.activeElement;
      if(before===this)return;
      if(before){emit(before,'blur',{relatedTarget:this});emit(before,'focusout',{relatedTarget:this});}
      doc.activeElement=this;emit(this,'focusin');
    }
  }
  doc=new Node('document');doc.createElement=t=>new Node(t);
  doc.createDocumentFragment=()=>Object.assign(new Node(),{isFragment:true});
  const view=new Node();view.className='view active';doc.append(view);
  doc.querySelector=(q)=>q==='.view.active'?view:null;
  function emit(target,type,props={}){
    const evt={type,target,button:0,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},
      stopImmediatePropagation(){this.stopped=true;},...props};
    for(const fn of doc.listeners.get(type)||[]){fn(evt);if(evt.stopped)return evt;}
    if(target!==doc)for(const fn of target.listeners.get(type)||[]){fn(evt);if(evt.stopped)break;}
    return evt;
  }
  win={HTMLElement:Node,MutationObserver:class{constructor(fn){this.fn=fn;}observe(){}disconnect(){}},
    ManttoRouter:{getCurrent:()=>({route})},ManttoAuth:{getUser:()=>permitted?{}:null,isViewingAs:()=>false},
    getComputedStyle:()=>({display:'block',visibility:'visible'}),innerWidth:1000,innerHeight:800,
    addEventListener(){},Event:FakeEvent,requestAnimationFrame(fn){queued.set(++frame,fn);return frame;},cancelAnimationFrame(id){queued.delete(id);}};
  function flush(){for(const [id,fn] of [...queued]){queued.delete(id);fn();}}
  const s=new Node('select');s.size=0;
  for(let i=0;i<120;i++){const opt=new Node('option');opt.label=i===119?'Fabricación final':'Opción '+i;opt.value=String(i);s.append(opt);}
  view.append(s);
  const api=search.install(win,doc);flush();
  function popup(){return view.children.find(n=>n.className==='mg-select-search-popup');}
  return {s,view,doc,emit,popup,api,flush,setRoute:v=>route=v,setPermitted:v=>permitted=v};
}
test('C01 v2: abre lista desde el propio select, lupa interna, conserva eventos y catálogo',()=>{
  const f=browserFixture(),{s,view,emit,popup,doc}=f;
  assert.deepEqual(view.children,[s]); // Sin botón ni wrapper externo.
  let changes=0;let inputs=0;s.addEventListener('input',()=>inputs++);s.addEventListener('change',()=>changes++);
  s.focus();let blur=0;s.addEventListener('focusout',()=>blur++);
  assert.equal(emit(s,'pointerdown').defaultPrevented,true);
  const p=popup();assert.equal(p.open,true);
  const [searchField,list]=p.children,input=searchField.children[0];
  assert.equal(doc.activeElement,input);
  assert.equal(blur,0,'abrir no cierra el editor por focusout');
  assert.equal(list.children.length,50);
  assert.equal(p.style.left,'100px');
  input.value='fabricacion final';emit(input,'input');
  assert.equal(list.children.length,1);
  assert.equal(list.children[0].textContent,'Fabricación final');
  emit(input,'keydown',{key:'Enter'});
  assert.equal(s.selectedIndex,119);assert.equal(inputs,1);assert.equal(changes,1);
  assert.equal(popup(),undefined);assert.equal(s.options.length,120);assert.equal(doc.activeElement,s);
});
test('C01 v2: scroll permite buscar todos, escape/afuera/sesión cierran sin modificar',()=>{
  const f=browserFixture(),{s,emit,popup,doc,view}=f;
  emit(s,'keydown',{key:'ArrowDown'});
  let p=popup(),list=p.children[1],input=p.children[0].children[0];
  list.scrollTop=1100;emit(list,'scroll');
  assert.equal(list.children.length,100);
  list.scrollTop=1100;emit(list,'scroll');
  assert.equal(list.children.length,120);
  emit(input,'keydown',{key:'Escape'});assert.equal(popup(),undefined);assert.equal(s.selectedIndex,0);
  emit(s,'pointerdown');emit(view,'pointerdown');assert.equal(popup(),undefined);
  emit(s,'pointerdown');f.setPermitted(false);emit(doc,'mantto:logout');
  assert.equal(popup(),undefined);assert.equal(s.selectedIndex,0);
  assert.equal(emit(s,'pointerdown').defaultPrevented,undefined);
});
test('C01 v2: permisos revocados y opciones sustituidas impiden una selección obsoleta',()=>{
  const f=browserFixture(),{s,emit,popup,doc}=f;
  emit(s,'pointerdown');
  const selected=popup().children[1].children[1];s.children[1].remove();
  emit(selected,'click');assert.equal(s.selectedIndex,0);assert.ok(popup());
  f.setPermitted(false);emit(doc,'mantto:permissions-updated');
  assert.equal(popup(),undefined);
  assert.equal(emit(s,'pointerdown').defaultPrevented,undefined);
});

test('C01 v3: volver a pulsar el select cierra la lista sin reabrir con click',()=>{
  const {s,emit,popup}=browserFixture();
  emit(s,'pointerdown');emit(s,'click',{detail:1});assert.ok(popup());
  emit(s,'pointerdown');emit(s,'click',{detail:1});assert.equal(popup(),undefined);
  emit(s,'pointerdown');assert.ok(popup());
});
