(function(){
  const TICKET_CHAT_REFRESH_ACTIVE_MS = 15000;
  const TICKET_CHAT_REFRESH_IDLE_MS = 30000;
  const TICKET_CHAT_REFRESH_MAX_MS = 60000;
  let ticketChatRefreshTimer = null;
  let ticketChatRefreshId = null;
  let ticketChatRefreshBusy = false;
  let ticketChatRefreshDelay = TICKET_CHAT_REFRESH_ACTIVE_MS;
  let ticketChatComments = [];
  let ticketChatLastCommentId = 0;
  let projectPvoPreviewKeyHandler = null;
  let projectPvoPreviewLastFocus = null;
  // [Aster | 2026-09-25 | ASTER-MG | FIX INSTALACIONES PVO DOCUMENTOS PREVIEW RESPONSIVE V001]
  const API = () => (window.MANTTO_API_BASE || 'http://localhost:3001').replace(/\/$/, '');
  const ticketCache = new Map();
  const PROJECT_PHOTO_DOMAIN_COR = 'CORELLIAN';
  const PROJECT_PHOTO_DOMAIN_UNI = 'UNITED';
  const BITACORA_VIEW_PERMISSION = 'INSTALACIONES_PROYECTOS_DETALLE_PROYECTO_BITACORA.VER';
  const BITACORA_PAGE_SIZE = 15;
  const projectPhotoState = { photos:[], index:0, projectId:'', projectName:'', principalUrl:'', uploading:false, deleting:false, showProjectLink:false, projectOptions:null, onPhotoChange:null, allowAdd:true, allowSetPrincipal:true, managedPhotoLimit:7, photoDomain:PROJECT_PHOTO_DOMAIN_COR };
  function ticketKey(v){ return String(v || '').trim(); }
  function registerTickets(rows){
    (rows || []).forEach(t => {
      const k = ticketKey(t && (t.ticket || t.n || t.folio));
      if(k) ticketCache.set(k, Object.assign({}, ticketCache.get(k) || {}, t));
    });
  }
  function projectNameDisplay(v){ return window.ManttoFormat&&window.ManttoFormat.projectName?window.ManttoFormat.projectName(v):String(v==null||v===''?'—':v); }
  function esc(v){ return String(v == null || v === '' ? '—' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function fmtDate(v){
    if(!v) return '—';
    const s=String(v).trim();

    // Fechas operativas DATE/ISO: conservar el día recibido y no reinterpretar UTC.
    let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(m) return m[3]+'/'+m[2]+'/'+m[1];

    // Fechas ya formateadas para México.
    m=s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if(m) return m[1]+'/'+m[2]+'/'+m[3];

    // Formato alternativo de MySQL: AAAA/MM/DD.
    m=s.match(/^(\d{4})\/(\d{2})\/(\d{2})/);
    if(m) return m[3]+'/'+m[2]+'/'+m[1];

    // No convertir cadenas desconocidas a Date: evita cambiar el día por zona horaria.
    return esc(s);
  }
  function formatHumanDateTime(value){
    const fallback=String(value==null||value===''?'—':value);
    return window.ManttoHumanTime&&typeof window.ManttoHumanTime.formatDateTime==='function'
      ? window.ManttoHumanTime.formatDateTime(value,{fallback})
      : fallback;
  }
  function cdmxDate(){
    if(window.ManttoHumanTime&&typeof window.ManttoHumanTime.mexicoCityDate==='function') return window.ManttoHumanTime.mexicoCityDate();
    return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  }
  function cdmxYear(){
    if(window.ManttoHumanTime&&typeof window.ManttoHumanTime.mexicoCityYear==='function') return window.ManttoHumanTime.mexicoCityYear();
    return Number(cdmxDate().slice(0,4));
  }
  function cdmxDateOffset(days){
    if(window.ManttoHumanTime&&typeof window.ManttoHumanTime.mexicoCityDateOffset==='function') return window.ManttoHumanTime.mexicoCityDateOffset(days);
    const parts=cdmxDate().split('-').map(Number);const date=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]+Number(days||0)));
    return date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0')+'-'+String(date.getUTCDate()).padStart(2,'0');
  }
  function cdmxMonthOffset(months,separator){
    if(window.ManttoHumanTime&&typeof window.ManttoHumanTime.mexicoCityMonthOffset==='function') return window.ManttoHumanTime.mexicoCityMonthOffset(months,undefined,separator);
    const parts=cdmxDate().split('-').map(Number);const date=new Date(Date.UTC(parts[0],parts[1]-1+Number(months||0),1));const joiner=separator==='_'?'_':'-';
    return date.getUTCFullYear()+joiner+String(date.getUTCMonth()+1).padStart(2,'0');
  }
  function cdmxDateTime(){
    if(window.ManttoHumanTime&&typeof window.ManttoHumanTime.formatMexicoCityDateTime==='function') return window.ManttoHumanTime.formatMexicoCityDateTime();
    return new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
  }
  async function fetchJson(path){
    if(window.ManttoHttp&&typeof window.ManttoHttp.get==='function')return window.ManttoHttp.get(path);
    const headers = Object.assign({ 'Accept':'application/json' }, window.ManttoAuth && window.ManttoAuth.authHeaders ? window.ManttoAuth.authHeaders() : {});
    const r = await fetch(API() + path, { headers, cache:'no-store' });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : {}; }
    catch(e){ throw new Error('Respuesta inválida del backend. Verifica que la API esté activa y que la ruta exista.'); }
    if(!r.ok || data.ok === false) throw new Error(data.message || data.error || 'Error consultando backend');
    return data;
  }
  async function patchJson(path, body){
    if(window.ManttoHttp&&typeof window.ManttoHttp.request==='function')return window.ManttoHttp.request(path,{method:'PATCH',body:JSON.stringify(body||{})});
    const headers = Object.assign({ 'Accept':'application/json', 'Content-Type':'application/json' }, window.ManttoAuth && window.ManttoAuth.authHeaders ? window.ManttoAuth.authHeaders() : {});
    const r = await fetch(API() + path, { method:'PATCH', headers, body:JSON.stringify(body || {}), cache:'no-store' });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : {}; }
    catch(e){ throw new Error('Respuesta inválida del backend.'); }
    if(!r.ok || data.ok === false) throw new Error(data.message || data.error || 'No fue posible actualizar la foto principal');
    return data;
  }
  async function postJson(path, body){
    if(window.ManttoHttp&&typeof window.ManttoHttp.request==='function')return window.ManttoHttp.request(path,{method:'POST',body:JSON.stringify(body||{})});
    const headers = Object.assign({ 'Accept':'application/json', 'Content-Type':'application/json' }, window.ManttoAuth && window.ManttoAuth.authHeaders ? window.ManttoAuth.authHeaders() : {});
    const r = await fetch(API() + path, { method:'POST', headers, body:JSON.stringify(body || {}), cache:'no-store' });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : {}; }
    catch(e){ throw new Error('Respuesta inválida del backend.'); }
    if(!r.ok || data.ok === false) throw new Error(data.message || data.error || 'No fue posible guardar la información');
    return data;
  }
  const PROJECT_PHOTO_MANAGER_ROLE_TOKENS = Object.freeze([
    'gestor de fotografias',
    'gestor_fotografias'
  ]);
  const PROJECT_PHOTO_MANAGER_TITLE = 'Se requiere el rol Gestor de Fotografías';
  function normalizeProjectPhotoRoleToken(value){
    return String(value||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  }
  function projectPhotoRoleValues(role){
    if(!role)return [];
    if(typeof role!=='object')return [role];
    return [role.rol,role.role,role.nombre,role.name,role.codigo,role.code,role.rol_codigo,role.role_code];
  }
  function projectPhotoRoleTokens(){
    const u=window.ManttoAuth&&window.ManttoAuth.getUser?window.ManttoAuth.getUser():{};
    const values=[u&&u.rol,u&&u.role,u&&u.rol_codigo,u&&u.role_code,u&&u.codigo_rol];
    ((u&&u.roles)||[]).forEach(role=>values.push(...projectPhotoRoleValues(role)));
    ((u&&u.roles_detalle)||[]).forEach(role=>values.push(...projectPhotoRoleValues(role)));
    return Array.from(new Set(values.filter(Boolean).map(normalizeProjectPhotoRoleToken).filter(Boolean)));
  }
  function canManageProjectPhotos(){
    if(window.ManttoAuth&&window.ManttoAuth.isViewingAs&&window.ManttoAuth.isViewingAs())return false;
    const roles=projectPhotoRoleTokens();
    return PROJECT_PHOTO_MANAGER_ROLE_TOKENS.some(role=>roles.includes(role));
  }
  async function postFormData(path,formData){
    if(window.ManttoHttp&&typeof window.ManttoHttp.request==='function')return window.ManttoHttp.request(path,{method:'POST',body:formData});
    const headers=Object.assign({'Accept':'application/json'},window.ManttoAuth&&window.ManttoAuth.authHeaders?window.ManttoAuth.authHeaders():{});
    const r=await fetch(API()+path,{method:'POST',headers,body:formData,cache:'no-store'});
    const text=await r.text();let data=null;
    try{data=text?JSON.parse(text):{};}catch(e){throw new Error('Respuesta inválida del backend.');}
    if(!r.ok||data.ok===false)throw new Error(data.message||data.error||'No fue posible agregar la fotografía');
    return data;
  }
  async function deleteJson(path){
    if(window.ManttoHttp&&typeof window.ManttoHttp.request==='function')return window.ManttoHttp.request(path,{method:'DELETE'});
    const headers=Object.assign({'Accept':'application/json'},window.ManttoAuth&&window.ManttoAuth.authHeaders?window.ManttoAuth.authHeaders():{});
    const r=await fetch(API()+path,{method:'DELETE',headers,cache:'no-store'});
    const text=await r.text();let data=null;
    try{data=text?JSON.parse(text):{};}catch(e){throw new Error('Respuesta inválida del backend.');}
    if(!r.ok||data.ok===false)throw new Error(data.message||data.error||'No fue posible eliminar la fotografía');
    return data;
  }
  function currentDetailMatches(type, id){
    if(!window.ManttoRouter || !window.ManttoRouter.getCurrent) return false;
    const current = window.ManttoRouter.getCurrent();
    return current.route === 'detalle' && current.payload && current.payload.type === type && String(current.payload.id || '') === String(id || '');
  }
  function navigate(type, id, extra){
    if(!window.ManttoRouter || !window.ManttoRouter.go) return false;
    window.ManttoRouter.go('detalle', Object.assign({ type, id:String(id || '') }, extra || {}));
    return true;
  }
  function ensure(){
    let view = document.getElementById('view-detalle');
    if(!view){
      view = document.createElement('section');
      view.id = 'view-detalle';
      view.className = 'view mg-detail-view';
      view.dataset.view = 'detalle';
      view.setAttribute('aria-label', 'Detalle');
      const main = document.querySelector('.main-content');
      if(main) main.appendChild(view);
    }
    if(!document.getElementById('mg-detail-styles')){
      const css = document.createElement('style');
      css.id = 'mg-detail-styles';
      css.textContent = `
        .mg-detail-view{min-height:100%;background:#F8FAFC;padding:0 0 24px}
        .mg-detail-page{width:100%;min-height:100%;display:flex;flex-direction:column}
        .mg-detail-head{background:#0D2E6E;color:#fff;padding:16px 20px;display:flex;align-items:center;gap:14px;border-radius:14px 14px 0 0}
        .mg-detail-head-copy{min-width:0}.mg-detail-head h2{font-size:18px;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mg-detail-head p{margin:3px 0 0;color:rgba(255,255,255,.76);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .mg-detail-body{padding:16px;overflow:visible;background:#F8FAFC}
        body.mg-installation-project-detail .mg-detail-body{padding-top:14px}
        .mg-detail-section{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:12px;margin-bottom:14px;overflow:hidden}.mg-detail-section h3{margin:0;padding:10px 14px;background:#EFF6FF;color:#0D2E6E;font-size:13px}.mg-detail-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:0}.mg-field{padding:10px 12px;border-right:1px solid #EEF2FF;border-bottom:1px solid #EEF2FF}.mg-field label{display:block;font-size:10px;color:#64748B;text-transform:uppercase;font-weight:700;margin-bottom:3px}.mg-field span{font-size:12px;color:#1E293B}.mg-table-wrap{overflow:auto}.mg-table{width:100%;border-collapse:collapse;min-width:760px}.mg-table th{background:#0D2E6E;color:#fff;text-align:left;font-size:11px;padding:8px}.mg-table td{font-size:12px;padding:8px;border-bottom:1px solid #E2E8F0;color:#334155}.mg-link{border:0;background:transparent;color:#1B4FD8;text-decoration:underline;cursor:pointer;font:inherit;padding:0}.mg-empty{padding:18px;text-align:center;color:#64748B}

        .mg-company-block{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:14px;margin-bottom:16px;overflow:hidden;box-shadow:0 6px 18px rgba(15,23,42,.05)}
        .mg-company-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;color:#fff}.mg-company-head h3{margin:0;font-size:14px}.mg-company-head p{margin:3px 0 0;font-size:11px;color:rgba(255,255,255,.78)}
        .mg-company-block.corellian .mg-company-head{background:#0D2E6E}.mg-company-block.united .mg-company-head{background:#0D2E6E}.mg-company-content{padding:14px}.mg-company-content .mg-detail-section:last-child{margin-bottom:0}
        .mg-corellian-content{display:grid;gap:14px}.mg-corellian-content>.mg-detail-section,.mg-corellian-content>.mg-stage-bars,.mg-corellian-content>.mg-folder-manager,.mg-corellian-content>.mg-chart-grid{margin-bottom:0}
        .mg-folder-manager{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:12px;overflow:hidden}
        .mg-folder-manager-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;background:#EFF6FF;color:#0D2E6E;font-size:13px;font-weight:900}
        .mg-folder-manager-actions{display:flex;align-items:center;justify-content:flex-end;gap:7px;flex-wrap:wrap}
        .mg-folder-manager-open,.mg-folder-oauth-btn{border:0;background:#0D2E6E;color:#fff;border-radius:8px;padding:7px 11px;font-size:11px;font-weight:850;cursor:pointer}.mg-folder-manager-open[hidden],.mg-folder-oauth-btn[hidden]{display:none}.mg-folder-oauth-btn.disconnect{background:#fff;color:#9F1239;border:1px solid #FECDD3}.mg-folder-oauth-btn:disabled{opacity:.65;cursor:wait}
        .mg-folder-auth-box{display:flex;flex-direction:column;align-items:center;gap:10px}.mg-folder-auth-box .mg-folder-status{margin-bottom:0}.mg-folder-auth-email{font-size:11px;color:#64748B;font-weight:750;text-align:center}
        .mg-folder-manager-tabs{display:flex;gap:8px;padding:10px 12px 0}.mg-folder-manager-tab{border:1px solid rgba(13,46,110,.2);background:#fff;color:#0D2E6E;border-radius:9px;padding:7px 12px;font-size:11px;font-weight:850;cursor:pointer}.mg-folder-manager-tab.active{background:#0D2E6E;color:#fff}.mg-folder-manager-tab:disabled{opacity:.5;cursor:not-allowed}
        .mg-folder-manager-body{min-height:150px;max-height:420px;overflow-y:auto;overscroll-behavior:contain;padding:12px 14px;scrollbar-gutter:stable}.mg-folder-empty,.mg-folder-status{font-size:12px;font-weight:900;text-align:center;border-radius:10px;padding:12px 14px;margin:12px auto;max-width:420px}.mg-folder-empty{color:#9F1239;background:#FFF1F2;border:1px solid #FECDD3}.mg-folder-status{color:#0D2E6E;background:#EFF6FF;border:1px solid #BFDBFE}.mg-folder-status.error{color:#9F1239;background:#FFF1F2;border-color:#FECDD3}
        .mg-folder-tree{list-style:none;margin:0;padding:0}.mg-folder-tree ul{list-style:none;margin:3px 0 3px 22px;padding:0;border-left:1px dashed #CBD5E1}.mg-folder-node{margin:2px 0}.mg-folder-row{display:flex;align-items:center;gap:7px;min-height:32px;padding:4px 7px;border-radius:7px}.mg-folder-row:hover{background:#F8FAFC}.mg-folder-toggle{width:22px;height:22px;border:0;background:transparent;color:#334155;cursor:pointer;font-size:12px}.mg-folder-toggle.placeholder{visibility:hidden}.mg-folder-icon{width:20px;text-align:center}.mg-folder-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:750;color:#1E293B}.mg-folder-item-open{border:0;background:transparent;color:#0D2E6E;font-size:11px;font-weight:850;cursor:pointer}.mg-folder-children[hidden]{display:none}.mg-folder-muted{font-size:11px;color:#64748B}
        @media(max-width:720px){.mg-folder-manager-body{max-height:300px;padding:10px 11px}.mg-folder-manager-tabs{overflow-x:auto;white-space:nowrap;padding-bottom:2px}.mg-folder-manager-tab{flex:0 0 auto}.mg-folder-row{min-height:36px}.mg-folder-item-open{padding:5px 3px}.mg-folder-manager-head{align-items:flex-start}.mg-folder-manager-actions{max-width:62%}.mg-folder-manager-open,.mg-folder-oauth-btn{padding:7px 9px}}

        .mg-bitacora-panel{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:12px;overflow:hidden}
        .mg-bitacora-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;background:#EFF6FF;color:#0D2E6E;font-size:13px;font-weight:900;flex-wrap:wrap}
        .mg-bitacora-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
        .mg-bitacora-lastsync{font-size:10px;font-weight:750;color:#475569;text-align:right}
        .mg-bitacora-refresh{border:0;background:#0D2E6E;color:#fff;border-radius:8px;padding:7px 11px;font-size:11px;font-weight:850;cursor:pointer}.mg-bitacora-refresh:disabled{opacity:.6;cursor:wait}
        .mg-bitacora-body{padding:0}
        .mg-bitacora-table{width:100%;border-collapse:collapse}.mg-bitacora-table th{background:#F8FAFC;color:#475569;text-align:left;font-size:10px;text-transform:uppercase;font-weight:800;padding:8px 12px;border-bottom:1px solid #E2E8F0}.mg-bitacora-table td{font-size:12px;padding:8px 12px;border-bottom:1px solid #F1F5F9;color:#334155;vertical-align:top}.mg-bitacora-table tr.eliminado td{color:#94A3B8}
        .mg-bitacora-doc-link{color:#1B4FD8;text-decoration:underline;cursor:pointer;font-weight:700}
        .mg-bitacora-photo-evidence{display:inline-flex;align-items:center;gap:3px;margin-left:7px;border-radius:999px;padding:2px 6px;background:#E0F2FE;color:#075985;font-size:10px;font-weight:850;text-decoration:none;white-space:nowrap}
        .mg-bitacora-ruta{color:#64748B;font-size:11px}
        .mg-bitacora-badge{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:800;border-radius:999px;padding:3px 9px}
        .mg-bitacora-badge.activo{background:#DCFCE7;color:#166534}
        .mg-bitacora-badge.eliminado{background:#FEE2E2;color:#991B1B}
        .mg-bitacora-empty{padding:16px;text-align:center;color:#64748B;font-size:12px}
        .mg-bitacora-truncado{font-size:10px;color:#B45309;background:#FFFBEB;border-top:1px solid #FDE68A;padding:6px 12px}
        .mg-bitacora-pagination{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 12px;border-top:1px solid #E2E8F0;background:#F8FAFC;color:#64748B;font-size:10px;font-weight:700;flex-wrap:wrap}.mg-bitacora-page-actions{display:flex;align-items:center;gap:7px}.mg-bitacora-page-button{border:1px solid #CBD5E1;background:#fff;color:#0D2E6E;border-radius:7px;padding:4px 8px;font-size:10px;font-weight:800;cursor:pointer}.mg-bitacora-page-button:disabled{opacity:.45;cursor:not-allowed}
        @media(max-width:720px){.mg-bitacora-table{display:block;overflow-x:auto}.mg-bitacora-head{align-items:flex-start}}

        .mg-pvo-panel{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:12px;overflow:hidden}
        .mg-pvo-head{padding:10px 14px;background:#EFF6FF;color:#0D2E6E;font-size:13px;font-weight:900}
        .mg-pvo-body{min-width:0}
        .mg-pvo-table-wrap{width:100%;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain}
        .mg-pvo-table{width:100%;min-width:720px;border-collapse:collapse;table-layout:fixed}
        .mg-pvo-table th{background:#0D2E6E;color:#fff;text-align:left;font-size:10px;font-weight:850;padding:9px 10px;white-space:nowrap}
        .mg-pvo-table td{font-size:11px;color:#334155;padding:9px 10px;border-bottom:1px solid #E2E8F0;vertical-align:top}
        .mg-pvo-table tbody tr:last-child td{border-bottom:0}
        .mg-pvo-date-list{display:grid;gap:2px}.mg-pvo-date-list span{white-space:nowrap}
        .mg-pvo-documents{padding:12px 14px 14px;border-top:1px solid #E2E8F0;background:#fff}
        .mg-pvo-documents-toolbar{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin-bottom:10px;flex-wrap:wrap}
        .mg-pvo-documents-toolbar h4{margin:0;color:#0D2E6E;font-size:12px}
        .mg-pvo-record-picker{display:grid;gap:4px;min-width:min(360px,100%)}
        .mg-pvo-record-picker span{font-size:9px;font-weight:850;text-transform:uppercase;color:#64748B}
        .mg-pvo-record-picker select{width:100%;max-width:420px;border:1px solid #CBD5E1;border-radius:9px;background:#fff;color:#1E293B;padding:8px 32px 8px 10px;font:inherit;font-size:11px;font-weight:750}
        .mg-pvo-documents-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;min-width:0}
        .mg-pvo-doc-card{min-width:0;max-width:100%;border:1px solid #D8E2F0;border-radius:11px;background:#F8FAFC;overflow:hidden}
        .mg-pvo-doc-card-head{display:flex;align-items:flex-start;gap:9px;padding:9px 10px;border-bottom:1px solid #E2E8F0;background:#fff}
        .mg-pvo-doc-icon{font-size:18px;line-height:1.15;flex:0 0 auto}.mg-pvo-doc-copy{min-width:0;flex:1}.mg-pvo-doc-copy strong{display:block;color:#0D2E6E;font-size:11px}.mg-pvo-doc-copy small{display:block;margin-top:2px;color:#64748B;font-size:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .mg-pvo-doc-title{min-width:0;max-width:100%;padding:0;border:0;background:transparent;text-align:left;font:inherit;cursor:zoom-in}.mg-pvo-doc-title:focus-visible,.mg-pvo-doc-preview-hitbox:focus-visible,.mg-pvo-doc-preview-action:focus-visible{outline:3px solid rgba(27,79,216,.22);outline-offset:2px;border-radius:6px}
        .mg-pvo-doc-preview-wrap{position:relative;min-width:0;background:#EEF2F7}.mg-pvo-doc-preview-window{position:relative;width:100%;aspect-ratio:210/297;max-height:330px;overflow:hidden;background:#EEF2F7}.mg-pvo-doc-preview-window iframe{display:block;width:100%;height:100%;max-width:100%;border:0;background:#fff;pointer-events:none}.mg-pvo-doc-preview-page{position:absolute;right:8px;bottom:8px;z-index:1;border-radius:999px;padding:3px 8px;background:rgba(15,23,42,.82);color:#fff;font-size:9px;font-weight:850;pointer-events:none}.mg-pvo-doc-preview-hitbox{position:absolute;z-index:2;inset:0;width:100%;height:100%;border:0;background:transparent;cursor:zoom-in}
        .mg-pvo-doc-preview-empty{display:grid;place-items:center;min-height:170px;padding:16px;text-align:center;color:#64748B;background:#F8FAFC;font-size:11px}.mg-pvo-doc-card-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border-top:1px solid #E2E8F0;background:#fff}.mg-pvo-doc-preview-action{border:0;background:transparent;color:#1B4FD8;padding:0;font:inherit;font-size:10px;font-weight:850;cursor:pointer}.mg-pvo-doc-card-actions small{color:#64748B;font-size:9px}
        .mg-pvo-doc-empty{padding:12px;border:1px dashed #CBD5E1;border-radius:10px;color:#64748B;background:#F8FAFC;text-align:center;font-size:11px}
        .mg-pvo-doc-modal[hidden]{display:none!important}.mg-pvo-doc-modal{position:fixed;z-index:11000;inset:0;display:grid;place-items:center;padding:12px;box-sizing:border-box}
        .mg-pvo-doc-modal,.mg-pvo-doc-modal *,.mg-pvo-doc-modal *::before,.mg-pvo-doc-modal *::after{box-sizing:border-box}
        .mg-pvo-doc-modal-backdrop{position:absolute;inset:0;background:rgba(15,23,42,.74);backdrop-filter:blur(3px)}
        .mg-pvo-doc-modal-panel{position:relative;z-index:1;width:min(1120px,calc(100% - 12px));height:min(860px,calc(100dvh - 24px));max-width:100%;max-height:calc(100dvh - 24px);min-width:0;display:flex;flex-direction:column;overflow:hidden;border:1px solid rgba(255,255,255,.2);border-radius:16px;background:#fff;box-shadow:0 28px 80px rgba(15,23,42,.38)}
        .mg-pvo-doc-modal-header{flex:0 0 auto;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:12px 14px;border-bottom:1px solid #E2E8F0}.mg-pvo-doc-modal-header>div{min-width:0}.mg-pvo-doc-modal-header small{display:block;color:#64748B;font-size:9px;font-weight:850;text-transform:uppercase}.mg-pvo-doc-modal-header h3{margin:2px 0 0;color:#1E293B;font-size:16px;overflow-wrap:anywhere}
        .mg-pvo-doc-modal-close{flex:0 0 auto;width:36px;height:36px;border:1px solid #CBD5E1;border-radius:9px;background:#fff;color:#334155;font-size:24px;line-height:1;cursor:pointer}.mg-pvo-doc-modal-close:hover,.mg-pvo-doc-modal-close:focus-visible{background:#EFF6FF;color:#0D2E6E;outline:0}
        .mg-pvo-doc-modal-body{flex:1 1 auto;min-width:0;min-height:0;padding:4px;background:#30343B;overflow:hidden}.mg-pvo-doc-modal-viewer{position:relative;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;background:#30343B}.mg-pvo-doc-modal-viewer iframe{display:block;width:100%;height:100%;min-width:0;max-width:100%;border:0;background:#30343B;pointer-events:auto;touch-action:pan-y pinch-zoom}
        .mg-pvo-doc-modal-page{position:absolute;right:8px;bottom:8px;border-radius:999px;padding:4px 8px;background:rgba(15,23,42,.82);color:#fff;font-size:9px;font-weight:850;pointer-events:none}
        .mg-pvo-doc-modal-empty{display:grid;place-items:center;width:100%;height:100%;padding:22px;color:#475569;background:#F8FAFC;text-align:center;font-size:12px}
        .mg-pvo-doc-modal-footer{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-top:1px solid #E2E8F0;background:#fff}.mg-pvo-doc-modal-footer span{min-width:0;color:#64748B;font-size:10px}.mg-pvo-doc-modal-open{display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:9px;background:#0D2E6E;color:#fff;padding:8px 12px;font-size:11px;font-weight:850;text-decoration:none;white-space:nowrap}.mg-pvo-doc-modal-open[hidden]{display:none}
        .mg-pvo-preview-open,.mg-pvo-preview-open body{overflow:hidden!important}
        @media(max-width:980px){.mg-pvo-documents-list{grid-template-columns:repeat(2,minmax(0,1fr))}.mg-pvo-doc-preview-window{max-height:300px}}
        @media(max-width:720px){.mg-pvo-table{min-width:650px}.mg-pvo-documents{padding:10px}.mg-pvo-documents-toolbar{align-items:stretch;flex-direction:column}.mg-pvo-record-picker{min-width:0;width:100%}.mg-pvo-record-picker select{max-width:none}.mg-pvo-documents-list{grid-template-columns:1fr}.mg-pvo-doc-card,.mg-pvo-doc-card-head,.mg-pvo-doc-card-actions{width:100%;max-width:100%;min-width:0}.mg-pvo-doc-preview-window{max-height:420px}.mg-pvo-doc-modal{padding:4px;place-items:stretch}.mg-pvo-doc-modal-panel{width:100%;height:calc(100dvh - 8px);max-width:100%;max-height:calc(100dvh - 8px);border-radius:10px}.mg-pvo-doc-modal-header{padding:9px 10px}.mg-pvo-doc-modal-header h3{font-size:14px}.mg-pvo-doc-modal-body{padding:0}.mg-pvo-doc-modal-footer{align-items:stretch;flex-direction:column;padding:8px 10px}.mg-pvo-doc-modal-open{width:100%;white-space:normal}}
        @media(max-width:420px){.mg-pvo-doc-preview-window{max-height:360px}.mg-pvo-doc-card-actions{align-items:flex-start;flex-direction:column}}

        .mg-chart-grid{display:grid;grid-template-columns:minmax(260px,.8fr) minmax(360px,1.2fr);gap:14px}.mg-chart-card{border:1px solid #E2E8F0;border-radius:12px;padding:14px;background:#fff}.mg-chart-card h4{margin:0 0 12px;color:#0D2E6E;font-size:13px}
        .mg-bar-row{display:grid;grid-template-columns:minmax(90px,160px) 1fr 48px;gap:10px;align-items:center;margin:9px 0}.mg-bar-label{font-size:11px;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mg-bar-track{height:16px;border-radius:999px;background:#E9EFF8;overflow:hidden}.mg-bar-fill{height:100%;border-radius:inherit;background:linear-gradient(90deg,#1B4FD8,#0D2E6E);min-width:0}.mg-bar-value{text-align:right;font-size:11px;font-weight:800;color:#0D2E6E}
        .mg-project-kpis{display:grid;gap:10px;margin-bottom:10px}.mg-project-kpis.cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.mg-project-kpis.cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.mg-project-kpis.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}.mg-project-kpi{min-height:104px;border:0;border-radius:15px;padding:13px 11px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:4px;color:#fff;box-shadow:0 9px 20px rgba(13,46,110,.14)}.mg-project-kpi-icon{font-size:22px;line-height:1}.mg-project-kpi span:not(.mg-project-kpi-icon){display:block;font-size:9px;text-transform:uppercase;font-weight:900;letter-spacing:.04em;color:rgba(255,255,255,.94)}.mg-project-kpi strong{display:block;color:#fff;font-size:28px;line-height:1}.mg-project-kpi small{font-size:9px;color:rgba(255,255,255,.76)}.mg-project-kpi-green{background:linear-gradient(135deg,#16A34A,#166534)}.mg-project-kpi-red{background:linear-gradient(135deg,#DC2626,#991B1B)}.mg-project-kpi-amber{background:linear-gradient(135deg,#D97706,#B45309)}.mg-project-kpi-blue{background:linear-gradient(135deg,#0891B2,#0E7490)}.mg-project-kpi-indigo{background:linear-gradient(135deg,#1B4FD8,#0D2E6E)}.mg-project-kpi-cyan{background:linear-gradient(135deg,#0284C7,#0369A1)}.mg-project-kpi-slate{background:linear-gradient(135deg,#64748B,#475569)}.mg-project-kpi-link{cursor:pointer;transition:transform .16s ease,box-shadow .16s ease}.mg-project-kpi-link:hover,.mg-project-kpi-link:focus-visible{transform:translateY(-2px);box-shadow:0 12px 28px rgba(15,23,42,.18);outline:2px solid rgba(27,79,216,.28);outline-offset:2px}.mg-project-debt-warning{margin:0 0 10px;padding:10px 12px;border:1px solid #F59E0B;border-radius:10px;background:#FFFBEB;color:#92400E;font-size:11px;font-weight:800}.mg-project-dashboard{padding:14px}.mg-project-rings{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:14px}.mg-project-ring-card{border:1px solid #E2E8F0;border-radius:12px;padding:14px;background:#fff;min-width:0}.mg-project-ring-card h4{margin:0 0 10px;color:#0D2E6E;font-size:13px}.mg-project-ring-layout{display:flex;align-items:center;gap:14px}.mg-project-ring{width:132px;height:132px;border-radius:50%;position:relative;flex:0 0 132px;background:#E2E8F0}.mg-project-ring:after{content:'';position:absolute;inset:25px;border-radius:50%;background:#fff}.mg-project-ring-center{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:1;font-size:18px;font-weight:900;color:#0D2E6E}.mg-project-ring-legend{display:grid;gap:6px;min-width:0}.mg-project-ring-item{display:grid;grid-template-columns:10px minmax(0,1fr) auto;gap:7px;align-items:center;font-size:10px;color:#475569}.mg-project-ring-dot{width:10px;height:10px;border-radius:50%}.mg-project-ring-label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mg-project-ring-value{font-weight:800;color:#0D2E6E}.mg-project-equipment-empty{display:none}
        .mg-equipment-identity{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:12px;margin-bottom:14px;padding:14px 16px}.mg-equipment-identity h3{margin:0;color:#0D2E6E;font-size:20px}.mg-equipment-identity strong{display:block;margin-top:4px;color:#1E293B;font-size:13px}.mg-equipment-identity span{display:inline-flex;margin-top:7px;padding:4px 9px;border-radius:999px;background:#EAF1FF;color:#0D2E6E;font-size:10px;font-weight:800}
        .mg-progress-panel{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:12px;margin-bottom:14px;overflow:hidden}.mg-progress-panel-title{margin:0;padding:10px 14px;background:#EFF6FF;color:#0D2E6E;font-size:13px}.mg-progress-list{padding:12px 14px}.mg-progress-item{border-bottom:1px solid #E2E8F0;padding:10px 0}.mg-progress-item:last-child{border-bottom:0}.mg-progress-button{display:block;width:100%;border:0;background:transparent;padding:0;cursor:pointer;text-align:left;color:inherit}.mg-progress-button:focus-visible{outline:2px solid #1B4FD8;outline-offset:4px;border-radius:6px}.mg-progress-label-row{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:7px}.mg-progress-label{font-size:11px;font-weight:800;color:#334155}.mg-progress-percent{font-size:11px;font-weight:900;color:#0D2E6E}.mg-progress-track{height:7px;border-radius:999px;background:#E2E8F0;overflow:hidden}.mg-progress-fill{height:100%;border-radius:inherit;transition:width .25s ease}.mg-progress-fill.general{background:#1B4FD8}.mg-progress-fill.oc{background:#C83B3B}.mg-progress-fill.mo{background:#D7A514}.mg-progress-fill.aj{background:#238B45}.mg-progress-chevron{display:inline-block;margin-left:6px;font-size:10px;transition:transform .2s ease}.mg-progress-item.is-open .mg-progress-chevron{transform:rotate(180deg)}.mg-progress-detail{display:none;margin-top:11px;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;background:#F8FAFC}.mg-progress-item.is-open .mg-progress-detail{display:block}
        .mg-clickable-row{cursor:pointer}.mg-clickable-row:hover td{background:#EFF6FF}.mg-clickable-row:focus-visible{outline:2px solid #1B4FD8;outline-offset:-2px}.mg-project-equipment-table{min-width:1180px}.mg-project-ticket-table{min-width:2100px}.mg-ticket-group{cursor:pointer}.mg-ticket-group td{background:#EAF1FF!important;color:#0D2E6E!important;font-weight:900;border-top:2px solid #BFDBFE;padding:10px 12px!important}.mg-ticket-group:hover td{background:#DBEAFE!important}.mg-ticket-group:focus-visible{outline:2px solid #1B4FD8;outline-offset:-2px}.mg-ticket-group-header{display:flex;align-items:center;justify-content:space-between;gap:14px;min-width:520px}.mg-ticket-group-equipment{display:flex;align-items:flex-start;gap:8px;min-width:0}.mg-ticket-group-equipment>span:last-child{display:flex;flex-direction:column;min-width:0}.mg-ticket-group-equipment strong{font-size:12px;line-height:1.25;color:#0D2E6E}.mg-ticket-group-reference{display:block;margin-top:3px;color:#64748B;font-size:10px;font-weight:500;line-height:1.25;white-space:normal}.mg-ticket-group-count{flex:0 0 auto;color:#64748B;font-size:11px;font-weight:700}.mg-ticket-group-chevron{display:inline-block;margin-top:1px;color:#1B4FD8;font-size:12px;transition:transform .2s ease}.mg-ticket-group:not(.is-open) .mg-ticket-group-chevron{transform:rotate(-90deg)}.mg-ticket-group-row[hidden]{display:none}.mg-section-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#EFF6FF;padding-right:14px}.mg-section-toolbar h3{flex:1}.mg-section-toolbar label{display:flex;align-items:center;gap:7px;color:#0D2E6E;font-size:11px;font-weight:800}.mg-section-toolbar select{border:1px solid #BFDBFE;border-radius:8px;background:#fff;padding:6px 28px 6px 9px;color:#0D2E6E;font-weight:700}.mg-section-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.mg-project-button{border:1px solid #1B4FD8;border-radius:8px;background:#fff;color:#1B4FD8;padding:7px 11px;font-size:11px;font-weight:800;cursor:pointer}.mg-project-button:hover{background:#EFF6FF}.mg-pdf-button{border:0;border-radius:8px;background:#B91C1C;color:#fff;padding:7px 11px;font-size:11px;font-weight:800;cursor:pointer}.mg-pdf-button:hover{background:#991B1B}.mg-pdf-button:disabled{opacity:.6;cursor:not-allowed}
        .mg-equipment-dashboard{padding:14px}.mg-equipment-kpis{display:grid;gap:10px;margin-bottom:10px}.mg-equipment-kpis.cols-5{grid-template-columns:repeat(5,minmax(0,1fr))}.mg-equipment-kpis.cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}.mg-equipment-kpis.cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.mg-equipment-ring-wrap{display:grid;grid-template-columns:minmax(0,1fr);margin-top:14px}.mg-equipment-ring-card{border:1px solid #E2E8F0;border-radius:12px;padding:14px;background:#fff;min-width:0}.mg-equipment-ring-card h4{margin:0 0 10px;color:#0D2E6E;font-size:13px}.mg-equipment-ring-layout{display:flex;align-items:center;justify-content:center;gap:22px;flex-wrap:wrap}.mg-equipment-ring{width:150px;height:150px;border-radius:50%;position:relative;flex:0 0 150px;background:#E2E8F0}.mg-equipment-ring:after{content:'';position:absolute;inset:28px;border-radius:50%;background:#fff}.mg-equipment-ring-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:1;color:#0D2E6E}.mg-equipment-ring-center strong{font-size:22px;line-height:1}.mg-equipment-ring-center span{margin-top:3px;font-size:9px;font-weight:800;text-transform:uppercase;color:#64748B}.mg-equipment-ring-legend{display:grid;gap:8px;min-width:min(260px,100%)}.mg-equipment-ring-item{display:grid;grid-template-columns:11px minmax(0,1fr) auto;gap:8px;align-items:center;font-size:11px;color:#475569}.mg-equipment-ring-dot{width:11px;height:11px;border-radius:50%}.mg-equipment-ring-value{font-weight:900;color:#0D2E6E}.mg-equipment-charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:14px}.mg-line-chart{border:1px solid #E2E8F0;border-radius:11px;padding:12px;background:#fff}.mg-line-chart h4{margin:0;color:#0D2E6E;font-size:12px}.mg-line-chart p{margin:3px 0 10px;color:#64748B;font-size:10px}.mg-line-chart svg{display:block;width:100%;height:auto}.mg-line-chart .grid{stroke:#E2E8F0;stroke-width:1}.mg-line-chart .axis-label{fill:#64748B;font-size:8px}.mg-line-chart .line{fill:none;stroke:#1B4FD8;stroke-width:2.5}.mg-line-chart .point{fill:#fff;stroke:#1B4FD8;stroke-width:2}.mg-service-panel-toggle{width:100%;border:0;background:#EFF6FF;color:#0D2E6E;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;font-weight:800;cursor:pointer}.mg-service-months{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:12px}.mg-service-month{border:1px solid #FED7AA;border-radius:10px;background:#FFF7ED;padding:10px;text-align:center;min-height:66px}.mg-service-month.confirmed{border-color:#86EFAC;background:#F0FDF4}.mg-service-month button{border:0;background:transparent;width:100%;cursor:pointer;color:inherit}.mg-service-month button:disabled{cursor:default}.mg-service-month strong{display:block;color:#0D2E6E;font-size:10px}.mg-service-month span{display:block;margin-top:4px;color:#D97706;font-size:9px}.mg-service-month.confirmed span{color:#15803D}.mg-equipment-ticket-table{min-width:2100px}.mg-equipment-ticket-row[hidden]{display:none}.mg-mobile-fold-title{display:none}
        .mg-compact-table{width:100%;border-collapse:collapse}.mg-compact-table th{background:#0D2E6E;color:#fff;text-align:left;font-size:10px;padding:8px;white-space:nowrap}.mg-compact-table td{font-size:11px;color:#334155;padding:9px 8px;border-bottom:1px solid #E2E8F0;vertical-align:top}.mg-compact-table tr:last-child td{border-bottom:0}.mg-compact-table-wrap{overflow:auto}.mg-section-hidden{display:none!important}
        .mg-project-overview{display:grid;grid-template-columns:minmax(250px,36%) 1fr;gap:14px;margin-bottom:14px}.mg-project-overview.no-photo{grid-template-columns:1fr}.mg-project-cover{display:block;width:100%;height:260px;border:0;border-radius:12px;overflow:hidden;padding:0;background:#E2E8F0;cursor:pointer;box-shadow:0 6px 18px rgba(15,23,42,.08)}.mg-project-cover img{display:block;width:100%;height:100%;object-fit:cover;object-position:center}.mg-project-cover-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;border:2px dashed #93C5FD;background:#EFF6FF;color:#0D2E6E;font-weight:900}.mg-project-cover-empty strong{font-size:28px;line-height:1}.mg-project-cover-empty span{font-size:12px}.mg-project-overview .mg-detail-section{margin-bottom:0}
        .mg-cor-indicator-wrap{padding:10px 14px 0}.mg-cor-debt-status{display:inline-flex;align-items:center;gap:8px;border:1px solid currentColor;border-radius:999px;padding:7px 11px;background:#F8FAFC;color:#475569;font:inherit;font-size:12px;font-weight:850;max-width:100%;text-align:left}.mg-cor-debt-status.is-green{color:#166534;background:#F0FDF4}.mg-cor-debt-status.is-yellow{color:#854D0E;background:#FEFCE8}.mg-cor-debt-status.is-red{color:#991B1B;background:#FEF2F2}.mg-cor-debt-dot{width:10px;height:10px;border-radius:50%;background:currentColor;flex:0 0 10px}.mg-cor-debt-status.is-yellow .mg-cor-debt-dot{background:#CA8A04}button.mg-cor-debt-status{cursor:pointer}button.mg-cor-debt-status:focus-visible{outline:2px solid #1B4FD8;outline-offset:3px}.mg-cor-cobranza-content{display:grid;gap:10px;padding:12px;min-width:0}.mg-cor-cobranza-content>p{margin:0;font-size:11px;color:#475569}.mg-cor-cobranza-content>h4{margin:2px 0;color:#0D2E6E;font-size:12px}.mg-cor-cobranza-content>.mg-project-button{justify-self:start}.mg-cor-money{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.mg-cor-logistica{min-width:0}.mg-cor-logistica-title{margin:0 0 9px;color:#0D2E6E;font-size:14px;font-weight:850}
        .mg-stage-bars{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:12px;padding:14px;margin-bottom:14px}.mg-stage-row{margin:11px 0}.mg-stage-row:first-child{margin-top:0}.mg-stage-row:last-child{margin-bottom:0}.mg-stage-meta{display:flex;justify-content:space-between;gap:12px;margin-bottom:7px;font-size:11px;font-weight:800;color:#334155}.mg-stage-track{height:9px;border-radius:999px;background:#E2E8F0;overflow:hidden}.mg-stage-fill{height:100%;border-radius:inherit}.mg-stage-fill.general{background:#1B4FD8}.mg-stage-fill.oc{background:#C83B3B}.mg-stage-fill.mo{background:#D7A514}.mg-stage-fill.aj{background:#238B45}
        .mg-installation-status{display:inline-flex;align-items:center;justify-content:center;min-height:23px;padding:3px 9px;border-radius:999px;background:var(--mg-installation-color,#E2E8F0);color:var(--mg-installation-text,#0F172A);font-size:11px;font-weight:900;line-height:1.2;white-space:nowrap}
        .mg-equipment-identity .mg-installation-status{background:var(--mg-installation-color,#E2E8F0);color:var(--mg-installation-text,#0F172A);font-size:11px}
        .mg-photo-lightbox{position:fixed;inset:0;z-index:10050;background:rgba(2,6,23,.92);display:grid;place-items:center;padding:28px}.mg-photo-lightbox[hidden]{display:none}.mg-photo-lightbox figure{margin:0;max-width:min(1120px,88vw);text-align:center}.mg-photo-lightbox img{display:block;max-width:100%;max-height:76vh;margin:auto;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.45)}.mg-photo-lightbox figcaption{color:#fff;margin-top:10px;font-size:12px}.mg-photo-close,.mg-photo-nav{position:absolute;border:0;background:rgba(255,255,255,.14);color:#fff;cursor:pointer}.mg-photo-close{top:18px;right:22px;width:44px;height:44px;border-radius:50%;font-size:30px}.mg-photo-nav{top:50%;transform:translateY(-50%);width:50px;height:70px;border-radius:12px;font-size:46px}.mg-photo-nav.prev{left:18px}.mg-photo-nav.next{right:18px}.mg-photo-actions{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;margin-top:14px}.mg-photo-current,.mg-photo-principal,.mg-photo-add,.mg-photo-delete,.mg-photo-project{border:1px solid rgba(255,255,255,.45);border-radius:10px;background:#0D2E6E;color:#fff;padding:10px 15px;font-weight:800}.mg-photo-current{background:#475569;cursor:default}.mg-photo-principal,.mg-photo-add,.mg-photo-delete,.mg-photo-project{cursor:pointer}.mg-photo-add{background:#166534}.mg-photo-delete{background:#B91C1C}.mg-photo-project{background:#1B4FD8}.mg-photo-principal:disabled,.mg-photo-add:disabled,.mg-photo-delete:disabled,.mg-photo-project:disabled{background:#475569;cursor:default;opacity:.9}
        .mg-ticket-layout{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:14px;height:calc(100vh - 205px);min-height:560px}.mg-ticket-main{min-width:0;overflow-y:auto;padding-right:3px}.mg-ticket-side{min-width:0;display:grid;grid-template-rows:minmax(0,1fr) auto;gap:12px;overflow:hidden}.mg-ticket-chat,.mg-ticket-validation{background:#fff;border:1px solid rgba(13,46,110,.18);border-radius:14px;overflow:hidden}.mg-ticket-panel-title{margin:0;padding:10px 13px;background:#EFF6FF;color:#0D2E6E;font-size:12px;font-weight:900}.mg-ticket-chat{display:flex;flex-direction:column;min-height:0}.mg-ticket-chat-list{flex:1;min-height:0;overflow-y:auto;padding:10px;background:#F8FAFC}.mg-ticket-message{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:9px 10px;margin-bottom:8px;box-shadow:0 2px 7px rgba(15,23,42,.04)}.mg-ticket-message.mine{border-color:#93C5FD;background:#EFF6FF}.mg-ticket-message-meta{display:flex;justify-content:space-between;gap:8px;color:#64748B;font-size:9px;font-weight:800;margin-bottom:4px}.mg-ticket-message-text{white-space:pre-wrap;color:#1E293B;font-size:12px;line-height:1.42}.mg-ticket-chat-form{display:flex;gap:7px;padding:9px;border-top:1px solid #E2E8F0;background:#fff}.mg-ticket-chat-form textarea{flex:1;min-width:0;min-height:44px;max-height:100px;resize:vertical;border:1px solid #CBD5E1;border-radius:10px;padding:9px;font:inherit;font-size:12px}.mg-ticket-chat-form button,.mg-ticket-validation button{border:0;border-radius:10px;background:#1B4FD8;color:#fff;font-weight:900;cursor:pointer;padding:0 13px}.mg-ticket-chat-form button:disabled,.mg-ticket-validation button:disabled{opacity:.55;cursor:wait}.mg-ticket-validation-body{padding:11px}.mg-ticket-validation-status{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid #E2E8F0;border-radius:10px;padding:9px 10px;margin-bottom:9px}.mg-ticket-validation-status strong{font-size:12px;color:#0D2E6E}.mg-ticket-validation-status span{font-size:10px;font-weight:900;border-radius:999px;padding:4px 8px;background:#F1F5F9;color:#475569}.mg-ticket-validation label{display:block;font-size:9px;text-transform:uppercase;font-weight:900;color:#64748B;margin:8px 0 4px}.mg-ticket-validation select,.mg-ticket-validation textarea{width:100%;border:1px solid #CBD5E1;border-radius:10px;padding:8px 9px;font:inherit;font-size:11px;background:#fff}.mg-ticket-validation textarea{min-height:64px;resize:vertical}.mg-ticket-validation-actions{display:flex;justify-content:flex-end;margin-top:9px}.mg-ticket-validation-actions button{height:36px}.mg-ticket-validation-meta{margin-top:8px;color:#64748B;font-size:9px;line-height:1.45}.mg-ticket-empty{padding:16px;text-align:center;color:#64748B;font-size:11px}
        @media(max-width:1100px){.mg-ticket-layout{grid-template-columns:minmax(0,1fr) 290px}}
        @media(max-width:900px){.mg-ticket-layout{grid-template-columns:1fr;height:auto}.mg-ticket-main{overflow:visible}.mg-ticket-side{grid-template-rows:360px auto;overflow:visible}}
        @media(max-width:900px){.mg-project-overview{grid-template-columns:1fr}.mg-project-cover{height:210px}.mg-chart-grid{grid-template-columns:1fr}.mg-project-kpis.cols-3,.mg-project-kpis.cols-4{grid-template-columns:repeat(2,minmax(0,1fr))}.mg-project-rings{grid-template-columns:1fr}.mg-equipment-kpis.cols-5,.mg-equipment-kpis.cols-4{grid-template-columns:repeat(2,minmax(0,1fr))}.mg-equipment-kpis.cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.mg-equipment-charts{grid-template-columns:1fr}.mg-service-months{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:760px){.mg-ticket-side{grid-template-rows:330px auto}.mg-ticket-layout{min-height:0}.mg-detail-view{padding:0}.mg-detail-head{border-radius:0;padding:12px;align-items:flex-start}.mg-detail-head h2{font-size:16px}.mg-detail-body{padding:10px}.mg-detail-grid{grid-template-columns:1fr}.mg-table{min-width:680px}.mg-equipment-kpis.cols-5,.mg-equipment-kpis.cols-4,.mg-equipment-kpis.cols-2{grid-template-columns:1fr}.mg-service-months{grid-template-columns:repeat(2,minmax(0,1fr))}}
      `;
      document.head.appendChild(css);
    }
    if(!view.querySelector('.mg-detail-page')){
      view.innerHTML = '<div class="mg-detail-page"><div class="mg-detail-head"><div class="mg-detail-head-copy"><h2 id="mg-detail-title">Detalle</h2><p id="mg-detail-sub">BLT NOW</p></div></div><div class="mg-detail-body" id="mg-detail-body"></div></div>';
    }
    if(!document.getElementById('mg-photo-lightbox')){
      const lightbox=document.createElement('div');
      lightbox.id='mg-photo-lightbox';
      lightbox.className='mg-photo-lightbox';
      lightbox.hidden=true;
      lightbox.innerHTML='<button type="button" class="mg-photo-close" aria-label="Cerrar">×</button><button type="button" class="mg-photo-nav prev" aria-label="Anterior">‹</button><figure><img alt="Fotografía del proyecto"><figcaption></figcaption><div class="mg-photo-actions"><span class="mg-photo-current">Foto Principal Actual</span><button type="button" class="mg-photo-principal">Seleccionar Foto Principal</button><button type="button" class="mg-photo-add">Agregar Foto</button><button type="button" class="mg-photo-delete">Eliminar Foto</button><button type="button" class="mg-photo-project" id="mg-photo-project">Ir a Proyecto</button></div><input type="file" class="mg-photo-input" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" hidden></figure><button type="button" class="mg-photo-nav next" aria-label="Siguiente">›</button>';
      document.body.appendChild(lightbox);
      lightbox.querySelector('.mg-photo-close').addEventListener('click',closeProjectPhotoLightbox);
      lightbox.querySelector('.mg-photo-add').addEventListener('click',()=>openProjectPhotoUploader());
      lightbox.querySelector('.mg-photo-input').addEventListener('change',handleProjectPhotoSelected);
      lightbox.querySelector('.mg-photo-nav.prev').addEventListener('click',()=>moveProjectPhoto(-1));
      lightbox.querySelector('.mg-photo-nav.next').addEventListener('click',()=>moveProjectPhoto(1));
      lightbox.querySelector('.mg-photo-principal').addEventListener('click',selectProjectPrincipalPhoto);
      lightbox.querySelector('.mg-photo-delete').addEventListener('click',deleteProjectPhoto);
      lightbox.querySelector('.mg-photo-project').addEventListener('click',goToPhotoProject);
      lightbox.addEventListener('click',e=>{if(e.target===lightbox)closeProjectPhotoLightbox();});
    }
    return view;
  }
  function show(title, sub, html){
    ensure();
    const titleEl=document.getElementById('mg-detail-title');
    const subEl=document.getElementById('mg-detail-sub');
    const body=document.getElementById('mg-detail-body');
    if(titleEl) titleEl.textContent=title||'Detalle';
    if(subEl) subEl.textContent=sub||'BLT NOW';
    if(body) body.innerHTML=html||'';
  }
  function stopTicketChatRefresh(){
    if(ticketChatRefreshTimer) window.clearTimeout(ticketChatRefreshTimer);
    ticketChatRefreshTimer = null;
    ticketChatRefreshId = null;
    ticketChatRefreshBusy = false;
    ticketChatRefreshDelay = TICKET_CHAT_REFRESH_ACTIVE_MS;
    ticketChatComments = [];
    ticketChatLastCommentId = 0;
  }
  function close(){
    stopTicketChatRefresh();
    if(window.ManttoRouter && window.ManttoRouter.back) window.ManttoRouter.back();
  }
  function render(payload){
    const type = payload && payload.type;
    const id = payload && payload.id;
    if(type !== 'ticket') stopTicketChatRefresh();
    if(type === 'proyecto') return openProyecto(id, payload || {});
    if(type === 'equipo') return openEquipo_gnral(id);
    if(type === 'ticket') return openTicket(id, payload && payload.knownTicket, payload || {});
    if(type === 'equipo-critico') return openEquipoCritico(id, payload && payload.options);
    show('Detalle', 'BLT NOW', '<div class="mg-empty">No se indicó un detalle válido.</div>');
  }
  // [Lumbre | 2026-10-29 | LUMBRE-MG | L01_XSS_DETALLE_TICKETS_V001]
  // Solo este contenedor opaco puede omitir el escape de grid(). Los datos
  // recibidos del backend continúan pasando siempre por esc().
  const DETAIL_SAFE_HTML=Symbol('DETAIL_SAFE_HTML');
  function safeDetailHtml(html){ return Object.freeze({[DETAIL_SAFE_HTML]:true,html:String(html||'')}); }
  function detailValueHtml(value){ return value&&value[DETAIL_SAFE_HTML]===true?value.html:esc(value); }
  function detailLink(kind,value,label){
    const attribute=kind==='proyecto'?'data-proyecto':kind==='equipo'?'data-equipo':'';
    if(!attribute)return String(label==null?'':label);
    return safeDetailHtml('<button type="button" class="mg-link" '+attribute+'="'+esc(value)+'">'+esc(label)+'</button>');
  }
  function grid(items){ return '<div class="mg-detail-grid">'+items.map(([k,v])=>'<div class="mg-field"><label>'+esc(k)+'</label><span>'+detailValueHtml(v)+'</span></div>').join('')+'</div>'; }

  function renderIdentifierVisual(codes, text, options){
    if(window.EstadosVisuales_gnral && window.EstadosVisuales_gnral.renderIdentifier){
      return window.EstadosVisuales_gnral.renderIdentifier(codes||[],text,options||{});
    }
    return esc(text);
  }
  function legendHostVisual(codes, excludeCodes){
    const list=(Array.isArray(codes)?codes:[]).filter(Boolean).join(',');
    const excluded=(Array.isArray(excludeCodes)?excludeCodes:[]).filter(Boolean).join(',');
    return '<div class="estado-leyenda-host-gnral" data-estados-leyenda="'+esc(list)+'"'+(excluded?' data-estados-excluir="'+esc(excluded)+'"':'')+'></div>';
  }
  function visualCodesTicket(ticket){
    return window.EstadosVisuales_gnral && window.EstadosVisuales_gnral.codesForTicket
      ? window.EstadosVisuales_gnral.codesForTicket(ticket||{}) : [];
  }
  function isCriticalEquipmentByTickets(code, tickets){
    const target=String(code||'').trim();
    if(!target) return false;
    if(window.EstadosVisuales_gnral && window.EstadosVisuales_gnral.isCriticoEquipo) return window.EstadosVisuales_gnral.isCriticoEquipo(target);
    const year=String(cdmxYear());
    return (tickets||[]).filter(t=>{
      const ticketCode=String(t.codigo_equipo||t.cod||t.equipo||'').trim();
      const date=String(t.fecha_reporte||t.fr||'').slice(0,10);
      const resp=String(t.responsabilidad||t.res||'').toUpperCase();
      return ticketCode===target && date.slice(0,4)===year && resp.includes('BLT');
    }).length>=3;
  }

  function ticketsTable(rows){
    if(!rows || !rows.length) return '<div class="mg-empty">Sin tickets relacionados</div>';
    return legendHostVisual(['CRITICO','ATRAPADO','FILTRACION','VOLTAJE','NO_FUNCIONANDO','FUERA_SLA'])+'<div class="mg-table-wrap"><table class="mg-table"><thead><tr><th>Ticket</th><th>Fecha</th><th>Estado</th><th>Proyecto</th><th>Equipo</th><th>Responsabilidad</th><th>Causa</th></tr></thead><tbody>' + rows.map(t=>{const ticketId=t.ticket||t.n||'';const ticketCodes=visualCodesTicket(t);return '<tr><td><button class="mg-link" data-ticket="'+esc(ticketId)+'">'+renderIdentifierVisual(ticketCodes,ticketId)+'</button></td><td>'+fmtDate(t.fecha_reporte || t.fr)+'</td><td>'+esc(t.estado_ticket || t.estado || t.et)+'</td><td><button class="mg-link" data-proyecto="'+esc(t.proyecto || t.pro || '')+'">'+esc(projectNameDisplay(t.proyecto || t.pro))+'</button></td><td><button class="mg-link" data-equipo="'+esc(t.codigo_equipo || t.cod || '')+'">'+esc(t.codigo_equipo || t.cod)+'</button></td><td>'+esc(t.responsabilidad || t.res)+'</td><td>'+esc(t.causa_falla || t.causa || t.caf)+'</td></tr>';}).join('') + '</tbody></table></div>';
  }
  function bindLinks(root){
    (root || document).querySelectorAll('[data-proyecto]').forEach(el=>el.addEventListener('click', ev=>{ ev.preventDefault(); ev.stopPropagation(); openProyecto(el.getAttribute('data-proyecto')); }));
    (root || document).querySelectorAll('[data-equipo]').forEach(el=>el.addEventListener('click', ev=>{ ev.preventDefault(); ev.stopPropagation(); openEquipo_gnral(el.getAttribute('data-equipo')); }));
    (root || document).querySelectorAll('[data-ticket]').forEach(el=>el.addEventListener('click', ev=>{ ev.preventDefault(); ev.stopPropagation(); openTicket(el.getAttribute('data-ticket')); }));
  }

  function toPct(value){
    const n=Number(String(value == null ? '' : value).replace('%','').trim());
    return Number.isFinite(n) ? Math.max(0,Math.min(100,n)) : 0;
  }
  // [Aster | 2026-10-05 | ASTER-MG | FIX DETALLE PROYECTO PORCENTAJES NORMALIZACION V001]
  // Los avances de Instalaciones pueden llegar como fraccion (0..1) o porcentaje (0..100).
  // Mantener separada esta conversion evita volver a multiplicar valores ya normalizados (ej. 1%).
  function normalizeProgressPct(value){
    const raw=String(value == null ? '' : value).trim();
    if(!raw) return 0;
    const hasPercent=raw.includes('%');
    const n=Number(raw.replace('%','').replace(',','.').trim());
    if(!Number.isFinite(n)) return 0;
    const pct=hasPercent ? n : (n >= 0 && n <= 1 ? n*100 : n);
    return Math.max(0,Math.min(100,pct));
  }
  function average(values){
    const nums=(values||[]).map(toPct);
    return nums.length ? Math.round(nums.reduce((sum,n)=>sum+n,0)/nums.length) : 0;
  }
  function averageProgress(values){
    const nums=(values||[]).map(normalizeProgressPct);
    return nums.length ? Math.round(nums.reduce((sum,n)=>sum+n,0)/nums.length) : 0;
  }
  function valueOf(row, keys){
    for(const key of keys){
      const value=row && row[key];
      if(value !== null && value !== undefined && String(value).trim() !== '') return value;
    }
    return '';
  }
  function installationStatusColor(code){
    const palette=window.ManttoInstalacionesEstatus;
    return palette&&typeof palette.color==='function'?palette.color(code):null;
  }
  function installationStatusTag(code){
    const label=String(code==null?'':code).trim()||'—';
    const color=installationStatusColor(label);
    if(!color)return esc(label);
    const palette=window.ManttoInstalacionesEstatus;
    return '<span class="mg-installation-status" style="--mg-installation-color:'+color+
      ';--mg-installation-text:'+palette.textColor(label)+'">'+esc(label)+'</span>';
  }
  function barsHtml(items){
    return (items||[]).map(item=>{
      const pct=toPct(item.value);
      const fill=/^#[0-9A-Fa-f]{6}$/.test(item.color||'')?';background:'+item.color:'';
      return '<div class="mg-bar-row"><div class="mg-bar-label" title="'+esc(item.label)+'">'+esc(item.label)+'</div><div class="mg-bar-track"><div class="mg-bar-fill" style="width:'+pct+'%'+fill+'"></div></div><div class="mg-bar-value">'+pct+'%</div></div>';
    }).join('') || '<div class="mg-empty">Sin avances disponibles.</div>';
  }
  function equipmentProgress(row){
    return averageProgress([valueOf(row,['avance_oc','OC']),valueOf(row,['avance_mo','MO']),valueOf(row,['avance_aj','AJ','avance_ajuste'])]);
  }
  function projectGeneral(coreRows, options){
    const first=coreRows[0]||{};
    return [['Proyecto',projectNameDisplay(valueOf(first,['proyecto'])||options.projectName||options.id)],['ID proyecto',valueOf(first,['id_proyecto'])||options.id],['Cliente',valueOf(first,['cliente'])||options.cliente],['Ciudad',valueOf(first,['ciudad'])],['Estado',valueOf(first,['estado'])],['Supervisor',valueOf(first,['supervisor_nombre','supervisor_fl','id_sup'])],['Asesor',valueOf(first,['asesor_nombre','vendedor','id_asesor'])],['ADMIN', valueOf(first,['rel_admin','rel_administrativo','administrativo_nombre','administrativo'])]];
  }
  async function optionalJson(path){try{return await fetchJson(path);}catch(e){return null;}}
  function normalizeProjectPhotoDomain(value){
    return String(value||'').trim().toUpperCase()===PROJECT_PHOTO_DOMAIN_UNI
      ? PROJECT_PHOTO_DOMAIN_UNI
      : PROJECT_PHOTO_DOMAIN_COR;
  }
  function projectPhotoEndpoints(projectId,domain){
    const id=encodeURIComponent(String(projectId||'').trim());
    if(normalizeProjectPhotoDomain(domain)===PROJECT_PHOTO_DOMAIN_UNI){
      return {
        upload:'/api/portafolio/proyectos/'+id+'/fotografias',
        remove:'/api/portafolio/proyectos/'+id+'/fotografias/',
        principal:'/api/portafolio/proyectos/'+id+'/fotografias/principal'
      };
    }
    return {
      upload:'/api/ins-fl/proyectos/fotografias/'+id,
      remove:'/api/ins-fl/proyectos/fotografias/'+id+'/',
      principal:'/api/ins-fl/proyectos/fotografias/'+id+'/principal'
    };
  }
  function projectPhotos(row,options){
    const cfg=options||{};
    const hasUnitedFields=Boolean(row&&['foto_1','foto_2','foto_3','foto_4','foto_5','foto_6','foto_7'].some(field=>Object.prototype.hasOwnProperty.call(row,field)));
    const domain=normalizeProjectPhotoDomain(cfg.photoDomain||(hasUnitedFields?PROJECT_PHOTO_DOMAIN_UNI:PROJECT_PHOTO_DOMAIN_COR));
    const fields=domain===PROJECT_PHOTO_DOMAIN_UNI
      ? [['foto_1','foto_1'],['foto_2','foto_2'],['foto_3','foto_3'],['foto_4','foto_4'],['foto_5','foto_5'],['foto_6','foto_6'],['foto_7','foto_7']]
      : [['foto_blt_1','FOTO BLT'],['foto_blt_2','FOTO BLT 2'],['foto_blt_3','FOTO BLT 3'],['foto_blt_4','FOTO BLT 4'],['foto_blt_5','FOTO BLT 5'],['foto_blt_6','FOTO BLT 6'],['foto_blt_7','FOTO BLT 7']];
    return fields.map(([campo,alias],index)=>({campo,url:String((row&&(row[alias]||row[campo]))||'').trim(),label:'Foto '+(index+1),origen:domain,manageable:true})).filter(item=>/^https?:\/\//i.test(item.url));
  }
  function projectPrincipalUrl(row, photos){
    const direct=String(row&&row.foto_portada||'').trim();
    if(/^https?:\/\//i.test(direct)) return direct;
    const selected=String(row&&row.foto_principal||'').trim();
    const match=(photos||[]).find(item=>item.campo===selected);
    return match?match.url:((photos&&photos[0]&&photos[0].url)||'');
  }
  function projectPhotoCoverHtml(principalUrl){
    return principalUrl
      ? '<button type="button" class="mg-project-cover" data-project-photo-open aria-label="Abrir fotografías del proyecto"><img id="mg-project-cover-image" src="'+esc(principalUrl)+'" alt="Foto principal del proyecto"></button>'
      : (canManageProjectPhotos()?'<button type="button" class="mg-project-cover mg-project-cover-empty" data-project-photo-add aria-label="Agregar fotografía al proyecto"><strong>+</strong><span>Agregar foto</span></button>':'');
  }
  function currentProjectPhotoOptions(){
    return {
      showProjectLink:projectPhotoState.showProjectLink,
      projectOptions:projectPhotoState.projectOptions?Object.assign({},projectPhotoState.projectOptions):null,
      onPhotoChange:projectPhotoState.onPhotoChange,
      allowAdd:projectPhotoState.allowAdd,
      allowSetPrincipal:projectPhotoState.allowSetPrincipal,
      managedPhotoLimit:projectPhotoState.managedPhotoLimit,
      photoDomain:projectPhotoState.photoDomain
    };
  }
  function openProjectPhotoLightbox(projectId, projectName, photos, principalUrl, options){
    if(!photos||!photos.length)return;
    ensure();
    const cfg=options||{};
    projectPhotoState.photos=photos.slice();
    projectPhotoState.index=Math.max(0,photos.findIndex(item=>item.url===principalUrl));
    projectPhotoState.projectId=String(projectId||'');
    projectPhotoState.projectName=String(projectName||'');
    projectPhotoState.principalUrl=String(principalUrl||'');
    projectPhotoState.showProjectLink=Boolean(cfg.showProjectLink);
    projectPhotoState.projectOptions=cfg.projectOptions?Object.assign({},cfg.projectOptions):null;
    projectPhotoState.onPhotoChange=typeof cfg.onPhotoChange==='function'?cfg.onPhotoChange:null;
    projectPhotoState.allowAdd=cfg.allowAdd!==false;
    projectPhotoState.allowSetPrincipal=cfg.allowSetPrincipal!==false;
    projectPhotoState.managedPhotoLimit=Math.max(1,Number(cfg.managedPhotoLimit)||7);
    projectPhotoState.photoDomain=normalizeProjectPhotoDomain(cfg.photoDomain);
    renderProjectPhotoLightbox();
    document.getElementById('mg-photo-lightbox').hidden=false;
  }
  function renderProjectPhotoLightbox(){
    const lightbox=document.getElementById('mg-photo-lightbox');
    const item=projectPhotoState.photos[projectPhotoState.index];
    if(!lightbox||!item)return;
    lightbox.querySelector('img').src=item.url;
    lightbox.querySelector('figcaption').textContent=(projectPhotoState.projectName||'Proyecto')+' · '+item.label+' ('+(projectPhotoState.index+1)+'/'+projectPhotoState.photos.length+')';
    const nav=projectPhotoState.photos.length>1;
    lightbox.querySelector('.mg-photo-nav.prev').style.display=nav?'block':'none';
    lightbox.querySelector('.mg-photo-nav.next').style.display=nav?'block':'none';
    const principalIndex=projectPhotoState.photos.findIndex(photo=>photo.url===projectPhotoState.principalUrl);
    const current=lightbox.querySelector('.mg-photo-current');
    if(current)current.textContent='Foto Principal Actual'+(principalIndex>=0?' · '+projectPhotoState.photos[principalIndex].label:' · Sin definir');
    const btn=lightbox.querySelector('.mg-photo-principal');
    const allowed=canManageProjectPhotos()&&projectPhotoState.allowSetPrincipal&&item.manageable!==false;
    btn.style.display=allowed?'inline-block':'none';
    btn.disabled=item.url===projectPhotoState.principalUrl;
    btn.textContent='Seleccionar Foto Principal';
    btn.title=!allowed?PROJECT_PHOTO_MANAGER_TITLE:(item.url===projectPhotoState.principalUrl?'La fotografía mostrada ya es la principal':'Seleccionar esta fotografía como principal');
    const addBtn=lightbox.querySelector('.mg-photo-add');
    const canManage=canManageProjectPhotos();
    const managedCount=projectPhotoState.photos.filter(photo=>photo.manageable!==false).length;
    const canAdd=canManage&&projectPhotoState.allowAdd&&managedCount<projectPhotoState.managedPhotoLimit;
    addBtn.style.display=canManage&&projectPhotoState.allowAdd?'inline-block':'none';
    addBtn.disabled=!canAdd||projectPhotoState.uploading;
    addBtn.textContent=projectPhotoState.uploading?'Subiendo...':'Agregar Foto';
    addBtn.title=!canManage?PROJECT_PHOTO_MANAGER_TITLE:(!projectPhotoState.allowAdd?'Este origen conserva su administración de fotografías':(managedCount>=projectPhotoState.managedPhotoLimit?'El proyecto ya tiene el máximo de 7 fotografías':'Agregar una fotografía al proyecto'));
    const deleteBtn=lightbox.querySelector('.mg-photo-delete');
    const canDelete=canManage&&item.manageable!==false;
    deleteBtn.style.display=canDelete?'inline-block':'none';
    deleteBtn.disabled=!canDelete||projectPhotoState.deleting||projectPhotoState.uploading;
    deleteBtn.textContent=projectPhotoState.deleting?'Eliminando...':'Eliminar Foto';
    deleteBtn.title=!canManage?PROJECT_PHOTO_MANAGER_TITLE:'Eliminar esta fotografía del proyecto';
    const projectBtn=lightbox.querySelector('.mg-photo-project');
    if(projectBtn){
      projectBtn.style.display=projectPhotoState.showProjectLink?'inline-block':'none';
      projectBtn.disabled=!projectPhotoState.showProjectLink;
    }
  }
  function setProjectPhotoContext(projectId,projectName,photos,principalUrl,options){
    const cfg=options||{};
    projectPhotoState.photos=Array.isArray(photos)?photos.slice():[];
    projectPhotoState.index=Math.max(0,projectPhotoState.photos.findIndex(item=>item.url===principalUrl));
    projectPhotoState.projectId=String(projectId||'');
    projectPhotoState.projectName=String(projectName||'');
    projectPhotoState.principalUrl=String(principalUrl||'');
    projectPhotoState.showProjectLink=Boolean(cfg.showProjectLink);
    projectPhotoState.projectOptions=cfg.projectOptions?Object.assign({},cfg.projectOptions):null;
    projectPhotoState.onPhotoChange=typeof cfg.onPhotoChange==='function'?cfg.onPhotoChange:null;
    projectPhotoState.allowAdd=cfg.allowAdd!==false;
    projectPhotoState.allowSetPrincipal=cfg.allowSetPrincipal!==false;
    projectPhotoState.managedPhotoLimit=Math.max(1,Number(cfg.managedPhotoLimit)||7);
    projectPhotoState.photoDomain=normalizeProjectPhotoDomain(cfg.photoDomain);
  }
  function bindProjectPhotoCover(root,config){
    if(!root)return;
    const cfg=config||{};
    setProjectPhotoContext(cfg.projectId,cfg.projectName,cfg.photos,cfg.principalUrl,cfg);
    const photoButton=root.querySelector('[data-project-photo-open]');
    if(photoButton)photoButton.addEventListener('click',()=>openProjectPhotoLightbox(projectPhotoState.projectId,projectPhotoState.projectName,projectPhotoState.photos,projectPhotoState.principalUrl,currentProjectPhotoOptions()));
    const addPhotoButton=root.querySelector('[data-project-photo-add]');
    if(addPhotoButton)addPhotoButton.addEventListener('click',()=>openProjectPhotoUploader(projectPhotoState.projectId,projectPhotoState.projectName,projectPhotoState.photos,projectPhotoState.principalUrl,currentProjectPhotoOptions()));
  }
  function notifyProjectPhotoChange(change){
    if(typeof projectPhotoState.onPhotoChange!=='function')return;
    try{projectPhotoState.onPhotoChange(Object.assign({projectId:projectPhotoState.projectId,principalUrl:projectPhotoState.principalUrl,photos:projectPhotoState.photos.slice()},change||{}));}catch(error){console.warn('[ManttoDetails] No fue posible sincronizar el cambio de fotografías con la vista origen.',error);}
  }
  function openProjectPhotoUploader(projectId,projectName,photos,principalUrl,options){
    if(!canManageProjectPhotos()||!projectPhotoState.allowAdd)return;
    if(projectId!==undefined)setProjectPhotoContext(projectId,projectName,photos,principalUrl,options);
    if(!projectPhotoState.projectId||projectPhotoState.photos.filter(photo=>photo.manageable!==false).length>=projectPhotoState.managedPhotoLimit)return;
    ensure();
    const input=document.querySelector('#mg-photo-lightbox .mg-photo-input');
    if(input){input.value='';input.click();}
  }
  async function handleProjectPhotoSelected(event){
    const input=event&&event.target;const file=input&&input.files&&input.files[0];
    if(!file||projectPhotoState.uploading||!projectPhotoState.projectId)return;
    if(!projectPhotoState.allowAdd||projectPhotoState.photos.filter(photo=>photo.manageable!==false).length>=projectPhotoState.managedPhotoLimit){window.alert('El proyecto ya tiene el máximo de 7 fotografías.');input.value='';return;}
    projectPhotoState.uploading=true;
    if(projectPhotoState.photos.length)renderProjectPhotoLightbox();
    try{
      const form=new FormData();form.append('foto',file,file.name);
      const endpoints=projectPhotoEndpoints(projectPhotoState.projectId,projectPhotoState.photoDomain);
      const response=await postFormData(endpoints.upload,form);
      const data=response&&response.data?response.data:{};
      const match=String(data.campo||'').match(/(\d+)$/);
      const slotNumber=Number((match&&match[1])||projectPhotoState.photos.length+1);
      const item={campo:data.campo,url:String(data.url||''),label:'Foto '+slotNumber,origen:projectPhotoState.photoDomain,manageable:true};
      if(!item.campo||!/^https?:\/\//i.test(item.url))throw new Error('El backend no devolvió la fotografía guardada.');
      projectPhotoState.photos.push(item);
      projectPhotoState.index=projectPhotoState.photos.length-1;
      if(!projectPhotoState.principalUrl||data.foto_principal===data.campo)projectPhotoState.principalUrl=item.url;
      if(!projectPhotoState.showProjectLink){
        const emptyCover=document.querySelector('[data-project-photo-add]');
        if(emptyCover){
          emptyCover.classList.remove('mg-project-cover-empty');
          emptyCover.removeAttribute('data-project-photo-add');
          emptyCover.setAttribute('data-project-photo-open','');
          emptyCover.innerHTML='<img id="mg-project-cover-image" src="'+esc(projectPhotoState.principalUrl||item.url)+'" alt="Foto principal del proyecto">';
          emptyCover.addEventListener('click',()=>openProjectPhotoLightbox(projectPhotoState.projectId,projectPhotoState.projectName,projectPhotoState.photos,projectPhotoState.principalUrl,currentProjectPhotoOptions()));
        }
        const hero=document.getElementById('mg-project-cover-image');if(hero&&projectPhotoState.principalUrl)hero.src=projectPhotoState.principalUrl;
      }
      notifyProjectPhotoChange({type:'added',item});
      ensure();document.getElementById('mg-photo-lightbox').hidden=false;renderProjectPhotoLightbox();
    }catch(error){window.alert(error.message||'No fue posible agregar la fotografía.');}
    finally{projectPhotoState.uploading=false;if(input)input.value='';if(projectPhotoState.photos.length)renderProjectPhotoLightbox();}
  }
  function moveProjectPhoto(delta){
    const total=projectPhotoState.photos.length;if(!total)return;
    projectPhotoState.index=(projectPhotoState.index+delta+total)%total;renderProjectPhotoLightbox();
  }
  function closeProjectPhotoLightbox(){const el=document.getElementById('mg-photo-lightbox');if(el)el.hidden=true;}
  async function deleteProjectPhoto(){
    if(!canManageProjectPhotos()||projectPhotoState.deleting||projectPhotoState.uploading)return;
    const item=projectPhotoState.photos[projectPhotoState.index];
    if(!item||!item.campo||item.manageable===false||!projectPhotoState.projectId)return;
    if(!window.confirm('¿Eliminar esta fotografía del proyecto? Esta acción no se puede deshacer.'))return;
    projectPhotoState.deleting=true;renderProjectPhotoLightbox();
    try{
      const endpoints=projectPhotoEndpoints(projectPhotoState.projectId,projectPhotoState.photoDomain);
      const response=await deleteJson(endpoints.remove+encodeURIComponent(item.campo));
      const data=response&&response.data?response.data:{};
      projectPhotoState.photos.splice(projectPhotoState.index,1);
      const principalItem=projectPhotoState.photos.find(photo=>photo.campo===String(data.foto_principal||''));
      projectPhotoState.principalUrl=principalItem?principalItem.url:'';
      projectPhotoState.index=Math.max(0,Math.min(projectPhotoState.index,projectPhotoState.photos.length-1));

      if(!projectPhotoState.showProjectLink){
        const cover=document.querySelector('[data-project-photo-open],[data-project-photo-add]');
        if(cover&&projectPhotoState.photos.length){
          cover.classList.remove('mg-project-cover-empty');
          cover.removeAttribute('data-project-photo-add');
          cover.setAttribute('data-project-photo-open','');
          cover.innerHTML='<img id="mg-project-cover-image" src="'+esc(projectPhotoState.principalUrl)+'" alt="Foto principal del proyecto">';
        }else if(cover){
          cover.classList.add('mg-project-cover-empty');
          cover.removeAttribute('data-project-photo-open');
          cover.setAttribute('data-project-photo-add','');
          cover.innerHTML='<strong>+</strong><span>Agregar foto</span>';
          cover.addEventListener('click',()=>openProjectPhotoUploader());
        }
      }

      notifyProjectPhotoChange({type:'deleted',item,principalField:String(data.foto_principal||'')});
      if(!projectPhotoState.photos.length)closeProjectPhotoLightbox();
      else renderProjectPhotoLightbox();
    }catch(error){window.alert(error.message||'No fue posible eliminar la fotografía.');}
    finally{projectPhotoState.deleting=false;if(projectPhotoState.photos.length)renderProjectPhotoLightbox();}
  }
  function goToPhotoProject(){
    const id=String(projectPhotoState.projectId||'').trim();
    if(!id)return;
    const options=projectPhotoState.projectOptions?Object.assign({},projectPhotoState.projectOptions):{};
    closeProjectPhotoLightbox();
    openProyecto(id,options);
  }
  async function selectProjectPrincipalPhoto(){
    if(!canManageProjectPhotos()||!projectPhotoState.allowSetPrincipal)return;
    const item=projectPhotoState.photos[projectPhotoState.index];if(!item||!item.campo||!projectPhotoState.projectId)return;
    if(item.manageable===false)return;
    try{
      const endpoints=projectPhotoEndpoints(projectPhotoState.projectId,projectPhotoState.photoDomain);
      await patchJson(endpoints.principal,{campo:item.campo});
      projectPhotoState.principalUrl=item.url;
      if(!projectPhotoState.showProjectLink){const hero=document.getElementById('mg-project-cover-image');if(hero)hero.src=item.url;}
      notifyProjectPhotoChange({type:'principal',item});
      renderProjectPhotoLightbox();
    }catch(error){window.alert(error.message||'No fue posible actualizar la foto principal.');}
  }
  function driveItemIcon(item){
    if(item&&item.is_folder)return '📁';
    const mime=String(item&&item.mime_type||'').toLowerCase();
    if(mime.includes('pdf'))return '📕';
    if(mime.includes('spreadsheet')||mime.includes('excel'))return '📊';
    if(mime.includes('document')||mime.includes('word'))return '📘';
    if(mime.startsWith('image/'))return '🖼️';
    return '📄';
  }
  function folderStatus(manager,message,isError){
    const body=manager&&manager.querySelector('.mg-folder-manager-body');
    if(body)body.innerHTML='<div class="mg-folder-status'+(isError?' error':'')+'">'+esc(message)+'</div>';
  }
  function renderDriveTreeItems(items){
    if(!items||!items.length)return '<div class="mg-folder-muted">La carpeta está vacía.</div>';
    return '<ul class="mg-folder-tree">'+items.map(item=>{
      const id=String(item.id||'');
      const folder=Boolean(item.is_folder);
      const link=item.web_view_link||('https://drive.google.com/open?id='+encodeURIComponent(id));
      return '<li class="mg-folder-node" data-drive-id="'+esc(id)+'" data-drive-folder="'+(folder?'1':'0')+'"><div class="mg-folder-row">'+
        '<button type="button" class="mg-folder-toggle '+(folder?'':'placeholder')+'" aria-label="Expandir carpeta">'+(folder?'▶':'')+'</button>'+
        '<span class="mg-folder-icon">'+driveItemIcon(item)+'</span><span class="mg-folder-name" title="'+esc(item.name)+'">'+esc(item.name)+'</span>'+
        '<button type="button" class="mg-folder-item-open" data-drive-link="'+esc(link)+'">Abrir</button></div>'+
        (folder?'<div class="mg-folder-children" hidden></div>':'')+'</li>';
    }).join('')+'</ul>';
  }
  async function loadDriveChildren(manager,folderId,target){
    target.innerHTML='<div class="mg-folder-muted">Cargando contenido...</div>';
    try{
      const response=await fetchJson('/api/google/drive/files?folder_id='+encodeURIComponent(folderId)+'&page_size=1000');
      target.innerHTML=renderDriveTreeItems(response.files||[]);
      bindFolderTree(manager,target);
    }catch(error){
      target.innerHTML='<div class="mg-folder-status error">'+esc(error.message||'No fue posible consultar Google Drive.')+'</div>';
    }
  }
  function bindFolderTree(manager,scope){
    scope.querySelectorAll('.mg-folder-toggle:not([data-bound])').forEach(button=>{
      button.dataset.bound='1';
      button.addEventListener('click',async()=>{
        const node=button.closest('.mg-folder-node');
        const children=node&&node.querySelector(':scope > .mg-folder-children');
        if(!node||!children)return;
        const opening=children.hidden;
        children.hidden=!opening;
        button.textContent=opening?'▼':'▶';
        if(opening&&!children.dataset.loaded){children.dataset.loaded='1';await loadDriveChildren(manager,node.dataset.driveId,children);}
      });
    });
    scope.querySelectorAll('[data-drive-link]:not([data-bound])').forEach(button=>{
      button.dataset.bound='1';button.addEventListener('click',()=>window.open(button.dataset.driveLink,'_blank','noopener,noreferrer'));
    });
  }
  async function showFolderRoot(manager,folder){
    const body=manager.querySelector('.mg-folder-manager-body');
    const openButton=manager.querySelector('.mg-folder-manager-open');
    if(!folder||!folder.carpeta_id){
      openButton.hidden=true;
      body.innerHTML='<div class="mg-folder-empty">SIN CARPETA ASIGNADA</div>';
      return;
    }
    openButton.hidden=false;
    openButton.dataset.driveLink=folder.enlace||('https://drive.google.com/drive/folders/'+encodeURIComponent(folder.carpeta_id));
    body.innerHTML='<ul class="mg-folder-tree"><li class="mg-folder-node" data-drive-id="'+esc(folder.carpeta_id)+'" data-drive-folder="1"><div class="mg-folder-row"><button type="button" class="mg-folder-toggle" aria-label="Expandir carpeta">▼</button><span class="mg-folder-icon">📁</span><span class="mg-folder-name">'+esc(folder.nombre_carpeta||'Carpeta')+'</span><button type="button" class="mg-folder-item-open" data-drive-link="'+esc(openButton.dataset.driveLink)+'">Abrir</button></div><div class="mg-folder-children"></div></li></ul>';
    const children=body.querySelector('.mg-folder-children');
    children.dataset.loaded='1';
    bindFolderTree(manager,body);
    await loadDriveChildren(manager,folder.carpeta_id,children);
  }
  function setFolderOauthButtons(manager,connected){
    const connectButton=manager.querySelector('.mg-folder-oauth-connect');
    const disconnectButton=manager.querySelector('.mg-folder-oauth-disconnect');
    if(connectButton)connectButton.hidden=Boolean(connected);
    if(disconnectButton)disconnectButton.hidden=!connected;
  }
  function renderFolderOauthRequired(manager,message){
    const body=manager.querySelector('.mg-folder-manager-body');
    const tabs=[...manager.querySelectorAll('.mg-folder-manager-tab')];
    const openButton=manager.querySelector('.mg-folder-manager-open');
    tabs.forEach(tab=>tab.disabled=true);
    if(openButton)openButton.hidden=true;
    setFolderOauthButtons(manager,false);
    body.innerHTML='<div class="mg-folder-auth-box"><div class="mg-folder-status error">'+esc(message||'Debes conectar tu cuenta de Google antes de consultar Drive.')+'</div><button type="button" class="mg-folder-oauth-btn mg-folder-oauth-connect-inline">Conectar con Google</button></div>';
    const inlineButton=body.querySelector('.mg-folder-oauth-connect-inline');
    if(inlineButton)inlineButton.addEventListener('click',()=>connectFolderGoogle(manager));
  }
  async function getFolderGoogleStatus(){
    return fetchJson('/api/google/status');
  }
  async function connectFolderGoogle(manager){
    const buttons=[...manager.querySelectorAll('.mg-folder-oauth-connect,.mg-folder-oauth-connect-inline')];
    buttons.forEach(button=>button.disabled=true);
    try{
      const response=await fetchJson('/api/google/login');
      if(!response.authorization_url)throw new Error('El backend no devolvió la URL de autorización de Google.');
      const popup=window.open(response.authorization_url,'mantto-google-oauth','width=560,height=760,menubar=no,toolbar=no,location=yes,resizable=yes,scrollbars=yes');
      if(!popup){
        window.location.assign(response.authorization_url);
        return;
      }
      folderStatus(manager,'Completa el inicio de sesión de Google en la ventana abierta.');
      let completed=false;
      const verify=async()=>{
        if(completed)return;
        try{
          const status=await getFolderGoogleStatus();
          if(status.connected){
            completed=true;
            window.removeEventListener('focus',verify);
            window.removeEventListener('message',handleOauthMessage);
            await initProjectFolderManager(manager.dataset.projectId);
          }
        }catch(error){}
      };
      const handleOauthMessage=event=>{
        const payload=event&&event.data;
        if(!payload||payload.source!=='mantto-gestor-google-oauth')return;
        if(payload.ok)verify();
        else renderFolderOauthRequired(manager,payload.message||'Google no autorizó la conexión.');
      };
      window.addEventListener('message',handleOauthMessage);
      window.addEventListener('focus',verify,{once:true});
    }catch(error){
      renderFolderOauthRequired(manager,error.message||'No fue posible iniciar la conexión con Google.');
    }finally{
      buttons.forEach(button=>button.disabled=false);
    }
  }
  async function disconnectFolderGoogle(manager){
    const button=manager.querySelector('.mg-folder-oauth-disconnect');
    if(button)button.disabled=true;
    try{
      await postJson('/api/google/disconnect',{});
      renderFolderOauthRequired(manager,'La cuenta de Google fue desconectada. Conéctala nuevamente para consultar Drive.');
    }catch(error){
      folderStatus(manager,error.message||'No fue posible desconectar la cuenta de Google.',true);
    }finally{
      if(button)button.disabled=false;
    }
  }
  async function initProjectFolderManager(projectId){
    const manager=document.querySelector('.mg-folder-manager[data-project-id="'+CSS.escape(String(projectId))+'"]');
    if(!manager)return;
    const connectButton=manager.querySelector('.mg-folder-oauth-connect');
    const disconnectButton=manager.querySelector('.mg-folder-oauth-disconnect');
    if(connectButton&&!connectButton.dataset.bound){connectButton.dataset.bound='1';connectButton.addEventListener('click',()=>connectFolderGoogle(manager));}
    if(disconnectButton&&!disconnectButton.dataset.bound){disconnectButton.dataset.bound='1';disconnectButton.addEventListener('click',()=>disconnectFolderGoogle(manager));}
    const openButton=manager.querySelector('.mg-folder-manager-open');
    if(openButton&&!openButton.dataset.bound){openButton.dataset.bound='1';openButton.addEventListener('click',()=>{if(openButton.dataset.driveLink)window.open(openButton.dataset.driveLink,'_blank','noopener,noreferrer');});}
    folderStatus(manager,'Verificando conexión con Google...');
    let googleStatus;
    try{googleStatus=await getFolderGoogleStatus();}
    catch(error){folderStatus(manager,error.message||'No fue posible verificar la conexión con Google.',true);return;}
    if(!googleStatus.connected){renderFolderOauthRequired(manager,'Debes conectar tu cuenta de Google antes de consultar Drive.');return;}
    setFolderOauthButtons(manager,true);
    folderStatus(manager,'Consultando carpeta del proyecto...');
    let data;
    try{data=await fetchJson('/api/instalaciones/proyecto-drive/'+encodeURIComponent(projectId));}
    catch(error){
      if(/conectar.*google|google.*conect/i.test(String(error.message||''))){renderFolderOauthRequired(manager,error.message);return;}
      folderStatus(manager,error.message||'No fue posible cargar la carpeta.',true);return;
    }
    manager._folderData=data;
    const tabs=[...manager.querySelectorAll('.mg-folder-manager-tab')];
    tabs.forEach(tab=>{
      const key=tab.dataset.folderTab;
      const available=key==='proyecto'?Boolean(data.carpeta_proyecto):Boolean(data.carpeta_raiz);
      tab.disabled=!available;
      if(!tab.dataset.bound){
        tab.dataset.bound='1';
        tab.addEventListener('click',async()=>{
          if(tab.disabled)return;
          tabs.forEach(item=>item.classList.toggle('active',item===tab));
          const current=manager._folderData||{};
          await showFolderRoot(manager,key==='proyecto'?current.carpeta_proyecto:current.carpeta_raiz);
        });
      }
    });
    if(data.carpeta_proyecto){await showFolderRoot(manager,data.carpeta_proyecto);}
    else{
      tabs.forEach(tab=>tab.classList.toggle('active',tab.dataset.folderTab==='proyecto'));
      await showFolderRoot(manager,null);
    }
  }

  /* =========================================================
     BITACORA DE OBRA
     Historial persistente (BD) de los documentos encontrados en la
     carpeta de Drive del proyecto (raiz + subcarpetas). Al abrir la
     pestana se muestra primero lo ya guardado (rapido) y en paralelo
     se dispara un sync contra Drive que reconcilia altas/bajas; el
     boton "Actualizar" repite ese sync bajo demanda.
     ========================================================= */
  function bitacoraDocIcon(mime){
    const m=String(mime||'').toLowerCase();
    if(m.includes('pdf'))return '📕';
    if(m.includes('spreadsheet')||m.includes('excel'))return '📊';
    if(m.includes('document')||m.includes('word'))return '📘';
    if(m.startsWith('image/'))return '🖼️';
    return '📄';
  }
  function canViewBitacora(){
    if(!window.ManttoPermissions||typeof window.ManttoPermissions.state!=='function')return false;
    const permission=window.ManttoPermissions.state(BITACORA_VIEW_PERMISSION);
    return Boolean(permission&&permission.exists===true&&permission.efectivo===true);
  }
  function fmtDateTime(v){
    if(!v)return '—';
    const s=String(v).trim();
    const m=s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if(m)return m[3]+'/'+m[2]+'/'+m[1]+' '+m[4]+':'+m[5];
    return fmtDate(s);
  }
  function renderBitacoraLastSync(panel,sincronizacion){
    const el=panel.querySelector('.mg-bitacora-lastsync');
    if(!el)return;
    if(!sincronizacion||!sincronizacion.ultima_sincronizacion){el.textContent='Aún no se ha sincronizado.';return;}
    el.textContent='Última actualización: '+fmtDateTime(sincronizacion.ultima_sincronizacion);
  }
  function renderBitacoraTable(panel,data,pageNumber){
    const body=panel.querySelector('.mg-bitacora-body');
    const documentos=(data&&data.documentos)||[];
    panel._bitacoraData=data;
    renderBitacoraLastSync(panel,data&&data.sincronizacion);
    if(!documentos.length){
      body.innerHTML='<div class="mg-bitacora-empty">Todavía no se ha registrado ningún documento. Usa "Actualizar" para sincronizar con Drive.</div>';
      return;
    }
    const totalPages=Math.max(1,Math.ceil(documentos.length/BITACORA_PAGE_SIZE));
    const currentPage=Math.min(totalPages,Math.max(1,Number(pageNumber)||1));
    const start=(currentPage-1)*BITACORA_PAGE_SIZE;
    const pageDocuments=documentos.slice(start,start+BITACORA_PAGE_SIZE);
    panel._bitacoraPage=currentPage;
    const rows=pageDocuments.map(doc=>{
      const activo=doc.estatus==='activo';
      const badge=activo?'<span class="mg-bitacora-badge activo">✅ Activo</span>':'<span class="mg-bitacora-badge eliminado">❌ Ya no está en Drive</span>';
      const totalFotos=Math.max(0,Number(doc.total_imagenes_evidencia)||0);
      const evidencia=totalFotos?'<span class="mg-bitacora-photo-evidence" title="'+totalFotos+' imagen'+(totalFotos===1?'':'es')+' de evidencia con la fecha del documento" aria-label="'+totalFotos+' imagen'+(totalFotos===1?'':'es')+' de evidencia fotográfica">📷 '+totalFotos+'</span>':'';
      const nombre=(doc.web_view_link?'<span class="mg-bitacora-doc-link" data-bitacora-link="'+esc(doc.web_view_link)+'">'+bitacoraDocIcon(doc.mime_type)+' '+esc(doc.nombre_archivo)+'</span>':bitacoraDocIcon(doc.mime_type)+' '+esc(doc.nombre_archivo))+evidencia;
      const ruta=doc.ruta_carpeta?esc(doc.ruta_carpeta):'Carpeta raíz';
      return '<tr class="'+(activo?'':'eliminado')+'"><td>'+nombre+'</td><td class="mg-bitacora-ruta">'+ruta+'</td><td>'+fmtDateTime(doc.fecha_movimiento||doc.fecha_modificacion_drive||doc.fecha_creacion_drive)+'</td><td>'+badge+'</td></tr>';
    }).join('');
    const end=Math.min(start+BITACORA_PAGE_SIZE,documentos.length);
    const pagination='<div class="mg-bitacora-pagination"><span>Registros '+(start+1)+'–'+end+' de '+documentos.length+'</span><div class="mg-bitacora-page-actions"><button type="button" class="mg-bitacora-page-button" data-bitacora-page="'+(currentPage-1)+'" '+(currentPage===1?'disabled':'')+'>Anterior</button><span>Página '+currentPage+' de '+totalPages+'</span><button type="button" class="mg-bitacora-page-button" data-bitacora-page="'+(currentPage+1)+'" '+(currentPage===totalPages?'disabled':'')+'>Siguiente</button></div></div>';
    body.innerHTML='<div class="mg-table-wrap"><table class="mg-bitacora-table"><thead><tr><th>Documento</th><th>Subcarpeta</th><th>Último movimiento</th><th>Estado</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+pagination+
      (data&&data.sincronizacion&&data.sincronizacion.truncado?'<div class="mg-bitacora-truncado">La carpeta es muy grande: esta sincronización no alcanzó a recorrerla por completo. Vuelve a pulsar "Actualizar".</div>':'');
    body.querySelectorAll('[data-bitacora-link]:not([data-bound])').forEach(el=>{
      el.dataset.bound='1';
      el.addEventListener('click',()=>window.open(el.dataset.bitacoraLink,'_blank','noopener,noreferrer'));
    });
    body.querySelectorAll('[data-bitacora-page]:not(:disabled)').forEach(button=>{
      button.addEventListener('click',()=>renderBitacoraTable(panel,panel._bitacoraData,Number(button.dataset.bitacoraPage)));
    });
  }
  function bitacoraStatus(panel,message,isError){
    const body=panel.querySelector('.mg-bitacora-body');
    if(body)body.innerHTML='<div class="mg-folder-status'+(isError?' error':'')+'">'+esc(message)+'</div>';
  }
  async function loadBitacoraPersisted(panel,projectId){
    try{
      const data=await fetchJson('/api/instalaciones/bitacora/'+encodeURIComponent(projectId));
      renderBitacoraTable(panel,data,1);
    }catch(error){
      bitacoraStatus(panel,error.message||'No fue posible cargar la Bitácora de Obra.',true);
    }
  }
  async function syncBitacora(panel,projectId){
    const button=panel.querySelector('.mg-bitacora-refresh');
    if(button)button.disabled=true;
    const lastSyncEl=panel.querySelector('.mg-bitacora-lastsync');
    if(lastSyncEl)lastSyncEl.textContent='Sincronizando con Drive...';
    try{
      const data=await postJson('/api/instalaciones/bitacora/'+encodeURIComponent(projectId)+'/sync',{});
      renderBitacoraTable(panel,data,1);
    }catch(error){
      if(/conectar.*google|google.*conect/i.test(String(error.message||''))){
        if(lastSyncEl)lastSyncEl.textContent='Conecta tu cuenta de Google (arriba, en "Gestor de la carpeta") para sincronizar.';
      }else if(lastSyncEl){
        lastSyncEl.textContent='No fue posible sincronizar: '+(error.message||'error desconocido.');
      }
    }finally{
      if(button)button.disabled=false;
    }
  }
  async function initBitacoraObra(projectId){
    const panel=document.querySelector('.mg-bitacora-panel[data-project-id="'+CSS.escape(String(projectId))+'"]');
    if(!panel)return;
    if(!canViewBitacora()){
      panel.hidden=true;
      return;
    }
    panel.hidden=false;
    if(panel.dataset.initialized==='1')return;
    panel.dataset.initialized='1';
    const button=panel.querySelector('.mg-bitacora-refresh');
    if(button&&!button.dataset.bound){
      button.dataset.bound='1';
      button.addEventListener('click',()=>syncBitacora(panel,projectId));
    }
    await loadBitacoraPersisted(panel,projectId);
    // Actualiza automaticamente al abrir la vista, sin bloquear lo ya mostrado.
    syncBitacora(panel,projectId);
  }
  document.addEventListener('mantto:permissions-updated',()=>{
    document.querySelectorAll('.mg-bitacora-panel[data-project-id]').forEach(panel=>{
      initBitacoraObra(panel.dataset.projectId);
    });
  });

  // [Aster | 2026-09-25 | ASTER-MG | FASE 2 INSTALACIONES DETALLE PVO-PRODUCCION FRONTEND V001]
  function projectPvoDateValues(value){
    const source=Array.isArray(value)?value:String(value||'').split(',');
    return Array.from(new Set(source.map(item=>String(item||'').trim()).filter(Boolean)));
  }
  function projectPvoDateCell(value){
    const dates=projectPvoDateValues(value);
    if(!dates.length)return '—';
    return '<div class="mg-pvo-date-list">'+dates.map(date=>'<span>'+fmtDate(date)+'</span>').join('')+'</div>';
  }
  function projectPvoDocumentIcon(file){
    const mime=String(file&&file.mime_type||'').toLowerCase();
    if(mime.includes('pdf'))return '📕';
    if(mime.startsWith('image/'))return '🖼️';
    if(mime.includes('sheet')||mime.includes('excel'))return '📊';
    if(mime.includes('word')||mime.includes('document'))return '📘';
    return '📄';
  }
  function projectPvoIsPdf(file){
    const mime=String(file&&file.mime_type||'').trim().toLowerCase();
    const extension=String(file&&file.extension||'').trim().toLowerCase().replace(/^\./,'');
    const name=String(file&&(file.nombre_original||file.nombre_archivo)||'').trim().toLowerCase();
    return mime==='application/pdf'||extension==='pdf'||name.endsWith('.pdf');
  }
  function projectPvoPdfPreviewUrl(url,mode='modal'){
    const value=String(url||'').trim();
    if(!value)return '';
    const fragment=mode==='thumb'?'#page=1&view=Fit&toolbar=0&navpanes=0&scrollbar=0':'#page=1&view=FitH&toolbar=0&navpanes=0&scrollbar=1';
    return value.split('#')[0]+fragment;
  }
  function projectPvoDocumentModalShell(){
    return '<div id="mg-pvo-doc-modal" class="mg-pvo-doc-modal" hidden aria-hidden="true"><div class="mg-pvo-doc-modal-backdrop" data-pvo-modal-close></div><section class="mg-pvo-doc-modal-panel" role="dialog" aria-modal="true" aria-labelledby="mg-pvo-doc-modal-title"><header class="mg-pvo-doc-modal-header"><div><small id="mg-pvo-doc-modal-kind">Documento</small><h3 id="mg-pvo-doc-modal-title">Vista previa</h3></div><button type="button" class="mg-pvo-doc-modal-close" data-pvo-modal-close aria-label="Cerrar vista previa">×</button></header><div id="mg-pvo-doc-modal-body" class="mg-pvo-doc-modal-body"></div><footer class="mg-pvo-doc-modal-footer"><span id="mg-pvo-doc-modal-note">Vista previa de la primera hoja.</span><a id="mg-pvo-doc-modal-open" class="mg-pvo-doc-modal-open" href="#" target="_blank" rel="noopener noreferrer" hidden>↗ Abrir documento</a></footer></section></div>';
  }
  function closeProjectPvoDocumentModal(restoreFocus=true){
    const modal=document.getElementById('mg-pvo-doc-modal');
    if(modal){
      const frame=modal.querySelector('iframe');
      if(frame)frame.src='about:blank';
      modal.hidden=true;
      modal.setAttribute('aria-hidden','true');
    }
    document.documentElement.classList.remove('mg-pvo-preview-open');
    if(projectPvoPreviewKeyHandler){
      document.removeEventListener('keydown',projectPvoPreviewKeyHandler);
      projectPvoPreviewKeyHandler=null;
    }
    const lastFocus=projectPvoPreviewLastFocus;
    projectPvoPreviewLastFocus=null;
    if(restoreFocus&&lastFocus&&typeof lastFocus.focus==='function'&&document.contains(lastFocus)){
      try{lastFocus.focus();}catch(_error){}
    }
  }
  function openProjectPvoDocumentModal(file){
    const modal=document.getElementById('mg-pvo-doc-modal');
    if(!modal||!file)return;
    closeProjectPvoDocumentModal(false);
    const name=String(file.nombre_original||file.nombre_archivo||'Documento').trim()||'Documento';
    const type=String(file.tipo_archivo||'Documento').trim()||'Documento';
    const slot=String(file.numero_archivo||'').trim();
    const url=String(file.url_acceso||'').trim();
    const title=modal.querySelector('#mg-pvo-doc-modal-title');
    const kind=modal.querySelector('#mg-pvo-doc-modal-kind');
    const body=modal.querySelector('#mg-pvo-doc-modal-body');
    const note=modal.querySelector('#mg-pvo-doc-modal-note');
    const open=modal.querySelector('#mg-pvo-doc-modal-open');
    if(title)title.textContent=name;
    if(kind)kind.textContent=[type,slot].filter(Boolean).join(' ');
    if(body){
      if(url&&projectPvoIsPdf(file))body.innerHTML='<div class="mg-pvo-doc-modal-viewer"><iframe src="'+esc(projectPvoPdfPreviewUrl(url))+'" title="Vista previa hoja 1 de '+esc(name)+'" tabindex="0"></iframe><span class="mg-pvo-doc-modal-page">Hoja 1</span></div>';
      else body.innerHTML='<div class="mg-pvo-doc-modal-empty">La vista previa ampliada está disponible únicamente para archivos PDF.</div>';
    }
    if(note)note.textContent=url&&projectPvoIsPdf(file)?'Hoja 1. Puedes desplazar o hacer zoom dentro del visor.':'Vista previa no disponible para este tipo de archivo.';
    if(open){
      open.hidden=!url;
      if(url)open.href=url;else open.removeAttribute('href');
    }
    projectPvoPreviewLastFocus=document.activeElement;
    modal.hidden=false;
    modal.setAttribute('aria-hidden','false');
    document.documentElement.classList.add('mg-pvo-preview-open');
    projectPvoPreviewKeyHandler=event=>{if(event.key==='Escape'){event.preventDefault();closeProjectPvoDocumentModal();}};
    document.addEventListener('keydown',projectPvoPreviewKeyHandler);
    const close=modal.querySelector('.mg-pvo-doc-modal-close');
    if(close)window.requestAnimationFrame(()=>close.focus());
  }
  function projectPvoRecordById(panel,idLogOps){
    const records=Array.isArray(panel&&panel._pvoRecords)?panel._pvoRecords:[];
    return records.find(record=>String(record.id_log_ops)===String(idLogOps))||records[0]||null;
  }
  function renderProjectPvoDocuments(panel,idLogOps){
    if(!panel)return;
    const host=panel.querySelector('.mg-pvo-documents-list');
    if(!host)return;
    const record=projectPvoRecordById(panel,idLogOps);
    const files=record&&Array.isArray(record.archivos)?record.archivos:[];
    if(!files.length){
      host.innerHTML='<div class="mg-pvo-doc-empty">Sin documentos CPVO / GM para este registro.</div>';
      return;
    }
    host.innerHTML=files.map(file=>{
      const id=String(file.id_archivo==null?'':file.id_archivo);
      const type=String(file.tipo_archivo||'Documento').trim()||'Documento';
      const slot=String(file.numero_archivo||'').trim();
      const name=String(file.nombre_original||file.nombre_archivo||[type,slot].filter(Boolean).join(' ')).trim();
      const url=String(file.url_acceso||'').trim();
      const label=[type,slot].filter(Boolean).join(' ');
      let preview='<div class="mg-pvo-doc-preview-empty">Vista previa no disponible.</div>';
      if(url&&projectPvoIsPdf(file))preview='<div class="mg-pvo-doc-preview-window"><iframe src="'+esc(projectPvoPdfPreviewUrl(url,'thumb'))+'" title="Hoja 1 de '+esc(name)+'" loading="lazy" tabindex="-1" aria-hidden="true"></iframe><span class="mg-pvo-doc-preview-page">Hoja 1</span></div>';
      else if(url)preview='<div class="mg-pvo-doc-preview-empty">Vista previa disponible únicamente para archivos PDF.</div>';
      const hit=url?'<button type="button" class="mg-pvo-doc-preview-hitbox" data-pvo-doc-id="'+esc(id)+'" aria-label="Ampliar vista previa de '+esc(name)+'"></button>':'';
      const action=url?'<button type="button" class="mg-pvo-doc-preview-action" data-pvo-doc-id="'+esc(id)+'">Ampliar vista previa</button>':'<span class="mg-pvo-doc-preview-action">Sin enlace de lectura</span>';
      return '<article class="mg-pvo-doc-card"><div class="mg-pvo-doc-card-head"><span class="mg-pvo-doc-icon">'+projectPvoDocumentIcon(file)+'</span><button type="button" class="mg-pvo-doc-title" data-pvo-doc-id="'+esc(id)+'" '+(url?'':'disabled')+'><span class="mg-pvo-doc-copy"><strong>'+esc(label)+'</strong><small title="'+esc(name)+'">'+esc(name)+'</small></span></button></div><div class="mg-pvo-doc-preview-wrap">'+preview+hit+'</div><div class="mg-pvo-doc-card-actions">'+action+'<small>Click para ampliar · hoja 1.</small></div></article>';
    }).join('');
    host.querySelectorAll('[data-pvo-doc-id]').forEach(button=>{
      button.addEventListener('click',()=>{
        const current=projectPvoRecordById(panel,panel.querySelector('.mg-pvo-record-select')?.value||idLogOps);
        const file=current&&Array.isArray(current.archivos)?current.archivos.find(item=>String(item.id_archivo)===String(button.dataset.pvoDocId)):null;
        if(file)openProjectPvoDocumentModal(file);
      });
    });
  }
  function projectPvoPanelHtml(projectId,records){
    const rows=Array.isArray(records)?records:[];
    const tableRows=rows.length?rows.map(record=>'<tr data-pvo-log-id="'+esc(record.id_log_ops)+'"><td>'+projectPvoDateCell(record.fecha_pvo)+'</td><td>'+projectPvoDateCell(record.fechas_visita)+'</td><td>'+projectPvoDateCell(record.fechas_cubos)+'</td><td>'+projectPvoDateCell(record.fecha_envio_docs_fabrica)+'</td><td>'+projectPvoDateCell(record.fecha_envio_pago_fabrica)+'</td></tr>').join(''):'<tr><td colspan="5" class="mg-empty">Sin información PVO-Producción registrada.</td></tr>';
    const selector=rows.length>1?'<label class="mg-pvo-record-picker"><span>Registro logístico</span><select class="mg-pvo-record-select" aria-label="Registro logístico">'+rows.map((record,index)=>'<option value="'+esc(record.id_log_ops)+'">'+esc(String(record.proyecto||'').trim()||('Registro '+(index+1)))+'</option>').join('')+'</select></label>':'';
    const documents=rows.length?'<section class="mg-pvo-documents"><div class="mg-pvo-documents-toolbar"><h4>Documentación</h4>'+selector+'</div><div class="mg-pvo-documents-list"></div></section>':'';
    return '<section class="mg-pvo-panel" data-project-id="'+esc(projectId)+'" aria-label="PVO y Producción"><div class="mg-pvo-head">PVO y Producción</div><div class="mg-pvo-body"><div class="mg-pvo-table-wrap"><table class="mg-pvo-table"><thead><tr><th>Fecha PVO</th><th>Visita</th><th>Cubos</th><th>Docs Fábrica</th><th>Pago Fábrica</th></tr></thead><tbody>'+tableRows+'</tbody></table></div>'+documents+'</div>'+projectPvoDocumentModalShell()+'</section>';
  }
  function initProjectPvoProduction(root,records){
    const panel=root&&root.querySelector('.mg-pvo-panel');
    if(!panel)return;
    panel._pvoRecords=Array.isArray(records)?records:[];
    const select=panel.querySelector('.mg-pvo-record-select');
    if(select)select.addEventListener('change',()=>renderProjectPvoDocuments(panel,select.value));
    panel.querySelectorAll('[data-pvo-modal-close]').forEach(control=>control.addEventListener('click',event=>{event.preventDefault();closeProjectPvoDocumentModal();}));
    const first=panel._pvoRecords[0];
    if(first)renderProjectPvoDocuments(panel,select?select.value:first.id_log_ops);
  }
  document.addEventListener('mantto:navigation',()=>closeProjectPvoDocumentModal(false));

  // [Aster | 2026-12-15 | ASTER-MG | COBRANZA COR SECCION A V001]
  // Solo expediente Corellian. El Estado de Cuenta protegido es la autoridad
  // para deuda y fecha; no se reconstruyen pagos ni retenciones en el detalle.
  let projectCobranzaEpoch=0;
  const projectCobranzaCurrencies=['USD','EUR','MXN'];
  const projectCobranzaKey=v=>String(v??'').trim().toUpperCase();
  function projectCobranzaId(rows,routeId){
    const key=projectCobranzaKey(routeId);
    if(!key||['—','-','N/A','NA','S/P','S/PP','SIN PP','SIN PPNS'].includes(key))return '';
    const exact=rows.find(row=>projectCobranzaKey(valueOf(row,['id_proyecto','ID PROYECTO']))===key);
    return exact?String(valueOf(exact,['id_proyecto','ID PROYECTO'])).trim():'';
  }
  function projectCobranzaAllowed(){
    return window.ManttoPermissions?.canNavigate?.('cobranza-estados-cuenta')===true;
  }
  function projectCobranzaScope(){
    return String(window.ManttoHttp?.scopeKey?.()||'');
  }
  function projectCobranzaCents(v){
    if(v===null||v===undefined||v===''||!['number','string'].includes(typeof v)||!String(v).trim())return null;
    const n=Number(v),c=Math.round(n*100);
    return Number.isFinite(n)&&Number.isSafeInteger(c)?c:null;
  }
  function projectCobranzaData(detail,ppns){
    if(detail?.ok!==true||detail.domain!=='CORELLIAN'||detail.seccion_d!==true||
      !ppns||projectCobranzaKey(detail.proyecto?.ppns)!==projectCobranzaKey(ppns)||
      !Array.isArray(detail.estado_cuenta))return null;
    const rows=detail.estado_cuenta,byId=new Map(rows.filter(row=>row?.id_fuente_cor!=null).map(row=>[String(row.id_fuente_cor),row]));
    const buckets=new Map(),summary=Array.isArray(detail.resumen?.monedas)?detail.resumen.monedas:[];
    const ensure=c=>{if(!buckets.has(c))buckets.set(c,{moneda:c,total:null,cobrado:null,pendiente:null,corriente:0,vencida:0,sinFecha:0});return buckets.get(c);};
    let incomplete=!rows.length,overdue=false,current=false;
    for(const row of summary){
      const c=projectCobranzaKey(row?.moneda);
      if(!projectCobranzaCurrencies.includes(c))continue;
      const bucket=ensure(c);
      for(const field of ['total','cobrado','pendiente'])bucket[field]=projectCobranzaCents(row[field]);
    }
    const debt=[];
    for(const row of rows){
      if(row?.seccion_d!==true||row.estado_deuda==='SIN IMPORTE'){incomplete=true;continue;}
      const amount=projectCobranzaCents(row.adeudo_contabilizado);
      if(amount===null||amount<0){incomplete=true;continue;}
      if(!amount)continue;
      const parent=byId.get(String(row.id_hito_principal??''))||row;
      const c=projectCobranzaKey(parent.moneda||row.moneda);
      if(!projectCobranzaCurrencies.includes(c)){incomplete=true;continue;}
      const state=projectCobranzaKey(row.estado_deuda);
      const field=state==='VENCIDO'?'vencida':state==='CORRIENTE'?'corriente':'sinFecha';
      const bucket=ensure(c),sum=bucket[field]+amount;
      if(!Number.isSafeInteger(sum)){incomplete=true;continue;}
      bucket[field]=sum;
      if(field==='vencida')overdue=true;
      else if(field==='corriente')current=true;
      else incomplete=true;
      debt.push({hito:parent.condicion||row.condicion,moneda:c,importe:amount,fecha:row.fecha_deuda,
        estado:field==='vencida'?'Vencida':field==='corriente'?'Corriente':'Sin fecha / verificar'});
    }
    const state=overdue?'red':incomplete?'unknown':current?'yellow':'green';
    return {state,incomplete,monedas:projectCobranzaCurrencies.filter(c=>buckets.has(c)).map(c=>buckets.get(c)),debt};
  }
  const projectCobranzaLabels={green:'Corriente · Sin adeudo',yellow:'Deuda corriente',red:'Deuda vencida',unknown:'Adeudo sin verificar'};
  function projectCobranzaIndicator(state,linked){
    const label=projectCobranzaLabels[state]||projectCobranzaLabels.unknown;
    const contents='<span class="mg-cor-debt-dot" aria-hidden="true"></span><span>'+esc(label)+'</span>';
    return linked?'<button type="button" class="mg-cor-debt-status is-'+state+'" data-cor-open-account title="Abrir Estado de Cuenta">'+contents+'</button>':
      '<span class="mg-cor-debt-status is-'+state+'">'+contents+'</span>';
  }
  function projectCobranzaMoney(cents){
    return cents===null?'—':new Intl.NumberFormat('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100);
  }
  function projectCobranzaPanel(data){
    const cell=v=>'<td class="mg-cor-money">'+esc(projectCobranzaMoney(v))+'</td>';
    const rows=data.monedas.map(b=>'<tr><td>'+esc(b.moneda)+'</td>'+cell(b.total)+cell(b.cobrado)+cell(b.pendiente)+cell(b.corriente)+cell(b.vencida)+cell(b.sinFecha)+'</tr>').join('');
    const debts=data.debt.map(b=>'<tr><td>'+esc(b.hito)+'</td><td>'+esc(b.moneda)+'</td>'+cell(b.importe)+'<td>'+fmtDate(b.fecha)+'</td><td>'+esc(b.estado)+'</td></tr>').join('');
    return '<div class="mg-cor-cobranza-content"><p>Saldo de hitos conciliado, sin fondos de garantía retenidos ni aditivas. Monedas separadas.</p>'+
      (data.incomplete?'<p role="status" class="mg-project-debt-warning">Hay hitos sin fecha, importe o moneda verificable. Los importes mostrados pueden ser parciales.</p>':'')+
      '<div class="mg-table-wrap"><table class="mg-table"><thead><tr><th>Moneda</th><th>Total</th><th>Cobrado</th><th>Por cobrar</th><th>Deuda corriente</th><th>Deuda vencida</th><th>Deuda sin fecha</th></tr></thead><tbody>'+
      (rows||'<tr><td colspan="7" class="mg-empty">Sin resumen disponible.</td></tr>')+'</tbody></table></div>'+
      '<h4>Hitos con adeudo</h4><div class="mg-table-wrap"><table class="mg-table"><thead><tr><th>Hito</th><th>Moneda</th><th>Adeudo</th><th>Vencimiento / promesa</th><th>Estatus</th></tr></thead><tbody>'+
      (debts||'<tr><td colspan="5" class="mg-empty">'+(data.incomplete?'Sin adeudos verificables para mostrar.':'Sin adeudos exigibles registrados.')+'</td></tr>')+'</tbody></table></div>'+
      '<button type="button" class="mg-project-button" data-cor-open-account>Ver Estado de Cuenta</button></div>';
  }
  function clearProjectCobranza(){
    projectCobranzaEpoch++;
    const root=document.getElementById('mg-detail-body');
    const indicator=root?.querySelector('[data-cor-debt-indicator]'),panel=root?.querySelector('[data-cor-cobranza-body]');
    if(indicator)indicator.innerHTML=projectCobranzaIndicator('unknown',false);
    if(panel)panel.innerHTML='<div class="mg-empty">El acceso cambió. Vuelve a abrir el proyecto para consultar Cobranza.</div>';
  }
  async function initProjectCobranza(root,ppns,routeId){
    const indicator=root?.querySelector('[data-cor-debt-indicator]'),panel=root?.querySelector('[data-cor-cobranza-body]');
    if(!indicator||!panel)return;
    const request=++projectCobranzaEpoch,scope=projectCobranzaScope();
    const attached=()=>request===projectCobranzaEpoch&&currentDetailMatches('proyecto',routeId)&&
      root.querySelector('[data-cor-debt-indicator]')===indicator&&root.querySelector('[data-cor-cobranza-body]')===panel;
    const allowed=()=>attached()&&scope&&scope===projectCobranzaScope()&&projectCobranzaAllowed();
    const unavailable=message=>{indicator.innerHTML=projectCobranzaIndicator('unknown',false);panel.innerHTML='<div class="mg-empty">'+esc(message)+'</div>';};
    if(!attached())return;
    if(!projectCobranzaAllowed()||!scope){unavailable('Sin acceso al Estado de Cuenta.');return;}
    if(!ppns){unavailable('PPNS no verificado; no se consultó Cobranza por nombre.');return;}
    indicator.innerHTML=projectCobranzaIndicator('unknown',false);
    panel.innerHTML='<div class="mg-empty" role="status">Consultando Cobranza...</div>';
    try{
      const path='/api/cobranza-cor/estados-cuenta/'+encodeURIComponent(ppns);
      const detail=await (window.ManttoHttp?.get?window.ManttoHttp.get(path,{force:true,cacheTtlMs:0}):fetchJson(path));
      if(!allowed())return;
      const data=projectCobranzaData(detail,ppns);
      if(!data){unavailable('No fue posible verificar el Estado de Cuenta de este PPNS.');return;}
      indicator.innerHTML=projectCobranzaIndicator(data.state,true);
      panel.innerHTML=projectCobranzaPanel(data);
      for(const host of [indicator,panel])host.querySelectorAll('[data-cor-open-account]').forEach(button=>button.addEventListener('click',()=>{
        if(allowed())window.ManttoRouter.go('cobranza-estados-cuenta',{ppns});
      }));
    }catch(_error){
      if(allowed())unavailable('No fue posible consultar el Estado de Cuenta de este proyecto.');
    }
  }

  // No conservar informacion financiera en el DOM al cambiar de identidad o permisos.
  ['mantto:view-user-changed','mantto:session-expired','mantto:logout','mantto:auth-ready','mantto:permissions-updated'].forEach(event=>document.addEventListener(event,clearProjectCobranza));

  async function openUnifiedClientProject(proyecto, options){
    show('Proyecto',options.projectName||proyecto,'<div class="mg-empty">Preparando expediente unificado del cliente...</div>');
    const projectName=String(options.projectName||'').trim();
    const [insResponse,unitedResponse,photoResponse,pvoResponse]=await Promise.all([fetchJson('/api/ins-fl?limit=5000'),optionalJson('/api/portafolio/proyectos/detalle/'+encodeURIComponent(projectName||proyecto)),optionalJson('/api/ins-fl/proyectos/fotografias?id_ppns='+encodeURIComponent(proyecto)+'&limit=50'),optionalJson('/api/logistica/produccion/proyecto/'+encodeURIComponent(proyecto)+'/resumen')]);
    const allRows=Array.isArray(insResponse)?insResponse:(insResponse.data||insResponse.rows||[]);
    const pvoRoot=pvoResponse&&(pvoResponse.data||pvoResponse);
    const pvoRecords=pvoRoot&&Array.isArray(pvoRoot.registros)?pvoRoot.registros:[];
    const coreRows=allRows.filter(row=>{
      const rowId=String(valueOf(row,['id_proyecto','ID PROYECTO'])||'').trim().toUpperCase();
      const rowProject=String(valueOf(row,['proyecto','PROYECTO'])||'').trim().toUpperCase();
      return rowId===String(proyecto).trim().toUpperCase()||(projectName&&rowProject===projectName.toUpperCase());
    });
    const first=coreRows[0]||{};
    const ppnsCobranza=projectCobranzaId(coreRows,proyecto);
    const resolvedName=projectNameDisplay(valueOf(first,['proyecto'])||projectName||proyecto);
    const photoRows=photoResponse?(Array.isArray(photoResponse)?photoResponse:(photoResponse.data||[])):[];
    const photoRow=photoRows.find(row=>String(valueOf(row,['ID Proyecto','id_ppns','id_proyecto'])||'').trim().toUpperCase()===String(proyecto).trim().toUpperCase())||photoRows[0]||{};
    const photos=projectPhotos(photoRow,{photoDomain:PROJECT_PHOTO_DOMAIN_COR});
    const principalUrl=projectPrincipalUrl(photoRow,photos);
    const phaseBars=[{label:'Obra Civil',value:averageProgress(coreRows.map(r=>valueOf(r,['avance_oc','OC'])))},{label:'Montaje',value:averageProgress(coreRows.map(r=>valueOf(r,['avance_mo','MO'])))},{label:'Ajuste',value:averageProgress(coreRows.map(r=>valueOf(r,['avance_aj','AJ','avance_ajuste'])))}];
    const equipmentBars=coreRows.map(row=>({label:valueOf(row,['referencia_sitio','REFERENCIA EN SITIO'])||'Equipo',value:equipmentProgress(row),color:installationStatusColor(valueOf(row,['estatus','ESTATUS']))}));
    const overall=average(equipmentBars.map(item=>item.value));
    const closed=coreRows.filter(row=>String(valueOf(row,['estatus','ESTATUS'])).trim().toUpperCase()==='08-T').length;
    const inProcess=Math.max(0,coreRows.length-closed);
    const coreEquipmentRows=coreRows.length?coreRows.map(row=>{const ref=valueOf(row,['referencia_sitio','REFERENCIA EN SITIO']);const key=resolvedName&&ref?resolvedName+'|||'+ref:ref;return '<tr><td><button class="mg-link" data-equipo="'+esc(key)+'">'+esc(ref)+'</button></td><td>'+installationStatusTag(valueOf(row,['estatus','ESTATUS']))+'</td><td>'+fmtDate(valueOf(row,['fecha_visita','FECHA VISITA']))+'</td><td>'+fmtDate(valueOf(row,['fecha_fin_montaje_real','FIN DE MONTAJE REAL']))+'</td><td>'+fmtDate(valueOf(row,['fecha_fin_ajuste_real','FIN DE AJUSTE REAL']))+'</td><td>'+equipmentProgress(row)+'%</td></tr>';}).join(''):'<tr><td colspan="6" class="mg-empty">Sin equipos de Instalaciones.</td></tr>';
    const generalPct=Math.round((toPct(phaseBars[0].value)*.4)+(toPct(phaseBars[1].value)*.4)+(toPct(phaseBars[2].value)*.2));
    const coverHtml=projectPhotoCoverHtml(principalUrl);
    const overview='<div class="mg-project-overview '+(coverHtml?'':'no-photo')+'">'+coverHtml+'<section class="mg-detail-section"><h3>Datos del proyecto</h3><div class="mg-cor-indicator-wrap" data-cor-debt-indicator aria-live="polite">'+projectCobranzaIndicator('unknown',false)+'</div>'+grid(projectGeneral(coreRows,options))+'</section></div>';
    const stageBars='<section class="mg-stage-bars"><div class="mg-stage-row"><div class="mg-stage-meta"><span>Avance General</span><strong>'+generalPct+'%</strong></div><div class="mg-stage-track"><div class="mg-stage-fill general" style="width:'+generalPct+'%"></div></div></div>'+phaseBars.map((item,index)=>{const key=['oc','mo','aj'][index];const weight=['40%','40%','20%'][index];const pct=toPct(item.value);return '<div class="mg-stage-row"><div class="mg-stage-meta"><span>'+esc(item.label)+' ('+weight+')</span><strong>'+pct+'%</strong></div><div class="mg-stage-track"><div class="mg-stage-fill '+key+'" style="width:'+pct+'%"></div></div></div>';}).join('')+'</section>';
    const folderManager='<section class="mg-folder-manager" data-project-id="'+esc(proyecto)+'" aria-label="Gestor de la carpeta"><div class="mg-folder-manager-head"><span>Gestor de la carpeta</span><div class="mg-folder-manager-actions"><button type="button" class="mg-folder-oauth-btn mg-folder-oauth-connect" hidden>Conectar Google</button><button type="button" class="mg-folder-oauth-btn disconnect mg-folder-oauth-disconnect" hidden>Desconectar</button><button type="button" class="mg-folder-manager-open" hidden>Abrir en Drive</button></div></div><div class="mg-folder-manager-tabs" role="tablist" aria-label="Vistas de carpeta"><button type="button" class="mg-folder-manager-tab active" data-folder-tab="proyecto">Carpeta del proyecto</button><button type="button" class="mg-folder-manager-tab" data-folder-tab="raiz">Carpeta raíz</button></div><div class="mg-folder-manager-body"><div class="mg-folder-status">Preparando gestor...</div></div></section>';
    const bitacoraObra='<section class="mg-bitacora-panel" data-project-id="'+esc(proyecto)+'" aria-label="Bitácora de Obra" hidden><div class="mg-bitacora-head"><span>Bitácora de Obra</span><div class="mg-bitacora-actions"><span class="mg-bitacora-lastsync">Preparando bitácora...</span><button type="button" class="mg-bitacora-refresh" title="Actualizar bitácora" aria-label="Actualizar bitácora">Actualizar</button></div></div><div class="mg-bitacora-body"><div class="mg-folder-status">Preparando bitácora...</div></div></section>';
    const pvoProduction=projectPvoPanelHtml(proyecto,pvoRecords);
    const cobranza='<section class="mg-detail-section mg-cor-cobranza"><h3>Cobranza</h3><div data-cor-cobranza-body><div class="mg-empty">Preparando Cobranza...</div></div></section>';
    const logistica='<section class="mg-cor-logistica" aria-label="Logística"><h3 class="mg-cor-logistica-title">Logística</h3>'+pvoProduction+'</section>';
    const coreHtml='<section class="mg-company-block corellian"><div class="mg-company-content mg-corellian-content">'+overview+cobranza+logistica+stageBars+folderManager+bitacoraObra+'<section class="mg-detail-section"><h3>Equipos del proyecto</h3><div class="mg-table-wrap"><table class="mg-table"><thead><tr><th>Referencia en sitio</th><th>Estatus</th><th>Fecha visita</th><th>Fin montaje real</th><th>Fin ajuste real</th><th>Avance</th></tr></thead><tbody>'+coreEquipmentRows+'</tbody></table></div></section><div class="mg-chart-grid"><article class="mg-chart-card"><h4>Avance individual por equipo</h4>'+barsHtml(equipmentBars)+'</article></div></div></section>';
    const unitedRoot=unitedResponse&&(unitedResponse.data||unitedResponse);
    const unitedSource=String(unitedResponse&&(unitedResponse.origen||unitedResponse.source)||'').trim().toUpperCase();
    const isUnitedPortafolio=unitedSource==='PORTAFOLIO'||unitedSource==='AIVEN-PORTAFOLIO';
    const up=isUnitedPortafolio&&unitedRoot?(unitedRoot.proyecto||{}):{};
    const unitedEquipos=isUnitedPortafolio&&unitedRoot&&Array.isArray(unitedRoot.equipos)?unitedRoot.equipos:[];
    const unitedTickets=isUnitedPortafolio&&unitedRoot&&Array.isArray(unitedRoot.tickets)?unitedRoot.tickets:[];
    const hasUnited=Boolean(isUnitedPortafolio&&(unitedEquipos.length||unitedTickets.length||up.proyecto||up.proyecto_nombre));
    const unitedRows=unitedEquipos.length?unitedEquipos.map(e=>{const code=String(e.numero_equipo||'').trim();const equipoCell=code?'<button class="mg-link" data-equipo="'+esc(code)+'">'+esc(code)+'</button>':'—';return '<tr><td>'+equipoCell+'</td><td>'+esc(e.identificacion_sitio)+'</td><td>'+esc(e.zona)+'</td><td>'+esc(e.estatus_servicio)+'</td><td>'+esc(e.estado_operativo)+'</td></tr>';}).join(''):'<tr><td colspan="5" class="mg-empty">Sin equipos relacionados en Portafolio.</td></tr>';
    const unitedHtml=hasUnited?'<section class="mg-company-block united"><div class="mg-company-head"><div><h3>UNITED · Operación y Mantenimiento</h3><p>Información relacionada del Portafolio de mantenimiento.</p></div></div><div class="mg-company-content"><section class="mg-detail-section"><h3>Información general de Mantenimiento</h3>'+grid([['Proyecto',projectNameDisplay(up.nombre_publico||up.proyecto_nombre||up.proyecto||resolvedName)],['Código',up.proyecto_busqueda||up.proyecto_codigo||up.proyecto],['Ciudad',up.ciudad],['Estado',up.estado],['Zona',up.zona],['Supervisor',up.supervisor],['Equipos',up.equipos||unitedEquipos.length],['Parados',up.parados],['Tickets 35d',up.tickets_35d],['MTBC 365d',up.mtbc_365]])+'</section><section class="mg-detail-section"><h3>Equipos de Mantenimiento</h3>'+legendHostVisual(['CRITICO','ATRAPADO','FILTRACION','VOLTAJE','NO_FUNCIONANDO','FUERA_SLA'])+'<div class="mg-table-wrap"><table class="mg-table"><thead><tr><th>Equipo</th><th>Referencia</th><th>Zona</th><th>Estatus servicio</th><th>Operativo</th></tr></thead><tbody>'+unitedRows+'</tbody></table></div></section><section class="mg-detail-section"><h3>Tickets relacionados</h3>'+ticketsTable(unitedTickets)+'</section></div></section>':'';
    show('Proyecto · '+resolvedName,valueOf(first,['id_proyecto'])||proyecto,coreHtml+unitedHtml);
    const detailRoot=document.getElementById('mg-detail-body');
    bindLinks(detailRoot);
    bindProjectPhotoCover(detailRoot,{projectId:proyecto,projectName:resolvedName,photos,principalUrl,photoDomain:PROJECT_PHOTO_DOMAIN_COR});
    initProjectFolderManager(proyecto);
    initBitacoraObra(proyecto);
    initProjectPvoProduction(detailRoot,pvoRecords);
    initProjectCobranza(detailRoot,ppnsCobranza,proyecto);
  }

  async function openProyecto(proyecto, options){
    options=options||{};
    proyecto = String(proyecto || '').trim(); if(!proyecto || proyecto === '—') return;
    if(!currentDetailMatches('proyecto', proyecto) && navigate('proyecto', proyecto, options)) return;
    if(options.template==='cliente-unificado'||options.source==='instalaciones-concentrado-cliente'){try{return await openUnifiedClientProject(proyecto,options);}catch(e){show('Proyecto',proyecto,'<div class="mg-empty">Error: '+esc(e.message)+'</div>');return;}}
    const currentYear=cdmxYear();
    let selectedYear=Number(options.anio_tickets)||currentYear;
    show('Proyecto', proyecto, '<div class="mg-empty">Cargando detalle del proyecto...</div>');

    const isStopped=e=>{const state=String(e.estado_operativo||e.estatus_equipo_final||'').trim().toUpperCase();return state.includes('NO FUNC')||state.includes('PARAD');};
    const fmtTime=v=>{if(!v)return '—';const value=String(v).trim();const match=value.match(/(?:T|\s)(\d{2}:\d{2})(?::\d{2})?/);if(match)return match[1];const plain=value.match(/^(\d{1,2}:\d{2})/);return plain?plain[1]:value;};
    const fmtDuration=v=>{if(v===null||v===undefined||String(v).trim()==='')return '—';const n=Number(v);return Number.isFinite(n)?(Math.round(n*10)/10)+' h':String(v);};
    const fmtMtbc=v=>{if(v===null||v===undefined||String(v).trim()==='')return '—';const n=Number(v);return Number.isFinite(n)?(Math.round(n*1000)/1000)+' d':String(v);};
    const normalizeResponsibility=v=>{const value=String(v||'').trim();return value||'—';};

    function equipmentRows(equipos,tickets){
      if(!equipos.length)return '<tr><td colspan="10" class="mg-empty">Sin equipos</td></tr>';
      return equipos.map(e=>{
        const equipoKey=String(e.numero_equipo||'').trim();
        const equipoCodes=[];
        if(Number(e.es_critico_periodo||0)===1) equipoCodes.push('CRITICO');
        if(isStopped(e)) equipoCodes.push('NO_FUNCIONANDO_PROYECTO');
        const equipoCell=equipoKey?renderIdentifierVisual(equipoCodes,equipoKey):'—';
        return '<tr class="mg-project-equipment-row mg-clickable-row" data-equipo="'+esc(equipoKey)+'" data-is-stopped="'+(isStopped(e)?'1':'0')+'" tabindex="0" role="button">'+
          '<td>'+equipoCell+'</td><td>'+esc(e.identificacion_sitio)+'</td><td>'+esc(e.estado_operativo)+'</td><td>'+esc(e.fallas_anio||0)+'</td><td>'+esc(e.resp_blt_anio||0)+'</td><td>'+fmtDate(e.ultimo_blt)+'</td><td>'+esc(e.resp_cliente_anio||0)+'</td><td>'+fmtDate(e.ultimo_cliente)+'</td><td>'+fmtMtbc(e.mtbc_anio)+'</td><td>'+fmtMtbc(e.mtbc_365)+'</td></tr>';
      }).join('');
    }

    function groupedTicketRows(tickets,equipos){
      if(!tickets.length)return '<tr><td colspan="16" class="mg-empty">Sin tickets para el año seleccionado.</td></tr>';
      const normalizeEquipmentKey=value=>String(value||'').trim().toUpperCase();
      const equipmentRefs=new Map((equipos||[]).map(e=>[
        normalizeEquipmentKey(e.numero_equipo||e.codigo_equipo||e.equipo),
        String(e.identificacion_sitio||e.referencia_en_sitio||e.referencia_sitio||e.referencia_en_zona_operativa||e.referencia||'').trim()
      ]));
      const groups=new Map();
      tickets.forEach(ticket=>{
        const key=String(ticket.codigo_equipo||ticket.equipo||'Sin equipo').trim()||'Sin equipo';
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(ticket);
      });
      return Array.from(groups.entries()).map(([equipo,rows],groupIndex)=>{
        const reference=String(rows[0]?.identificacion_sitio||'').trim()||equipmentRefs.get(normalizeEquipmentKey(equipo))||'';
        const groupId='mg-ticket-equipment-'+groupIndex;
        const referenceHtml=reference?'<small class="mg-ticket-group-reference">'+esc(reference)+'</small>':'';
        const header='<tr class="mg-ticket-group" data-ticket-group-toggle="'+groupId+'" tabindex="0" role="button" aria-expanded="false"><td colspan="16"><div class="mg-ticket-group-header"><div class="mg-ticket-group-equipment"><span class="mg-ticket-group-chevron">▾</span><span><strong>Equipo: '+esc(equipo)+'</strong>'+referenceHtml+'</span></div><span class="mg-ticket-group-count">'+rows.length+' ticket(s)</span></div></td></tr>';
        const body=rows.map(t=>{
          const ticketId=String(t.ticket||t.folio||'').trim();
          return '<tr class="mg-clickable-row mg-ticket-group-row" data-ticket-group="'+groupId+'" data-ticket="'+esc(ticketId)+'" tabindex="0" role="button" hidden>'+
            '<td>'+renderIdentifierVisual(visualCodesTicket(t),ticketId)+'</td><td>'+fmtDate(t.fecha_reporte)+'</td><td>'+esc(fmtTime(t.h_reporte))+'</td><td>'+esc(t.estado_ticket||t.estado)+'</td><td>'+esc(t.descripcion||t.asunto)+'</td><td>'+esc(t.estatus_equipo_ir)+'</td><td>'+fmtDate(t.fecha_llegada)+'</td><td>'+esc(fmtTime(t.h_llegada))+'</td><td>'+esc(fmtDuration(t.tiempo_llegada))+'</td><td>'+fmtDate(t.fecha_cierre)+'</td><td>'+esc(fmtTime(t.h_solucion))+'</td><td>'+esc(fmtDuration(t.tiempo_solucion))+'</td><td>'+esc(t.estatus_equipo_final)+'</td><td>'+esc(t.causa||t.causa_falla)+'</td><td>'+esc(t.accion_en_cierre)+'</td><td>'+esc(normalizeResponsibility(t.responsabilidad))+'</td></tr>';
        }).join('');
        return header+body;
      }).join('');
    }

    async function load(year){
      selectedYear=Number(year)||currentYear;
      const data=await fetchJson('/api/proyectos/detalle/'+encodeURIComponent(proyecto)+'?anio_tickets='+encodeURIComponent(selectedYear));
      const p=data.proyecto||data.data?.proyecto||{};
      const photoProjectId=String(p.proyecto_busqueda||p.proyecto_codigo||p.proyecto||proyecto).trim();
      const photoResponse=photoProjectId?await optionalJson('/api/portafolio/proyectos/'+encodeURIComponent(photoProjectId)+'/fotografias'):null;
      const photoRow=photoResponse?(photoResponse.data||photoResponse):{};
      const photos=projectPhotos(photoRow,{photoDomain:PROJECT_PHOTO_DOMAIN_UNI});
      const principalUrl=projectPrincipalUrl(photoRow,photos);
      const equipos=data.equipos||data.data?.equipos||[];
      const tickets=data.tickets||data.data?.tickets||[];
      const years=Array.from(new Set((data.ticket_years||[]).map(Number).filter(Boolean).concat([selectedYear]))).sort((a,b)=>b-a);
      registerTickets(tickets);
      const metrics=data.project_metrics||{};
      const distributions=data.project_distributions||{};
      const general=[['Ciudad',p.ciudad],['Estado',p.estado],['Estatus Serv.',p.estatus_servicio],['Zona Op.',p.zona_operativa||p.zona],['Dirección',p.direccion],['Superintendente',p.superintendente],['Supervisor',p.supervisor_zona||p.supervisor]];
      const kpi=(label,value,icon,tone,subtitle)=>'<article class="mg-project-kpi mg-project-kpi-'+esc(tone)+'"><span class="mg-project-kpi-icon" aria-hidden="true">'+esc(icon)+'</span><strong>'+esc(value||0)+'</strong><span>'+esc(label)+'</span>'+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</article>';
      const money=v=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(v)||0);
      const gestionCreditoId=Number(metrics.gestion_credito_id||0);
      const deudaNoVerificada=metrics.adeudo_verificado===false||metrics.adeudo_es_parcial===true;
      const debtSubtitleByKind={gc:'Abrir Gestión de Crédito',mp:'Abrir Mantenimiento Preventivo',va:'Abrir Venta Adicional'};
      const debtKpi=(kind,label,value,icon,tone)=>{const clickable=gestionCreditoId>0&&!deudaNoVerificada;const subtitle=deudaNoVerificada?'Importe bloqueado por validación':(clickable?debtSubtitleByKind[kind]:'Sin Gestión de Crédito relacionada');return '<article class="mg-project-kpi mg-project-kpi-'+esc(tone)+(clickable?' mg-project-kpi-link':'')+'"'+(clickable?' data-project-gc-id="'+esc(gestionCreditoId)+'" data-project-debt-kind="'+esc(kind)+'" tabindex="0" role="button"':'')+'><span class="mg-project-kpi-icon" aria-hidden="true">'+esc(icon)+'</span><strong>'+esc(deudaNoVerificada?'No verificado':money(value))+'</strong><span>'+esc(label)+'</span><small>'+esc(subtitle)+'</small></article>';};
      const debtWarning=deudaNoVerificada?'<p class="mg-project-debt-warning" role="status">⚠️ '+esc(metrics.adeudo_advertencia||'No fue posible verificar de forma segura los importes de Cobranza United.')+'</p>':'';
      const debtKpis=debtWarning+'<div class="mg-project-kpis cols-3">'+debtKpi('gc','Adeudo Total',metrics.adeudo_total,'💰','red')+debtKpi('mp','Adeudo MP',metrics.adeudo_mp,'🧾','amber')+debtKpi('va','Adeudo VA',metrics.adeudo_va,'➕','indigo')+'</div>';
      const criticalPeriodSubtitle='≥ '+esc(metrics.criticos_min_fallas||3)+' fallas BLT · '+esc(metrics.criticos_periodo_dias||35)+' días';
      const equipmentKpis='<div class="mg-project-kpis cols-3">'+kpi('Equipos activos',metrics.equipos_activos,'🛠️','green','Portafolio activo')+kpi('Equipos detenidos',metrics.equipos_detenidos,'⛔','red','No funcionando')+kpi('Críticos del período',metrics.equipos_criticos_periodo,'💥','indigo',criticalPeriodSubtitle)+'</div>';
      const callKpis='<div class="mg-project-kpis cols-4">'+kpi('Total de llamadas',metrics.llamadas_total_anio,'☎️','blue','Año actual')+kpi('Resp. BLT',metrics.llamadas_blt_anio,'🔧','indigo','Año actual')+kpi('Resp. Cliente',metrics.llamadas_cliente_anio,'👤','cyan','Año actual')+kpi('Sin responsable',metrics.llamadas_sin_responsable_anio,'❓','slate','Año actual')+'</div>';
      const mtbcKpis='<div class="mg-project-kpis cols-2">'+kpi('MTBC Año Actual',fmtMtbc(p.mtbc_anio),'📈','indigo','Días transcurridos × equipos con falla BLT ÷ fallas BLT')+kpi('MTBC U365',fmtMtbc(p.mtbc_365),'📅','slate','365 × equipos con falla BLT ÷ fallas BLT')+'</div>';
      const ringPalette=['#1B4FD8','#238B45','#D7A514','#C83B3B','#7C3AED','#0891B2','#EA580C','#64748B','#BE185D','#0F766E','#4F46E5','#65A30D'];
      const ringCard=(title,items,total)=>{const rows=(items||[]).filter(item=>Number(item.total)>0);let acc=0;const sum=Number(total)||rows.reduce((a,b)=>a+Number(b.total||0),0);const stops=rows.map((item,index)=>{const start=sum?acc/sum*360:0;acc+=Number(item.total||0);const end=sum?acc/sum*360:0;return ringPalette[index%ringPalette.length]+' '+start+'deg '+end+'deg';});const bg=stops.length?'conic-gradient('+stops.join(',')+')':'#E2E8F0';const legend=rows.map((item,index)=>'<div class="mg-project-ring-item"><span class="mg-project-ring-dot" style="background:'+ringPalette[index%ringPalette.length]+'"></span><span class="mg-project-ring-label" title="'+esc(item.label)+'">'+esc(item.label)+'</span><span class="mg-project-ring-value">'+esc(item.total)+'</span></div>').join('')||'<div class="mg-empty">Sin llamadas</div>';return '<article class="mg-project-ring-card"><h4>'+esc(title)+'</h4><div class="mg-project-ring-layout"><div class="mg-project-ring" style="background:'+bg+'"><span class="mg-project-ring-center">'+esc(sum)+'</span></div><div class="mg-project-ring-legend">'+legend+'</div></div></article>';};
      const rings='<div class="mg-project-rings">'+ringCard('Total de llamadas',distributions.total_responsabilidad,metrics.llamadas_total_anio)+ringCard('Resp. BLT por equipo',distributions.blt_por_equipo,metrics.llamadas_blt_anio)+ringCard('Resp. Cliente por equipo',distributions.cliente_por_equipo,metrics.llamadas_cliente_anio)+'</div>';
      const yearOptions=years.map(y=>'<option value="'+y+'" '+(y===selectedYear?'selected':'')+'>'+y+'</option>').join('');
      const proyectoVisible=projectNameDisplay(p.proyecto_nombre||p.nombre_publico||p.proyecto||proyecto);
      const proyectoCodigoVisible=projectNameDisplay(p.proyecto||proyecto);
      const coverHtml=projectPhotoCoverHtml(principalUrl);
      const generalOverview=[['Proyecto',proyectoVisible],['Código',proyectoCodigoVisible]].concat(general);
      const overview='<div class="mg-project-overview '+(coverHtml?'':'no-photo')+'">'+coverHtml+'<section class="mg-detail-section"><h3>Información general del proyecto</h3>'+grid(generalOverview)+'</section></div>';
      show('Proyecto · '+proyectoVisible,proyectoCodigoVisible,
        overview+
        '<section class="mg-detail-section"><h3>Indicadores del Proyecto</h3><div class="mg-project-dashboard">'+equipmentKpis+callKpis+debtKpis+mtbcKpis+rings+'</div></section>'+
        '<section class="mg-detail-section"><h3>Equipos del Proyecto</h3>'+legendHostVisual(['CRITICO','NO_FUNCIONANDO_PROYECTO'])+'<div class="mg-table-wrap"><table class="mg-table mg-project-equipment-table"><thead><tr><th>Equipo</th><th>Referencia</th><th>Operativo</th><th>Fallas al año</th><th>Resp BLT</th><th>Resp. BLT Última</th><th>Resp. Cliente</th><th>Última Resp. Cliente</th><th>MTBC Año</th><th>MTBC U365</th></tr></thead><tbody>'+equipmentRows(equipos,tickets)+'</tbody></table></div></section>'+
        '<section class="mg-detail-section"><div class="mg-section-toolbar"><h3>Tickets del Proyecto</h3><label>Año <select id="mg-project-ticket-year">'+yearOptions+'</select></label></div>'+legendHostVisual(['CRITICO','ATRAPADO','FILTRACION','VOLTAJE','NO_FUNCIONANDO','FUERA_SLA'])+'<div class="mg-table-wrap"><table class="mg-table mg-project-ticket-table"><thead><tr><th>No. ticket</th><th>Fecha Rep</th><th>Hora Rep</th><th>Estado</th><th>Asunto</th><th>Estatus inicial</th><th>F. Llegada</th><th>H. Llegada</th><th>T. Llegada</th><th>F. Solución</th><th>H. Solución</th><th>T. Solución</th><th>Estatus final</th><th>Causa</th><th>Acción en cierre</th><th>Resp.</th></tr></thead><tbody>'+groupedTicketRows(tickets)+'</tbody></table></div></section>');
      const detailRoot=document.getElementById('mg-detail-body');
      bindLinks(detailRoot);
      bindProjectPhotoCover(detailRoot,{projectId:photoProjectId,projectName:proyectoVisible,photos,principalUrl,photoDomain:PROJECT_PHOTO_DOMAIN_UNI});
      detailRoot.querySelectorAll('[data-project-debt-kind][data-project-gc-id]').forEach(card=>{
        const openDebtDetail=async()=>{
          const id=Number(card.getAttribute('data-project-gc-id')||0);
          const kind=String(card.getAttribute('data-project-debt-kind')||'gc');
          if(!(id>0)||!window.ManttoRouter||typeof window.ManttoRouter.go!=='function'||card.dataset.loading==='1')return;
          if(kind==='gc'){
            window.ManttoRouter.go('cobranza-uni-estados-cuenta',{id_gc:id,id:id,proyecto:proyecto,source:'detalle_proyecto'});
            return;
          }
          card.dataset.loading='1';
          try{
            const detail=await fetchJson('/api/cobranza-uni/gestion-credito/'+encodeURIComponent(id)+'/detalle');
            const rows=kind==='mp'?(Array.isArray(detail.mantenimiento_preventivo)?detail.mantenimiento_preventivo:[]):(Array.isArray(detail.venta_adicional)?detail.venta_adicional:[]);
            const target=rows.find(item=>Number(kind==='mp'?item&&item.id_dmp:item&&item.id_pc)>0);
            if(!target)throw new Error(kind==='mp'?'No existe Mantenimiento Preventivo relacionado.':'No existe Venta Adicional relacionada.');
            if(kind==='mp'){
              const targetId=Number(target.id_dmp);
              window.ManttoRouter.go('cobranza-uni-mp-pro',{id_dmp:targetId,id:targetId,proyecto:proyecto,source:'detalle_proyecto'});
            }else{
              const targetId=Number(target.id_pc);
              window.ManttoRouter.go('cobranza-uni-aditivas',{id_pc:targetId,id:targetId,proyecto:proyecto,source:'detalle_proyecto'});
            }
          }catch(error){
            alert(error&&error.message?error.message:'No fue posible abrir el detalle relacionado.');
          }finally{
            delete card.dataset.loading;
          }
        };
        card.addEventListener('click',openDebtDetail);
        card.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();openDebtDetail();}});
      });
      detailRoot.querySelectorAll('.mg-clickable-row').forEach(row=>row.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();row.click();}}));
      const ticketGroupHeaders=Array.from(detailRoot.querySelectorAll('[data-ticket-group-toggle]'));
      const openTicketGroup=groupId=>{
        const activeHeader=ticketGroupHeaders.find(header=>header.getAttribute('data-ticket-group-toggle')===groupId);
        const shouldOpen=activeHeader&&activeHeader.getAttribute('aria-expanded')!=='true';
        ticketGroupHeaders.forEach(header=>{
          const isOpen=shouldOpen&&header===activeHeader;
          header.setAttribute('aria-expanded',isOpen?'true':'false');
          header.classList.toggle('is-open',isOpen);
        });
        detailRoot.querySelectorAll('[data-ticket-group]').forEach(row=>{
          row.hidden=!shouldOpen||row.getAttribute('data-ticket-group')!==groupId;
        });
      };
      ticketGroupHeaders.forEach(header=>{
        const activate=()=>openTicketGroup(header.getAttribute('data-ticket-group-toggle'));
        header.addEventListener('click',activate);
        header.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();activate();}});
      });
      const initialTicketGroup=ticketGroupHeaders.find(header=>header.getAttribute('aria-expanded')==='true');
      if(initialTicketGroup)openTicketGroup(initialTicketGroup.getAttribute('data-ticket-group-toggle'));
      const yearSelect=detailRoot.querySelector('#mg-project-ticket-year');
      if(yearSelect)yearSelect.addEventListener('change',()=>load(yearSelect.value).catch(e=>show('Proyecto',proyecto,'<div class="mg-empty">Error: '+esc(e.message)+'</div>')));
    }

    try{await load(selectedYear);}catch(e){show('Proyecto',proyecto,'<div class="mg-empty">Error: '+esc(e.message)+'</div>');}
  }
  function hasValue(v){
    return v !== null && v !== undefined && String(v).trim() !== '' && String(v).trim() !== '—';
  }
  function compactRow(items){
    return (items || []).filter(([,v])=>hasValue(v));
  }
  function compactTable(items, emptyText){
    const visible=compactRow(items);
    if(!visible.length) return '<div class="mg-empty">'+esc(emptyText || 'Sin información disponible.')+'</div>';
    return '<div class="mg-compact-table-wrap"><table class="mg-compact-table"><thead><tr>'+visible.map(([k])=>'<th>'+esc(k)+'</th>').join('')+'</tr></thead><tbody><tr>'+visible.map(([,v])=>'<td>'+esc(v)+'</td>').join('')+'</tr></tbody></table></div>';
  }
  function progressDetailTable(items){
    const visible=compactRow(items);
    if(!visible.length) return '<div class="mg-empty">Sin información registrada para esta etapa.</div>';
    return compactTable(visible);
  }
  function progressItem(key,label,value,detailHtml,clickable){
    const pct=toPct(value);
    const inner='<div class="mg-progress-label-row"><span class="mg-progress-label">'+esc(label)+(clickable?' <span class="mg-progress-chevron">▼</span>':'')+'</span><span class="mg-progress-percent">'+pct+'%</span></div><div class="mg-progress-track"><div class="mg-progress-fill '+key+'" style="width:'+pct+'%"></div></div>';
    if(!clickable) return '<div class="mg-progress-item">'+inner+'</div>';
    return '<div class="mg-progress-item" data-progress-item="'+esc(key)+'"><button type="button" class="mg-progress-button" data-progress-toggle="'+esc(key)+'" aria-expanded="false">'+inner+'</button><div class="mg-progress-detail">'+detailHtml+'</div></div>';
  }
  function bindProgressAccordions(root){
    (root || document).querySelectorAll('[data-progress-toggle]').forEach(button=>button.addEventListener('click',()=>{
      const current=button.closest('[data-progress-item]');
      const wasOpen=current.classList.contains('is-open');
      (root || document).querySelectorAll('[data-progress-item]').forEach(item=>{
        item.classList.remove('is-open');
        const btn=item.querySelector('[data-progress-toggle]');
        if(btn) btn.setAttribute('aria-expanded','false');
      });
      if(!wasOpen){
        current.classList.add('is-open');
        button.setAttribute('aria-expanded','true');
      }
    }));
  }
  async function openEquipo_uni(codigo){
    codigo = String(codigo || '').trim(); if(!codigo || codigo === '—') return;
    if(!currentDetailMatches('equipo', codigo) && navigate('equipo', codigo)) return;
    const currentYear=cdmxYear();
    let selectedYear=currentYear;
    let activeFilter='all';
    show('Equipo', codigo, '<div class="mg-empty">Cargando detalle del equipo...</div>');

    const fmtTime=v=>{if(!v)return '—';const value=String(v).trim();const match=value.match(/(?:T|\s)(\d{2}:\d{2})(?::\d{2})?/);if(match)return match[1];const plain=value.match(/^(\d{1,2}:\d{2})/);return plain?plain[1]:value;};
    const fmtDuration=v=>{if(v===null||v===undefined||String(v).trim()==='')return '—';const n=Number(v);return Number.isFinite(n)?(Math.round(n*10)/10)+' h':String(v);};
    const fmtMtbc=v=>{if(v===null||v===undefined||String(v).trim()==='')return '—';const n=Number(v);return Number.isFinite(n)?(Math.round(n*1000)/1000)+' d':String(v);};
    const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
    const ticketBlob=t=>normalize([t.descripcion,t.asunto,t.causa,t.causa_falla,t.accion_en_cierre].filter(Boolean).join(' '));
    const ticketStatus=t=>normalize(t.estado_ticket||t.estado);
    const filterMatch=(t,key)=>{
      if(key==='all')return true;
      if(key==='closed')return ticketStatus(t).includes('CERR');
      if(key==='open')return ticketStatus(t).includes('ABIER');
      if(key==='progress')return !ticketStatus(t).includes('CERR')&&!ticketStatus(t).includes('ABIER');
      if(key==='water')return ['FILTRACION','AGUA','INUNDACION','GOTERA'].some(v=>ticketBlob(t).includes(v));
      if(key==='trapped')return ['ATRAPADO','ATRAPADA','ENCERRADO','ENCERRADA','RESCATE'].some(v=>ticketBlob(t).includes(v));
      if(key==='voltage')return ['VOLTAJE','FALLA ELECTRICA','SIN ENERGIA','APAGON'].some(v=>ticketBlob(t).includes(v));
      if(key==='blt')return normalize(t.responsabilidad).includes('BLT');
      if(key==='client')return normalize(t.responsabilidad).includes('CLIENTE');
      return true;
    };
    const monthLabel=key=>{const [y,m]=String(key).split('-').map(Number);return new Intl.DateTimeFormat('es-MX',{month:'short',year:'2-digit',timeZone:'UTC'}).format(new Date(Date.UTC(y,m-1,1,12))).replace('.','');};
    const lineChart=(title,subtitle,rows,keys)=>{
      const map=new Map((rows||[]).map(r=>[String(r.mes),Number(r.total||0)]));
      const vals=keys.map(k=>map.get(k)||0);
      const max=Math.max(1,...vals);
      const w=620,h=205,left=34,right=12,top=14,bottom=50;
      const cw=w-left-right,ch=h-top-bottom;
      const pts=vals.map((v,i)=>{
        const x=left+(keys.length===1?cw/2:(i*cw/(keys.length-1)));
        const y=top+ch-(v/max*ch);
        return{x,y,v,key:keys[i]};
      });
      const tickValues=max<=4
        ?Array.from({length:max+1},(_,i)=>i)
        :Array.from(new Set([0,.25,.5,.75,1].map(f=>Math.round(max*f))));
      const lines=tickValues.map(value=>{
        const y=top+ch-(value/max*ch);
        return '<line class="grid" x1="'+left+'" y1="'+y+'" x2="'+(w-right)+'" y2="'+y+'"/><text class="axis-label" x="2" y="'+(y+3)+'">'+value+'</text>';
      }).join('');
      const labels=pts.map(p=>'<text class="axis-label" text-anchor="end" x="'+p.x+'" y="'+(h-10)+'" transform="rotate(-35 '+p.x+' '+(h-10)+')">'+esc(monthLabel(p.key))+'</text>').join('');
      const points=pts.map(p=>'<circle class="point" cx="'+p.x+'" cy="'+p.y+'" r="4"><title>'+esc(monthLabel(p.key))+': '+p.v+'</title></circle>').join('');
      return '<article class="mg-line-chart"><h4>'+esc(title)+'</h4><p>'+esc(subtitle)+'</p><svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(title)+'">'+lines+'<polyline class="line" points="'+pts.map(p=>p.x+','+p.y).join(' ')+'"/>'+points+labels+'</svg></article>';
    };
    const ticketRows=(tickets,year,availableYears)=>{
      const rows=tickets.map(t=>{const id=String(t.ticket||t.folio||'').trim();const ticketCodes=visualCodesTicket(t);return '<tr class="mg-clickable-row mg-equipment-ticket-row" data-ticket="'+esc(id)+'" tabindex="0" role="button"><td>'+renderIdentifierVisual(ticketCodes,id)+'</td><td>'+fmtDate(t.fecha_reporte)+'</td><td>'+esc(fmtTime(t.h_reporte))+'</td><td>'+esc(t.estado_ticket||t.estado)+'</td><td>'+esc(t.descripcion||t.asunto)+'</td><td>'+esc(t.estatus_equipo_ir)+'</td><td>'+fmtDate(t.fecha_llegada)+'</td><td>'+esc(fmtTime(t.h_llegada))+'</td><td>'+esc(fmtDuration(t.tiempo_llegada))+'</td><td>'+fmtDate(t.fecha_cierre)+'</td><td>'+esc(fmtTime(t.h_solucion))+'</td><td>'+esc(fmtDuration(t.tiempo_solucion))+'</td><td>'+esc(t.estatus_equipo_final)+'</td><td>'+esc(t.causa||t.causa_falla)+'</td><td>'+esc(t.accion_en_cierre)+'</td><td>'+esc(t.responsabilidad)+'</td></tr>';}).join('');
      if(rows)return rows;
      const latest=(availableYears||[]).find(y=>Number(y)!==Number(year));
      const extra=latest?' Último año con información: '+latest+'.':'';
      return '<tr><td colspan="16" class="mg-empty">Sin tickets registrados en '+esc(year)+'.'+esc(extra)+'</td></tr>';
    };

    function exportEquipmentArchivePdf(equipment, tickets, year, metrics, data, currentKeys, u365Keys, u365Subtitle){
      if(!window.jspdf || !window.jspdf.jsPDF){
        alert('jsPDF no está disponible.');
        return;
      }
      const doc=new window.jspdf.jsPDF({orientation:'landscape',unit:'pt',format:'letter'});
      if(typeof doc.autoTable!=='function'){
        alert('jsPDF AutoTable no está disponible.');
        return;
      }
      const rows=Array.isArray(tickets)?tickets:[];
      const equipmentCode=equipment.numero_equipo||codigo;
      const projectName=projectNameDisplay(equipment.proyecto||'—');
      const pageWidth=doc.internal.pageSize.getWidth();
      const pageHeight=doc.internal.pageSize.getHeight();
      const margin=32;
      const contentWidth=pageWidth-margin*2;
      const colors={navy:'#0D2E6E',blue:'#1B4FD8',cyan:'#0284C7',green:'#16A34A',amber:'#D97706',red:'#DC2626',indigo:'#4338CA',slate:'#64748B',light:'#EFF6FF',border:'#CBD5E1',text:'#1E293B'};
      const hexToRgb=hex=>{const value=String(hex).replace('#','');return [parseInt(value.slice(0,2),16),parseInt(value.slice(2,4),16),parseInt(value.slice(4,6),16)];};
      const setColor=(method,hex)=>doc[method].apply(doc,hexToRgb(hex));
      const addPageIfNeeded=(y,height)=>{if(y+height>pageHeight-40){doc.addPage();return margin;}return y;};
      const canvasImage=(canvas,x,y,w,h)=>doc.addImage(canvas.toDataURL('image/png'),'PNG',x,y,w,h,undefined,'FAST');
      const makeCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
      const wrapCanvasText=(ctx,text,x,y,maxWidth,lineHeight,maxLines)=>{
        const words=String(text==null||text===''?'—':text).split(/\s+/);let line='',lines=[];
        words.forEach(word=>{const test=line?line+' '+word:word;if(ctx.measureText(test).width>maxWidth&&line){lines.push(line);line=word;}else line=test;});
        if(line)lines.push(line);if(maxLines&&lines.length>maxLines){lines=lines.slice(0,maxLines);lines[maxLines-1]=lines[maxLines-1].replace(/\s+\S*$/,'')+'…';}
        lines.forEach((item,index)=>ctx.fillText(item,x,y+index*lineHeight));return lines.length;
      };
      const drawSectionTitle=(title,y)=>{y=addPageIfNeeded(y,30);setColor('setFillColor',colors.light);doc.roundedRect(margin,y,contentWidth,24,5,5,'F');setColor('setTextColor',colors.navy);doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text(title,margin+10,y+16);return y+32;};
      const kpiCanvas=()=>{
        const items=[
          ['✅','Total cerrados',metrics.cerrados||0,'Año actual',colors.green],['🛠️','Total en curso',metrics.en_curso||0,'Año actual',colors.amber],['📂','Total abiertos',metrics.abiertos||0,'Año actual',colors.cyan],['💧','Con filtración',metrics.filtracion||0,'Año actual',colors.cyan],['🚨','Atrapados',metrics.atrapados||0,'Año actual',colors.red],
          ['⚡','Por voltaje',metrics.voltaje||0,'Año actual',colors.indigo],['⏱️','Total en SLA',metrics.en_sla||0,'Llegada ≤ 4 h · solución ≤ 24 h',colors.green],['🚐','Prom. T. llegada',fmtDuration(metrics.promedio_llegada),'Año actual',colors.cyan],['🔧','Prom. T. solución',fmtDuration(metrics.promedio_solucion),'Año actual',colors.blue],['📈','MTBC año actual',fmtMtbc(metrics.mtbc_anio),'Días del año ÷ fallas BLT',colors.indigo],['📅','MTBC U365',fmtMtbc(metrics.mtbc_u365),'365 ÷ fallas BLT',colors.slate]
        ];
        const c=makeCanvas(1500,510),ctx=c.getContext('2d');ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,c.width,c.height);
        const layouts=[[5,0,5],[4,5,9],[2,9,11]];let y=10;
        layouts.forEach(([cols,a,b],rowIndex)=>{const gap=12;const cardW=(c.width-20-gap*(cols-1))/cols;const cardH=rowIndex===2?145:155;items.slice(a,b).forEach((item,i)=>{const x=10+i*(cardW+gap);ctx.fillStyle=item[4];ctx.beginPath();ctx.roundRect(x,y,cardW,cardH,18);ctx.fill();ctx.textAlign='center';ctx.fillStyle='#FFFFFF';ctx.font='30px "Segoe UI Emoji", Arial';ctx.fillText(item[0],x+cardW/2,y+38);ctx.font='bold 34px Arial';ctx.fillText(String(item[2]),x+cardW/2,y+78);ctx.font='bold 17px Arial';wrapCanvasText(ctx,item[1].toUpperCase(),x+cardW/2,y+105,cardW-24,19,2);ctx.font='14px Arial';ctx.globalAlpha=.82;wrapCanvasText(ctx,item[3],x+cardW/2,y+135,cardW-24,17,2);ctx.globalAlpha=1;});y+=cardH+12;});return c;
      };
      const responsibilityCanvas=()=>{
        const items=[['Resp. BLT',Number(metrics.resp_blt_anio||0),colors.blue],['Resp. Cliente',Number(metrics.resp_cliente_anio||0),colors.cyan],['Sin responsable',Number(metrics.sin_responsabilidad_anio||0),colors.slate]];
        const total=items.reduce((sum,item)=>sum+item[1],0);const c=makeCanvas(1000,300),ctx=c.getContext('2d');ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle=colors.navy;ctx.font='bold 24px Arial';ctx.fillText('Responsabilidad de llamadas · Año actual',24,34);
        let start=-Math.PI/2;items.forEach(item=>{const angle=total?item[1]/total*Math.PI*2:0;ctx.beginPath();ctx.moveTo(180,165);ctx.arc(180,165,105,start,start+angle);ctx.closePath();ctx.fillStyle=item[2];ctx.fill();start+=angle;});ctx.beginPath();ctx.arc(180,165,58,0,Math.PI*2);ctx.fillStyle='#FFFFFF';ctx.fill();ctx.textAlign='center';ctx.fillStyle=colors.navy;ctx.font='bold 34px Arial';ctx.fillText(String(total),180,165);ctx.font='bold 14px Arial';ctx.fillStyle=colors.slate;ctx.fillText('TOTAL LLAMADAS',180,188);ctx.textAlign='left';items.forEach((item,i)=>{const y=105+i*55;ctx.fillStyle=item[2];ctx.beginPath();ctx.arc(430,y,9,0,Math.PI*2);ctx.fill();ctx.fillStyle=colors.text;ctx.font='20px Arial';ctx.fillText(item[0],452,y+7);ctx.fillStyle=colors.navy;ctx.font='bold 22px Arial';ctx.fillText(String(item[1]),820,y+7);});return c;
      };
      const chartCanvas=(title,subtitle,chartRows,keys)=>{
        const c=makeCanvas(1000,380),ctx=c.getContext('2d');ctx.fillStyle='#FFFFFF';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle=colors.navy;ctx.font='bold 23px Arial';ctx.fillText(title,24,34);ctx.fillStyle=colors.slate;ctx.font='16px Arial';ctx.fillText(subtitle,24,58);const map=new Map((chartRows||[]).map(r=>[String(r.mes),Number(r.total||0)]));const vals=keys.map(k=>map.get(k)||0);const max=Math.max(1,...vals);const left=65,right=25,top=82,bottom=72,w=c.width-left-right,h=c.height-top-bottom;ctx.strokeStyle='#E2E8F0';ctx.lineWidth=1;for(let i=0;i<=4;i++){const y=top+h*i/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(left+w,y);ctx.stroke();ctx.fillStyle=colors.slate;ctx.font='13px Arial';ctx.textAlign='right';ctx.fillText(String(Math.round(max*(4-i)/4)),left-10,y+5);}ctx.strokeStyle=colors.blue;ctx.lineWidth=4;ctx.beginPath();vals.forEach((v,i)=>{const x=left+(keys.length===1?w/2:i*w/(keys.length-1));const y=top+h-(v/max*h);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});ctx.stroke();vals.forEach((v,i)=>{const x=left+(keys.length===1?w/2:i*w/(keys.length-1));const y=top+h-(v/max*h);ctx.fillStyle='#FFFFFF';ctx.strokeStyle=colors.blue;ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.save();ctx.translate(x,c.height-45);ctx.rotate(-.55);ctx.fillStyle=colors.slate;ctx.font='12px Arial';ctx.textAlign='right';ctx.fillText(monthLabel(keys[i]),0,0);ctx.restore();});return c;
      };
      const ticketWithEmojis=t=>{
        const ticket=String((t&&(t.ticket||t.folio))||'—');
        if(!window.EstadosVisuales_gnral||typeof window.EstadosVisuales_gnral.codesForTicket!=='function')return ticket;
        try{const codes=window.EstadosVisuales_gnral.codesForTicket(t||{});const emojis=codes.map(code=>window.EstadosVisuales_gnral.emoji(code,'')).filter(Boolean).join(' ');return emojis?emojis+' '+ticket:ticket;}catch(_error){return ticket;}
      };

      setColor('setTextColor',colors.navy);doc.setFont('helvetica','bold');doc.setFontSize(18);doc.text('ARCHIVO DEL EQUIPO',pageWidth/2,36,{align:'center'});doc.setFontSize(15);doc.text(String(equipmentCode),pageWidth/2,58,{align:'center'});doc.setFontSize(10);setColor('setTextColor',colors.text);doc.text('Proyecto: '+String(projectName),pageWidth/2,76,{align:'center'});
      let y=92;
      y=drawSectionTitle('Detalle del Equipo',y);
      const detailRows=[
        ['Ciudad',equipment.ciudad],['Estado',equipment.estado],['Estatus Serv.',equipment.estatus_servicio],['Zona Op.',equipment.zona_operativa||equipment.zona],['Dirección',equipment.direccion],['Fecha instalación',fmtDate(equipment.fecha_instalacion)],['Fecha entrega',fmtDate(equipment.fecha_entrega)],['Término garantía',fmtDate(equipment.termino_garantia)],['Fecha recepción mantenimiento',fmtDate(equipment.fecha_recepcion_mantenimiento)],['Mes inicio gratuitos',equipment.mes_inicio_gratuitos],['Mes término gratuitos',equipment.mes_termino_gratuitos],['Mes objetivo inicio cobranza',equipment.mes_objetivo_inicio_cobranza],['Fecha ingreso portafolio',fmtDate(equipment.fecha_ingreso_portafolio)],['Superintendente',equipment.superintendente],['Supervisor',equipment.supervisor_zona||equipment.supervisor]
      ];
      const detailBody=[];for(let i=0;i<detailRows.length;i+=3){const row=[];for(let j=0;j<3;j++){const item=detailRows[i+j]||['',''];row.push(item[0]);row.push(item[1]==null||item[1]===''?'—':String(item[1]));}detailBody.push(row);}
      doc.autoTable({startY:y,body:detailBody,theme:'grid',styles:{fontSize:7.2,cellPadding:3,valign:'middle',overflow:'linebreak'},columnStyles:{0:{fontStyle:'bold',textColor:hexToRgb(colors.slate),cellWidth:74},1:{cellWidth:151},2:{fontStyle:'bold',textColor:hexToRgb(colors.slate),cellWidth:74},3:{cellWidth:151},4:{fontStyle:'bold',textColor:hexToRgb(colors.slate),cellWidth:74},5:{cellWidth:151}},margin:{left:margin,right:margin},alternateRowStyles:{fillColor:[248,250,252]}});
      y=doc.lastAutoTable.finalY+14;y=drawSectionTitle('Indicadores del equipo',y);const kc=kpiCanvas();const kpiHeight=contentWidth*kc.height/kc.width;canvasImage(kc,margin,y,contentWidth,kpiHeight);y+=kpiHeight+12;y=addPageIfNeeded(y,215);const rc=responsibilityCanvas();canvasImage(rc,margin,y,contentWidth,contentWidth*rc.height/rc.width);y+=contentWidth*rc.height/rc.width+14;
      y=drawSectionTitle('Fallas BLT por mes',y);const cc1=chartCanvas('Año en curso',String(currentYear),data.fallas_blt_mes_anio||[],currentKeys);const cc2=chartCanvas('Bloque 365 días',u365Subtitle,data.fallas_blt_mes_u365||[],u365Keys);const chartGap=12,chartW=(contentWidth-chartGap)/2,chartH=chartW*cc1.height/cc1.width;y=addPageIfNeeded(y,chartH);canvasImage(cc1,margin,y,chartW,chartH);canvasImage(cc2,margin+chartW+chartGap,y,chartW,chartH);y+=chartH+16;
      y=drawSectionTitle('Tickets del Equipo',y);
      doc.autoTable({startY:y,head:[['No. Ticket','Estado','Fecha Reporte','Hora Reporte','Asunto','Estatus inicial','Fecha Llegada','Hora Llegada','T. llegada','Fecha Solución','Hora Solución','Estatus final','Causa','Acción cierre','Responsabilidad','Causa de falla']],body:rows.map(t=>[ticketWithEmojis(t),t.estado_ticket||t.estado,fmtDate(t.fecha_reporte),fmtTime(t.h_reporte),t.descripcion||t.asunto,t.estatus_equipo_ir,fmtDate(t.fecha_llegada),fmtTime(t.h_llegada),fmtDuration(t.tiempo_llegada),fmtDate(t.fecha_cierre),fmtTime(t.h_solucion),t.estatus_equipo_final,t.causa||t.causa_falla,t.accion_en_cierre,t.responsabilidad,t.causa_falla||t.causa]),styles:{fontSize:4.6,cellPadding:.8,overflow:'linebreak',valign:'middle',minCellWidth:1},headStyles:{fillColor:[13,46,110],textColor:[255,255,255]},alternateRowStyles:{fillColor:[239,246,255]},columnStyles:{0:{cellWidth:44},1:{cellWidth:32},2:{cellWidth:38},3:{cellWidth:30},4:{cellWidth:56},5:{cellWidth:44},6:{cellWidth:38},7:{cellWidth:30},8:{cellWidth:28,halign:'center'},9:{cellWidth:38},10:{cellWidth:30},11:{cellWidth:42},12:{cellWidth:58},13:{cellWidth:68},14:{cellWidth:48},15:{cellWidth:84}},margin:{left:margin,right:margin,bottom:32}});
      const count=doc.getNumberOfPages();for(let page=1;page<=count;page++){doc.setPage(page);doc.setFont('helvetica','normal');doc.setFontSize(7);setColor('setTextColor',colors.slate);doc.text('BLT NOW · United Elevadores',margin,pageHeight-18);doc.text('Página '+page+' de '+count,pageWidth-margin,pageHeight-18,{align:'right'});}
      const safe=String(equipmentCode).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'_');doc.save('Archivo_Equipo_'+safe+'_'+year+'_'+cdmxDate()+'.pdf');
    }

    function userTokens(){const u=window.ManttoAuth&&window.ManttoAuth.getUser?window.ManttoAuth.getUser():{};return [u.nombre,u.name,u.iniciales,u.initials,u.correo,u.email,u.puesto,u.rol,u.role,u.rol_nombre,u.role_name].map(normalize).filter(Boolean);}
    function isDirectorAllowed(){const u=window.ManttoAuth&&window.ManttoAuth.getUser?window.ManttoAuth.getUser():{};const containers=[u,u.permisos,u.permissions,u.permiso,u.access].filter(Boolean);const keys=['dashboard_operativo_confirmar','confirmar_servicio_operativo','operativo_confirmar_servicio','director_confirmar_servicio','puede_confirmar_operativo'];return userTokens().some(v=>v.includes('DIRECTOR'))&&containers.some(obj=>keys.some(k=>obj[k]===true||obj[k]===1||obj[k]==='1'||String(obj[k]).toLowerCase()==='true'));}
    function canConfirm(e){const assigned=[e.supervisor,e.superintendente].map(normalize).filter(Boolean);return assigned.some(name=>userTokens().some(token=>name===token||name.includes(token)||token.includes(name)))||isDirectorAllowed();}
    function serviceMonths(e){const storageKey='mantto_operativo_servicio_confirm_v1';let confirmations={};try{confirmations=JSON.parse(localStorage.getItem(storageKey)||'{}')||{};}catch(_e){}const items=[];for(let i=0;i<12;i++){const key=cdmxMonthOffset(-i,'_');const parts=key.split('_').map(Number);const d=new Date(Date.UTC(parts[0],parts[1]-1,1,12));const conf=confirmations[codigo+'__'+key];items.push({key,label:new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'}).format(d),conf});}return{storageKey,confirmations,items};}

    async function load(year){
      selectedYear=Number(year)||currentYear;
      const data=await fetchJson('/api/portafolio/equipos/'+encodeURIComponent(codigo)+'?anio_tickets='+encodeURIComponent(selectedYear));
      const e=data.data||data.mantenimiento||data.equipo||{};const tickets=Array.isArray(data.tickets)?data.tickets:[];const metrics=data.metrics||{};
      if(!e||!String(e.numero_equipo||'').trim()){show('Equipo',codigo,'<div class="mg-empty">Equipo no encontrado en Portafolio.</div>');return;}
      registerTickets(tickets);
      const years=Array.from(new Set((data.ticket_years||[]).map(Number).filter(Boolean).concat([selectedYear]))).sort((a,b)=>b-a);
      const yearOptions=years.map(y=>'<option value="'+y+'" '+(y===selectedYear?'selected':'')+'>'+y+'</option>').join('');
      const general=[['Ciudad',e.ciudad],['Estado',e.estado],['Estatus Serv.',e.estatus_servicio],['Zona Op.',e.zona_operativa||e.zona],['Dirección',e.direccion],['Fecha instalación',fmtDate(e.fecha_instalacion)],['Fecha entrega',fmtDate(e.fecha_entrega)],['Término garantía',fmtDate(e.termino_garantia)],['Fecha recepción mantenimiento',fmtDate(e.fecha_recepcion_mantenimiento)],['Mes inicio gratuitos',e.mes_inicio_gratuitos],['Mes término gratuitos',e.mes_termino_gratuitos],['Mes objetivo inicio cobranza',e.mes_objetivo_inicio_cobranza],['Fecha ingreso portafolio',fmtDate(e.fecha_ingreso_portafolio)],['Superintendente',e.superintendente],['Supervisor',e.supervisor_zona||e.supervisor]];
      const kpi=(label,value,icon,tone,subtitle)=>'<article class="mg-project-kpi mg-project-kpi-'+esc(tone)+'"><span class="mg-project-kpi-icon" aria-hidden="true">'+esc(icon)+'</span><strong>'+esc(value===null||value===undefined?'—':value)+'</strong><span>'+esc(label)+'</span>'+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</article>';
      const responsibilityRows=[
        {label:'Resp. BLT',total:Number(metrics.resp_blt_anio||0),color:'#1B4FD8'},
        {label:'Resp. Cliente',total:Number(metrics.resp_cliente_anio||0),color:'#0284C7'},
        {label:'Sin responsable',total:Number(metrics.sin_responsabilidad_anio||0),color:'#64748B'}
      ];
      const responsibilityTotal=responsibilityRows.reduce((sum,item)=>sum+item.total,0);
      let responsibilityAcc=0;
      const responsibilityStops=responsibilityRows.filter(item=>item.total>0).map(item=>{const start=responsibilityTotal?responsibilityAcc/responsibilityTotal*360:0;responsibilityAcc+=item.total;const end=responsibilityTotal?responsibilityAcc/responsibilityTotal*360:0;return item.color+' '+start+'deg '+end+'deg';});
      const responsibilityBg=responsibilityStops.length?'conic-gradient('+responsibilityStops.join(',')+')':'#E2E8F0';
      const responsibilityLegend=responsibilityRows.map(item=>'<div class="mg-equipment-ring-item"><span class="mg-equipment-ring-dot" style="background:'+item.color+'"></span><span>'+esc(item.label)+'</span><span class="mg-equipment-ring-value">'+esc(item.total)+'</span></div>').join('');
      const kpis='<div class="mg-equipment-dashboard">'+
        '<div class="mg-equipment-kpis cols-5">'+
          kpi('Total cerrados',metrics.cerrados||0,'✅','green','Año actual')+
          kpi('Total en curso',metrics.en_curso||0,'🛠️','amber','Año actual')+
          kpi('Total abiertos',metrics.abiertos||0,'📂','blue','Año actual')+
          kpi('Con filtración',metrics.filtracion||0,'💧','cyan','Año actual')+
          kpi('Atrapados',metrics.atrapados||0,'🚨','red','Año actual')+
        '</div>'+
        '<div class="mg-equipment-kpis cols-4">'+
          kpi('Por voltaje',metrics.voltaje||0,'⚡','indigo','Año actual')+
          kpi('Total en SLA',metrics.en_sla||0,'⏱️','green','Llegada ≤ 4 h · solución ≤ 24 h')+
          kpi('Prom. T. llegada',fmtDuration(metrics.promedio_llegada),'🚐','blue','Año actual')+
          kpi('Prom. T. solución',fmtDuration(metrics.promedio_solucion),'🔧','cyan','Año actual')+
        '</div>'+
        '<div class="mg-equipment-kpis cols-2">'+
          kpi('MTBC año actual',fmtMtbc(metrics.mtbc_anio),'📈','indigo','Días por falla BLT')+
          kpi('MTBC U365',fmtMtbc(metrics.mtbc_u365),'📅','slate','Días por falla BLT')+
        '</div>'+
        '<div class="mg-equipment-ring-wrap"><article class="mg-equipment-ring-card"><h4>Responsabilidad de llamadas · Año actual</h4><div class="mg-equipment-ring-layout"><div class="mg-equipment-ring" style="background:'+responsibilityBg+'"><div class="mg-equipment-ring-center"><strong>'+esc(responsibilityTotal)+'</strong><span>Total llamadas</span></div></div><div class="mg-equipment-ring-legend">'+responsibilityLegend+'</div></div></article></div>'+
      '</div>';
      const currentKeys=Array.from({length:12},(_,i)=>currentYear+'-'+String(i+1).padStart(2,'0'));
      const u365StartKey=String(data.u365_desde||cdmxDateOffset(-365)).slice(0,10);
      const u365EndKey=String(data.u365_hasta||cdmxDate()).slice(0,10);
      const startParts=u365StartKey.split('-').map(Number),endParts=u365EndKey.split('-').map(Number);
      const u365Keys=[];for(let d=new Date(Date.UTC(startParts[0],startParts[1]-1,1)),end=new Date(Date.UTC(endParts[0],endParts[1]-1,1));d<=end;d.setUTCMonth(d.getUTCMonth()+1)){u365Keys.push(d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0'));}
      const u365Subtitle='Del '+fmtDate(data.u365_desde)+' al '+fmtDate(data.u365_hasta);
      const charts='<section class="mg-detail-section"><h3>Fallas BLT por mes</h3><div class="mg-equipment-charts">'+lineChart('Año en curso',String(currentYear),data.fallas_blt_mes_anio||[],currentKeys)+lineChart('Bloque 365 días',u365Subtitle,data.fallas_blt_mes_u365||[],u365Keys)+'</div></section>';
      const services=serviceMonths(e);const confirmed=services.items.filter(item=>item.conf&&item.conf.confirmed).length;const allowed=canConfirm(e);
      const serviceCards=services.items.map(item=>'<article class="mg-service-month '+(item.conf&&item.conf.confirmed?'confirmed':'')+'"><button type="button" data-service-month="'+item.key+'" '+(allowed?'':'disabled')+'><strong>'+esc(item.label)+'</strong><span>'+(item.conf&&item.conf.confirmed?'Confirmado · '+esc(item.conf.by||'Usuario'):'Pendiente')+'</span></button></article>').join('');
      const servicesHtml='<section class="mg-detail-section"><button class="mg-service-panel-toggle" type="button" id="mg-service-toggle" aria-expanded="false"><span>🗓️ Servicios mensuales · '+confirmed+' de 12 confirmados</span><span>⌄</span></button><div id="mg-service-content" hidden><div class="mg-service-months">'+serviceCards+'</div></div></section>';
      show('Equipo · '+(e.numero_equipo||codigo),projectNameDisplay(e.proyecto||'Detalle de equipo'),'<section class="mg-detail-section"><div class="mg-section-toolbar"><h3>Detalle del Equipo</h3><div class="mg-section-actions"><button type="button" class="mg-project-button" data-proyecto="'+esc(e.proyecto||'')+'">Ir a proyecto</button></div></div>'+grid(general)+'</section><section class="mg-detail-section"><h3>Indicadores del equipo</h3>'+kpis+'</section>'+charts+servicesHtml+'<section class="mg-detail-section"><div class="mg-section-toolbar"><h3>Tickets del Equipo</h3><div class="mg-section-actions"><label>Año <select id="mg-equipment-ticket-year">'+yearOptions+'</select></label><button type="button" class="mg-project-button" data-proyecto="'+esc(e.proyecto||'')+'">Ir a proyecto</button><button type="button" class="mg-pdf-button" id="mg-equipment-ticket-pdf">PDF Archivo de equipo</button></div></div>'+legendHostVisual(['CRITICO','ATRAPADO','FILTRACION','VOLTAJE','NO_FUNCIONANDO','FUERA_SLA'])+'<div class="mg-table-wrap"><table class="mg-table mg-equipment-ticket-table"><thead><tr><th>No. ticket</th><th>Fecha Rep</th><th>Hora Rep</th><th>Estado</th><th>Asunto</th><th>Estatus inicial</th><th>F. Llegada</th><th>H. Llegada</th><th>T. Llegada</th><th>F. Solución</th><th>H. Solución</th><th>T. Solución</th><th>Estatus final</th><th>Causa</th><th>Acción en cierre</th><th>Resp.</th></tr></thead><tbody id="mg-equipment-ticket-body">'+ticketRows(tickets,selectedYear,years)+'</tbody></table></div></section>');
      const root=document.getElementById('mg-detail-body');bindLinks(root);
      root.querySelectorAll('.mg-clickable-row').forEach(row=>row.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();row.click();}}));
      const yearSelect=root.querySelector('#mg-equipment-ticket-year');if(yearSelect)yearSelect.addEventListener('change',()=>load(yearSelect.value).catch(err=>show('Equipo',codigo,'<div class="mg-empty">Error: '+esc(err.message)+'</div>')));
      const pdfButton=root.querySelector('#mg-equipment-ticket-pdf');if(pdfButton)pdfButton.addEventListener('click',()=>exportEquipmentArchivePdf(e,tickets,selectedYear,metrics,data,currentKeys,u365Keys,u365Subtitle));
      const toggle=root.querySelector('#mg-service-toggle');if(toggle)toggle.addEventListener('click',()=>{const content=root.querySelector('#mg-service-content');const open=toggle.getAttribute('aria-expanded')==='true';toggle.setAttribute('aria-expanded',String(!open));content.hidden=open;toggle.lastElementChild.textContent=open?'⌄':'⌃';});
      root.querySelectorAll('[data-service-month]').forEach(btn=>btn.addEventListener('click',()=>{if(!allowed)return;const key=btn.dataset.serviceMonth;const store=serviceMonths(e);const storageKey=codigo+'__'+key;if(store.confirmations[storageKey]&&store.confirmations[storageKey].confirmed){delete store.confirmations[storageKey];}else{const u=window.ManttoAuth&&window.ManttoAuth.getUser?window.ManttoAuth.getUser():{};store.confirmations[storageKey]={confirmed:true,by:u.iniciales||u.nombre||u.correo||'Usuario',at:cdmxDateTime(),mes:key,role:'SUPERVISION'};}localStorage.setItem(store.storageKey,JSON.stringify(store.confirmations));load(selectedYear).catch(()=>{});}));
    }
    try{await load(selectedYear);}catch(error){show('Equipo',codigo,'<div class="mg-empty">Error: '+esc(error.message)+'</div>');}
  }

  function openEquipo_gnral(codigo){
    const key = String(codigo || '').trim();
    return key.includes('|||') ? openEquipo_cor(key) : openEquipo_uni(key);
  }

  async function openEquipo_cor(codigo){
    codigo = String(codigo || '').trim(); if(!codigo || codigo === '—') return;
    if(!currentDetailMatches('equipo', codigo) && navigate('equipo', codigo)) return;
    show('Equipo', codigo, '<div class="mg-empty">Cargando detalle del equipo...</div>');
    try{
      const data = await fetchJson('/api/portafolio/equipos/' + encodeURIComponent(codigo));
      const instalaciones = Array.isArray(data.instalaciones) ? data.instalaciones : [];
      const i = instalaciones[0] || null;
      if(!i){
        show('Equipo', codigo, '<div class="mg-empty">Este equipo no tiene información de Instalaciones disponible.</div>');
        return;
      }

      const ref=i.referencia_sitio || codigo;
      const project=i.proyecto || i.id_proyecto || 'Proyecto sin identificar';
      const status=i.estatus || 'Sin estatus';
      const oc=normalizeProgressPct(i.avance_oc);
      const mo=normalizeProgressPct(i.avance_mo);
      const aj=normalizeProgressPct(i.avance_aj);
      const overall=Math.round((oc*0.4)+(mo*0.4)+(aj*0.2));

      const ocItems = oc >= 100
        ? compactRow([['CCR',fmtDate(i.fecha_ccr)]])
        : compactRow([['CCNR',fmtDate(i.fecha_ccnr)],['Días sin hacer CCNR',i.dias_sin_ccnr]]);
      const ocDetail = progressDetailTable(ocItems);
      const moItems = compactRow([
        ['Inicio de Montaje',fmtDate(i.fecha_inicio_montaje)],
        ['Fin de Montaje Planeado',fmtDate(i.fecha_fin_montaje_planeado)],
        ['Fin de Montaje Modificado',fmtDate(i.fecha_fin_montaje_modificado)],
        ['Fin de Montaje Real',fmtDate(i.fecha_fin_montaje_real)],
        ['Carta Término Instalación (CTI)',fmtDate(i.fecha_cti)],
        ['Revisión de Instalación por Supervisor',fmtDate(i.fecha_revision_supervisor)],
        ['Minuta revisión por Ajuste',fmtDate(i.fecha_minuta_revision_ajuste)],
        ['Liberado por ajuste (Montaje)',fmtDate(i.fecha_liberacion_ajuste)]
      ]);
      const moDetail = progressDetailTable(moItems);
      const ajItems = compactRow([
        ['Ajustador',i.ajustador],
        ['Inicio de Ajuste',fmtDate(i.fecha_inicio_ajuste)],
        ['Fin de Ajuste Planeado',fmtDate(i.fecha_fin_ajuste_planeado)],
        ['Fin de Ajuste Modificado',fmtDate(i.fecha_fin_ajuste_modificado)],
        ['Fin de Ajuste Real',fmtDate(i.fecha_fin_ajuste_real)],
        ['Reporte de Ajuste',fmtDate(i.fecha_reporte_ajuste)],
        ['Protocolo de Aceptación (Calidad)',fmtDate(i.fecha_protocolo_aceptacion)],
        ['Estatus de Inspección (Calidad)',i.estatus_inspeccion_calidad],
        ['Pendientes (Calidad)',i.pendientes_calidad],
        ['Entrega a Cliente (CAF-PG)',fmtDate(i.fecha_entrega_cliente)],
        ['Formato (CAF-PG)',i.formato_caf_pg],
        ['Equipo se queda (entrega)',i.estatus_equipo_entrega],
        ['Año de Término',i.anio_termino]
      ]);
      const ajDetail = progressDetailTable(ajItems);

      const progressHtml='<section class="mg-progress-panel"><h3 class="mg-progress-panel-title">Avances del equipo</h3><div class="mg-progress-list">'
        +progressItem('general','Avance General Equipo',overall,'',false)
        +progressItem('oc','% Avance Obra Civil (40%)',oc,ocDetail,ocItems.length>0)
        +progressItem('mo','% Avance Instalación (40%)',mo,moDetail,moItems.length>0)
        +progressItem('aj','% Avance Ajuste (20%)',aj,ajDetail,ajItems.length>0)
        +'</div></section>';

      const generales=compactTable([
        ['No. Pisos',i.numero_pisos],
        ['No. Desembarques',i.numero_desembarques],
        ['No. Puertas',i.numero_puertas],
        ['Capacidad (kg)',i.capacidad_kg],
        ['Velocidad (m/s)',i.velocidad_ms],
        ['Entrepiso',i.entrepiso_mm],
        ['Longitud',i.longitud_mm],
        ['Ancho peldaño',i.ancho_peldano_mm]
      ],'Sin datos generales registrados para este equipo.');

      const logistica=compactTable([
        ['Estatus',i.estatus_produccion],
        ['Fecha de descarga',fmtDate(i.fecha_descarga)],
        ['Colocación de ESC-RAMP',fmtDate(i.fecha_colocacion_esc_ramp)]
      ],'Sin información de logística y materiales.');

      const supervision=compactTable([
        ['CPVP',fmtDate(i.fecha_cpvp)],
        ['Fecha de última visita',fmtDate(i.fecha_visita)],
        ['Días de última visita',i.dias_sin_visita],
        ['Último comentario sup.',i.comentarios_fl]
      ],'Sin información de supervisión registrada.');

      const html='<section class="mg-equipment-identity"><h3>'+esc(ref)+'</h3><strong>'+esc(project)+'</strong>'+installationStatusTag(status)+'</section>'
        +progressHtml
        +'<section class="mg-detail-section"><h3>Generales del equipo</h3>'+generales+'</section>'
        +'<section class="mg-detail-section"><h3>Logística y Materiales</h3>'+logistica+'</section>'
        +'<section class="mg-detail-section"><h3>Supervisión Obra / Instalaciones</h3>'+supervision+'</section>';

      show(ref,project+' · '+status,html);
      bindProgressAccordions(document.getElementById('mg-detail-body'));
    }catch(e){ show('Equipo', codigo, '<div class="mg-empty">Error: '+esc(e.message)+'</div>'); }
  }

  function pickTicket(rows, ticketId){
    const key = ticketKey(ticketId);
    return ticketCache.get(key) || (rows || []).find(t => ticketKey(t.ticket || t.n || t.folio) === key) || null;
  }
  function ticketMainHtml(t, ticketId){
    const equipo = t.codigo_equipo || t.cod || t.equipo || '';
    const proyecto = t.proyecto || t.pro || '';
    return '<section class="mg-detail-section"><h3>Datos generales</h3>'+grid([
      ['Ticket', t.ticket || t.n || ticketId], ['Folio', t.folio], ['Estado ticket', t.estado_ticket || t.estado || t.et],
      ['Proyecto', proyecto ? detailLink('proyecto',proyecto,projectNameDisplay(proyecto)) : '—'],
      ['Equipo', equipo ? detailLink('equipo',equipo,equipo) : '—'],
      ['Zona', t.zona || t.zon], ['Ciudad', t.ciudad], ['Prioridad', t.prioridad || t.pri]
    ])+'</section>'+ '<section class="mg-detail-section"><h3>Reporte y atención</h3>'+grid([
      ['Fecha reporte', fmtDate(t.fecha_reporte || t.fr)], ['Hora reporte', t.h_reporte || t.hr], ['Fecha llegada', fmtDate(t.fecha_llegada || t.fl)],
      ['Hora llegada', t.h_llegada || t.hl], ['Fecha cierre', fmtDate(t.fecha_cierre || t.fs)], ['Hora solución', t.h_solucion || t.hs],
      ['Técnico', t.tecnico || t.tec], ['Supervisor', t.supervisor || t.sup], ['Persona que atiende', t.persona_que_atiende || t.persona_atiende],
      ['Ejecutivo Call Center', t.ejecutivo_call]
    ])+'</section>'+ '<section class="mg-detail-section"><h3>Diagnóstico</h3>'+grid([
      ['Estatus inicial', t.estatus_equipo_ir || t.eqi], ['Estatus final', t.estatus_equipo_final || t.eqf], ['Responsabilidad', t.responsabilidad || t.res],
      ['Causa falla', t.causa_falla || t.caf], ['Tiempo llegada', t.tiempo_llegada ?? t.tll], ['Tiempo solución', t.tiempo_solucion ?? t.tso],
      ['Tipo equipo', t.tipo_equipo || t.prd], ['SLA / excede', t.ticket_excede || t.xat]
    ])+'</section>'+ '<section class="mg-detail-section"><h3>Descripción y cierre</h3>'+grid([
      ['Referencia zona operativa', t.referencia_en_zona_operativa || t.ref], ['Descripción', t.descripcion || t.asu], ['Causa', t.causa || t.cau],
      ['Acción en cierre', t.accion_en_cierre || t.acc]
    ])+'</section>';
  }
  function ticketChatHtml(interactions){
    const comments=(interactions&&interactions.comentarios)||[];
    const user=window.ManttoAuth&&window.ManttoAuth.getUser?window.ManttoAuth.getUser():{};
    const uid=String(user&& (user.id_SB||user.id) || '');
    return '<section class="mg-ticket-chat"><h3 class="mg-ticket-panel-title">Chat / comentarios</h3><div class="mg-ticket-chat-list" id="mg-ticket-chat-list">'+
      (comments.length?comments.map(c=>'<article class="mg-ticket-message '+(uid&&String(c.id_usuario)===uid?'mine':'')+'"><div class="mg-ticket-message-meta"><span>'+esc(c.autor_nombre||c.autor_iniciales||'Usuario')+'</span><span>'+esc(formatHumanDateTime(c.fecha_creacion))+'</span></div><div class="mg-ticket-message-text">'+esc(c.comentario)+'</div></article>').join(''):'<div class="mg-ticket-empty">Sin comentarios todavía.</div>')+
      '</div><form class="mg-ticket-chat-form" id="mg-ticket-chat-form"><textarea id="mg-ticket-chat-input" maxlength="2000" placeholder="Escribe un comentario..." required></textarea><button type="submit" title="Enviar comentario">➤</button></form></section>';
  }
  function ticketValidationHtml(t, interactions){
    const p=(interactions&&interactions.permisos)||{};
    const estado=t.vobo_estado||'Pendiente';
    const canValidate=Boolean(p.puede_validar);
    const canRevert=Boolean(p.puede_revertir);
    const editing=canValidate||canRevert;
    const options=['Pendiente','Validado','Rechazado'];
    return '<section class="mg-ticket-validation"><h3 class="mg-ticket-panel-title">Validación / acciones</h3><div class="mg-ticket-validation-body"><div class="mg-ticket-validation-status"><strong>Vo.Bo.</strong><span>'+esc(estado)+'</span></div>'+
      (editing?'<label>Resultado</label><select id="mg-ticket-vobo-state">'+options.map(o=>'<option value="'+o+'" '+(o===estado?'selected':'')+'>'+o+'</option>').join('')+'</select><label>Comentario</label><textarea id="mg-ticket-vobo-comment" maxlength="2000" placeholder="Observaciones de validación...">'+esc(t.vobo_comentario||'')+'</textarea><div class="mg-ticket-validation-actions"><button type="button" id="mg-ticket-vobo-save">Guardar validación</button></div>':'<div class="mg-ticket-empty">Solo el Supervisor o Superintendente responsable puede validar. El Programador puede revertir.</div>')+
      '<div class="mg-ticket-validation-meta">'+(t.vobo_por_nombre?'Última acción: '+esc(t.vobo_por_nombre)+'<br>':'')+(t.vobo_en?'Fecha: '+esc(formatHumanDateTime(t.vobo_en)):'')+'</div></div></section>';
  }
  function ticketDetailHtml(t, ticketId, interactions){
    return '<div class="mg-ticket-layout"><main class="mg-ticket-main">'+ticketMainHtml(t,ticketId)+'</main><aside class="mg-ticket-side">'+ticketChatHtml(interactions)+ticketValidationHtml(t,interactions)+'</aside></div>';
  }
  function scrollTicketChat(){ const el=document.getElementById('mg-ticket-chat-list'); if(el) el.scrollTop=el.scrollHeight; }
  function focusTicketChat(){
    const chat=document.querySelector('.mg-ticket-chat');
    if(!chat) return;
    chat.scrollIntoView({ behavior:'smooth', block:'center' });
    window.setTimeout(function(){
      const input=document.getElementById('mg-ticket-chat-input');
      if(input) input.focus({ preventScroll:true });
    }, 350);
  }
  function renderTicketComments(comments){
    const list=document.getElementById('mg-ticket-chat-list');
    if(!list) return;
    const user=window.ManttoAuth&&window.ManttoAuth.getUser?window.ManttoAuth.getUser():{};
    const uid=String(user&& (user.id_SB||user.id) || '');
    const nearBottom=(list.scrollHeight-list.scrollTop-list.clientHeight)<40;
    list.innerHTML=(comments||[]).length?(comments||[]).map(c=>'<article class="mg-ticket-message '+(uid&&String(c.id_usuario)===uid?'mine':'')+'"><div class="mg-ticket-message-meta"><span>'+esc(c.autor_nombre||c.autor_iniciales||'Usuario')+'</span><span>'+esc(formatHumanDateTime(c.fecha_creacion))+'</span></div><div class="mg-ticket-message-text">'+esc(c.comentario)+'</div></article>').join(''):'<div class="mg-ticket-empty">Sin comentarios todavía.</div>';
    if(nearBottom) list.scrollTop=list.scrollHeight;
  }
  function ticketCommentId(comment){
    return Math.max(0, Number(comment && (comment.id_comentario || comment.id_interaccion || comment.id) || 0));
  }
  function mergeTicketComments(current, incoming){
    const merged=[];
    const seen=new Set();
    [...(Array.isArray(current)?current:[]), ...(Array.isArray(incoming)?incoming:[])].forEach(comment=>{
      const id=ticketCommentId(comment);
      const key=id>0 ? 'id:'+id : 'legacy:'+String(comment?.fecha_creacion||'')+'|'+String(comment?.comentario||'');
      if(seen.has(key))return;
      seen.add(key);
      merged.push(comment);
    });
    merged.sort((a,b)=>{
      const ai=ticketCommentId(a), bi=ticketCommentId(b);
      if(ai&&bi)return ai-bi;
      return String(a?.fecha_creacion||'').localeCompare(String(b?.fecha_creacion||''));
    });
    return merged;
  }
  function scheduleTicketChatRefresh(ticketId){
    if(ticketChatRefreshTimer) window.clearTimeout(ticketChatRefreshTimer);
    ticketChatRefreshTimer=null;
    if(document.hidden||ticketChatRefreshId!==String(ticketId))return;
    ticketChatRefreshTimer=window.setTimeout(function(){
      ticketChatRefreshTimer=null;
      refreshTicketChat(ticketId);
    },ticketChatRefreshDelay);
  }
  async function refreshTicketChat(ticketId){
    if(ticketChatRefreshBusy || ticketChatRefreshId!==String(ticketId)) return;
    if(!currentDetailMatches('ticket', ticketId) || document.hidden){ return; }
    ticketChatRefreshBusy=true;
    try{
      const path='/api/tickets/'+encodeURIComponent(ticketId)+'/interacciones?mode=comments&after_comment_id='+encodeURIComponent(ticketChatLastCommentId);
      const ix=await fetchJson(path);
      const interactions=ix.data||ix||{};
      const incoming=Array.isArray(interactions.comentarios)?interactions.comentarios:[];
      if(incoming.length){
        ticketChatComments=mergeTicketComments(ticketChatComments,incoming);
        ticketChatLastCommentId=Math.max(
          ticketChatLastCommentId,
          Number(interactions.ultimo_comentario_id||0),
          ...incoming.map(ticketCommentId)
        );
        ticketChatRefreshDelay=TICKET_CHAT_REFRESH_ACTIVE_MS;
        renderTicketComments(ticketChatComments);
      }else{
        ticketChatLastCommentId=Math.max(ticketChatLastCommentId,Number(interactions.ultimo_comentario_id||0));
        ticketChatRefreshDelay=Math.min(TICKET_CHAT_REFRESH_MAX_MS,Math.max(TICKET_CHAT_REFRESH_IDLE_MS,ticketChatRefreshDelay*2));
      }
    }catch(e){
      ticketChatRefreshDelay=Math.min(TICKET_CHAT_REFRESH_MAX_MS,Math.max(TICKET_CHAT_REFRESH_IDLE_MS,ticketChatRefreshDelay*2));
      console.warn('[ManttoDetails] No se pudo actualizar el chat del ticket.', e);
    }finally{
      ticketChatRefreshBusy=false;
      if(ticketChatRefreshId===String(ticketId))scheduleTicketChatRefresh(ticketId);
    }
  }
  function startTicketChatRefresh(ticketId, comments){
    stopTicketChatRefresh();
    ticketChatRefreshId=String(ticketId);
    ticketChatComments=Array.isArray(comments)?comments.slice():[];
    ticketChatLastCommentId=ticketChatComments.reduce((maximo,comment)=>Math.max(maximo,ticketCommentId(comment)),0);
    ticketChatRefreshDelay=TICKET_CHAT_REFRESH_ACTIVE_MS;
    scheduleTicketChatRefresh(ticketId);
  }
  function bindTicketInteractions(t, ticketId){
    scrollTicketChat();
    const chat=document.getElementById('mg-ticket-chat-form');
    if(chat) chat.addEventListener('submit',async ev=>{
      ev.preventDefault(); const input=document.getElementById('mg-ticket-chat-input'); const button=chat.querySelector('button');
      const comentario=String(input&&input.value||'').trim(); if(!comentario)return;
      button.disabled=true;
      try{ await postJson('/api/tickets/'+encodeURIComponent(ticketId)+'/comentarios',{comentario}); await openTicket(ticketId,t); }
      catch(e){ alert(e.message||'No fue posible enviar el comentario.'); button.disabled=false; }
    });
    const save=document.getElementById('mg-ticket-vobo-save');
    if(save) save.addEventListener('click',async()=>{
      const state=document.getElementById('mg-ticket-vobo-state'); const comment=document.getElementById('mg-ticket-vobo-comment');
      save.disabled=true;
      try{ await postJson('/api/tickets/'+encodeURIComponent(ticketId)+'/validacion',{vobo_estado:state.value,vobo_comentario:String(comment.value||'').trim()}); await openTicket(ticketId,t); }
      catch(e){ alert(e.message||'No fue posible guardar la validación.'); save.disabled=false; }
    });
  }
  async function openTicket(ticketId, knownTicket, options){
    ticketId = ticketKey(ticketId); if(!ticketId || ticketId === '—') return;
    const openOptions=options||{};
    stopTicketChatRefresh();
    if(!currentDetailMatches('ticket', ticketId) && navigate('ticket', ticketId, knownTicket ? { knownTicket } : null)) return;
    if(knownTicket) registerTickets([knownTicket]);
    show('Ticket', ticketId, '<div class="mg-empty">Cargando detalle del ticket...</div>');
    try{
      let t = null;

      try{
        const data = await fetchJson('/api/tickets/' + encodeURIComponent(ticketId));
        t = data.data || data.ticket || data;
        if(t && (t.ticket || t.folio)) registerTickets([t]);
      }catch(detailErr){
        t = ticketCache.get(ticketId) || knownTicket || null;
        if(!t){
          try{
            const data = await fetchJson('/api/tickets');
            const rows = data.data || data.tickets || [];
            registerTickets(rows);
            t = pickTicket(rows, ticketId);
          }catch(listErr){
            throw detailErr;
          }
        }
      }

      if(!t) t = { ticket: ticketId };
      let interactions={ comentarios:[], validaciones:[], permisos:{} };
      try{ const ix=await fetchJson('/api/tickets/'+encodeURIComponent(ticketId)+'/interacciones'); interactions=ix.data||ix||interactions; }catch(interactionError){ interactions.error=interactionError.message; }
      show('Ticket · ' + (t.ticket || t.n || ticketId), [projectNameDisplay(t.proyecto || t.pro), t.codigo_equipo || t.cod || t.equipo, t.zona || t.zon].filter(Boolean).join(' · ') || 'Detalle de ticket', ticketDetailHtml(t, ticketId, interactions));
      const body=document.getElementById('mg-detail-body');
      bindLinks(body); bindTicketInteractions(t,ticketId);
      startTicketChatRefresh(ticketId, interactions.comentarios||[]);
      if(openOptions.focus==='chat') window.setTimeout(focusTicketChat, 80);
    }catch(e){ stopTicketChatRefresh(); show('Ticket', ticketId, '<div class="mg-empty">Error: '+esc(e.message)+'</div>'); }
  }
  async function openEquipoCritico(codigo, opts){
    codigo = String(codigo || '').trim(); if(!codigo) return;
    if(!currentDetailMatches('equipo-critico', codigo) && navigate('equipo-critico', codigo, { options:opts || {} })) return;
    const dias = (opts && opts.dias) || 35;
    show('Equipo crítico', codigo, '<div class="mg-empty">Cargando detalle combinado...</div>');
    try{
      const eqData = await fetchJson('/api/portafolio/equipos/' + encodeURIComponent(codigo));
      const ticketData = await fetchJson('/api/equipos-criticos/' + encodeURIComponent(codigo) + '/tickets?dias=' + encodeURIComponent(dias) + '&responsabilidad=BLT');
      const e = eqData.data || {};
      let projectHtml = '<div class="mg-empty">Proyecto no disponible</div>';
      if(e.proyecto){
        try{
          const pd = await fetchJson('/api/proyectos/detalle/' + encodeURIComponent(e.proyecto));
          const p = pd.proyecto || {};
          projectHtml = grid([['Proyecto',detailLink('proyecto',e.proyecto,projectNameDisplay(p.proyecto_nombre || e.proyecto))],['Código',p.proyecto_codigo || e.proyecto],['Ciudad',p.ciudad],['Estado',p.estado],['Zona',p.zona],['Supervisor',p.supervisor],['Equipos',p.equipos],['Parados',p.parados],['Tickets 35d',p.tickets_35d]]);
        }catch(e2){ projectHtml = '<div class="mg-empty">No se pudo cargar detalle del proyecto: '+esc(e2.message)+'</div>'; }
      }
      const rows = ticketData.data || ticketData.tickets || [];
      show('Equipo crítico · ' + codigo, (rows.length || 0) + ' tickets relacionados', '<section class="mg-detail-section"><h3>Detalle del Proyecto</h3>'+projectHtml+'</section><section class="mg-detail-section"><h3>Detalle del Equipo</h3>'+grid([['Código',detailLink('equipo',codigo,codigo)],['Proyecto',e.proyecto],['Ciudad',e.ciudad],['Estado',e.estado],['Zona',e.zona],['Supervisor',e.supervisor],['Estatus servicio',e.estatus_servicio],['Operativo',e.estado_operativo],['Identificación sitio',e.identificacion_sitio]])+'</section><section class="mg-detail-section"><h3>Tickets relacionados al equipo</h3>'+ticketsTable(rows)+'</section>');
      const body=document.getElementById('mg-detail-body'); bindLinks(body);
    }catch(e){ show('Equipo crítico', codigo, '<div class="mg-empty">Error: '+esc(e.message)+'</div>'); }
  }
  document.addEventListener('mantto:navigation', function(event){
    const detail=event&&event.detail;
    if(!detail || detail.route!=='detalle' || !detail.payload || detail.payload.type!=='ticket') stopTicketChatRefresh();
  });
  document.addEventListener('visibilitychange', function(){
    if(!document.hidden && ticketChatRefreshId){
      if(ticketChatRefreshTimer) window.clearTimeout(ticketChatRefreshTimer);
      ticketChatRefreshTimer=null;
      refreshTicketChat(ticketChatRefreshId);
    }
  });

  window.ManttoDetails = { show, close, render, openProyecto, openProjectPhotos:openProjectPhotoLightbox, openEquipo:openEquipo_gnral, openEquipo_uni, openEquipo_cor, openEquipo_gnral, openTicket, openEquipoCritico, bindLinks, ticketsTable, registerTickets };
})();
