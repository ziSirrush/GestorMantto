(function(){
  'use strict';
  const ATRAP_KW=['atrapado','atrapada','encerrado','encerrada','persona atrapada','personas atrapadas','rescate'];
  const AGUA_KW=['agua','filtracion','filtración','inundacion','inundación','goteras','humedad'];
  const VOLTAJE_KW=['voltaje','variacion de voltaje','variación de voltaje','sobre voltaje','bajo voltaje','pico de voltaje','falla electrica','falla eléctrica','corte de luz','falla de energia','falla de energía','sin energia','sin energía','apagon','apagón'];
  const TICKETS_CONTEXTUAL_UNI_HEADERS=['No. Ticket','Proyecto','Equipo','Estado','Fecha Reporte','Hora Reporte','Asunto','Estatus inicial','Fecha Llegada','Hora Llegada','T. llegada','Fecha Solución','Hora Solución','Estatus final','Causa','Acción cierre','Responsabilidad','Causa de falla'];
  const PREFIX='OPERACION_DASHBOARD_CALL_CENTER_';
  const PERIOD='TABLA_TICKETS_TICKETS_DEL_PERIODO';
  const U365_PERMS={'u365-proyectos':'U365D_LLAMADAS_U365D_PROYECTO','u365-equipos':'U365D_LLAMADAS_U365D_EQUIPO'};
  const state={loaded:false,htmlPromise:null,initialized:false,ready:false,loading:false,revision:0,context:0,controller:null,
    tickets:[],periodTickets:[],filtered:[],page:0,pageSize:30,details:{},modalRows:[],modalPage:0,modalSize:50,modalType:'',
    filters:{estado:'',zona:'',supervisor:''},catalog:null,summary:null,critCods:new Set(),critFallas:3,critPeriodo:35,
    u365Proyectos:[],u365Equipos:[],u365Loaded:{'u365-proyectos':false,'u365-equipos':false},u365Loading:{'u365-proyectos':null,'u365-equipos':null},
    u365PageSize:50,u365Page:{'u365-proyectos':0,'u365-equipos':0},activeView:'dashboard',requestedView:'dashboard',u365Sort:{view:null,key:null,direction:'asc'},u365Revision:0};
  function $(id){return document.getElementById(id);} function esc(v){return String(v==null||v===''?'—':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;').replace(/'/g,'&#39;');}
  function visualIdentifier(codes,text){return window.EstadosVisuales_gnral?window.EstadosVisuales_gnral.renderIdentifier(codes,text):esc(text);}
  function linkProyecto(v,codes){return v?'<button type="button" class="cc-link" data-proyecto="'+esc(v)+'">'+visualIdentifier(codes||[],v)+'</button>':'—';}
  function linkEquipo(v,codes){return v?'<button type="button" class="cc-link" data-equipo="'+esc(v)+'">'+visualIdentifier(codes||[],v)+'</button>':'—';}
  function linkTicket(v,codes){return v?'<button type="button" class="cc-link" data-ticket="'+esc(v)+'">'+visualIdentifier(codes||[],v)+'</button>':'—';}
  function nrm(v){return (v==null?'':String(v)).trim();}
  function API(){return (window.MANTTO_API_BASE||'http://localhost:3001').replace(/\/$/,'');}
  function headers(){return Object.assign({'Accept':'application/json'}, window.ManttoAuth&&window.ManttoAuth.authHeaders?window.ManttoAuth.authHeaders():{});}
  function ymd(v){if(!v)return null;const s=String(v).trim();if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);if(/^\d{2}\/\d{2}\/\d{4}$/.test(s)){const[d,m,y]=s.split('/');return `${y}-${m}-${d}`;}const d=new Date(s);return isNaN(d.getTime())?null:d.toISOString().slice(0,10);}
  function fmtDate(v){const s=ymd(v);if(!s)return '—';const[y,m,d]=s.split('-');return `${d}/${m}/${y}`;}
  function hm(v){if(!v)return null;let s=String(v).trim();if(!s||s.toLowerCase()==='null')return null;s=s.replace(/^1899-12-3[01]T/,'').replace(/\.\d+Z?$/,'').trim();const ampm=s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);if(ampm){let h=parseInt(ampm[1],10),m=ampm[2],ap=ampm[3].toUpperCase();if(ap==='PM'&&h<12)h+=12;if(ap==='AM'&&h===12)h=0;return String(h).padStart(2,'0')+':'+m;}const m24=s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?/);if(m24)return String(parseInt(m24[1],10)).padStart(2,'0')+':'+m24[2];return null;}
  function durHours(v){if(v==null||v==='')return null;if(typeof v==='number')return isNaN(v)?null:v;const s=String(v).trim().toLowerCase().replace(',','.');if(!s||s==='null'||s==='—')return null;if(/^\d+(\.\d+)?$/.test(s))return parseFloat(s);const m=s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);if(m)return parseInt(m[1],10)+parseInt(m[2],10)/60;const h=s.match(/(\d+(?:\.\d+)?)\s*h/), mn=s.match(/(\d+(?:\.\d+)?)\s*(?:m|min)/);if(h||mn){const out=(h?parseFloat(h[1]):0)+(mn?parseFloat(mn[1])/60:0);return out>0?out:null;}const n=parseFloat(s);return isNaN(n)?null:n;}
  function fmtDuration(v){const h=durHours(v);if(h==null)return '—';const totalMin=Math.round(h*60);if(totalMin<60)return totalMin+' min';const days=Math.floor(totalMin/1440),rem=totalMin%1440,hh=Math.floor(rem/60),mm=rem%60;if(days>0){const p=[days+' d'];if(hh)p.push(hh+' h');if(mm)p.push(mm+' min');return p.join(' ');}return mm?(hh+' h '+mm+' min'):(hh+' h');}
  function mtbcDays(v){if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)&&n>=0?n:null;}
  function fmtMtbc(v){const n=mtbcDays(v);return n==null?'—':n.toLocaleString('es-MX',{minimumFractionDigits:0,maximumFractionDigits:3})+' d';}

  function canCc(code){return window.ManttoPermissions?.state?.(PREFIX+code)?.efectivo===true;}
  function canAnyCc(codes){return String(codes||'').split('|').some(code=>code&&canCc(code));}
  function canFilterCc(){return canAnyCc(PERIOD+'.FILTRAR|GRAFICAS_ESTADO_TICKETS.FILTRAR');}
  function canU365(view){return Boolean(U365_PERMS[view]&&canCc(U365_PERMS[view]+'.VER'));}
  function canLinkCc(type,root){
    if(root?.id==='cc-u365-proy-tbody')return canU365('u365-proyectos');
    if(root?.id==='cc-u365-eq-tbody')return canU365('u365-equipos');
    return canCc(PERIOD+'.VER_'+type.toUpperCase());
  }
  function bindStableDetailNavigation(root){
    if(!root)return;
    root.querySelectorAll('[data-proyecto],[data-equipo],[data-ticket]').forEach(btn=>{
      const type=btn.hasAttribute('data-ticket')?'ticket':btn.hasAttribute('data-equipo')?'equipo':'proyecto';
      btn.disabled=!canLinkCc(type,root)||!btn.getAttribute('data-'+type);
    });
    if(root.dataset.ccDetailNavBound==='1')return;
    root.dataset.ccDetailNavBound='1';
    root.addEventListener('click',event=>{
      const trigger=event.target.closest('[data-proyecto],[data-equipo],[data-ticket]');
      if(!trigger||!root.contains(trigger)||trigger.disabled)return;
      const type=trigger.hasAttribute('data-ticket')?'ticket':trigger.hasAttribute('data-equipo')?'equipo':'proyecto';
      if(!canLinkCc(type,root))return;
      const details=window.ManttoDetails, value=trigger.getAttribute('data-'+type);
      const method=type==='equipo'?(details?.openEquipo_gnral||details?.openEquipo):type==='proyecto'?details?.openProyecto:details?.openTicket;
      if(!value||typeof method!=='function')return;
      event.preventDefault();event.stopPropagation();closeModal();method.call(details,value);
    });
  }
  function txt(id,value){const el=$(id);if(el)el.textContent=value;}
  function setStatus(kind,message){const el=$('cc-status');if(el)el.innerHTML='<span class="cc-dot '+kind+'"></span><span>'+esc(message)+'</span>';}
  function positiveInt(value,fallback){const n=parseInt(value,10);return Number.isFinite(n)&&n>0?n:fallback;}
  function syncCriticidadFromSession(){const user=window.ManttoAuth?.getUser?.();state.critFallas=positiveInt(user?.criticos_fallas,3);state.critPeriodo=positiveInt(user?.criticos_periodo,35);}
  function mapTicket(row){
    const raw=nrm(row.responsabilidad), arrival=row.llegada_valida===true&&Number.isFinite(Number(row.tiempo_llegada))?Number(row.tiempo_llegada):null;
    const status=row.estado_ticket_normalizado;
    return {n:nrm(row.ticket),et:status==='cerrado'?'Cerrado':status==='en_curso'?'En curso':status==='abierto'?'Abierto':nrm(row.estado_ticket),
      status,edo:nrm(row.estado),pro:nrm(row.proyecto),cod:nrm(row.codigo_equipo),zon:nrm(row.zona),sup:nrm(row.supervisor),
      asu:nrm(row.descripcion),fr:ymd(row.fecha_reporte),hr:hm(row.h_reporte),eqi:nrm(row.estatus_equipo_ir),
      fl:ymd(row.fecha_llegada),hl:hm(row.h_llegada),fs:ymd(row.fecha_cierre),hs:hm(row.h_solucion),tll:arrival,
      eqf:nrm(row.estatus_equipo_final),final:row.estatus_final_normalizado,cau:nrm(row.causa),acc:nrm(row.accion_en_cierre),
      res:row.responsabilidad_normalizada,res_raw:raw,caf:nrm(row.causa_falla),ens:nrm(row.ticket_excede)};
  }
  function hasWords(t,words){const blob=[t.asu,t.cau,t.acc].join(' ').toLowerCase();return words.some(k=>blob.includes(k));}
  function isNoFunc(t){return nrm(t.eqf).toLowerCase()==='no funcionando';}
  function visualCodesForRows(rows,isCritical){
    const codes=[];if(isCritical)codes.push('CRITICO');
    for(const [code,words] of [['ATRAPADO',ATRAP_KW],['FILTRACION',AGUA_KW],['VOLTAJE',VOLTAJE_KW]])if(rows.some(t=>hasWords(t,words)))codes.push(code);
    if(rows.some(isNoFunc))codes.push('NO_FUNCIONANDO');if(rows.some(t=>t.ens))codes.push('FUERA_SLA');return codes;
  }
  async function fetchJson(path,options={}){
    const r=await fetch(API()+path,{cache:'no-store',headers:headers(),...options});
    const payload=await r.json();
    if(!r.ok||payload?.ok!==true)throw new Error(payload?.message||payload?.error||'HTTP '+r.status);
    return payload;
  }
  async function fetchU365Pages(path){
    const rows=[];let page=1,total=0;const context=state.context,revision=state.u365Revision;
    do{
      if(context!==state.context||revision!==state.u365Revision)throw new Error('Contexto actualizado.');
      const sep=path.includes('?')?'&':'?';
      const data=await fetchJson(path+sep+'page='+page+'&page_size=100');
      if(!Array.isArray(data.data)||!Number.isSafeInteger(Number(data.pagination?.total))||Number(data.pagination.total)<0)throw new Error('Respuesta U365D incompleta.');
      total=Number(data.pagination.total);
      if(!data.data.length&&rows.length<total)throw new Error('No se completó la paginación U365D. Actualiza.');
      rows.push(...data.data);page++;
    }while(rows.length<total&&page<=1000);
    if(rows.length!==total)throw new Error('Los datos U365D cambiaron durante la consulta. Actualiza.');
    return rows;
  }
  function clearU365(){
    state.u365Revision++;state.u365Proyectos=[];state.u365Equipos=[];
    state.u365Loaded={'u365-proyectos':false,'u365-equipos':false};state.u365Loading={'u365-proyectos':null,'u365-equipos':null};
    state.u365Page={'u365-proyectos':0,'u365-equipos':0};state.u365Sort={view:null,key:null,direction:'asc'};
    for(const key of ['proy','eq']){
      const body=$('cc-u365-'+key+'-tbody');if(body)body.innerHTML='';
      txt('cc-u365-'+key+'-count','—');txt('cc-u365-'+key+'-page-info','—');
      for(const dir of ['prev','next'])if($('cc-u365-'+key+'-'+dir))$('cc-u365-'+key+'-'+dir).disabled=true;
    }
  }
  function applyPermissions(){
    const root=$('view-callcenter');if(!root)return;
    root.querySelectorAll('[data-cc-view-perm]').forEach(el=>{el.hidden=!canAnyCc(el.dataset.ccViewPerm);});
    root.querySelectorAll('[data-cc-action-perm]').forEach(el=>{
      const u365=el.id==='cc-u365-proy-open'?'u365-proyectos':el.id==='cc-u365-eq-open'?'u365-equipos':null;
      el.disabled=!canAnyCc(el.dataset.ccActionPerm)||(u365?!canU365(u365):!state.ready||state.loading);
    });
    root.querySelectorAll('[data-cc-bubble-group]').forEach(group=>{group.hidden=!Array.from(group.querySelectorAll('[data-cc-view-perm]')).some(el=>!el.hidden);});
    const filters=$('cc-filter-card');if(filters)filters.hidden=!canFilterCc();
    if($('cc-search'))$('cc-search').hidden=!canCc(PERIOD+'.BUSCAR');
    if($('cc-filter-et'))$('cc-filter-et').hidden=!canCc(PERIOD+'.FILTRAR');
  }
  function todayCdmx(){
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
    return p.year+'-'+p.month+'-'+p.day;
  }
  function initDates(){const today=todayCdmx();for(const id of ['cc-from','cc-to'])if($(id))$(id).max=today;if($('cc-from'))$('cc-from').value=today.slice(0,7)+'-01';if($('cc-to'))$('cc-to').value=today;}
  async function loadHtml(){
    if(state.loaded)return;if(state.htmlPromise)return state.htmlPromise;
    state.htmlPromise=(async()=>{
      const view=$('view-callcenter');if(!view)throw new Error('Vista Call Center no disponible.');
      const r=await fetch('./modules/callcenter/callcenter.html?v=20261130-callcenter-ejecutivo-v001',{cache:'no-store'});
      if(!r.ok)throw new Error('No se pudo cargar Call Center.');
      const markup=await r.text();if(!markup.includes('id="cc-dashboard-view"'))throw new Error('Vista Call Center incompleta.');
      view.innerHTML=markup;bind();state.loaded=true;initDates();
      if(window.EstadosVisuales_gnral)window.EstadosVisuales_gnral.apply(view);
    })().finally(()=>{state.htmlPromise=null;});
    return state.htmlPromise;
  }
  function bind(){
    $('cc-refresh')?.addEventListener('click',()=>loadData({forceSecondary:true}));
    for(const id of ['cc-from','cc-to'])$(id)?.addEventListener('change',()=>loadData());
    for(const key of ['estado','zona','supervisor'])$('cc-'+key)?.addEventListener('change',ev=>{
      const select=ev.target,option=select.options[select.selectedIndex];if(!state.ready||!canFilterCc()||select.disabled||!option||option.disabled){renderFilters();return;}
      state.filters[key]=option.value;loadData();
    });
    $('cc-search')?.addEventListener('input',()=>{state.page=0;renderTable();});
    $('cc-filter-et')?.addEventListener('change',()=>{state.page=0;renderTable();});
    $('cc-page-prev')?.addEventListener('click',()=>changePage(-1));$('cc-page-next')?.addEventListener('click',()=>changePage(1));
    $('cc-modal-prev')?.addEventListener('click',()=>changeModalPage(-1));$('cc-modal-next')?.addEventListener('click',()=>changeModalPage(1));
    $('cc-modal-close')?.addEventListener('click',closeModal);$('cc-detail-modal')?.addEventListener('click',e=>{if(e.target.id==='cc-detail-modal')closeModal();});
    $('cc-u365-proy-open')?.addEventListener('click',()=>openU365View('u365-proyectos'));$('cc-u365-eq-open')?.addEventListener('click',()=>openU365View('u365-equipos'));
    $('cc-u365-proy-back')?.addEventListener('click',returnToCallCenterOrigin);$('cc-u365-eq-back')?.addEventListener('click',returnToCallCenterOrigin);
    for(const [key,view] of [['proy','u365-proyectos'],['eq','u365-equipos']]){
      $('cc-u365-'+key+'-prev')?.addEventListener('click',()=>changeU365Page(view,-1));$('cc-u365-'+key+'-next')?.addEventListener('click',()=>changeU365Page(view,1));
    }
    $('view-callcenter')?.querySelectorAll('[data-cc-detail]').forEach(el=>el.addEventListener('click',()=>{
      if(el.disabled||el.hidden||!state.ready||!canAnyCc(el.dataset.ccViewPerm)||!canAnyCc(el.dataset.ccActionPerm))return;
      openDetail(el.dataset.ccDetail,el.dataset.ccTitle);
    }));
    for(const event of ['mantto:logout','mantto:auth-ready','mantto:view-user-changed'])document.addEventListener(event,clearContext);
    document.addEventListener('mantto:permissions-updated',()=>{clearContext();if(window.ManttoRouter?.getCurrent?.().route==='callcenter'&&window.ManttoPermissions?.canNavigate?.('callcenter')===true)init(window.ManttoRouter.getCurrent().payload);});
    document.addEventListener('mantto:criticos-preferencias-updated',()=>{syncCriticidadFromSession();clearU365();if(state.initialized&&window.ManttoRouter?.getCurrent?.().route==='callcenter')loadData({forceSecondary:true});});
  }
  function renderFilters(){
    const catalog=state.catalog||{};
    for(const [key,field] of [['estado','estados'],['zona','zonas'],['supervisor','supervisores']]){
      const select=$('cc-'+key);if(!select)continue;
      const values=Array.isArray(catalog[field])?catalog[field].slice():[],selected=state.filters[key];
      if(selected&&!values.includes(selected))values.push(selected);
      const enabled=new Set(catalog.disponibilidad_contextual?.[field]||[]);
      select.replaceChildren();
      for(const value of ['',...values]){
        const option=document.createElement('option');option.value=value;option.disabled=value!==''&&!enabled.has(value);
        option.textContent=(value||(key==='zona'?'Todas':'Todos'))+(option.disabled?' · Sin reportes':'');select.appendChild(option);
      }
      select.value=selected;select.disabled=state.loading||!state.ready||!canFilterCc();
    }
  }
  function clearPeriod(){
    state.ready=false;state.tickets=[];state.periodTickets=[];state.filtered=[];state.details={};state.summary=null;state.critCods=new Set();
    state.page=0;closeModal();txt('cc-daily-rate','—');
    if($('cc-parados-delta'))$('cc-parados-delta').dataset.tone='neutral';
    for(const id of ['total','cerrados','encurso','abiertos','blt','cli','cerrados-pct','encurso-pct','abiertos-pct','blt-pct','cli-pct','atrap','agua','voltaje','criticos','nofunc','sla','avg-llegada','cierre-funcionando','cierre-nofunc','cierre-pct','parados','parados-ayer','parados-delta','parados-fecha','promedio-mes','promedio-anio','delta-mes','delta-anio','mtbc-anio','mtbc-365','count','page-info','period-label'])txt('cc-'+id,'—');
    for(const key of ['abiertos','encurso','cerrados']){const el=$('cc-bar-'+key);if(el)el.style.width='0%';}
    if($('cc-thead'))$('cc-thead').innerHTML=tableHead();if($('cc-tbody'))$('cc-tbody').innerHTML='<tr><td colspan="18" class="cc-empty">Sin datos disponibles.</td></tr>';
    for(const id of ['cc-page-prev','cc-page-next'])if($(id))$(id).disabled=true;
    txt('cc-mtbc-reference','MTBC y llamadas U365D conservan sus ventanas actuales, independientes de Desde–Hasta.');
    renderFilters();applyPermissions();
  }
  function clearContext(){
    state.context++;state.revision++;state.controller?.abort();state.controller=null;state.loading=false;state.initialized=false;
    state.filters={estado:'',zona:'',supervisor:''};state.catalog=null;clearU365();
    if(state.loaded){if($('cc-search'))$('cc-search').value='';if($('cc-filter-et'))$('cc-filter-et').value='';clearPeriod();initDates();setStatus('loading','Sin datos cargados');}
  }
  function validRange(from,to){
    return [from,to].every(v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v)&&from<=to&&to<=todayCdmx();
  }
  function validateInitial(payload,from,to){
    if(payload.mode!=='CALLCENTER_EJECUTIVO_V001'||payload.period?.from!==from||payload.period?.to!==to||
      !Number.isSafeInteger(payload.period?.dias)||payload.period.dias<1||!payload.filters?.disponibilidad_contextual||
      !payload.indicadores||!payload.comparativo||!payload.promedios||!payload.mtbc||
      !Array.isArray(payload.data?.tickets)||!Array.isArray(payload.data?.criticos_codigos)||!payload.data?.criticidad||
      payload.indicadores.total!==payload.data.tickets.length)throw new Error('Respuesta ejecutiva incompleta. Actualiza el sistema.');
    return payload;
  }
  async function loadData(options={}){
    if(!state.loaded)return;
    if(options.forceSecondary)clearU365();
    const current=window.ManttoRouter?.getCurrent?.();
    if(current?.route&&current.route!=='callcenter'){
      state.revision++;state.controller?.abort();state.loading=false;clearPeriod();return;
    }
    if(state.activeView!=='dashboard'){if(canU365(state.activeView))await ensureU365Loaded(state.activeView);return;}
    const revision=++state.revision,context=state.context;state.controller?.abort();state.controller=new AbortController();
    const from=$('cc-from')?.value||'',to=$('cc-to')?.value||'';
    if(!canFilterCc())state.filters={estado:'',zona:'',supervisor:''};
    state.loading=true;clearPeriod();setStatus('loading','Cargando datos del periodo...');
    if(!validRange(from,to)){state.loading=false;renderFilters();applyPermissions();setStatus('error','Selecciona un rango Desde–Hasta válido, sin fechas futuras.');return;}
    try{
      const q=new URLSearchParams({vista:'ejecutiva',from,to,criticos_periodo:String(state.critPeriodo),min_fallas:String(state.critFallas)});
      for(const [key,value] of Object.entries(state.filters))if(value)q.set(key,value);
      const initial=validateInitial(await fetchJson('/api/operacion/dashboard-call-center/inicial'+'?'+q.toString(),{signal:state.controller.signal}),from,to);
      if(revision!==state.revision||context!==state.context)return;
      const initialData=initial.data;
      state.tickets=initialData.tickets.map(mapTicket);state.periodTickets=state.tickets;state.catalog=initial.filters;
      state.summary=initial;state.critCods=new Set(initialData.criticos_codigos.map(nrm).filter(Boolean));
      state.critFallas=positiveInt(initialData.criticidad.min_fallas_blt,3);state.critPeriodo=positiveInt(initialData.criticidad.dias,35);
      state.ready=true;state.loading=false;state.initialized=true;render();setStatus('ok','Aiven · '+state.tickets.length.toLocaleString('es-MX')+' tickets del periodo');
    }catch(error){
      if(revision!==state.revision||context!==state.context)return;
      state.loading=false;state.catalog=null;clearPeriod();setStatus('error',error.message||'No fue posible consultar el periodo.');
    }
  }
  function detailRows(rows,codes){
    return {todos:rows,abiertos:rows.filter(t=>t.status==='abierto'),encurso:rows.filter(t=>t.status==='en_curso'),cerrados:rows.filter(t=>t.status==='cerrado'),
      atrap:rows.filter(t=>hasWords(t,ATRAP_KW)),agua:rows.filter(t=>hasWords(t,AGUA_KW)),voltaje:rows.filter(t=>hasWords(t,VOLTAJE_KW)),
      criticos:rows.filter(t=>codes.has(t.cod)),nofunc:rows.filter(isNoFunc),sla:rows.filter(t=>t.ens),
      conLlegada:rows.filter(t=>t.tll!==null),cierreFuncionando:rows.filter(t=>t.status==='cerrado'&&t.final==='funcionando'),cierreNoFuncionando:rows.filter(t=>t.status==='cerrado'&&t.final==='no_funcionando'),
      responsabilidadBlt:rows.filter(t=>t.res==='blt'),responsabilidadCliente:rows.filter(t=>t.res==='cliente'),parados:rows.filter(t=>t.status!=='cerrado'&&t.cod)};
  }
  const number=v=>Number.isFinite(v)?v.toLocaleString('es-MX',{maximumFractionDigits:2}):'—';
  function render(){
    if(!state.ready)return;
    const payload=state.summary,m=payload.indicadores,period=payload.period,total=m.total;
    const data=detailRows(state.tickets,state.critCods);state.details=data;
    txt('cc-period-label',fmtDate(period.from)+' – '+fmtDate(period.to)+' · '+period.dias+' días');
    txt('cc-total',number(total));txt('cc-daily-rate',number(total/period.dias)+' / día');
    for(const [key,field] of [['abiertos','abiertos'],['encurso','en_curso'],['cerrados','cerrados']]){
      const count=m.estado_tickets[field],percent=m.estado_tickets.porcentajes[field];
      txt('cc-'+key,number(count));txt('cc-'+key+'-pct',percent+'%');
      const bar=$('cc-bar-'+key);if(bar)bar.style.width=(total?count/total*100:0)+'%';
    }
    for(const key of ['atrap','agua','voltaje','nofunc','sla'])txt('cc-'+key,number(data[key].length));
    txt('cc-criticos',number(new Set(data.criticos.map(t=>t.cod).filter(Boolean)).size));
    for(const key of ['mes','anio']){
      const baseline=payload.promedios[key],value=baseline?.promedio;
      const delta=Number.isFinite(value)?Math.round((total/period.dias-value)*100)/100:null;
      txt('cc-promedio-'+key,Number.isFinite(value)?number(value)+' / día':'—');
      txt('cc-delta-'+key,delta===null?'Sin días completos':(delta>0?'+':'')+number(delta)+' / día vs. promedio');
    }
    txt('cc-avg-llegada',Number.isFinite(m.promedio_llegada_horas)?number(m.promedio_llegada_horas)+' h':'—');
    txt('cc-cierre-funcionando',number(m.cierre_dia.funcionando));txt('cc-cierre-nofunc',number(m.cierre_dia.no_funcionando));
    txt('cc-cierre-pct',m.cierre_dia.total?m.cierre_dia.porcentaje_funcionando+'% funcionando':'—');
    txt('cc-blt',number(m.responsabilidad.blt));txt('cc-cli',number(m.responsabilidad.cliente));
    txt('cc-blt-pct',m.responsabilidad.porcentajes.blt+'%');txt('cc-cli-pct',m.responsabilidad.porcentajes.cliente+'%');
    const previous=payload.comparativo.equipos_parados,delta=Number.isFinite(previous)?m.equipos_parados-previous:null;
    txt('cc-parados',number(m.equipos_parados));txt('cc-parados-ayer',number(previous));
    txt('cc-parados-delta',delta===null?'—':delta===0?'Sin cambio':(delta>0?'+':'')+number(delta)+' vs. periodo anterior');
    if($('cc-parados-delta'))$('cc-parados-delta').dataset.tone=delta===null||delta===0?'neutral':delta>0?'bad':'good';
    txt('cc-parados-fecha',fmtDate(period.previous_from)+' – '+fmtDate(period.previous_to));
    txt('cc-mtbc-anio',fmtMtbc(payload.mtbc.anio));txt('cc-mtbc-365',fmtMtbc(payload.mtbc.u365));
    txt('cc-mtbc-reference','MTBC al '+fmtDate(payload.mtbc.fecha_referencia)+' · filtros del portafolio vigente. Llamadas U365D de todo tu alcance autorizado; ambas ventanas son independientes de Desde–Hasta.');
    renderFilters();applyPermissions();renderTable();
  }
  function tableHead(){return '<tr>'+TICKETS_CONTEXTUAL_UNI_HEADERS.map(label=>'<th>'+esc(label)+'</th>').join('')+'</tr>';}
  function renderRows(items,tb){
    if(!tb)return;
    tb.innerHTML=items.length?items.map(t=>{
      const ticketCodes=visualCodesForRows([t],false);
      const equipmentCodes=state.critCods.has(t.cod)?['CRITICO']:[];
      return `<tr>
        <td>${linkTicket(t.n,ticketCodes)}</td>
        <td>${linkProyecto(t.pro,[])}</td>
        <td>${linkEquipo(t.cod,equipmentCodes)}</td>
        <td>${esc(t.edo||'—')}</td>
        <td>${esc(fmtDate(t.fr))}</td>
        <td>${esc(t.hr||'—')}</td>
        <td class="rd-cell-wide">${esc(t.asu||'—')}</td>
        <td>${esc(t.eqi||'—')}</td>
        <td>${esc(fmtDate(t.fl))}</td>
        <td>${esc(t.hl||'—')}</td>
        <td>${esc(fmtDuration(t.tll))}</td>
        <td>${esc(fmtDate(t.fs))}</td>
        <td>${esc(t.hs||'—')}</td>
        <td>${esc(t.eqf||'—')}</td>
        <td class="rd-cell-wide">${esc(t.cau||'—')}</td>
        <td class="rd-cell-wide">${esc(t.acc||'—')}</td>
        <td>${esc(t.res_raw||'—')}</td>
        <td class="rd-cell-wide">${esc(t.caf||'—')}</td>
      </tr>`;
    }).join(''):'<tr><td colspan="18" class="cc-empty">Sin tickets para este filtro</td></tr>';
    bindStableDetailNavigation(tb);
  }
  function renderTable(){
    if(!state.ready||!canCc(PERIOD+'.VER')){if($('cc-tbody'))$('cc-tbody').innerHTML='';return;}
    const search=canCc(PERIOD+'.BUSCAR')?nrm($('cc-search')?.value).toLowerCase():'',status=canCc(PERIOD+'.FILTRAR')?nrm($('cc-filter-et')?.value):'';
    state.filtered=state.periodTickets.filter(t=>(!status||t.et===status)&&(!search||[t.n,t.pro,t.cod,t.edo,t.zon,t.sup,t.asu,t.cau,t.acc,t.res_raw].join(' ').toLowerCase().includes(search)));
    renderPage();
  }
  function renderPage(){
    const pages=Math.max(1,Math.ceil(state.filtered.length/state.pageSize));state.page=Math.max(0,Math.min(state.page,pages-1));
    txt('cc-count',state.filtered.length+' tickets');txt('cc-page-info','Página '+(state.page+1)+' de '+pages+' · '+state.filtered.length+' tickets');
    if($('cc-page-prev'))$('cc-page-prev').disabled=state.page===0;if($('cc-page-next'))$('cc-page-next').disabled=state.page>=pages-1;
    if($('cc-thead'))$('cc-thead').innerHTML=tableHead();renderRows(state.filtered.slice(state.page*state.pageSize,(state.page+1)*state.pageSize),$('cc-tbody'));
  }
  function changePage(dir){if(!state.ready||!canCc(PERIOD+'.VER'))return;state.page+=dir;renderPage();}
  function openDetail(type,title){
    if(!state.ready||!Array.isArray(state.details[type]))return;
    const modal=$('cc-detail-modal');if(!modal)return;
    const trigger=Array.from($('view-callcenter')?.querySelectorAll('[data-cc-detail]')||[]).find(el=>el.dataset.ccDetail===type&&!el.hidden&&!el.disabled&&canAnyCc(el.dataset.ccViewPerm)&&canAnyCc(el.dataset.ccActionPerm));
    if(!trigger)return;
    state.modalRows=state.details[type];state.modalPage=0;state.modalType=type;
    txt('cc-modal-title',title||'Detalle');txt('cc-modal-subtitle',state.modalRows.length+' tickets');modal.hidden=false;renderModalPage();
  }
  function renderModalPage(){
    const pages=Math.max(1,Math.ceil(state.modalRows.length/state.modalSize));state.modalPage=Math.max(0,Math.min(state.modalPage,pages-1));
    txt('cc-modal-page-info','Página '+(state.modalPage+1)+' de '+pages);
    if($('cc-modal-prev'))$('cc-modal-prev').disabled=state.modalPage===0;if($('cc-modal-next'))$('cc-modal-next').disabled=state.modalPage>=pages-1;
    if($('cc-modal-thead'))$('cc-modal-thead').innerHTML=tableHead();renderRows(state.modalRows.slice(state.modalPage*state.modalSize,(state.modalPage+1)*state.modalSize),$('cc-modal-tbody'));
  }
  function changeModalPage(dir){state.modalPage+=dir;renderModalPage();}
  function closeModal(){const modal=$('cc-detail-modal');if(modal)modal.hidden=true;state.modalRows=[];state.modalType='';const body=$('cc-modal-tbody');if(body)body.innerHTML='';}
  function normalizeCallCenterView(payload){const view=payload&&payload.view;return view==='u365-proyectos'||view==='u365-equipos'?view:'dashboard';}
  function openU365View(view){if(!window.ManttoRouter||!canU365(view)||!canCc(U365_PERMS[view]+'.ABRIR_DETALLE'))return;window.ManttoRouter.go('callcenter',{view:view});}
  function returnToCallCenterOrigin(){if(!window.ManttoRouter)return;window.ManttoRouter.back({fallbackRoute:'callcenter',fallbackPayload:{view:'dashboard'}});}

  async function ensureU365Loaded(view){
    if(!canU365(view))return;
    if(state.u365Loaded[view]){renderU365Details();return;}
    if(state.u365Loading[view])return state.u365Loading[view];
    const context=state.context,revision=state.u365Revision;
    const key=view==='u365-proyectos'?'proy':'eq',countId='cc-u365-'+key+'-count';
    const path=view==='u365-proyectos'?'/api/operacion/dashboard-call-center/u365/proyectos':'/api/operacion/dashboard-call-center/u365/equipos';
    txt(countId,'Cargando U365D…');
    state.u365Loading[view]=(async()=>{
      try{
        const rows=await fetchU365Pages(path+'?criticos_periodo='+state.critPeriodo+'&min_fallas='+state.critFallas);
        if(context!==state.context||revision!==state.u365Revision||!canU365(view))return;
        if(view==='u365-proyectos')state.u365Proyectos=rows;else state.u365Equipos=rows;
        state.u365Loaded[view]=true;renderU365Details();
      }catch(error){
        if(context!==state.context||revision!==state.u365Revision)return;
        txt(countId,'Error: '+error.message);
        const body=$('cc-u365-'+key+'-tbody');if(body)body.innerHTML='<tr><td colspan="'+(key==='proy'?14:13)+'" class="cc-empty">No fue posible cargar U365D. Regresa y vuelve a abrir el detalle.</td></tr>';
      }finally{if(context===state.context&&revision===state.u365Revision)state.u365Loading[view]=null;}
    })();
    return state.u365Loading[view];
  }
  async function applyCallCenterView(view){
    const next=normalizeCallCenterView({view});
    state.activeView=next;closeModal();
    if(next!=='dashboard'&&state.loading){state.revision++;state.controller?.abort();state.loading=false;clearPeriod();}
    const allowed=next==='dashboard'||canU365(next);
    const dashboard=$('cc-dashboard-view'),proyectos=$('cc-u365-proyectos-view'),equipos=$('cc-u365-equipos-view');
    if(dashboard)dashboard.hidden=next!=='dashboard';if(proyectos)proyectos.hidden=next!=='u365-proyectos';if(equipos)equipos.hidden=next!=='u365-equipos';
    if(next!=='dashboard'){
      if(!allowed){const key=next==='u365-proyectos'?'proy':'eq';txt('cc-u365-'+key+'-count','Sin autorización');const tb=$('cc-u365-'+key+'-tbody');if(tb)tb.innerHTML='';return;}
      await ensureU365Loaded(next);
    }else if(!state.ready&&!state.loading)await loadData();else if(state.ready){render();applyPermissions();}
  }
  async function init(payload){
    state.requestedView=normalizeCallCenterView(payload);
    try{if(window.EstadosVisuales_gnral)await window.EstadosVisuales_gnral.load();await loadHtml();syncCriticidadFromSession();applyPermissions();await applyCallCenterView(state.requestedView);}
    catch(error){setStatus('error',error.message||'Error cargando Call Center');console.error('[Call Center]',error);}
  }
  const U365_PROY_COLS=[
    {key:'proyecto',label:'Proyecto',type:'text'},
    {key:'zona',label:'Zona',type:'text'},
    {key:'equipos_activos',label:'Equipos activos',type:'number'},
    {key:'equipos_con_llamadas_365',label:'Equipos con llamadas',type:'number'},
    {key:'llamadas_365',label:'Llamadas U365D',type:'number'},
    {key:'resp_cliente_365',label:'Resp. Cliente',type:'number'},
    {key:'fallas_blt_365',label:'Resp. BLT',type:'number'},
    {key:'sin_responsabilidad_365',label:'Sin responsabilidad',type:'number'},
    {key:'promedio_llamadas_por_equipo',label:'Prom. por equipo',type:'number'},
    {key:'mtbc_anio',label:'MTBC Año Actual',type:'number'},
    {key:'mtbc_365',label:'MTBC U365',type:'number'},
    {key:'equipos_criticos',label:'Equipos críticos',type:'number'},
    {key:'ultima_llamada_365',label:'Última llamada',type:'date'},
    {key:'ultima_falla_blt_365',label:'Última falla BLT',type:'date'}
  ];
  const U365_EQ_COLS=[
    {key:'proyecto',label:'Proyecto',type:'text'},
    {key:'numero_equipo',label:'Equipo',type:'text'},
    {key:'referencia_en_sitio',label:'Ref. en sitio',type:'text'},
    {key:'zona',label:'Zona',type:'text'},
    {key:'llamadas_365',label:'Llamadas U365D',type:'number'},
    {key:'resp_cliente_365',label:'Resp. Cliente',type:'number'},
    {key:'fallas_blt_365',label:'Resp. BLT',type:'number'},
    {key:'sin_responsabilidad_365',label:'Sin responsabilidad',type:'number'},
    {key:'mtbc_anio',label:'MTBC Año Actual',type:'number'},
    {key:'mtbc_365',label:'MTBC U365',type:'number'},
    {key:'es_critico',label:'Crítico',type:'number'},
    {key:'ultima_llamada_365',label:'Última llamada',type:'date'},
    {key:'ultima_falla_blt_365',label:'Última falla BLT',type:'date'}
  ];
  function u365SortValue(row,col){const value=row&&row[col.key];if(col.type==='number'){if(value==null||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}if(col.type==='date'){const date=ymd(value);return date||null;}return nrm(value).toLocaleLowerCase('es-MX');}
  function sortedU365Rows(rows,cols,view){const active=state.u365Sort.view===view?state.u365Sort:null;if(!active||!active.key)return rows.slice();const col=cols.find(c=>c.key===active.key);if(!col)return rows.slice();const direction=active.direction==='desc'?-1:1;return rows.slice().sort((a,b)=>{const av=u365SortValue(a,col),bv=u365SortValue(b,col);if(av==null&&bv==null)return 0;if(av==null)return 1;if(bv==null)return -1;if(col.type==='number')return (av-bv)*direction;return String(av).localeCompare(String(bv),'es-MX',{numeric:true,sensitivity:'base'})*direction;});}
  function sortU365(view,key){if(state.u365Sort.view===view&&state.u365Sort.key===key)state.u365Sort.direction=state.u365Sort.direction==='asc'?'desc':'asc';else state.u365Sort={view:view,key:key,direction:'asc'};state.u365Page[view]=0;renderU365Details();}
  function changeU365Page(view,dir){const rows=view==='u365-proyectos'?state.u365Proyectos:state.u365Equipos;const pages=Math.max(1,Math.ceil(rows.length/state.u365PageSize));state.u365Page[view]=Math.max(0,Math.min((state.u365Page[view]||0)+dir,pages-1));renderU365Details();}
  function renderU365Pagination(view,rows,infoId,prevId,nextId,label){const pages=Math.max(1,Math.ceil(rows.length/state.u365PageSize));const page=Math.max(0,Math.min(state.u365Page[view]||0,pages-1));state.u365Page[view]=page;const start=rows.length?page*state.u365PageSize+1:0;const end=Math.min((page+1)*state.u365PageSize,rows.length);txt(infoId,rows.length?`${start}-${end} de ${rows.length.toLocaleString('es-MX')} ${label} · Página ${page+1} de ${pages}`:`0 ${label}`);if($(prevId))$(prevId).disabled=page===0;if($(nextId))$(nextId).disabled=page>=pages-1;return rows.slice(page*state.u365PageSize,page*state.u365PageSize+state.u365PageSize);}
  function renderU365Head(id,cols,view){const head=$(id);if(!head)return;head.innerHTML='<tr>'+cols.map(col=>{const active=state.u365Sort.view===view&&state.u365Sort.key===col.key;const arrow=active?(state.u365Sort.direction==='asc'?'▲':'▼'):'';return `<th><button type="button" class="cc-sort-head${active?' is-active':''}" data-u365-view="${view}" data-u365-key="${col.key}" aria-sort="${active?(state.u365Sort.direction==='asc'?'ascending':'descending'):'none'}"><span>${esc(col.label)}</span><span class="cc-sort-arrow">${arrow}</span></button></th>`;}).join('')+'</tr>';head.querySelectorAll('[data-u365-key]').forEach(btn=>btn.addEventListener('click',()=>sortU365(btn.dataset.u365View,btn.dataset.u365Key)));}
  function renderU365Details(){renderU365Head('cc-u365-proy-thead',U365_PROY_COLS,'u365-proyectos');renderU365Head('cc-u365-eq-thead',U365_EQ_COLS,'u365-equipos');const proRows=sortedU365Rows(canU365('u365-proyectos')?state.u365Proyectos:[],U365_PROY_COLS,'u365-proyectos'),eqRows=sortedU365Rows(canU365('u365-equipos')?state.u365Equipos:[],U365_EQ_COLS,'u365-equipos');txt('cc-u365-proy-count',proRows.length.toLocaleString('es-MX')+' proyectos');txt('cc-u365-eq-count',eqRows.length.toLocaleString('es-MX')+' equipos');const proPageRows=renderU365Pagination('u365-proyectos',proRows,'cc-u365-proy-page-info','cc-u365-proy-prev','cc-u365-proy-next','proyectos'),eqPageRows=renderU365Pagination('u365-equipos',eqRows,'cc-u365-eq-page-info','cc-u365-eq-prev','cc-u365-eq-next','equipos');const pTb=$('cc-u365-proy-tbody'),eTb=$('cc-u365-eq-tbody');if(pTb)pTb.innerHTML=proPageRows.length?proPageRows.map(p=>`<tr><td>${linkProyecto(p.proyecto,[])}</td><td>${esc(p.zona)}</td><td>${esc(p.equipos_activos)}</td><td>${esc(p.equipos_con_llamadas_365)}</td><td>${esc(p.llamadas_365)}</td><td>${esc(p.resp_cliente_365)}</td><td>${esc(p.fallas_blt_365)}</td><td>${esc(p.sin_responsabilidad_365)}</td><td>${esc(p.promedio_llamadas_por_equipo)}</td><td>${fmtMtbc(p.mtbc_anio)}</td><td>${fmtMtbc(p.mtbc_365)}</td><td>${esc(p.equipos_criticos)}</td><td>${fmtDate(p.ultima_llamada_365)}</td><td>${fmtDate(p.ultima_falla_blt_365)}</td></tr>`).join(''):'<tr><td colspan="14" class="cc-empty">Sin datos de los últimos 365 días</td></tr>';if(eTb)eTb.innerHTML=eqPageRows.length?eqPageRows.map(e=>`<tr><td>${linkProyecto(e.proyecto,[])}</td><td>${linkEquipo(e.numero_equipo,Number(e.es_critico)===1?['CRITICO']:[])}</td><td>${esc(e.referencia_en_sitio)}</td><td>${esc(e.zona)}</td><td>${esc(e.llamadas_365)}</td><td>${esc(e.resp_cliente_365)}</td><td>${esc(e.fallas_blt_365)}</td><td>${esc(e.sin_responsabilidad_365)}</td><td>${fmtMtbc(e.mtbc_anio)}</td><td>${fmtMtbc(e.mtbc_365)}</td><td>${Number(e.es_critico)===1?'Sí':'No'}</td><td>${fmtDate(e.ultima_llamada_365)}</td><td>${fmtDate(e.ultima_falla_blt_365)}</td></tr>`).join(''):'<tr><td colspan="13" class="cc-empty">Sin datos de los últimos 365 días</td></tr>';bindStableDetailNavigation(pTb);bindStableDetailNavigation(eTb);}

  window.ManttoCallCenter={init,reload:loadData};
})();
