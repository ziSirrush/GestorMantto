(function(){
  'use strict';

  const MODULE_VERSION = '20261130-movimientos-criticos-semanal-v001';
  const CRITICAL_THRESHOLD = 3;
  const state = {
    htmlLoaded:false,
    bound:false,
    catalog:[],
    movements:[],
    snapshot:[],
    cut:null,
    loading:false,
    contextRevision:0,
    catalogRevision:0,
    cutRevision:0,
    loadingKey:'',
    weeklyRevision:0,
    weeklyYear:'',
    weeklyScope:'',
    weeklyRows:[],
    weeklyStatus:'idle'
  };

  function API(){ return (window.MANTTO_API_BASE || 'http://localhost:3001').replace(/\/$/, ''); }
  function $(id){ return document.getElementById(id); }
  function esc(value){
    return String(value == null || value === '' ? '—' : value).replace(/[&<>"']/g, function(char){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char];
    });
  }
  function text(id,value){ const el=$(id); if(el) el.textContent=value; }
  function val(id){ const el=$(id); return el ? String(el.value || '').trim() : ''; }
  function num(value){ const parsed=Number(value); return Number.isFinite(parsed) ? parsed : 0; }
  function int(value){ return num(value).toLocaleString('es-MX'); }
  function norm(value){ return String(value == null ? '' : value).trim(); }
  function normLower(value){ return norm(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''); }
  function qs(params){
    const search=new URLSearchParams();
    Object.entries(params || {}).forEach(function(entry){
      const key=entry[0], value=entry[1];
      if(value !== undefined && value !== null && String(value).trim() !== '') search.set(key, value);
    });
    return search.toString();
  }

  function fmtDate(value){
    if(!value) return '—';
    const raw=String(value).trim();
    const match=raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(match) return match[3]+'/'+match[2]+'/'+match[1];
    const date=new Date(raw);
    return Number.isNaN(date.getTime()) ? raw : date.toLocaleDateString('es-MX',{timeZone:'America/Mexico_City'});
  }

  function fmtDateTime(value){
    if(!value) return '—';
    const raw=String(value).trim();
    const match=raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
    if(match) return match[3]+'/'+match[2]+'/'+match[1]+(match[4] ? ' '+match[4]+':'+match[5] : '');
    const date=new Date(raw);
    if(Number.isNaN(date.getTime())) return raw;
    return date.toLocaleString('es-MX',{timeZone:'America/Mexico_City',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  }

  function fmtProject(value){
    if(window.ManttoProyectos && typeof window.ManttoProyectos.formatProyectoName === 'function'){
      try{return window.ManttoProyectos.formatProyectoName(value);}catch(_error){}
    }
    if(typeof window.formatProyectoName === 'function'){
      try{return window.formatProyectoName(value);}catch(_error){}
    }
    return norm(value) || '—';
  }

  async function requestJson(path,options){
    const opts=Object.assign({method:'GET'}, options || {});
    if(window.ManttoAuth && typeof window.ManttoAuth.api === 'function'){
      return window.ManttoAuth.api(path, opts);
    }

    const headers=Object.assign({'Accept':'application/json'}, opts.headers || {});
    if(opts.body != null && !headers['Content-Type']) headers['Content-Type']='application/json';
    if(window.ManttoAuth && typeof window.ManttoAuth.authHeaders === 'function') Object.assign(headers, window.ManttoAuth.authHeaders());
    const response=await fetch(API()+path, Object.assign({}, opts, {headers:headers, cache:'no-store'}));
    const raw=await response.text();
    let data={};
    try{ data=raw ? JSON.parse(raw) : {}; }
    catch(_error){ throw new Error('Respuesta no JSON del backend ('+response.status+').'); }
    if(!response.ok || data.ok === false) throw new Error(data.message || data.error || 'Error consultando backend');
    return data;
  }

  function setStatus(type,message){
    const el=$('mc-status');
    if(!el) return;
    el.className='mc-status '+(type || 'loading');
    el.innerHTML='<span class="mc-dot"></span><span>'+esc(message || 'Cargando...')+'</span>';
  }

  function isProgrammer(){
    if(window.ManttoAuth && typeof window.ManttoAuth.isViewingAs === 'function' && window.ManttoAuth.isViewingAs()) return false;
    const user=window.ManttoAuth && typeof window.ManttoAuth.getUser === 'function' ? window.ManttoAuth.getUser() : null;
    const roles=[];
    if(user && user.rol) roles.push(user.rol);
    if(user && Array.isArray(user.roles)) roles.push.apply(roles,user.roles);
    return roles.some(function(role){ return norm(role).toLowerCase().startsWith('programador'); });
  }

  async function loadHtml(){
    if(state.htmlLoaded) return;
    const view=$('view-movimientos-criticos') || document.querySelector('[data-view="movimientos-criticos"]');
    if(!view) throw new Error('No existe el contenedor de Movimientos Críticos. La integración de ruta corresponde a Fase 4.');

    const response=await fetch('./modules/movimientos-criticos/movimientos-criticos.html?v='+MODULE_VERSION,{cache:'no-store'});
    if(!response.ok) throw new Error('No fue posible cargar la vista de Movimientos Críticos.');
    const html=await response.text();
    if(!html.trim()) throw new Error('La vista de Movimientos Críticos está vacía.');
    view.innerHTML=html;
    state.htmlLoaded=true;
    bind();
  }

  function bind(){
    if(state.bound) return;
    state.bound=true;

    document.querySelectorAll('[data-mc-action]').forEach(function(button){
      button.addEventListener('click',function(){
        const action=button.dataset.mcAction;
        if(action === 'refresh') refresh();
        else if(action === 'apply') applyFilters();
        else if(action === 'clear') clearFilters();
        else if(action === 'cut') runManualCut();
      });
    });

    const year=$('mc-year');
    const week=$('mc-week');
    const search=$('mc-search');
    const type=$('mc-type');
    const zone=$('mc-zone');

    if(year) year.addEventListener('change',function(){
      fillWeeks(year.value,'');clearCutView('Selecciona una semana');loadWeeklySummary(year.value);
    });
    if(week) week.addEventListener('change',function(){ loadSelectedCut(); });
    if(type) type.addEventListener('change',applyFilters);
    if(zone) zone.addEventListener('change',applyFilters);
    if(search) search.addEventListener('keydown',function(event){ if(event.key === 'Enter'){ event.preventDefault(); applyFilters(); } });

    $('mc-weekly-body')?.addEventListener('click',function(event){
      const button=event.target.closest('[data-mc-summary-week]');
      if(!button||button.disabled||state.weeklyYear!==val('mc-year'))return;
      const week=button.dataset.mcSummaryWeek;
      if(!catalogRow(state.weeklyYear,week))return;
      const select=$('mc-week');if(!select)return;
      select.value=week;loadSelectedCut();
    });
    document.addEventListener('mantto:logout',clearContext);
    document.addEventListener('mantto:view-user-changed',clearContext);
    document.addEventListener('mantto:auth-ready',clearContext);
    document.addEventListener('mantto:permissions-updated',function(){
      clearContext();
      if(window.ManttoRouter?.getCurrent?.().route==='movimientos-criticos'&&
         window.ManttoPermissions?.canNavigate?.('movimientos-criticos')===true)init();
    });
    const manual=$('mc-manual-cut');
    if(manual) manual.hidden=!isProgrammer();
  }

  function catalogRow(anio,semana){
    return state.catalog.find(function(row){
      return String(row.anio_iso) === String(anio) && String(row.semana_iso) === String(semana);
    }) || null;
  }

  function fillYears(selected){
    const el=$('mc-year');
    if(!el) return;
    const years=[...new Set(state.catalog.map(function(row){ return String(row.anio_iso); }))];
    el.innerHTML=years.length
      ? '<option value="">Selecciona</option>'+years.map(function(year){ return '<option value="'+esc(year)+'">'+esc(year)+'</option>'; }).join('')
      : '<option value="">Sin cortes disponibles</option>';
    if(selected && years.includes(String(selected))) el.value=String(selected);
  }

  function fillWeeks(year,selected){
    const el=$('mc-week');
    if(!el) return;
    if(!year){ el.innerHTML='<option value="">Selecciona un año</option>'; return; }
    const rows=state.catalog.filter(function(row){ return String(row.anio_iso) === String(year); });
    el.innerHTML=rows.length
      ? '<option value="">Selecciona</option>'+rows.map(function(row){
          const label='Semana '+row.semana_iso+' · '+fmtDate(row.fecha_inicio)+' al '+fmtDate(row.fecha_fin);
          return '<option value="'+esc(row.semana_iso)+'">'+esc(label)+'</option>';
        }).join('')
      : '<option value="">Sin semanas disponibles</option>';
    if(selected && rows.some(function(row){ return String(row.semana_iso) === String(selected); })) el.value=String(selected);
  }

  async function loadCatalog(options){
    const opts=options || {};
    const revision=++state.catalogRevision;
    const context=state.contextRevision;
    const previousYear=val('mc-year');
    const previousWeek=val('mc-week');
    const data=await requestJson('/api/movimientos-criticos/semanas');
    if(revision!==state.catalogRevision||context!==state.contextRevision)return {stale:true};
    state.catalog=Array.isArray(data.data) ? data.data : [];

    let targetYear=opts.anio || (opts.preserveSelection ? previousYear : '');
    let targetWeek=opts.semana || (opts.preserveSelection ? previousWeek : '');
    if(!catalogRow(targetYear,targetWeek)&&state.catalog.length){
      targetYear=String(state.catalog[0].anio_iso);
      targetWeek=String(state.catalog[0].semana_iso);
    }

    fillYears(targetYear);
    fillWeeks(targetYear,targetWeek);
    if($('mc-year')) $('mc-year').value=targetYear || '';
    if($('mc-week')) $('mc-week').value=targetWeek || '';
    loadWeeklySummary(targetYear || '');
    return {anio:targetYear,semana:targetWeek};
  }

  function parseWeeklyRows(payload,year){
    if(payload?.ok!==true||payload.mode!=='MOVIMIENTOS_CRITICOS_RESUMEN_SEMANAL_V001'||
       String(payload.anio_iso)!==String(year)||!Array.isArray(payload.data)||
       !['CORPORATIVO_HISTORICO','EQUIPOS_VISIBLES_ACTUALES'].includes(payload.alcance))
      throw new Error('Resumen semanal no disponible en la API.');
    const seen=new Set();
    return payload.data.map(row=>{
      const week=Number(row.semana_iso),total=row.equipos_totales,critical=row.equipos_criticos;
      if(String(row.anio_iso)!==String(year)||!Number.isInteger(week)||week<1||week>53||seen.has(week))
        throw new Error('La API devolvió semanas inválidas o duplicadas.');
      seen.add(week);
      const valid=Number.isSafeInteger(total)&&total>=0&&Number.isSafeInteger(critical)&&critical>=0&&critical<=total;
      return {...row,semana_iso:week,equipos_totales:valid?total:null,equipos_criticos:valid?critical:null};
    }).sort((a,b)=>a.semana_iso-b.semana_iso);
  }
  function chartWeeklyMarkup(rows){
    if(!rows.length||!rows.some(r=>r.equipos_totales!==null))return '';
    const width=940,height=300,left=74,right=22,top=18,bottom=48;
    const minWeek=rows[0].semana_iso,maxWeek=rows[rows.length-1].semana_iso;
    const span=Math.max(1,maxWeek-minWeek);
    const x=w=>minWeek===maxWeek?(left+width-right)/2:left+(w-minWeek)/span*(width-left-right);
    const maximum=Math.max(1,...rows.map(r=>r.equipos_totales??0));
    const magnitude=10**Math.floor(Math.log10(maximum/4));
    const unit=Math.max(1,Math.ceil(maximum/(4*magnitude))*magnitude);
    const maxY=unit*4,base=height-bottom;
    const y=n=>base-n/maxY*(base-top);
    const parts=['<title>Equipos evaluados y críticos por semana</title>','<desc>Los huecos corresponden a semanas sin datos de corte. Los valores exactos se encuentran en la tabla.</desc>'];
    for(let i=0;i<=4;i++){
      const v=i*unit,py=y(v);
      parts.push('<line class="mc-weekly-chart-grid" x1="'+left+'" y1="'+py+'" x2="'+(width-right)+'" y2="'+py+'"/>',
        '<text class="mc-weekly-chart-label" x="'+(left-9)+'" y="'+(py+4)+'" text-anchor="end">'+esc(int(v))+'</text>');
    }
    parts.push('<line class="mc-weekly-chart-axis" x1="'+left+'" y1="'+top+'" x2="'+left+'" y2="'+base+'"/>',
      '<line class="mc-weekly-chart-axis" x1="'+left+'" y1="'+base+'" x2="'+(width-right)+'" y2="'+base+'"/>',
      '<text class="mc-weekly-chart-label" x="16" y="'+((top+base)/2)+'" text-anchor="middle" transform="rotate(-90 16 '+((top+base)/2)+')">Equipos</text>',
      '<text class="mc-weekly-chart-label" x="'+((left+width-right)/2)+'" y="292" text-anchor="middle">Semanas ISO</text>');
    const tickStep=Math.max(1,Math.ceil((maxWeek-minWeek+1)/12));
    for(let week=minWeek;week<=maxWeek;week++){
      if(week!==maxWeek&&(week-minWeek)%tickStep!==0)continue;
      parts.push('<text class="mc-weekly-chart-label" x="'+x(week)+'" y="'+(base+18)+'" text-anchor="middle">'+week+'</text>');
    }
    for(const [key,color,label] of [['equipos_totales','#15803d','Equipos totales'],['equipos_criticos','#dc2626','Equipos críticos']]){
      let points=[],prior=null;
      function flush(){if(points.length>1)parts.push('<polyline class="mc-weekly-chart-series" stroke="'+color+'" points="'+points.join(' ')+'"/>');points=[];}
      for(const row of rows){
        const value=row[key],week=row.semana_iso;
        if(value===null||(prior!==null&&week!==prior+1))flush();
        if(value===null){prior=null;continue;}
        points.push(x(week)+','+y(value));prior=week;
      }
      flush();
      for(const row of rows){
        const value=row[key];if(value===null)continue;
        parts.push('<circle class="mc-weekly-chart-point" cx="'+x(row.semana_iso)+'" cy="'+y(value)+'" r="4" fill="'+color+'"><title>Semana '+row.semana_iso+' · '+label+': '+esc(int(value))+'</title></circle>');
      }
    }
    return parts.join('');
  }
  function renderWeeklySummary(message){
    const rows=state.weeklyRows,year=state.weeklyYear;
    text('mc-weekly-title',year?'Evolución semanal · '+year:'Evolución semanal');
    text('mc-weekly-scope',state.weeklyScope==='CORPORATIVO_HISTORICO'?'Totales históricos corporativos al cierre.':
      state.weeklyScope==='EQUIPOS_VISIBLES_ACTUALES'?'Equipos evaluados en cada corte que pertenecen a tu alcance vigente.':
      'Selecciona un año para consultar sus cortes cerrados.');
    const chart=$('mc-weekly-chart'),wrap=$('mc-weekly-chart-wrap'),body=$('mc-weekly-body');
    const markup=chartWeeklyMarkup(rows);
    if(chart)chart.innerHTML=markup;
    if(wrap)wrap.hidden=!markup;
    if(!body)return;
    const selected=val('mc-week');
    const value=n=>n===null?'—':int(n);
    if(rows.length){
      const invalid=rows.filter(r=>r.equipos_totales===null).length;
      text('mc-weekly-status',int(rows.length)+' cortes cerrados'+(invalid?' · '+invalid+' sin conteos verificables':'')+'.');
      body.innerHTML=rows.slice().reverse().map(row=>{
        const active=String(row.semana_iso)===selected;
        const selectable=Boolean(catalogRow(year,row.semana_iso));
        return '<tr data-selected="'+active+'"><td><button type="button" class="mc-link" data-mc-summary-week="'+row.semana_iso+'"'+(active?' aria-current="true"':'')+(!selectable?' disabled':'')+'>Semana '+row.semana_iso+'</button></td>'+
          '<td>'+esc(fmtDate(row.fecha_inicio))+' al '+esc(fmtDate(row.fecha_fin))+'</td>'+
          '<td class="mc-number mc-total-number">'+esc(value(row.equipos_totales))+'</td>'+
          '<td class="mc-number mc-critical-number">'+esc(value(row.equipos_criticos))+'</td></tr>';
      }).join('');
    }else{
      const label=message||'No hay cortes cerrados para mostrar.';
      text('mc-weekly-status',label);
      body.innerHTML='<tr><td colspan="4" class="mc-empty">'+esc(label)+'</td></tr>';
    }
  }
  async function loadWeeklySummary(year){
    const revision=++state.weeklyRevision,context=state.contextRevision;
    state.weeklyYear=String(year||'');state.weeklyRows=[];state.weeklyScope='';state.weeklyStatus='loading';
    renderWeeklySummary(year?'Consultando cortes cerrados del año…':'Selecciona un año.');
    if(!year){state.weeklyStatus='idle';return;}
    try{
      const payload=await requestJson('/api/movimientos-criticos/resumen-semanal?'+qs({anio:year}));
      if(revision!==state.weeklyRevision||context!==state.contextRevision||val('mc-year')!==String(year))return;
      state.weeklyRows=parseWeeklyRows(payload,year);state.weeklyScope=payload.alcance;state.weeklyStatus='ready';
      renderWeeklySummary();
    }catch(error){
      if(revision!==state.weeklyRevision||context!==state.contextRevision)return;
      state.weeklyRows=[];state.weeklyScope='';state.weeklyStatus='error';
      renderWeeklySummary('No fue posible consultar el resumen semanal: '+String(error?.message||'Error').slice(0,180));
    }
  }
  function clearContext(){
    state.contextRevision++;state.catalogRevision++;state.weeklyRevision++;
    state.catalog=[];state.weeklyRows=[];state.weeklyYear='';state.weeklyScope='';state.weeklyStatus='idle';
    fillYears('');fillWeeks('','');clearCutView('Sin datos cargados');
    renderWeeklySummary('Sin datos cargados.');
    setStatus('loading','Sin datos cargados');
    const manual=$('mc-manual-cut');if(manual)manual.hidden=!isProgrammer();
  }

  function fillZones(){
    const el=$('mc-zone');
    if(!el) return;
    const selected=val('mc-zone');
    const map=new Map();
    state.snapshot.forEach(function(row){
      const id=num(row.zona_id);
      const name=norm(row.zona);
      if(id > 0 && !map.has(id)) map.set(id,name || ('Zona '+id));
    });
    const rows=[...map.entries()].sort(function(a,b){ return String(a[1]).localeCompare(String(b[1]),'es'); });
    el.innerHTML='<option value="">Todas</option>'+rows.map(function(row){ return '<option value="'+row[0]+'">'+esc(row[1])+'</option>'; }).join('');
    if(selected && rows.some(function(row){ return String(row[0]) === String(selected); })) el.value=selected;
  }

  function typeLabel(type){
    return String(type || '').toUpperCase() === 'ENTRA_CRITICO' ? 'Entra a crítico' : 'Sale de crítico';
  }

  function typeTag(type){
    const inside=String(type || '').toUpperCase() === 'ENTRA_CRITICO';
    return '<span class="mc-tag '+(inside ? 'in' : 'out')+'"><i></i>'+esc(typeLabel(type))+'</span>';
  }

  function countPill(value){
    const amount=num(value);
    return '<span class="mc-count-pill '+(amount >= CRITICAL_THRESHOLD ? 'critical' : '')+'">'+esc(amount)+'</span>';
  }

  function movementMatches(row){
    const type=val('mc-type');
    const zone=val('mc-zone');
    const search=normLower(val('mc-search'));
    if(type && String(row.tipo || '').toUpperCase() !== type) return false;
    if(zone && String(num(row.zona_id)) !== String(num(zone))) return false;
    if(search){
      const haystack=[row.equipo,row.proyecto,row.referencia_en_sitio,row.zona,row.supervisor,row.tipo]
        .map(normLower).join(' | ');
      if(!haystack.includes(search)) return false;
    }
    return true;
  }

  function visibleSnapshot(){
    const zone=val('mc-zone');
    if(!zone) return state.snapshot.slice();
    return state.snapshot.filter(function(row){ return String(num(row.zona_id)) === String(num(zone)); });
  }

  function renderKpis(filtered){
    const entradas=filtered.filter(function(row){ return String(row.tipo || '').toUpperCase() === 'ENTRA_CRITICO'; }).length;
    const salidas=filtered.filter(function(row){ return String(row.tipo || '').toUpperCase() === 'SALE_CRITICO'; }).length;
    const snapshot=visibleSnapshot();
    const critical=snapshot.filter(function(row){ return row.es_critico === true || num(row.fallas_blt_u35) >= CRITICAL_THRESHOLD; }).length;
    text('mc-kpi-total',int(filtered.length));
    text('mc-kpi-in',int(entradas));
    text('mc-kpi-out',int(salidas));
    text('mc-kpi-critical',int(critical));
    text('mc-kpi-evaluated',int(snapshot.length));
  }

  function bindRowLinks(root){
    root.querySelectorAll('[data-mc-equipo]').forEach(function(button){
      button.addEventListener('click',function(event){
        event.preventDefault();event.stopPropagation();
        const code=button.getAttribute('data-mc-equipo');
        if(window.ManttoDetails && typeof window.ManttoDetails.openEquipo === 'function') window.ManttoDetails.openEquipo(code);
      });
    });
    root.querySelectorAll('[data-mc-proyecto]').forEach(function(button){
      button.addEventListener('click',function(event){
        event.preventDefault();event.stopPropagation();
        const project=button.getAttribute('data-mc-proyecto');
        if(window.ManttoDetails && typeof window.ManttoDetails.openProyecto === 'function') window.ManttoDetails.openProyecto(project);
      });
    });
  }

  function renderRows(filtered){
    const body=$('mc-body');
    if(!body) return;
    const lineBase=Boolean(state.cut && state.cut.linea_base);
    if(!filtered.length){
      let message='Sin movimientos para los filtros seleccionados';
      if(lineBase && state.movements.length === 0) message='CORTE BASE · SIN MOVIMIENTOS COMPARABLES';
      else if(state.movements.length === 0) message='SIN MOVIMIENTOS ESTA SEMANA';
      body.innerHTML='<tr><td colspan="8" class="mc-empty">'+esc(message)+'</td></tr>';
      text('mc-count',message);
      return;
    }

    text('mc-count',int(filtered.length)+' movimientos mostrados');
    body.innerHTML=filtered.map(function(row){
      return '<tr>'
        +'<td>'+typeTag(row.tipo)+'</td>'
        +'<td>'+fmtDateTime(row.fecha_movimiento)+'</td>'
        +'<td class="mc-code"><button type="button" class="mc-link" data-mc-equipo="'+esc(row.equipo)+'">'+esc(row.equipo)+'</button></td>'
        +'<td><button type="button" class="mc-link" data-mc-proyecto="'+esc(row.proyecto)+'">'+esc(fmtProject(row.proyecto))+'</button></td>'
        +'<td>'+esc(row.zona)+'</td>'
        +'<td>'+countPill(row.fallas_anterior)+'</td>'
        +'<td>'+countPill(row.fallas_actual)+'</td>'
        +'<td>'+esc(row.supervisor)+'</td>'
        +'</tr>';
    }).join('');
    bindRowLinks(body);
  }

  function renderCutHeader(){
    const cut=state.cut || {};
    if(!cut.anio_iso || !cut.semana_iso){
      text('mc-title','Semana sin seleccionar');
      text('mc-range','Período: —');
      text('mc-cut-date','Corte: —');
      const baseline=$('mc-baseline'); if(baseline) baseline.hidden=true;
      return;
    }
    text('mc-title','Semana '+cut.semana_iso+' de '+cut.anio_iso);
    text('mc-range','Período: '+fmtDate(cut.fecha_inicio)+' al '+fmtDate(cut.fecha_fin));
    text('mc-cut-date','Corte: '+fmtDateTime(cut.fecha_corte));
    const baseline=$('mc-baseline'); if(baseline) baseline.hidden=!cut.linea_base;
  }

  function applyFilters(){
    const filtered=state.movements.filter(movementMatches);
    renderKpis(filtered);
    renderRows(filtered);
  }

  function clearFilters(){
    if($('mc-zone')) $('mc-zone').value='';
    if($('mc-type')) $('mc-type').value='';
    if($('mc-search')) $('mc-search').value='';
    applyFilters();
  }

  function clearCutView(message){
    state.cutRevision++;state.loading=false;state.loadingKey='';
    state.movements=[];
    state.snapshot=[];
    state.cut=null;
    fillZones();
    ['mc-kpi-total','mc-kpi-in','mc-kpi-out','mc-kpi-critical','mc-kpi-evaluated'].forEach(function(id){ text(id,'—'); });
    renderCutHeader();
    text('mc-count',message || 'Selecciona un corte semanal');
    const body=$('mc-body');
    if(body) body.innerHTML='<tr><td colspan="8" class="mc-empty">'+esc(message || 'Selecciona un corte semanal')+'</td></tr>';
  }

  async function loadSelectedCut(){
    const anio=val('mc-year');
    const semana=val('mc-week');
    if(!anio || !semana){ clearCutView('Selecciona un año y una semana'); return; }
    const key=anio+'-'+semana;
    if(state.loading&&state.loadingKey===key)return;
    const revision=++state.cutRevision,context=state.contextRevision;
    state.loading=true;state.loadingKey=key;
    if(state.weeklyStatus==='ready')renderWeeklySummary();
    setStatus('loading','Consultando corte semanal...');
    const body=$('mc-body');
    if(body) body.innerHTML='<tr><td colspan="8" class="mc-empty">Consultando corte semanal...</td></tr>';
    try{
      const query=qs({anio:anio,semana:semana});
      const results=await Promise.all([
        requestJson('/api/movimientos-criticos?'+query),
        requestJson('/api/movimientos-criticos/snapshot?'+query)
      ]);
      if(revision!==state.cutRevision||context!==state.contextRevision||val('mc-year')!==anio||val('mc-week')!==semana)return;
      const movementData=results[0] || {};
      const snapshotData=results[1] || {};
      state.movements=Array.isArray(movementData.data) ? movementData.data : [];
      state.snapshot=Array.isArray(snapshotData.data) ? snapshotData.data : [];
      state.cut=movementData.corte || snapshotData.corte || catalogRow(anio,semana) || null;
      fillZones();
      renderCutHeader();
      applyFilters();
      const lineBase=Boolean(state.cut && state.cut.linea_base);
      setStatus(lineBase ? 'warn' : 'ok', lineBase ? 'Corte base cargado' : 'Corte semanal actualizado');
    }catch(error){
      if(revision!==state.cutRevision||context!==state.contextRevision)return;
      state.movements=[];state.snapshot=[];state.cut=null;
      renderKpis([]);
      renderCutHeader();
      if(body) body.innerHTML='<tr><td colspan="8" class="mc-empty">Error: '+esc(error.message)+'</td></tr>';
      text('mc-count','No fue posible cargar el corte');
      setStatus('error',error.message);
    }finally{
      if(revision===state.cutRevision){state.loading=false;state.loadingKey='';}
    }
  }

  async function refresh(){
    if(state.loading) return;
    try{
      setStatus('loading','Actualizando catálogo...');
      const selection=await loadCatalog({preserveSelection:true});
      if(selection.stale)return;
      if(selection.anio && selection.semana) await loadSelectedCut();
      else{
        clearCutView('No hay cortes semanales disponibles');
        setStatus('warn','Sin cortes disponibles');
      }
    }catch(error){
      setStatus('error',error.message);
      clearCutView(error.message);
    }
  }

  async function runManualCut(){
    const button=$('mc-manual-cut');
    if(!button || button.disabled || !isProgrammer()) return;
    if(!window.confirm('Se ejecutará el último corte semanal pendiente de Movimientos Críticos. ¿Deseas continuar?')) return;
    button.disabled=true;
    setStatus('loading','Generando corte semanal...');
    try{
      const result=await requestJson('/api/movimientos-criticos/corte',{method:'POST',body:'{}'});
      const target={
        anio:result && (result.anio_iso || result.anio),
        semana:result && (result.semana_iso || result.semana)
      };
      const selection=await loadCatalog(target.anio && target.semana ? target : {});
      if(selection.stale)return;
      if(selection.anio && selection.semana) await loadSelectedCut();
      setStatus('ok',result && result.skipped ? 'El corte semanal ya estaba cerrado' : 'Corte semanal generado correctamente');
    }catch(error){
      setStatus('error',error.message);
    }finally{
      button.disabled=false;
    }
  }

  async function init(){
    try{
      await loadHtml();
      const selection=await loadCatalog({preserveSelection:true});
      if(selection.stale)return;
      if(selection.anio && selection.semana) await loadSelectedCut();
      else{
        clearCutView('No hay cortes semanales disponibles');
        setStatus('warn','Sin cortes disponibles');
      }
    }catch(error){
      setStatus('error',error.message);
      throw error;
    }
  }

  async function backgroundSync(){
    return refresh();
  }

  window.ManttoMovimientosCriticos={
    init:init,
    refresh:refresh,
    backgroundSync:backgroundSync,
    version:MODULE_VERSION
  };
})();
