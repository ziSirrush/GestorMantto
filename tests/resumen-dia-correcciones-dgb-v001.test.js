'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Module=require('node:module');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const backend='backend/src/modules/experimental-resumen-dia/experimental-resumen-dia.service.js';
const frontend='modules/resumen-dia/resumen-dia.js';
const catalog=[
 {estado:'CDMX',zona:'Z1',supervisor:'SUP A'},
 {estado:'CDMX',zona:'Z2',supervisor:'SUP B'},
 {estado:'PUEBLA',zona:'Z3',supervisor:'SUP C'},
 {estado:'JALISCO',zona:'Z4',supervisor:'SUP D'}];
const day=[{...catalog[0],estado_ticket:'Abierto',responsabilidad:null,causa_falla:null},
 {...catalog[1],estado_ticket:'Cerrado',responsabilidad:'CLIENTE'},
 {...catalog[2],estado_ticket:'En curso',responsabilidad:'BLT'}];
test('Disponibilidad contextual conserva el catálogo, ignora su propia selección y no pierde reportes abiertos',()=>{
 const old=Module._load;
 const target=path.join(root,backend);
 delete require.cache[require.resolve(target)];
 Module._load=function(name){
   if(name.includes('experimental-resumen-dia.repository')||name.includes('information-record-scope-gnral.service'))return {};
   return old.apply(this,arguments);
 };
 let service;try{service=require(target);}finally{Module._load=old;}
 const f=service._test.filterOptions_exp;
 const general=f(catalog,day,[],{});
 assert.deepEqual(general.disponibilidad_contextual.supervisores,['SUP A','SUP B','SUP C']);
 assert.deepEqual(general.supervisores,['SUP A','SUP B','SUP C','SUP D']);
 const selected=f(catalog,day,[],{estado:'cdmx',zona:'Z1',supervisor:''});
 assert.deepEqual(selected.disponibilidad_contextual.supervisores,['SUP A']);
 assert.deepEqual(selected.disponibilidad_contextual.zonas,['Z1','Z2']);
 assert.deepEqual(selected.disponibilidad_contextual.estados,['CDMX']);
 assert.deepEqual(selected.disponibilidad.zonas,['Z1','Z2','Z3']);
 const zero=f(catalog,[],day,{});
 assert.deepEqual(zero.disponibilidad_contextual,{estados:[],zonas:[],supervisores:[]});
 delete require.cache[require.resolve(target)];
});
test('DGB: listas y disponibilidad offline reproducen la selección contextual y la autorización existente',()=>{
 const elements={};
 for(const key of ['estado','zona','supervisor'])elements['rd-filter-'+key]={options:[],value:'',disabled:true,replaceChildren(){this.options=[];},appendChild(option){this.options.push(option);}};
 const window={ManttoPermissions:{state:()=>({efectivo:true})},ManttoOfflineResumenDia:{routeAllowed:()=>true}};
 const document={addEventListener(){},getElementById:id=>elements[id]||null,createElement:tag=>{assert.equal(tag,'option');return {};}};
 const marker='  window.ManttoResumenDia = ';
 const source=read(frontend);
 vm.runInNewContext(source.replace(marker,'  window.testRd={renderFiltersRd,offlineCatalogRd,setState(rows,pf,selected,ready=true,offline=false){allTickets=rows;portafolioItems=pf;filtersRd=selected;dataReady=ready;offlineMode=offline;filterCatalog=offlineCatalogRd(rows);}};\n'+marker),{window,document,console});
 const f=window.testRd;
 const rows=day.map(r=>({edo:r.estado,zon:r.zona,sup:r.supervisor}));
 const pf=catalog.map(r=>({estado:r.estado,zon:r.zona,supervisor:r.supervisor,estadoRegistro:1}));
 const selection={estado:'CDMX',zona:'Z1',supervisor:''};
 f.setState(rows,pf,selection,true,true);
 f.renderFiltersRd();
 const zones=elements['rd-filter-zona'],sup=elements['rd-filter-supervisor'];
 assert.equal(zones.value,'Z1');
 assert.equal(zones.options.find(o=>o.value==='Z2').disabled,false);
 assert.equal(zones.options.find(o=>o.value==='Z3').disabled,true);
 assert.equal(sup.options.find(o=>o.value==='SUP A').disabled,false);
 assert.equal(sup.options.find(o=>o.value==='SUP B').disabled,true);
 assert.equal(sup.options.find(o=>o.value==='SUP D').disabled,true);
 assert.equal(sup.options[0].disabled,false);
 window.ManttoOfflineResumenDia.routeAllowed=()=>false;
 f.renderFiltersRd();
 assert.equal(sup.disabled,true);
 const html=read('index.html');
 for(const key of ['estado','zona','supervisor'])assert.match(html,new RegExp('<select id="rd-filter-'+key+'" class="rd-ex-select" disabled>'));
 assert.match(source,/group\.hidden=!Array\.from\(group\.querySelectorAll/);
 assert.match(source,/data\.disponibilidad_contextual/);
 assert.match(source,/!option\|\|option\.disabled/);
});
