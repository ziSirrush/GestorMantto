(function(){
  'use strict';

  const VERSION_COR = '20261215-dashboard-junta-scroll-v001-20261221-dashboard-edicion-masiva-v001-20261231-dashboard-fabricacion-pendiente-v001-20261231-produccion-dinamica-v002';
  const API_BASE = (window.MANTTO_API_BASE || 'http://localhost:3001').replace(/\/$/, '');
  const AFL_CODE_COR = 'AFL';
  const AJUSTE_STATUS_COR = '06-A';
  function installationStatusStyle_cor(code){
    const palette=window.ManttoInstalacionesEstatus;
    const color=palette&&palette.color(code);
    return color?'--ins-status-color:'+color+';--ins-status-text:'+palette.textColor(code):'';
  }
  function installationStatusBadge_cor(code){
    const label=raw(code)||'—';
    const style=installationStatusStyle_cor(label);
    return style?'<span class="idb-cor-installation-status" style="'+style+'">'+esc(label)+'</span>':esc(label);
  }
  function installationEquipmentAccent_cor(reference,code){
    const label=esc(raw(reference)||'—');
    const style=installationStatusStyle_cor(code);
    return style?'<span class="idb-cor-equipment-stage" style="'+style+'">'+label+'</span>':label;
  }
  const DASHBOARD_CONFIG_KEY_PREFIX_COR = 'mantto:instalaciones-dashboard:config:v1:';
  const QUICK_EDIT_FIELDS_COR = Object.freeze({
    '01-SUS': Object.freeze({
      estatus:{ label:'Estatus', type:'select' },
      estatus_produccion:{ label:'Fabricación', type:'produccion' }
    }),
    '02-OC': Object.freeze({
      estatus:{ label:'Estatus', type:'select' },
      estatus_produccion:{ label:'Fabricación', type:'produccion' },
      fecha_posible_recepcion_cubo:{ label:'Posible recepción de cubo', type:'date' },
      comentarios_fl:{ label:'Comentario', type:'textarea' }
    }),
    '03-PM': Object.freeze({
      estatus:{ label:'Estatus', type:'select' },
      estatus_produccion:{ label:'Fabricación', type:'produccion' },
      fecha_posible_recepcion_cubo:{ label:'Posible recepción de cubo', type:'date' },
      comentarios_fl:{ label:'Comentario', type:'textarea' }
    }),
    '04-M': Object.freeze({
      estatus:{ label:'Estatus', type:'select' },
      subcontratista:{ label:'Subcontratista', type:'personal', field:'subcontratista' },
      comentarios_fl:{ label:'Comentario', type:'textarea' },
      evaluacion_subcontrato:{ label:'Evaluación Subcontrato', type:'fecha_pendiente' }
    }),
    '05-PA': Object.freeze({
      estatus:{ label:'Estatus', type:'select' },
      ajustador:{ label:'Ajustador', type:'personal', field:'ajustador' },
      fecha_posible_inicio_ajuste:{ label:'Posible inicio de Ajuste', type:'date' },
      comentarios_fl:{ label:'Comentario', type:'textarea' }
    }),
    '06-A': Object.freeze({
      estatus:{ label:'Estatus', type:'select' },
      fecha_inicio_ajuste:{ label:'Fecha Inicio Ajuste', type:'date' },
      fecha_fin_ajuste_planeado:{ label:'Fecha Fin Ajuste', type:'date' },
      fecha_fin_ajuste_modificado:{ label:'Fecha Fin Ajuste Modificado', type:'date' },
      ajustador:{ label:'Ajustador', type:'personal', field:'ajustador' },
      comentarios_fl:{ label:'Comentario', type:'textarea' }
    }),
    '07-PE': Object.freeze({
      estatus:{ label:'Estatus', type:'select' },
      comentarios_fl:{ label:'Comentario', type:'textarea' }
    }),
    '08-T': Object.freeze({
      estatus:{ label:'Estatus', type:'select' },
      comentarios_fl:{ label:'Comentario', type:'textarea' }
    })
  });

  const QUICK_EDIT_MISSING_COLUMNS_COR = Object.freeze({
    '02-OC': Object.freeze([
      ['Estatus','estatus','texto'],
      ['POSIBLE RECEPCIÓN DE CUBO','fecha_posible_recepcion_cubo','fecha']
    ]),
    '03-PM': Object.freeze([['Estatus','estatus','texto']]),
    '04-M': Object.freeze([['Estatus','estatus','texto']]),
    '05-PA': Object.freeze([
      ['Estatus','estatus','texto'],
      ['AJUSTADOR','ajustador','texto']
    ]),
    '06-A': Object.freeze([['Estatus','estatus','texto']]),
    '07-PE': Object.freeze([
      ['Estatus','estatus','texto'],
      ['COMENTARIO','comentarios_fl','comentario']
    ]),
    '08-T': Object.freeze([['COMENTARIO','comentarios_fl','comentario']])
  });


  // Columnas exclusivas de Modo Junta. Se agregan al final de la etapa
  // indicada y, si una columna ya existe en la definicion base, se mueve
  // al bloque final para conservar exactamente el orden funcional acordado.
  const MEETING_APPEND_COLUMNS_COR = Object.freeze({
    '04-M': Object.freeze([
      ['Minuta Revisión de Ajuste','fecha_minuta_revision_ajuste','fecha'],
      ['Liberado por Ajuste','fecha_liberacion_ajuste','texto'],
      ['Evaluación Subcontrato','evaluacion_subcontrato','fecha_pendiente']
    ]),
    '05-PA': Object.freeze([
      ['No. Pisos','numero_pisos','texto'],
      ['No. Desembarques','numero_desembarques','texto'],
      ['No. Puertas','numero_puertas','texto'],
      ['Capacidad (kg)','capacidad_kg','texto'],
      ['Revisión por Supervisor','fecha_revision_supervisor','fecha'],
      ['Revisión por Ajuste','fecha_minuta_revision_ajuste','fecha'],
      ['Liberado por Ajuste','fecha_liberacion_ajuste','texto'],
      ['CTI','fecha_cti','fecha'],
      ['Última Visita','fecha_visita','fecha'],
      ['Comentario','comentarios_fl','comentario'],
      ['Posible Inicio de Ajuste','fecha_posible_inicio_ajuste','fecha']
    ])
  });

  const PERMISSIONS_COR = Object.freeze({
    acceso_visual:'INSTALACIONES_DASHBOARD_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
    selector_ver:'INSTALACIONES_DASHBOARD_SELECTOR_SUPERVISORES_SELECTOR.VER',
    selector_filtrar:'INSTALACIONES_DASHBOARD_SELECTOR_SUPERVISORES_SELECTOR.FILTRAR',
    comentarios_ver:'INSTALACIONES_DASHBOARD_COMENTARIOS_JUNTA_LISTADO.VER',
    reporte_selector_ver:'INSTALACIONES_DASHBOARD_REPORTE_SECCION_SELECTOR.VER',
    reporte_selector_filtrar:'INSTALACIONES_DASHBOARD_REPORTE_SECCION_SELECTOR.FILTRAR',
    reporte_listado_ver:'INSTALACIONES_DASHBOARD_REPORTE_SECCION_LISTADO.VER',
    reporte_abrir_detalle:'INSTALACIONES_DASHBOARD_REPORTE_SECCION_LISTADO.ABRIR_DETALLE',
    reporte_editar:'INSTALACIONES_DASHBOARD_REPORTE_SECCION_LISTADO.EDITAR',
    proyectos_ver:'INSTALACIONES_DASHBOARD_PROYECTOS_ACTIVOS_LISTADO.VER',
    proyectos_abrir_detalle:'INSTALACIONES_DASHBOARD_PROYECTOS_ACTIVOS_LISTADO.ABRIR_DETALLE',
    aditivas_indicadores_ver:'INSTALACIONES_DASHBOARD_ADITIVAS_INDICADORES.VER',
    aditivas_pendientes_ver:'INSTALACIONES_DASHBOARD_ADITIVAS_PENDIENTES.VER',
    adeudos_ver:'INSTALACIONES_DASHBOARD_ADEUDOS_CONTRACTUALES_LISTADO.VER',
    adeudos_abrir_detalle:'INSTALACIONES_DASHBOARD_ADEUDOS_CONTRACTUALES_LISTADO.ABRIR_DETALLE'
  });

  const state = {
    ready:false,
    bound:false,
    loading:false,
    loaded:false,
    bootstrap:null,
    permissions:{},
    supervisors:[],
    specialFilters:[],
    sections:[],
    selectedSupervisors:[],
    afl:false,
    meetingMode:false,
    reportSections:[],
    vipOnly:false,
    summary:null,
    report:null,
    documentationPage:1,
    summaryRequest:0,
    reportRequest:0,
    pendingOpenReset:false,
    editor:null,
    bulk:null,
    bulkPending:false,
    personalCatalog:null,
    personalCatalogPromise:null,
    productionCatalogPromise:null,
    calendarMountRequest:0,
    calendarScopeKey:null
  };

  const $ = id => document.getElementById(id);
  const raw = value => value === null || value === undefined ? '' : String(value).trim();
  const esc = value => raw(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  function actorUserId_cor(){
    const auth = window.ManttoAuth || null;
    const actor = auth && typeof auth.getActorUser === 'function'
      ? auth.getActorUser()
      : (auth && typeof auth.getUser === 'function' ? auth.getUser() : null);
    const id = Number(actor && (actor.id_SB || actor.id));
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  function dashboardConfigKey_cor(){
    const userId = actorUserId_cor();
    return userId ? DASHBOARD_CONFIG_KEY_PREFIX_COR + userId : '';
  }

  function readDashboardConfig_cor(){
    const key = dashboardConfigKey_cor();
    if(!key) return null;
    try{
      const parsed = JSON.parse(localStorage.getItem(key) || 'null');
      return parsed && typeof parsed === 'object' ? parsed : null;
    }catch(_error){
      return null;
    }
  }

  function persistDashboardConfig_cor(){
    const key = dashboardConfigKey_cor();
    if(!key) return;
    const payload = {
      meetingMode:Boolean(state.meetingMode),
      selectedSupervisors:Array.isArray(state.selectedSupervisors) ? [...state.selectedSupervisors] : [],
      afl:Boolean(state.afl),
      reportSections:[...state.reportSections],
      vipOnly:Boolean(state.vipOnly),
      reportSection:state.reportSections[0]||'', // compatibilidad con frontend anterior
      updatedAt:new Date().toISOString()
    };
    try{ localStorage.setItem(key, JSON.stringify(payload)); }catch(_error){}
  }

  function restoreDashboardConfig_cor(){
    const config = readDashboardConfig_cor();
    if(!config) return false;
    state.meetingMode = config.meetingMode === true;
    state.selectedSupervisors = Array.isArray(config.selectedSupervisors)
      ? config.selectedSupervisors.map(raw).filter(Boolean)
      : [];
    state.afl = config.afl === true;
    state.reportSections = [...new Set((Array.isArray(config.reportSections)
      ? config.reportSections : [config.reportSection]).map(raw).filter(code => /^0[1-8]-[A-Z]+$/.test(code)))];
    state.vipOnly = config.vipOnly === true;
    return true;
  }

  function getView_cor(){ return $('view-instalaciones-dashboard'); }

  function authHeaders_cor(){
    return Object.assign(
      { Accept:'application/json' },
      window.ManttoAuth && window.ManttoAuth.authHeaders
        ? window.ManttoAuth.authHeaders()
        : {}
    );
  }

  async function fetchJson_cor(path){
    const response = await fetch(API_BASE + path, { headers:authHeaders_cor(), cache:'no-store' });
    const text = await response.text();
    let json = null;
    try{ json = text ? JSON.parse(text) : null; }
    catch(_error){ throw new Error('El backend respondió contenido no JSON.'); }
    if(!response.ok || (json && json.ok === false)){
      const error = new Error((json && (json.message || json.error)) || ('Error HTTP ' + response.status));
      error.status = response.status;
      error.code = json && json.code;
      throw error;
    }
    return json || {};
  }

  async function mutateJson_cor(path, method, body){
    if(window.ManttoAuth && typeof window.ManttoAuth.api === 'function'){
      return window.ManttoAuth.api(path, {
        method:method || 'PATCH',
        body:JSON.stringify(body || {})
      });
    }
    const headers = Object.assign({
      Accept:'application/json',
      'Content-Type':'application/json'
    }, authHeaders_cor());
    const response = await fetch(API_BASE + path, {
      method:method || 'PATCH',
      credentials:'include',
      headers,
      body:JSON.stringify(body || {})
    });
    const text = await response.text();
    let json = null;
    try{ json = text ? JSON.parse(text) : null; }
    catch(_error){ throw new Error('El backend respondió contenido no JSON.'); }
    if(!response.ok || (json && json.ok === false)){
      const error = new Error((json && (json.message || json.error)) || ('Error HTTP ' + response.status));
      error.status = response.status;
      error.code = json && json.code;
      throw error;
    }
    return json || {};
  }

  async function loadHtml_cor(){
    const view = getView_cor();
    if(!view) throw new Error('No existe la vista view-instalaciones-dashboard.');
    if(view.dataset.idbCorReady === '1') return view;
    const response = await fetch(
      './modules/instalaciones-dashboard/instalaciones-dashboard_cor.html?v=' + VERSION_COR,
      { cache:'no-store' }
    );
    if(!response.ok) throw new Error('No se pudo cargar la vista Dashboard de Instalaciones.');
    view.innerHTML = await response.text();
    view.dataset.idbCorReady = '1';
    return view;
  }

  function hasPermission_cor(key){
    if(state.permissions[key] !== true) return false;
    const code = PERMISSIONS_COR[key];
    if(!code || !window.ManttoPermissions || typeof window.ManttoPermissions.state !== 'function') return true;
    const effective = window.ManttoPermissions.state(code);
    if(!effective || effective.exists !== true) return true;
    return effective.efectivo === true;
  }

  function normalizePermissions_cor(source){
    const incoming = source && typeof source === 'object' ? source : {};
    return Object.keys(PERMISSIONS_COR).reduce((result, key) => {
      result[key] = incoming[key] === true;
      return result;
    }, {});
  }

  function applyPermissions_cor(){
    if(window.ManttoPermissions && typeof window.ManttoPermissions.apply === 'function'){
      window.ManttoPermissions.apply(getView_cor() || document);
    }
    const selector = $('idb-cor-supervisor-chips');
    if(selector) selector.classList.toggle('idb-cor-loading', !hasPermission_cor('selector_filtrar'));
    const sectionButtons = $('idb-cor-section-buttons');
    if(sectionButtons){
      sectionButtons.querySelectorAll('button').forEach(button=>{
        button.disabled = !canFilterSections_cor() || (state.afl && button.dataset.sectionCode !== 'VIP');
      });
    }
  }

  function setLoading_cor(value){
    state.loading = Boolean(value);
    const view = getView_cor();
    if(view) view.classList.toggle('idb-cor-loading', state.loading);
    const refresh = $('idb-cor-refresh');
    if(refresh) refresh.disabled = state.loading;
    applyPermissions_cor();
  }

  function setStatus_cor(message){
    const el = $('idb-cor-status');
    if(el) el.textContent = message || '';
  }

  function formatDate_cor(value){
    const text = raw(value);
    if(!text || text === '-' || text === '.') return '—';
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(iso) return iso[3] + '/' + iso[2] + '/' + iso[1];
    return text;
  }

  function formatDateTime_cor(value){
    const text = raw(value);
    if(!text) return '—';
    return window.ManttoHumanTime&&typeof window.ManttoHumanTime.formatDateTime==='function'
      ? window.ManttoHumanTime.formatDateTime(value,{fallback:formatDate_cor(text)})
      : formatDate_cor(text);
  }

  function formatPct_cor(value){
    if(value === null || value === undefined || value === '' || value === '-') return '—';
    const text = String(value).trim();
    if(text.includes('%')) return text;
    const parsed = Number(String(value).replace(',', '.'));
    if(!Number.isFinite(parsed)) return text;
    const pct = parsed <= 1 ? parsed * 100 : parsed;
    return Math.round(pct) + '%';
  }

  function formatAmount_cor(value){
    const number = Number(value);
    if(!Number.isFinite(number)) return '—';
    return new Intl.NumberFormat('es-MX', { minimumFractionDigits:2, maximumFractionDigits:2 }).format(number);
  }

  function formatInteger_cor(value){
    const number = Number(value);
    return Number.isFinite(number) ? new Intl.NumberFormat('es-MX', { maximumFractionDigits:0 }).format(number) : '0';
  }

  function validUniverse_cor(){ return state.afl || state.selectedSupervisors.length > 0; }

  function currentAfl_cor(){
    return state.specialFilters.find(item => raw(item.codigo).toUpperCase() === AFL_CODE_COR) || null;
  }

  function selectedText_cor(){
    const parts = [];
    if(state.afl){
      const afl = currentAfl_cor();
      parts.push(afl && afl.etiqueta ? afl.etiqueta : 'AFL · Alejandro Flores');
    }
    if(state.selectedSupervisors.length) parts.push(state.selectedSupervisors.join(', '));
    if(!parts.length) return 'Selecciona uno o más supervisores para comenzar.';
    return parts.join(' + ') + (state.afl ? ' · solo equipos activos en Ajuste' : '');
  }

  function updateModeUi_cor(){
    const normal = $('idb-cor-mode-normal');
    const junta = $('idb-cor-mode-junta');
    if(normal){ normal.classList.toggle('active', !state.meetingMode); normal.setAttribute('aria-pressed', state.meetingMode ? 'false' : 'true'); }
    if(junta){ junta.classList.toggle('active', state.meetingMode); junta.setAttribute('aria-pressed', state.meetingMode ? 'true' : 'false'); }

    const comments = $('idb-cor-comments-card');
    const projects = $('idb-cor-projects-card');
    const documentation = $('idb-cor-documentation-card');
    if(comments) comments.classList.toggle('idb-cor-hidden-by-junta', state.meetingMode);
    if(projects) projects.classList.toggle('idb-cor-hidden-by-junta', state.meetingMode);
    if(documentation) documentation.hidden = !state.meetingMode || !validUniverse_cor();
  }

  function calendarAllowed_cor(){
    const route=window.ManttoRouter?.getCurrent?.()?.route;
    return state.ready&&validUniverse_cor()&&effectiveReportSections_cor().includes(AJUSTE_STATUS_COR)&&
      hasPermission_cor('acceso_visual')&&hasPermission_cor('reporte_listado_ver')&&
      (!route||route==='instalaciones-dashboard');
  }
  function disposeAdjustersCalendar_cor(reset=false){
    state.calendarMountRequest+=1;
    state.calendarScopeKey=null;
    const card=$('idb-cor-adjusters-card');
    if(card)card.hidden=true;
    window.ManttoInstalacionesCalendarioAjustadores_cor?.dispose({reset});
  }
  async function syncAdjustersCalendar_cor(refresh=false){
    const card=$('idb-cor-adjusters-card');
    const calendar=window.ManttoInstalacionesCalendarioAjustadores_cor;
    if(!card||!calendar)return;
    if(!calendarAllowed_cor()){disposeAdjustersCalendar_cor();return;}
    // AFL fuerza 06-A y muestra todos los ajustadores autorizados, incluso
    // si también hay supervisores ordinarios activos. VIP no amplía el filtro.
    const supervisors=state.afl?null:[...new Set(state.selectedSupervisors.map(code=>raw(code).toUpperCase()).filter(Boolean))].sort();
    const key=JSON.stringify(supervisors);
    if(key!==state.calendarScopeKey){card.hidden=true;state.calendarScopeKey=key;}
    const ticket=++state.calendarMountRequest;
    try{
      const allowed=await calendar.mount({refresh,supervisors});
      if(ticket===state.calendarMountRequest&&calendarAllowed_cor())card.hidden=allowed!==true;
    }catch(_error){
      if(ticket===state.calendarMountRequest)disposeAdjustersCalendar_cor();
    }
  }

  function updateSelectionUi_cor(){
    const count = $('idb-cor-selection-count');
    const text = $('idb-cor-selection-text');
    const regularCount = state.selectedSupervisors.length;
    const total = regularCount + (state.afl ? 1 : 0);
    if(count) count.textContent = total + (total === 1 ? ' seleccionado' : ' seleccionados');
    if(text) text.textContent = selectedText_cor();

    const empty = $('idb-cor-empty-selection');
    const results = $('idb-cor-results');
    if(empty) empty.hidden = validUniverse_cor();
    if(results) results.hidden = !validUniverse_cor();
    updateModeUi_cor();
  }

  function renderSupervisorChips_cor(){
    const host = $('idb-cor-supervisor-chips');
    if(!host) return;

    const allSelected = state.supervisors.length > 0 && state.selectedSupervisors.length === state.supervisors.length;
    let html = '<button type="button" class="idb-cor-chip all' + (allSelected && !state.afl ? ' active' : '') + '" data-supervisor-all="1">Todos</button>';

    html += state.supervisors.map(item => {
      const code = raw(item.supervisor);
      const active = state.selectedSupervisors.includes(code);
      return '<button type="button" class="idb-cor-chip' + (active ? ' active' : '') + '" data-supervisor="' + esc(code) + '">' +
        '<span>' + esc(code) + '</span><small>' + esc(formatInteger_cor(item.total_equipos)) + '</small></button>';
    }).join('');

    const afl = currentAfl_cor();
    if(afl){
      html += '<button type="button" class="idb-cor-chip afl' + (state.afl ? ' active' : '') + '" data-special-filter="AFL" title="Alejandro Flores · equipos activos en Ajuste">' +
        '<span>' + esc(afl.etiqueta || 'AFL · Alejandro Flores') + '</span><small>' + esc(formatInteger_cor(afl.total_equipos)) + '</small></button>';
    }

    host.innerHTML = html;
    bindSupervisorChips_cor();
    updateSelectionUi_cor();
  }

  function canFilterSections_cor(){
    return !state.loading && hasPermission_cor('reporte_selector_ver') &&
      hasPermission_cor('reporte_selector_filtrar') && hasPermission_cor('reporte_listado_ver');
  }

  function effectiveReportSections_cor(){
    return state.afl ? [AJUSTE_STATUS_COR] : state.reportSections;
  }

  function hasReportSelection_cor(){
    return effectiveReportSections_cor().length>0 || state.vipOnly;
  }

  function renderSectionButtons_cor(){
    const host = $('idb-cor-section-buttons');
    const help = $('idb-cor-report-help');
    const scope = $('idb-cor-report-scope');
    if(!host)return;
    const valid=new Set(state.sections.map(section=>raw(section.codigo)));
    state.reportSections=state.reportSections.filter(code=>valid.has(code));
    const selected=effectiveReportSections_cor();
    const button=(code,label,active,style,disabled)=>
      '<button type="button" class="idb-cor-section-btn'+(active?' active':'')+
      (code==='VIP'?' vip':'')+'" data-section-code="'+esc(code)+'" aria-label="'+esc(label)+
      '" title="'+esc(label)+'" aria-pressed="'+String(active)+'"'+
      (style?' style="'+style+'"':'')+(disabled?' disabled':'')+
      ' data-permission-code="INSTALACIONES_DASHBOARD_REPORTE_SECCION_SELECTOR.FILTRAR" data-permission-behavior="disable">'+esc(code)+'</button>';
    const disabled=!canFilterSections_cor();
    host.innerHTML=state.sections.map(section=>{
      const code=raw(section.codigo);
      return button(code,code+' · '+section.nombre,selected.includes(code),
        installationStatusStyle_cor(code),disabled||state.afl);
    }).join('')+button('VIP','VIP · Solo clientes VIP',state.vipOnly,'',disabled);
    if(help)help.textContent=state.afl
      ? 'AFL conserva únicamente 06-A; VIP permite limitar ese resultado.'
      : 'Selecciona una o varias etapas. VIP restringe a los clientes VIP de los supervisores seleccionados.';
    if(scope){
      const notes=[];
      if(state.afl)notes.push('AFL activo · Estatus 06-A · activo = 1'+
        (state.selectedSupervisors.length?' · supervisores: '+state.selectedSupervisors.join(', '):' · todos los supervisores del filtro AFL'));
      if(state.vipOnly)notes.push('VIP activo · solo equipos con CLIENTES VIP registrado'+
        (!state.afl&&!state.reportSections.length?' · todas las etapas':''));
      scope.hidden=!notes.length;
      scope.textContent=notes.join(' · ');
    }
  }

  function clearReport_cor(){
    clearBulk_cor();
    state.reportRequest+=1;
    state.report=null;
    closeCellEditor_cor();
    const host=$('idb-cor-report-result');
    if(host)host.innerHTML='<div class="idb-cor-empty idb-cor-inline-empty"><span aria-hidden="true">📋</span><strong>Sin sección consultada</strong><p>Selecciona una o varias etapas o VIP.</p></div>';
  }

  function toggleReportSection_cor(code){
    if(!canFilterSections_cor())return false;
    if(code==='VIP')state.vipOnly=!state.vipOnly;
    else{
      if(state.afl||!state.sections.some(section=>section.codigo===code))return false;
      state.reportSections=state.reportSections.includes(code)
        ? state.reportSections.filter(item=>item!==code)
        : [...state.reportSections,code].sort();
    }
    closeCellEditor_cor();
    renderSectionButtons_cor();
    persistDashboardConfig_cor();
    void syncAdjustersCalendar_cor();
    if(hasReportSelection_cor()&&validUniverse_cor())void loadReport_cor();
    else clearReport_cor();
    return true;
  }

  function applyBootstrap_cor(response){
    state.bootstrap = response;
    state.permissions = normalizePermissions_cor(response && response.permissions);
    state.supervisors = Array.isArray(response && response.supervisors) ? response.supervisors : [];
    state.specialFilters = Array.isArray(response && response.special_filters) ? response.special_filters : [];
    state.sections = Array.isArray(response && response.sections) ? response.sections : [];

    const validCodes = new Set(state.supervisors.map(item => raw(item.supervisor)));
    state.selectedSupervisors = state.selectedSupervisors.filter(code => validCodes.has(code));
    if(!currentAfl_cor()) state.afl = false;

    renderSupervisorChips_cor();
    renderSectionButtons_cor();
    applyPermissions_cor();
    persistDashboardConfig_cor();
  }

  function queryParams_cor(includeSection){
    const params = new URLSearchParams();
    if(state.selectedSupervisors.length) params.set('supervisores', state.selectedSupervisors.join(','));
    if(state.afl){
      params.set('filtro_especial', AFL_CODE_COR);
      params.set('ajuste_activo', '1');
    }
    if(state.meetingMode){
      params.set('modo_junta', '1');
      params.set('documentacion_page', String(state.documentationPage || 1));
    }
    if(includeSection){
      const selected=effectiveReportSections_cor();
      if(selected.length){
        params.set('secciones',selected.join(','));
        if(selected.length===1&&!state.vipOnly)params.set('seccion',selected[0]);
      }
      if(state.vipOnly)params.set('vip','1');
    }
    return params;
  }

  function emptyRow_cor(colspan, message){
    return '<tr><td colspan="' + colspan + '" class="idb-cor-muted">' + esc(message) + '</td></tr>';
  }

  function openEquipment_cor(project, reference){
    const p = raw(project);
    const r = raw(reference);
    if(!p || !r || !hasPermission_cor('reporte_abrir_detalle')) return;
    const key = p + '|||' + r;
    if(window.ManttoRouter && typeof window.ManttoRouter.open === 'function'){
      window.ManttoRouter.open('detalle', { type:'equipo', id:key, source:'instalaciones-dashboard', projectName:p, referencia_sitio:r });
      return;
    }
    if(window.ManttoDetails && typeof window.ManttoDetails.openEquipo === 'function') window.ManttoDetails.openEquipo(key);
  }

  function openProject_cor(project){
    const name = raw(project);
    if(!name) return;
    const options={template:'cliente-unificado',source:'instalaciones-dashboard',projectName:name};
    if(window.ManttoDetails && typeof window.ManttoDetails.openProyecto === 'function'){
      window.ManttoDetails.openProyecto(name,options);
      return;
    }
    if(window.ManttoRouter && typeof window.ManttoRouter.open === 'function'){
      window.ManttoRouter.open('detalle', Object.assign({type:'proyecto',id:name},options));
    }
  }

  function renderComments_cor(block){
    const card = $('idb-cor-comments-card');
    if(!card) return;
    card.hidden = !hasPermission_cor('comentarios_ver');
    card.classList.toggle('idb-cor-hidden-by-junta', state.meetingMode);
    const rows = block && Array.isArray(block.rows) ? block.rows : [];
    const total = $('idb-cor-comments-total');
    if(total) total.textContent = formatInteger_cor(rows.length);
    const body = $('idb-cor-comments-body');
    if(!body) return;
    if(!rows.length){ body.innerHTML = emptyRow_cor(6, state.meetingMode ? 'Oculto en Modo Junta.' : 'Sin comentarios registrados para este universo.'); return; }
    body.innerHTML = rows.map(row => {
      return '<tr>' +
        '<td>' + esc(row.semana_iso || '—') + '</td>' +
        '<td>' + esc(row.proyecto || '—') + '</td>' +
        '<td>' + esc(row.referencia_sitio || '—') + '</td>' +
        '<td>' + esc(row.comentario || '—') + '</td>' +
        '<td>' + esc(row.responsables || '—') + '</td>' +
        '<td>' + esc(formatDateTime_cor(row.fecha_creacion)) + '</td></tr>';
    }).join('');
  }

  function renderProjects_cor(block){
    const card = $('idb-cor-projects-card');
    if(!card) return;
    card.hidden = !hasPermission_cor('proyectos_ver');
    card.classList.toggle('idb-cor-hidden-by-junta', state.meetingMode);
    const rows = block && Array.isArray(block.rows) ? block.rows : [];
    const total = $('idb-cor-projects-total');
    if(total) total.textContent = formatInteger_cor(rows.length);
    const help = $('idb-cor-projects-help');
    if(help) help.textContent = state.afl ? 'Proyectos con equipos activos en Ajuste dentro del universo seleccionado.' : 'Proyectos activos vinculados al universo de supervisores seleccionado.';
    const body = $('idb-cor-projects-body');
    if(!body) return;
    if(!rows.length){ body.innerHTML = emptyRow_cor(7, state.meetingMode ? 'Oculto en Modo Junta.' : 'Sin proyectos activos para este universo.'); return; }
    const canOpen = hasPermission_cor('proyectos_abrir_detalle');
    body.innerHTML = rows.map(row => '<tr' + (canOpen && raw(row.proyecto) ? ' class="idb-cor-clickable" data-project="' + esc(row.proyecto) + '"' : '') + '>' +
      '<td>' + esc(row.proyecto || '—') + '</td><td>' + esc(row.id_proyecto || '—') + '</td><td>' + esc(row.ciudad || '—') + '</td>' +
      '<td>' + esc(row.estado || '—') + '</td><td>' + esc(formatInteger_cor(row.total_equipos)) + '</td><td>' + esc(row.asesor || '—') + '</td><td>' + esc(row.supervisores || '—') + '</td></tr>').join('');
  }

  function renderAditivas_cor(block){
    const card = $('idb-cor-aditivas-card');
    if(!card) return;
    const allowedIndicators = block && block.allowed_indicadores === true && hasPermission_cor('aditivas_indicadores_ver');
    const allowedPending = block && block.allowed_pendientes === true && hasPermission_cor('aditivas_pendientes_ver');
    card.hidden = !allowedIndicators && !allowedPending;
    if(card.hidden) return;

    const kpis = $('idb-cor-aditivas-kpis');
    const note = $('idb-cor-aditivas-note');
    const body = $('idb-cor-aditivas-body');

    if(block.available !== true){
      if(kpis){ kpis.hidden = true; kpis.innerHTML = ''; }
      if(note){
        const route = raw(block.source_route);
        note.textContent = (block.message || 'La fuente de Aditivas de Cobranza Corellian aún no está creada.') + (route ? ' Ruta reservada: ' + route : '');
      }
      if(body) body.innerHTML = emptyRow_cor(5, 'Pendiente de integración con Cobranza Corellian. No se consultan datos de United.');
      return;
    }

    const indicators = block && block.indicadores ? block.indicadores : {};
    if(kpis){
      kpis.hidden = !allowedIndicators;
      kpis.innerHTML = allowedIndicators
        ? '<article class="idb-cor-kpi info"><span>Total Aditivas</span><strong>' + esc(formatAmount_cor(indicators.total)) + '</strong></article>' +
          '<article class="idb-cor-kpi warning"><span>Pendiente</span><strong>' + esc(formatAmount_cor(indicators.pendiente)) + '</strong></article>' +
          '<article class="idb-cor-kpi"><span>Registros relacionados</span><strong>' + esc(formatInteger_cor(block.total_registros)) + '</strong></article>'
        : '';
    }
    if(note) note.textContent = block && block.note ? block.note : 'Fuente: Cobranza Corellian.';
    if(!body) return;
    const rows = allowedPending && Array.isArray(block.pendientes) ? block.pendientes : [];
    body.innerHTML = rows.length ? rows.map(row => '<tr>' +
      '<td>' + esc(row.proyecto || '—') + '</td><td>' + esc(row.concepto || '—') + '</td><td>' + esc(row.ov || '—') + '</td><td>' + esc(row.no_factura || '—') + '</td><td class="idb-cor-money">' + esc(formatAmount_cor(row.pendiente)) + '</td></tr>').join('') : emptyRow_cor(5, 'Sin Aditivas pendientes para el universo seleccionado.');
  }

  function renderDebt_cor(block){
    const card = $('idb-cor-debt-card');
    if(!card) return;
    const allowed = block && block.allowed === true && hasPermission_cor('adeudos_ver');
    card.hidden = !allowed;
    if(card.hidden) return;
    const content = $('idb-cor-debt-content');
    if(!content) return;
    if(block.supported !== true){
      const route = raw(block.source_route);
      content.innerHTML = '<div class="idb-cor-note idb-cor-note-warning"><strong>Cobranza Corellian pendiente de integración.</strong><br>' + esc(block.message || 'La tabla fuente aún no está creada.') + (route ? '<br><small>Ruta reservada: ' + esc(route) + '</small>' : '') + '</div>';
      return;
    }
    const rows = Array.isArray(block.rows) ? block.rows : [];
    const canOpen = hasPermission_cor('adeudos_abrir_detalle');
    content.innerHTML = '<div class="idb-cor-table-wrap"><table class="idb-cor-table"><thead><tr><th>Proyecto</th><th>Moneda</th><th>Pendiente contractual</th></tr></thead><tbody>' +
      (rows.length ? rows.map(row => '<tr' + (canOpen && raw(row.proyecto) ? ' class="idb-cor-clickable" data-project="' + esc(row.proyecto) + '"' : '') + '><td>' + esc(row.proyecto || '—') + '</td><td>' + esc(row.moneda || '—') + '</td><td class="idb-cor-money">' + esc(formatAmount_cor(row.pendiente)) + '</td></tr>').join('') : emptyRow_cor(3, 'Sin adeudos contractuales.')) +
      '</tbody></table></div>';
  }

  function quickEditConfig_cor(sectionCode, field){
    if(!field || ['dias_restantes','dias_sin_visita','dias_sin_ccnr'].includes(field)) return null;
    const section = reportSectionsFromResponse_cor(state.report).find(item=>raw(item.codigo)===raw(sectionCode));
    if(!section) return null;
    const fixed = [
      ['Ciudad','ciudad','texto'],
      ['Supervisor','supervisor_fl','texto'],
      ['Asesor','vendedor','texto']
    ];
    const column = fixed.concat(reportColumns_cor(section)).find(item => Array.isArray(item) && (
      item[1] === field || (Array.isArray(item[1]) && item[1].includes(field))
    ));
    if(!column) return null;
    const existing = QUICK_EDIT_FIELDS_COR[sectionCode] && QUICK_EDIT_FIELDS_COR[sectionCode][field];
    if(existing) return existing;
    return {
      label: column[0],
      type: column[2] === 'fecha' ? 'date' : column[2] === 'pct' ? 'percent' :
        column[2] === 'comentario' ? 'textarea' : 'text'
    };
  }

  function reportColumns_cor(section){
    let base = Array.isArray(section && section.columnas)
      ? section.columnas.map(item => Array.isArray(item) ? [item[0], item[1], item[2]] : item)
      : [];
    const sectionCode = raw(section && section.codigo);
    if(sectionCode === '06-A'){
      const technical = [
        ['No. Pisos','numero_pisos','texto'],
        ['No. Desembarques','numero_desembarques','texto'],
        ['No. Puertas','numero_puertas','texto'],
        ['Capacidad (kg)','capacidad_kg','texto']
      ];
      const fields = new Set(technical.map(item => item[1]));
      base = base.filter(item => !fields.has(item[1]));
      const commentIndex = base.findIndex(item => item[1] === 'comentarios_fl');
      base.splice(commentIndex < 0 ? base.length : commentIndex + 1, 0, ...technical);
    }
    const existing = new Set();
    base.forEach(item => {
      if(Array.isArray(item) && typeof item[1] === 'string') existing.add(item[1]);
    });

    // Estatus es una columna exclusiva de Modo Junta.
    // Fuera de Modo Junta se conserva exactamente la tabla original del reporte.
    if(!state.meetingMode) return base;

    const withStatus = existing.has('estatus')
      ? base
      : [['Estatus','estatus','texto']].concat(base);
    existing.add('estatus');

    const editable = QUICK_EDIT_FIELDS_COR[sectionCode];
    if(!editable) return withStatus;

    // 04-M y 05-PA tienen columnas adicionales exclusivas de Modo Junta.
    // Las columnas repetidas se retiran de la base y se reinsertan al final
    // para respetar el orden exacto solicitado sin duplicarlas.
    const meetingAppend = Array.isArray(MEETING_APPEND_COLUMNS_COR[sectionCode])
      ? MEETING_APPEND_COLUMNS_COR[sectionCode]
      : [];
    let meetingColumns = withStatus;
    if(meetingAppend.length){
      const appendFields = new Set(meetingAppend.map(item => item[1]));
      meetingColumns = withStatus.filter(item => !(
        Array.isArray(item) && typeof item[1] === 'string' && appendFields.has(item[1])
      ));
      meetingColumns = meetingColumns.concat(meetingAppend.map(item => [item[0], item[1], item[2]]));
    }
    if(sectionCode === '05-PA'){
      const commentIndex = meetingColumns.findIndex(item => item[1] === 'comentarios_fl');
      if(commentIndex >= 0){
        const [comment] = meetingColumns.splice(commentIndex, 1);
        const statusIndex = meetingColumns.findIndex(item => item[1] === 'estatus');
        meetingColumns.splice(statusIndex + 1, 0, comment);
      }
    }

    const currentFields = new Set();
    meetingColumns.forEach(item => {
      if(Array.isArray(item) && typeof item[1] === 'string') currentFields.add(item[1]);
    });
    const additions = Array.isArray(QUICK_EDIT_MISSING_COLUMNS_COR[sectionCode])
      ? QUICK_EDIT_MISSING_COLUMNS_COR[sectionCode]
      : [];
    const rest = [];
    additions.forEach(item => {
      if(currentFields.has(item[1])) return;
      rest.push(item);
      currentFields.add(item[1]);
    });
    return meetingColumns.concat(rest);
  }

  function dateInputValue_cor(value){
    const text = raw(value);
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? match[1] + '-' + match[2] + '-' + match[3] : '';
  }

  function personalEditorAllowed_cor(){
    const current=window.ManttoRouter?.getCurrent?.();
    return state.meetingMode && hasPermission_cor('reporte_editar') &&
      hasPermission_cor('reporte_listado_ver') && !window.ManttoAuth?.isViewingAs?.() &&
      (!current?.route || current.route==='instalaciones-dashboard');
  }

  function clearPersonalCatalog_cor(){
    state.personalCatalog=null;
    state.personalCatalogPromise=null;
    state.productionCatalogPromise=null;
    if(state.editor && ['ajustador','subcontratista','estatus_produccion'].includes(state.editor.field))closeCellEditor_cor();
  }

  async function loadPersonalCatalog_cor(){
    if(!personalEditorAllowed_cor())throw new Error('Edición de personal no autorizada.');
    const shared=window.ManttoInstalacionesPersonalSelectores_cor;
    if(!shared)throw new Error('Selector de personal no disponible. Actualiza la aplicación.');
    if(state.personalCatalog)return state.personalCatalog;
    if(state.personalCatalogPromise)return state.personalCatalogPromise;
    const params=queryParams_cor(false);
    const pending=fetchJson_cor('/api/instalaciones/dashboard/catalogos-edicion/personal?'+params.toString()).then(data=>{
      if(state.personalCatalogPromise!==pending||!personalEditorAllowed_cor())
        throw new Error('El contexto de edición cambió.');
      state.personalCatalog=shared.assertPersonalCatalog_cor(data);
      return state.personalCatalog;
    });
    state.personalCatalogPromise=pending;
    try{return await pending;}finally{
      if(state.personalCatalogPromise===pending)state.personalCatalogPromise=null;
    }
  }

  async function populatePersonalEditor_cor(context,config){
    const stillCurrent=()=>state.editor===context&&state.report===context.reportRef&&
      context.cell.isConnected&&personalEditorAllowed_cor();
    try{
      const data=await loadPersonalCatalog_cor();
      if(!stillCurrent())return;
      const shared=window.ManttoInstalacionesPersonalSelectores_cor;
      if(!shared.personalValues_cor(context.field,data))
        throw new Error('El catálogo de iniciales no está disponible.');
      const editor=$('idb-cor-cell-editor');
      const control=$('idb-cor-cell-editor-control');
      const save=editor?.querySelector('[data-idb-cor-editor-save]');
      const note=editor?.querySelector('[data-idb-cor-editor-note]');
      if(!control||!save)return;
      control.innerHTML=shared.personalOptions_cor(context.field,data,context.previousValue,esc);
      control.disabled=false;
      control.removeAttribute('aria-busy');
      save.disabled=false;
      if(note)note.textContent='Selecciona personal activo. El valor histórico se conserva hasta que lo cambies.';
      control.focus();
      positionCellEditor_cor();
    }catch(error){
      if(!stillCurrent())return;
      const editor=$('idb-cor-cell-editor');
      const note=editor?.querySelector('[data-idb-cor-editor-note]');
      const control=$('idb-cor-cell-editor-control');
      if(control)control.removeAttribute('aria-busy');
      if(note)note.textContent=error.message||'No se pudo cargar el catálogo de personal.';
      setStatus_cor('Catálogo de personal no disponible; no se modificó el equipo.');
      positionCellEditor_cor();
    }
  }

  // Estatus de producción: valores del filtro de Administración; "Sin asignar" = vacío.
  function productionOptions_cor(list, current){
    const value = raw(current);
    const items = Array.isArray(list) ? list.slice() : [];
    const previous=value&&!items.some(item => item.value === value);
    return '<option value="">Sin asignar</option>' +
      (previous?'<option value="'+esc(value)+'" selected disabled>'+esc(value)+' (valor anterior)</option>':'') +
      items.map(item =>
      '<option value="' + esc(item.value) + '"' + (item.value === value ? ' selected' : '') + '>' + esc(item.label) + '</option>'
    ).join('');
  }

  async function loadProductionCatalog_cor(){
    if(!personalEditorAllowed_cor())throw new Error('Edición de producción no autorizada.');
    if(state.productionCatalogPromise) return state.productionCatalogPromise;
    const pending = fetchJson_cor('/api/instalaciones/dashboard/catalogos-edicion/estatus-produccion?' + queryParams_cor(false).toString()).then(data => {
      if(state.productionCatalogPromise!==pending||!personalEditorAllowed_cor())throw new Error('El contexto de edición cambió.');
      if(!Array.isArray(data && data.estatus_produccion)) throw new Error('Catálogo de estatus de producción no disponible.');
      return data.estatus_produccion;
    });
    state.productionCatalogPromise = pending;
    try{ return await pending; }finally{
      if(state.productionCatalogPromise === pending) state.productionCatalogPromise = null;
    }
  }

  async function populateProductionEditor_cor(context){
    const stillCurrent = () => state.editor === context && state.report === context.reportRef &&
      context.cell.isConnected && hasPermission_cor('reporte_editar');
    try{
      const list = await loadProductionCatalog_cor();
      if(!stillCurrent()) return;
      const editor = $('idb-cor-cell-editor');
      const control = $('idb-cor-cell-editor-control');
      const save = editor && editor.querySelector('[data-idb-cor-editor-save]');
      const note = editor && editor.querySelector('[data-idb-cor-editor-note]');
      if(!control || !save) return;
      control.innerHTML = productionOptions_cor(list, context.previousValue);
      control.disabled = false;
      control.removeAttribute('aria-busy');
      save.disabled = false;
      if(note) note.textContent = 'Selecciona un estatus. "Sin asignar" deja el campo vacío.';
      control.focus();
      positionCellEditor_cor();
    }catch(error){
      if(!stillCurrent()) return;
      const editor = $('idb-cor-cell-editor');
      const note = editor && editor.querySelector('[data-idb-cor-editor-note]');
      const control = $('idb-cor-cell-editor-control');
      if(control) control.removeAttribute('aria-busy');
      if(note) note.textContent = error.message || 'No se pudo cargar el catálogo de estatus.';
      setStatus_cor('Catálogo de estatus de producción no disponible; no se modificó el equipo.');
      positionCellEditor_cor();
    }
  }

  // Evaluación de Subcontrato: fecha + casilla Pendiente. Pendiente solo desactiva el calendario;
  // no cambia el dato guardado. Un valor que no es fecha ISO se muestra con Pendiente marcado.
  function pendienteFechaParts_cor(value){
    const text = raw(value);
    if(!text) return { date:'', pendiente:false };
    if(/^\d{4}-\d{2}-\d{2}$/.test(text)) return { date:text, pendiente:false };
    return { date:'', pendiente:true };
  }

  function bindPendienteFecha_cor(root, onChange){
    const check = root && root.querySelector('[data-idb-pendiente-check]');
    const date = root && root.querySelector('input[type="date"]');
    if(!check || !date) return;
    check.addEventListener('change', () => {
      date.disabled = check.checked;
      if(onChange) onChange(check.checked);
    });
  }

  function editorControl_cor(config, value){
    const current = raw(value);
    if(config.type === 'produccion'){
      return '<select id="idb-cor-cell-editor-control" class="idb-cor-cell-editor-control" disabled aria-busy="true"><option selected disabled>' + esc('Consultando estatus...') + '</option></select>';
    }
    if(config.type === 'fecha_pendiente'){
      const parts = pendienteFechaParts_cor(value);
      return '<div class="idb-cor-pendiente-fecha">' +
        '<input id="idb-cor-cell-editor-control" class="idb-cor-cell-editor-control" type="date" value="' + esc(parts.date) + '"' + (parts.pendiente ? ' disabled' : '') + '>' +
        '<label class="idb-cor-pendiente-check"><input type="checkbox" data-idb-pendiente-check' + (parts.pendiente ? ' checked' : '') + '> Pendiente</label>' +
        '</div>';
    }
    if(config.type === 'personal'){
      const shared=window.ManttoInstalacionesPersonalSelectores_cor;
      const options=shared?shared.personalOptions_cor(config.field,state.personalCatalog,value,esc):
        '<option selected disabled>'+esc(current||'Consultando personal...')+'</option>';
      return '<select id="idb-cor-cell-editor-control" class="idb-cor-cell-editor-control" disabled aria-busy="true">'+options+'</select>';
    }
    if(config.type === 'select'){
      const options = state.sections.map(section => {
        const code = raw(section.codigo);
        const label = code + (section.nombre ? ' · ' + section.nombre : '');
        return '<option value="' + esc(code) + '"' + (code === current ? ' selected' : '') + '>' + esc(label) + '</option>';
      }).join('');
      return '<select id="idb-cor-cell-editor-control" class="idb-cor-cell-editor-control">' + options + '</select>';
    }
    if(config.type === 'date'){
      return '<input id="idb-cor-cell-editor-control" class="idb-cor-cell-editor-control" type="date" value="' + esc(dateInputValue_cor(value)) + '">';
    }
    if(config.type === 'textarea'){
      return '<textarea id="idb-cor-cell-editor-control" class="idb-cor-cell-editor-control idb-cor-cell-editor-textarea" rows="4">' + esc(current) + '</textarea>';
    }
    return '<input id="idb-cor-cell-editor-control" class="idb-cor-cell-editor-control" type="text" value="' + esc(current) + '">';
  }

  function closeCellEditor_cor(){
    const editor = $('idb-cor-cell-editor');
    if(editor) editor.remove();
    const root = getView_cor();
    if(root) root.querySelectorAll('.idb-cor-cell-editing').forEach(cell => cell.classList.remove('idb-cor-cell-editing'));
    state.editor = null;
  }

  function positionCellEditor_cor(){
    const editor = $('idb-cor-cell-editor');
    const context = state.editor;
    const cell = context && context.cell;
    if(!editor || !cell || !document.body.contains(cell)) return;
    if(window.matchMedia && window.matchMedia('(max-width: 640px)').matches){
      editor.style.left = '';
      editor.style.top = '';
      editor.style.width = '';
      return;
    }
    const rect = cell.getBoundingClientRect();
    const viewportWidth = Math.max(document.documentElement.clientWidth || 0, window.innerWidth || 0);
    const viewportHeight = Math.max(document.documentElement.clientHeight || 0, window.innerHeight || 0);
    const width = Math.min(340, Math.max(280, rect.width + 90));
    editor.style.width = width + 'px';
    editor.style.visibility = 'hidden';
    editor.style.left = '12px';
    editor.style.top = '12px';
    const measuredHeight = editor.offsetHeight || 210;
    let left = Math.min(Math.max(12, rect.left), Math.max(12, viewportWidth - width - 12));
    let top = rect.bottom + 8;
    if(top + measuredHeight > viewportHeight - 12) top = Math.max(12, rect.top - measuredHeight - 8);
    editor.style.left = Math.round(left) + 'px';
    editor.style.top = Math.round(top) + 'px';
    editor.style.visibility = 'visible';
  }

  function openCellEditor_cor(cell){
    if(state.bulk || state.bulkPending) return;
    if(!state.meetingMode || !hasPermission_cor('reporte_editar')) return;
    const sectionCode = raw(cell.dataset.section);
    const field = raw(cell.dataset.field);
    const rowId = raw(cell.dataset.rowId);
    const config = quickEditConfig_cor(sectionCode, field);
    if(!config) return;
    const personal=config.type==='personal';
    const production=config.type==='produccion';
    if(personal&&!personalEditorAllowed_cor())return;
    const rows = Array.isArray(state.report && state.report.rows) ? state.report.rows : [];
    const row = rows.find(item => raw(item.id_ins_fl) === rowId);
    if(!row) return;

    closeCellEditor_cor();
    cell.classList.add('idb-cor-cell-editing');
    state.editor = { cell, sectionCode, field, rowId, previousValue: row[field],
      reportRef: state.report };

    const editor = document.createElement('div');
    editor.id = 'idb-cor-cell-editor';
    editor.className = 'idb-cor-cell-editor';
    editor.setAttribute('role', 'dialog');
    editor.setAttribute('aria-modal', 'false');
    editor.setAttribute('aria-label', 'Edición rápida de ' + config.label);
    editor.innerHTML =
      '<div class="idb-cor-cell-editor-head"><div><small>Edición rápida · ' + esc(sectionCode) + '</small><strong>' + esc(config.label) + '</strong></div>' +
      '<button type="button" class="idb-cor-cell-editor-close" data-idb-cor-editor-close aria-label="Cerrar">×</button></div>' +
      '<div class="idb-cor-cell-editor-context"><span>' + esc(row.referencia_sitio || 'Equipo') + '</span><small>' + esc(row.proyecto || '') + '</small></div>' +
      '<label class="idb-cor-cell-editor-label"><span>Valor</span>' + editorControl_cor(config, row[field]) + '</label>' +
      '<div class="idb-cor-cell-editor-note" data-idb-cor-editor-note>' +
        (personal?'Consultando catálogo de personal...':production?'Consultando estatus de producción...':'El cambio sobrescribirá únicamente esta celda.') + '</div>' +
      '<div class="idb-cor-cell-editor-actions"><button type="button" class="idb-cor-cell-editor-cancel" data-idb-cor-editor-close>Cancelar</button>' +
      '<button type="button" class="idb-cor-cell-editor-save" data-idb-cor-editor-save'+
        ((personal||production)?' disabled':'')+'>Guardar</button></div>';
    document.body.appendChild(editor);

    editor.querySelectorAll('[data-idb-cor-editor-close]').forEach(button => button.addEventListener('click', closeCellEditor_cor));
    editor.querySelector('[data-idb-cor-editor-save]')?.addEventListener('click', () => saveCellEditor_cor());
    bindPendienteFecha_cor(editor, null);
    positionCellEditor_cor();
    const control = $('idb-cor-cell-editor-control');
    if(personal)void populatePersonalEditor_cor(state.editor,config);
    else if(production)void populateProductionEditor_cor(state.editor);
    else if(control)window.setTimeout(() => control.focus(), 0);
    setStatus_cor('Edición rápida · ' + sectionCode + ' · ' + raw(row.referencia_sitio) + ' · ' + config.label + '.');
  }

  function applyQuickEditResult_cor(context, response){
    if(!response || !response.row || Number(response.row.id_ins_fl) !== Number(context.rowId)) return false;
    if(!state.report || state.report !== context.reportRef) return false;
    const rows = Array.isArray(state.report.rows) ? state.report.rows : [];
    const index = rows.findIndex(item => raw(item.id_ins_fl) === context.rowId);
    if(index < 0 || !context.cell || !context.cell.isConnected) return false;
    const row = { ...rows[index], ...response.row };
    const report=state.report;
    const moved = raw(row.estatus) !== raw(context.sectionCode);
    const sections=reportSectionsFromResponse_cor(report);
    const section=sections.find(item=>raw(item.codigo)===raw(context.sectionCode));
    const allowed=sections.some(item=>raw(item.codigo)===raw(row.estatus));
    const supervisors=Array.isArray(report.selected_supervisors)?report.selected_supervisors:[];
    const outsideSupervisor=supervisors.length>0&&!supervisors.some(code=>
      raw(code).toUpperCase()===raw(row.supervisor_fl).toUpperCase());
    const outsideYear=raw(row.estatus)==='08-T'&&report.current_year!=null&&
      Number.parseInt(raw(row.anio_termino),10)!==Number(report.current_year);
    if(moved||outsideSupervisor||outsideYear||Number(row.activo)===0){
      if(allowed&&!outsideSupervisor&&!outsideYear&&Number(row.activo)!==0)rows[index]=row;
      else rows.splice(index,1);
      report.total=rows.length;
      // Cambios de pertenencia: reagrupar en memoria sin consultar otra vez.
      renderReport_cor(report);
      return true;
    }
    rows[index] = row;
    const columns = reportColumns_cor(section);
    const column = columns.find(item => Array.isArray(item) && (
      item[1] === context.field || (Array.isArray(item[1]) && item[1].includes(context.field))
    ));
    const type = column ? column[2] :
      (quickEditConfig_cor(context.sectionCode, context.field)?.type === 'date' ? 'fecha' : 'texto');
    const value = resolveColumnValue_cor(row, column ? column[1] : context.field);
    const span = context.cell.querySelector('.idb-cor-cell-value');
    if(span){
      if(context.field==='estatus')span.innerHTML=installationStatusBadge_cor(value);
      else span.textContent=displayColumn_cor(value,type);
    }
    const projectCell = context.cell.closest('tr')?.querySelector('[data-idb-cor-project-alerts]');
    if(projectCell && Array.isArray(row.notificaciones)){
      projectCell.innerHTML = projectCellContent_cor(row);
    }
    return true;
  }

  async function saveCellEditor_cor(){
    const context = state.editor;
    if(!context || !state.meetingMode || !hasPermission_cor('reporte_editar')) return;
    const editor = $('idb-cor-cell-editor');
    const control = $('idb-cor-cell-editor-control');
    const save = editor && editor.querySelector('[data-idb-cor-editor-save]');
    const cancel = editor && editor.querySelector('.idb-cor-cell-editor-cancel');
    const note = editor && editor.querySelector('[data-idb-cor-editor-note]');
    // Pendiente marcado no modifica el dato: se cierra sin enviar nada.
    if(editor && quickEditConfig_cor(context.sectionCode, context.field)?.type === 'fecha_pendiente' &&
       editor.querySelector('[data-idb-pendiente-check]')?.checked){
      closeCellEditor_cor();
      setStatus_cor('Sin cambios · Pendiente no modifica el dato guardado.');
      return;
    }
    if(!editor || !control || !save || control.disabled || save.disabled) return;

    let value=control.value;
    if(['ajustador','subcontratista'].includes(context.field)){
      if(!personalEditorAllowed_cor()||state.report!==context.reportRef||!context.cell.isConnected)return;
      if(raw(value)===raw(context.previousValue)){
        closeCellEditor_cor();setStatus_cor('Sin cambios · se conserva la asignación actual.');return;
      }
      const shared=window.ManttoInstalacionesPersonalSelectores_cor;
      const parsed=shared?.validatePersonalValue_cor(context.field,value,{max_length:255},state.personalCatalog);
      if(!parsed?.ok){
        if(note)note.textContent=parsed?.error||'Catálogo de personal no disponible.';
        return;
      }
      // El PATCH existente representa una asignación vacía mediante cadena vacía.
      value=parsed.value??'';
    }

    save.disabled = true;
    if(cancel) cancel.disabled = true;
    control.disabled = true;
    if(note) note.textContent = 'Guardando cambio en Aiven...';
    setStatus_cor('Guardando Edición rápida...');

    let response;
    try{
      response = await mutateJson_cor(
        '/api/instalaciones/dashboard/reporte/' + encodeURIComponent(context.rowId) + '/celda',
        'PATCH',
        {
          campo:context.field,
          valor:value,
          valor_anterior:context.previousValue == null ? '' : String(context.previousValue),
          seccion:context.sectionCode,
          modo_junta:true
        }
      );
    }catch(error){
      if(note) note.textContent = error.message || 'No fue posible guardar el cambio.';
      save.disabled = false;
      if(cancel) cancel.disabled = false;
      control.disabled = false;
      control.focus();
      setStatus_cor('No se pudo guardar la Edición rápida: ' + (error.message || 'Error desconocido.'));
      return;
    }

    const changed = response && response.changed === true;
    const label = quickEditConfig_cor(context.sectionCode, context.field)?.label || context.field;
    const confirmed = applyQuickEditResult_cor(context, response);
    if(state.editor === context) closeCellEditor_cor();
    setStatus_cor(confirmed
      ? (changed ? 'Cambio guardado · ' + label + '. Interacción registrada.'
        : 'Sin cambios · ' + label + ' conserva el mismo valor.')
      : 'El servidor confirmó la operación, pero la vista cambió. Pulsa Actualizar para verificar.');


  }

  function bindResultRows_cor(){
    bindResultRowsInScope_cor(getView_cor());
  }

  function bindResultRowsInScope_cor(root){
    if(!root) return;
    root.querySelectorAll('[data-idb-cor-cell-edit]').forEach(cell => {
      cell.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        openCellEditor_cor(cell);
      });
      cell.addEventListener('keydown', event => {
        if(event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        openCellEditor_cor(cell);
      });
    });
    root.querySelectorAll('[data-equipment-project][data-equipment-reference]').forEach(cell => {
      cell.onclick = () => openEquipment_cor(cell.dataset.equipmentProject, cell.dataset.equipmentReference);
    });
    root.querySelectorAll('[data-idb-cor-report-project]').forEach(cell => {
      cell.onclick = () => {
        if(hasPermission_cor('reporte_abrir_detalle')) openProject_cor(cell.dataset.idbCorReportProject);
      };
    });
    root.querySelectorAll('[data-project]').forEach(row => {
      row.addEventListener('click', () => openProject_cor(row.dataset.project));
    });
  }

  function bulkAllowed_cor(){
    return state.meetingMode && !state.loading && !window.ManttoAuth?.isViewingAs?.() &&
      hasPermission_cor('reporte_listado_ver') && hasPermission_cor('reporte_editar') &&
      (!window.ManttoRouter?.getCurrent?.()?.route || window.ManttoRouter.getCurrent().route==='instalaciones-dashboard');
  }

  function bulkMessage_cor(message){
    const el=$('idb-cor-bulk-message'); if(el)el.textContent=message||'';
  }

  function clearBulk_cor(){
    state.bulk=null;
    const host=$('idb-cor-report-result');
    host?.querySelectorAll('[data-idb-bulk-column],[data-idb-bulk-row]').forEach(el=>{el.checked=false;el.disabled=state.bulkPending;});
    host?.querySelectorAll('.idb-cor-bulk-active,.idb-cor-bulk-selected').forEach(el=>el.classList.remove('idb-cor-bulk-active','idb-cor-bulk-selected'));
    const bar=$('idb-cor-bulk-bar'); if(bar)bar.hidden=true;
    const value=$('idb-cor-bulk-value'); if(value)value.innerHTML='';
    bulkMessage_cor('');
  }

  function updateBulkSelection_cor(){
    const ctx=state.bulk;
    if(!ctx)return;
    const host=$('idb-cor-report-result');
    host?.querySelectorAll('[data-idb-bulk-column]').forEach(el=>{
      el.checked=el===ctx.header;
      el.disabled=state.bulkPending;
    });
    host?.querySelectorAll('[data-report-section]').forEach(group=>{
      const active=group.dataset.reportSection===ctx.section;
      group.classList.toggle('idb-cor-bulk-active',active);
      group.querySelectorAll('[data-idb-row-id]').forEach(tr=>{
        const checkbox=tr.querySelector('[data-idb-bulk-row]');
        const cell=Array.from(tr.querySelectorAll('[data-idb-cor-cell-edit]')).find(el=>el.dataset.field===ctx.field);
        const selected=active&&ctx.selected.has(raw(tr.dataset.idbRowId));
        if(checkbox){checkbox.checked=selected;checkbox.disabled=state.bulkPending||!active||!cell;}
        tr.querySelectorAll('.idb-cor-bulk-selected').forEach(el=>el.classList.remove('idb-cor-bulk-selected'));
        if(selected&&cell)cell.classList.add('idb-cor-bulk-selected');
      });
    });
    const count=$('idb-cor-bulk-count'), save=$('idb-cor-bulk-save'), cancel=$('idb-cor-bulk-cancel');
    const value=$('idb-cor-bulk-value-control'), field=$('idb-cor-bulk-field');
    if(count)count.textContent=ctx.selected.size+' equipos seleccionados';
    if(save){save.textContent='Aplicar a '+ctx.selected.size+' equipos';save.disabled=state.bulkPending||!ctx.selected.size||!value||value.disabled;}
    if(cancel)cancel.disabled=state.bulkPending;
    if(field)field.disabled=state.bulkPending;
  }

  async function prepareBulkValue_cor(ctx){
    const host=$('idb-cor-bulk-value'); if(!host)return;
    host.innerHTML='';
    const config=ctx.field&&quickEditConfig_cor(ctx.section,ctx.field);
    if(!config){updateBulkSelection_cor();return;}
    host.innerHTML=editorControl_cor(config,'').replace('id="idb-cor-cell-editor-control"','id="idb-cor-bulk-value-control"');
    const control=$('idb-cor-bulk-value-control');
    if(config.type==='select'&&control) {
      const option=document.createElement('option');option.value='';option.textContent='Selecciona un estatus';option.disabled=true;option.selected=true;control.prepend(option);
    }
    if(config.type==='personal'){
      try{
        const catalog=await loadPersonalCatalog_cor();
        if(state.bulk!==ctx || !control?.isConnected)return;
        const shared=window.ManttoInstalacionesPersonalSelectores_cor;
        if(!shared?.personalValues_cor(ctx.field,catalog))throw new Error('Catálogo no disponible.');
        control.innerHTML=shared.personalOptions_cor(ctx.field,catalog,'',esc);
        control.disabled=false;
        control.removeAttribute('aria-busy');
      }catch(error){if(state.bulk===ctx&&control?.isConnected)bulkMessage_cor(error.message);}
    }
    if(config.type==='produccion'){
      try{
        const list=await loadProductionCatalog_cor();
        if(state.bulk!==ctx || !control?.isConnected)return;
        control.innerHTML=productionOptions_cor(list,'');
        control.disabled=false;
        control.removeAttribute('aria-busy');
      }catch(error){if(state.bulk===ctx&&control?.isConnected)bulkMessage_cor(error.message);}
    }
    if(config.type==='fecha_pendiente')bindPendienteFecha_cor(host,()=>updateBulkSelection_cor());
    updateBulkSelection_cor();
  }

  function startBulk_cor(header){
    if(!bulkAllowed_cor()||state.bulkPending||!state.report){header.checked=false;return;}
    const section=header.dataset.section, fields=header.dataset.fields.split(',').filter(field=>quickEditConfig_cor(section,field));
    if(!fields.length){header.checked=false;return;}
    clearBulk_cor();closeCellEditor_cor();
    const ctx={header,section,fields,field:fields.length===1?fields[0]:'',selected:new Map(),reportRef:state.report};
    state.bulk=ctx;
    $('idb-cor-bulk-bar').hidden=false;
    $('idb-cor-bulk-title').textContent='Edición masiva · '+section+' · '+header.dataset.label;
    const chooser=$('idb-cor-bulk-field');
    $('idb-cor-bulk-field-label').hidden=fields.length===1;
    chooser.innerHTML='<option value="" disabled selected>Selecciona el campo</option>'+fields.map(field=>'<option value="'+esc(field)+'">'+esc(field.replaceAll('_',' '))+'</option>').join('');
    if(ctx.field)chooser.value=ctx.field;
    bulkMessage_cor(fields.length>1?'Esta columna combina campos. Elige el campo antes de seleccionar las filas.':'Selecciona los equipos que deseas actualizar.');
    updateBulkSelection_cor();
    void prepareBulkValue_cor(ctx);
  }

  function bulkRowInReport_cor(report,row){
    const sections=reportSectionsFromResponse_cor(report);
    const supervisors=Array.isArray(report.selected_supervisors)?report.selected_supervisors:[];
    return Number(row.activo)!==0 && sections.some(s=>raw(s.codigo)===raw(row.estatus)) &&
      (!supervisors.length||supervisors.some(code=>raw(code).toUpperCase()===raw(row.supervisor_fl).toUpperCase())) &&
      !(raw(row.estatus)==='08-T'&&report.current_year!=null&&Number.parseInt(raw(row.anio_termino),10)!==Number(report.current_year));
  }

  // El resultado sólo contiene filas seleccionadas; el resto del reporte permanece intacto.
  function applyBulkResult_cor(ctx,response){
    if(!response||response.ok!==true||state.report!==ctx.reportRef||!bulkAllowed_cor())return false;
    const report=state.report, returned=new Map((response.rows||[]).map(row=>[raw(row.id_ins_fl),row]));
    const removed=new Set((response.removed_ids||[]).map(raw));
    if([...ctx.selected.keys()].some(id=>!returned.has(id)&&!removed.has(id)))return false;
    const host=$('idb-cor-report-result'); if(!host)return false;
    const scrolls=Array.from(host.querySelectorAll('[data-report-section]')).map(group=>({section:group.dataset.reportSection,top:group.querySelector('.idb-cor-table-wrap')?.scrollTop||0,left:group.querySelector('.idb-cor-table-wrap')?.scrollLeft||0}));
    let regroup=false;
    const previous=report.rows;
    report.rows=previous.flatMap(old=>{
      const id=raw(old.id_ins_fl); if(!ctx.selected.has(id))return [old];
      if(removed.has(id)){regroup=true;return [];}
      const row={...old,...returned.get(id)};
      if(!bulkRowInReport_cor(report,row)){regroup=true;return [];}
      if(raw(row.estatus)!==raw(old.estatus))regroup=true;
      return [row];
    });
    report.total=report.rows.length;
    clearBulk_cor();
    if(regroup){
      renderReport_cor(report);
    }else{
      const section=reportSectionsFromResponse_cor(report).find(s=>raw(s.codigo)===ctx.section);
      const columns=reportColumns_cor(section);
      const rowsById=new Map(report.rows.map(row=>[raw(row.id_ins_fl),row]));
      for(const tr of host.querySelectorAll('[data-idb-row-id]')){
        const id=raw(tr.dataset.idbRowId); if(!ctx.selected.has(id))continue;
        const row=rowsById.get(id);if(!row)continue;
        // Regenerar sólo la fila afectada (incluye alertas y campos compuestos).
        const temp=document.createElement('tbody');
        temp.innerHTML=renderReportRow_cor(row,ctx.section,columns,true);
        const replacement=temp.firstElementChild;
        tr.replaceWith(replacement);bindResultRowsInScope_cor(replacement);
      }
    }
    for(const entry of scrolls){
        const group=Array.from(host.querySelectorAll('[data-report-section]')).find(el=>el.dataset.reportSection===entry.section);
        const wrap=group?.querySelector('.idb-cor-table-wrap');
        if(wrap){wrap.scrollTop=entry.top;wrap.scrollLeft=entry.left;}
      }
    return true;
  }

  async function saveBulk_cor(){
    const ctx=state.bulk, control=$('idb-cor-bulk-value-control');
    if(!ctx||!bulkAllowed_cor()||state.bulkPending||!ctx.field||!ctx.selected.size||ctx.reportRef!==state.report||!control||control.disabled)return;
    const config=quickEditConfig_cor(ctx.section,ctx.field);
    if(!config)return;
    let value=control.value;
    if(config.type==='select'&&!value){bulkMessage_cor('Selecciona un estatus.');return;}
    if(config.type==='personal'){
      const parsed=window.ManttoInstalacionesPersonalSelectores_cor?.validatePersonalValue_cor(ctx.field,value,{max_length:255},state.personalCatalog);
      if(!parsed?.ok){bulkMessage_cor(parsed?.error||'Catálogo no disponible.');return;}
      value=parsed.value??'';
    }
    if(value===''&&!window.confirm('¿Vaciar este campo en '+ctx.selected.size+' equipos?'))return;
    state.bulkPending=true;control.disabled=true;updateBulkSelection_cor();
    bulkMessage_cor('Guardando cambios...');
    try{
      const result=await mutateJson_cor('/api/instalaciones/dashboard/reporte/edicion-masiva','PATCH',{
        modo_junta:true,seccion:ctx.section,campo:ctx.field,valor:value,
        equipos:Array.from(ctx.selected,([id,old])=>({id_ins_fl:Number(id),valor_anterior:String(old??'')}))
      });
      if(result?.ok!==true)throw new Error(result?.message||'Respuesta de guardado inválida.');
      const confirmed=state.bulk===ctx&&applyBulkResult_cor(ctx,result);
      if(state.bulk===ctx)clearBulk_cor();
      setStatus_cor(confirmed
        ? result.changed+' equipos actualizados · '+result.unchanged+' sin cambios'+(result.reconciliation_warnings?.length?' · conciliación pendiente en '+result.reconciliation_warnings.length+' equipos.':'.')
        : 'Guardado confirmado. La vista cambió; verifica los datos antes de repetir.');
    }catch(error){
      if(state.bulk===ctx){bulkMessage_cor(error.message||'No se pudo guardar.');control.disabled=false;}
      setStatus_cor('No se pudo confirmar la edición masiva: '+error.message);
    }finally{
      state.bulkPending=false;
      $('idb-cor-report-result')?.querySelectorAll('[data-idb-bulk-column]').forEach(el=>{el.disabled=false;});
      if(state.bulk===ctx){control.disabled=false;updateBulkSelection_cor();}
    }
  }

  function bindBulk_cor(){
    $('idb-cor-report-result')?.addEventListener('change',event=>{
      const el=event.target;
      if(el.matches('[data-idb-bulk-column]')){
        if(el.checked)startBulk_cor(el);else if(state.bulk?.header===el&&!state.bulkPending)clearBulk_cor();
        return;
      }
      if(!el.matches('[data-idb-bulk-row]'))return;
      const ctx=state.bulk, tr=el.closest('[data-idb-row-id]');
      if(!ctx||state.bulkPending||!bulkAllowed_cor()||tr?.closest('[data-report-section]')?.dataset.reportSection!==ctx.section){el.checked=false;return;}
      const id=raw(tr.dataset.idbRowId), row=ctx.reportRef.rows.find(item=>raw(item.id_ins_fl)===id);
      const eligible=Array.from(tr.querySelectorAll('[data-idb-cor-cell-edit]')).some(cell=>cell.dataset.field===ctx.field);
      if(el.checked&&row&&eligible){
        if(ctx.selected.size>=100){el.checked=false;bulkMessage_cor('Máximo 100 equipos por operación.');return;}
        ctx.selected.set(id,row[ctx.field]);
      }else ctx.selected.delete(id);
      updateBulkSelection_cor();
    });
    $('idb-cor-bulk-field')?.addEventListener('change',event=>{
      const ctx=state.bulk;
      if(!ctx||state.bulkPending||!ctx.fields.includes(event.target.value))return;
      ctx.field=event.target.value;ctx.selected.clear();
      updateBulkSelection_cor();void prepareBulkValue_cor(ctx);
    });
    $('idb-cor-bulk-save')?.addEventListener('click',()=>void saveBulk_cor());
    $('idb-cor-bulk-cancel')?.addEventListener('click',()=>{if(!state.bulkPending)clearBulk_cor();});
  }

  function documentationPctClass_cor(value){
    const number = Number(value);
    if(number >= 90) return 'good';
    if(number >= 70) return 'mid';
    return 'low';
  }

  function documentationCell_cor(doc, type){
    const item = doc && typeof doc === 'object' ? doc : {};
    const value = raw(item.valor);
    const generated = item.generado === true;
    if(!generated){
      return '<span class="idb-cor-doc-chip idb-cor-doc-missing" title="' + esc(value || 'Falta') + '">Falta</span>';
    }
    const hasDate = /^(\d{4})-(\d{2})-(\d{2})/.test(value) ||
      /^\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}$/.test(value) ||
      /^\d{1,2}-[A-Za-z]{3}-\d{2,4}$/.test(value);
    const label = type === 'date'
      ? (hasDate ? formatDate_cor(value) : 'Entregado')
      : (value || 'Entregado');
    return '<span class="idb-cor-doc-chip idb-cor-doc-ok" title="' + esc(value || 'Entregado') + '">' + esc(label) + '</span>';
  }

  function documentationPageWindow_cor(page,totalPages){
    const total = Math.max(1, Number(totalPages || 1));
    const current = Math.max(1, Math.min(Number(page || 1), total));
    let start = Math.max(1, current - 2);
    let end = Math.min(total, start + 4);
    start = Math.max(1, end - 4);
    const pages = [];
    for(let value=start; value<=end; value += 1) pages.push(value);
    return pages;
  }

  function renderDocumentation_cor(block){
    const card = $('idb-cor-documentation-card');
    const host = $('idb-cor-documentation-content');
    const ring = $('idb-cor-documentation-ring');
    const pctEl = $('idb-cor-documentation-pct');
    const count = $('idb-cor-documentation-count');
    const help = $('idb-cor-documentation-help');
    if(!card || !host) return;

    const visible = state.meetingMode && block && block.visible === true;
    card.hidden = !state.meetingMode;
    if(!state.meetingMode) return;

    if(!visible){
      const message = block && block.message
        ? block.message
        : (state.selectedSupervisors.length ? 'No fue posible consultar Documentación Pendiente para este universo.' : 'Selecciona al menos un supervisor para consultar Documentación Pendiente.');
      if(ring) ring.style.setProperty('--pct','0');
      if(pctEl) pctEl.textContent = '0%';
      if(count) count.textContent = '0 pendientes';
      if(help) help.textContent = 'Cumplimiento documental del universo de supervisores seleccionado.';
      host.innerHTML = '<div class="idb-cor-empty idb-cor-inline-empty"><span aria-hidden="true">📄</span><strong>Documentación Pendiente</strong><p>' + esc(message) + '</p></div>';
      return;
    }

    const summary = block.resumen || {};
    const pagination = block.pagination || {};
    const rows = Array.isArray(block.rows) ? block.rows : [];
    const pct = Math.max(0, Math.min(100, Number(summary.cumplimiento_porcentaje || 0)));
    const pending = Number(summary.documentos_pendientes || 0);
    const required = Number(summary.documentos_requeridos || 0);
    const generated = Number(summary.documentos_generados || 0);
    const supervisors = Array.isArray(block.selected_supervisors) ? block.selected_supervisors : state.selectedSupervisors;

    state.documentationPage = Number(pagination.page || state.documentationPage || 1);
    if(ring) ring.style.setProperty('--pct', String(pct));
    if(pctEl) pctEl.textContent = formatPct_cor(pct);
    if(count) count.textContent = formatInteger_cor(pending) + ' pendientes';
    if(help) help.textContent = 'Supervisor(es): ' + (supervisors.length ? supervisors.join(', ') : '—') + ' · ' + formatInteger_cor(generated) + ' de ' + formatInteger_cor(required) + ' documentos generados.';

    const start = (Number(pagination.page || 1) - 1) * Number(pagination.page_size || 30);
    const canOpen = hasPermission_cor('reporte_abrir_detalle');
    const body = rows.length ? rows.map((row,index) => {
      const docs = row.documentos || {};
      const project = canOpen
        ? '<button type="button" class="idb-cor-project-link" data-idb-doc-project="' + index + '">' + esc(row.proyecto || row.id_proyecto || '—') + '</button>'
        : esc(row.proyecto || row.id_proyecto || '—');
      const equipment = canOpen
        ? '<button type="button" class="idb-cor-equipment-link" data-idb-doc-equipment="' + index + '">' + esc(row.referencia_sitio || '—') + '</button>'
        : esc(row.referencia_sitio || '—');
      return '<tr>' +
        '<td>' + (start + index + 1) + '</td>' +
        '<td>' + esc(row.supervisor || '—') + '</td>' +
        '<td>' + esc(row.estado || '—') + '</td>' +
        '<td>' + esc(row.estatus || '—') + '</td>' +
        '<td>' + project + '</td>' +
        '<td>' + equipment + '</td>' +
        '<td>' + documentationCell_cor(docs.cpvp,'date') + '</td>' +
        '<td>' + documentationCell_cor(docs.ccnr,'date') + '</td>' +
        '<td>' + documentationCell_cor(docs.ccr,'date') + '</td>' +
        '<td>' + documentationCell_cor(docs.condiciones_obra,'text') + '</td>' +
        '<td>' + documentationCell_cor(docs.cti,'date') + '</td>' +
        '<td>' + documentationCell_cor(docs.revision_supervisor,'date') + '</td>' +
        '<td>' + documentationCell_cor(docs.evaluacion_montaje,'text') + '</td>' +
        '<td>' + documentationCell_cor(docs.minuta_interfon,'date') + '</td>' +
        '<td>' + documentationCell_cor(docs.certificado_regulador,'text') + '</td>' +
        '<td>' + formatInteger_cor(row.documentos_requeridos) + '</td>' +
        '<td>' + formatInteger_cor(row.documentos_generados_progreso) + '</td>' +
        '<td>' + formatInteger_cor(row.documentos_pendientes) + '</td>' +
        '<td><span class="idb-cor-doc-pct ' + documentationPctClass_cor(row.cumplimiento_porcentaje) + '">' + formatPct_cor(row.cumplimiento_porcentaje) + '</span></td>' +
      '</tr>';
    }).join('') : emptyRow_cor(19, 'Sin equipos dentro del alcance documental para el supervisor seleccionado.');

    const page = Number(pagination.page || 1);
    const totalPages = Math.max(1, Number(pagination.total_pages || 1));
    const totalRows = Number(pagination.total_rows || 0);
    const rangeStart = totalRows ? start + 1 : 0;
    const rangeEnd = Math.min(totalRows, start + rows.length);
    const pageButtons = documentationPageWindow_cor(page,totalPages).map(value =>
      '<button type="button" data-idb-doc-page="' + value + '" class="' + (value === page ? 'active' : '') + '">' + value + '</button>'
    ).join('');

    host.innerHTML = '<div class="idb-cor-table-wrap"><table class="idb-cor-table idb-cor-documentation-table"><thead><tr>' +
      '<th>#</th><th>SUP</th><th>EDO</th><th>ESTATUS</th><th>PROYECTO</th><th>REFERENCIA EN SITIO</th>' +
      '<th>CPVP</th><th>CCNR</th><th>CCR</th><th>COND. OBRA</th><th>CTI</th><th>REV. SUP</th><th>EVAL. MONTAJE</th><th>MINUTA INTERFON</th><th>CERT. REGULADOR</th><th>REQ.</th><th>GEN.</th><th>PEND.</th><th>%</th>' +
      '</tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<div class="idb-cor-documentation-foot"><span>' + (totalRows ? ('Mostrando ' + rangeStart + ' a ' + rangeEnd + ' de ' + totalRows) : '0 registros') + '</span>' +
      '<div class="idb-cor-documentation-pages"><button type="button" data-idb-doc-prev="1"' + (pagination.has_previous ? '' : ' disabled') + '>‹</button>' + pageButtons + '<button type="button" data-idb-doc-next="1"' + (pagination.has_next ? '' : ' disabled') + '>›</button></div>' +
      '<span>Página ' + page + ' de ' + totalPages + '</span></div>';

    host.querySelectorAll('[data-idb-doc-project]').forEach(button => {
      button.addEventListener('click', () => openProject_cor(rows[Number(button.dataset.idbDocProject)]?.proyecto || rows[Number(button.dataset.idbDocProject)]?.id_proyecto));
    });
    host.querySelectorAll('[data-idb-doc-equipment]').forEach(button => {
      button.addEventListener('click', () => {
        const row = rows[Number(button.dataset.idbDocEquipment)];
        if(row) openEquipment_cor(row.proyecto, row.referencia_sitio);
      });
    });
    host.querySelectorAll('[data-idb-doc-page]').forEach(button => {
      button.addEventListener('click', () => {
        const target = Number(button.dataset.idbDocPage || 1);
        if(!target || target === state.documentationPage) return;
        state.documentationPage = target;
        loadSummary_cor().catch(() => {});
      });
    });
    host.querySelector('[data-idb-doc-prev]')?.addEventListener('click', () => {
      if(state.documentationPage <= 1) return;
      state.documentationPage -= 1;
      loadSummary_cor().catch(() => {});
    });
    host.querySelector('[data-idb-doc-next]')?.addEventListener('click', () => {
      if(state.documentationPage >= totalPages) return;
      state.documentationPage += 1;
      loadSummary_cor().catch(() => {});
    });
  }

  function renderSummary_cor(response){
    state.summary = response;
    const blocks = response && response.blocks ? response.blocks : {};
    renderComments_cor(blocks.comentarios_junta || {});
    renderProjects_cor(blocks.proyectos_activos || {});
    renderDocumentation_cor(blocks.documentacion_pendiente || {});
    renderAditivas_cor(blocks.aditivas || {});
    renderDebt_cor(blocks.adeudos_contractuales || {});
    updateModeUi_cor();
    bindResultRows_cor();
  }

  function resolveColumnValue_cor(row, field){
    if(Array.isArray(field)){
      for(const key of field){
        const value = row && row[key];
        if(value !== null && value !== undefined && raw(value) !== '' && raw(value) !== '-' && raw(value) !== '.') return value;
      }
      return null;
    }
    return row && row[field];
  }

  function displayColumn_cor(value, type){
    if(type === 'fecha' || type === 'fecha_pendiente') return formatDate_cor(value);
    if(type === 'pct') return formatPct_cor(value);
    return raw(value) || '—';
  }

  function projectCellContent_cor(row){
    const alerts = Array.isArray(row.notificaciones) && row.notificaciones.length
      ? '<span class="idb-cor-alerts">' + row.notificaciones.map(alert =>
        '<span class="idb-cor-alert" role="img" aria-label="' + esc(alert.texto) +
        '" title="' + esc(alert.texto) + '">' + esc(alert.emoji) + '</span>').join('') + '</span>'
      : '';
    const project = esc(row.proyecto || '—');
    const name = hasPermission_cor('reporte_abrir_detalle') && raw(row.proyecto)
      ? '<button type="button" class="idb-cor-project-link">' + project + '</button>'
      : '<strong>' + project + '</strong>';
    return '<span class="idb-cor-project-with-alerts">' + name + alerts + '</span>';
  }

  function renderReportCell_cor(row, item, sectionCode){
    const label = Array.isArray(item) ? item[0] : '';
    const field = Array.isArray(item) ? item[1] : '';
    const type = Array.isArray(item) ? item[2] : 'texto';
    const value = resolveColumnValue_cor(row, field);
    const display = displayColumn_cor(value, type);
    const editableField = typeof field === 'string' ? field : Array.isArray(field)
      ? (field.find(key => raw(row[key]) && raw(row[key]) !== '-' && raw(row[key]) !== '.') || field[field.length - 1])
      : '';
    const config = state.meetingMode && hasPermission_cor('reporte_editar') ? quickEditConfig_cor(sectionCode, editableField) : null;
    const cellContent = editableField === 'estatus' || raw(label).toLowerCase() === 'estatus'
      ? installationStatusBadge_cor(display) : esc(display);
    if(!config) return '<td>' + cellContent + '</td>';
    return '<td class="idb-cor-cell-editable" tabindex="0" role="button" data-idb-cor-cell-edit data-row-id="' + esc(row.id_ins_fl) + '" data-section="' + esc(sectionCode) + '" data-field="' + esc(editableField) + '" aria-label="Editar ' + esc(config.label) + ' de ' + esc(row.referencia_sitio || 'equipo') + '">' +
      '<span class="idb-cor-cell-value">' + cellContent + '</span></td>';
  }

  function reportSectionsFromResponse_cor(response){
    if(Array.isArray(response?.sections))return response.sections;
    return response?.section?[response.section]:[];
  }

  function renderReportRow_cor(row, sectionCode, columns, quickEditVisible){
    const identity = [['Ciudad','ciudad','texto'],['Supervisor','supervisor_fl','texto'],['Asesor','vendedor','texto']];
    const dynamic = identity.concat(columns).map(item => renderReportCell_cor(row, item, sectionCode)).join('');
    const canOpen = hasPermission_cor('reporte_abrir_detalle');
    const projectAttrs = canOpen && raw(row.proyecto)
      ? ' data-idb-cor-report-project="' + esc(row.proyecto) + '"' : '';
    const equipmentAttrs = canOpen && raw(row.proyecto) && raw(row.referencia_sitio)
      ? ' data-equipment-project="' + esc(row.proyecto) + '" data-equipment-reference="' + esc(row.referencia_sitio) + '"' : '';
    const equipment = installationEquipmentAccent_cor(row.referencia_sitio,row.estatus||sectionCode);
    const picker = quickEditVisible ? '<td class="idb-cor-bulk-picker"><input class="idb-cor-bulk-row" type="checkbox" data-idb-bulk-row aria-label="'+esc('Seleccionar '+raw(row.proyecto)+' · '+raw(row.referencia_sitio))+'"></td>' : '';
    return '<tr data-idb-row-id="'+esc(row.id_ins_fl)+'">' + picker +
      '<td data-idb-cor-project-alerts' + projectAttrs + '>' + projectCellContent_cor(row) + '</td><td' + equipmentAttrs + '>' +
      (equipmentAttrs ? '<button type="button" class="idb-cor-equipment-link">' + equipment + '</button>' : equipment) + '</td>' + dynamic + '</tr>';
  }

  function renderReportGroup_cor(section,rows,response){
    const sectionCode = raw(section.codigo);
    const columns = reportColumns_cor(section);
    const quickEditVisible = state.meetingMode && hasPermission_cor('reporte_editar') && hasPermission_cor('reporte_listado_ver') && !window.ManttoAuth?.isViewingAs?.() && Boolean(QUICK_EDIT_FIELDS_COR[sectionCode]);
    const identity = [['Ciudad','ciudad','texto'],['Supervisor','supervisor_fl','texto'],['Asesor','vendedor','texto']];
    const headers = [['Proyecto',null],['Equipo',null]].concat(identity,columns);
    const header = (quickEditVisible ? '<th class="idb-cor-bulk-picker" scope="col" aria-label="Selección"></th>' : '') + headers.map(item => {
      const fields = (Array.isArray(item[1]) ? item[1] : [item[1]]).filter(field=>quickEditVisible && rows.length && quickEditConfig_cor(sectionCode,field));
      return '<th scope="col">'+(fields.length ?
        '<label class="idb-cor-bulk-header"><input type="checkbox" class="idb-cor-bulk-column" data-idb-bulk-column data-section="'+esc(sectionCode)+'" data-fields="'+esc(fields.join(','))+'" data-label="'+esc(item[0])+'" aria-label="'+esc('Editar masivamente '+item[0])+'">'+esc(item[0])+'</label>'
        : esc(item[0]))+'</th>';
    }).join('');
    const body = rows.length ? rows.map(row => renderReportRow_cor(row,sectionCode,columns,quickEditVisible)).join('')
      : emptyRow_cor(headers.length, 'Sin equipos para esta sección y universo seleccionado.');
    const editHint = quickEditVisible ? ' · <span class="idb-cor-edit-hint">Edición rápida activa · selecciona una columna para edición masiva</span>' : '';
    const tableWrap = state.meetingMode
      ? 'class="idb-cor-table-wrap idb-cor-meeting-table-wrap" tabindex="0" role="region" aria-label="' + esc('Tabla de ' + sectionCode + ' · ' + section.nombre) + '"'
      : 'class="idb-cor-table-wrap"';
    return '<div class="idb-cor-report-group" data-report-section="'+esc(sectionCode)+'">' +
      '<div class="idb-cor-note idb-cor-note-neutral">' + installationStatusBadge_cor(sectionCode) + ' · <strong>' + esc(section.nombre) + '</strong> · <span data-report-count>'+esc(formatInteger_cor(rows.length))+'</span> equipos' +
      (response.section_forced ? ' · Sección forzada por AFL' : '') + (response.vip_only?' · VIP':'') + editHint + '</div>' +
      '<div ' + tableWrap + '><table class="idb-cor-table"><thead><tr>' + header + '</tr></thead><tbody>' + body + '</tbody></table></div></div>';
  }

  function renderReport_cor(response){
    clearBulk_cor();
    closeCellEditor_cor();
    state.report=response;
    const host=$('idb-cor-report-result');
    if(!host)return;
    const sections=reportSectionsFromResponse_cor(response);
    const rows=Array.isArray(response?.rows)?response.rows:[];
    if(!sections.length){
      host.innerHTML='<div class="idb-cor-empty idb-cor-inline-empty"><span>📋</span><strong>Sin sección consultada</strong></div>';
      return;
    }
    const groups=new Map(sections.map(section=>[raw(section.codigo),[]]));
    for(const row of rows){
      const code=raw(row.estatus)||(sections.length===1?raw(sections[0].codigo):'');
      groups.get(code)?.push(row);
    }
    const displayed=response.vip_only&&Array.isArray(response.requested_sections)&&
      !response.requested_sections.length&&!response.section_forced
      ? sections.filter(section=>groups.get(raw(section.codigo)).length>0) : sections;
    const summary=sections.length>1||response.vip_only
      ? '<div class="idb-cor-note idb-cor-note-neutral"><strong>'+esc(formatInteger_cor(rows.length))+'</strong> equipos en total'+(response.vip_only?' · VIP':'')+'</div>' : '';
    host.innerHTML=summary+(displayed.length
      ? displayed.map(section=>renderReportGroup_cor(section,groups.get(raw(section.codigo)),response)).join('')
      : '<div class="idb-cor-empty idb-cor-inline-empty"><strong>Sin equipos VIP para los supervisores seleccionados</strong></div>');
    bindResultRows_cor();
  }

  function assertReportContract_cor(response){
    if(!response||response.ok!==true)throw new Error('Respuesta del reporte inválida.');
    const expected=effectiveReportSections_cor();
    if((state.vipOnly&&response.vip_only!==true) ||
       (expected.length>1&&!Array.isArray(response.sections)))
      throw new Error('La API todavía no admite los filtros seleccionados. Actualiza cuando termine su despliegue.');
    const codes=reportSectionsFromResponse_cor(response).map(section=>raw(section.codigo));
    if(expected.length&&(codes.length!==expected.length||expected.some(code=>!codes.includes(code))))
      throw new Error('La respuesta no corresponde a las etapas seleccionadas.');
    if(!state.vipOnly&&response.vip_only===true)throw new Error('La respuesta corresponde a otro filtro.');
    return response;
  }

  async function loadSummary_cor(){
    if(!validUniverse_cor()) return;
    const requestId = ++state.summaryRequest;
    try{
      const params = queryParams_cor(false);
      const response = await fetchJson_cor('/api/instalaciones/dashboard/resumen?' + params.toString());
      if(requestId !== state.summaryRequest) return;
      renderSummary_cor(response);
    }catch(error){
      if(requestId !== state.summaryRequest) return;
      setStatus_cor('No se pudo cargar el resumen: ' + error.message);
    }
  }

  async function loadReport_cor(){
    clearBulk_cor();
    if(!validUniverse_cor() || !hasReportSelection_cor() ||
       !hasPermission_cor('reporte_listado_ver') || !hasPermission_cor('reporte_selector_filtrar') ||
       !hasPermission_cor('reporte_selector_ver')){clearReport_cor();return false;}
    closeCellEditor_cor();
    state.report=null;
    const requestId = ++state.reportRequest;
    const host = $('idb-cor-report-result');
    if(host) host.innerHTML = '<div class="idb-cor-empty idb-cor-inline-empty"><span>⏳</span><strong>Consultando sección...</strong></div>';
    try{
      const params = queryParams_cor(true);
      const response = await fetchJson_cor('/api/instalaciones/dashboard/reporte?' + params.toString());
      if(requestId !== state.reportRequest) return false;
      renderReport_cor(assertReportContract_cor(response));
      return true;
    }catch(error){
      if(requestId !== state.reportRequest) return;
      if(host) host.innerHTML = '<div class="idb-cor-note idb-cor-note-warning">' + esc(error.message) + '</div>';
      setStatus_cor('No se pudo cargar el reporte: ' + error.message);
      return false;
    }
  }

  async function reloadUniverse_cor(){
    clearBulk_cor();
    clearPersonalCatalog_cor();
    updateSelectionUi_cor();
    renderSectionButtons_cor();
    void syncAdjustersCalendar_cor();
    if(!validUniverse_cor()){
      state.summaryRequest+=1;
      state.summary = null;
      clearReport_cor();
      return;
    }
    setLoading_cor(true);
    try{
      await Promise.all([
        loadSummary_cor(),
        hasReportSelection_cor() ? loadReport_cor() : Promise.resolve(clearReport_cor())
      ]);
      setStatus_cor('Dashboard actualizado para: ' + selectedText_cor());
    }finally{
      setLoading_cor(false);
    }
  }

  function bindSupervisorChips_cor(){
    const host = $('idb-cor-supervisor-chips');
    if(!host || !hasPermission_cor('selector_filtrar')) return;
    host.querySelectorAll('[data-supervisor]').forEach(button => {
      button.addEventListener('click', () => {
        const code = raw(button.dataset.supervisor);
        const index = state.selectedSupervisors.indexOf(code);
        if(index >= 0) state.selectedSupervisors.splice(index, 1);
        else state.selectedSupervisors.push(code);
        state.selectedSupervisors.sort((a,b) => a.localeCompare(b, 'es', { sensitivity:'base' }));
        state.documentationPage = 1;
        persistDashboardConfig_cor();
        renderSupervisorChips_cor();
        reloadUniverse_cor().catch(() => {});
      });
    });
    host.querySelector('[data-supervisor-all]')?.addEventListener('click', () => {
      const all = state.supervisors.map(item => raw(item.supervisor)).filter(Boolean);
      const allSelected = all.length > 0 && state.selectedSupervisors.length === all.length;
      state.selectedSupervisors = allSelected ? [] : [...all];
      state.documentationPage = 1;
      state.afl = false;
      persistDashboardConfig_cor();
      renderSupervisorChips_cor();
      reloadUniverse_cor().catch(() => {});
    });
    host.querySelector('[data-special-filter="AFL"]')?.addEventListener('click', () => {
      state.afl = !state.afl;
      state.documentationPage = 1;
      // AFL fuerza 06-A mientras está activo; no borra las etapas elegidas.
      persistDashboardConfig_cor();
      renderSupervisorChips_cor();
      renderSectionButtons_cor();
      reloadUniverse_cor().catch(() => {});
    });
  }

  function bind_cor(){
    if(state.bound) return;
    state.bound = true;
    bindBulk_cor();

    document.addEventListener('pointerdown', event => {
      const editor = $('idb-cor-cell-editor');
      if(!editor || editor.contains(event.target)) return;
      const cell = event.target && event.target.closest ? event.target.closest('[data-idb-cor-cell-edit]') : null;
      if(cell) return;
      closeCellEditor_cor();
    });
    document.addEventListener('keydown', event => {
      if(event.key === 'Escape'){ closeCellEditor_cor(); if(!state.bulkPending)clearBulk_cor(); }
    });
    window.addEventListener('resize', positionCellEditor_cor);
    document.addEventListener('scroll', positionCellEditor_cor, true);

    $('idb-cor-refresh')?.addEventListener('click', () => refresh_cor(true));
    $('idb-cor-mode-normal')?.addEventListener('click', () => {
      if(!state.meetingMode) return;
      closeCellEditor_cor();
      clearBulk_cor();
      state.meetingMode = false;
      state.documentationPage = 1;
      persistDashboardConfig_cor();
      updateModeUi_cor();
      if(validUniverse_cor()) reloadUniverse_cor().catch(() => {});
    });
    $('idb-cor-mode-junta')?.addEventListener('click', () => {
      if(state.meetingMode) return;
      closeCellEditor_cor();
      state.meetingMode = true;
      state.documentationPage = 1;
      persistDashboardConfig_cor();
      updateModeUi_cor();
      if(validUniverse_cor()) reloadUniverse_cor().catch(() => {});
    });
    $('idb-cor-section-buttons')?.addEventListener('click',event=>{
      const button=event.target?.closest?.('[data-section-code]');
      if(!button||button.disabled)return;
      toggleReportSection_cor(raw(button.dataset.sectionCode));
    });
  }

  async function refresh_cor(keepSelection){
    if(state.loading) return;
    clearPersonalCatalog_cor();
    clearReport_cor();
    state.summaryRequest+=1;
    setLoading_cor(true);
    try{
      if(!keepSelection){
        restoreDashboardConfig_cor();
        state.summary = null;
        state.report = null;
      }
      const params = queryParams_cor(true);
      const response = await fetchJson_cor('/api/instalaciones/dashboard/inicial' + (params.toString() ? '?' + params.toString() : ''));
      if(!response || response.ok !== true || !response.bootstrap) throw new Error('Snapshot inicial de Instalaciones inválido.');

      state.summaryRequest += 1;
      state.reportRequest += 1;
      applyBootstrap_cor(response.bootstrap);
      state.loaded = true;
      // Visible solo en 06-A; sincroniza el supervisor seleccionado.
      void syncAdjustersCalendar_cor(true);

      if(response.summary){
        renderSummary_cor(response.summary);
      }else{
        state.summary = null;
      }

      if(response.report){
        renderReport_cor(assertReportContract_cor({...response.report,ok:true}));
      }else{
        clearReport_cor();
        if(validUniverse_cor()&&hasReportSelection_cor()&&hasPermission_cor('reporte_listado_ver')&&
            hasPermission_cor('reporte_selector_ver')&&hasPermission_cor('reporte_selector_filtrar')){
          // Un frontend recién publicado no debe presentar un resultado incompleto de la API anterior.
          if(!await loadReport_cor())return;
        }
      }

      if(validUniverse_cor()){
        setStatus_cor('Dashboard actualizado para: ' + selectedText_cor());
      }else{
        setStatus_cor('Selecciona supervisores para consultar el Dashboard.');
      }
    }catch(error){
      setStatus_cor('No se pudo cargar Dashboard de Instalaciones: ' + error.message);
    }finally{
      setLoading_cor(false);
      if(state.pendingOpenReset){
        state.pendingOpenReset = false;
        resetOpenState_cor();
        refresh_cor(false).catch(() => {});
      }
    }
  }

  function resetOpenState_cor(){
    clearBulk_cor();
    clearPersonalCatalog_cor();
    closeCellEditor_cor();
    restoreDashboardConfig_cor();
    state.summary = null;
    state.report = null;
    state.documentationPage = 1;
    state.loaded = false;
    state.summaryRequest += 1;
    state.reportRequest += 1;
    updateSelectionUi_cor();
    updateModeUi_cor();
  }

  async function init_cor(){
    try{
      await loadHtml_cor();
      bind_cor();
      state.ready = true;
      restoreDashboardConfig_cor();
      applyPermissions_cor();
      if(!state.loaded) await refresh_cor(true);
      else void syncAdjustersCalendar_cor();
    }catch(error){
      setStatus_cor(error.message);
    }
  }

  document.addEventListener('mantto:navigation', event => {
    const detail = event && event.detail ? event.detail : {};
    if(detail.route !== 'instalaciones-dashboard'){
      clearBulk_cor();clearPersonalCatalog_cor();disposeAdjustersCalendar_cor();return;
    }
    if(detail.type !== 'open'){void syncAdjustersCalendar_cor();return;}
    if(!state.ready && !state.loaded) return;
    if(state.loading){ state.pendingOpenReset = true; return; }
    resetOpenState_cor();
    refresh_cor(false).catch(() => {});
  });

  document.addEventListener('mantto:permissions-updated', () => {
    clearBulk_cor();
    clearPersonalCatalog_cor();
    disposeAdjustersCalendar_cor(true);
    const current = window.ManttoRouter && window.ManttoRouter.getCurrent ? window.ManttoRouter.getCurrent() : null;
    if(current && current.route === 'instalaciones-dashboard'){
      state.loaded = false;
      refresh_cor(true).catch(() => {});
    }
  });

  for(const event of ['mantto:auth-ready','mantto:view-user-changed','mantto:session-expired','mantto:logout']){
    document.addEventListener(event,()=>{
      clearBulk_cor();
      clearPersonalCatalog_cor();
      disposeAdjustersCalendar_cor(true);
    });
  }

  window.ManttoInstalacionesDashboard_cor = {
    init:init_cor,
    refresh:refresh_cor
  };
})();

