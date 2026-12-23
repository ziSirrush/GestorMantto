(function(){
'use strict';
  // [Lumbre | 2026-10-29 | LUMBRE-MG | EVENTO_CERRADOS_COMPATIBLE_CSP_V001]

let proyectos = [];
let equiposPorProyecto = {};
let page = 1;
let filterSignature = '', total=0, metadata=null, scope='', requestSequence=0, searchTimer=null;

const PAGE_SIZE = 30;
const pages=window.ManttoInstalacionesProjectPages_cor.create((key,offset,includeMetadata,limit)=>{
  if(scope!==identity())throw new Error('El contexto de Instalaciones cambió.');
  const params=new URLSearchParams(key);params.set('offset',String(offset));params.set('limit',String(limit));
  if(includeMetadata)params.set('metadata','1');
  return getJson('/api/ins-fl/proyectos/paginados?'+params.toString());
},PAGE_SIZE);
const API = (window.MANTTO_API_BASE || 'http://localhost:3001').replace(/\/$/, '');
const esc = value => String(value == null ? '' : value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');
const headers = () => Object.assign(
  { Accept:'application/json' },
  window.ManttoAuth && window.ManttoAuth.authHeaders
    ? window.ManttoAuth.authHeaders()
    : {}
);

async function getJson(path){
  const response = await fetch(API + path, { headers:headers(), cache:'no-store' });
  const text = await response.text();
  let json;
  try{ json = text ? JSON.parse(text) : {}; }
  catch(_error){ throw new Error('El backend respondió contenido no JSON.'); }
  if(!response.ok || json.ok === false){
    throw new Error(json.message || json.error || ('Error HTTP ' + response.status));
  }
  return json;
}

function rowYear(row){
  const direct = String(row && row.anio_termino || '').match(/(?:19|20)\d{2}/);
  if(direct) return direct[0];
  const delivered = String(row && row.fecha_entrega_cliente || '').match(/(?:19|20)\d{2}/);
  return delivered ? delivered[0] : '';
}

function build(rows){
  const map = new Map();
  equiposPorProyecto = {};
  rows.forEach(row => {
    const id = String(row.id_proyecto || '').trim();
    if(!id) return;
    (equiposPorProyecto[id] || (equiposPorProyecto[id] = [])).push(row);
    if(!map.has(id)){
      map.set(id, {
        id,
        proyecto:row.proyecto || '',
        anio:'',
        ciudad:row.ciudad || '',
        estado:row.estado || '',
        asesor:row.vendedor || '',
        supervisor:row.supervisor_fl || '',
        cliente:row.cliente || '',
        equipos:0
      });
    }
    const project = map.get(id);
    const year = rowYear(row);
    if(year && (!project.anio || Number(year) > Number(project.anio))) project.anio = year;
    project.equipos += 1;
  });
  return [...map.values()];
}

function esCerrado(project){
  const equipment = equiposPorProyecto[project.id] || [];
  return equipment.length > 0 && equipment.every(row => String(row.estatus || '').trim() === '08-T');
}

function options(id, label, values){
  const element = document.getElementById(id);
  if(element){
    const selected=element.value;
    element.innerHTML = '<option value="">' + label + '</option>' +
      values.map(value => '<option value="' + esc(value) + '">' + esc(value) + '</option>').join('');
    if([...element.options].some(option=>option.value===selected))element.value=selected;
  }
}

function populate(){
  const list=metadata?.options||{};
  options('ic-estado','Todos los estados',list.estado||[]);
  options('ic-asesor','Todo asesor',list.asesor||[]);
  options('ic-supervisor','Todo supervisor',list.supervisor||[]);
  options('ic-anio','Todos los años',list.anio||[]);
}

function openProject(project){
  if(window.ManttoDetails && typeof window.ManttoDetails.openProyecto === 'function'){
    window.ManttoDetails.openProyecto(project.id || project.proyecto, {
      template:'cliente-unificado',
      source:'instalaciones-cerrados',
      projectName:project.proyecto,
      cliente:project.cliente || ''
    });
  }
}

function identity(){
  const auth=window.ManttoAuth;
  return window.ManttoHttp?.scopeKey?.()||JSON.stringify([auth?.getActorUser?.()?.id_SB,auth?.getUser?.()?.id_SB,auth?.getViewUser?.()?.id_SB]);
}
async function render(refreshMetadata=false){
  const currentScope=identity();
  if(currentScope!==scope){
    scope=currentScope;metadata=null;proyectos=[];total=0;page=1;filterSignature='';
    for(const id of ['ic-buscar','ic-estado','ic-asesor','ic-supervisor','ic-anio']){
      const el=document.getElementById(id);if(el)el.value='';
    }
    populate();
    const kpis=document.getElementById('ic-kpis');if(kpis)kpis.innerHTML='';
  }
  const params=new URLSearchParams({vista:'cerrados'});
  const filterIds={q:'ic-buscar',estado:'ic-estado',asesor:'ic-asesor',supervisor:'ic-supervisor',anio:'ic-anio'};
  for(const [key,id] of Object.entries(filterIds)){
    const value=String(document.getElementById(id)?.value||'').trim();
    if(value)params.set(key,value);
  }
  const signature=params.toString();
  if(signature!==filterSignature||refreshMetadata===true){
    if(signature!==filterSignature)page=1;
    filterSignature=signature;pages.reset(signature);
  }
  page=Math.max(1,page);
  const start=(page-1)*PAGE_SIZE;
  const request=++requestSequence;
  const current=()=>request===requestSequence&&currentScope===identity();
  const tbody=document.getElementById('ic-tbody');
  if(!tbody)return;
  for(const id of ['ic-prev','ic-next']){const btn=document.getElementById(id);if(btn)btn.disabled=true;}
  tbody.innerHTML='<tr><td colspan="9" class="py-empty">Consultando proyectos...</td></tr>';
  let response;
  try{
    response=await pages.request(start,refreshMetadata===true||!metadata);
    if(!current())return;
    if(response.summary&&response.options){metadata={summary:response.summary,options:response.options,scope:response.scope_signature};populate();}
    else if(metadata&&metadata.scope!==response.scope_signature){metadata=null;page=1;return render(true);}
  }catch(error){
    if(current()){
      tbody.innerHTML='<tr><td colspan="9" class="py-empty">'+esc(error.message||error)+'</td></tr>';
      const status=document.getElementById('ic-aiven-status');if(status)status.textContent=String(error.message||error);
    }
    return;
  }
  total=Number(response.total);
  const totalPages=Math.max(1,Math.ceil(total/PAGE_SIZE));
  if(page>totalPages){page=totalPages;return render();}
  proyectos=response.data.map(row=>({id:row.id_proyecto,proyecto:row.proyecto,ciudad:row.ciudad,
    estado:row.estado,asesor:row.asesor,supervisor:row.supervisor,cliente:row.cliente,
    equipos:row.equipos,anio:row.anio}));
  const summary=metadata?.summary||{};
  const all=Number(summary.proyectos||0),closed=Number(summary.cerrados||0);
  document.getElementById('ic-kpis').innerHTML=
    '<div class="py-card"><div class="label">Proyectos cerrados</div><div class="value" style="color:var(--ok)">'+closed+'</div></div>'+
    '<div class="py-card"><div class="label">% del total</div><div class="value">'+(all?Math.round(closed/all*100):0)+'%</div></div>';
  const pageRows=proyectos;
  const body = document.getElementById('ic-tbody');
  if(!pageRows.length){
    body.innerHTML = '<tr><td colspan="9" class="py-empty">Sin resultados.</td></tr>';
  }else{
    body.innerHTML = pageRows.map((row, index) =>
      '<tr class="clickable" data-i="' + index + '">' +
      '<td>' + esc(row.proyecto) + '</td><td>' + esc(row.id) + '</td><td>' + esc(row.anio || '-') + '</td>' +
      '<td>' + esc(row.ciudad || '-') + '</td><td>' + esc(row.estado || '-') + '</td><td>' + row.equipos + '</td>' +
      '<td>' + esc(row.asesor || '-') + '</td><td>' + esc(row.supervisor || '-') + '</td><td>' + esc(row.cliente || '-') + '</td></tr>'
    ).join('');
    body.querySelectorAll('tr[data-i]').forEach(row => {
      row.addEventListener('click', () => openProject(pageRows[Number(row.dataset.i)]));
    });
  }

  const range = document.getElementById('ic-range');
  const pageLabel = document.getElementById('ic-page-number');
  const previous = document.getElementById('ic-prev');
  const next = document.getElementById('ic-next');
  if(range){
    range.textContent = total
      ? ('Mostrando ' + (start + 1) + '-' + (start + pageRows.length) + ' de ' + total)
      : '0 proyectos';
  }
  if(pageLabel) pageLabel.textContent = page + ' / ' + totalPages;
  if(previous) previous.disabled = page <= 1;
  if(next) next.disabled = page >= totalPages;
  const status=document.getElementById('ic-aiven-status');
  if(status)status.innerHTML='<span class="py-connection-dot"></span><span>Aiven conectado · '+total+' proyectos</span>';
  void pages.prefetch();
}

function changePage(delta){
  page += Number(delta) || 0;
  render();
}

function clearFilters(){
  ['ic-buscar', 'ic-estado', 'ic-asesor', 'ic-supervisor', 'ic-anio'].forEach(id => {
    const field = document.getElementById(id);
    if(field) field.value = '';
  });
  render();
}

async function load(){
  return render(true);
}

async function mount(force){
  const view = document.getElementById('view-instalaciones-cerrados');
  if(!view) return false;
  if(force) view.dataset.ready = '0';
  if(view.dataset.ready !== '1'){
    const response = await fetch(
      './modules/instalaciones-cerrados/instalaciones-cerrados.html?v=20260821-paginacion-v002',
      { cache:'no-store' }
    );
    if(!response.ok) throw new Error('No se pudo cargar Proyectos Cerrados.');
    view.innerHTML = await response.text();
    view.dataset.ready = '1';
    ['ic-buscar', 'ic-estado', 'ic-asesor', 'ic-supervisor', 'ic-anio'].forEach(id => {
      document.getElementById(id)?.addEventListener(id === 'ic-buscar' ? 'input' : 'change',()=>{
        clearTimeout(searchTimer);
        if(id==='ic-buscar')searchTimer=setTimeout(()=>render(),250);else render();
      });
    });
    document.getElementById('ic-limpiar')?.addEventListener('click', clearFilters);
    document.getElementById('ic-prev')?.addEventListener('click', () => changePage(-1));
    document.getElementById('ic-next')?.addEventListener('click', () => changePage(1));
    document.getElementById('ic-refresh')?.addEventListener('click', load);
    await load();
  }else if(scope!==identity())await load();
  return true;
}

document.addEventListener('mantto:view-user-changed',()=>{
  if(scope===identity())return;
  requestSequence++;scope='';metadata=null;total=0;proyectos=[];
  pages.reset('');
  const host=document.getElementById('ic-tbody');if(host)host.innerHTML='';
  const kpis=document.getElementById('ic-kpis');if(kpis)kpis.innerHTML='';
  for(const id of ['ic-range','ic-page-number','ic-aiven-status']){const el=document.getElementById(id);if(el)el.textContent='';}
  for(const id of ['ic-buscar','ic-estado','ic-asesor','ic-supervisor','ic-anio']){const el=document.getElementById(id);if(el)el.value='';}
  populate();
  if(document.getElementById('view-instalaciones-cerrados')?.classList.contains('active')&&host)void render(true);
});
window.ManttoInstalacionesCerrados = {
  init:() => mount(false),
  reload:() => load()
};
})();
