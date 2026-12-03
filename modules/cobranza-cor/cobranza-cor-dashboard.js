(function(){
  'use strict';
  if(window.ManttoCobranzaCorDashboard)return;
  const ROUTE='cobranza-dashboard',PATH='/api/cobranza-cor/dashboard';
  const keys=['cliente','ppns','supervisor','asesor','moneda'];
  const ALL_CURRENCIES='TODAS',CURRENCIES=['MXN','USD','EUR'];
  const currencyOptions=(codes=CURRENCIES)=>[[ALL_CURRENCIES,'Todas'],...CURRENCIES.filter(c=>codes.includes(c)).map(c=>[c,c])];
  const emptyFilters=()=>({cliente:'',ppns:'',supervisor:'',asesor:'',moneda:'MXN'});
  const state={root:null,seq:0,identity:'',filters:emptyFilters(),data:null};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const active=()=>window.ManttoRouter?.getCurrent?.()?.route===ROUTE;
  const identity=()=>[window.ManttoAuth?.getActorUser?.()?.id_SB,window.ManttoAuth?.getUser?.()?.id_SB].join(':');
  const allowed=()=>window.ManttoPermissions?.canNavigate?.(ROUTE)===true;
  const money=(v,c)=>new Intl.NumberFormat('es-MX',{style:'currency',currency:c,currencyDisplay:'code',minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(v)||0);
  const fmtDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.slice(8,10)+'/'+v.slice(5,7)+'/'+v.slice(0,4):'—';
  const id=k=>'ccor-ds-'+k;
  function shell(){
    state.root.innerHTML='<div class="ccor-ec-page ccor-ds-page">'+
      '<section class="ccor-ec-card ccor-ec-hero"><div><p class="ccor-ec-eyebrow">CORELLIAN · COBRANZA</p><h1>Dashboard de Cobranza</h1><p>Saldos contractuales de hitos · moneda original · fuente Aiven</p></div><div class="ccor-ec-hero-actions"><button type="button" class="ccor-ec-btn ccor-ec-btn-primary" data-ds-refresh>Actualizar</button></div></section>'+
      '<section class="ccor-ec-card ccor-ds-filters">'+
      [['cliente','Cliente'],['ppns','Proyecto'],['supervisor','Supervisor'],['asesor','Vendedor'],['moneda','Moneda']].map(([k,title])=>'<label for="'+id(k)+'">'+title+'<select id="'+id(k)+'" data-ds-filter="'+k+'"><option value="'+(k==='moneda'?'MXN':'')+'">'+(k==='moneda'?'MXN':'Todos')+'</option></select></label>').join('')+
      '<label for="ccor-ds-fecha">Fecha de corte actual<input id="ccor-ds-fecha" type="text" readonly value="—"></label>'+
      '<button type="button" class="ccor-ec-btn ccor-ds-reset" data-ds-reset>Limpiar filtros</button></section>'+
      '<div class="ccor-ds-status" role="status" aria-live="polite"></div><div class="ccor-ds-body"></div></div>';
    const select=state.root.querySelector('#'+id('moneda'));
    select.innerHTML=currencyOptions().map(([v,label])=>'<option value="'+esc(v)+'">'+esc(label)+'</option>').join('');
    select.value=state.filters.moneda;
    const page=state.root.querySelector('.ccor-ds-page');
    page.addEventListener('change',event=>{
      const k=event.target.dataset?.dsFilter;
      if(!keys.includes(k))return;
      state.filters={...state.filters,[k]:event.target.value};
      load();
    });
    page.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-ds-refresh')){load();return;}
      if(button.hasAttribute('data-ds-reset')){
        state.filters={...emptyFilters(),moneda:ALL_CURRENCIES};
        if(state.data)renderFilters(state.data);
        else keys.forEach(k=>{state.root.querySelector('#'+id(k)).value=state.filters[k];});
        load();return;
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
    state.root.querySelector('#ccor-ds-fecha').value=fmtDate(data.fecha_corte);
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
  function validCurrencyBlock(data){
    return data&&CURRENCIES.includes(data.moneda)&&data.kpis&&data.calidad
      &&['total','corriente','vencido','sin_fecha'].every(k=>typeof data.kpis[k]==='number'&&Number.isFinite(data.kpis[k]))
      &&Array.isArray(data.anejamiento)&&Array.isArray(data.top_deudores)&&Array.isArray(data.top_hitos);
  }
  function validDashboard(data,selection){
    if(!data?.ok||data.moneda!==selection||!data.calidad)return false;
    if(selection!==ALL_CURRENCIES)return validCurrencyBlock(data);
    const blocks=data.desglose_monedas;
    return Array.isArray(blocks)&&blocks.length===CURRENCIES.length&&blocks.every(validCurrencyBlock)
      &&CURRENCIES.every(c=>blocks.some(b=>b.moneda===c));
  }
  function renderCurrency(data,all){
    const k=data.kpis,c=data.moneda,q=data.calidad;
    const note='<section class="ccor-ec-card ccor-ds-note"><strong>Corte '+esc(fmtDate(data.fecha_corte))+' · '+esc(c)+'</strong>'+
      (!all?'<span>Saldo contractual de hitos activos, sin aditivas ni conversión monetaria. No se reconstruyen saldos históricos.</span>':'')+
      '<span>'+q.hitos_sin_fecha+' hitos con saldo sin fecha; '+q.sin_importe+' sin importe en '+esc(c)+
      (!all?'; '+q.sin_moneda+' registros sin moneda identificada. Los importes sin moneda no se suman.':'.')+'</span></section>';
    return '<section class="ccor-ds-currency-block" aria-label="Saldos '+esc(c)+'">'+
      (all?'<h2 class="ccor-ds-currency-title">'+esc(c)+'</h2>':'')+
      '<div class="ccor-ds-kpis">'+[['Deuda total','total','navy'],['Corriente','corriente','green'],['Vencido','vencido','red'],['Sin fecha','sin_fecha','muted']].map(([label,key,color])=>'<section class="ccor-ec-card ccor-ds-kpi ccor-ds-'+color+'"><span>'+label+'</span><strong>'+esc(money(k[key],c))+'</strong></section>').join('')+'</div>'+
      note+
      '<div class="ccor-ds-grid">'+donut(k,c)+aging(data.anejamiento,c)+'</div>'+
      '<div class="ccor-ds-grid ccor-ds-rankings">'+rankings(data.top_deudores,c,true)+rankings(data.top_hitos,c,false)+'</div></section>';
  }
  function render(data){
    renderFilters(data);
    const all=data.moneda===ALL_CURRENCIES;
    const blocks=all?CURRENCIES.map(c=>data.desglose_monedas.find(b=>b.moneda===c)):[data];
    state.root.querySelector('.ccor-ds-body').innerHTML=
      (all?'<section class="ccor-ec-card ccor-ds-note"><strong>Todas las monedas · Corte '+esc(fmtDate(data.fecha_corte))+'</strong><span>Saldo contractual de hitos activos, sin aditivas ni conversión monetaria. No se reconstruyen saldos históricos.</span><span>'+data.calidad.sin_moneda+' registros sin moneda identificada. Los importes sin moneda no se suman.</span></section>':'')+
      blocks.map(b=>renderCurrency(b,all)).join('');
  }
  async function load(){
    if(!active()||!allowed())return;
    const seq=++state.seq,user=identity(),root=state.root;
    const status=root.querySelector('.ccor-ds-status'),body=root.querySelector('.ccor-ds-body');
    if(!status||!body)return;
    const valid=()=>seq===state.seq&&active()&&allowed()&&user===identity()&&root===state.root;
    status.textContent='Consultando saldos en Aiven…';
    body.innerHTML='';
    const params=new URLSearchParams();
    keys.forEach(k=>{if(state.filters[k])params.set(k,state.filters[k]);});
    try{
      const data=await window.ManttoHttp.get(PATH+'?'+params.toString(),{force:true,cacheTtlMs:0});
      if(!valid())return;
      if(!validDashboard(data,state.filters.moneda))throw new Error('Respuesta no disponible.');
      state.data=data;render(data);
      status.textContent=data.proyectos_consultados+' proyectos consultados · '+data.calidad.proyectos_con_saldo+' con saldo '+(data.moneda===ALL_CURRENCIES?'en alguna moneda':'en '+data.moneda);
    }catch(error){
      if(!valid())return;
      state.data=null;
      status.textContent='No fue posible consultar el dashboard. '+(error?.message||'Intenta actualizar.');
    }
  }
  function init(){
    if(!active()||!allowed())return false;
    const root=document.getElementById('view-placeholder');
    if(!root)return false;
    state.seq++;state.root=root;state.identity=identity();state.filters=emptyFilters();state.data=null;
    shell();load();return true;
  }
  document.addEventListener('mantto:navigation-restore',event=>{
    if(event.detail?.route!==ROUTE||!active()||!allowed()||state.identity!==identity())return;
    const saved=event.detail.context?.controls||{},next=emptyFilters();
    keys.forEach(k=>{const value=saved['id:'+id(k)]?.value;if(typeof value==='string')next[k]=value||next[k];});
    if(keys.every(k=>next[k]===state.filters[k]))return;
    state.filters=next;if(state.data)renderFilters(state.data);load();
  });
  function clear(){
    state.seq++;state.data=null;state.filters=emptyFilters();
    if(state.root&&active())state.root.innerHTML='';
    state.root=null;
  }
  document.addEventListener('mantto:view-user-changed',clear);
  document.addEventListener('mantto:session-expired',clear);
  window.ManttoCobranzaCorDashboard=Object.freeze({init,refresh:load});
})();
