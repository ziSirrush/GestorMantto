(function(){
  // [Aster | 2026-09-03 | ASTER-MG | FASE 1 PVO-PRODUCCION NAVEGACION V001]
  const routeNames = {
    home:'Inicio', resumen:'Resumen del día', tickets:'Tickets', callcenter:'Dashboard Call Center',
    operativo:'Dashboard Operativo', informes:'Informes', portafolio:'Dashboard Portafolio', movimientos:'Movimientos Portafolio', 'movimientos-criticos':'Movimientos Críticos',
    proyectos:'Proyectos', criticos:'Equipos Críticos', usuarios:'Usuarios', 'visor-usuarios':'Visor de usuarios',
    tareas:'Tareas', activity:'Actividad reciente', 'panel-control':'Panel de Control', 'offline-configuracion':'Modo Offline', control:'Centro de Control',
    help:'Centro de Ayuda', notifications:'Notificaciones', services:'Estado de servicios',
    profile:'Perfil de usuario', 'support-request':'Solicitud de soporte', detalle:'Detalle',
    'cobranza-dashboard':'Dashboard Cobranza', 'cobranza-estados-cuenta':'Estados de Cuenta', 'cobranza-aditivas':'Aditivas',
    'logistica-dashboard':'Dashboard Logística', 'logistica-reporte':'Reporte de Logística', 'logistica-pvo':'PVO', 'logistica-produccion':'PVO-Producción', 'logistica-produccion-nuevo':'Agregar PVO-Producción', 'logistica-produccion-detalle':'Detalle de PVO-Producción', 'logistica-documentos':'Documentos de Producción',
    'instalaciones-dashboard':'Dashboard Instalaciones', 'instalaciones-proyectos':'Proyectos de Instalación',
    'instalaciones-concentrado-cliente':'Concentrado Cliente', 'instalaciones-reporte':'Reporte de Instalaciones',
    'instalaciones-ajuste':'Ajuste', 'instalaciones-carpetas':'Carpetas', 'instalaciones-pmm':'PM&M', 'instalaciones-documentacion':'Documentación Pendiente', 'instalaciones-cerrados':'Proyectos Cerrados', 'instalaciones-administracion':'Administración', 'instalaciones-programacion-personal':'Programación de Personal',
    'ventas-dashboard':'Dashboard Ventas', 'ventas-vendidos':'Vendidos', 'ventas-proyeccion':'Proyección', 'ventas-perdidos':'Perdidos',
    'ventas-fotos-mapa':'Fotos Mapa', 'ventas-clientes':'Clientes', 'ventas-clientes-nuevo':'Nuevo cliente', 'ventas-clientes-detalle':'Detalle del cliente', 'ventas-cotizaciones':'Cotizaciones', 'ventas-cotizaciones-nueva':'Nueva cotización', 'ventas-cotizaciones-editar':'Editar cotización', 'ventas-cotizaciones-detalle':'Detalle de cotización',
    'ventas-prospeccion':'Prospección', 'ventas-prospeccion-nueva':'Nueva visita', 'ventas-prospeccion-detalle':'Detalle de visita', 'ventas-mapa-prospeccion':'Mapa Prospección', 'ventas-asignacion-redes':'Asignación Redes', 'ventas-asignacion-redes-detalle':'Detalle de Asignación a Redes', 'ventas-asignacion-redes-formulario':'Formulario de Asignación a Redes',
    'almacen-dashboard':'Dashboard Almacén', 'almacen-inventario':'Inventario', 'almacen-stock':'Stock',
    'almacen-prestamos':'Préstamos', 'almacen-resguardos':'Resguardos', 'almacen-auditoria':'Auditoría', 'almacen-carga':'Carga de Información',
    'cx-dashboard':'Dashboard CX', 'cx-encuestas':'Encuestas', 'cx-visitas':'Visitas', 'entregas-control':'Control de Entregas',
    'legal-dashboard':'Dashboard Legal', 'legal-contratos':'Contratos', 'legal-suspendidos':'Suspendidos',
    'soporte-dashboard':'Dashboard de Soporte', 'soporte-solicitudes':'Solicitudes de Soporte', 'soporte-chats':'Chats de Soporte',
    'experimental-ns-resumen-dia':'Resumen del Día · NS',
    'experimental-ns-equipos-criticos':'Equipos Críticos · NS',
    'experimental-ns-proyectos-mantenimiento':'Proyectos de Mantenimiento · NS',
    'experimental-ns-equipos-parados':'Equipos Parados · NS',
    'experimental-atencion-prioritaria':'Atención Prioritaria', 'experimental-resumen-dia':'Resumen del Día',
    'experimental-entregas-recientes':'Entregas Recientes',
    'operacion-portal-resumen-dia':'Resumen del día (Portal)',
    'operacion-portal-alertas-prioritarias':'Alertas prioritarias (Portal)',
    'operacion-portal-equipos-detenidos':'Equipos detenidos (Portal)',
    'operacion-portal-equipos-criticos':'Equipos críticos (Portal)',
    'operacion-portal-tickets-abiertos':'Tickets abiertos (Portal)',
    'operacion-portal-infografias':'Infografías (Portal)',
    'operacion-portal-mantenimientos':'Mantenimientos (Portal)',
    'portafolio-portal-movimientos-portafolio':'Movimientos portafolio (Portal)',
    'portafolio-portal-portafolio-actual':'Portafolio actual (Portal)',
    'portafolio-portal-buscador-global':'Buscador Global (Portal)',
    'portal-blt-jf-movimientos-portafolio':'Movimientos Portafolio (JF)',
    'portal-blt-jf-portafolio-total':'Portafolio Total (JF)',
    'portal-blt-jf-equipos-criticos':'Equipos Críticos (JF)',
    'portal-blt-jf-equipos-parados':'Equipos Parados (JF)',
    'portal-blt-jf-infografias':'Infografías (JF)',
    'portal-blt-jf-uso-app':'Uso de la APP (JF)',
    'portal-blt-jf-tipos-precalculo':'Tiempos Precalculo (JF)',
    'portal-blt-jf-encuestas-satisfaccion':'Encuestas de satisfacción (JF)',
    'portal-blt-jf-kpis':'KPIS (JF)',
    'cobranza-uni-dashboard':'Dashboard Cobranza', 'cobranza-uni-estados-cuenta':'Gestión de Crédito', 'cobranza-uni-mp-pro':'Mantenimiento Preventivo', 'cobranza-uni-aditivas':'Venta Adicional', 'cobranza-uni-administracion':'Administración'
  };

  const EXPERIMENTAL_ROUTES_EXP = new Set([
    'experimental-atencion-prioritaria',
    'experimental-resumen-dia',
    'experimental-entregas-recientes'
  ]);
  // Rutas retiradas de la interfaz. Los marcadores y estados de navegación
  // anteriores regresan a Inicio sin conceder acceso a otra agrupación.
  const RETIRED_EXPERIMENTAL_ROUTES_EXP = new Set([
    'experimental-equipos-criticos',
    'experimental-dashboard-call-center',
    'experimental-proyectos-criticos'
  ]);
  // Rutas exclusivas de los modulos JF: nunca reutilizar vistas existentes.
  const PORTAL_BLT_JF_ROUTES = new Set([
    'portal-blt-jf-movimientos-portafolio',
    'portal-blt-jf-portafolio-total',
    'portal-blt-jf-equipos-criticos',
    'portal-blt-jf-equipos-parados',
    'portal-blt-jf-infografias',
    'portal-blt-jf-uso-app',
    'portal-blt-jf-tipos-precalculo',
    'portal-blt-jf-encuestas-satisfaccion',
    'portal-blt-jf-kpis'
  ]);
  // Operación Portal: destinos independientes, sin acceso heredado de JF.
  const OPERACION_PORTAL_ROUTES = new Set([
    'operacion-portal-resumen-dia',
    'operacion-portal-alertas-prioritarias',
    'operacion-portal-equipos-detenidos',
    'operacion-portal-equipos-criticos',
    'operacion-portal-tickets-abiertos',
    'operacion-portal-infografias'
  ]);
  // Portal: solo contenedores registrados; sin iframe, pases ni consultas propias.
  const PORTAL_PENDING_ROUTES = new Map([
    ['operacion-portal-mantenimientos', 'Operación'],
    ['portafolio-portal-movimientos-portafolio', 'Portafolio'],
    ['portafolio-portal-portafolio-actual', 'Portafolio'],
    ['portafolio-portal-buscador-global', 'Portafolio']
  ]);
  const COBRANZA_ROUTES_UNI = new Set([
    'cobranza-uni-dashboard',
    'cobranza-uni-estados-cuenta',
    'cobranza-uni-mp-pro',
    'cobranza-uni-aditivas'
  ]);

  const ALMACEN_ROUTES = new Set([
    'almacen-dashboard',
    'almacen-inventario',
    'almacen-stock',
    'almacen-prestamos',
    'almacen-resguardos',
    'almacen-auditoria',
    'almacen-carga'
  ]);

  let currentRoute = 'home';
  let currentPayload = null;
  const historyStack = [];
  let navigationDepth = 0;
  let navigationEpoch = 0;
  let pendingAppBack = null;
  const beforeLeaveGuards = new Map();
  let restoringCancelledPopstate = null;
  let initialRouteRestored = false;
  let navigationSequence = 0;
  const NAV_CURRENT_KEY = 'mantto:navigation:current';
  const NAV_HISTORY_KEY = 'mantto:navigation:history';
  const NAV_EPOCH_KEY = 'mantto:navigation:epoch';

  function readSession(key, fallback){
    try{
      const raw = window.sessionStorage ? window.sessionStorage.getItem(key) : null;
      return raw ? JSON.parse(raw) : fallback;
    }catch(e){ return fallback; }
  }
  function writeSession(key, value){
    try{ if(window.sessionStorage) window.sessionStorage.setItem(key, JSON.stringify(value)); }catch(e){}
  }
  function contextKey(route, payload){ return String(route || 'home') + '::' + payloadKey(payload); }
  function activeView(){ return document.querySelector('.view.active'); }
  function captureControls(root){
    const values = {};
    if(!root) return values;
    root.querySelectorAll('input,select,textarea').forEach(function(el, index){
      const key = el.id ? 'id:'+el.id : (el.name ? 'name:'+el.name+':'+index : 'idx:'+index);
      if(el.type === 'checkbox' || el.type === 'radio') values[key] = { checked:!!el.checked };
      else values[key] = { value:el.value };
    });
    return values;
  }
  function captureContext(route, payload){
    const view = activeView();
    const main = document.querySelector('.main-content');
    return {
      key:contextKey(route, payload),
      scroll:{
        view:view ? Number(view.scrollTop) || 0 : 0,
        main:main ? Number(main.scrollTop) || 0 : 0,
        window:Number(window.scrollY || window.pageYOffset) || 0
      },
      controls:captureControls(view),
      capturedAt:Date.now()
    };
  }
  function restoreControls(root, controls){
    if(!root || !controls) return;
    let index = 0;
    root.querySelectorAll('input,select,textarea').forEach(function(el){
      const key = el.id ? 'id:'+el.id : (el.name ? 'name:'+el.name+':'+index : 'idx:'+index);
      index += 1;
      const saved = controls[key];
      if(!saved) return;
      if(Object.prototype.hasOwnProperty.call(saved,'checked')) el.checked = !!saved.checked;
      else if(Object.prototype.hasOwnProperty.call(saved,'value')) el.value = saved.value;
    });
  }
  function restoreContext(context){
    if(!context) return;
    const apply = function(){
      const view = activeView();
      const main = document.querySelector('.main-content');
      restoreControls(view, context.controls);
      if(view) view.scrollTop = Number(context.scroll && context.scroll.view) || 0;
      if(main) main.scrollTop = Number(context.scroll && context.scroll.main) || 0;
      window.scrollTo?.({ top:Number(context.scroll && context.scroll.window) || 0, behavior:'auto' });
      document.dispatchEvent(new CustomEvent('mantto:navigation-restore',{ detail:{ route:currentRoute, payload:currentPayload, context:context } }));
    };
    window.setTimeout(apply, 0);
    window.setTimeout(apply, 160);
    window.setTimeout(apply, 450);
  }
  function resetScroll(){
    const view = activeView();
    const main = document.querySelector('.main-content');
    if(view) view.scrollTop = 0;
    if(main) main.scrollTop = 0;
    window.scrollTo?.({top:0,behavior:'auto'});
  }
  function saveCurrentRoute(){
    writeSession(NAV_CURRENT_KEY,{ route:currentRoute || 'home', payload:currentPayload || null, savedAt:Date.now() });
    writeSession(NAV_HISTORY_KEY,{
      route:currentRoute || 'home',
      payload:currentPayload || null,
      history:historyStack.map(function(entry){ return {route:entry.route,payload:entry.payload || null}; }),
      depth:navigationDepth,
      epoch:navigationEpoch
    });
  }
  function updateBrowserCurrentContext(context){
    if(!window.history) return;
    try{
      const previous = window.history.state || {};
      window.history.replaceState(Object.assign({}, previous, { mantto:true, route:currentRoute, payload:currentPayload, context:context || null }), '', routeUrl(currentRoute,currentPayload));
    }catch(e){}
  }
  function parseHashRoute(){
    const raw = String(window.location.hash || '').replace(/^#\/?/,'');
    if(!raw) return null;
    const parts = raw.split('/').filter(Boolean).map(function(v){ try{return decodeURIComponent(v);}catch(e){return v;} });
    if(!parts.length) return null;
    const route = parts[0];
    if(route === 'detalle' && parts[1] && parts[2]) return { route:'detalle', payload:{ type:parts[1], id:parts.slice(2).join('/') } };
    if(route === 'callcenter' && parts[1]) return { route:'callcenter', payload:{ view:parts[1] } };
    return { route:route, payload:parts[1] ? { id:parts.slice(1).join('/') } : null };
  }

  function canonicalRoute(route){
    const value = String(route || 'home');
    if(RETIRED_EXPERIMENTAL_ROUTES_EXP.has(value))return 'home';
    return value === 'logistica-pvo' || value === 'logistica-documentos' ? 'logistica-produccion' : value;
  }

  function directDetailDestination(route,payload){
    const rawRoute=String(route||'home');
    if(RETIRED_EXPERIMENTAL_ROUTES_EXP.has(rawRoute))return {route:'home',payload:null};
    const data=payload&&typeof payload==='object'?Object.assign({},payload):payload;
    if(!data||typeof data!=='object')return {route:rawRoute,payload:data||null};

    const directId=(...values)=>{
      for(const value of values){
        if(value!==undefined&&value!==null&&String(value).trim()!=='')return value;
      }
      return null;
    };
    let id=null;

    if(rawRoute==='proyectos'){
      id=directId(data.proyecto,data.project,data.codigo,data.id);
      if(id!=null)return {route:'detalle',payload:Object.assign({},data,{type:'proyecto',id:String(id)})};
    }

    if(rawRoute==='portafolio'){
      if(data.view==='categoria'||data.categoria||String(data.id||'').startsWith('categoria-'))return {route:rawRoute,payload:data};
      id=directId(data.equipo,data.codigo,data.id);
      if(id!=null)return {route:'detalle',payload:Object.assign({},data,{type:'equipo',id:String(id)})};
    }

    if(rawRoute==='tickets'){
      id=directId(data.ticket,data.folio,data.id);
      if(id!=null)return {route:'detalle',payload:Object.assign({},data,{type:'ticket',id:String(id)})};
    }

    if(rawRoute==='instalaciones-proyectos'){
      id=directId(data.id,data.proyecto,data.project,data.codigo);
      if(id!=null)return {route:'detalle',payload:Object.assign({},data,{
        type:'proyecto',id:String(id),
        source:data.source||'instalaciones-proyectos',
        template:data.template||'cliente-unificado'
      })};
    }

    const dedicated={
      'ventas-clientes':'ventas-clientes-detalle',
      'ventas-cotizaciones':'ventas-cotizaciones-detalle',
      'ventas-prospeccion':'ventas-prospeccion-detalle',
      'ventas-asignacion-redes':'ventas-asignacion-redes-detalle'
    };
    if(dedicated[rawRoute]){
      id=directId(data.id,data.id_cliente,data.id_cotizacion,data.id_pros,data.id_redes);
      if(id!=null){
        const next=Object.assign({},data,{id:id});
        if(rawRoute==='ventas-prospeccion'&&!next.id_pros)next.id_pros=id;
        return {route:dedicated[rawRoute],payload:next};
      }
    }

    if(rawRoute==='logistica-produccion'){
      id=directId(data.id_produccion,data.id);
      if(id!=null)return {route:'logistica-produccion-detalle',payload:Object.assign({},data,{id:id})};
    }

    if(rawRoute==='logistica-reporte'){
      id=directId(data.detailId,data.id_log_ops,data.id);
      if(id!=null)return {route:'logistica-reporte',payload:Object.assign({},data,{detailId:id})};
    }

    return {route:rawRoute,payload:data};
  }

  function label(route){ return routeNames[route] || route || 'Inicio'; }
  function safeText(value){
    const text = value === null || value === undefined ? '' : String(value);
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function payloadKey(payload){ try{return JSON.stringify(payload || null);}catch(e){return ''; } }
  function restoreHistoryStack(entries){
    historyStack.length = 0;
    if(!Array.isArray(entries)) return;
    entries.slice(-25).forEach(function(entry){
      if(!entry || !entry.route) return;
      const destination=directDetailDestination(entry.route,entry.payload || null);
      historyStack.push({route:canonicalRoute(destination.route),payload:destination.payload || null,context:null});
    });
  }
  function routeUrl(route, payload){
    let hash = '#/' + encodeURIComponent(route || 'home');
    if(route === 'detalle' && payload && payload.type && payload.id){
      hash += '/' + encodeURIComponent(payload.type) + '/' + encodeURIComponent(payload.id);
    } else if(route === 'callcenter' && payload && payload.view && payload.view !== 'dashboard'){
      hash += '/' + encodeURIComponent(payload.view);
    } else if(payload && payload.id) hash += '/' + encodeURIComponent(payload.id);
    return hash;
  }
  function syncBrowserHistory(route, payload, replace, scrollY){
    if(!window.history) return;
    const state = {
      mantto:true, route:route || 'home', payload:payload || null,
      scrollY:Number(scrollY)||0, context:null,
      manttoHistory:historyStack.map(function(entry){ return {route:entry.route,payload:entry.payload || null}; }),
      manttoDepth:navigationDepth, manttoEpoch:navigationEpoch
    };
    const url = routeUrl(route || 'home', payload || null);
    try{
      if(replace) window.history.replaceState(state, '', url);
      else window.history.pushState(state, '', url);
    }catch(e){}
  }

  function defaultBackTarget(route,payload){
    const data = payload || {};
    switch(route){
      case 'ventas-prospeccion-nueva': return {route:'ventas-prospeccion'};
      case 'ventas-prospeccion-detalle': return {route:data.origen === 'ventas-mapa-prospeccion' ? 'ventas-mapa-prospeccion' : 'ventas-prospeccion'};
      case 'ventas-asignacion-redes-formulario': return data.mode === 'edit' && data.id
        ? {route:'ventas-asignacion-redes-detalle',payload:{id:data.id}} : {route:'ventas-asignacion-redes'};
      case 'ventas-asignacion-redes-detalle': return {route:'ventas-asignacion-redes'};
      case 'ventas-clientes-nuevo': return data.returnTo === 'ventas-cotizaciones-nueva'
        ? {route:'ventas-cotizaciones-nueva',payload:{createdClient:true}} : {route:'ventas-clientes'};
      case 'ventas-clientes-detalle': return {route:'ventas-clientes'};
      case 'ventas-cotizaciones-nueva': return data.originProspection?.id_pros
        ? {route:'ventas-prospeccion-detalle',payload:{id_pros:data.originProspection.id_pros}} : {route:'ventas-cotizaciones'};
      case 'ventas-cotizaciones-editar': return data.id
        ? {route:'ventas-cotizaciones-detalle',payload:{id:data.id}} : {route:'ventas-cotizaciones'};
      case 'ventas-cotizaciones-detalle': return {route:'ventas-cotizaciones'};
      case 'logistica-produccion-nuevo':
      case 'logistica-produccion-detalle': return {route:'logistica-produccion'};
      case 'logistica-reporte': return data.detailId || data.id_log_ops
        ? {route:'logistica-reporte'} : null;
      case 'usuarios': return data.id || data.id_SB ? {route:'usuarios'} : null;
      case 'tareas': return data.id || data.action ? {route:'home'} : null;
      case 'soporte-solicitudes': return data.mode === 'requester'
        ? {route:data.backRoute || 'help',payload:{section:'my-requests'}}
        : (data.id ? {route:'soporte-solicitudes'} : null);
      case 'portafolio': return data.view === 'categoria' ? {route:'portafolio'} : null;
      case 'callcenter': return data.view === 'u365-proyectos' || data.view === 'u365-equipos'
        ? {route:'callcenter',payload:{view:'dashboard'}} : null;
      case 'cobranza-estados-cuenta': return data.mode || data.ppns
        ? {route:'cobranza-estados-cuenta',payload:data.mode === 'edit' && data.ppns ? {ppns:data.ppns} : null} : null;
      case 'cobranza-aditivas': return data.mode || data.id
        ? {route:'cobranza-aditivas',payload:data.mode === 'edit' && data.id ? {id:data.id} : null} : null;
      default: return null;
    }
  }

  function updateBackButton(){
    const btn = document.getElementById('app-back-btn');
    const lbl = document.getElementById('app-back-label');
    const last = historyStack[historyStack.length - 1];
    if(!btn || !lbl) return;
    if(currentRoute === 'home' && navigationDepth === 0){
      btn.hidden = true;
      btn.disabled = true;
      lbl.textContent = 'Inicio';
      btn.title = 'Ya estás en Inicio';
      return;
    }
    btn.hidden = false;
    if(!last){
      const fallback = defaultBackTarget(currentRoute,currentPayload);
      btn.disabled = false;
      lbl.textContent = navigationDepth > 0 ? 'Atrás' : label(fallback?.route || 'home');
      btn.title = navigationDepth > 0 ? 'Volver a la vista anterior' : 'Volver a ' + label(fallback?.route || 'home');
      return;
    }
    btn.disabled = false;
    lbl.textContent = label(last.route);
    btn.title = 'Volver a ' + label(last.route);
  }

  function updateContext(route, subtitle){
    const title = document.getElementById('app-context-title');
    const sub = document.getElementById('app-context-subtitle');
    if(title) title.textContent = label(route);
    if(sub) sub.textContent = subtitle || 'Entorno de pruebas · navegación preparada';
    updateBackButton();
  }

  function setActiveSide(route){
    const sideRoute = route === 'logistica-produccion-nuevo' || route === 'logistica-produccion-detalle'
      ? 'logistica-produccion'
      : route;
    let activeItem = null;
    document.querySelectorAll('.side-item').forEach(function(button){
      const active = button.dataset.route === sideRoute;
      button.classList.toggle('active', active);
      if(active) activeItem = button;
    });
    const sidebar = document.getElementById('sidebar');
    const activeGroup = activeItem ? activeItem.closest('.side-group') : null;
    const canExpandGroup = sidebar && !sidebar.classList.contains('collapsed');
    document.querySelectorAll('.side-group').forEach(function(group){
      const isActiveGroup = Boolean(activeGroup && group === activeGroup);
      const shouldOpen = Boolean(canExpandGroup && isActiveGroup);

      // El grupo conserva el estado visual activo aunque la barra esté contraída.
      // Así, el emoji del área actual queda resaltado igual que Inicio/Usuarios.
      group.classList.toggle('active', isActiveGroup);
      group.classList.toggle('open', shouldOpen);

      const toggle = group.querySelector('.side-group-toggle');
      if(toggle){
        toggle.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
        toggle.setAttribute('aria-current', isActiveGroup ? 'true' : 'false');
      }
    });
  }

  function activateViewById(viewId){
    document.querySelectorAll('.view').forEach(v=>{
      v.classList.remove('active');
      v.setAttribute('aria-hidden','true');
      v.style.display='none';
    });
    const view=document.getElementById(viewId);
    if(!view) return null;
    view.classList.add('active');
    view.removeAttribute('aria-hidden');
    view.style.display='block';
    view.scrollTop=0;
    const main=document.querySelector('.main-content');
    if(main) main.scrollTop=0;
    return view;
  }


  function showResumen(){
    const rv=document.getElementById('view-resumen');
    if(!rv) return false;
    activateViewById('view-resumen');
    setActiveSide('resumen');
    updateContext('resumen','Resumen ejecutivo diario · datos reales desde Aiven');
    if(window.ManttoResumenDia) window.ManttoResumenDia.init();
    return true;
  }


  function showCriticos(){
    const view=document.getElementById('view-criticos');
    if(!view) return false;
    activateViewById('view-criticos');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="ec-page"><section class="ec-head card"><div><p class="ec-eyebrow">Cargando módulo</p><h1>Equipos Críticos</h1><p>Inicializando vista de pruebas...</p></div></section></div>';
    }
    setActiveSide('criticos');
    updateContext('criticos','Equipos y proyectos críticos · criterios configurables por usuario');
    if(window.ManttoEquiposCriticos) window.ManttoEquiposCriticos.init();
    return true;
  }

  function showMovimientosCriticos(){
    const view=document.getElementById('view-movimientos-criticos');
    if(!view) return false;
    activateViewById('view-movimientos-criticos');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="mc-page"><section class="mc-card mc-head"><div><p class="mc-eyebrow">Cargando módulo</p><h1>Movimientos Críticos</h1><p>Inicializando histórico semanal...</p></div></section></div>';
    }
    setActiveSide('movimientos-criticos');
    updateContext('movimientos-criticos','Movimientos Críticos · entradas y salidas semanales de criticidad corporativa 3 BLT / U35');
    if(window.ManttoMovimientosCriticos) window.ManttoMovimientosCriticos.init();
    return true;
  }


  function showPortafolio(){
    const view=document.getElementById('view-portafolio');
    if(!view) return false;
    activateViewById('view-portafolio');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="pf-page"><section class="pf-card pf-head"><div><p class="pf-eyebrow">Cargando módulo</p><h1>Portafolio</h1><p>Inicializando vista de pruebas...</p></div></section></div>';
    }
    setActiveSide('portafolio');
    updateContext('portafolio','Dashboard Portafolio · datos reales desde Aiven');
    if(window.ManttoPortafolio) window.ManttoPortafolio.init(currentPayload);
    return true;
  }


  function showProyectos(){
    const view=document.getElementById('view-proyectos');
    if(!view) return false;
    activateViewById('view-proyectos');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="proy-page"><section class="proy-card proy-head"><div><p class="proy-eyebrow">Cargando módulo</p><h1>Proyectos</h1><p>Inicializando vista de pruebas...</p></div></section></div>';
    }
    setActiveSide('proyectos');
    updateContext('proyectos','Proyectos · vista agregada desde Portafolio y Tickets Aiven');
    // El payload con id es una instruccion de apertura de una sola vez.
    // Se limpia antes de que el detalle navegue para que al regresar a Proyectos
    // no vuelva a abrir automaticamente el mismo proyecto.
    const launchPayload = currentPayload;
    if(launchPayload && (launchPayload.id || launchPayload.proyecto || launchPayload.project || launchPayload.codigo)){
      currentPayload = null;
    }
    if(window.ManttoProyectos) window.ManttoProyectos.init(launchPayload);
    return true;
  }


  function showCallCenter(){
    const view=document.getElementById('view-callcenter');
    if(!view) return false;
    activateViewById('view-callcenter');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="cc-page"><section class="cc-card cc-head"><div><p class="cc-eyebrow">Cargando módulo</p><h1>Dashboard Call Center</h1><p>Inicializando vista de pruebas...</p></div></section></div>';
    }
    setActiveSide('callcenter');
    updateContext('callcenter','Dashboard Call Center · KPIs y llamadas por período desde Aiven');
    if(window.ManttoCallCenter) window.ManttoCallCenter.init(currentPayload || { view:'dashboard' });
    return true;
  }


  function showOperativo(){
    const view=document.getElementById('view-operativo');
    if(!view) return false;
    activateViewById('view-operativo');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="op-page"><section class="op-card op-head"><div><p class="op-eyebrow">Cargando módulo</p><h1>Dashboard Operativo</h1><p>Inicializando vista de pruebas...</p></div></section></div>';
    }
    setActiveSide('operativo');
    updateContext('operativo','Dashboard Operativo · cumplimiento mensual, preventivos y Vo.Bo. desde Aiven');
    if(window.ManttoDashboardOperativo) window.ManttoDashboardOperativo.init();
    return true;
  }

  function showInformes(){
    const view=document.getElementById('view-informes');
    if(!view) return false;
    activateViewById('view-informes');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="inf-page"><section class="inf-card inf-head"><div><h1>Informes</h1><p>Inicializando módulo de informes...</p></div></section></div>';
    }
    setActiveSide('informes');
    updateContext('informes','Informes ejecutivos de mantenimiento · alcance y actividad desde Aiven');
    if(window.ManttoOperacionInformes) window.ManttoOperacionInformes.init();
    return true;
  }


  function showMovimientos(){
    const view=document.getElementById('view-movimientos');
    if(!view) return false;
    activateViewById('view-movimientos');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="mov-page"><section class="mov-card mov-head"><div><p class="mov-eyebrow">Cargando módulo</p><h1>Movimientos de Portafolio</h1><p>Inicializando vista de pruebas...</p></div></section></div>';
    }
    setActiveSide('movimientos');
    updateContext('movimientos','Movimientos de Portafolio · comparación mensual de estatus desde Aiven');
    if(window.ManttoMovimientosPortafolio) window.ManttoMovimientosPortafolio.init();
    return true;
  }




  function showInstalacionesDashboard_cor(){
    const view=document.getElementById('view-instalaciones-dashboard');
    if(!view) return false;
    activateViewById('view-instalaciones-dashboard');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="idb-cor-page"><section class="idb-cor-card idb-cor-head"><div><p class="idb-cor-eyebrow">Cargando módulo</p><h1>Dashboard Supervisores</h1><p>Inicializando Dashboard de Instalaciones...</p></div></section></div>';
    }
    setActiveSide('instalaciones-dashboard');
    updateContext('instalaciones-dashboard','Dashboard Supervisores · seguimiento operativo y Modo Junta');
    if(window.ManttoInstalacionesDashboard_cor) window.ManttoInstalacionesDashboard_cor.init(currentPayload || null);
    return true;
  }


  function showInstalacionesProyectos(){
    const view=document.getElementById('view-instalaciones-proyectos');
    if(!view) return false;
    activateViewById('view-instalaciones-proyectos');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="insproy-page"><section class="insproy-card insproy-head"><div><p class="insproy-eyebrow">Cargando módulo</p><h1>Proyectos de Instalación</h1><p>Inicializando vista de pruebas...</p></div></section></div>';
    }
    setActiveSide('instalaciones-proyectos');
    updateContext('instalaciones-proyectos','Proyectos de Instalación · gestión integral desde Aiven');
    if(window.ManttoInstalacionesProyectos) window.ManttoInstalacionesProyectos.init(currentPayload || null);
    return true;
  }

  function showInstalacionesCerrados(){
    const view=document.getElementById('view-instalaciones-cerrados');
    if(!view) return false;
    activateViewById('view-instalaciones-cerrados');
    setActiveSide('instalaciones-cerrados');
    updateContext('instalaciones-cerrados','Proyectos Cerrados · datos reales desde Aiven');
    if(window.ManttoInstalacionesCerrados) window.ManttoInstalacionesCerrados.init();
    return true;
  }

  function showVentasDashboard(){
    const view=document.getElementById('view-ventas-dashboard');
    if(!view) return false;
    activateViewById('view-ventas-dashboard');
    setActiveSide('ventas-dashboard');
    updateContext('ventas-dashboard','Dashboard Ventas · selector maestro y filtros comerciales');
    if(window.ManttoVentasDashboard) window.ManttoVentasDashboard.init(currentPayload || null);
    return true;
  }

  function showVentasFotosMapa(){
    const view=document.getElementById('view-ventas-fotos-mapa');
    if(!view) return false;
    activateViewById('view-ventas-fotos-mapa');
    setActiveSide('ventas-fotos-mapa');
    updateContext('ventas-fotos-mapa','Fotografías de proyectos por estado · CORELLIAN + UNITED');
    if(window.ManttoVentasFotosMapa) window.ManttoVentasFotosMapa.init();
    return true;
  }

  function showVentasClientes(){
    const view=document.getElementById('view-ventas-clientes');
    if(!view) return false;
    activateViewById('view-ventas-clientes');
    setActiveSide('ventas-clientes');
    updateContext('ventas-clientes','Clientes · directorio comercial y contactos desde Aiven');
    if(window.ManttoVentasClientes) window.ManttoVentasClientes.init(currentPayload || null);
    return true;
  }

  function showVentasClientesNuevo(){
    const view=document.getElementById('view-ventas-clientes-nuevo');
    if(!view) return false;
    activateViewById('view-ventas-clientes-nuevo');
    setActiveSide('ventas-clientes');
    updateContext('ventas-clientes-nuevo','Nuevo cliente · alta comercial y contacto principal en Aiven');
    if(window.ManttoVentasClientesNuevo) window.ManttoVentasClientesNuevo.init(currentPayload || null);
    return true;
  }

  function showVentasClientesDetalle(){
    const view=document.getElementById('view-ventas-clientes-detalle');
    if(!view) return false;
    activateViewById('view-ventas-clientes-detalle');
    setActiveSide('ventas-clientes');
    updateContext('ventas-clientes-detalle','Detalle de cliente · contactos y actividad comercial desde Aiven');
    if(window.ManttoVentasClientesDetalle) window.ManttoVentasClientesDetalle.init(currentPayload || null);
    return true;
  }

  function showVentasCotizaciones(){
    const view=document.getElementById('view-ventas-cotizaciones');
    if(!view) return false;
    activateViewById('view-ventas-cotizaciones');
    setActiveSide('ventas-cotizaciones');
    updateContext('ventas-cotizaciones','Cotizaciones · gestión comercial, comentarios y archivos desde Aiven');
    if(window.ManttoVentasCotizaciones) window.ManttoVentasCotizaciones.init();
    return true;
  }


  function showVentasCotizacionesNueva(){
    const view=document.getElementById('view-ventas-cotizaciones-nueva');
    if(!view) return false;
    activateViewById('view-ventas-cotizaciones-nueva');
    setActiveSide('ventas-cotizaciones');
    updateContext('ventas-cotizaciones-nueva','Nueva cotización · alta comercial desde Aiven');
    if(window.ManttoVentasCotizacionesNueva) window.ManttoVentasCotizacionesNueva.init(currentPayload || null);
    return true;
  }

  function showVentasCotizacionesEditar(){
    const view=document.getElementById('view-ventas-cotizaciones-nueva');
    if(!view) return false;
    activateViewById('view-ventas-cotizaciones-nueva');
    setActiveSide('ventas-cotizaciones');
    updateContext('ventas-cotizaciones-editar','Editar cotización · actualización de registro existente en Aiven');
    if(window.ManttoVentasCotizacionesEditar) window.ManttoVentasCotizacionesEditar.init(currentPayload || null);
    return true;
  }


  function showVentasCotizacionesDetalle(){
    const view=document.getElementById('view-ventas-cotizaciones-detalle');
    if(!view) return false;
    activateViewById('view-ventas-cotizaciones-detalle');
    setActiveSide('ventas-cotizaciones');
    updateContext('ventas-cotizaciones-detalle','Detalle de cotización · información comercial desde Aiven');
    if(window.ManttoVentasCotizacionesDetalle) window.ManttoVentasCotizacionesDetalle.init(currentPayload || null);
    return true;
  }

  function showVentasVendidos(){
    const view=document.getElementById('view-ventas-vendidos');
    if(!view) return false;
    activateViewById('view-ventas-vendidos');
    setActiveSide('ventas-vendidos');
    updateContext('ventas-vendidos','Vendidos · cierres comerciales confirmados desde Aiven');
    if(window.ManttoVentasVendidos) window.ManttoVentasVendidos.init();
    return true;
  }

  function showVentasProyeccion(){
    const view=document.getElementById('view-ventas-proyeccion');
    if(!view) return false;
    activateViewById('view-ventas-proyeccion');
    setActiveSide('ventas-proyeccion');
    updateContext('ventas-proyeccion','Proyección · cotizaciones activas por etapa comercial desde Aiven');
    if(window.ManttoVentasProyeccion) window.ManttoVentasProyeccion.init();
    return true;
  }

  function showVentasPerdidos(){
    const view=document.getElementById('view-ventas-perdidos');
    if(!view) return false;
    activateViewById('view-ventas-perdidos');
    setActiveSide('ventas-perdidos');
    updateContext('ventas-perdidos','Perdidos · cotizaciones perdidas por fecha de cambio de estatus');
    if(window.ManttoVentasPerdidos) window.ManttoVentasPerdidos.init();
    return true;
  }

  function showVentasProspeccion(){
    const view=document.getElementById('view-ventas-prospeccion');
    if(!view) return false;
    activateViewById('view-ventas-prospeccion');
    setActiveSide('ventas-prospeccion');
    updateContext('ventas-prospeccion','Prospección · estructura visual de visitas comerciales');
    if(window.ManttoVentasProspeccion) window.ManttoVentasProspeccion.init();
    return true;
  }

  function showVentasProspeccionNueva(){
    const view=document.getElementById('view-ventas-prospeccion-nueva');
    if(!view) return false;
    activateViewById('view-ventas-prospeccion-nueva');
    setActiveSide('ventas-prospeccion');
    updateContext('ventas-prospeccion-nueva','Nueva visita · alta de prospección en Aiven');
    if(window.ManttoVentasProspeccionNueva) window.ManttoVentasProspeccionNueva.init(currentPayload || null);
    return true;
  }

  function showVentasProspeccionDetalle(){
    const view=document.getElementById('view-ventas-prospeccion-detalle');
    if(!view) return false;
    activateViewById('view-ventas-prospeccion-detalle');
    setActiveSide('ventas-prospeccion');
    updateContext('ventas-prospeccion-detalle','Detalle de visita · información comercial desde Aiven');
    if(window.ManttoVentasProspeccionDetalle) window.ManttoVentasProspeccionDetalle.init(currentPayload || null);
    return true;
  }

  function showVentasMapaProspeccion(){
    const view=document.getElementById('view-ventas-mapa-prospeccion');
    if(!view) return false;
    activateViewById('view-ventas-mapa-prospeccion');
    setActiveSide('ventas-mapa-prospeccion');
    updateContext('ventas-mapa-prospeccion','Mapa Prospección · visualización geográfica de visitas');
    if(window.ManttoVentasMapaProspeccion) window.ManttoVentasMapaProspeccion.init(currentPayload || null);
    return true;
  }

  function showVentasAsignacionRedes(){
    const view=document.getElementById('view-ventas-asignacion-redes');
    if(!view) return false;
    activateViewById('view-ventas-asignacion-redes');
    setActiveSide('ventas-asignacion-redes');
    updateContext('ventas-asignacion-redes','Asignación a Redes · contactos, responsables y seguimiento desde Aiven');
    if(window.ManttoVentasAsignacionRedes) window.ManttoVentasAsignacionRedes.init(currentPayload || null);
    return true;
  }

  function showVentasAsignacionRedesDetalle(){
    const view=document.getElementById('view-ventas-asignacion-redes-detalle');
    if(!view) return false;
    activateViewById('view-ventas-asignacion-redes-detalle');
    setActiveSide('ventas-asignacion-redes');
    updateContext('ventas-asignacion-redes-detalle','Detalle de Asignación a Redes · contacto, evidencias, interacciones y cotización');
    if(window.ManttoVentasAsignacionRedesDetalle) window.ManttoVentasAsignacionRedesDetalle.init(currentPayload || null);
    return true;
  }

  function showVentasAsignacionRedesFormulario(){
    const view=document.getElementById('view-ventas-asignacion-redes-formulario');
    if(!view) return false;
    activateViewById('view-ventas-asignacion-redes-formulario');
    setActiveSide('ventas-asignacion-redes');
    updateContext('ventas-asignacion-redes-formulario', currentPayload && currentPayload.mode === 'edit' ? 'Editar Asignación a Redes' : 'Crear nueva Asignación a Redes');
    if(window.ManttoVentasAsignacionRedesFormulario) window.ManttoVentasAsignacionRedesFormulario.init(currentPayload || null);
    return true;
  }

  function showInstalacionesConcentradoCliente(){
    const view=document.getElementById('view-instalaciones-concentrado-cliente');
    if(!view) return false;
    activateViewById('view-instalaciones-concentrado-cliente');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="icc-page"><section class="icc-card icc-head"><div><p class="icc-eyebrow">Cargando módulo</p><h1>Concentrado Cliente</h1><p>Inicializando vista desde Aiven...</p></div></section></div>';
    }
    setActiveSide('instalaciones-concentrado-cliente');
    updateContext('instalaciones-concentrado-cliente','Concentrado de proyectos por cliente · datos desde Aiven');
    if(window.ManttoInstalacionesConcentradoCliente) window.ManttoInstalacionesConcentradoCliente.init();
    return true;
  }

  function showInstalacionesReporte_cor(){
    const view=document.getElementById('view-instalaciones-reporte');
    if(!view) return false;
    activateViewById('view-instalaciones-reporte');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="ir-cor-page"><section class="ir-cor-card ir-cor-head"><div><p class="ir-cor-eyebrow">Cargando módulo</p><h1>Reporte de Instalaciones</h1><p>Inicializando estructura del reporte...</p></div></section></div>';
    }
    setActiveSide('instalaciones-reporte');
    updateContext('instalaciones-reporte','Reporte de Instalaciones · seguimiento operativo por etapa');
    if(window.ManttoInstalacionesReporte_cor) window.ManttoInstalacionesReporte_cor.init(currentPayload || null);
    return true;
  }

  function showInstalacionesAjuste_cor(){
    const view=document.getElementById('view-instalaciones-ajuste');
    if(!view) return false;
    activateViewById('view-instalaciones-ajuste');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="iaj-cor-page"><section class="iaj-cor-card iaj-cor-head"><div><p class="iaj-cor-eyebrow">Cargando módulo</p><h1>Ajuste</h1><p>Inicializando análisis histórico de ajuste...</p></div></section></div>';
    }
    setActiveSide('instalaciones-ajuste');
    updateContext('instalaciones-ajuste','Ajuste · comportamiento histórico por tipo de equipo y año de término');
    if(window.ManttoInstalacionesAjuste_cor) window.ManttoInstalacionesAjuste_cor.init(currentPayload || null);
    return true;
  }

  function showInstalacionesAdministracion_cor(){
    const view=document.getElementById('view-instalaciones-administracion');
    if(!view) return false;
    activateViewById('view-instalaciones-administracion');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="iadm-cor-page"><section class="iadm-cor-card iadm-cor-head"><div><p class="iadm-cor-eyebrow">Cargando módulo</p><h1>Administración de Instalaciones</h1><p>Inicializando consulta estructurada de ins_fl...</p></div></section></div>';
    }
    setActiveSide('instalaciones-administracion');
    updateContext('instalaciones-administracion','Administración de Instalaciones · consulta estructurada de ins_fl');
    if(window.ManttoInstalacionesAdministracion_cor) window.ManttoInstalacionesAdministracion_cor.init(currentPayload || null);
    return true;
  }

  function showInstalacionesCarpetas_cor(){
    const view=document.getElementById('view-instalaciones-carpetas');
    if(!view) return false;
    activateViewById('view-instalaciones-carpetas');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="icarp-cor-page"><section class="icarp-cor-card icarp-cor-head"><div><p class="icarp-cor-eyebrow">Cargando modulo</p><h1>Gestor de Carpetas</h1><p>Inicializando relaciones de proyectos y carpetas...</p></div></section></div>';
    }
    setActiveSide('instalaciones-carpetas');
    updateContext('instalaciones-carpetas','Carpetas de Instalaciones \u00b7 relacion Proyecto \u2194 Carpeta Drive');
    if(window.ManttoInstalacionesCarpetas_cor) window.ManttoInstalacionesCarpetas_cor.init(currentPayload || null);
    return true;
  }

  function showInstalacionesDocumentacion_cor(){
    const view=document.getElementById('view-instalaciones-documentacion');
    if(!view) return false;
    activateViewById('view-instalaciones-documentacion');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="idoc-cor-page"><section class="idoc-cor-card idoc-cor-head"><div><p class="idoc-cor-eyebrow">Cargando módulo</p><h1>Documentación Pendiente</h1><p>Inicializando seguimiento documental por supervisor...</p></div></section></div>';
    }
    setActiveSide('instalaciones-documentacion');
    updateContext('instalaciones-documentacion','Documentación Pendiente · avance individual por supervisor');
    if(window.ManttoInstalacionesDocumentacion_cor) window.ManttoInstalacionesDocumentacion_cor.init(currentPayload || null);
    return true;
  }

  function showInstalacionesProgramacionPersonal_cor(){
    const view=document.getElementById('view-instalaciones-programacion-personal');
    if(!view)return false;
    activateViewById('view-instalaciones-programacion-personal');
    setActiveSide('instalaciones-programacion-personal');
    updateContext('instalaciones-programacion-personal','Personal · calendario, historial y disponibilidad de montadores y ajustadores');
    if(window.ManttoInstalacionesProgramacionPersonal)window.ManttoInstalacionesProgramacionPersonal.init();
    return true;
  }

  function showInstalacionesPmm_cor(){
    const view=document.getElementById('view-instalaciones-pmm');
    if(!view) return false;
    activateViewById('view-instalaciones-pmm');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="ipmm-cor-page"><section class="ipmm-cor-card ipmm-cor-head"><div><p class="ipmm-cor-eyebrow">Cargando modulo</p><h1>PM&amp;M</h1><p>Inicializando seguimiento de montaje...</p></div></section></div>';
    }
    setActiveSide('instalaciones-pmm');
    updateContext('instalaciones-pmm','PM&amp;M · equipos proximos a montar y equipos en montaje');
    if(window.ManttoInstalacionesPmm_cor) window.ManttoInstalacionesPmm_cor.init(currentPayload || null);
    return true;
  }

  function showAlmacen(route){
    const view=document.getElementById('view-'+route);
    if(!view) return false;
    activateViewById('view-'+route);
    setActiveSide(route);
    updateContext(route, route === 'almacen-carga' ? 'Gestión de Almacén · carga controlada hacia Aiven' : 'Gestión de Almacén · datos reales desde Aiven');
    if(route === 'almacen-carga'){
      if(window.ManttoAlmacenCarga && typeof window.ManttoAlmacenCarga.init === 'function'){
        window.ManttoAlmacenCarga.init(route);
      }
    } else if(window.ManttoAlmacen && typeof window.ManttoAlmacen.init === 'function'){
      window.ManttoAlmacen.init(route);
    }
    return true;
  }


  function showLogisticaDashboard(){
    const view=document.getElementById('view-logistica-dashboard');
    if(!view) return false;
    activateViewById('view-logistica-dashboard');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="dl-page"><section class="dl-card dl-head"><div><p class="dl-eyebrow">Cargando módulo</p><h1>Dashboard Logística</h1><p>Inicializando vista desde Aiven...</p></div></section></div>';
    }
    setActiveSide('logistica-dashboard');
    updateContext('logistica-dashboard','Dashboard Logística · producción, tránsito y movimientos semanales desde Aiven');
    if(window.ManttoDashboardLogistica) window.ManttoDashboardLogistica.init();
    return true;
  }


  function showLogisticaReporte(){
    const view=document.getElementById('view-logistica-reporte');
    if(!view) return false;
    activateViewById('view-logistica-reporte');
    if(!view.innerHTML.trim()){
      view.innerHTML = '<div class="rl-page"><section class="rl-card rl-head"><div><p class="rl-eyebrow">Cargando módulo</p><h1>Reporte de Logística</h1><p>Inicializando detalle desde Aiven...</p></div></section></div>';
    }
    setActiveSide('logistica-reporte');
    updateContext('logistica-reporte','Reporte de Logística · detalle operativo por estatus desde Aiven');
    if(window.ManttoReporteLogistica) window.ManttoReporteLogistica.init(currentPayload || {});
    return true;
  }

  function showSoporteSolicitudes(){
    const view = document.getElementById('view-soporte-solicitudes');
    if(!view) return false;
    activateViewById('view-soporte-solicitudes');
    setActiveSide('soporte-solicitudes');
    updateContext('soporte-solicitudes','Solicitudes de soporte · consulta y seguimiento');
    if(window.ManttoSoporteSolicitudes && window.ManttoSoporteSolicitudes.init){
      const requesterMode = currentPayload && currentPayload.mode === 'requester';
      const solicitudId = currentPayload && (currentPayload.id || currentPayload.id_solicitud || currentPayload.id_ticket);
      window.ManttoSoporteSolicitudes.init(view.querySelector('[data-ss-root]') || view, {
        mode: requesterMode ? 'requester' : 'support',
        backRoute: currentPayload && currentPayload.backRoute ? currentPayload.backRoute : (requesterMode ? 'help' : 'soporte-solicitudes'),
        detailId: solicitudId || null
      });
    }
    return true;
  }

  function showUsuarios(){
    const view=document.getElementById('view-usuarios');
    if(!view) return false;
    activateViewById('view-usuarios');
    setActiveSide('usuarios');
    updateContext('usuarios','Mi perfil y directorio de usuarios · datos reales desde Aiven');
    if(window.ManttoUsuarios) window.ManttoUsuarios.init(currentPayload || {});
    return true;
  }

  function notificationVisualCodes_gnral(row){
    const raw=row&&row.codigos_visuales;
    if(Array.isArray(raw)){
      return [...new Set(raw.map(code=>String(code||'').trim().toUpperCase()).filter(Boolean))];
    }
    return [];
  }

  function notificationVisualMarkup_gnral(row){
    const codes=notificationVisualCodes_gnral(row);
    if(!codes.length)return '';
    const catalog=window.EstadosVisuales_gnral;
    if(catalog&&typeof catalog.renderMany==='function'){
      const rendered=catalog.renderMany(codes,{empty:'',separator:' '});
      if(rendered)return rendered;
    }
    return codes.map(code=>`<span class="estado-visual-gnral" data-estado-visual="${safeText(code)}"><span data-estado-visual-icon></span></span>`).join(' ');
  }

  function applyNotificationVisuals_gnral(root){
    const catalog=window.EstadosVisuales_gnral;
    if(catalog&&typeof catalog.apply==='function')catalog.apply(root||document);
  }

  async function showNotifications(payload){
    const view = activateViewById('view-placeholder');
    setActiveSide('notifications');
    updateContext('notifications', 'Notificaciones nuevas pendientes de abrir');
    view.innerHTML = `<div class="placeholder"><div class="card placeholder-card construction-card"><div class="construction-icon">🔔</div><h1>Notificaciones nuevas</h1><p>Cargando notificaciones no abiertas...</p></div></div>`;
    const API_BASE = (window.MANTTO_API_BASE || 'http://localhost:3001').replace(/\/$/, '');
    const headers = Object.assign({ 'Accept':'application/json' }, window.ManttoAuth && window.ManttoAuth.authHeaders ? window.ManttoAuth.authHeaders() : {});
    try{
      const res = await fetch(API_BASE + '/api/notificaciones?estado=nuevas&limit=50', { headers });
      const json = await res.json();
      const rows = Array.isArray(json) ? json : (json.data || []);
      if(!rows.length){
        view.innerHTML = `<div class="placeholder"><div class="card placeholder-card construction-card"><div class="construction-icon">🔔</div><h1>Notificaciones nuevas</h1><p>No tienes notificaciones nuevas.</p></div></div>`;
        if(window.ManttoHome && window.ManttoHome.refreshHeaderNotifications) window.ManttoHome.refreshHeaderNotifications();
        return true;
      }
      view.innerHTML = `<div class="placeholder"><div class="card placeholder-card construction-card"><div class="construction-icon">🔔</div><h1>Notificaciones nuevas</h1><p>Solo aparecen notificaciones que todavía no han sido abiertas.</p><div id="notif-new-list" class="rail-list" style="max-height:60vh;overflow:auto;margin-top:14px"></div></div></div>`;
      const list = document.getElementById('notif-new-list');
      list.innerHTML = rows.map(n => {
        const visual=notificationVisualMarkup_gnral(n);
        const notificationTime=window.ManttoHumanTime&&typeof window.ManttoHumanTime.formatDateTime==='function'?window.ManttoHumanTime.formatDateTime(n.fecha_creacion,{fallback:safeText(n.fecha_creacion||'')}):safeText(n.fecha_creacion||'');
        return `<article class="notif-item unread clickable" data-id="${safeText(n.id_notificacion || '')}" data-ref="${safeText(n.id_referencia || '')}" data-action="${safeText(n.accion_notificacion || '')}" data-tipo="${safeText(n.tipo_notificacion || '')}" data-title="${safeText(n.titulo_notificacion || '')}" data-message="${safeText(n.mensaje_notificacion || '')}" data-ruta="${safeText(n.ruta_destino || '')}"><div class="notif-icon">${safeText(n.icono_notificacion || '🔔')}</div><div><div class="notif-title">${visual?visual+' ':''}${safeText(n.titulo_notificacion || 'Notificación')}</div><div class="notif-text">${safeText(n.mensaje_notificacion || '')}</div><div class="notif-time">${safeText(notificationTime)}</div></div></article>`;
      }).join('');
      applyNotificationVisuals_gnral(list);
      list.querySelectorAll('[data-id]').forEach(el => el.addEventListener('click', async () => {
        const id = el.dataset.id;
        const ref = el.dataset.ref;
        const ruta = el.dataset.ruta || '';
        await fetch(API_BASE + '/api/notificaciones/' + encodeURIComponent(id) + '/abrir', { method:'PATCH', headers }).catch(()=>null);
        if(window.ManttoHome && window.ManttoHome.refreshHeaderNotifications) window.ManttoHome.refreshHeaderNotifications();
        if(ruta.startsWith('home:tarea:') || el.dataset.action === 'ABRIR_TAREA'){
          const focusChat = isCommentNotification({
            action:el.dataset.action,
            tipo_notificacion:el.dataset.tipo,
            titulo_notificacion:el.dataset.title,
            mensaje_notificacion:el.dataset.message
          });
          window.ManttoRouter.go('tareas', {
            module:'tareas',
            id: ref || ruta.split(':').pop(),
            focus:focusChat ? 'chat' : null
          });
        }
        else if(/^detalle:(ticket|proyecto|equipo):/i.test(ruta) || el.dataset.action === 'ABRIR_TICKET'){
          const focusChat = isCommentNotification({
            action:el.dataset.action,
            tipo_notificacion:el.dataset.tipo,
            titulo_notificacion:el.dataset.title,
            mensaje_notificacion:el.dataset.message
          });
          const detailParts=ruta.split(':');
          const detailType=/^detalle:(ticket|proyecto|equipo):/i.test(ruta)?String(detailParts[1]||'ticket').toLowerCase():'ticket';
          window.ManttoRouter.go('detalle', { type:detailType, id:detailParts.slice(2).join(':') || ref, focus:focusChat ? 'chat' : null });
        }
        else if(ruta === 'soporte-solicitudes' || el.dataset.action === 'ABRIR_SOLICITUD') window.ManttoRouter.go('soporte-solicitudes', { id: ref });
        else if(ruta && document.getElementById('view-' + ruta)) window.ManttoRouter.go(ruta, { id: ref });
        else window.ManttoRouter.go('home');
      }));
    }catch(error){
      view.innerHTML = `<div class="placeholder"><div class="card placeholder-card construction-card"><div class="construction-icon">⚠️</div><h1>Notificaciones</h1><p>No se pudieron consultar las notificaciones.</p></div></div>`;
    }
    return true;
  }

  function showView(route, subtitle){
    const view = document.getElementById('view-' + route);
    if(!view) return false;
    activateViewById('view-' + route);
    setActiveSide(route);
    updateContext(route, subtitle || 'Datos reales desde Aiven');
    if(route==='help' && window.ManttoSupport){
      if(window.ManttoSupport.openHelp) window.ManttoSupport.openHelp(currentPayload || {});
      else window.ManttoSupport.loadHelp();
    }
    return true;
  }

  function showExperimental_exp(route){
    const view = document.getElementById('view-' + route);
    if(!view) return false;
    activateViewById('view-' + route);
    setActiveSide(route);
    updateContext(route, route === 'experimental-atencion-prioritaria' ? 'Operación · Alertas prioritarias' : 'Agrupación Experimental · estructura base preparada para integración con Aiven');
    if(window.ManttoExperimental_exp && window.ManttoExperimental_exp.init){
      window.ManttoExperimental_exp.init(route, currentPayload || null);
    }
    return true;
  }

  function showPortalBltJf(route){
    const view = document.getElementById('view-' + route);
    if(!view || !window.ManttoPortalBltJf || typeof window.ManttoPortalBltJf.init !== 'function') return false;
    activateViewById('view-' + route);
    setActiveSide(route);
    updateContext(route, OPERACION_PORTAL_ROUTES.has(route) ? 'Operación · Portal BLT' : 'Portal BLT');
    window.ManttoPortalBltJf.init(route);
    return true;
  }

  function showCobranza_uni(route){
    const view = document.getElementById('view-' + route);
    if(!view) return false;
    activateViewById('view-' + route);
    setActiveSide(route);
    updateContext(route, 'Cobranza United · estructura base preparada para integración');
    if(window.ManttoCobranza_uni && window.ManttoCobranza_uni.init){
      window.ManttoCobranza_uni.init(route, currentPayload || null);
    }
    return true;
  }

  // [BLT NOW | 2026-10-23 | COBRANZA_UNI_ADMINISTRACION_NAVEGACION_V001]
  // Ruta propia: NO se incorpora a COBRANZA_ROUTES_UNI, ya que ese set
  // instancia el modulo legacy de lectura, no el editor administrativo.
  function showCobranzaAdministracion_uni(){
    const route='cobranza-uni-administracion';
    const view=document.getElementById('view-'+route);
    if(!view) return false;
    activateViewById('view-'+route);
    setActiveSide(route);
    updateContext(route,'Cobranza UNITED · Administración');
    const main=window.ManttoCobranzaAdministracion_uni;
    if(main && typeof main.init==='function'){
      // El backend vuelve a verificar los permisos en cada inicializacion.
      // Un error de acceso se representa en el Main sin exponer datos.
      try{
        Promise.resolve(main.init()).catch(error=>{
          console.error('[COBRANZA_UNI_ADMIN] No se pudo iniciar.',error);
        });
      }catch(error){
        console.error('[COBRANZA_UNI_ADMIN] No se pudo iniciar.',error);
      }
    }
    return true;
  }

  function showDetalle(payload){
    const view = document.getElementById('view-detalle');
    if(!view && window.ManttoDetails && window.ManttoDetails.show) window.ManttoDetails.show('Detalle','BLT NOW','<div class="mg-empty">Preparando detalle...</div>');
    activateViewById('view-detalle');
    setActiveSide('');
    const typeLabel = payload && payload.type === 'proyecto' ? 'Proyecto' : payload && payload.type === 'equipo' ? 'Equipo' : payload && payload.type === 'ticket' ? 'Ticket' : 'Detalle';
    updateContext('detalle', typeLabel + (payload && payload.id ? ' · ' + payload.id : ''));
    if(window.ManttoDetails && window.ManttoDetails.render) window.ManttoDetails.render(payload || {});
    return true;
  }

  function showPlaceholder(route, payload){
    if(route==='cobranza-dashboard'){
      const view=activateViewById('view-placeholder');
      if(!view)return;
      const authorized=window.ManttoPermissions?.canNavigate?.(route)===true;
      setActiveSide(authorized?route:'');
      updateContext(route,authorized?'Cobranza CORELLIAN · saldos contractuales':'Cobranza CORELLIAN · acceso restringido');
      if(!authorized){
        view.innerHTML='<div class="placeholder"><div class="card placeholder-card construction-card"><h1>Acceso restringido</h1><p>No tienes permiso para este módulo.</p></div></div>';
      }else if(window.ManttoCobranzaCorDashboard?.init){
        window.ManttoCobranzaCorDashboard.init();
      }else{
        view.innerHTML='<div class="placeholder"><div class="card placeholder-card construction-card"><h1>Dashboard de Cobranza</h1><p>No fue posible cargar el módulo. Recarga la pantalla.</p></div></div>';
      }
      return;
    }
    if(route==='detalle' && showDetalle(payload)) return;
    if(PORTAL_PENDING_ROUTES.has(route)){
      if(window.ManttoPermissions?.canNavigate?.(route)!==true){
        showStartupPermissions(route,'denied');
        return;
      }
      const view=activateViewById('view-' + route);
      if(!view)return;
      view.innerHTML='<div class="placeholder"><div class="card placeholder-card construction-card">' +
        '<div class="construction-icon">🚧</div><h1>' + safeText(label(route)) + '</h1>' +
        '<p>Contenido pendiente de integrar.</p></div></div>';
      setActiveSide(route);
      updateContext(route, PORTAL_PENDING_ROUTES.get(route) + ' · Portal BLT');
      return;
    }
    // Esta fase registra únicamente contenedores; no solicita datos ni emite pases.
    if(OPERACION_PORTAL_ROUTES.has(route)){
      const authorized = window.ManttoPermissions?.canNavigate?.(route)===true;
      const view = activateViewById(authorized ? 'view-' + route : 'view-placeholder');
      if(!view)return;
      if(!authorized){
        view.innerHTML='<div class="placeholder"><div class="card placeholder-card construction-card"><h1>Acceso restringido</h1><p>No tienes permiso para este módulo de Operación.</p></div></div>';
        setActiveSide('');
        updateContext(route, 'Operación · Acceso restringido');
        return;
      }
      if(showPortalBltJf(route)) return;
      view.innerHTML='<div class="placeholder"><div class="card placeholder-card construction-card">' +
        '<h1>' + safeText(label(route)) + '</h1><p>Módulo no disponible. Recarga la pantalla.</p></div></div>';
      setActiveSide(route);
      updateContext(route, 'Operación · Portal BLT');
      return;
    }
    // Las rutas JF no muestran contenido ni placeholders a usuarios sin permiso.
    if(PORTAL_BLT_JF_ROUTES.has(route) && window.ManttoPermissions?.canNavigate?.(route)!==true){
      const view=activateViewById('view-placeholder');
      if(!view)return;
      view.innerHTML='<div class="placeholder"><div class="card placeholder-card construction-card">' +
        '<h1>Acceso restringido</h1><p>No tienes permiso para este modulo de Portal BLT.</p>' +
        '</div></div>';
      setActiveSide('');
      updateContext(route,'Portal BLT · Acceso restringido');
      return;
    }
    // Experimental NS: acceso exclusivo por permisos efectivos del catalogo,
    // sin listas de roles. El backend valida permiso, puerta y alcance UNITED.
    if(['experimental-ns-resumen-dia','experimental-ns-equipos-criticos','experimental-ns-proyectos-mantenimiento','experimental-ns-equipos-parados'].includes(route)){
      const nsAuthorized = window.ManttoPermissions?.canNavigate?.(route)===true;
      const nsView = activateViewById('view-' + route);
      if(!nsView) return;
      setActiveSide(nsAuthorized ? route : '');
      updateContext(route, nsAuthorized ? 'Experimental NS · Permisos validados' : 'Experimental NS · Acceso restringido');
      if(!nsAuthorized){
        nsView.innerHTML = '<div class="expns-page"><section class="expns-card"><h1>Acceso restringido</h1><p>Este modulo requiere el permiso efectivo de Panel de Control.</p></section></div>';
        return;
      }
      if(window.ManttoExperimentalNsF1 && typeof window.ManttoExperimentalNsF1.init === 'function'){
        window.ManttoExperimentalNsF1.init(route);
      }else{
        nsView.innerHTML = '<div class="expns-page"><section class="expns-card"><h1>Experimental NS</h1><p>Modulo no disponible. Recarga la pantalla.</p></section></div>';
      }
      return;
    }
    if(PORTAL_BLT_JF_ROUTES.has(route) && showPortalBltJf(route)) return;
    if(EXPERIMENTAL_ROUTES_EXP.has(route) && showExperimental_exp(route)) return;
    if(route==='cobranza-uni-administracion' && showCobranzaAdministracion_uni()) return;
    if(COBRANZA_ROUTES_UNI.has(route) && showCobranza_uni(route)) return;
    if(route==='resumen' && showResumen()) return;
    if(route==='criticos' && showCriticos()) return;
    if(route==='movimientos-criticos' && showMovimientosCriticos()) return;
    if(route==='portafolio' && showPortafolio()) return;
    if(route==='proyectos' && showProyectos()) return;
    if(route==='callcenter' && showCallCenter()) return;
    if(route==='operativo' && showOperativo()) return;
    if(route==='informes' && showInformes()) return;
    if(route==='movimientos' && showMovimientos()) return;
    if(route==='instalaciones-dashboard' && showInstalacionesDashboard_cor()) return;
    if(route==='instalaciones-proyectos' && showInstalacionesProyectos()) return;
    if(route==='instalaciones-cerrados' && showInstalacionesCerrados()) return;
    if(route==='ventas-dashboard' && showVentasDashboard()) return;
    if(route==='ventas-fotos-mapa' && showVentasFotosMapa()) return;
    if(route==='ventas-clientes' && showVentasClientes()) return;
    if(route==='ventas-clientes-nuevo' && showVentasClientesNuevo()) return;
    if(route==='ventas-clientes-detalle' && showVentasClientesDetalle()) return;
    if(route==='ventas-cotizaciones' && showVentasCotizaciones()) return;
    if(route==='ventas-cotizaciones-nueva' && showVentasCotizacionesNueva()) return;
    if(route==='ventas-cotizaciones-editar' && showVentasCotizacionesEditar()) return;
    if(route==='ventas-cotizaciones-detalle' && showVentasCotizacionesDetalle()) return;
    if(route==='ventas-vendidos' && showVentasVendidos()) return;
    if(route==='ventas-proyeccion' && showVentasProyeccion()) return;
    if(route==='ventas-perdidos' && showVentasPerdidos()) return;
    if(route==='ventas-prospeccion' && showVentasProspeccion()) return;
    if(route==='ventas-prospeccion-nueva' && showVentasProspeccionNueva()) return;
    if(route==='ventas-prospeccion-detalle' && showVentasProspeccionDetalle()) return;
    if(route==='ventas-mapa-prospeccion' && showVentasMapaProspeccion()) return;
    if(route==='ventas-asignacion-redes' && showVentasAsignacionRedes()) return;
    if(route==='ventas-asignacion-redes-detalle' && showVentasAsignacionRedesDetalle()) return;
    if(route==='ventas-asignacion-redes-formulario' && showVentasAsignacionRedesFormulario()) return;
    if(route==='instalaciones-concentrado-cliente' && showInstalacionesConcentradoCliente()) return;
    if(route==='instalaciones-reporte' && showInstalacionesReporte_cor()) return;
    if(route==='instalaciones-ajuste' && showInstalacionesAjuste_cor()) return;
    if(route==='instalaciones-administracion' && showInstalacionesAdministracion_cor()) return;
    if(route==='instalaciones-carpetas' && showInstalacionesCarpetas_cor()) return;
    if(route==='instalaciones-documentacion' && showInstalacionesDocumentacion_cor()) return;
    if(route==='instalaciones-pmm' && showInstalacionesPmm_cor()) return;
    if(route==='instalaciones-programacion-personal' && showInstalacionesProgramacionPersonal_cor()) return;
    if(ALMACEN_ROUTES.has(route) && showAlmacen(route)) return;
    if(route==='logistica-dashboard' && showLogisticaDashboard()) return;
    if(route==='logistica-reporte' && showLogisticaReporte()) return;
    if(['logistica-produccion','logistica-produccion-nuevo','logistica-produccion-detalle'].includes(route) && showView(route,'Logística · seguimiento de PVO-Producción')){
      if(window.ManttoLogisticaProduccion) window.ManttoLogisticaProduccion.init(route,currentPayload||null);
      return;
    }
    if(route==='soporte-solicitudes' && showSoporteSolicitudes()) return;
    if(route==='usuarios' && showUsuarios()) return;
    if(route==='visor-usuarios'){
      const view=activateViewById('view-visor-usuarios');
      if(!view)return;
      const authorized=window.ManttoUserViewer?.allowed?.()===true &&
        window.ManttoPermissions?.canNavigate?.('visor-usuarios')===true;
      setActiveSide(authorized?'visor-usuarios':'');
      updateContext('visor-usuarios',authorized?'Visor de usuarios · solo lectura':'Visor de usuarios · acceso restringido');
      if(!authorized){
        view.innerHTML='<section class="user-viewer-panel"><div class="user-viewer-empty">No tienes autorización para usar el Visor de usuarios.</div></section>';
        return;
      }
      Promise.resolve(window.ManttoUserViewer.renderPanel(view)).catch(error=>{
        if(window.ManttoRouter?.getCurrent?.()?.route!=='visor-usuarios')return;
        console.error('[Visor de usuarios]',error);
        view.innerHTML='<section class="user-viewer-panel"><div class="user-viewer-empty">No fue posible cargar los usuarios. Intenta abrir el visor nuevamente.</div></section>';
      });
      return;
    }
    if(route==='panel-control' && showPanelControl()) return;
    if(route==='offline-configuracion' && showView(route,'Piloto controlado · copia operativa de solo lectura')){
      if(window.ManttoOfflinePilot?.init)window.ManttoOfflinePilot.init();
      return;
    }
    if(route==='help' && showView('help','Centro de Ayuda · flujos y FAQ desde Aiven')) return;
    if(route==='notifications'){ showNotifications(payload); return; }
    if(route==='support-request' && showView('support-request', currentPayload && currentPayload.id ? 'Editar mi solicitud de soporte' : 'Crear solicitud de soporte en Aiven')){
      if(window.ManttoSupport && window.ManttoSupport.openRequestForm) window.ManttoSupport.openRequestForm(currentPayload || {});
      return;
    }
    if(route==='tareas'){
      showHome({loadData:false});
      if(window.ManttoHome){
        if(payload && payload.action === 'new') window.ManttoHome.openTaskForm('create');
        else if(payload && payload.id) window.ManttoHome.openTaskDetail(payload.id, { focus: payload.focus || null });
      }
      return;
    }

    const view = activateViewById('view-placeholder');
    const detail = payload ? JSON.stringify(payload) : '';
    view.innerHTML = `<div class="placeholder"><div class="card placeholder-card construction-card">
      <div class="construction-icon">🚧</div>
      <h1>${label(route)}</h1>
      <h2>En construcción / En desarrollo</h2>
      <p>Este destino ya está registrado en la navegación de BLT NOW, pero el módulo todavía no ha sido integrado.</p>
      <p class="construction-note">Cuando este módulo se integre, este mismo acceso abrirá su vista real. Por ahora no se redirige a Resumen del día ni a otro módulo.</p>
      <span class="route-chip">Destino solicitado: ${route}${detail ? ' · ' + detail : ''}</span>
    </div></div>`;
    setActiveSide(route);
    updateContext(route, payload ? 'Destino en desarrollo generado desde un elemento clickeable' : 'Módulo en construcción');
  }


  function showPanelControl(){
    const view = activateViewById('view-panel-control');
    if(!view) return false;
    setActiveSide('panel-control');
    updateContext('panel-control', 'Administración de permisos por rol, excepciones por usuario y auditoría');
    if(window.ManttoPanelControl && window.ManttoPanelControl.init) window.ManttoPanelControl.init();
    return true;
  }

  function showHome(options){
    activateViewById('view-home');
    setActiveSide('home');
    updateContext('home', 'Home operativo · datos reales desde Aiven cuando existan registros');
    const authenticated = !window.ManttoAuth || Boolean(window.ManttoAuth.getUser && window.ManttoAuth.getUser());
    if(authenticated && window.ManttoHome && window.ManttoHome.init) window.ManttoHome.init(options || null);
  }

  async function ensureRouteModule(route){
    if(!window.ManttoModuleLoader || typeof window.ManttoModuleLoader.ensure !== 'function') return true;
    return window.ManttoModuleLoader.ensure(route || 'home');
  }

  function showModuleLoadError(route, error){
    const view = activateViewById('view-' + route) || activateViewById('view-placeholder');
    if(view){
      view.innerHTML = '<div class="placeholder"><div class="card placeholder-card construction-card">' +
        '<div class="construction-icon">⚠️</div>' +
        '<h1>' + safeText(label(route)) + '</h1>' +
        '<h2>No fue posible cargar el módulo</h2>' +
        '<p>Recarga la pantalla. Si el problema continúa, informa a Soporte.</p>' +
        '<span class="route-chip">' + safeText(error && error.message ? error.message : 'Error de carga') + '</span>' +
      '</div></div>';
    }
    setActiveSide(route);
    updateContext(route, 'No fue posible cargar los recursos del módulo');
  }

  function render(route, payload){
    const isInstallationProjectDetail = route === 'detalle' && payload && payload.type === 'proyecto' && (payload.template === 'cliente-unificado' || payload.source === 'instalaciones-concentrado-cliente' || payload.source === 'instalaciones-proyectos');
    document.body.classList.toggle('mg-installation-project-detail', Boolean(isInstallationProjectDetail));
    if(route==='home') return showHome();
    return showPlaceholder(route, payload);
  }

  // La restauracion de ruta espera el catalogo real, no un temporizador.
  // No cargar ni inicializar el modulo protegido durante la espera.
  function showStartupPermissions(route,status){
    const view=activateViewById('view-placeholder');
    if(view){
      if(status==='pending'){
        view.innerHTML='<div class="placeholder"><div class="auth-bootstrap-card" role="status" aria-live="polite"><span aria-hidden="true" class="auth-bootstrap-spinner"></span><span>Validando permisos...</span></div></div>';
      }else if(status==='denied'){
        view.innerHTML='<div class="placeholder"><div class="card placeholder-card construction-card"><h1>Acceso restringido</h1><p>No tienes permiso para este módulo.</p></div></div>';
      }else{
        view.innerHTML='<div class="placeholder"><div class="card placeholder-card construction-card"><h1>No fue posible validar los permisos</h1><p>Recarga la pantalla para volver a intentarlo. Si el problema continúa, informa a Soporte.</p></div></div>';
      }
    }
    setActiveSide('');
    updateContext(route,status==='pending'?'Validando permisos de sesión':status==='denied'?'Acceso restringido':'Permisos de sesión no disponibles');
  }

  // Proteccion opt-in para formularios; las demas rutas conservan su flujo.
  function checkBeforeLeave(route,payload){
    if(currentRoute === route && payloadKey(currentPayload) === payloadKey(payload)) return true;
    const guard=beforeLeaveGuards.get(currentRoute);
    if(!guard) return true;
    try{
      const result=guard({route:route,payload:payload || null});
      return result===true ? true : Promise.resolve(result).then(value=>value===true,error=>{
        console.error('[Router] No fue posible proteger la salida:',error);return false;
      });
    }catch(error){
      console.error('[Router] No fue posible proteger la salida:',error);return false;
    }
  }

  async function internalGo(route, payload, opts){
    const options = opts || {};
    const navigationType = options.navigationType || 'forward';
    const destination = directDetailDestination(route,payload);
    const nextRoute = canonicalRoute(destination.route);
    const nextPayload = destination.payload || null;
    const same = currentRoute === nextRoute && payloadKey(currentPayload) === payloadKey(nextPayload);
    if(!same && !options.skipLeaveGuard){
      const decision=checkBeforeLeave(nextRoute,nextPayload);
      if(decision!==true && !await decision) return false;
    }
    const sequence = ++navigationSequence;

    if(!options.replace && !options.skipHistory && currentRoute && !same){
      const previousContext = captureContext(currentRoute, currentPayload);
      historyStack.push({ route:currentRoute, payload:currentPayload, context:previousContext });
      if(historyStack.length > 25) historyStack.shift();
      navigationDepth += 1;
      updateBrowserCurrentContext(previousContext);
    }

    currentRoute = nextRoute;
    currentPayload = nextPayload;
    saveCurrentRoute();
    syncBrowserHistory(currentRoute, currentPayload, !!options.replace || same, 0);

    const permissions=window.ManttoPermissions;
    if(navigationType==='refresh'&&window.ManttoAuth&&typeof permissions?.awaitSessionPermissions==='function'){
      // El evento auth-ready tambien inicia user-viewer. Ceder un microturno
      // permite registrar la peticion de la sesion actual antes de esperar.
      await Promise.resolve();
      if(sequence!==navigationSequence)return false;
      if(permissions.sessionPermissionStatus()==='pending')showStartupPermissions(currentRoute,'pending');
      let status=await permissions.awaitSessionPermissions();
      // Si cambia el alcance antes de continuar, esperar el nuevo catalogo.
      while(sequence===navigationSequence&&permissions.sessionPermissionStatus()==='pending'){
        status=await permissions.awaitSessionPermissions();
      }
      if(sequence!==navigationSequence||status==='cancelled')return false;
      const cachedOffline=(currentRoute==='offline-configuracion'&&permissions.canNavigate(currentRoute)===true)
        ||window.ManttoOfflineNavigation?.canOpenRouteOffline?.(currentRoute)===true;
      if(status!=='ready'&&currentRoute!=='home'&&!cachedOffline){
        showStartupPermissions(currentRoute,'error');
        return false;
      }
      if(status==='ready'){
        const sidebarEntry=Array.from(document.querySelectorAll('.side-item[data-permission]'))
          .find(item=>item.dataset.route===currentRoute);
        if(sidebarEntry&&permissions.canNavigate(currentRoute)!==true){
          showStartupPermissions(currentRoute,'denied');
          return false;
        }
      }
    }

    try{
      await ensureRouteModule(currentRoute);
    }catch(error){
      if(sequence === navigationSequence) showModuleLoadError(currentRoute, error);
      return false;
    }
    if(sequence !== navigationSequence) return false;

    render(currentRoute, currentPayload);

    if(navigationType === 'back' && options.context) restoreContext(options.context);
    else window.setTimeout(resetScroll,0);

    document.dispatchEvent(new CustomEvent('mantto:navigation',{ detail:{ type:navigationType, route:currentRoute, payload:currentPayload } }));
    return true;
  }

  async function internalBack(opts){
    const options = opts || {};
    const hasPayloadOverride = Object.prototype.hasOwnProperty.call(options,'payload');
    const previous = historyStack.pop();
    const sequence = ++navigationSequence;
    let context = null;
    if(previous){
      navigationDepth = Math.max(0,navigationDepth - 1);
      const destination=directDetailDestination(previous.route,previous.payload || null);
      currentRoute = canonicalRoute(destination.route);
      currentPayload = hasPayloadOverride ? (options.payload || null) : (destination.payload || null);
      context = previous.context || null;
    } else if(currentRoute !== 'home') {
      navigationDepth = 0;
      currentRoute = 'home';
      currentPayload = null;
    }
    saveCurrentRoute();
    if(!options.fromBrowser) syncBrowserHistory(currentRoute, currentPayload, true, 0);

    try{
      await ensureRouteModule(currentRoute);
    }catch(error){
      if(sequence === navigationSequence) showModuleLoadError(currentRoute, error);
      return false;
    }
    if(sequence !== navigationSequence) return false;

    render(currentRoute, currentPayload);
    if(context) restoreContext(context);
    else window.setTimeout(resetScroll,0);
    document.dispatchEvent(new CustomEvent('mantto:navigation',{ detail:{ type:'back', route:currentRoute, payload:currentPayload } }));
    return true;
  }

  window.addEventListener('popstate', function(ev){
    if(restoringCancelledPopstate){
      const restore=restoringCancelledPopstate;restoringCancelledPopstate=null;
      if(ev.state?.mantto && Number(ev.state.manttoEpoch||0)===restore.epoch &&
          Number(ev.state.manttoDepth)===restore.depth && canonicalRoute(ev.state.route)===restore.route &&
          payloadKey(ev.state.payload||null)===restore.payload) return;
    }
    const appBack = pendingAppBack;
    if(appBack){
      pendingAppBack = null;
      window.clearTimeout(appBack.timer);
    }
    (async function(){
        // El Back solicitado dentro de BLT NOW sigue la pila real de origen.
        // El estado anterior del navegador puede estar obsoleto tras una recarga,
        // restauracion de sesion o actualizacion de la PWA; no debe decidir el destino.
        if(appBack){
          return internalBack(Object.assign({},appBack.options || {},{fromBrowser:false}));
        }
        let state = ev.state;
        const sameEpoch=state && state.mantto && Number(state.manttoEpoch || 0) === navigationEpoch;
        const target=state && state.mantto
          ? (sameEpoch ? directDetailDestination(state.route,state.payload || null) : {route:'home',payload:null})
          : (parseHashRoute() || {route:'home',payload:null});
        const beforeSequence=navigationSequence;
        const decision=checkBeforeLeave(canonicalRoute(target.route),target.payload || null);
        if(decision!==true){
          const allowed=await decision;
          if(beforeSequence!==navigationSequence)return false;
          if(!allowed){
            // Restaurar la entrada del navegador sin modificar la pila interna.
            const depth=sameEpoch ? Number(state.manttoDepth) : NaN;
            const delta=navigationDepth-depth;
            if(Number.isInteger(depth) && delta && typeof window.history?.go==='function'){
              restoringCancelledPopstate={epoch:navigationEpoch,depth:navigationDepth,route:currentRoute,payload:payloadKey(currentPayload)};
              try{window.history.go(delta);}
              catch(error){restoringCancelledPopstate=null;syncBrowserHistory(currentRoute,currentPayload,true,0);}
            }else syncBrowserHistory(currentRoute,currentPayload,true,0);
            return false;
          }
        }
        if(state && state.mantto){
          if(Number(state.manttoEpoch || 0) !== navigationEpoch){
            historyStack.length = 0;
            navigationDepth = 0;
            return internalGo('home',null,{replace:true,skipHistory:true,navigationType:'back',skipLeaveGuard:true});
          }
          const sequence = ++navigationSequence;
          if(Array.isArray(state.manttoHistory)) restoreHistoryStack(state.manttoHistory);
          else if(historyStack.length && historyStack[historyStack.length - 1].route === canonicalRoute(state.route)) historyStack.pop();
          navigationDepth = Number.isInteger(Number(state.manttoDepth)) ? Math.max(0,Number(state.manttoDepth)) : historyStack.length;
          const destination=directDetailDestination(state.route,state.payload || null);
          currentRoute = canonicalRoute(destination.route);
          currentPayload = destination.payload || null;
          if(currentRoute!==state.route || payloadKey(currentPayload)!==payloadKey(state.payload || null)){
            state=Object.assign({},state,{route:currentRoute,payload:currentPayload},RETIRED_EXPERIMENTAL_ROUTES_EXP.has(state.route)?{context:null,scrollY:0}:{});
            try{window.history.replaceState(state,'',routeUrl(currentRoute,currentPayload));}catch(error){}
          }
          saveCurrentRoute();
          try{
            await ensureRouteModule(currentRoute);
          }catch(error){
            if(sequence === navigationSequence) showModuleLoadError(currentRoute, error);
            return;
          }
          if(sequence !== navigationSequence) return;
          render(currentRoute, currentPayload);
          if(state.context) restoreContext(state.context);
          else window.setTimeout(resetScroll,0);
          document.dispatchEvent(new CustomEvent('mantto:navigation',{ detail:{ type:'back', route:currentRoute, payload:currentPayload } }));
        } else {
          historyStack.length = 0;
          navigationDepth = 0;
          const target = parseHashRoute() || {route:'home',payload:null};
          await internalGo(target.route,target.payload,{replace:true,skipHistory:true,navigationType:'back',skipLeaveGuard:true});
        }
    })().then(function(result){ if(appBack) appBack.resolve(result !== false); },function(error){
      console.error('[Router] No fue posible completar Back:',error);
      if(appBack) appBack.resolve(false);
    });
  });

  function requestBack(options){
    if(pendingAppBack) return pendingAppBack.promise;
    const previous=historyStack[historyStack.length-1];
    const fallback=options && options.fallbackRoute
      ? {route:options.fallbackRoute,payload:options.fallbackPayload || null}
      : defaultBackTarget(currentRoute,currentPayload);
    const target=previous || (navigationDepth===0 && fallback) || {route:'home',payload:null};
    const destination=directDetailDestination(target.route,target.payload || null);
    const nextPayload=previous && options && Object.prototype.hasOwnProperty.call(options,'payload')
      ? (options.payload || null) : (destination.payload || null);
    const decision=checkBeforeLeave(canonicalRoute(destination.route),nextPayload);
    if(decision!==true) return Promise.resolve(decision).then(ok=>ok ? requestBackConfirmed(options) : false);
    return requestBackConfirmed(options);
  }

  function requestBackConfirmed(options){
    if(pendingAppBack) return pendingAppBack.promise;
    const state = window.history && window.history.state;
    const browserEntryMatches = state && state.mantto &&
      Number(state.manttoDepth) === navigationDepth && Number(state.manttoEpoch || 0) === navigationEpoch;
    if(historyStack.length > 0 && navigationDepth > 0 && browserEntryMatches && typeof window.history.back === 'function'){
      let resolveBack;
      const promise = new Promise(function(resolve){ resolveBack = resolve; });
      const timer = window.setTimeout(function(){
        if(pendingAppBack && pendingAppBack.promise === promise){
          pendingAppBack = null;
          Promise.resolve(internalBack(options || {})).then(resolveBack,function(error){
            console.error('[Router] No fue posible completar Back desde el historial interno:',error);
            resolveBack(false);
          });
        }
      },3000);
      pendingAppBack = {
        promise:promise,resolve:resolveBack,timer:timer,options:options || {}
      };
      try{ window.history.back(); }
      catch(error){
        window.clearTimeout(timer);
        pendingAppBack = null;
        return internalBack(options || {});
      }
      return promise;
    }
    const fallback = options && options.fallbackRoute
      ? {route:options.fallbackRoute,payload:options.fallbackPayload || null}
      : defaultBackTarget(currentRoute,currentPayload);
    if(navigationDepth === 0 && fallback){
      historyStack.length = 0;
      return internalGo(fallback.route,fallback.payload || null,{
        replace:true,skipHistory:true,navigationType:'back',skipLeaveGuard:true
      });
    }
    return internalBack(options || {});
  }

  function isCommentNotification(target){
    const source = [
      target && target.action,
      target && target.accion_notificacion,
      target && target.tipo_notificacion,
      target && target.title,
      target && target.titulo_notificacion,
      target && target.text,
      target && target.mensaje_notificacion
    ].map(function(value){ return String(value || '').toUpperCase(); }).join(' ');
    return source.includes('COMENT');
  }

  function normalizeOpenTarget(target){
    if(!target) return { route:'home', payload:null };

    const rawRoute = String(target.module || target.route || '').trim();
    const action = String(target.action || target.accion_notificacion || '').trim().toUpperCase();
    const reference = target.id_referencia || target.referenceId || target.id || null;
    const notificationId = target.notificationId || target.id_notificacion || null;
    const focusChat = isCommentNotification(target) || target.focus === 'chat';

    const detailMatch = rawRoute.match(/^detalle:(ticket|proyecto|equipo):(.+)$/i);
    if(detailMatch){
      return {
        route:'detalle',
        payload:{
          type:String(detailMatch[1]).toLowerCase(),
          id:detailMatch[2],
          notificationId,
          focus:focusChat ? 'chat' : null
        }
      };
    }

    if(action === 'ABRIR_TICKET'){
      return { route:'detalle', payload:{ type:'ticket', id:reference, notificationId, focus:focusChat ? 'chat' : null } };
    }

    if(action === 'ABRIR_TAREA'){
      return { route:'tareas', payload:{ module:'tareas', id:reference, notificationId, focus:focusChat ? 'chat' : null } };
    }

    if(action === 'ABRIR_SOLICITUD'){
      return { route:'soporte-solicitudes', payload:{ id:reference, notificationId } };
    }

    if(rawRoute === 'detalle' && target.type){
      return { route:'detalle', payload:target };
    }

    return { route:rawRoute || 'home', payload:target };
  }

  window.ManttoRouter = {
    go(route, payload, opts){ return internalGo(route, payload, opts); },
    open(route, payload){ return internalGo(route, payload, { navigationType:'open' }); },
    back(options){ return requestBack(options); },
    openTarget(target){
      const destination = normalizeOpenTarget(target);
      this.go(destination.route, destination.payload);
    },
    registerBeforeLeave(route,guard){
      if(typeof guard!=='function') return;
      beforeLeaveGuards.set(canonicalRoute(route),guard);
    },
    getHistory(){ return historyStack.slice(); },
    getCurrent(){ return { route: currentRoute, payload: currentPayload }; },
    reset(){
      historyStack.length = 0;
      navigationDepth = 0;
      navigationEpoch += 1;
      writeSession(NAV_EPOCH_KEY,navigationEpoch);
      return internalGo('home', null, {replace:true,navigationType:'open',skipHistory:true,skipLeaveGuard:true});
    }
  };

  function restoreInitialRoute(){
    if(initialRouteRestored) return;
    initialRouteRestored = true;
    navigationEpoch = Math.max(0,Number(readSession(NAV_EPOCH_KEY,0)) || 0);
    const hashRoute = parseHashRoute();
    const stored = readSession(NAV_CURRENT_KEY, null);
    const browserState = window.history && window.history.state;
    const browserRouteMatchesHash = browserState && browserState.mantto &&
      routeUrl(canonicalRoute(browserState.route),browserState.payload || null) === String(window.location.hash || '');
    const browserStateIsCurrent = browserRouteMatchesHash && Number(browserState.manttoEpoch || 0) === navigationEpoch;
    let target = browserStateIsCurrent
      ? {route:browserState.route,payload:browserState.payload || null}
      : (browserState && browserState.mantto && Number(browserState.manttoEpoch || 0) !== navigationEpoch
        ? {route:'home',payload:null}
        : (hashRoute || stored || { route:'home', payload:null }));
    if(hashRoute && stored && hashRoute.route === stored.route &&
      (!browserState || !browserState.mantto || Number(browserState.manttoEpoch || 0) === navigationEpoch)){
      const sameAddressedView = hashRoute.route === 'detalle'
        ? Boolean(hashRoute.payload && stored.payload && String(hashRoute.payload.type||'')===String(stored.payload.type||'') && String(hashRoute.payload.id||'')===String(stored.payload.id||''))
        : hashRoute.route === 'callcenter'
          ? String(hashRoute.payload?.view || 'dashboard') === String(stored.payload?.view || 'dashboard')
          : true;
      if(sameAddressedView && !browserStateIsCurrent) target = {
        route:hashRoute.route,
        payload:stored.payload || hashRoute.payload ? Object.assign({}, stored.payload || {}, hashRoute.payload || {}) : null
      };
    }
    const savedHistory = readSession(NAV_HISTORY_KEY,null);
    if(browserStateIsCurrent && Array.isArray(browserState.manttoHistory)){
      restoreHistoryStack(browserState.manttoHistory);
      navigationDepth = Math.max(0,Number(browserState.manttoDepth) || 0);
    }else if(savedHistory && savedHistory.epoch === navigationEpoch &&
      savedHistory.route === target.route && payloadKey(savedHistory.payload) === payloadKey(target.payload)){
      restoreHistoryStack(savedHistory.history);
      navigationDepth = Math.max(0,Number(savedHistory.depth) || 0);
    }
    const task = internalGo(target.route || 'home', target.payload || null, { replace:true, skipHistory:true, navigationType:'refresh' });
    Promise.resolve(task).finally(updateBackButton);
    return task;
  }

  document.addEventListener('mantto:logout',function(){ window.ManttoRouter.reset(); });
  document.addEventListener('mantto:session-expired',function(){ window.ManttoRouter.reset(); });
  document.addEventListener('DOMContentLoaded', function(){
    // Con autenticacion, solo auth-ready habilita la restauracion.
    // El modo sin autenticacion conserva su arranque previo.
    if(!window.ManttoAuth) window.setTimeout(restoreInitialRoute, 0);
  });
  document.addEventListener('mantto:auth-ready', restoreInitialRoute);
})();
