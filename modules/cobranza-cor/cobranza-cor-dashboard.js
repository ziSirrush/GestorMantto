(function(){
  'use strict';
  if(window.ManttoCobranzaCorDashboard)return;
  const ROUTE='cobranza-dashboard',PATH='/api/cobranza-cor/dashboard';
  const keys=['cliente','ppns','supervisor','asesor','moneda'];
  const ALL_CURRENCIES='TODAS',CURRENCIES=['USD','EUR','MXN'];
  const emptyRates=()=>({USD:'',EUR:''});
  const currencyOptions=(codes=CURRENCIES)=>[[ALL_CURRENCIES,'Todas'],...CURRENCIES.filter(c=>codes.includes(c)).map(c=>[c,c])];
  const emptyFilters=()=>({cliente:'',ppns:'',supervisor:'',asesor:'',moneda:ALL_CURRENCIES});
  const state={root:null,seq:0,identity:'',filters:emptyFilters(),snapshot:null,views:new Map(),renderedKey:null,view:null,pending:false,requestDay:'',dayTimer:null,fx:emptyRates()};
  const projection=window.ManttoCobranzaCorProyeccion;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const active=()=>window.ManttoRouter?.getCurrent?.()?.route===ROUTE;
  const identity=()=>window.ManttoHttp?.scopeKey?.()||[window.ManttoAuth?.getActorUser?.()?.id_SB,window.ManttoAuth?.getUser?.()?.id_SB,window.ManttoAuth?.getViewUser?.()?.id_SB].join(':');
  const allowed=()=>window.ManttoPermissions?.canNavigate?.(ROUTE)===true;
  const money=(v,c)=>new Intl.NumberFormat('es-MX',{style:'currency',currency:c,currencyDisplay:'code',minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(v)||0);
  const id=k=>'ccor-ds-'+k;
  const cutClock=new Intl.DateTimeFormat('en-US',{
    timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
  });
  const clockParts=now=>Object.fromEntries(cutClock.formatToParts(now).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
  function mexicoDay(now=new Date()){
    const p=clockParts(now);
    return p.year+'-'+p.month+'-'+p.day;
  }
  const validCutDate=v=>{
    if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
    const n=Date.parse(v+'T00:00:00Z');
    return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===v;
  };
  function stopDayClock(){
    if(state.dayTimer!==null)window.clearTimeout(state.dayTimer);
    state.dayTimer=null;
  }
  function checkDayClock(){
    stopDayClock();
    if(!active()||!allowed()||!state.root||state.identity!==identity()||document.hidden)return;
    const now=new Date(),p=clockParts(now),day=p.year+'-'+p.month+'-'+p.day;
    // Una sola renovacion por dia observado, sin polling HTTP. El dia de
    // intento evita bucles si el reloj del dispositivo difiere del servidor.
    if(!state.pending&&state.requestDay&&state.requestDay!==day)load();
    // Verificacion local como maximo una vez por minuto, adelantada a medianoche.
    const elapsed=((Number(p.hour)*60+Number(p.minute))*60+Number(p.second))*1000+now.getMilliseconds();
    const delay=Math.max(100,Math.min(60000,86400000-elapsed+50));
    state.dayTimer=window.setTimeout(checkDayClock,delay);
  }
  function shell(){
    state.root.innerHTML='<div class="ccor-ec-page ccor-ds-page">'+
      '<section class="ccor-ec-card ccor-ec-hero"><div><p class="ccor-ec-eyebrow">CORELLIAN · COBRANZA</p><h1>Dashboard de Cobranza</h1><p>Saldos contractuales de hitos · moneda original · fuente Aiven</p></div><div class="ccor-ec-hero-actions"><button type="button" class="ccor-ec-btn ccor-ec-btn-primary" data-ds-refresh>Actualizar</button></div></section>'+
      '<section class="ccor-ec-card ccor-ds-filters">'+
      [['cliente','Cliente'],['ppns','Proyecto'],['supervisor','Supervisor'],['asesor','Vendedor'],['moneda','Moneda']].map(([k,title])=>'<label for="'+id(k)+'">'+title+'<select id="'+id(k)+'" data-ds-filter="'+k+'"><option value="'+(k==='moneda'?ALL_CURRENCIES:'')+'">'+(k==='moneda'?'Todas':'Todos')+'</option></select></label>').join('')+
      '<button type="button" class="ccor-ec-btn ccor-ds-reset" data-ds-reset>Limpiar filtros</button></section>'+
      '<div class="ccor-ds-status" role="status" aria-live="polite"></div><div class="ccor-ds-body"></div></div>';
    const select=state.root.querySelector('#'+id('moneda'));
    select.innerHTML=currencyOptions().map(([v,label])=>'<option value="'+esc(v)+'">'+esc(label)+'</option>').join('');
    select.value=state.filters.moneda;
    const page=state.root.querySelector('.ccor-ds-page');
    page.addEventListener('change',event=>{
      if(!active()||!allowed()||state.identity!==identity())return;
      const fx=event.target.dataset?.dsFx;
      if(fx==='USD'||fx==='EUR'){state.fx[fx]=event.target.value;updateGeneral();return;}
      const k=event.target.dataset?.dsFilter;
      if(!keys.includes(k))return;
      state.filters={...state.filters,[k]:event.target.value};
      applyFilters();
    });
    page.addEventListener('input',event=>{
      if(!active()||!allowed()||state.identity!==identity())return;
      const fx=event.target.dataset?.dsFx;
      if(fx==='USD'||fx==='EUR'){state.fx[fx]=event.target.value;updateGeneral();}
    });
    page.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button)return;
      if(!active()||!allowed()||state.identity!==identity())return;
      if(button.hasAttribute('data-ds-refresh')){load();return;}
      if(button.hasAttribute('data-ds-reset')){
        state.filters=emptyFilters();
        if(state.snapshot)renderFilters(state.snapshot);
        else keys.forEach(k=>{state.root.querySelector('#'+id(k)).value=state.filters[k];});
        applyFilters();return;
      }
      if(button.dataset.dsPpns&&window.ManttoPermissions?.canNavigate?.('cobranza-estados-cuenta')===true)
        window.ManttoRouter.open('cobranza-estados-cuenta',{ppns:button.dataset.dsPpns});
    });
  }
  function renderFilters(data){
    const catalog=data.catalogos||{};
    const lists={cliente:(catalog.cliente||[]).map(v=>[v,v]),ppns:(catalog.proyectos||[]).map(p=>[p.ppns,(p.proyecto||p.ppns)+' · '+p.ppns]),
      supervisor:(catalog.supervisor||[]).map(v=>[v,v]),asesor:(catalog.asesor||[]).map(v=>[v,v]),
      moneda:currencyOptions(data.monedas||CURRENCIES)};
    keys.forEach(k=>{
      const el=state.root.querySelector('#'+id(k));
      const options=k==='moneda'?lists[k]:[['','Todos'],...lists[k]];
      el.innerHTML=options.map(([v,label])=>'<option value="'+esc(v)+'">'+esc(label)+'</option>').join('');
      el.value=state.filters[k];
    });
  }
  function donut(k,c){
    const pieces=[['Corriente',k.corriente,'#2f8f2f'],['Vencido',k.vencido,'#b42318'],['Sin fecha',k.sin_fecha,'#66778a']];
    const r=48,perimeter=2*Math.PI*r;
    let offset=0;
    const circles=pieces.map(([,amount,color])=>{
      const len=k.total>0?Math.max(0,Math.min(perimeter,Number(amount)/k.total*perimeter)):0;
      const svg='<circle cx="60" cy="60" r="48" fill="none" stroke="'+color+'" stroke-width="18" stroke-dasharray="'+len+' '+(perimeter-len)+'" stroke-dashoffset="'+(-offset)+'" transform="rotate(-90 60 60)"></circle>';
      offset+=len;return len>0?svg:'';
    }).join('');
    return '<section class="ccor-ec-card ccor-ds-card"><h2>Composición de deuda</h2><div class="ccor-ds-donut-layout"><svg viewBox="0 0 120 120" role="img" aria-label="Composición de deuda"><circle cx="60" cy="60" r="48" fill="none" stroke="#e5ecf4" stroke-width="18"></circle>'+circles+'<text x="60" y="56" text-anchor="middle" class="ccor-ds-svg-label">DEUDA</text><text x="60" y="69" text-anchor="middle" class="ccor-ds-svg-label">'+esc(c)+'</text></svg><div class="ccor-ds-legend">'+pieces.map(([label,amount,color],i)=>'<div><i class="ccor-ds-dot ccor-ds-dot-'+i+'"></i><span>'+label+'</span><strong>'+esc(money(amount,c))+'</strong></div>').join('')+'</div></div></section>';
  }
  function aging(data,c){
    const max=Math.max(0,...data.map(r=>Number(r.importe)||0));
    return '<section class="ccor-ec-card ccor-ds-card"><h2>Añejamiento de deuda vencida</h2><p class="ccor-ds-muted">Días de atraso sobre la fecha estimada de pago.</p><div class="ccor-ds-bars">'+data.map(row=>{
      const width=max>0?Math.max(0,Math.min(100,row.importe/max*100)):0;
      return '<div class="ccor-ds-bar-row"><span>'+esc(row.rango)+' días</span><svg viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="'+esc(money(row.importe,c))+'"><rect width="100" height="10" fill="#e5ecf4" rx="2"></rect><rect width="'+width+'" height="10" fill="#0b66c3" rx="2"></rect></svg><strong>'+esc(money(row.importe,c))+'</strong></div>';
    }).join('')+'</div></section>';
  }
  function rankings(data,c,debtors){
    const clickable=window.ManttoPermissions?.canNavigate?.('cobranza-estados-cuenta')===true;
    return '<section class="ccor-ec-card ccor-ds-card"><h2>'+(debtors?'Top 10 deudores por hito':'Top 10 hitos con mayor deuda')+'</h2><div class="ccor-ec-table-wrap"><table class="ccor-ec-table ccor-ds-table"><thead><tr><th>#</th>'+(debtors?'<th>Cliente / proyecto</th>':'')+'<th>Hito</th><th>Saldo '+esc(c)+'</th></tr></thead><tbody>'+
      (data.length?data.map((r,i)=>'<tr><td>'+(i+1)+'</td>'+(debtors?'<td>'+(clickable?'<button type="button" class="ccor-ds-link" data-ds-ppns="'+esc(r.ppns)+'">'+esc(r.cliente)+'</button>':esc(r.cliente))+'<small>'+esc(r.proyecto)+' · '+esc(r.ppns)+'</small></td>':'')+'<td>'+esc(r.hito)+'</td><td class="ccor-ds-money">'+esc(money(r.importe,c))+'</td></tr>').join(''):'<tr><td colspan="'+(debtors?4:3)+'">Sin saldos pendientes para los filtros seleccionados.</td></tr>')+
      '</tbody></table></div></section>';
  }
  function renderCurrency(data,all){
    const k=data.kpis,c=data.moneda,q=data.calidad;
    const note='<section class="ccor-ec-card ccor-ds-note"><strong>Saldos actuales · '+esc(c)+'</strong>'+
      (!all?'<span>Saldo contractual de hitos activos, sin aditivas ni conversión monetaria. No se reconstruyen saldos históricos.</span>':'')+
      '<span>'+q.hitos_sin_fecha+' hitos con saldo sin fecha; '+q.sin_importe+' sin importe en '+esc(c)+
      (!all?'; '+q.sin_moneda+' registros sin moneda identificada. Los importes sin moneda no se suman.':'.')+'</span></section>';
    return '<section class="ccor-ds-currency-block" data-ds-currency="'+esc(c)+'" aria-label="Saldos '+esc(c)+'">'+
      (all?'<h2 class="ccor-ds-currency-title">'+esc(c)+'</h2>':'')+
      '<div class="ccor-ds-kpis">'+[['Deuda total','total','navy'],['Corriente','corriente','green'],['Vencido','vencido','red'],['Sin fecha','sin_fecha','muted']].map(([label,key,color])=>'<section class="ccor-ec-card ccor-ds-kpi ccor-ds-'+color+'"><span>'+label+'</span><strong>'+esc(money(k[key],c))+'</strong></section>').join('')+'</div>'+
      note+
      '<div class="ccor-ds-grid">'+donut(k,c)+aging(data.anejamiento,c)+'</div>'+
      '<div class="ccor-ds-grid ccor-ds-rankings">'+rankings(data.top_deudores,c,true)+rankings(data.top_hitos,c,false)+'</div></section>';
  }
  function status(text,busy=false){
    const el=state.root?.querySelector('.ccor-ds-status');
    if(el){el.textContent=text;el.dataset.loading=String(busy);}
  }
  function generalValues(data){
    let result;
    try{result=projection.consolidated(data,state.fx);}catch(error){
      return '<p role="alert">No se pudo calcular el resumen: '+esc(error.message)+'</p>';
    }
    const items=[['Deuda total','total','navy'],['Corriente','corriente','green'],['Vencido','vencido','red'],['Sin fecha','sin_fecha','muted']];
    return '<div class="ccor-ds-kpis">'+items.map(([label,key,color])=>'<section class="ccor-ec-card ccor-ds-kpi ccor-ds-'+color+'"><span>'+label+'</span><strong>'+esc(result.disponible?money(result.kpis[key],'MXN'):'—')+'</strong></section>').join('')+'</div>'+
      '<p class="ccor-ds-muted">'+(result.disponible?'Equivalencia en MXN con los tipos capturados; redondeo a centavos por clasificación.':'Captura ambos tipos de cambio positivos (hasta seis decimales) para calcular el total.')+'</p>';
  }
  function updateGeneral(){
    if(!state.view)return;
    const host=state.root.querySelector('#ccor-ds-general-values');
    if(host)host.innerHTML=generalValues(state.view);
  }
  function renderGeneral(data){
    return '<section class="ccor-ec-card ccor-ds-card" aria-label="Resumen general"><h2>Resumen General · MXN</h2>'+
      '<p class="ccor-ds-muted">Deuda de hitos de todas las monedas de los proyectos filtrados, sin fondo de garantía ni aditivas. Los tipos de cambio son de consulta; no se guardan ni alteran la moneda original.</p>'+
      '<div class="ccor-ds-filters">'+['USD','EUR'].map(c=>'<label for="ccor-ds-fx-'+c+'">Tipo de cambio '+c+' (MXN por '+c+')<input id="ccor-ds-fx-'+c+'" data-ds-fx="'+c+'" type="number" min="0.000001" max="9999999.999999" step="0.000001" inputmode="decimal" value="'+esc(state.fx[c])+'" placeholder="Capturar"></label>').join('')+'</div>'+
      '<div id="ccor-ds-general-values" aria-live="polite">'+generalValues(data)+'</div></section>';
  }
  function renderAditivas(data){
    const a=data.aditivas;
    if(!a)return '<section class="ccor-ec-card ccor-ds-card" aria-label="Aditivas"><h2>Aditivas</h2><p>Resumen de aditivas no disponible en esta versión de la API.</p></section>';
    const rows=CURRENCIES.map(c=>a.monedas.find(b=>b.moneda===c));
    const value=(v,c)=>v===null?'—':money(v,c);
    return '<section class="ccor-ec-card ccor-ds-card" aria-label="Aditivas"><h2>Aditivas</h2><p class="ccor-ds-muted">Importes registrados de aditivas activas no canceladas, por moneda original. No se suman a la deuda de hitos.</p>'+
      '<div class="ccor-ec-table-wrap"><table class="ccor-ec-table ccor-ds-table"><thead><tr><th>Moneda</th><th>Registros</th><th>Total</th><th>Pagado</th><th>Pendiente</th></tr></thead><tbody>'+
      rows.map(b=>'<tr><td>'+esc(b.moneda)+'</td><td>'+esc(b.registros)+'</td>'+['monto_total','monto_pagado','pendiente_pago'].map(k=>'<td class="ccor-ds-money">'+esc(value(b[k],b.moneda))+'</td>').join('')+'</tr>').join('')+
      '</tbody></table></div><p class="ccor-ds-muted">'+esc(a.sin_moneda)+' aditivas sin moneda compatible; no se suman. Los importes con información incompleta se muestran como —.</p></section>';
  }
  function renderView(data){
    state.root.querySelector('.ccor-ds-body').innerHTML=
      renderGeneral(data)+
      '<section class="ccor-ec-card ccor-ds-note"><strong>Saldos actuales por moneda</strong><span>Deuda de hitos activos en moneda original. No se reconstruyen saldos históricos.</span><span>'+data.calidad.sin_moneda+' registros sin moneda identificada. Los importes sin moneda no se suman.</span></section>'+
      CURRENCIES.map(c=>renderCurrency(data.desglose_monedas.find(b=>b.moneda===c),true)).join('')+renderAditivas(data);
  }
  function applyCurrency(){
    // Solo visibilidad: sin nueva proyeccion ni renderizado de KPIs y graficas.
    const selection=state.filters.moneda,all=selection===ALL_CURRENCIES;
    state.root.querySelector('.ccor-ds-body').querySelectorAll('[data-ds-currency]').forEach(node=>{
      node.hidden=!all&&node.dataset.dsCurrency!==selection;
    });
    const q=all?state.view.calidad:state.view.desglose_monedas.find(b=>b.moneda===selection)?.calidad;
    if(q)status(state.view.proyectos_consultados+' proyectos filtrados · '+q.proyectos_con_saldo+' con saldo '+(all?'en alguna moneda':'en '+selection)+' · datos en memoria');
  }
  function applyFilters(){
    if(!active()||!allowed()||state.identity!==identity()||!state.snapshot||!state.root)return;
    const k=projection.filterKey(state.filters);
    if(state.renderedKey!==k){
      let view=state.views.get(k);
      if(!view){
        view=projection.project(state.snapshot,state.filters);
        if(state.views.size>=12)state.views.delete(state.views.keys().next().value);
        state.views.set(k,view);
      }
      state.view=view;renderView(view);state.renderedKey=k;
    }
    applyCurrency();
  }
  function dropSnapshot(){
    state.seq++;state.pending=false;state.snapshot=null;state.views.clear();state.view=null;state.renderedKey=null;
  }
  async function load(){
    if(!active()||!allowed()||state.identity!==identity()||state.pending)return;
    dropSnapshot();
    const seq=state.seq,user=identity();
    state.pending=true;
    state.requestDay=mexicoDay();
    status('Consultando saldos en Aiven…',true);
    state.root.querySelector('.ccor-ds-body').innerHTML='';
    // Una sola lectura por alcance. Los filtros de pantalla nunca se envian.
    const valid=()=>seq===state.seq&&allowed()&&user===identity()&&user===state.identity;
    try{
      const data=await window.ManttoHttp.get(PATH+'?moneda=TODAS&vista=local',{force:true,cacheTtlMs:0,dedupe:false,manttoNoDedupe:true});
      if(!valid())return;
      if(!projection.validSnapshot(data)||!validCutDate(data.fecha_corte))throw new Error('Resumen local no disponible.');
      state.snapshot=data;
      // Si la lectura ya corresponde al nuevo dia, no repetirla al cruzar medianoche.
      if(data.fecha_corte===mexicoDay())state.requestDay=data.fecha_corte;
      if(active()&&state.root){renderFilters(data);applyFilters();}
    }catch(error){
      if(seq!==state.seq||user!==state.identity)return;
      dropSnapshot();
      if(active()&&state.root)status('No fue posible consultar el dashboard. '+(error?.message||'Intenta actualizar.'));
    }finally{
      if(seq===state.seq){
        state.pending=false;
        // Una lectura iniciada el dia anterior puede terminar despues de medianoche.
        checkDayClock();
      }
    }
  }
  function init(){
    if(!active()||!allowed()||!projection)return false;
    const root=document.getElementById('view-placeholder');
    if(!root)return false;
    const user=identity();
    if(state.identity!==user){dropSnapshot();state.identity=user;state.fx=emptyRates();}
    state.root=root;state.filters=emptyFilters();state.renderedKey=null;
    shell();
    if(state.snapshot&&state.requestDay===mexicoDay()){renderFilters(state.snapshot);applyFilters();}
    else if(state.pending)status('Consultando saldos en Aiven…',true);
    else load();
    checkDayClock();
    return true;
  }
  document.addEventListener('mantto:navigation-restore',event=>{
    if(event.detail?.route!==ROUTE||!active()||!allowed()||state.identity!==identity())return;
    const saved=event.detail.context?.controls||{},next=emptyFilters();
    keys.forEach(k=>{const value=saved['id:'+id(k)]?.value;if(typeof value==='string')next[k]=value||next[k];});
    if(![ALL_CURRENCIES,...CURRENCIES].includes(next.moneda))next.moneda=ALL_CURRENCIES;
    if(keys.every(k=>next[k]===state.filters[k]))return;
    state.filters=next;if(state.snapshot)renderFilters(state.snapshot);applyFilters();
  });
  function clear(){
    stopDayClock();dropSnapshot();state.requestDay='';state.filters=emptyFilters();state.identity='';state.fx=emptyRates();
    if(state.root?.querySelector('.ccor-ds-page'))state.root.innerHTML='';
    state.root=null;
  }
  function invalidateAndReload(){
    clear();
    if(active()&&allowed())init();
  }
  document.addEventListener('visibilitychange',checkDayClock);
  window.addEventListener('focus',checkDayClock);
  document.addEventListener('mantto:navigation',checkDayClock);
  document.addEventListener('mantto:view-user-changed',clear);
  document.addEventListener('mantto:session-expired',clear);
  document.addEventListener('mantto:logout',clear);
  document.addEventListener('mantto:auth-ready',clear);
  document.addEventListener('mantto:permissions-updated',invalidateAndReload);
  document.addEventListener('mantto:data-mutated',event=>{
    const path=String(event.detail?.path||'');
    if(/^\/api\/(?:cobranza-cor|panel-control|usuarios|roles|permisos)(?:\/|\?|$)/i.test(path))invalidateAndReload();
  });
  window.ManttoCobranzaCorDashboard=Object.freeze({init,refresh:load});
})();
