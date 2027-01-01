(function(){
  'use strict';
  // [Aster | 2026-10-08 | ASTER-MG | FASE_4_INSTALACIONES_ADMINISTRACION_FORMULARIOS_GUARDADO_V001]
  // [Aster | 2026-10-08 | ASTER-MG | FASE_5_INSTALACIONES_ADMINISTRACION_INTEGRACION_QA_V001]
  // [Aster | 2026-10-08 | ASTER-MG | FASE_6_INSTALACIONES_ADMINISTRACION_AISLAMIENTO_SESION_V001]
  // [Aster | 2026-10-08 | ASTER-MG | FIX_1_INSTALACIONES_ADMINISTRACION_REDISENO_V001]
  // [Aster | 2026-10-08 | ASTER-MG | FIX_2_INSTALACIONES_ADMINISTRACION_DETALLE_EQUIPO_V001]
  // [Aster | 2026-10-09 | ASTER-MG | FIX_3_INSTALACIONES_ADMINISTRACION_EDICION_MULTIPLE_V001]
  // [Aster | 2026-10-09 | ASTER-MG | FIX_INSTALACIONES_ADMINISTRACION_EDICION_FANTASMA_V001]
  // [Aster | 2026-10-09 | ASTER-MG | FIX_2_INSTALACIONES_ADMINISTRACION_AUTOGUARDADO_V001]
  // [Aster | 2026-10-09 | ASTER-MG | FIX_3_INSTALACIONES_ADMINISTRACION_INTEGRACION_QA_AUTOGUARDADO_V001]
  const VERSION_COR='20261221-filtro-produccion-v001-20261231-produccion-dinamica-v002';
  const ROOT='/api/instalaciones/administracion';
  const USER_IDS=new Set(['id_sup','id_asesor','id_admin']);
  const LABELS={
    proyecto:'Proyecto',id_proyecto:'PP NS',referencia_sitio:'Referencia en sitio',
    fecha_visita:'Ultima visita',comentarios_fl:'Comentarios FL',avance_oc:'Avance OC',avance_mo:'Avance MO',avance_aj:'Avance AJ',
    id_sup:'Supervisor (usuario)',id_asesor:'Asesor (usuario)',id_admin:'Administrativo (usuario)',
    numero_equipo_fabrica:'No. equipo fabrica',numero_contrato:'No. contrato',ov_ns:'OV NS',ph_ns:'PH NS',
    velocidad_ms:'Velocidad [m/s]',capacidad_kg:'Capacidad [kg]',entrepiso_mm:'Entrepiso [mm]',longitud_mm:'Longitud [mm]',
    ancho_peldano_mm:'Ancho de peldano [mm]',numero_pisos:'No. pisos',numero_desembarques:'No. desembarques',numero_puertas:'No. puertas',
    fecha_cpvp:'Carta de primera visita (CPVP)',fecha_ccnr:'Carta cubo no recibido (CCNR)',fecha_ccr:'Carta cubo recibido (CCR)',
    fecha_cti:'Carta termino instalacion (CTI)',formato_caf_pg:'Formato CAF-PG',
    presupuesto_mantenimiento_cem:'Presupuesto mantenimiento CEM',costo_mensual_mantenimiento_cem:'Costo mensual mantenimiento CEM',
    created_at:'Creado',updated_at:'Ultima actualizacion',id_ins_fl:'ID ins_fl'
  };
  const st={ready:false,bound:false,loading:false,saving:false,contract:null,records:[],projects:[],
    selectedProject:null,projectsTotal:0,projectRecordsTotal:0,projectsOffset:0,equipmentOffset:0,tableColumns:[],
    filtersLoaded:false,filterOptions:null,projectsSeq:0,equipmentSeq:0,page:'projects',
    selectedRecord:null,selectedSummary:null,activeGroup:null,editingGroup:null,editingDetail:false,touched:new Set(),users:null,usersLoadingPromise:null,
    seq:0,detailSeq:0,conflict:false,contextEpoch:0,contextKey:null,personalCatalog:null,personalCatalogPromise:null,editCatalog:null,editCatalogPromise:null,
    bulkSelected:new Map(),bulkSnapshots:new Map(),bulkTouched:new Set(),bulkSeq:0,bulkConflict:false,
    autoQueue:new Map(),autoStates:new Map(),autoOriginal:new Map(),autoSeq:0,autoRunning:false,autoActiveField:null,autoBlocked:false,listStale:false};
  const $=id=>document.getElementById(id);
  const raw=value=>value==null?'':String(value).trim();
  const esc=value=>String(value==null?'':value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const has=(x,k)=>Object.prototype.hasOwnProperty.call(x||{},k);
  const view=()=>$('view-instalaciones-administracion');
  const label=f=>st.contract?.field_labels?.[f]||LABELS[f]||f.replace(/_/g,' ').replace(/^./,s=>s.toUpperCase());
  const meta=f=>st.contract?.field_meta?.[f]||{kind:'text',max_length:20000};
  const groups=()=>Array.isArray(st.contract?.groups)?st.contract.groups.filter(g=>g?.permissions?.can_view===true):[];
  const canEdit=g=>Boolean(g?.permissions?.can_edit)&&!Boolean(window.ManttoAuth?.isViewingAs?.());
  const pending=()=>new Set([...(st.contract?.pending_policy_fields||[]),...(st.contract?.derived_pending_policy_fields||[])]);
  // [Aster | 2026-10-13 | ASTER-MG | FASE_3_INSTALACIONES_ADMINISTRACION_GUARDADO_AUDITORIA_V001]
  const saveEngine=window.ManttoInstalacionesSave_cor;
  if(!saveEngine)throw new Error('Motor de guardado de Instalaciones no cargado.');
  const personnelHelpers=window.ManttoInstalacionesGhost_cor?.helpers;
  const isPersonalField_cor=field=>personnelHelpers?.isPersonalField_cor(field)===true;
  const personnelAvailable_cor=field=>Array.isArray(personnelHelpers?.personalValues_cor(field,st.personalCatalog));
  // [Aster | 2026-10-13 | ASTER-MG | FASE_2_INSTALACIONES_ADMINISTRACION_EDICION_FANTASMA_V001]
  // Inyeccion local: el helper no escribe; toma exclusivamente el contrato de lectura actual.
  const ghost=window.ManttoInstalacionesGhost_cor?.create({
    st,$,view,groups,canEdit,esc,label,meta,display,isoDate,previewNumber,canonicalCompare,
    userOptions,loadUsers,loadPersonalCatalog:loadPersonalCatalog_cor,loadEditCatalog:loadEditCatalog_cor,pager:pager_cor,
    isViewingAs:()=>Boolean(window.ManttoAuth?.isViewingAs?.()),
    currentContext:currentContext_cor,
    announce:status,onSave:saveTableDrafts_cor
  });
  if(!ghost)throw new Error('Editor fantasma no cargado: revisa core/module-loader.js.');
  // No es un motor de permisos: solo invalida datos ya renderizados cuando
  // cambia la identidad. El backend sigue siendo autoridad de acceso.
  function identity_cor(user){return String(user&&(user.id_SB||user.id||user.correo||user.email)||'anon');}
  function currentContext_cor(){
    const auth=window.ManttoAuth;
    if(!auth?.getToken?.())return 'NO_SESSION';
    return [identity_cor(auth.getActorUser?.()),identity_cor(auth.getUser?.()),
      identity_cor(auth.getViewUser?.())].join(':');
  }
  function isCurrentContext_cor(epoch){
    return epoch===st.contextEpoch&&currentContext_cor()===st.contextKey;
  }
  function resetSensitiveState_cor(){
    st.contextEpoch++;
    st.seq++;
    st.detailSeq++;
    st.projectsSeq++;
    st.equipmentSeq++;
    st.bulkSeq++;
    st.bulkSelected.clear();st.bulkSnapshots.clear();st.bulkTouched.clear();st.bulkConflict=false;
    ghost.clear(); // revocar borradores al cambiar actor, visor o permisos.
    clearPersonalCatalog_cor();
    invalidateAutoSave_cor();st.listStale=false;
    st.contextKey=currentContext_cor();
    st.contract=null;st.records=[];st.projects=[];st.projectsTotal=0;st.projectRecordsTotal=0;
    st.selectedProject=null;st.projectsOffset=0;st.equipmentOffset=0;st.page='projects';st.tableColumns=[];
    st.filterOptions=null;st.filtersLoaded=false;st.selectedRecord=null;st.selectedSummary=null;
    st.activeGroup=null;st.editingGroup=null;st.editingDetail=false;st.users=null;st.usersLoadingPromise=null;st.touched.clear();st.conflict=false;
    st.loading=false;st.saving=false;
    // Mantener el esqueleto HTML y los listeners delegados ya registrados.
    // Vaciar solo nodos que pudieron contener informacion de otro contexto.
    if(view()?.dataset?.iadmCorReady==='1'){
      for(const id of ['iadm-cor-results','iadm-cor-project-pagination','iadm-cor-project-title',
        'iadm-cor-project-meta','iadm-cor-equipment-list','iadm-cor-equipment-pagination',
        'iadm-cor-group-picker','iadm-cor-groups','iadm-cor-record-title',
        'iadm-cor-record-tags','iadm-cor-system-grid','iadm-cor-search-meta',
        'iadm-cor-bulk-editor','iadm-cor-bulk-summary','iadm-cor-bulk-count']){
        const el=$(id);if(el){el.textContent='';el.innerHTML='';}
      }
      const input=$('iadm-cor-search-input');if(input)input.value='';
      for(const id of ['iadm-cor-filter-status','iadm-cor-filter-production','iadm-cor-filter-supervisor']){
        const select=$(id);if(select){select.value='';select.innerHTML='';select.disabled=id==='iadm-cor-filter-production';}
      }
      if($('iadm-cor-project'))$('iadm-cor-project').hidden=true;
      if($('iadm-cor-projects'))$('iadm-cor-projects').hidden=false;
      if($('iadm-cor-bulk'))$('iadm-cor-bulk').hidden=true;
      const selected=$('iadm-cor-selected');if(selected)selected.hidden=true;
      const empty=$('iadm-cor-empty');if(empty)empty.hidden=false;
    }
    alertMessage('');status('','ready');busy(false);
  }
  function ensureContext_cor(){
    if(st.contextKey!==currentContext_cor())resetSensitiveState_cor();
    return st.contextEpoch;
  }
  function contextChangedError_cor(){
    const error=new Error('El contexto de sesion cambio; vuelve a consultar.');
    error.code='INSTALACIONES_ADMINISTRACION_CONTEXTO_CAMBIADO';
    return error;
  }
  function status(message,type){const n=$('iadm-cor-status');if(n){n.textContent=message||'';n.dataset.type=type||'ready';}}
  function alertMessage(message){const n=$('iadm-cor-alert');if(n){n.textContent=message||'';n.hidden=!message;}}
  function busy(flag){st.loading=Boolean(flag);for(const id of [
    'iadm-cor-refresh','iadm-cor-search-btn','iadm-cor-clear','iadm-cor-change-record',
    'iadm-cor-back-projects',
    'iadm-cor-bulk-open','iadm-cor-bulk-clear','iadm-cor-bulk-back','iadm-cor-bulk-save']){const n=$(id);if(n)n.disabled=st.loading||st.saving;}}
  async function api(path,opt={}){
    if(!window.ManttoAuth?.api)throw new Error('La sesion autenticada no esta disponible.');
    const epoch=ensureContext_cor();
    const data=await window.ManttoAuth.api(path,Object.assign({method:'GET',cache:'no-store'},opt));
    if(!isCurrentContext_cor(epoch))throw contextChangedError_cor();
    return data;
  }
  async function loadHtml(){
    const el=view();if(!el)throw new Error('Falta la vista Instalaciones - Administracion.');
    if(el.dataset.iadmCorReady==='1' && $('iadm-cor-projects') && $('iadm-cor-project'))return;
    const res=await fetch('./modules/instalaciones-administracion/instalaciones-administracion_cor.html?v='+VERSION_COR,{cache:'no-store'});
    if(!res.ok)throw new Error('No fue posible abrir Administracion de Instalaciones.');
    el.innerHTML=await res.text();el.dataset.iadmCorReady='1';
  }
  function isoDate(value){
    const v=raw(value);let y,m,d,r;
    if((r=/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(v))){y=+r[1];m=+r[2];d=+r[3];}
    else if((r=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v))){d=+r[1];m=+r[2];y=+r[3];}
    else return '';
    if(y<1900||y>2100||m<1||m>12||d<1||d>31)return '';
    const chk=new Date(Date.UTC(y,m-1,d));
    if(chk.getUTCFullYear()!==y||chk.getUTCMonth()!==m-1||chk.getUTCDate()!==d)return '';
    return y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  }
  function display(f,v){
    if(v==null||raw(v)==='')return '--';
    if(f==='activo')return Number(v)===1?'Activo':'Inactivo';
    if(meta(f).kind==='date'){
      const iso=isoDate(v);if(iso)return iso.slice(8,10)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4);
    }
    return String(v);
  }
  // FIX 1: la consulta y filtrado se realiza en backend con permisos + scope.
  const PROJECTS_PAGE_SIZE_COR=20;
  const EQUIPMENTS_PAGE_SIZE_COR=30;
  function canBrowseProjects_cor(){return Boolean(groups().find(g=>g.key==='proyecto'));}
  function queryFilters_cor(offset,limit){
    const q=raw($('iadm-cor-search-input')?.value);
    const statusSelect=$('iadm-cor-filter-status');
    const productionSelect=$('iadm-cor-filter-production');
    const supervisorSelect=$('iadm-cor-filter-supervisor');
    const estatus=statusSelect&&!statusSelect.disabled?raw(statusSelect.value):'';
    const production=productionSelect&&!productionSelect.disabled?raw(productionSelect.value):'';
    const supervisor=supervisorSelect&&!supervisorSelect.disabled?raw(supervisorSelect.value):'';
    const query=new URLSearchParams({limit:String(limit),offset:String(offset)});
    if(q)query.set('q',q);
    if(estatus)query.set('estatus',estatus);
    if(production)query.set('estatus_produccion',production);
    if(supervisor)query.set('supervisor',supervisor);
    return query.toString();
  }
  function showPage_cor(page){
    st.page=page;
    if($('iadm-cor-projects'))$('iadm-cor-projects').hidden=page!=='projects';
    if($('iadm-cor-project'))$('iadm-cor-project').hidden=page!=='equipos';
    if($('iadm-cor-selected'))$('iadm-cor-selected').hidden=page!=='detalle';
    if($('iadm-cor-bulk'))$('iadm-cor-bulk').hidden=page!=='multiple';
    if($('iadm-cor-empty'))$('iadm-cor-empty').hidden=true;
  }
  function pager_cor(hostId,offset,limit,total,kind){
    const host=$(hostId);if(!host)return;
    const start=total?offset+1:0,end=Math.min(total,offset+limit);
    host.innerHTML='<button type="button" class="iadm-cor-btn" data-page-kind="'+kind+'" data-page-direction="prev"'+(offset<=0?' disabled':'')+'>Anterior</button>'+
      '<span class="iadm-cor-page-caption">'+start+'-'+end+' de '+total+'</span>'+
      '<button type="button" class="iadm-cor-btn" data-page-kind="'+kind+'" data-page-direction="next"'+(offset+limit>=total?' disabled':'')+'>Siguiente</button>';
  }
  function projectRows_cor(){
    const host=$('iadm-cor-results'),info=$('iadm-cor-search-meta');if(!host)return;
    if(info)info.textContent=st.projectsTotal+' proyecto(s) dentro de tus filtros y alcance.';
    host.innerHTML=st.projects.length?st.projects.map(project=>
      '<button type="button" class="iadm-cor-project-card" data-project-key="'+esc(project.project_key)+'">'+
      '<span class="iadm-cor-project-main"><strong>'+esc(project.proyecto||'Proyecto sin nombre')+'</strong>'+
      '<small>'+(project.id_proyecto?'PP NS: '+esc(project.id_proyecto):'Sin PP NS · registro independiente')+'</small></span>'+
      '<span class="iadm-cor-project-count">'+Number(project.equipos||0)+' equipo(s) <span aria-hidden="true">&rarr;</span></span></button>'
    ).join(''):'<div class="iadm-cor-empty-state">No hay proyectos que coincidan con estos filtros.</div>';
    pager_cor('iadm-cor-project-pagination',st.projectsOffset,PROJECTS_PAGE_SIZE_COR,st.projectsTotal,'projects');
  }
  // [Aster | 2026-10-12 | ASTER-MG | FASE_1_INSTALACIONES_ADMINISTRACION_TABLA_V001]
  // Vista secundaria: tabla de TODAS las columnas visibles por permiso.
  // Fase 1 es SOLO LECTURA. Edicion fantasma y guardado quedan fuera de alcance.
  function equipmentRows_cor(){return ghost.render();}
  // FASE 3: guardado EXPLICITO. Una transaccion por equipo y auditoria atomica.
  // Tras cada PATCH se relee el mismo registro con Guard y scope en backend.
  // Si un equipo falla, los ya confirmados permanecen y los otros NO se envian.
  async function saveTableDrafts_cor(){
    if(st.saving||st.loading||st.page!=='equipos'||!st.selectedProject)return false;
    if(!ghost.readyToSave())return false;
    const epoch=ensureContext_cor(),projectKey=String(st.selectedProject.project_key||'');
    let all;
    try{
      all=saveEngine.buildPlan(ghost.listDrafts(),{
        projectKey,groups:groups(),visibleFields:st.tableColumns,
        canEdit,isViewingAs:Boolean(window.ManttoAuth?.isViewingAs?.())
      });
    }catch(error){status(error.message,'error');alertMessage(error.message);return false;}
    if(!all.length)return false;
    const selected=all.slice(0,saveEngine.MAX_EQUIPMENTS_PER_SAVE);
    const nDrafts=selected.reduce((n,item)=>n+item.drafts.length,0);
    if(!window.confirm('Guardar '+nDrafts+' cambio(s) de '+selected.length+
        ' equipo(s) en el sistema? Se validaran permisos, concurrencia y auditoria. '+
        'Una operacion fallida detendra los siguientes equipos; los anteriores confirmados permaneceran guardados.'))return false;
    const current=()=>isCurrentContext_cor(epoch)&&st.page==='equipos'&&
      st.selectedProject?.project_key===projectKey&&
      window.ManttoRouter?.getCurrent?.()?.route==='instalaciones-administracion';
    st.saving=true;ghost.setSaving(true);busy(true);alertMessage('');
    let confirmed=0;
    try{
      const result=await saveEngine.savePlan(selected,{
        projectKey,api,current,
        canonicalCompare,
        onProgress:({verified,total})=>{
          if(current()){
            status('Guardando equipo '+(verified+1)+' de '+total+'...','loading');
            ghost.setSaveMessage('Guardando '+(verified+1)+' de '+total+' equipos...');
          }
        },
        onConfirmed:async(record,fresh)=>{
          if(!current())throw new Error('La sesion o el proyecto cambio.');
          // Un equipo se confirma solo despues de GET autorizado y comparacion.
          ghost.ackSaved(record.drafts);
          confirmed++;st.listStale=true;
          const belongs=projectKey.startsWith('P:')
            ?String(fresh.id_proyecto??'')===projectKey.slice(2)
            :Number(fresh.id_ins_fl)===Number(projectKey.slice(2))&&!raw(fresh.id_proyecto);
          if(belongs){
            st.records=st.records.map(row=>Number(row.id_ins_fl)===record.id
              ? {...row,...Object.fromEntries(st.tableColumns
                  .filter(field=>Object.prototype.hasOwnProperty.call(fresh,field))
                  .map(field=>[field,fresh[field]]))} : row);
          }else{
            st.records=st.records.filter(row=>Number(row.id_ins_fl)!==record.id);
          }
          equipmentRows_cor();
          status('Confirmado equipo '+confirmed+' de '+selected.length+'.','ready');
        }
      });
      if(!current())return false;
      const updated=await loadTeams_cor();
      if(!current())return false;
      const rest=ghost.pendingCount();
      if(!updated){
        const note=result.verified+' equipo(s) confirmados, pero no se pudo refrescar la tabla. Usa Actualizar.';
        status(note,'error');alertMessage(note);return false;
      }
      const notice=result.verified+' equipo(s) confirmados y auditados. '+
        (rest?rest+' borrador(es) aun pendientes.':'Sin borradores pendientes.');
      status('Guardado confirmado','ready');alertMessage(notice);
      return true;
    }catch(error){
      if(!current())return false;
      const sent=Number(error.verified??confirmed);
      if([401,403,404].includes(Number(error.status))){
        // Los cambios de responsables pueden revocar alcance inmediatamente.
        // No continuar ni dejar informacion sensible montada.
        ghost.clear();st.records=[];st.tableColumns=[];st.projectRecordsTotal=0;
        st.selectedProject=null;st.equipmentOffset=0;showPage_cor('projects');
        try{await loadProjects_cor();}catch(_reloadError){}
        const note='Se confirmaron '+sent+' equipo(s). El acceso fue revocado o el equipo ya no esta autorizado.'+
          (error.committed?' El ultimo PATCH fue aceptado pero NO se pudo verificar por GET.':'')+
          ' No se enviaron mas cambios. Consulta tus permisos y recarga.';
        status(note,'error');alertMessage(note);return false;
      }
      // Un 409 conserva los borradores; el GET paginado marca los conflictos.
      try{await loadTeams_cor();}catch(_reloadError){}
      if(!current())return false;
      const note='Guardado interrumpido: '+sent+' equipo(s) confirmados, equipo '+
        (error.failedId||'?')+' sin confirmacion. '+
        (error.committed?'El PATCH fue aceptado, pero no pudo verificarse. No se reintentara automaticamente. ': '')+
        (Number(error.status)===409?'Conflicto 409: los valores actuales son distintos. ':'')+
        String(error.message||'Error al guardar.')+' Borradores no confirmados conservados.';
      status('Guardado parcial / revision requerida','error');alertMessage(note);
      return false;
    }finally{
      if(isCurrentContext_cor(epoch)){
        st.saving=false;ghost.setSaveMessage('');ghost.setSaving(false);busy(false);
      }
    }
  }
  async function loadFilterOptions_cor(){
    const epoch=ensureContext_cor();
    if(!canBrowseProjects_cor())return false;
    const data=await api(ROOT+'/filtros');
    if(!isCurrentContext_cor(epoch))return false;
    const statusNode=$('iadm-cor-filter-status');
    const productionNode=$('iadm-cor-filter-production');
    const supervisorNode=$('iadm-cor-filter-supervisor');
    const priorStatus=raw(statusNode?.value),priorSupervisor=raw(supervisorNode?.value);
    const priorProduction=raw(productionNode?.value);
    const productionStatuses=Array.isArray(data.estatus_produccion)?data.estatus_produccion:[];
    const statuses=Array.isArray(data.estatus)?data.estatus:[];
    const supervisors=Array.isArray(data.supervisores)?data.supervisores:[];
    st.filterOptions=data;
    if(statusNode){
      const allowed=data.permisos?.estatus===true;
      statusNode.innerHTML='<option value="">Todos los estatus</option>'+
        (allowed?statuses.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join(''):'');
      statusNode.disabled=!allowed;statusNode.value=allowed&&statuses.includes(priorStatus)?priorStatus:'';
    }
    if(productionNode){
      const allowed=data.permisos?.estatus_produccion===true;
      productionNode.innerHTML='<option value="">Todos los estatus</option>'+
        (allowed?productionStatuses.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join(''):'');
      productionNode.disabled=!allowed;
      productionNode.value=allowed&&productionStatuses.includes(priorProduction)?priorProduction:'';
    }
    if(supervisorNode){
      const allowed=data.permisos?.supervisor===true;
      supervisorNode.innerHTML='<option value="">Todos los supervisores</option>'+
        (allowed?supervisors.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.nombre)+'</option>').join(''):'')+
        (allowed&&data.sin_supervisor?'<option value="SIN_ASIGNAR">Sin supervisor asignado</option>':'');
      const choices=supervisors.map(u=>String(u.id));
      if(data.sin_supervisor)choices.push('SIN_ASIGNAR');
      supervisorNode.disabled=!allowed;supervisorNode.value=allowed&&choices.includes(priorSupervisor)?priorSupervisor:'';
    }
    st.filtersLoaded=true;
    return true;
  }
  async function loadProjects_cor(){
    const epoch=ensureContext_cor(),seq=++st.projectsSeq;
    if(!canBrowseProjects_cor()){
      st.projects=[];st.projectsTotal=0;
      const info=$('iadm-cor-search-meta');if(info)info.textContent='No tienes permiso para consultar Proyecto e identificacion.';
      const host=$('iadm-cor-results');if(host)host.innerHTML='';
      const pager=$('iadm-cor-project-pagination');if(pager)pager.innerHTML='';
      return false;
    }
    busy(true);status('Buscando proyectos...','loading');alertMessage('');
    try{
      const data=await api(ROOT+'/proyectos?'+queryFilters_cor(st.projectsOffset,PROJECTS_PAGE_SIZE_COR));
      if(!isCurrentContext_cor(epoch)||seq!==st.projectsSeq)return false;
      st.projects=Array.isArray(data.data)?data.data:[];
      st.projectsTotal=Number(data.total||0);projectRows_cor();status('Proyectos actualizados','ready');
      return true;
    }catch(e){
      if(!isCurrentContext_cor(epoch)||seq!==st.projectsSeq)return false;
      st.projects=[];st.projectsTotal=0;projectRows_cor();status(e.message,'error');alertMessage(e.message);return false;
    }finally{if(isCurrentContext_cor(epoch)&&seq===st.projectsSeq)busy(false);}
  }
  async function loadTeams_cor(){
    if(!st.selectedProject)return false;
    const epoch=ensureContext_cor(),seq=++st.equipmentSeq,key=st.selectedProject.project_key;
    busy(true);status('Cargando equipos...','loading');alertMessage('');
    try{
      const matrixQuery=new URLSearchParams({limit:String(EQUIPMENTS_PAGE_SIZE_COR),offset:String(st.equipmentOffset)});
      const data=await api(ROOT+'/proyectos/'+encodeURIComponent(key)+'/equipos/tabla?'+matrixQuery.toString());
      if(!isCurrentContext_cor(epoch)||seq!==st.equipmentSeq||st.selectedProject?.project_key!==key)return false;
      st.records=Array.isArray(data.data)?data.data:[];
      st.tableColumns=Array.isArray(data.columns)?data.columns:[];
      st.projectRecordsTotal=Number(data.total||0);equipmentRows_cor();status('Equipos actualizados','ready');
      return true;
    }catch(e){
      if(!isCurrentContext_cor(epoch)||seq!==st.equipmentSeq)return false;
      if([401,403,404].includes(Number(e?.status)))ghost.clear();
      st.records=[];st.tableColumns=[];st.projectRecordsTotal=0;equipmentRows_cor();status(e.message,'error');alertMessage(e.message);return false;
    }finally{if(isCurrentContext_cor(epoch)&&seq===st.equipmentSeq)busy(false);}
  }
  async function openProject_cor(key){
    const project=st.projects.find(item=>item.project_key===key);if(!project)return false;
    ghost.clear(); // nuevo proyecto: invalidar borradores anteriores.
    clearBulkSelection_cor();
    st.selectedProject=project;st.equipmentOffset=0;
    st.detailSeq++;invalidateAutoSave_cor();st.listStale=false;
    st.selectedRecord=null;st.selectedSummary=null;st.editingGroup=null;st.editingDetail=false;st.touched.clear();
    showPage_cor('equipos');return loadTeams_cor();
  }
  function getAltaContext_cor(){
    if(!st.selectedProject)return null;
    const source=st.page==='detalle'&&st.selectedRecord
      ?st.selectedRecord:(st.records[0]||st.selectedProject);
    return {
      project:{
        project_key:st.selectedProject.project_key,
        id_proyecto:st.selectedProject.id_proyecto,
        proyecto:st.selectedProject.proyecto
      },
      template:{...source}
    };
  }
  // Compatibilidad: tras PATCH se siguen recargando inmediatamente los datos
  // afectados; ahora son dos niveles (lista de proyectos + equipos del proyecto).
  async function search(q){
    const input=$('iadm-cor-search-input');if(input&&q!==undefined)input.value=q;
    const projectsLoaded=await loadProjects_cor();
    if(!projectsLoaded)return false;
    if(st.selectedProject)return loadTeams_cor();
    return true;
  }
  function header(){
    const r=Object.assign({},st.selectedSummary||{},st.selectedRecord||{});
    if($('iadm-cor-record-title'))$('iadm-cor-record-title').textContent='Equipo '+(r.numero_equipo_fabrica||r.referencia_sitio||'#'+r.id_ins_fl);
    const tags=$('iadm-cor-record-tags');if(!tags)return;
    const values=[r.proyecto||null,r.id_proyecto?'PP NS '+r.id_proyecto:null,r.referencia_sitio?'Referencia '+r.referencia_sitio:null,
      r.numero_equipo_fabrica?'Fabrica '+r.numero_equipo_fabrica:null,r.estatus||null,
      has(r,'activo')&&Number(r.activo)===0?'Inactivo':null].filter(Boolean);
    tags.innerHTML=values.map(v=>'<span class="iadm-cor-chip">'+esc(v)+'</span>').join('');
  }
  function systemFields(){
    const host=$('iadm-cor-system-grid');if(!host)return;
    host.innerHTML=(st.contract?.system_readonly_fields||['id_ins_fl','created_at','updated_at']).map(f=>{
      let val=display(f,st.selectedRecord?.[f]);
      if((f==='created_at'||f==='updated_at')&&raw(st.selectedRecord?.[f])&&window.ManttoHumanTime?.formatMexicoCityDateTime){
        try{val=window.ManttoHumanTime.formatMexicoCityDateTime(st.selectedRecord[f]);}catch(_e){}
      }
      return '<div class="iadm-cor-system-item"><small>'+esc(label(f))+'</small><strong>'+esc(val)+'</strong></div>';
    }).join('');
  }
  function staticFields(g){
    const blocked=pending();
    return '<dl class="iadm-cor-field-grid">'+(g.fields||[]).map(f=>'<div class="iadm-cor-field"'+(blocked.has(f)?' data-policy="pending"':'')+'><dt>'+esc(label(f))+'</dt><dd>'+esc(display(f,st.selectedRecord?.[f]))+'</dd>'+
      (blocked.has(f)?'<span class="iadm-cor-field-note">Politica de edicion pendiente</span>':'')+'</div>').join('')+'</dl>';
  }
  function previewNumber(v,kind){
    const value=raw(v),text=kind==='percent'?value.replace(/%$/,'').trim():value;
    if(!/^\d+(?:\.\d{1,2})?$/.test(text))return '';
    const n=Number(text),max=kind==='percent'?100:9999999999.99;
    return Number.isFinite(n)&&n>=0&&n<=max?text:'';
  }
  function userOptions(current){
    const id=raw(current),list=Array.isArray(st.users)?st.users:[];
    const exists=list.some(u=>String(u.id_SB)===id);
    return '<option value="">Sin asignar</option>'+
      (id&&!exists?'<option value="'+esc(id)+'" selected>Usuario actual ID '+esc(id)+' (no disponible)</option>':'')+
      list.map(u=>'<option value="'+esc(u.id_SB)+'"'+(String(u.id_SB)===id?' selected':'')+'>'+esc([u.nombre,u.iniciales?'('+u.iniciales+')':'',u.puesto].filter(Boolean).join(' '))+'</option>').join('');
  }
  function formField(f,editable){
    const m=meta(f),kind=m.kind||'text',original=st.selectedRecord?.[f],val=raw(original);
    if(!editable)return '<div class="iadm-cor-form-field" data-locked="true"><label>'+esc(label(f))+'</label><span class="iadm-cor-static">'+esc(display(f,original))+'</span><small class="iadm-cor-help">Campo bloqueado por politica.</small></div>';
    const id='iadm-cor-input-'+f,attr=' id="'+id+'" name="'+esc(f)+'" data-field-control="'+esc(f)+'"';
    let control='',help='',legacy='';
    if(isCatalogListField_cor(f)){
      const ready=listAvailable_cor(f);
      control='<select'+attr+(ready?'':' disabled aria-busy="true"')+'>'+listOptionsFor_cor(f,original)+'</select>';
      help=ready?'Selecciona una opcion del catalogo.':'Cargando catalogo de opciones...';
    }else if(isPersonalField_cor(f)){
      const ready=personnelAvailable_cor(f);
      control='<select'+attr+(ready?'':' disabled aria-busy="true"')+'>'+personalInputOptions_cor(f,original)+'</select>';
      help=ready?'Selecciona una opción del personal activo.':'Cargando catálogo de personal...';
    }else if(kind==='user'){
      // El detalle aparece de inmediato: responsables se cargan en segundo plano.
      // No permitir un cambio accidental a "Sin asignar" antes del catalogo.
      const ready=Array.isArray(st.users);
      control='<select'+attr+(ready?'':' disabled aria-busy="true"')+'>'+userOptions(original)+'</select>';
      help=ready?'Selecciona un usuario activo.':'Cargando usuarios autorizados...';
    }
    else if(kind==='boolean')control='<select'+attr+'><option value="1"'+(Number(original)!==0?' selected':'')+'>Activo</option><option value="0"'+(Number(original)===0?' selected':'')+'>Inactivo</option></select>';
    else if(kind==='date'){
      const iso=isoDate(original);
      const na=f==='fecha_ccnr'&&val==='N/A';
      control='<input type="date"'+attr+' value="'+esc(iso)+'" min="1900-01-01" max="2100-12-31"'+(na?' disabled':'')+'>'+
        (f==='fecha_ccnr'?'<label><input type="checkbox" id="iadm-cor-ccnr-na" data-ccnr-na'+(na?' checked':'')+'> N/A</label>':'');
      help='Fecha visible DD/MM/AAAA; almacenamiento AAAA-MM-DD.';
      if(val&&!iso&&!na)legacy=val;
    }else if(kind==='percent'||kind==='money'){
      const n=previewNumber(original,kind);
      control='<input type="number"'+attr+' min="0" max="'+(kind==='percent'?'100':'9999999999.99')+'" step="0.01" inputmode="decimal" value="'+esc(n)+'">';
      help=kind==='percent'?'Porcentaje 0-100 (2 decimales).':'Monto sin simbolo de moneda (2 decimales).';
      if(val&&!n)legacy=val;
    }else if(kind==='textarea'){
      control='<textarea'+attr+' rows="3" maxlength="'+Number(m.max_length||20000)+'">'+esc(original??'')+'</textarea>';
    }else{
      control='<input type="text"'+attr+' maxlength="'+Number(m.max_length||20000)+'" value="'+esc(original??'')+'">';
    }
    return '<div class="iadm-cor-form-field" data-field-wrap="'+esc(f)+'" data-changed="false">'+
      '<label for="'+id+'">'+esc(label(f))+'</label>'+control+
      (help?'<small class="iadm-cor-help"'+(kind==='user'?' data-user-hint="'+esc(f)+'"':isPersonalField_cor(f)?' data-personal-hint="'+esc(f)+'"':isCatalogListField_cor(f)?' data-list-hint="'+esc(f)+'"':'')+'>'+esc(help)+'</small>':'')+
      (legacy?'<small class="iadm-cor-help iadm-cor-legacy">Valor legado: '+esc(legacy)+'</small>':'')+
      (kind!=='boolean'?'<span class="iadm-cor-inline-actions"><button type="button" class="iadm-cor-btn iadm-cor-btn-compact" data-clear-field="'+esc(f)+'">Vaciar campo</button></span>':'')+
      '<small class="iadm-cor-help" data-field-error="'+esc(f)+'" data-error="true" hidden></small>'+
      '<div class="iadm-cor-autosave-feedback" role="status" aria-live="polite">'+
      '<small data-autosave-state="'+esc(f)+'" hidden></small>'+
      '<button class="iadm-cor-btn iadm-cor-btn-compact" type="button" data-autosave-retry="'+esc(f)+'" hidden>Reintentar guardado</button>'+
      '</div></div>';
  }
  // FIX 2: detalle por equipo con secciones y un unico formulario para
  // todos los grupos EDITAR autorizados (un solo registro ins_fl).
  function detailGroup_cor(g,first){
    const editable=st.editingDetail&&canEdit(g);
    const allowed=new Set(g.editable_fields||[]);
    const content=editable
      ? '<div class="iadm-cor-form-fields">'+(g.fields||[]).map(f=>formField(f,allowed.has(f))).join('')+'</div>'
      : staticFields(g);
    const mode=editable?'Autoguardado':'Solo lectura';
    return '<details class="iadm-cor-group iadm-cor-detail-section" data-detail-group="'+esc(g.key)+'"'+(first?' open':'')+'>'+
      '<summary><span>'+esc(g.label||g.key)+'</span>'+
      '<small class="iadm-cor-group-badge" data-edit="'+(canEdit(g)?'1':'0')+'">'+mode+'</small>'+
      '<small class="iadm-cor-changes-badge" data-group-dirty="'+esc(g.key)+'" hidden></small></summary>'+
      '<div class="iadm-cor-detail-group-description">'+
        (editable?'Cada campo se guarda automaticamente al salir o cambiar su valor.':
          'Esta seccion es de solo lectura.')+
      '</div>'+content+'</details>';
  }
  function groupPicker(){
    const host=$('iadm-cor-group-picker');if(!host)return;
    const visible=groups();
    if(!visible.length){host.innerHTML='<div class="iadm-cor-empty-state">No hay secciones autorizadas.</div>';return;}
    if(!visible.some(g=>g.key===st.activeGroup))st.activeGroup=visible[0].key;
    host.innerHTML=visible.map(g=>'<button type="button" class="iadm-cor-group-button'+
      (g.key===st.activeGroup?' active':'')+'" data-group-key="'+esc(g.key)+'" aria-pressed="'+
      (g.key===st.activeGroup?'true':'false')+'"><span>'+esc(g.label||g.key)+'</span>'+
      '<small data-edit="'+(canEdit(g)?'1':'0')+'">'+(canEdit(g)?'EDITAR':'VER')+'</small></button>').join('');
  }
  function renderGroups_cor(){
    const host=$('iadm-cor-groups');if(!host)return;
    const visible=groups();
    if(!visible.length){host.innerHTML='<div class="iadm-cor-empty-state">Tu usuario no tiene secciones visibles.</div>';return;}
    const order=st.contract?.fl_order;
    const sections=Array.isArray(order)&&order.length
      ? '<div class="iadm-cor-form-fields">'+order.map(f=>{
          const g=visible.find(group=>(group.fields||[]).includes(f));
          if(!g)return '';
          return '<div data-detail-group="'+esc(g.key)+'">'+(st.editingDetail&&canEdit(g)?formField(f,(g.editable_fields||[]).includes(f)):'<div class="iadm-cor-form-field"><label>'+esc(label(f))+'</label><span class="iadm-cor-static">'+esc(display(f,st.selectedRecord?.[f]))+'</span></div>')+'</div>';
        }).join('')+'</div>'+visible.map(g=>{
          const internal=(g.fields||[]).filter(f=>!order.includes(f));
          return internal.length?detailGroup_cor({...g,fields:internal},false):'';
        }).join('')
      : visible.map((g,index)=>detailGroup_cor(g,index===0)).join('');
    if(!st.editingDetail){host.innerHTML='<div class="iadm-cor-detail-groups">'+sections+'</div>';return;}
    // Sin boton Editar ni Guardar. El formulario evita un submit implicito
    // por Enter, y el evento delegado controla commits individuales.
    host.innerHTML='<form id="iadm-cor-edit-form" class="iadm-cor-form iadm-cor-detail-form iadm-cor-ghost-detail iadm-cor-autosave" novalidate>'+ 
      '<div id="iadm-cor-conflict" class="iadm-cor-form-hint"'+(st.conflict?'':' hidden')+'>'+ 
      (st.conflict?'Conflicto de datos. Revisa y utiliza Actualizar antes de continuar.':'')+'</div>'+ 
      '<div class="iadm-cor-detail-groups">'+sections+'</div>'+ 
      '<div class="iadm-cor-form-footer iadm-cor-autosave-footer">'+
      '<span class="iadm-cor-form-count" id="iadm-cor-form-count" aria-live="polite">Al salir de un campo se guarda automaticamente</span>'+ 
      '</div></form>';
    updateDirtyUi();
  }
  // Edicion fantasma: al abrir el detalle, los campos editables se presentan
  // directamente. La autorizacion real sigue siendo la del backend por grupo.
  function ghostEditable_cor(){
    return Boolean(st.selectedRecord)&&groups().some(g=>canEdit(g)&&(g.editable_fields||[]).length>0);
  }
  function renderRecord(){
    st.editingDetail=ghostEditable_cor();
    // La ficha vuelve a consultar las listas, incluido el catálogo dinámico de producción.
    if(st.editingDetail)st.editCatalog=null;
    // Baseline visual independiente: una relectura tras otro PATCH no puede
    // reemplazar expected de campos que el usuario aun ve/captura.
    st.autoOriginal.clear();
    if(st.editingDetail){
      for(const g of groups())for(const f of (canEdit(g)?g.editable_fields||[]:[])){
        if(has(st.selectedRecord,f))st.autoOriginal.set(f,st.selectedRecord[f]);
      }
    }
    showPage_cor('detalle');
    header();groupPicker();renderGroups_cor();systemFields();
    const hint=$('iadm-cor-detail-hint');
    if(hint)hint.textContent=st.editingDetail
      ? 'Edicion directa: al salir de un campo se guarda automaticamente. Los selectores se guardan al elegir una opcion.'
      : 'Ficha de solo lectura: tu usuario no tiene edicion autorizada para este equipo.';
    if(window.ManttoPermissions?.apply)window.ManttoPermissions.apply(view()||document);
    if(st.editingDetail){
      loadEditableUsersWithoutBlocking_cor(ensureContext_cor(),st.detailSeq,Number(st.selectedRecord?.id_ins_fl));
      loadEditablePersonalWithoutBlocking_cor(ensureContext_cor(),st.detailSeq,Number(st.selectedRecord?.id_ins_fl));
      loadEditableListsWithoutBlocking_cor(ensureContext_cor(),st.detailSeq,Number(st.selectedRecord?.id_ins_fl));
    }
  }
  function readControl(f,inputPrefix='iadm-cor-input-'){
    const input=$(inputPrefix+f);if(!input)return {ok:false,error:'Falta el campo.'};
    const kind=meta(f).kind||'text',v=raw(input.value);
    if(f==='fecha_ccnr'&&$(inputPrefix==='iadm-cor-bulk-input-'?'iadm-cor-bulk-ccnr-na':'iadm-cor-ccnr-na')?.checked)return {ok:true,value:'N/A'};
    if(isCatalogListField_cor(f)){
      if(inputPrefix==='iadm-cor-input-'&&raw(st.autoOriginal.get(f))===v)return {ok:true,value:v||null};
      return personnelHelpers.validateCatalogList_cor(f,v,meta(f),st.editCatalog);
    }
    if(isPersonalField_cor(f)){
      if(inputPrefix==='iadm-cor-input-'&&raw(st.autoOriginal.get(f))===v)
        return {ok:true,value:v||null};
      return personnelHelpers.validValue_cor(f,v,meta(f),st.personalCatalog);
    }
    if(kind==='boolean')return ['0','1'].includes(v)?{ok:true,value:Number(v)}:{ok:false,error:'Selecciona un valor valido.'};
    if(kind==='user'){
      if(!v)return {ok:true,value:null};
      return /^\d+$/.test(v)&&Number.isSafeInteger(+v)&&+v>0?{ok:true,value:+v}:{ok:false,error:'Selecciona un usuario valido.'};
    }
    if(!v)return {ok:true,value:null};
    if(kind==='date')return isoDate(v)===v?{ok:true,value:v}:{ok:false,error:'Fecha invalida (1900-2100).'};
    if(kind==='percent'||kind==='money'){
      const max=kind==='percent'?100:9999999999.99;
      if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(v)||+v>max)return {ok:false,error:'Numero no valido o fuera de rango (2 decimales).'};
      return {ok:true,value:kind==='percent'?v+'%':v};
    }
    if(v.length>Number(meta(f).max_length||20000))return {ok:false,error:'Texto demasiado largo.'};
    return {ok:true,value:v};
  }
  function comparable(v){return v===null||v===undefined||v===''?null:String(v).trim();}
  function canonicalCompare(f,value){
    const kind=meta(f).kind;
    if(kind==='date')return isoDate(value)||comparable(value);
    if(kind==='percent'){
      const v=previewNumber(value,kind);return v!==''?String(Number(v))+'%':comparable(value);
    }
    if(kind==='money'){
      const v=previewNumber(value,kind);return v!==''?String(Number(v)):comparable(value);
    }
    return comparable(value);
  }
  function changedPayload(){
    const groupPayload={},errors={};
    if(!st.editingDetail||!st.selectedRecord)return {groups:groupPayload,errors};
    for(const g of groups()){
      if(!canEdit(g))continue;
      const allowed=new Set(g.editable_fields||[]),changes={},expected={};
      for(const f of st.touched){
        if(!allowed.has(f))continue;
        const result=readControl(f);
        if(!result.ok){errors[f]=result.error;continue;}
        const before=has(st.selectedRecord,f)?st.selectedRecord[f]:null;
        if(canonicalCompare(f,before)===canonicalCompare(f,result.value))continue;
        changes[f]=result.value;expected[f]=before;
      }
      if(Object.keys(changes).length)groupPayload[g.key]={changes,expected};
    }
    return {groups:groupPayload,errors};
  }
  function invalidateAutoSave_cor(){
    // Desacopla las respuestas de una ficha/sesion previa de la actual.
    st.autoSeq++;
    st.autoQueue.clear();st.autoStates.clear();st.autoOriginal.clear();
    st.autoRunning=false;st.autoActiveField=null;st.autoBlocked=false;st.saving=false;
  }
  function editableGroupOfField_cor(field){
    if(!st.editingDetail||st.page!=='detalle'||!st.selectedRecord||window.ManttoAuth?.isViewingAs?.())return null;
    return groups().find(g=>canEdit(g)&&(g.editable_fields||[]).includes(field))||null;
  }
  function setAutoState_cor(field,stage,message,allowRetry=false){
    st.autoStates.set(field,{stage,message});
    const wrap=view()?.querySelector('[data-field-wrap="'+field+'"]');
    if(wrap){wrap.dataset.saveState=stage;wrap.dataset.invalid=stage==='error'||stage==='conflict'||stage==='verify'?'true':'false';}
    const output=view()?.querySelector('[data-autosave-state="'+field+'"]');
    if(output){output.textContent=message||'';output.hidden=!message;output.dataset.stage=stage;}
    const retry=view()?.querySelector('[data-autosave-retry="'+field+'"]');
    if(retry)retry.hidden=!allowRetry||st.autoBlocked;
  }
  function updateDirtyUi(){
    if(!st.editingDetail)return;
    const count=$('iadm-cor-form-count');
    if(!count)return;
    if(st.autoBlocked||st.conflict)count.textContent='Revision requerida: actualiza el equipo antes de editar de nuevo.';
    else if(st.autoRunning||st.autoQueue.size)count.textContent='Guardando cambios pendientes...';
    else if(st.touched.size)count.textContent=st.touched.size+' campo(s) pendientes de confirmar o corregir.';
    else count.textContent='Todos los cambios confirmados; guardado automatico activo.';
  }
  function hasUnsaved(){
    if(st.page==='equipos'&&ghost.hasPending())return true;
    if(st.page==='multiple')return st.bulkTouched.size>0;
    if(st.autoRunning||st.autoQueue.size||st.autoBlocked)return true;
    // Un input date/number vacio puede representar un valor legado ilegible:
    // jamas tomarlo como cambio antes de un evento real de edicion.
    if(st.editingDetail)return st.touched.size>0;
    const payload=changedPayload();
    return Object.keys(payload.groups).length>0||Object.keys(payload.errors).length>0;
  }
  function confirmLeave(){
    if(st.saving||st.autoRunning){status('Espera a que termine el guardado del campo.','loading');return false;}
    return !hasUnsaved()||window.confirm('Hay cambios pendientes o sin confirmar. Deseas salir sin guardarlos?');
  }
  function clearSelection(){
    st.detailSeq++;
    invalidateAutoSave_cor();
    st.editingGroup=null;st.editingDetail=false;st.touched.clear();st.conflict=false;
    st.selectedRecord=null;st.selectedSummary=null;st.activeGroup=null;
    showPage_cor(st.selectedProject?'equipos':'projects');
  }
  async function openRecord(id){
    const numeric=Number(id);if(!Number.isSafeInteger(numeric)||numeric<=0)return;
    const epoch=ensureContext_cor(),seq=++st.detailSeq;
    invalidateAutoSave_cor();st.touched.clear();st.conflict=false;
    st.selectedSummary=st.records.find(r=>Number(r.id_ins_fl)===numeric)||{};
    busy(true);status('Cargando registro...','loading');alertMessage('');
    try{
      const response=await api(ROOT+'/registros/'+encodeURIComponent(numeric));
      if(!isCurrentContext_cor(epoch)||seq!==st.detailSeq)return false;
      st.selectedRecord=response.data||{};
      st.selectedSummary=Object.assign({},st.selectedSummary,st.selectedRecord);
      st.editingGroup=null;st.editingDetail=false;
      if(!groups().some(g=>g.key===st.activeGroup))st.activeGroup=groups()[0]?.key||null;
      renderRecord();status('Registro cargado','ready');
      return true;
    }catch(e){if(isCurrentContext_cor(epoch)&&seq===st.detailSeq){status(e.message,'error');alertMessage(e.message);}return false;}
    finally{if(isCurrentContext_cor(epoch)&&seq===st.detailSeq)busy(false);}
  }
  async function loadContract(){const epoch=ensureContext_cor();const contract=await api(ROOT+'/contrato');if(!isCurrentContext_cor(epoch))return false;st.contract=contract;return true;}
  function clearPersonalCatalog_cor(){
    st.personalCatalog=null;st.personalCatalogPromise=null;
    st.editCatalog=null;st.editCatalogPromise=null;
  }
  const isCatalogListField_cor=field=>personnelHelpers?.isCatalogListField_cor(field)===true;
  const listAvailable_cor=field=>personnelHelpers.catalogListAvailable_cor(field,st.editCatalog);
  const listOptionsFor_cor=(field,value)=>personnelHelpers.catalogListOptions_cor(field,st.editCatalog,value,esc);
  async function loadEditCatalog_cor(force=false){
    const epoch=ensureContext_cor();
    if(window.ManttoAuth?.isViewingAs?.())throw new Error('El Visor de Usuarios es de solo lectura.');
    if(st.editCatalogPromise)return st.editCatalogPromise;
    if(st.editCatalog&&!force)return st.editCatalog;
    st.editCatalog=null;
    const pending=api(ROOT+'/catalogos-edicion').then(data=>{
      if(!isCurrentContext_cor(epoch)||st.editCatalogPromise!==pending)throw contextChangedError_cor();
      if(!Array.isArray(data?.estatus)||!Array.isArray(data?.vendedores)||!Array.isArray(data?.supervisores))
        throw new Error('Catalogo de edicion no disponible.');
      st.editCatalog=data;
      return data;
    });
    st.editCatalogPromise=pending;
    try{return await pending;}finally{if(st.editCatalogPromise===pending)st.editCatalogPromise=null;}
  }
  function loadEditableListsWithoutBlocking_cor(epoch,detailSeq,recordId){
    const fields=groups().filter(g=>canEdit(g)).flatMap(g=>(g.editable_fields||[]).filter(isCatalogListField_cor));
    if(!fields.length)return;
    const stillCurrent=()=>isCurrentContext_cor(epoch)&&detailSeq===st.detailSeq&&
      Number(st.selectedRecord?.id_ins_fl)===recordId&&st.page==='detalle'&&st.editingDetail;
    const hint=field=>view()?.querySelector('[data-list-hint="'+field+'"]');
    loadEditCatalog_cor().then(()=>{
      if(!stillCurrent())return;
      for(const field of fields){
        const input=$('iadm-cor-input-'+field);
        if(!input||!input.disabled)continue;
        input.innerHTML=listOptionsFor_cor(field,st.autoOriginal.get(field));
        input.disabled=!listAvailable_cor(field);
        input.removeAttribute('aria-busy');
        const help=hint(field);if(help)help.textContent=input.disabled?'Catalogo no disponible; se conserva el valor actual.':'Selecciona una opcion del catalogo.';
      }
    }).catch(()=>{
      if(!stillCurrent())return;
      for(const field of fields){
        $('iadm-cor-input-'+field)?.removeAttribute('aria-busy');
        const help=hint(field);if(help)help.textContent='Catalogo no disponible; se conserva el valor actual.';
      }
    });
  }
  async function loadPersonalCatalog_cor(){
    const epoch=ensureContext_cor();
    if(window.ManttoAuth?.isViewingAs?.())throw new Error('El Visor de Usuarios es de solo lectura.');
    if(st.personalCatalog)return st.personalCatalog;
    if(st.personalCatalogPromise)return st.personalCatalogPromise;
    const pending=api(ROOT+'/catalogos-edicion/personal').then(data=>{
      if(!isCurrentContext_cor(epoch)||st.personalCatalogPromise!==pending)throw contextChangedError_cor();
      st.personalCatalog=personnelHelpers.assertPersonalCatalog_cor(data);
      return st.personalCatalog;
    });
    st.personalCatalogPromise=pending;
    try{return await pending;}finally{if(st.personalCatalogPromise===pending)st.personalCatalogPromise=null;}
  }
  function personalInputOptions_cor(field,value){
    return personnelHelpers.personalOptions_cor(field,st.personalCatalog,value,esc);
  }
  function loadEditablePersonalWithoutBlocking_cor(epoch,detailSeq,recordId){
    const fields=groups().filter(g=>canEdit(g)).flatMap(g=>(g.editable_fields||[]).filter(isPersonalField_cor));
    if(!fields.length)return;
    const stillCurrent=()=>isCurrentContext_cor(epoch)&&detailSeq===st.detailSeq&&
      Number(st.selectedRecord?.id_ins_fl)===recordId&&st.page==='detalle'&&st.editingDetail;
    loadPersonalCatalog_cor().then(()=>{
      if(!stillCurrent())return;
      for(const field of fields){
        const input=$('iadm-cor-input-'+field);
        if(!input||!input.disabled)continue;
        const original=st.autoOriginal.get(field);
        input.innerHTML=personalInputOptions_cor(field,original);
        input.disabled=!personnelAvailable_cor(field);
        input.removeAttribute('aria-busy');
        const help=view()?.querySelector('[data-personal-hint="'+field+'"]');
        if(help)help.textContent=input.disabled?'Catálogo no disponible.':'Selecciona una opción del personal activo.';
      }
    }).catch(()=>{
      if(!stillCurrent())return;
      for(const field of fields){
        const input=$('iadm-cor-input-'+field);
        if(input)input.removeAttribute('aria-busy');
        const help=view()?.querySelector('[data-personal-hint="'+field+'"]');
        if(help)help.textContent='Catálogo no disponible; el valor actual se conserva.';
      }
    });
  }
  function assignAutoControl_cor(input,field,value){
    if(isCatalogListField_cor(field))input.innerHTML=listOptionsFor_cor(field,value);
    else if(isPersonalField_cor(field))input.innerHTML=personalInputOptions_cor(field,value);
    else input.value=autoInputValue_cor(field,value);
    if(field==='fecha_ccnr'){const check=$('iadm-cor-ccnr-na');if(check){check.checked=raw(value)==='N/A';input.disabled=check.checked;}}
  }
  async function loadUsers(){
    if(Array.isArray(st.users))return st.users;
    if(st.usersLoadingPromise)return st.usersLoadingPromise;
    const epoch=ensureContext_cor();
    const pending=(async()=>{
      const response=await api(ROOT+'/usuarios');
      if(!isCurrentContext_cor(epoch))throw contextChangedError_cor();
      st.users=Array.isArray(response.data)?response.data:[];
      return st.users;
    })();
    st.usersLoadingPromise=pending;
    try{return await pending;}
    finally{if(st.usersLoadingPromise===pending)st.usersLoadingPromise=null;}
  }
  function loadEditableUsersWithoutBlocking_cor(epoch,detailSeq,recordId){
    const fields=new Set(groups().filter(g=>canEdit(g)).flatMap(g=>
      (g.editable_fields||[]).filter(f=>USER_IDS.has(f))));
    if(!fields.size||Array.isArray(st.users))return;
    loadUsers().then(()=>{
      if(!isCurrentContext_cor(epoch)||detailSeq!==st.detailSeq||
          Number(st.selectedRecord?.id_ins_fl)!==recordId||st.page!=='detalle'||!st.editingDetail)return;
      for(const field of fields){
        const input=$('iadm-cor-input-'+field);
        if(!input||input.disabled!==true)continue;
        const before=input.value;
        input.innerHTML=userOptions(before);
        input.value=before;
        input.disabled=false;
        input.removeAttribute?.('aria-busy');
        const help=view()?.querySelector('[data-user-hint="'+field+'"]');
        if(help)help.textContent='Selecciona un usuario activo.';
      }
    }).catch(()=>{
      if(!isCurrentContext_cor(epoch)||detailSeq!==st.detailSeq||
          Number(st.selectedRecord?.id_ins_fl)!==recordId||st.page!=='detalle')return;
      for(const field of fields){
        const help=view()?.querySelector('[data-user-hint="'+field+'"]');
        if(help)help.textContent='No se pudo cargar el catalogo: campo no editable por ahora.';
      }
      alertMessage('No se pudieron cargar los usuarios autorizados. Los otros campos siguen disponibles.');
    });
  }
  function autoInputValue_cor(field,value){
    const kind=meta(field).kind||'text';
    if(kind==='date')return isoDate(value)||'';
    if(kind==='percent'||kind==='money')return previewNumber(value,kind);
    if(kind==='boolean')return Number(value)===0?'0':'1';
    return value==null?'':String(value);
  }
  function syncAutoRead_cor(row,savedField){
    for(const g of groups()){
      if(!canEdit(g))continue;
      for(const field of g.editable_fields||[]){
        if(!has(row,field))continue;
        if(field===savedField){
          st.autoOriginal.set(field,row[field]);
          continue;
        }
        if(!st.autoOriginal.has(field))continue;
        const original=st.autoOriginal.get(field);
        if(canonicalCompare(field,original)===canonicalCompare(field,row[field]))continue;
        const input=$('iadm-cor-input-'+field);
        if(!input)continue;
        if(st.touched.has(field)||st.autoQueue.has(field)||st.autoActiveField===field||
           document.activeElement===input){
          // El formulario puede contener una captura contra una version vieja.
          // No sustituirla ni adelantar expected al dato nuevo del servidor.
          setAutoState_cor(field,'stale','Actualizado en servidor: revisa tu cambio.');
          continue;
        }
        // Sin cambios locales, mantener el formulario sincronizado con el GET.
        assignAutoControl_cor(input,field,row[field]);
        st.autoOriginal.set(field,row[field]);
        setAutoState_cor(field,'saved','Actualizado desde servidor');
      }
    }
  }
  function queueAutoSave_cor(field){
    const group=editableGroupOfField_cor(field),input=$('iadm-cor-input-'+field);
    if(!group||!input||(input.disabled&&!(field==='fecha_ccnr'&&$('iadm-cor-ccnr-na')?.checked)))return;
    // focusout sin input/change NO es intencion de escritura. Especialmente
    // importante con fechas/numeros historicos que el browser no representa.
    if(!st.touched.has(field)){
      if(st.autoOriginal.has(field) && has(st.selectedRecord,field) &&
         canonicalCompare(field,st.autoOriginal.get(field))!==canonicalCompare(field,st.selectedRecord[field])){
        assignAutoControl_cor(input,field,st.selectedRecord[field]);
        st.autoOriginal.set(field,st.selectedRecord[field]);
        setAutoState_cor(field,'saved','Actualizado desde servidor');
      }
      return;
    }
    const epoch=ensureContext_cor();
    if(!isCurrentContext_cor(epoch))return;
    st.touched.add(field);
    if(st.autoBlocked||st.conflict){
      setAutoState_cor(field,'conflict','Revision necesaria. Pulsa Actualizar; no se guardo este cambio.');
      updateDirtyUi();return;
    }
    if(!has(st.selectedRecord,field)){
      setAutoState_cor(field,'error','El campo no esta disponible en la lectura autorizada. Actualiza.');
      updateDirtyUi();return;
    }
    const result=readControl(field);
    if(!result.ok){
      st.autoQueue.delete(field);
      setAutoState_cor(field,'error',result.error,true);
      updateDirtyUi();return;
    }
    const before=st.autoOriginal.has(field)?st.autoOriginal.get(field):st.selectedRecord[field];
    // Si ya hay una peticion enviada para el mismo campo, encolar aun si
    // ahora coincide con el snapshot anterior: puede ser una reversion.
    if(st.autoActiveField!==field&&canonicalCompare(field,before)===canonicalCompare(field,result.value)){
      st.autoQueue.delete(field);st.touched.delete(field);
      setAutoState_cor(field,'idle','');updateDirtyUi();return;
    }
    st.autoQueue.set(field,{field,group:group.key,value:result.value,recordId:Number(st.selectedRecord.id_ins_fl)});
    setAutoState_cor(field,'pending','Pendiente de enviar...');
    updateDirtyUi();
    void drainAutoSave_cor();
  }
  async function drainAutoSave_cor(){
    if(st.autoRunning||st.autoBlocked||!st.autoQueue.size)return;
    const epoch=ensureContext_cor(),detailSeq=st.detailSeq,autoSeq=st.autoSeq,
      recordId=Number(st.selectedRecord?.id_ins_fl);
    st.autoRunning=true;st.saving=true;updateDirtyUi();
    const current=()=>isCurrentContext_cor(epoch)&&st.detailSeq===detailSeq&&
      st.autoSeq===autoSeq&&st.page==='detalle'&&Number(st.selectedRecord?.id_ins_fl)===recordId;
    try{
      while(current()&&st.autoQueue.size&&!st.autoBlocked){
        const [field,job]=st.autoQueue.entries().next().value;
        st.autoQueue.delete(field);
        const group=editableGroupOfField_cor(field),before=st.autoOriginal.has(field)
          ?st.autoOriginal.get(field):st.selectedRecord?.[field];
        if(!group||job.group!==group.key||!has(st.selectedRecord,field)||job.recordId!==recordId){
          st.autoBlocked=true;
          setAutoState_cor(field,'error','Permiso o ficha diferente. Actualiza antes de continuar.');
          break;
        }
        if(canonicalCompare(field,before)===canonicalCompare(field,job.value)){
          const active=readControl(field);
          if(active.ok&&canonicalCompare(field,active.value)===canonicalCompare(field,before)){
            st.touched.delete(field);setAutoState_cor(field,'idle','');
          }
          continue;
        }
        st.autoActiveField=field;
        setAutoState_cor(field,'saving','Guardando...');
        updateDirtyUi();
        let committed=false;
        try{
          const response=await api(ROOT+'/registros/'+encodeURIComponent(recordId)+
            '/grupos/'+encodeURIComponent(group.key),{
              method:'PATCH',body:JSON.stringify({changes:{[field]:job.value},expected:{[field]:before}})
            });
          if(!current())return;
          if(response?.ok===false)throw new Error(response.message||'El servidor no confirmo la escritura.');
          committed=true;
          // Regla constitucional: recargar inmediatamente el registro afectado.
          // NO se recrea el DOM del formulario para preservar otras capturas.
          const fresh=await api(ROOT+'/registros/'+encodeURIComponent(recordId));
          if(!current())return;
          if(!fresh?.data||Number(fresh.data.id_ins_fl)!==recordId||!has(fresh.data,field)){
            throw new Error('No fue posible confirmar la lectura del campo actualizado.');
          }
          const saved=canonicalCompare(field,fresh.data[field])===canonicalCompare(field,job.value);
          st.selectedRecord={...fresh.data};st.selectedSummary={...st.selectedSummary,...fresh.data};
          // Sincronizar solo controles ajenos al campo en curso que no tengan
          // ediciones locales ni foco. Los otros conservan su expected anterior
          // y obtendran 409 si alguien los modifico entre lecturas.
          syncAutoRead_cor(fresh.data,field);
          st.listStale=true;header();systemFields();
          if(!saved)throw new Error('La lectura del servidor difiere del valor enviado; revisa antes de continuar.');
          const active=readControl(field);
          if(active.ok&&canonicalCompare(field,active.value)===canonicalCompare(field,job.value)&&
             !st.autoQueue.has(field)){
            st.touched.delete(field);
            setAutoState_cor(field,'saved','Guardado');
          }else{
            setAutoState_cor(field,'pending','Cambio nuevo sin confirmar; termina el campo para enviarlo.');
          }
          status('Campo '+label(field)+' guardado y auditado.','ready');
          alertMessage('');
        }catch(error){
          if(!current())return;
          const forbidden=Number(error?.status)===403||Number(error?.status)===404;
          const conflict=Number(error?.status)===409;
          if(committed||forbidden||conflict){
            st.autoBlocked=true;st.conflict=true;st.autoQueue.clear();
          }
          if(forbidden){
            // Cambiar responsables puede revocar el alcance DESPUES del PATCH.
            // No dejar una ficha sensible montada si la relectura fue denegada.
            st.records=[];st.projects=[];st.selectedProject=null;
            clearSelection();
            for(const id of ['iadm-cor-group-picker','iadm-cor-groups',
              'iadm-cor-record-title','iadm-cor-record-tags','iadm-cor-system-grid']){
              const element=$(id);if(element){element.textContent='';element.innerHTML='';}
            }
            const notice=committed
              ? 'El cambio se envio, pero el equipo ya no esta disponible con tus permisos. Consulta tus proyectos.'
              : 'El cambio no se confirmo; el equipo ya no esta autorizado. Consulta tus proyectos.';
            status('El equipo ya no esta dentro de tu acceso autorizado.','error');
            alertMessage(notice);
            // El refresco puede limpiar su propio aviso: restaurar el mensaje
            // de seguridad tras terminar el listado, sin reabrir la ficha.
            void loadProjects_cor().finally(()=>{
              if(isCurrentContext_cor(epoch)&&st.page==='projects'){
                status('El equipo ya no esta dentro de tu acceso autorizado.','error');
                alertMessage(notice);
              }
            });
            return;
          }else if(committed){
            setAutoState_cor(field,'verify',
              'Cambio enviado, pero no se pudo comprobar. Usa Actualizar; no se reintentara automaticamente.');
            status('Guardado pendiente de confirmar en lectura.','error');
            alertMessage('Es necesario actualizar para confirmar el dato. Las capturas siguientes NO se enviaron.');
          }else if(conflict){
            setAutoState_cor(field,'conflict','Otro usuario modifico el dato o la identidad del equipo. Actualiza.');
            status('Conflicto 409: no se guardo este campo.','error');
            alertMessage('Conflicto de datos. No se reintenta automaticamente. Usa Actualizar.');
          }else{
            setAutoState_cor(field,'error',error?.message||'No se pudo guardar. Revisa y reintenta.',true);
            status('Error al guardar '+label(field)+'.','error');
          }
        }finally{
          if(current())st.autoActiveField=null;
        }
        updateDirtyUi();
      }
    }finally{
      if(current()){
        st.autoRunning=false;st.autoActiveField=null;st.saving=false;
        updateDirtyUi();
      }
    }
  }
  async function refresh(options={}){
    const epoch=ensureContext_cor();
    if(st.saving||st.loading)return;
    if(!options.force&&!confirmLeave())return;
    const recordId=st.selectedRecord?.id_ins_fl||options.recordId;
    ghost.clear(); // Actualizar nunca envia ni conserva borradores no confirmados.
    clearPersonalCatalog_cor();
    invalidateAutoSave_cor();st.editingGroup=null;st.editingDetail=false;st.touched.clear();st.conflict=false;
    clearBulkSelection_cor();
    busy(true);status('Actualizando...','loading');alertMessage('');
    try{
      await loadContract();
      if(!isCurrentContext_cor(epoch))return;
      await loadFilterOptions_cor();
      if(!isCurrentContext_cor(epoch))return;
      const listReloaded=await search(raw($('iadm-cor-search-input')?.value));
      if(!isCurrentContext_cor(epoch))return;
      if(!listReloaded)return;
      if(recordId){
        const detailReloaded=await openRecord(recordId);
        if(!isCurrentContext_cor(epoch)||!detailReloaded)return;
      }
      st.listStale=false;status('Actualizado','ready');
    }catch(e){if(isCurrentContext_cor(epoch)){status(e.message,'error');alertMessage(e.message);}}
    finally{if(isCurrentContext_cor(epoch))busy(false);}
  }
  function backToProjects_cor(){
    ghost.clear();
    clearBulkSelection_cor();
    st.selectedProject=null;st.records=[];st.tableColumns=[];st.projectRecordsTotal=0;st.equipmentOffset=0;
    st.equipmentSeq++;clearSelection();showPage_cor('projects');
    if(st.listStale){st.listStale=false;void loadProjects_cor();}
  }
  function applyFilters_cor(){
    if(!confirmLeave())return;
    st.projectsOffset=0;backToProjects_cor();search(raw($('iadm-cor-search-input')?.value));
  }

  // FIX 3: seleccion persistente solamente mientras permanece el mismo proyecto.
  // Se invalidan snapshots al cambiar permisos/identidad/proyecto, sin almacenar
  // informacion operativa en almacenamiento persistente del dispositivo.
  const MAX_BULK_COR=20;
  function canMultiSelect_cor(){
    return Boolean(st.selectedProject?.project_key?.startsWith('P:'))&&
      groups().some(g=>canEdit(g)&&(g.editable_fields||[]).length>0)&&
      !Boolean(window.ManttoAuth?.isViewingAs?.());
  }
  function clearBulkSelection_cor(){
    st.bulkSeq++;
    st.bulkSelected.clear();st.bulkSnapshots.clear();st.bulkTouched.clear();st.bulkConflict=false;
    for(const id of ['iadm-cor-bulk-editor','iadm-cor-bulk-summary']){const n=$(id);if(n)n.textContent='';}
    updateBulkSelectionUi_cor();
  }
  function updateBulkSelectionUi_cor(){
    const bar=$('iadm-cor-bulk-bar'),count=$('iadm-cor-bulk-count'),button=$('iadm-cor-bulk-open');
    const allow=canMultiSelect_cor();
    if(bar)bar.hidden=true; // La matriz sustituye a la edicion multiple tradicional.
    if(count)count.textContent=st.bulkSelected.size+' de '+MAX_BULK_COR+' equipos seleccionados (solo este proyecto).';
    if(button)button.disabled=!allow||st.bulkSelected.size<2||st.loading||st.saving;
  }
  function toggleBulkSelection_cor(id,checked){
    if(!canMultiSelect_cor()||st.saving||st.loading||st.page!=='equipos')return false;
    const record=st.records.find(r=>Number(r.id_ins_fl)===Number(id));
    if(!record||!Number.isSafeInteger(Number(id))||Number(id)<=0)return false;
    if(String(record.id_proyecto??'')!==String(st.selectedProject?.id_proyecto??''))return false;
    if(checked&&st.bulkSelected.size>=MAX_BULK_COR&&!st.bulkSelected.has(Number(id))){
      alertMessage('Maximo '+MAX_BULK_COR+' equipos por operacion. Puedes realizar otros lotes despues.');return false;
    }
    if(checked)st.bulkSelected.set(Number(id),{...record});
    else st.bulkSelected.delete(Number(id));
    alertMessage('');updateBulkSelectionUi_cor();return true;
  }
  function editableBulkGroups_cor(){
    return groups().filter(g=>canEdit(g)&&(g.editable_fields||[]).length>0);
  }
  function bulkField_cor(f){
    const m=meta(f),kind=m.kind||'text',id='iadm-cor-bulk-input-'+f;
    const attr=' id="'+id+'" data-bulk-control="'+esc(f)+'" disabled';
    let control='',help='Dejar vacio y marcar aplicar eliminara el valor de este campo.';
    if(isCatalogListField_cor(f))control='<select'+attr+'>'+listOptionsFor_cor(f,null)+'</select>';
    else if(isPersonalField_cor(f))control='<select'+attr+'>'+personalInputOptions_cor(f,null)+'</select>';
    else if(kind==='user')control='<select'+attr+'>'+userOptions(null)+'</select>';
    else if(kind==='boolean')control='<select'+attr+'><option value="">Selecciona un valor</option><option value="1">Activo</option><option value="0">Inactivo</option></select>';
    else if(kind==='date'){
      control='<input type="date"'+attr+' min="1900-01-01" max="2100-12-31">'+
        (f==='fecha_ccnr'?'<label><input type="checkbox" id="iadm-cor-bulk-ccnr-na" data-bulk-ccnr-na disabled> N/A</label>':'')+
        '<button type="button" class="iadm-cor-btn iadm-cor-btn-compact" data-bulk-date-clear="'+esc(f)+'">Borrar fecha</button>';
      help='Fecha: DD/MM/AAAA en pantalla; valor guardado AAAA-MM-DD. Vaciar = eliminar.';
    }else if(kind==='percent'||kind==='money'){
      control='<input type="number"'+attr+' min="0" max="'+(kind==='percent'?'100':'9999999999.99')+'" step="0.01" inputmode="decimal">';
      help=kind==='percent'?'Porcentaje 0-100.':'Monto no negativo con maximo 2 decimales.';
    }else if(kind==='textarea')control='<textarea'+attr+' rows="3" maxlength="'+Number(m.max_length||20000)+'"></textarea>';
    else control='<input type="text"'+attr+' maxlength="'+Number(m.max_length||20000)+'">';
    return '<div class="iadm-cor-form-field iadm-cor-bulk-field" data-bulk-field-wrap="'+esc(f)+'" data-changed="false">'+
      '<label class="iadm-cor-bulk-apply"><input type="checkbox" data-bulk-apply-field="'+esc(f)+'">'+
      '<span>Aplicar a todos: '+esc(label(f))+'</span></label>'+control+
      '<small class="iadm-cor-help">'+esc(help)+'</small>'+ 
      '<small class="iadm-cor-help" data-bulk-error="'+esc(f)+'" data-error="true" hidden></small></div>';
  }
  function renderBulkEditor_cor(){
    const summary=$('iadm-cor-bulk-summary'),host=$('iadm-cor-bulk-editor');
    if(summary){
      const selected=[...st.bulkSelected.values()];
      summary.innerHTML='<strong>'+selected.length+' equipos del proyecto '+esc(st.selectedProject?.proyecto||st.selectedProject?.id_proyecto||'')+'</strong>'+ 
        '<p>Solo los campos marcados se aplicaran a todos los equipos; se respeta la informacion original no seleccionada.</p>'+ 
        '<ul class="iadm-cor-bulk-picks">'+selected.map(r=>'<li>'+esc(r.numero_equipo_fabrica||r.referencia_sitio||'#'+r.id_ins_fl)+'</li>').join('')+'</ul>';
    }
    if(!host)return;
    const editable=editableBulkGroups_cor();
    host.innerHTML='<form id="iadm-cor-bulk-form" class="iadm-cor-form" novalidate>'+ 
      (st.bulkConflict?'<div class="iadm-cor-form-hint">Conflicto detectado. Cancela y vuelve a abrir para obtener datos actuales; no se reintenta automaticamente.</div>':'')+
      (st.contract?.fl_order?.length?'<div class="iadm-cor-form-fields">'+st.contract.fl_order.filter(f=>editable.some(g=>(g.editable_fields||[]).includes(f))).map(bulkField_cor).join('')+'</div>':
      editable.map((g,index)=>'<details class="iadm-cor-group iadm-cor-detail-section"'+(index===0?' open':'')+'>'+ 
        '<summary>'+esc(g.label||g.key)+'</summary>'+ 
        '<div class="iadm-cor-form-fields">'+(g.editable_fields||[]).map(bulkField_cor).join('')+'</div></details>').join(''))+
      '<div class="iadm-cor-form-footer iadm-cor-detail-footer"><span class="iadm-cor-form-count" id="iadm-cor-bulk-form-count">Marca los campos a modificar</span>'+ 
      '<div class="iadm-cor-form-actions"><button class="iadm-cor-btn" type="button" data-bulk-action="cancel">Cancelar</button>'+ 
      '<button class="iadm-cor-btn iadm-cor-btn-primary" type="submit" id="iadm-cor-bulk-save" disabled>Revisar y guardar lote</button></div></div></form>';
    updateBulkDirtyUi_cor();
    if(window.ManttoPermissions?.apply)window.ManttoPermissions.apply(view()||document);
  }
  function bulkPayload_cor(){
    const errors={},groupsPayload={},expected={};
    if(st.page!=='multiple')return {groups:groupsPayload,expected,errors};
    const groupsWritable=editableBulkGroups_cor();
    for(const group of groupsWritable){
      const changes={};
      for(const f of group.editable_fields||[]){
        if(!st.bulkTouched.has(f))continue;
        const result=readControl(f,'iadm-cor-bulk-input-');
        if(!result.ok){errors[f]=result.error;continue;}
        changes[f]=result.value;
      }
      if(Object.keys(changes).length)groupsPayload[group.key]={changes};
    }
    if(st.bulkTouched.size&&!Object.keys(groupsPayload).length&&!Object.keys(errors).length)errors.selection='No hay campos editables autorizados.';
    if(st.bulkSelected.size<2||st.bulkSelected.size>MAX_BULK_COR)errors.selection='Seleccion de equipos invalida.';
    if(st.bulkSnapshots.size!==st.bulkSelected.size)errors.selection='Falta informacion original. Vuelve a abrir la edicion.';
    const allFields=Object.values(groupsPayload).flatMap(g=>Object.keys(g.changes));
    if(allFields.length>40)errors.selection='Maximo 40 campos por lote.';
    for(const id of st.bulkSelected.keys()){
      const row=st.bulkSnapshots.get(id);
      if(!row){errors.selection='Falta consultar uno de los equipos.';continue;}
      const originals={};
      for(const field of allFields){
        if(!has(row,field)){errors.selection='Falta la lectura autorizada de '+label(field);continue;}
        originals[field]=row[field];
      }
      expected[id]=originals;
    }
    return {groups:groupsPayload,expected,errors};
  }
  function updateBulkDirtyUi_cor(){
    if(st.page!=='multiple')return;
    const payload=bulkPayload_cor();
    const changes=Object.values(payload.groups).reduce((n,g)=>n+Object.keys(g.changes).length,0);
    const errors=Object.keys(payload.errors),count=$('iadm-cor-bulk-form-count'),saveBtn=$('iadm-cor-bulk-save');
    if(count)count.textContent=errors.length?errors.length+' error(es) pendientes':
      changes?changes+' campo(s) para '+st.bulkSelected.size+' equipos':'Selecciona los campos que deseas aplicar';
    if(saveBtn)saveBtn.disabled=!changes||Boolean(errors.length)||st.loading||st.saving||st.bulkConflict;
    for(const g of editableBulkGroups_cor()){
      for(const f of g.editable_fields||[]){
        const apply=st.bulkTouched.has(f),input=$('iadm-cor-bulk-input-'+f);
        if(input)input.disabled=!apply||st.loading||st.saving||(isPersonalField_cor(f)&&!personnelAvailable_cor(f))||(isCatalogListField_cor(f)&&!listAvailable_cor(f));
        if(f==='fecha_ccnr'){const na=$('iadm-cor-bulk-ccnr-na');if(na){na.disabled=!apply||st.loading||st.saving;if(input&&na.checked)input.disabled=true;}}
        const wrap=view()?.querySelector('[data-bulk-field-wrap="'+f+'"]');
        if(wrap){wrap.dataset.changed=apply?'true':'false';wrap.dataset.invalid=has(payload.errors,f)?'true':'false';}
        const error=view()?.querySelector('[data-bulk-error="'+f+'"]');
        if(error){error.textContent=payload.errors[f]||'';error.hidden=!has(payload.errors,f);}
      }
    }
  }
  async function openBulk_cor(){
    const epoch=ensureContext_cor(),seq=++st.bulkSeq;
    if(st.loading||st.saving||!canMultiSelect_cor()||st.bulkSelected.size<2||st.bulkSelected.size>MAX_BULK_COR||st.page!=='equipos')return false;
    const key=st.selectedProject.project_key,ids=[...st.bulkSelected.keys()];
    busy(true);status('Preparando equipos seleccionados...','loading');alertMessage('');
    try{
      const snapshots=new Map();
      // Se leen nuevamente desde backend con permiso de cada grupo.
      // Concurrencia de red acotada: como maximo cuatro GET simultaneos.
      // Nunca se usa el resumen del listado como expected para guardar.
      for(let start=0;start<ids.length;start+=4){
        const chunk=ids.slice(start,start+4);
        const responses=await Promise.all(chunk.map(id=>api(ROOT+'/registros/'+encodeURIComponent(id))));
        if(!isCurrentContext_cor(epoch)||seq!==st.bulkSeq||key!==st.selectedProject?.project_key)return false;
        for(let pos=0;pos<chunk.length;pos++){
          const id=chunk[pos],row=responses[pos]?.data;
          if(!row||Number(row.id_ins_fl)!==id||String(row.id_proyecto??'')!==key.slice(2))
            throw new Error('Un equipo ya no pertenece al proyecto seleccionado. Actualiza la lista.');
          snapshots.set(id,{...row});
        }
      }
      if(editableBulkGroups_cor().some(g=>(g.editable_fields||[]).some(f=>USER_IDS.has(f))))await loadUsers();
      if(editableBulkGroups_cor().some(g=>(g.editable_fields||[]).some(isPersonalField_cor)))await loadPersonalCatalog_cor();
      if(editableBulkGroups_cor().some(g=>(g.editable_fields||[]).some(isCatalogListField_cor)))
        await loadEditCatalog_cor(true).catch(()=>null);
      if(!isCurrentContext_cor(epoch)||seq!==st.bulkSeq||key!==st.selectedProject?.project_key)return false;
      st.bulkSnapshots=snapshots;st.bulkTouched.clear();st.bulkConflict=false;
      showPage_cor('multiple');renderBulkEditor_cor();status('Edicion multiple preparada','ready');
      return true;
    }catch(e){
      if(isCurrentContext_cor(epoch)&&seq===st.bulkSeq){status(e.message,'error');alertMessage(e.message);}
      return false;
    }finally{
      if(isCurrentContext_cor(epoch)&&seq===st.bulkSeq){busy(false);updateBulkDirtyUi_cor();}
    }
  }
  async function saveBulk_cor(){
    const epoch=ensureContext_cor();
    if(st.page!=='multiple'||st.saving||st.loading||st.bulkConflict||!canMultiSelect_cor())return;
    const payload=bulkPayload_cor();
    if(!Object.keys(payload.groups).length||Object.keys(payload.errors).length){updateBulkDirtyUi_cor();return;}
    const key=st.selectedProject.project_key,ids=[...st.bulkSelected.keys()];
    const names=Object.values(payload.groups).flatMap(g=>Object.keys(g.changes)).map(label);
    const preview='Aplicar '+names.join(', ')+' a '+ids.length+' equipos del mismo proyecto?'+
      '\nEsta operacion tiene auditoria por equipo. Solo se guardan los campos marcados.';
    if(!window.confirm(preview))return;
    st.saving=true;busy(true);status('Guardando equipos seleccionados...','loading');alertMessage('');updateBulkDirtyUi_cor();
    let committed=false;
    try{
      const result=await api(ROOT+'/proyectos/'+encodeURIComponent(key)+'/equipos/edicion-multiple',{
        method:'PATCH',body:JSON.stringify({ids,groups:payload.groups,expected:payload.expected})
      });
      if(!isCurrentContext_cor(epoch))return;
      committed=true;
      clearBulkSelection_cor();
      // El PATCH puede modificar el alcance: cerrar datos anteriores antes de cualquier GET.
      st.records=[];st.projectRecordsTotal=0;showPage_cor('equipos');equipmentRows_cor();
      const listOk=await loadTeams_cor();
      if(!isCurrentContext_cor(epoch))return;
      if(!listOk){
        status('Guardado confirmado; lista pendiente','error');
        alertMessage('Los cambios se guardaron y auditaron, pero no se pudo recargar la lista. Pulsa Actualizar.');
        return;
      }
      // Refresco selectivo inmediato: filtros y proyectos afectados.
      const filterOk=await loadFilterOptions_cor();
      if(!isCurrentContext_cor(epoch))return;
      const projectsOk=await loadProjects_cor();
      if(!isCurrentContext_cor(epoch))return;
      if(!filterOk||!projectsOk){
        status('Guardado confirmado; refresco parcial pendiente','error');
        alertMessage('Cambios confirmados. Los filtros o proyectos requieren Actualizar.');
      }else status(result.updated?result.updated+' de '+result.selected+' equipo(s) actualizados y auditados':'Sin diferencias nuevas','ready');
    }catch(e){
      if(!isCurrentContext_cor(epoch))return;
      if(committed){status('Guardado confirmado; refresco pendiente','error');alertMessage('Cambios confirmados; pulsa Actualizar para refrescar la vista.');return;}
      if(e.status===409){st.bulkConflict=true;updateBulkDirtyUi_cor();}
      status(e.message,'error');alertMessage(e.message);
    }finally{if(isCurrentContext_cor(epoch)){st.saving=false;busy(false);updateBulkDirtyUi_cor();}}
  }

  function bind(){
    if(st.bound)return;st.bound=true;
    ghost.bind(view());
    $('iadm-cor-search-form')?.addEventListener('submit',e=>{e.preventDefault();applyFilters_cor();});
    for(const id of ['iadm-cor-filter-status','iadm-cor-filter-production','iadm-cor-filter-supervisor']){
      $(id)?.addEventListener('change',()=>applyFilters_cor());
    }
    $('iadm-cor-clear')?.addEventListener('click',()=>{
      if(!confirmLeave())return;
      const input=$('iadm-cor-search-input');if(input)input.value='';
      for(const id of ['iadm-cor-filter-status','iadm-cor-filter-production','iadm-cor-filter-supervisor']){
        const n=$(id);if(n)n.value='';
      }
      st.projectsOffset=0;backToProjects_cor();search('');
    });
    $('iadm-cor-refresh')?.addEventListener('click',()=>refresh());
    $('iadm-cor-back-projects')?.addEventListener('click',()=>{if(confirmLeave())backToProjects_cor();});
    $('iadm-cor-bulk-open')?.addEventListener('click',()=>{openBulk_cor().catch(()=>{});});
    $('iadm-cor-bulk-clear')?.addEventListener('click',()=>{clearBulkSelection_cor();equipmentRows_cor();});
    $('iadm-cor-bulk-back')?.addEventListener('click',()=>{if(confirmLeave()){st.bulkSeq++;st.bulkSnapshots.clear();st.bulkTouched.clear();st.bulkConflict=false;
        for(const id of ['iadm-cor-bulk-editor','iadm-cor-bulk-summary']){const n=$(id);if(n)n.textContent='';}
        showPage_cor('equipos');equipmentRows_cor();}});
    $('iadm-cor-change-record')?.addEventListener('click',()=>{if(confirmLeave()){
      const reload=st.listStale;clearSelection();
      if(reload){st.listStale=false;void (st.selectedProject?loadTeams_cor():loadProjects_cor());}
    }});
    view()?.addEventListener('click',e=>{
      const bulkAction=e.target.closest('[data-bulk-action]')?.dataset?.bulkAction;
      if(bulkAction==='cancel'&&confirmLeave()){st.bulkSeq++;st.bulkSnapshots.clear();st.bulkTouched.clear();st.bulkConflict=false;
        for(const id of ['iadm-cor-bulk-editor','iadm-cor-bulk-summary']){const n=$(id);if(n)n.textContent='';}
        showPage_cor('equipos');equipmentRows_cor();return;}
      const record=e.target.closest('[data-record-id]');
      if(record){if(confirmLeave())openRecord(record.dataset.recordId);return;}
      const project=e.target.closest('[data-project-key]');
      if(project){if(confirmLeave())openProject_cor(project.dataset.projectKey);return;}
      const pager=e.target.closest('[data-page-kind][data-page-direction]');
      if(pager&&!pager.disabled&&(pager.dataset.pageKind==='equipos'?ghost.changeEquipmentPage():confirmLeave())){
        const dir=pager.dataset.pageDirection==='next'?1:-1;
        if(pager.dataset.pageKind==='projects'){
          st.projectsOffset=Math.max(0,st.projectsOffset+dir*PROJECTS_PAGE_SIZE_COR);
          loadProjects_cor();
        }else if(st.selectedProject){
          st.equipmentOffset=Math.max(0,st.equipmentOffset+dir*EQUIPMENTS_PAGE_SIZE_COR);
          loadTeams_cor();
        }
        return;
      }
      const grp=e.target.closest('[data-group-key]');
      if(grp){
        const key=grp.dataset.groupKey;
        if(!groups().some(g=>g.key===key))return;
        st.activeGroup=key;
        $('iadm-cor-group-picker')?.querySelectorAll('[data-group-key]')?.forEach(b=>{
          const active=b.dataset.groupKey===key;
          b.classList.toggle('active',active);b.setAttribute('aria-pressed',active?'true':'false');
        });
        const section=view()?.querySelector('[data-detail-group="'+key+'"]');
        if(section){section.open=true;section.scrollIntoView?.({behavior:'smooth',block:'start'});}
        return;
      }
      const clear=e.target.closest('[data-clear-field]');
      if(clear){
        const field=clear.dataset.clearField,input=$('iadm-cor-input-'+field);
        if(input&&st.editingDetail&&(!input.disabled||field==='fecha_ccnr')){
          if(field==='fecha_ccnr'){const na=$('iadm-cor-ccnr-na');if(na){na.checked=false;input.disabled=false;}}
          input.value='';st.touched.add(field);queueAutoSave_cor(field);
        }return;
      }
      const clearBulkDate=e.target.closest('[data-bulk-date-clear]');
      if(clearBulkDate&&st.page==='multiple'&&!st.saving&&!st.loading){
        const field=clearBulkDate.dataset.bulkDateClear,input=$('iadm-cor-bulk-input-'+field);
        if(input&&st.bulkTouched.has(field)){
          if(field==='fecha_ccnr'){const na=$('iadm-cor-bulk-ccnr-na');if(na)na.checked=false;}
          input.value='';updateBulkDirtyUi_cor();
        }return;
      }
      const action=e.target.closest('[data-action]')?.dataset.action;
      const retry=e.target.closest('[data-autosave-retry]');
      if(retry&&st.editingDetail&&!st.autoBlocked)queueAutoSave_cor(retry.dataset.autosaveRetry);
    });
    for(const type of ['input','change'])view()?.addEventListener(type,e=>{
      if(type==='change'&&e.target?.matches?.('[data-ccnr-na]')){
        const input=$('iadm-cor-input-fecha_ccnr');if(input){input.value='';input.disabled=e.target.checked;st.touched.add('fecha_ccnr');queueAutoSave_cor('fecha_ccnr');}return;
      }
      if(type==='change'&&e.target?.matches?.('[data-bulk-ccnr-na]')){
        const input=$('iadm-cor-bulk-input-fecha_ccnr');if(input){input.value='';input.disabled=e.target.checked;updateBulkDirtyUi_cor();}return;
      }
      const field=e.target?.dataset?.fieldControl;
      if(field&&editableGroupOfField_cor(field)){
        st.touched.add(field);
        // Seleccion, fecha y cambio discreto: guardar al cambiar.
        // Texto y textarea: guardar SOLO al perder el foco, no por tecla.
        if(type==='change'&&(['user','boolean','date'].includes(meta(field).kind)||isPersonalField_cor(field)||isCatalogListField_cor(field)))queueAutoSave_cor(field);
        else{setAutoState_cor(field,'editing','Pendiente: sal del campo para guardar.');updateDirtyUi();}
      }
      if(type==='change'&&e.target?.dataset?.bulkRecordId){
        const id=e.target.dataset.bulkRecordId;
        if(!toggleBulkSelection_cor(id,Boolean(e.target.checked)))e.target.checked=st.bulkSelected.has(Number(id));
      }
      if(type==='change'&&e.target?.dataset?.bulkApplyField&&st.page==='multiple'){
        const f=e.target.dataset.bulkApplyField;
        if(!editableBulkGroups_cor().some(g=>(g.editable_fields||[]).includes(f)))return;
        if(e.target.checked)st.bulkTouched.add(f);else st.bulkTouched.delete(f);
        updateBulkDirtyUi_cor();
      }
      if(e.target?.dataset?.bulkControl&&st.page==='multiple')updateBulkDirtyUi_cor();
    });
    // Evita un blur intermedio al pulsar Vaciar campo con puntero.
    view()?.addEventListener('pointerdown',e=>{
      if(e.target?.closest?.('[data-clear-field]'))e.preventDefault();
    });
    view()?.addEventListener('focusout',e=>{
      const field=e.target?.dataset?.fieldControl;
      if(field&&editableGroupOfField_cor(field))queueAutoSave_cor(field);
    });
    view()?.addEventListener('keydown',e=>{
      const field=e.target?.dataset?.fieldControl;
      if(e.key==='Enter'&&field&&meta(field).kind!=='textarea'&&editableGroupOfField_cor(field)){
        e.preventDefault();
        if(typeof e.target.blur==='function')e.target.blur();
        else queueAutoSave_cor(field);
      }
    });
    view()?.addEventListener('submit',e=>{
      if(e.target?.id==='iadm-cor-edit-form'){e.preventDefault();return;}
      if(e.target?.id==='iadm-cor-bulk-form'){e.preventDefault();saveBulk_cor();}
    });
  }
  async function init(payload){
    const epoch=ensureContext_cor();
    try{
      await loadHtml();if(!isCurrentContext_cor(epoch))return;
      bind();st.ready=true;
      if(window.ManttoPermissions?.apply)window.ManttoPermissions.apply(view());
      if(!st.contract)await loadContract();
      if(!isCurrentContext_cor(epoch))return;
      if(!st.filtersLoaded)await loadFilterOptions_cor();
      if(!isCurrentContext_cor(epoch))return;
      const id=Number(payload?.id);
      if(Number.isSafeInteger(id)&&id>0){if(confirmLeave())await openRecord(id);}
      else if(!st.projects.length)await search(raw($('iadm-cor-search-input')?.value));
    }catch(e){if(isCurrentContext_cor(epoch)){status(e.message,'error');alertMessage(e.message);}}
  }
  function refreshAfterContextSwitch_cor(options={}){
    const active=window.ManttoRouter?.getCurrent?.()?.route==='instalaciones-administracion';
    resetSensitiveState_cor();
    if(active&&st.ready&&currentContext_cor()!=='NO_SESSION')
      Promise.resolve().then(()=>refresh({...options,force:true})).catch(()=>{});
  }
  document.addEventListener('mantto:navigation',e=>{
    const d=e?.detail||{};
    if(d.route!=='instalaciones-administracion'){ghost.clear();clearPersonalCatalog_cor();return;}
    ensureContext_cor();
    if(!st.ready)return;
    const id=Number(d.payload?.id);
    if(!st.contract){
      refresh({force:true,recordId:Number.isSafeInteger(id)&&id>0?id:null}).catch(()=>{});
      return;
    }
    if(d.type==='open'&&Number.isSafeInteger(id)&&id>0&&confirmLeave())openRecord(id).catch(()=>{});
  });
  document.addEventListener('mantto:auth-ready',()=>refreshAfterContextSwitch_cor());
  document.addEventListener('mantto:view-user-changed',()=>refreshAfterContextSwitch_cor());
  document.addEventListener('mantto:session-expired',()=>resetSensitiveState_cor());
  document.addEventListener('mantto:permissions-updated',()=>{
    const id=st.selectedRecord?.id_ins_fl;
    refreshAfterContextSwitch_cor({recordId:id});
  });
  window.ManttoInstalacionesAdministracion_cor=Object.freeze({init,refresh,getAltaContext:getAltaContext_cor,loadPersonalCatalog:loadPersonalCatalog_cor,loadEditCatalog:loadEditCatalog_cor});
})();
