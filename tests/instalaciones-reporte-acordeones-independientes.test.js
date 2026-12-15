'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('modules/instalaciones-reporte/instalaciones-reporte_cor.js');
const hook='  window.ManttoInstalacionesReporte_cor = Object.freeze({';
assert.ok(source.includes(hook));
function fixture(){
  const controls=new Map(),cards=new Map(),sections=new Map();
  function element(){
    const classes=new Set(),attrs={},events={};let html='',writes=0;
    return {value:'',hidden:true,scrolls:0,classes,attrs,events,get innerHTML(){return html;},set innerHTML(value){html=value;writes++;},get writes(){return writes;},
      classList:{toggle:(key,on)=>on?classes.add(key):classes.delete(key)},setAttribute:(key,val)=>{attrs[key]=val;},
      addEventListener:(name,fn)=>{events[name]=fn;},scrollIntoView(){this.scrolls++;}};
  }
  const ids=['ir-cor-sections','ir-cor-stages','ir-cor-estatus','ir-cor-supervisor','ir-cor-asesor','ir-cor-year','ir-cor-clear','ir-cor-refresh','ir-cor-pdf'];
  for(const id of ids)controls.set(id,element());
  const stages=['03-PM','04-M','05-PA','06-A','07-PE','01-SUS','02-OC','08-T'];
  for(const code of stages){
    const section=element(),body=element(),toggle=element();
    section.body=body;section.toggle=toggle;section.querySelector=selector=>selector==='[data-ir-toggle]'?toggle:body;
    sections.set(code,section);cards.set(code,element());
  }
  for(const [id,map] of [['ir-cor-stages',cards],['ir-cor-sections',sections]])controls.get(id).querySelector=selector=>map.get(selector.match(/="([^"]+)"/)?.[1])||null;
  const document={getElementById:id=>controls.get(id)||null},window={};
  new Function('window','document',source.replace(hook,
    '  window.__B01={state,syncResponse_cor,renderStages_cor,renderSections_cor,openStage_cor,toggleStage_cor,movePage_cor,bind_cor,updateStageAccordion_cor};\n'+hook))(window,document);
  const a=window.__B01;
  a.syncResponse_cor({data:[],summary:{por_estatus:[{codigo:'04-M',total:3}]}});
  a.state.loaded=true;
  for(const code of a.state.openStatuses){const s=sections.get(code);s.body.hidden=false;s.body.innerHTML='initial';}
  return {a,controls,cards,sections};
}
test('B01: apertura inicial conserva la primera etapa con datos; permite varias abiertas y cerrar todas',()=>{
  const {a,sections,cards}=fixture();
  assert.deepEqual([...a.state.openStatuses],['04-M']);
  a.toggleStage_cor('06-A');
  assert.deepEqual([...a.state.openStatuses],['04-M','06-A']);
  assert.equal(sections.get('06-A').body.hidden,false);
  assert.equal(cards.get('06-A').attrs['aria-expanded'],'true');
  assert.equal(sections.get('06-A').toggle.attrs['aria-expanded'],'true');
  assert.equal(sections.get('04-M').body.innerHTML,'initial');
  a.toggleStage_cor('04-M');a.toggleStage_cor('06-A');
  assert.equal(a.state.openStatuses.size,0);
  assert.equal(sections.get('04-M').body.hidden,true);
  assert.equal(sections.get('06-A').body.innerHTML,'');
  assert.equal(sections.get('06-A').toggle.attrs['aria-expanded'],'false');
});
test('B01: actualizar datos o aplicar filtros ajenos no vuelve a abrir etapas cerradas',()=>{
  const {a,controls}=fixture();
  a.toggleStage_cor('04-M');
  controls.get('ir-cor-estatus').value='04-M';
  a.syncResponse_cor({data:[],summary:{por_estatus:[{codigo:'04-M',total:99}]}});
  a.renderSections_cor();
  assert.equal(a.state.openStatuses.size,0);
  assert.match(controls.get('ir-cor-sections').innerHTML,/aria-expanded="false"/);
  assert.doesNotMatch(controls.get('ir-cor-sections').innerHTML,/data-ir-accordion="06-A"/);
  controls.get('ir-cor-estatus').value='';
  a.renderSections_cor();a.renderStages_cor();
  assert.equal((controls.get('ir-cor-sections').innerHTML.match(/aria-expanded="false"/g)||[]).length,8);
  assert.equal((controls.get('ir-cor-stages').innerHTML.match(/aria-expanded="false"/g)||[]).length,8);
});
test('B01: tarjeta de resumen abre y desplaza sin cerrar otras etapas ni regenerar una tabla abierta',()=>{
  const {a,sections}=fixture();
  a.openStage_cor('08-T',true);
  const s=sections.get('08-T'),writes=s.body.writes;
  a.openStage_cor('08-T',true);
  assert.equal(s.scrolls,2);
  assert.equal(s.body.writes,writes);
  assert.equal(sections.get('04-M').body.innerHTML,'initial');
  assert.deepEqual([...a.state.openStatuses],['04-M','08-T']);
  a.toggleStage_cor('INVALID');
  assert.equal(a.state.openStatuses.size,2);
});
test('B01: paginacion y modo completo se actualizan localmente y conservan las otras tablas',()=>{
  const {a,sections,controls}=fixture();
  a.state.rows=Array.from({length:65},()=>({estatus:'08-T'}));
  a.openStage_cor('08-T',false);
  a.movePage_cor('08-T',1);
  assert.equal(a.state.pageByStatus['08-T'],2);
  assert.match(sections.get('08-T').body.innerHTML,/2 \/ 3/);
  assert.equal(sections.get('04-M').body.innerHTML,'initial');
  a.bind_cor();
  const click=controls.get('ir-cor-sections').events.click;
  click({target:{closest:s=>s==='[data-ir-table-mode]'?{dataset:{irTableStatus:'08-T',irTableMode:'full'}}:null}});
  assert.equal(a.state.tableModeByStatus['08-T'],'full');
  assert.match(sections.get('08-T').body.innerHTML,/Mostrando 65 de 65/);
  assert.equal(sections.get('04-M').body.innerHTML,'initial');
  click({target:{closest:s=>s==='[data-ir-toggle]'?{dataset:{irToggle:'08-T'}}:null}});
  assert.equal(a.state.openStatuses.has('08-T'),false);
  click({target:{closest:s=>s==='[data-ir-toggle]'?{dataset:{irToggle:'08-T'}}:null}});
  assert.equal(a.state.openStatuses.has('08-T'),true);
  assert.match(sections.get('08-T').body.innerHTML,/Mostrando 65 de 65/);
});
test('B01: recursos de frontend versionados; sin estado exclusivo ni consultas durante el toggle',()=>{
  assert.doesNotMatch(source,/\bstate\.openStatus\b/);
  const begin=source.indexOf('  function updateStageAccordion_cor('),end=source.indexOf('  function navigateProject_cor(',begin);
  assert.ok(begin>=0&&end>begin);
  assert.doesNotMatch(source.slice(begin,end),/fetchJson_cor|refresh_cor|renderSections_cor\(/);
  assert.match(read('core/module-loader.js'),/instalaciones-reporte_cor\.js\?v=20261215-acordeones-independientes-v001/);
  // El loader es global: otros módulos pueden actualizar su revisión sin cambiar este reporte.
  assert.match(read('index.html'),/<script\b[^>]*\bsrc=["']\.\/core\/module-loader\.js\?v=[^"'\s]+["']/);
});
