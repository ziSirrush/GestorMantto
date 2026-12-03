(function(){
  // [Lumbre | 2026-10-29 | LUMBRE-MG | SIDEBAR_PERMISOS_FAIL_CLOSED_V003]
  const state={
    catalog:[],
    permissions:new Map(),
    permissionStates:new Map(),
    permissionCodes:new Map(),
    permissionObserver:null,
    ready:false,
    sessionPermissionsReady:false,
    sessionPermissionStatus:'pending',
    permissionEpoch:0,
    users:[],
    usersLoaded:false,
    canUseViewer:false,
    headerBound:false,
    bannerBound:false
  };
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'');

  function actor(){return window.ManttoAuth?.getActorUser?.()||{};}
  function hasCachedOfflineAccess(){
    const real=actor();
    const effective=window.ManttoAuth?.getUser?.()||real;
    return window.ManttoOfflineStorage?.hasCachedAccess?.(
      real.id_SB||real.id||real.user_id,
      effective.id_SB||effective.id||effective.user_id
    )===true;
  }
  function allowed(){return Boolean(state.canUseViewer)&&!window.ManttoAuth?.isViewingAs?.();}
  function elements(){
    return {
      banner:document.getElementById('user-viewer-banner'),
      actor:document.getElementById('user-viewer-actor'),
      view:document.getElementById('user-viewer-current'),
      exit:document.getElementById('user-viewer-exit'),
      wrap:document.getElementById('user-viewer-wrap'),
      trigger:document.getElementById('user-viewer-trigger'),
      menu:document.getElementById('user-viewer-menu'),
      search:document.getElementById('user-viewer-search'),
      list:document.getElementById('user-viewer-list')
    };
  }
  function userRoles(user){return (user.roles||[]).map(r=>typeof r==='string'?r:r.rol).filter(Boolean);}
  function principalRole(user){
    const principal=(user.roles||[]).find(r=>r&&r.principal)||(user.roles||[])[0]||{};
    return principal.rol||user.rol||'Sin rol';
  }
  function buildViewUser(user){
    const principal=(user.roles||[]).find(r=>r&&r.principal)||(user.roles||[])[0]||{};
    return {
      id_SB:user.id_SB,
      nombre:user.nombre,
      iniciales:user.iniciales,
      correo:user.correo,
      empresa:user.empresa,
      puesto:user.puesto,
      area:user.area,
      rol:principal.rol||user.rol||'Sin rol',
      rol_id:principal.id_rol||user.rol_id||null,
      roles:userRoles(user),
      roles_detalle:user.roles||[]
    };
  }
  function userSearchText(user){
    return norm([user.nombre,user.correo,user.empresa,user.puesto,user.area,principalRole(user),...userRoles(user)].join(' '));
  }
  function filteredUsers(filter=''){
    const query=norm(filter);
    return state.users.filter(user=>!query||userSearchText(user).includes(query));
  }
  function optionHtml(user){
    const meta=[principalRole(user),user.empresa||'BLT'].filter(Boolean).join(' · ');
    return `<button class="user-viewer-option" type="button" data-viewer-user-id="${esc(user.id_SB)}"><span><b>${esc(user.nombre||user.correo||'Usuario')}</b><small>${esc(meta)}</small></span><span class="user-viewer-open" aria-hidden="true">↗</span></button>`;
  }
  function bindOptionButtons(root){
    root?.querySelectorAll?.('[data-viewer-user-id]').forEach(button=>button.addEventListener('click',async()=>{
      button.disabled=true;
      try{
        await openViewer(button.dataset.viewerUserId);
      }catch(error){
        alert(error.message||'No fue posible abrir el Visor de usuarios.');
      }finally{
        button.disabled=false;
      }
    }));
  }
  function renderHeaderList(filter=''){
    const {list}=elements();
    if(!list)return;
    const users=filteredUsers(filter);
    list.innerHTML=users.length?users.map(optionHtml).join(''):'<div class="user-viewer-empty">No se encontraron usuarios.</div>';
    bindOptionButtons(list);
  }
  function panelHtml(){
    return `<section class="user-viewer-panel"><div class="user-viewer-panel-head"><div><span>VISOR DE USUARIOS</span><h2>Abrir vista de otro usuario</h2><p>La vista se abrirá en una pestaña nueva con un contexto independiente del usuario seleccionado.</p></div></div><div class="user-viewer-panel-search"><input id="user-viewer-panel-search" type="search" autocomplete="off" placeholder="Buscar por nombre, correo, rol o empresa..."></div><div class="user-viewer-panel-list" id="user-viewer-panel-list"></div></section>`;
  }
  function renderPanelList(container,filter=''){
    // Consultar dentro de la vista: Panel de Control puede tener otro visor en DOM.
    const list=container?.querySelector?.('#user-viewer-panel-list');
    if(!list)return;
    const users=filteredUsers(filter);
    list.innerHTML=users.length?users.map(optionHtml).join(''):'<div class="user-viewer-empty">No se encontraron usuarios.</div>';
    bindOptionButtons(list);
  }
  async function loadViewerUsers(force=false){
    if(state.usersLoaded&&!force)return state.users;
    const epoch=state.permissionEpoch;
    const json=await window.ManttoAuth.apiGet('/api/panel-control/viewer-users');
    if(epoch!==state.permissionEpoch||!allowed())return [];
    state.users=json.data?.usuarios||[];
    state.usersLoaded=true;
    renderHeaderList(elements().search?.value||'');
    return state.users;
  }
  async function renderPanel(container){
    if(!container)return;
    if(!allowed()){
      container.innerHTML='<section class="user-viewer-panel"><div class="user-viewer-empty">No tienes autorización para usar el Visor de usuarios.</div></section>';
      return;
    }
    const epoch=state.permissionEpoch;
    await loadViewerUsers();
    if(epoch!==state.permissionEpoch||!allowed()){
      container.innerHTML='<section class="user-viewer-panel"><div class="user-viewer-empty">No tienes autorización para usar el Visor de usuarios.</div></section>';
      return;
    }
    container.innerHTML=panelHtml();
    const search=container.querySelector('#user-viewer-panel-search');
    search?.addEventListener('input',()=>renderPanelList(container,search.value));
    renderPanelList(container,'');
  }
  function closeHeaderMenu(){
    const {trigger,menu}=elements();
    if(menu)menu.hidden=true;
    trigger?.setAttribute('aria-expanded','false');
  }
  async function openHeaderMenu(){
    const {trigger,menu,search}=elements();
    if(!allowed()||!menu)return;
    await loadViewerUsers();
    menu.hidden=false;
    trigger?.setAttribute('aria-expanded','true');
    renderHeaderList(search?.value||'');
    window.setTimeout(()=>search?.focus(),0);
  }
  function toggleHeaderMenu(){
    const {menu}=elements();
    if(!menu||!menu.hidden){closeHeaderMenu();return;}
    openHeaderMenu().catch(error=>alert(error.message||'No fue posible cargar los usuarios.'));
  }
  function renderLauncher(){
    const {wrap}=elements();
    if(wrap)wrap.hidden=!allowed();
    if(!allowed())closeHeaderMenu();
  }
  async function openViewer(userId){
    if(!allowed())throw new Error('No tienes autorización para usar el Visor de usuarios.');
    const target=state.users.find(user=>Number(user.id_SB)===Number(userId));
    if(!target)throw new Error('El usuario seleccionado no pertenece a tu alcance.');

    const viewerWindow=window.open('about:blank','_blank');
    if(!viewerWindow)throw new Error('El navegador bloqueó la pestaña nueva. Habilita las ventanas emergentes para este sitio.');

    try{
      viewerWindow.document.title='Preparando Visor de usuarios...';
      viewerWindow.document.body.innerHTML='<p style="font-family:system-ui;padding:24px;color:#0d2e6e">Preparando vista del usuario seleccionado...</p>';
      const response=await window.ManttoAuth.api('/api/panel-control/viewer-context',{method:'POST',body:JSON.stringify({id_usuario:Number(target.id_SB)}),skipMutationEvent:true});
      const context=response.data||{};
      const url=window.ManttoAuth?.createViewerLaunch?.({
        user:buildViewUser(target),
        viewer_token:context.viewer_token
      });
      if(!url)throw new Error('No fue posible crear el contexto temporal del visor.');
      viewerWindow.location.replace(url);
      try{viewerWindow.opener=null;}catch(error){}
      closeHeaderMenu();
    }catch(error){
      try{viewerWindow.close();}catch(closeError){}
      throw error;
    }
  }
  async function exitViewer(){
    try{
      await window.ManttoAuth?.api?.('/api/panel-control/viewer-close',{
        method:'POST',
        body:'{}',
        skipMutationEvent:true
      });
    }catch(error){
      console.warn('[Visor] No fue posible registrar el cierre:',error.message||error);
    }
    window.ManttoAuth?.clearViewUser?.();
    window.close();
    window.setTimeout(()=>{
      if(window.closed)return;
      window.location.hash='#/home';
      window.location.reload();
    },120);
  }
  function renderBanner(){
    const {banner,actor:actorEl,view}=elements();
    if(!banner)return;
    const real=actor();
    const current=window.ManttoAuth?.getUser?.()||real;
    const active=window.ManttoAuth?.isViewingAs?.();
    banner.hidden=!active;
    if(actorEl)actorEl.textContent=real.nombre||real.correo||'Usuario real';
    if(view)view.textContent=current.nombre||current.correo||'Usuario';
    document.body.classList.toggle('viewer-active',Boolean(active));
  }

  function permissionKeysForItem(item){
    const raw=[item.dataset.permission,item.dataset.route].filter(Boolean).map(norm);
    const aliases={
      home:['inicio','home'],usuarios:['usuarios','usuario'],panelcontrol:['panelcontrol','paneldecontrol','generalpaneldecontrol'],
      operacionresumen:['resumendeldia','resumendia','resumen'],operacioncriticos:['equiposcriticos','criticos'],
      operacioncallcenter:['dashboardcallcenter','callcenter'],operacionoperativo:['dashboardoperativo','operativo'],
      portafoliodashboard:['dashboardportafolio','portafolio'],portafoliomovimientos:['movimientosportafolio','movimientos'],
      portafolioproyectos:['proyectosdemantenimiento','proyectosmantenimiento','proyectos'],
      logisticadashboard:['dashboardlogistica'],logisticareporte:['reportedelogistica','reportelogistica'],
      instalacionesproyectos:['instalacionesproyectos','proyectosinstalaciones'],instalacionesconcentradocliente:['concentradocliente'],
      cobranzadashboard:['dashboardcobranza'],almacendashboard:['dashboardalmacen'],
      cxdashboard:['dashboardcx','customerexperiencedashboard'],
      cxencuestas:['customerexperienceencuestas'],
      cxvisitas:['customerexperiencevisitas'],
      legaldashboard:['dashboardlegal'],
      soportedashboard:['dashboardsoporte','soportedashboard'],
      soportesolicitudes:['solicitudessoporte','soportesolicitudes'],
      soportechats:['chatssoporte','soportechats']
    };
    const key=norm(item.dataset.permission);
    return [...new Set([...raw,...(aliases[key]||[])])];
  }
  function groupKeys(group){
    const key=norm(group?.dataset?.group);
    const aliases={
      operacion:['operacion'],portafolio:['portafolio'],ventas:['ventas'],logistica:['logistica'],
      instalaciones:['instalaciones'],cobranza:['cobranza'],almacen:['almacen'],
      customerexperience:['customerexperience','costumerexperience','cx'],legal:['legal'],soporte:['soporte']
    };
    return [...new Set([key,...(aliases[key]||[])].filter(Boolean))];
  }
  function companyKey(value){
    const key=norm(value);
    if(key.includes('united'))return 'united';
    if(key.includes('corellian'))return 'corellian';
    if(key==='general'||key.includes('blt'))return 'general';
    return key;
  }
  function matchesGroupCompany(group,row){
    const expected=companyKey(group?.dataset?.company);
    if(!expected)return true;
    return companyKey(row?.agrupacion_empresa)===expected;
  }
  function catalogGroupKeys(row){return [row.agrupacion_codigo,row.agrupacion_nombre].map(norm).filter(Boolean);}
  function catalogModuleKeys(row){return [row.modulo_codigo,row.modulo_nombre,row.modulo_ruta_frontend].map(norm).filter(Boolean);}
  function rowsForModule(item){
    const keys=permissionKeysForItem(item);
    if(!keys.length)return [];
    const group=item.closest('.side-group');
    const exactPermissionCode=String(item.dataset.permissionCode||'').trim();
    if(exactPermissionCode){
      return state.catalog.filter(row=>
        matchesGroupCompany(group,row)&&
        String(row.codigo_permiso||((row.subelemento_codigo||'')+'.'+(row.accion_codigo||''))).trim()===exactPermissionCode
      );
    }
    const acceptedGroups=groupKeys(group);
    return state.catalog.filter(row=>{
      if(Number(row.modulo_interno_visual)===1)return false;
      if(group){
        if(!matchesGroupCompany(group,row))return false;
        const catalogGroups=catalogGroupKeys(row);
        const sameGroup=acceptedGroups.some(key=>key&&catalogGroups.includes(key));
        if(!sameGroup)return false;
      }
      const moduleKeys=catalogModuleKeys(row);
      return keys.some(key=>key&&moduleKeys.includes(key));
    });
  }
  function isActiveCatalogRow(row){return Number(row?.agrupacion_activo)!==0&&Number(row?.modulo_activo)!==0;}
  function hasModuleAccess(item){
    const permission=item.dataset.permission||'';
    if(permission==='home'||permission==='usuarios')return true;
    if(permission==='user_viewer')return state.sessionPermissionsReady && allowed();
    // Solo Soporte y Panel de Control son excepciones por rol.
    // El rol puede ser principal o secundario, pero debe estar activo en la sesion
    // validada por el backend; sin catalogo de sesion se conserva fail-closed.
    if(permission.startsWith('soporte_')){
      if(!state.sessionPermissionsReady)return false;
      const user=window.ManttoAuth?.getUser?.()||{};
      return (Array.isArray(user.roles)?user.roles:[user.rol]).includes('Soporte');
    }
    // La administracion es una excepcion por rol, no un permiso de modulo.
    // Exigir primero una respuesta valida de permisos de la sesion para no
    // mostrar el enlace durante el arranque o ante fallos de autenticacion.
    if(permission==='panel_control'){
      if(!state.sessionPermissionsReady || window.ManttoAuth?.isViewingAs?.())return false;
      const user=window.ManttoAuth?.getUser?.()||{};
      const roles=new Set([user.rol,...(Array.isArray(user.roles)?user.roles:[])].filter(Boolean));
      return roles.has('Programador') || roles.has('Director General') || roles.has('Programador United');
    }
    const exactPermissionCode=String(item.dataset.permissionCode||'').trim();
    const rows=rowsForModule(item).filter(isActiveCatalogRow);
    if(exactPermissionCode){
      const exact=permissionState(exactPermissionCode);
      if(!exact.exists&&exactPermissionCode==='GENERAL_MODO_OFFLINE_ACCESO_VISUAL_MODULO.ACCESO_VISUAL'){
        return hasCachedOfflineAccess();
      }
      // El codigo de permiso, presente en el catalogo autorizado, es la identidad estable.
      return rows.length>0&&exact.exists===true&&exact.efectivo===true;
    }
    if(!rows.length)return false;
    const visualRows=rows.filter(row=>String(row.codigo_permiso||((row.subelemento_codigo||'')+'.'+(row.accion_codigo||''))).endsWith('_ACCESO_VISUAL_MODULO.ACCESO_VISUAL'));
    const candidates=visualRows.length?visualRows:rows;
    return candidates.some(row=>Number(row.id_subelemento_accion)>0&&state.permissions.get(Number(row.id_subelemento_accion))===true);
  }
    function groupVisualRows(group){
    const keys=groupKeys(group);
    if(!keys.length)return [];
    return state.catalog.filter(row=>{
      const groupMatch=keys.some(key=>key&&norm([row.agrupacion_codigo,row.agrupacion_nombre].join(' ')).includes(key));
      return matchesGroupCompany(group,row)&&isActiveCatalogRow(row)&&groupMatch&&Number(row.modulo_interno_visual)===1&&Number(row.id_subelemento_accion)>0;
    });
  }
  function hasGroupVisualAccess(group){return groupVisualRows(group).some(row=>state.permissions.get(Number(row.id_subelemento_accion))===true);}
  function canNavigate(route){
    const item=document.querySelector(`.side-item[data-route="${CSS.escape(String(route||''))}"]`);
    return item?.dataset?.permission ? hasModuleAccess(item) : false;
  }
  function applySidebar(options={}){
    document.querySelectorAll('.side-item[data-permission]').forEach(item=>{item.hidden=!hasModuleAccess(item);});
    const mobileFooter=document.getElementById('user-viewer-sidebar-footer');
    if(mobileFooter)mobileFooter.hidden=!(state.sessionPermissionsReady&&allowed());
    document.querySelectorAll('.side-group').forEach(group=>{
      const hasVisibleModule=Array.from(group.querySelectorAll('.side-item')).some(item=>!item.hidden);
      const hasVisualGroupPermission=hasGroupVisualAccess(group);
      // El contenedor Soporte es excepcion exclusiva por rol; el checkbox
      // de agrupacion no puede revelar un grupo reservado sin rol Soporte.
      group.hidden=group.dataset?.group==='soporte'
        ? !hasVisibleModule
        : !(hasVisibleModule||hasVisualGroupPermission);
    });
    const currentRoute=window.ManttoRouter?.getCurrent?.().route;
    const currentItem=currentRoute?document.querySelector(`.side-item[data-route="${CSS.escape(currentRoute)}"]`):null;
    if(options.redirectUnauthorized!==false&&currentItem?.hidden&&currentRoute!=='home')window.ManttoRouter.reset();
  }
    async function loadSessionPermissions(){
    const requestEpoch=state.permissionEpoch;
    const requestedUserId=Number(window.ManttoAuth?.getUser?.()?.id_SB||0);
    const json=await window.ManttoAuth.apiGet('/api/panel-control/session-permissions');
    if(requestEpoch!==state.permissionEpoch)return false;
    const responseUserId=Number(json.data?.usuario_id||0);
    if(requestedUserId>0&&responseUserId>0&&responseUserId!==requestedUserId)throw new Error('Los permisos recibidos no corresponden al usuario efectivo.');
    if(!Array.isArray(json.data?.catalogo)||!Array.isArray(json.data?.permisos))throw new Error('Respuesta de permisos de sesion incompleta.');
    state.catalog=json.data?.catalogo||[];
    const permissionRows=json.data?.permisos||[];
    state.permissions=new Map(permissionRows.map(permission=>[
      Number(permission.id_subelemento_accion),
      permission.efectivo===true
    ]));
    state.permissionStates=new Map(permissionRows.map(permission=>[
      Number(permission.id_subelemento_accion),
      {
        efectivo:permission.efectivo===true,
        configurado:permission.configurado===true,
        heredado:permission.heredado===true,
        personalizado:permission.personalizado===null?null:permission.personalizado===true
      }
    ]));
    state.permissionCodes=new Map(
      state.catalog
        .filter(row=>Number(row.id_subelemento_accion)>0)
        .map(row=>[
          String(row.codigo_permiso||`${row.subelemento_codigo||''}.${row.accion_codigo||''}`).trim(),
          Number(row.id_subelemento_accion)
        ])
    );
    state.canUseViewer=Boolean(json.data?.puede_usar_visor);
    state.sessionPermissionsReady=true;
    return true;
  }

  function permissionState(code){
    const permissionId=state.permissionCodes.get(String(code||'').trim());
    if(!permissionId)return {exists:false,configurado:false,efectivo:false};
    const current=state.permissionStates.get(permissionId)||{
      efectivo:false,
      configurado:false,
      heredado:false,
      personalizado:null
    };
    return {exists:true,id:permissionId,...current};
  }
  function can(code,options={}){
    const current=permissionState(code);
    if(!current.exists)return options.defaultValue!==undefined?Boolean(options.defaultValue):true;
    if(!current.configurado)return options.defaultValue!==undefined?Boolean(options.defaultValue):true;
    return current.efectivo===true;
  }
  function canAny(codes,options={}){
    const list=Array.isArray(codes)?codes:[codes];
    return list.some(code=>can(code,options));
  }
  function isSidebarPermissionNode(node){
    return node?.matches?.('.side-item[data-permission]')===true;
  }
  function applyActionPermissions(root=document){
    root.querySelectorAll?.('[data-permission-code]').forEach(node=>{
      // La navegación es fail-closed. Los controles internos heredados conservan
      // su compatibilidad cuando el catálogo todavía no declara el permiso.
      const permitted=isSidebarPermissionNode(node)
        ?hasModuleAccess(node)
        :can(node.dataset.permissionCode,{defaultValue:true});
      const behavior=String(node.dataset.permissionBehavior||'hide').toLowerCase();
      if(behavior==='disable'){
        node.disabled=!permitted;
        node.setAttribute('aria-disabled',String(!permitted));
      }else{
        node.hidden=!permitted;
      }
    });
  }
  // La ausencia temporal de permisos no equivale a una denegacion.
  // El router espera esta misma consulta; no inicia una segunda solicitud.
  const permissionWaiters=new Set();
  function sessionPermissionStatus(){return state.sessionPermissionStatus;}
  function awaitSessionPermissions(){
    const status=sessionPermissionStatus();
    if(status!=='pending')return Promise.resolve(status);
    return new Promise(resolve=>permissionWaiters.add(resolve));
  }
  function publishSessionPermissions(status){
    state.sessionPermissionStatus=status;
    for(const resolve of permissionWaiters)resolve(status);
    permissionWaiters.clear();
    if(status==='ready')document.dispatchEvent(new CustomEvent('mantto:permissions-updated'));
  }
  function resetPermissionState(){
    state.permissionEpoch+=1;
    state.sessionPermissionsReady=false;
    state.sessionPermissionStatus='pending';
    state.catalog=[];
    state.permissions.clear();
    state.permissionStates.clear();
    state.permissionCodes.clear();
    state.canUseViewer=false;
    state.users=[];
    state.usersLoaded=false;
  }
  function lockSidebarUntilPermissionsLoad(){
    resetPermissionState();
    applySidebar({redirectUnauthorized:false});
    renderLauncher();
  }
  async function reloadPermissions(options={}){
    lockSidebarUntilPermissionsLoad();
    const epoch=state.permissionEpoch;
    try{
      if(!await loadSessionPermissions()||epoch!==state.permissionEpoch)return false;
      applySidebar({redirectUnauthorized:options.redirectUnauthorized!==false});
      applyActionPermissions(document);
      renderLauncher();
      publishSessionPermissions('ready');
      return true;
    }catch(error){
      // Una respuesta tardia, incluso fallida, no invalida la sesion nueva.
      if(epoch!==state.permissionEpoch)return false;
      resetPermissionState();
      applySidebar({redirectUnauthorized:false});
      renderLauncher();
      publishSessionPermissions('error');
      throw error;
    }
  }
  function observePermissionControls(){
    if(state.permissionObserver||!document.body||typeof MutationObserver!=='function')return;
    state.permissionObserver=new MutationObserver(records=>{
      records.forEach(record=>record.addedNodes.forEach(node=>{
        if(!(node instanceof Element))return;
        if(node.matches?.('[data-permission-code]'))applyActionPermissions(node.parentElement||node);
        else if(node.querySelector?.('[data-permission-code]'))applyActionPermissions(node);
      }));
    });
    state.permissionObserver.observe(document.body,{childList:true,subtree:true});
  }
  function bindHeader(){
    if(state.headerBound)return;
    state.headerBound=true;
    const {wrap,trigger,search}=elements();
    trigger?.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();toggleHeaderMenu();});
    search?.addEventListener('input',()=>renderHeaderList(search.value));
    wrap?.addEventListener('click',event=>event.stopPropagation());
    document.addEventListener('click',closeHeaderMenu);
    document.addEventListener('keydown',event=>{if(event.key==='Escape')closeHeaderMenu();});
  }
  function bindBanner(){
    if(state.bannerBound)return;
    state.bannerBound=true;
    elements().exit?.addEventListener('click',exitViewer);
  }
  async function init(){
    if(state.ready)return;
    state.ready=true;
    bindHeader();
    bindBanner();
    try{
      // Durante el arranque el router conserva el destino y decide con el
      // catalogo confirmado si debe mostrar el modulo o acceso restringido.
      if(!await reloadPermissions({redirectUnauthorized:false}))return;
      observePermissionControls();
      renderBanner();
    }catch(error){
      console.error('[Permisos de sesión]',error);
      state.ready=false;
      renderBanner();
      return;
    }
    // La lista auxiliar del visor no forma parte de la autorizacion de inicio.
    if(allowed()){
      try{await loadViewerUsers();}
      catch(error){console.error('[Usuarios del visor]',error);}
    }
  }
  document.addEventListener('mantto:auth-ready',()=>{
    if(!state.ready)return init();
    return reloadPermissions().catch(error=>console.error('[Permisos de sesión]',error));
  });
  function closePermissionSession(){
    state.ready=false;
    lockSidebarUntilPermissionsLoad();
    publishSessionPermissions('cancelled');
  }
  document.addEventListener('mantto:logout',closePermissionSession);
  document.addEventListener('mantto:session-expired',closePermissionSession);
  document.addEventListener('mantto:view-user-changed',async()=>{
    try{await reloadPermissions();}
    catch(error){console.error('[Permisos de sesión]',error);}
    renderBanner();
  });
  window.ManttoPermissions={
    can,
    canAny,
    state:permissionState,
    canNavigate,
    sessionPermissionStatus,
    awaitSessionPermissions,
    reload:reloadPermissions,
    apply:applyActionPermissions
  };
  window.ManttoUserViewer={init,applySidebar,allowed,renderPanel,openViewer};
})();
