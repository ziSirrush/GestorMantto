(function(){
  'use strict';

  if(window.ManttoAlmacen) return;

  const ROUTES = Object.freeze({
    'almacen-dashboard': { shortTitle:'Dashboard', icon:'📊', description:'Resumen ejecutivo del inventario publicado por NetSuite en Aiven.' },
    'almacen-inventario': { shortTitle:'Inventario', icon:'📦', description:'Consulta consolidada de artículos con vistas por empresa, almacén y ranking.' },
    'almacen-stock': { shortTitle:'Stock', icon:'📈', description:'Existencia del DET y parámetros calculados desde las hojas MOVIMIENTOS del corte publicado de NetSuite.' },
    'almacen-prestamos': { shortTitle:'Préstamos', icon:'🔄', description:'Salidas, entradas, saldos y conciliación de préstamos registrados en Aiven.' },
    'almacen-resguardos': { shortTitle:'Resguardos', icon:'🔒', description:'Consulta de resguardos del corte publicado de NetSuite cuando contiene un conjunto compatible.' },
    'almacen-auditoria': { shortTitle:'Auditoría', icon:'🔍', description:'Contraste físico contra el cierre seleccionado, con conteos y observaciones persistidos en Aiven.' }
  });

  const INVENTORY_TABS = Object.freeze([
    { key:'inventario', label:'Inventario', icon:'📦' },
    { key:'empresa', label:'Por Empresa', icon:'🏢' },
    { key:'almacen', label:'Por Almacén', icon:'🏪' },
    { key:'top', label:'Top', icon:'📊' }
  ]);

  const state = {
    inventoryTab:'inventario',
    source:null,
    catalogs:{ companies:[], categories:[], warehouses:[] },
    dashboard:null,
    inventory:{ query:'', company:'todas', category:'todas', warehouse:'todos', minValue:'', maxValue:'', stockOnly:true, page:1, data:null },
    company:{ selected:'', query:'', page:1, data:null },
    warehouse:{ company:'todas', query:'', data:null },
    top:{ mode:'valor', company:'todas', count:'20', data:null },
    stock:{ query:'', company:'todas', abc:'todas', alert:'todas', page:1, data:null },
    loans:newLoanState(),
    guards:{ query:'', subsidiary:'todas', department:'todos', exitStatus:'todos', page:1, catalogs:{companies:[],departments:[],available:false}, data:null },
    audit:{ view:'select', company:'todas', warehouseQuery:'', selectedCompany:'', selectedWarehouse:'', catalogs:null, history:[], session:null, result:null, saving:false, saveError:'' },
    requestSeq:0
  };

  function escapeHtml(value){
    return String(value == null ? '' : value).replace(/[&<>"']/g, function(character){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character];
    });
  }

  function apiBase(){ return String(window.MANTTO_API_BASE || 'http://localhost:3001').replace(/\/$/, ''); }
  function qs(params){
    const search = new URLSearchParams();
    Object.entries(params || {}).forEach(function(entry){
      const key = entry[0], value = entry[1];
      if(value === '' || value === null || value === undefined) return;
      search.set(key, String(value));
    });
    const text = search.toString();
    return text ? '?' + text : '';
  }
  // [Aster | 2026-08-31 | ASTER-MG | FASE 3 ALMACEN CIERRES/AUDITORIA PERSISTENTE V001]
  const ALMACEN_SOURCE_KEY='mantto:almacen:lote-seleccionado';
  function selectedSourceLot(){
    try{return String(window.sessionStorage.getItem(ALMACEN_SOURCE_KEY)||'').trim();}catch(_error){return '';}
  }
  function sourceAwarePath(path){
    // Los préstamos sólo utilizan el corte activo oficial, nunca el histórico seleccionado.
    if(/^\/api\/almacen\/prestamos(?:[/?]|$)/.test(String(path)))return path;
    const lot=selectedSourceLot();
    if(!lot||!String(path).startsWith('/api/almacen/')||String(path).startsWith('/api/almacen/fuentes')||String(path).startsWith('/api/almacen/carga/'))return path;
    const separator=String(path).includes('?')?'&':'?';
    return String(path)+separator+'loteImportacion='+encodeURIComponent(lot);
  }
  async function sendJson(path,method,body){
    const target=sourceAwarePath(path);
    const options={method:method||'POST',credentials:'include',headers:{'Content-Type':'application/json','Accept':'application/json'},body:body===undefined?undefined:JSON.stringify(body)};
    if(window.ManttoAuth&&typeof window.ManttoAuth.api==='function')return window.ManttoAuth.api(target,options);
    if(window.ManttoAuth&&window.ManttoAuth.authHeaders)Object.assign(options.headers,window.ManttoAuth.authHeaders());
    const response=await fetch(apiBase()+target,options);
    let data={};try{data=await response.json();}catch(_error){}
    if(!response.ok||data.ok===false){const error=new Error(data.message||('HTTP '+response.status));error.status=response.status;error.details=data.details||null;throw error;}
    return data;
  }
  function auditFromApi(audit){
    if(!audit)return null;
    return {
      sessionId:audit.folioAuditoria,
      folioAuditoria:audit.folioAuditoria,
      loteImportacion:audit.loteImportacion,
      fechaCorte:audit.fechaCorte,
      company:audit.empresa,
      warehouse:audit.almacen,
      status:audit.estatus,
      generatedAt:audit.fechaInicio,
      finishedAt:audit.fechaCierre,
      totalReferences:(audit.items||[]).length,
      sampleSize:(audit.items||[]).length,
      items:(audit.items||[]).map(function(item){return {
        idAuditoria:item.idAuditoria,
        code:item.codigo||'',article:item.articulo||item.codigo||'Sin descripción',category:item.categoria||'',
        company:item.empresa,warehouse:item.almacen,expected:Number(item.existenciaEsperada||0),
        expectedValue:item.valorEsperado==null?null:Number(item.valorEsperado),unitValue:item.precioUnitario==null?null:Number(item.precioUnitario),
        found:item.existenciaFisica==null?null:Number(item.existenciaFisica),observaciones:item.observaciones||'',
        difference:item.diferencia==null?null:Number(item.diferencia),valueDifference:item.valorDiferencia==null?null:Number(item.valorDiferencia),status:item.estatus
      };})
    };
  }
  async function get(path, options){
    const target=sourceAwarePath(path);
    if(window.ManttoHttp && typeof window.ManttoHttp.get === 'function') return window.ManttoHttp.get(target, options || {});
    const response = await fetch(apiBase() + target, { credentials:'include' });
    const data = await response.json();
    if(!response.ok || data.ok === false) throw new Error(data.message || ('HTTP ' + response.status));
    return data;
  }



  function money(value){
    if(value === null || value === undefined || value === '') return '—';
    const number = Number(value);
    if(!Number.isFinite(number)) return '—';
    return new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:2}).format(number);
  }
  function number(value, decimals){
    if(value === null || value === undefined || value === '') return '—';
    const n = Number(value);
    if(!Number.isFinite(n)) return '—';
    return new Intl.NumberFormat('es-MX',{maximumFractionDigits:decimals == null ? 2 : decimals}).format(n);
  }
  function dateText(value){
    if(!value) return '—';
    const raw=String(value).trim();
    // Fechas canónicas del backend: presentar estrictamente DD/MM/AAAA y
    // DD/MM/AAAA - HH:MM sin reinterpretar zona horaria.
    const iso=raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if(iso){
      const base=`${iso[3]}/${iso[2]}/${iso[1]}`;
      return iso[4]&&iso[5]?`${base} - ${iso[4]}:${iso[5]}`:base;
    }
    // Textos operativos no canónicos (por ejemplo FECHA2 con varios cortes)
    // se preservan completos: no se recortan ni se inventa una sola fecha.
    return escapeHtml(raw);
  }
  function humanDateText(value){
    const fallback=String(value==null||value===''?'—':value);
    return window.ManttoHumanTime&&typeof window.ManttoHumanTime.formatDateTime==='function'
      ? window.ManttoHumanTime.formatDateTime(value,{fallback:escapeHtml(fallback)})
      : escapeHtml(fallback);
  }

  function statusPill(text, tone){ return '<span class="alm-status-pill' + (tone ? ' is-' + tone : '') + '">' + escapeHtml(text) + '</span>'; }
  function shell(route, body){
    const config = ROUTES[route];
    const historical=Boolean(state.source&&state.source.selection==='SELECCIONADO'&&!state.source.activo);
    return '<div class="alm-shell">' +
      '<section class="alm-head alm-card"><div class="alm-head-main"><p class="alm-eyebrow">' + escapeHtml(config.icon) + ' Gestión de Almacén</p><h1>' + escapeHtml(config.shortTitle) + '</h1><p>' + escapeHtml(config.description) + '</p></div>' +
      statusPill(state.source ? (historical?'Cierre histórico seleccionado':'Cierre activo') : 'Sin carga activa', state.source ? (historical?'warn':'ok') : 'warn') + '</section>' + body + '</div>';
  }

  function loading(message){ return '<div class="alm-loading"><span></span><strong>' + escapeHtml(message || 'Cargando información...') + '</strong></div>'; }
  function empty(message){ return '<div class="alm-pending-block"><strong>Sin información</strong><small>' + escapeHtml(message || 'No hay registros disponibles.') + '</small></div>'; }
  function errorBlock(message){ return '<div class="alm-error-block"><strong>No fue posible cargar la información</strong><small>' + escapeHtml(message || 'Error no identificado.') + '</small></div>'; }
  function sourceCard(){
    if(!state.source) return '<section class="alm-card alm-source-card"><div><strong>Fuente NetSuite</strong><span>No existe un cierre disponible.</span></div>' + statusPill('Sin carga','warn') + '</section>';
    const invRows=state.source.datasets&&state.source.datasets.INVENTARIO?state.source.datasets.INVENTARIO.filas:state.source.filas;
    const historical=state.source.selection==='SELECCIONADO'&&!state.source.activo;
    return '<section class="alm-card alm-source-card"><div><strong>Fuente NetSuite</strong><span>' + escapeHtml(state.source.archivoOrigen || 'Inventario NetSuite') + ' · ' + escapeHtml(state.source.tipoFuente || 'INVENTARIO_230') + ' · ' + number(invRows,0) + ' filas de inventario</span><small class="alm-source-selected-note">Corte: ' + dateText(state.source.fechaCorte) + ' · ' + (historical?'Histórico seleccionado':'Cierre activo') + '</small></div>' + statusPill(historical?'Histórico':'Activo',historical?'warn':'ok') + '</section>';
  }

  function kpi(label, icon, value, subtitle, tone){
    return '<article class="alm-kpi' + (tone ? ' alm-kpi-' + tone : '') + '"><div class="alm-kpi-icon">' + escapeHtml(icon) + '</div><div class="alm-kpi-content"><span class="alm-kpi-label">' + escapeHtml(label) + '</span><strong class="alm-kpi-value">' + escapeHtml(value) + '</strong><small>' + escapeHtml(subtitle || '') + '</small></div></article>';
  }

  function renderTable(headers, rows, minWidth){
    return '<div class="alm-table-wrap"><table class="alm-table"' + (minWidth ? ' style="min-width:' + Number(minWidth) + 'px"' : '') + '><thead><tr>' + headers.map(function(h){return '<th>' + escapeHtml(h) + '</th>';}).join('') + '</tr></thead><tbody>' + (rows.length ? rows.join('') : '<tr><td class="alm-empty-cell" colspan="' + headers.length + '">Sin registros para los filtros seleccionados.</td></tr>') + '</tbody></table></div>';
  }

  function companyChips(active, attr, includeAll){
    const values = (includeAll ? ['todas'] : []).concat(state.catalogs.companies || []);
    return '<div class="alm-chip-row">' + values.map(function(value){
      const label = value === 'todas' ? 'Todas' : value;
      return '<button type="button" class="alm-chip' + (value===active?' is-active':'') + '" ' + attr + '="' + escapeHtml(value) + '">' + escapeHtml(label) + '</button>';
    }).join('') + '</div>';
  }

  function rankingRows(rows, formatter){
    if(!rows || !rows.length) return '<div class="alm-ranking-empty"><span>—</span><div><b>Sin datos</b><i></i></div><strong>—</strong></div>';
    const max = Math.max.apply(null, rows.map(function(row){return Number(row.total||0);}).concat([1]));
    return rows.map(function(row,index){
      const label = row.articulo || row.codigo || row.clave || 'Sin descripción';
      const width = Math.max(2, Math.round((Number(row.total||0)/max)*100));
      return '<div class="alm-ranking-empty"><span>' + (index+1) + '</span><div><b>' + escapeHtml(label) + '</b><i style="width:' + width + '%"></i></div><strong>' + escapeHtml(formatter(row.total)) + '</strong></div>';
    }).join('');
  }

  function renderDashboardLoaded(data){
    state.source = data.source || null;
    if(!data.source) return shell('almacen-dashboard', sourceCard() + empty('Carga primero el Excel de inventario desde Almacén > Inventario.'));
    const k = data.kpis || {};
    const companyRows = (data.companies || []).map(function(row){
      return '<article class="alm-company-summary"><div class="alm-company-title"><span>' + escapeHtml(row.empresa) + '</span></div><div class="alm-company-metrics"><div><small>Valor</small><strong>' + escapeHtml(money(row.valorTotal)) + '</strong></div><div><small>Piezas</small><strong>' + number(row.piezas,2) + '</strong></div><div><small>Referencias</small><strong>' + number(row.referencias,0) + '</strong></div></div></article>';
    }).join('');
    const warehouseRows = (data.warehouses || []).map(function(row,index){
      return '<tr><td>' + (index+1) + '</td><td>' + escapeHtml(row.almacen) + '</td><td>' + escapeHtml(row.tipo || '—') + '</td><td>' + escapeHtml(row.empresa) + '</td><td>' + escapeHtml(money(row.valorTotal)) + '</td><td>' + number(row.piezas,2) + '</td><td>' + number(row.referencias,0) + '</td></tr>';
    });
    return shell('almacen-dashboard',
      sourceCard() +
      '<section class="alm-kpi-grid">' +
        kpi('Valor total','💰',money(k.valorTotal), data.coverage && data.coverage.valor ? 'Inventario consolidado' : 'Sin columna de valor/precio','green') +
        kpi('Piezas','📦',number(k.piezas,2),'Existencia física','blue') +
        kpi('Almacenes','🏪',number(k.almacenes,0),'Almacenes distintos','amber') +
        kpi('Sin stock','⚠️',number(k.sinStock,0),'Renglones con existencia ≤ 0','red') +
      '</section>' +
      '<section class="alm-card"><div class="alm-section-head"><div><h2>Resumen por empresa</h2><p>Derivado del corte publicado de NetSuite.</p></div></div><div class="alm-company-summary-grid">' + (companyRows || '<span>Sin empresas.</span>') + '</div></section>' +
      '<section class="alm-card"><div class="alm-section-head"><div><h2>Top 5 almacenes</h2><p>Ordenados por valor cuando la fuente permite calcularlo.</p></div></div>' + renderTable(['#','Almacén','Tipo','Empresa','Valor est.','Piezas','Refs'],warehouseRows,820) + '</section>' +
      '<section class="alm-card"><div class="alm-ranking-head"><div><h2>Rankings de artículos</h2><p>Información del cierre seleccionado. “Más movidos” sigue pendiente de historial de movimientos.</p></div></div><div class="alm-grid-2 alm-ranking-grid"><section class="alm-ranking-panel"><div class="alm-ranking-title"><span>📦</span><div><strong>Top 15 por volumen</strong><small>Cantidad física</small></div></div>' + rankingRows(data.topByVolume, function(v){return number(v,2);}) + '</section><section class="alm-ranking-panel"><div class="alm-ranking-title"><span>💰</span><div><strong>Top 15 por valor</strong><small>Valor estimado</small></div></div>' + rankingRows(data.topByValue, money) + '</section></div><div class="alm-movements-pending"><div><strong>🔄 Top 15 más movidos</strong><span>No se calcula con snapshots de Excel; requiere movimientos históricos/BG.</span></div>' + statusPill('Pendiente BG','warn') + '</div></section>'
    );
  }

  async function loadDashboard(view){
    view.innerHTML = shell('almacen-dashboard', loading('Consultando inventario del cierre seleccionado...'));
    try{
      const data = await get('/api/almacen/dashboard',{force:true});
      state.dashboard = data;
      state.source = data.source || null;
      view.innerHTML = renderDashboardLoaded(data);
    }catch(error){ view.innerHTML = shell('almacen-dashboard', errorBlock(error.message)); }
  }



  function inventoryTabs(){
    return '<nav class="alm-subtabs">' + INVENTORY_TABS.map(function(tab){ return '<button type="button" class="alm-subtab' + (state.inventoryTab===tab.key?' is-active':'') + '" data-alm-inventory-tab="' + tab.key + '"><span>' + tab.icon + '</span>' + escapeHtml(tab.label) + '</button>'; }).join('') + '</nav>';
  }
  function optionList(values, current, allValue, allLabel){
    return '<option value="' + allValue + '">' + escapeHtml(allLabel) + '</option>' + values.map(function(value){return '<option value="' + escapeHtml(value) + '"' + (String(value)===String(current)?' selected':'') + '>' + escapeHtml(value) + '</option>';}).join('');
  }
  function inventoryFilters(data){
    const f = state.inventory;
    const summary = data && data.summary || {};
    return '<section class="alm-card alm-filter-card"><div class="alm-filter-row alm-filter-row-main"><label class="alm-field"><span>Buscar</span><input id="alm-inv-query" type="search" value="' + escapeHtml(f.query) + '" placeholder="Artículo o código..."></label><div class="alm-field alm-field-chips"><span>Empresa</span>' + companyChips(f.company,'data-alm-inventory-company',true) + '</div><label class="alm-field"><span>Categoría</span><select id="alm-inv-category">' + optionList(state.catalogs.categories,f.category,'todas','Todas las categorías') + '</select></label></div><div class="alm-filter-row alm-filter-row-secondary"><label class="alm-field"><span>Almacén</span><select id="alm-inv-warehouse">' + optionList(state.catalogs.warehouses,f.warehouse,'todos','Todos los almacenes') + '</select></label><label class="alm-field"><span>Valor mínimo</span><input id="alm-inv-min-value" type="number" step="0.01" value="' + escapeHtml(f.minValue) + '"></label><label class="alm-field"><span>Valor máximo</span><input id="alm-inv-max-value" type="number" step="0.01" value="' + escapeHtml(f.maxValue) + '"></label><label class="alm-check-field"><input id="alm-inv-stock-only" type="checkbox"' + (f.stockOnly?' checked':'') + '><span>Solo con stock</span></label><div class="alm-filter-summary"><span><strong>' + number(summary.registros,0) + '</strong> registros</span><span>Piezas: <strong>' + number(summary.piezas,2) + '</strong></span><span>Valor: <strong>' + escapeHtml(money(summary.valorTotal)) + '</strong></span></div></div></section>';
  }
  // [Aster | 2026-08-30 | ALMACEN-FASE5-PAGINACION-QA-V002]
  function inventoryPager(pagination, prefix){
    const p = pagination || {page:1,pages:1,total:0};
    return '<div class="alm-pager"><span>Página ' + number(p.page,0) + ' de ' + number(p.pages,0) + ' · ' + number(p.total,0) + ' registros</span><div><button type="button" data-alm-page="prev" data-alm-page-scope="' + prefix + '"' + (p.page<=1?' disabled':'') + '>← Ant</button><button type="button" data-alm-page="next" data-alm-page-scope="' + prefix + '"' + (p.page>=p.pages?' disabled':'') + '>Sig →</button></div></div>';
  }
  function inventoryMain(data){
    const rows = (data && data.rows || []).map(function(row){return '<tr><td><strong>' + escapeHtml(row.articulo || '—') + '</strong><small class="alm-cell-sub">' + escapeHtml(row.codigo || '') + '</small></td><td>' + escapeHtml(row.categoria || '—') + '</td><td>' + escapeHtml(row.empresa || '—') + '</td><td>' + number(row.fisico,2) + '</td><td>' + escapeHtml(money(row.precioUnitario)) + '</td><td>' + escapeHtml(money(row.valor)) + '</td><td>' + number(row.almacenes,0) + '</td></tr>';});
    return inventoryFilters(data) + '<section class="alm-card alm-table-card"><div class="alm-section-head"><div><h2>Inventario consolidado</h2><p>Un renglón por artículo/empresa; Físico suma los almacenes del cierre oficial.</p></div></div>' + renderTable(['Artículo','Categoría','Empresa','Físico','P. Unit.','Valor','Alm.'],rows,900) + inventoryPager(data && data.pagination,'inventory') + '</section>';
  }
  function companyTab(data){
    const s = data && data.summary || {};
    const rows = (data && data.rows || []).map(function(row,index){return '<tr><td>' + (((data.pagination.page-1)*data.pagination.pageSize)+index+1) + '</td><td><strong>' + escapeHtml(row.articulo || '—') + '</strong><small class="alm-cell-sub">' + escapeHtml(row.codigo || '') + '</small></td><td>' + escapeHtml(row.categoria || '—') + '</td><td>' + number(row.fisico,2) + '</td><td>' + escapeHtml(money(row.precioUnitario)) + '</td><td>' + escapeHtml(money(row.valor)) + '</td><td>' + number(row.almacenes,0) + '</td></tr>';});
    return '<section class="alm-card alm-company-selector-card"><div><h2>Empresa</h2><p>Concentrado por empresa.</p></div>' + companyChips(state.company.selected,'data-alm-company-tab-company',false) + '</section><section class="alm-kpi-grid alm-kpi-grid-3">' + kpi('Valor total','💰',money(s.valorTotal),state.company.selected,'green') + kpi('Piezas','📦',number(s.piezas,2),'Existencia física','blue') + kpi('Precio promedio','📊',money(s.precioPromedio),'Promedio de registros con precio','amber') + '</section><section class="alm-card alm-table-card"><div class="alm-section-head alm-section-head-filter"><div><h2>' + escapeHtml(state.company.selected) + ' — artículos</h2></div><label class="alm-compact-search"><span>Filtrar</span><input id="alm-company-query" type="search" value="' + escapeHtml(state.company.query) + '" placeholder="Artículo..."></label></div>' + renderTable(['#','Artículo','Categoría','Físico','P. Unit.','Valor','Alm.'],rows,900) + inventoryPager(data && data.pagination,'company') + '</section>';
  }
  function warehouseTab(data){
    const rows = (data && data.rows || []).map(function(row,index){return '<tr><td>'+(index+1)+'</td><td>' + escapeHtml(row.almacen) + '</td><td>' + escapeHtml(row.tipo || '—') + '</td><td>' + escapeHtml(row.empresa) + '</td><td>' + number(row.piezas,2) + '</td><td>' + escapeHtml(money(row.valorTotal)) + '</td><td>' + number(row.referencias,0) + '</td></tr>';});
    return '<section class="alm-card alm-filter-card"><div class="alm-filter-row alm-filter-row-main"><div class="alm-field alm-field-chips"><span>Empresa</span>' + companyChips(state.warehouse.company,'data-alm-warehouse-company',true) + '</div><label class="alm-field"><span>Buscar almacén</span><input id="alm-warehouse-query" type="search" value="' + escapeHtml(state.warehouse.query) + '"></label><div class="alm-filter-summary"><strong>' + number(rows.length,0) + '</strong> almacenes</div></div></section><section class="alm-card alm-table-card"><div class="alm-section-head"><div><h2>Almacenes</h2><p>El tipo se deriva del nombre oficial del almacén con la misma regla de Desarrollo Almacén (Préstamo, Recuperación, Obsoletos, etc.).</p></div></div>' + renderTable(['#','Almacén','Tipo','Empresa','Piezas','Valor est.','Refs'],rows,860) + '</section>';
  }
  function topTab(data){
    const rows = data && data.rows || [];
    return '<section class="alm-card alm-top-controls"><div class="alm-segmented"><button type="button" data-alm-top-mode="valor" class="' + (state.top.mode==='valor'?'is-active':'') + '">Por valor</button><button type="button" data-alm-top-mode="fisico" class="' + (state.top.mode==='fisico'?'is-active':'') + '">Por cantidad</button></div>' + companyChips(state.top.company,'data-alm-top-company',true) + '<label class="alm-top-count"><span>Resultados</span><select id="alm-top-count">' + ['10','20','30','50'].map(function(v){return '<option value="'+v+'"'+(state.top.count===v?' selected':'')+'>Top '+v+'</option>';}).join('') + '</select></label></section><section class="alm-card"><div class="alm-section-head"><div><h2>Top ' + escapeHtml(state.top.count) + '</h2><p>' + (state.top.mode==='valor'?'Mayor valor estimado':'Mayor cantidad física') + '</p></div></div><div class="alm-top-empty-list">' + (rows.length ? rows.map(function(row,index){return '<div class="alm-top-empty-row"><span>'+(index+1)+'</span><div><strong>' + escapeHtml(row.articulo || row.codigo || 'Sin descripción') + '</strong><i></i></div><b>' + escapeHtml(state.top.mode==='valor'?money(row.total):number(row.total,2)) + '</b></div>';}).join('') : '<div class="alm-top-empty-row"><span>—</span><div><strong>Sin datos</strong><i></i></div><b>—</b></div>') + '</div></section>';
  }
  function inventoryContent(){
    if(state.inventoryTab==='empresa') return companyTab(state.company.data);
    if(state.inventoryTab==='almacen') return warehouseTab(state.warehouse.data);
    if(state.inventoryTab==='top') return topTab(state.top.data);
    return inventoryMain(state.inventory.data);
  }
  function renderInventoryShell(body){ return shell('almacen-inventario', sourceCard() + '<section class="alm-card alm-inventory-nav">' + inventoryTabs() + '</section><div id="alm-inventory-content" class="alm-stack">' + body + '</div>'); }

  async function loadCapabilities(){
    const data = await get('/api/almacen/importaciones/capabilities',{force:true});

    state.source = data.source || null;
  }
  async function loadCatalogs(){ state.catalogs = await get('/api/almacen/inventario/catalogos',{force:true}); }
  async function loadInventoryData(){
    const f=state.inventory;
    state.inventory.data = await get('/api/almacen/inventario'+qs({page:f.page,pageSize:30,q:f.query,company:f.company,category:f.category,warehouse:f.warehouse,minValue:f.minValue,maxValue:f.maxValue,stockOnly:f.stockOnly}),{force:true});
  }
  async function loadCompanyData(){
    if(!state.catalogs.companies.length){
      state.company.selected='';
      state.company.data={ok:true,rows:[],summary:{piezas:0,valorTotal:null,precioPromedio:null},pagination:{page:1,pageSize:30,total:0,pages:1}};
      return;
    }
    if(!state.catalogs.companies.includes(state.company.selected)) state.company.selected = state.catalogs.companies[0];
    state.company.data = await get('/api/almacen/inventario/empresa'+qs({company:state.company.selected,q:state.company.query,page:state.company.page}),{force:true});
  }
  async function loadWarehouseData(){ state.warehouse.data = await get('/api/almacen/inventario/almacenes'+qs({company:state.warehouse.company,q:state.warehouse.query}),{force:true}); }
  async function loadTopData(){ state.top.data = await get('/api/almacen/inventario/top'+qs({mode:state.top.mode,company:state.top.company,limit:state.top.count}),{force:true}); }
  async function loadCurrentTab(){
    if(state.inventoryTab==='empresa') return loadCompanyData();
    if(state.inventoryTab==='almacen') return loadWarehouseData();
    if(state.inventoryTab==='top') return loadTopData();
    return loadInventoryData();
  }





  function debounce(fn,wait){let timer;return function(){clearTimeout(timer);timer=setTimeout(fn,wait);};}
  function bindInventory(view){

    view.querySelectorAll('[data-alm-inventory-tab]').forEach(function(button){button.addEventListener('click',async function(){state.inventoryTab=button.dataset.almInventoryTab; view.innerHTML=renderInventoryShell(loading('Consultando vista...'));  try{await loadCurrentTab(); view.innerHTML=renderInventoryShell(inventoryContent()); bindInventory(view);}catch(error){view.querySelector('#alm-inventory-content').innerHTML=errorBlock(error.message);}});});
    view.querySelectorAll('[data-alm-inventory-company]').forEach(function(button){button.addEventListener('click',async function(){state.inventory.company=button.dataset.almInventoryCompany;state.inventory.page=1;await refreshInventory(view);});});
    view.querySelectorAll('[data-alm-company-tab-company]').forEach(function(button){button.addEventListener('click',async function(){state.company.selected=button.dataset.almCompanyTabCompany;state.company.page=1;await refreshInventory(view);});});
    view.querySelectorAll('[data-alm-warehouse-company]').forEach(function(button){button.addEventListener('click',async function(){state.warehouse.company=button.dataset.almWarehouseCompany;await refreshInventory(view);});});
    view.querySelectorAll('[data-alm-top-company]').forEach(function(button){button.addEventListener('click',async function(){state.top.company=button.dataset.almTopCompany;await refreshInventory(view);});});
    view.querySelectorAll('[data-alm-top-mode]').forEach(function(button){button.addEventListener('click',async function(){state.top.mode=button.dataset.almTopMode==='fisico'?'fisico':'valor';await refreshInventory(view);});});
    const refresh=debounce(function(){state.inventory.page=1;refreshInventory(view);},350);
    const q=view.querySelector('#alm-inv-query'); if(q)q.addEventListener('input',function(){state.inventory.query=q.value;refresh();});
    const cat=view.querySelector('#alm-inv-category'); if(cat)cat.addEventListener('change',function(){state.inventory.category=cat.value;state.inventory.page=1;refreshInventory(view);});
    const wh=view.querySelector('#alm-inv-warehouse'); if(wh)wh.addEventListener('change',function(){state.inventory.warehouse=wh.value;state.inventory.page=1;refreshInventory(view);});
    const min=view.querySelector('#alm-inv-min-value'); if(min)min.addEventListener('change',function(){state.inventory.minValue=min.value;state.inventory.page=1;refreshInventory(view);});
    const max=view.querySelector('#alm-inv-max-value'); if(max)max.addEventListener('change',function(){state.inventory.maxValue=max.value;state.inventory.page=1;refreshInventory(view);});
    const stock=view.querySelector('#alm-inv-stock-only'); if(stock)stock.addEventListener('change',function(){state.inventory.stockOnly=stock.checked;state.inventory.page=1;refreshInventory(view);});
    const cq=view.querySelector('#alm-company-query'); if(cq)cq.addEventListener('input',debounce(function(){state.company.query=cq.value;state.company.page=1;refreshInventory(view);},350));
    const wq=view.querySelector('#alm-warehouse-query'); if(wq)wq.addEventListener('input',debounce(function(){state.warehouse.query=wq.value;refreshInventory(view);},350));
    const tc=view.querySelector('#alm-top-count'); if(tc)tc.addEventListener('change',function(){state.top.count=tc.value;refreshInventory(view);});
    view.querySelectorAll('[data-alm-page]').forEach(function(button){button.addEventListener('click',async function(){const scope=button.dataset.almPageScope;const dir=button.dataset.almPage==='next'?1:-1;if(scope==='company')state.company.page=Math.max(1,state.company.page+dir);else state.inventory.page=Math.max(1,state.inventory.page+dir);await refreshInventory(view);});});
  }
  async function refreshInventory(view){
    const content=view.querySelector('#alm-inventory-content'); if(content)content.innerHTML=loading('Actualizando...');
    try{await loadCurrentTab();view.innerHTML=renderInventoryShell(inventoryContent());bindInventory(view);}catch(error){if(content)content.innerHTML=errorBlock(error.message);}
  }

  async function loadInventario(view){
    view.innerHTML=shell('almacen-inventario',loading('Consultando fuente de inventario...'));
    try{
      await Promise.all([loadCapabilities(),loadCatalogs()]);
      if(!state.source){view.innerHTML=renderInventoryShell(empty('No existe un cierre disponible. Si tienes autorización, revisa la sincronizacion NetSuite en Carga de Informacion.'));bindInventory(view);return;}
      await loadCurrentTab();
      view.innerHTML=renderInventoryShell(inventoryContent()); bindInventory(view);
    }catch(error){view.innerHTML=shell('almacen-inventario',errorBlock(error.message));}
  }

  function placeholder(route,body){return shell(route,body);}

  function operationalDatasetCard(type,label){
    const dataset=state.source&&state.source.datasets&&state.source.datasets[type];
    if(!dataset)return '<section class="alm-card alm-source-card"><div><strong>'+escapeHtml(label)+'</strong><span>El cierre seleccionado no contiene un conjunto '+escapeHtml(type)+' compatible.</span><small>Inventario puede seguir funcionando normalmente. Carga un .xlsx con los encabezados requeridos para habilitar esta vista.</small></div>'+statusPill('Sin datos compatibles','warn')+'</section>';
    return '<section class="alm-card alm-source-card"><div><strong>'+escapeHtml(label)+'</strong><span>'+escapeHtml(dataset.hojaOrigen||'Hoja')+' · '+number(dataset.filas,0)+' filas</span><small>Archivo: '+escapeHtml(state.source.archivoOrigen||'—')+' · Corte: '+dateText(state.source.fechaCorte)+'</small></div>'+statusPill('Datos del cierre','ok')+'</section>';
  }

  function operationalPager(scope,pagination){
    const p=pagination||{page:1,pages:1,total:0};
    return '<div class="alm-pager"><span>Página '+number(p.page,0)+' de '+number(p.pages,0)+' · '+number(p.total,0)+' registros</span><div><button type="button" data-alm-op-page="prev" data-alm-op-scope="'+scope+'"'+(Number(p.page)<=1?' disabled':'')+'>← Ant</button><button type="button" data-alm-op-page="next" data-alm-op-scope="'+scope+'"'+(Number(p.page)>=Number(p.pages)?' disabled':'')+'>Sig →</button></div></div>';
  }

  function stockCoverageLabel(data){
    const c=data&&data.coverage||{};
    const available=[];
    if(c.abc)available.push('ABC'); if(c.criticidad)available.push('Criticidad'); if(c.demanda)available.push('Demanda');
    if(c.stockSeguridad)available.push('Stock seguridad'); if(c.puntoReorden)available.push('ROP'); if(c.minimo)available.push('Mínimo'); if(c.maximo)available.push('Máximo');
    return available.length ? 'Parámetros derivados y guardados en el cierre: '+available.join(', ')+'.' : 'No hay artículos con al menos 2 meses de salidas interpretables en MOVIMIENTOS.';
  }

  function renderStock(data){
    state.source=data.source||state.source;
    const c=data.coverage||{}, k=data.kpis||{}, p=data.pagination||{};
    const rows=(data.rows||[]).map(function(row){
      return '<tr><td><strong>'+escapeHtml(row.articulo||row.codigo||'—')+'</strong><small class="alm-cell-sub">'+escapeHtml(row.codigo||'')+'</small></td><td>'+escapeHtml(row.empresa||'—')+'</td><td>'+escapeHtml(row.abc||'—')+'</td><td>'+escapeHtml(row.criticidad||'—')+'</td><td>'+number(row.demanda,2)+'</td><td>'+number(row.fisico,2)+'</td><td>'+number(row.stockSeguridad,2)+'</td><td>'+number(row.puntoReorden,2)+'</td><td>'+number(row.minimo,2)+'</td><td>'+number(row.maximo,2)+'</td><td>'+escapeHtml(row.alerta||'—')+'</td></tr>';
    });
    const classMap={}; (data.classSummary||[]).forEach(function(item){classMap[item.abc]=item.total;});
    const companyOptions=['todas'].concat(data.companies||[]).map(function(value){return '<option value="'+escapeHtml(value)+'"'+(value===state.stock.company?' selected':'')+'>'+escapeHtml(value==='todas'?'Todas':value)+'</option>';}).join('');
    return shell('almacen-stock',
      operationalDatasetCard('INVENTARIO','Fuente para Stock')+
      '<section class="alm-card alm-operational-note"><strong>Regla de cálculo alineada a Desarrollo Almacén</strong><span>Las hojas MOVIMIENTOS aportan las salidas mensuales. Se calcula Demanda promedio y desviación; SS = Z(95%) × σD × √LT con LT=1 mes; ROP = D̄ × LT + SS; Mínimo = SS; Máximo = ROP + 2×D̄; ABC = Volumen anual × P.Unit. × Criticidad, usando Criticidad Media como valor inicial del modelo de Desarrollo. '+escapeHtml(stockCoverageLabel(data))+'</span></section>'+
      '<section class="alm-kpi-grid">'+
        kpi('Artículos analizados','📊',number(k.articulos,0),'Inventario del cierre','blue')+
        kpi('Bajo stock seguridad','🔴',c.stockSeguridad?number(k.criticos,0):'—',c.stockSeguridad?'Stock actual vs SS calculado':'Sin cálculo disponible','red')+
        kpi('En punto de reorden','⏰',c.puntoReorden?number(k.reorden,0):'—',c.puntoReorden?'Stock actual vs ROP calculado':'Sin cálculo disponible','amber')+
        kpi('Sobre el máximo','📦',c.maximo?number(k.exceso,0):'—',c.maximo?'Stock actual vs Máximo calculado':'Sin cálculo disponible','purple')+
      '</section>'+
      '<section class="alm-card alm-filter-card"><div class="alm-filter-row alm-filter-row-main">'+
        '<label class="alm-field"><span>Buscar artículo</span><input id="alm-stock-query" type="search" value="'+escapeHtml(state.stock.query)+'" placeholder="Artículo o código..."></label>'+
        '<label class="alm-field"><span>Empresa</span><select id="alm-stock-company">'+companyOptions+'</select></label>'+
        '<label class="alm-field"><span>Clase ABC</span><select id="alm-stock-abc"><option value="todas">Todas</option><option value="A"'+(state.stock.abc==='A'?' selected':'')+'>A</option><option value="B"'+(state.stock.abc==='B'?' selected':'')+'>B</option><option value="C"'+(state.stock.abc==='C'?' selected':'')+'>C</option></select></label>'+
        '<label class="alm-field"><span>Alerta</span><select id="alm-stock-alert"><option value="todas">Todas</option><option value="critico"'+(state.stock.alert==='critico'?' selected':'')+'>Bajo stock seguridad</option><option value="reorden"'+(state.stock.alert==='reorden'?' selected':'')+'>Punto de reorden</option><option value="exceso"'+(state.stock.alert==='exceso'?' selected':'')+'>Sobre máximo</option><option value="ok"'+(state.stock.alert==='ok'?' selected':'')+'>OK</option></select></label>'+
      '</div></section>'+
      '<section class="alm-stock-class-grid"><article class="alm-stock-class alm-stock-class-a"><span>A</span><div><strong>Clase A</strong><small>Calculada desde MOVIMIENTOS</small></div><b>'+ (c.abc?number(classMap.A||0,0):'—') +'</b></article><article class="alm-stock-class alm-stock-class-b"><span>B</span><div><strong>Clase B</strong><small>Calculada desde MOVIMIENTOS</small></div><b>'+ (c.abc?number(classMap.B||0,0):'—') +'</b></article><article class="alm-stock-class alm-stock-class-c"><span>C</span><div><strong>Clase C</strong><small>Calculada desde MOVIMIENTOS</small></div><b>'+ (c.abc?number(classMap.C||0,0):'—') +'</b></article></section>'+
      '<section class="alm-card alm-table-card"><div class="alm-section-head"><div><h2>Análisis de stock</h2><p>Existencia del DET + parámetros derivados de MOVIMIENTOS del mismo cierre.</p></div>'+statusPill('30 por página','ok')+'</div>'+renderTable(['Artículo','Empresa','ABC','Criticidad','Demanda','Stock actual','Stock seg.','Pto. reorden','Mínimo','Máximo','Alerta'],rows,1220)+operationalPager('stock',p)+'</section>'
    );
  }

  async function loadStock(view){
    view.innerHTML=shell('almacen-stock',loading('Consultando stock del cierre seleccionado...'));
    try{
      const data=await get('/api/almacen/stock'+qs({q:state.stock.query,company:state.stock.company,abc:state.stock.abc,alert:state.stock.alert,page:state.stock.page}),{force:true});
      state.stock.data=data; state.source=data.source||state.source; view.innerHTML=renderStock(data); bindStock(view);
    }catch(error){view.innerHTML=shell('almacen-stock',errorBlock(error.message));}
  }

  function bindStock(view){
    const refresh=debounce(function(){state.stock.page=1;loadStock(view);},350);
    const q=view.querySelector('#alm-stock-query');if(q)q.addEventListener('input',function(){state.stock.query=q.value;refresh();});
    const company=view.querySelector('#alm-stock-company');if(company)company.addEventListener('change',function(){state.stock.company=company.value;state.stock.page=1;loadStock(view);});
    const abc=view.querySelector('#alm-stock-abc');if(abc)abc.addEventListener('change',function(){state.stock.abc=abc.value;state.stock.page=1;loadStock(view);});
    const alert=view.querySelector('#alm-stock-alert');if(alert)alert.addEventListener('change',function(){state.stock.alert=alert.value;state.stock.page=1;loadStock(view);});
    bindOperationalPager(view,'stock',function(dir){state.stock.page=Math.max(1,state.stock.page+dir);return loadStock(view);});
  }

  // Préstamos operativos. Toda escritura, alcance y saldo es autoridad de Aiven/API.
  const LOAN_API='/api/almacen/prestamos';
  const LOAN_TABS=[['resumen','Dashboard'],['salidas','Salidas'],['entradas','Entradas'],['detalle','En préstamo'],['conciliacion','Conciliación'],['ov','OV']];
  function newLoanDraft(kind){
    return kind==='salidas'?{solicitudId:null,warehouse:'',lote:null,responsable:'',idUsuarioResponsable:'',sitio:'',q:'',page:1,items:[],pending:null}:
      {solicitudId:null,personalDevuelve:'',sitioOrigen:'',q:'',page:1,items:[],pending:null};
  }
  function newLoanState(){
    return {scope:null,seq:0,company:'todas',view:'resumen',responsible:'todos',age:'todas',query:'',folio:'',sitio:'',fechaDesde:'',fechaHasta:'',status:'ACTIVOS',page:1,
      returnFolio:'',returnStatus:'TODOS',returnPage:1,returnLoanId:'',ovOnly:true,context:null,catalogs:{companies:[],responsibles:[],ages:[]},pendingCompanies:{rows:[]},
      summary:null,metrics:null,detail:null,returns:null,candidates:null,stock:null,reconciliation:null,
      salida:newLoanDraft('salidas'),entrada:newLoanDraft('entradas'),editor:null,busy:false,message:'',error:'',assigningCompany:'',assignError:''};
  }
  function loanScope(){
    const auth=window.ManttoAuth;
    return window.ManttoHttp?.scopeKey?.()||[auth?.getActorUser?.()?.id_SB||'',auth?.getUser?.()?.id_SB||'',auth?.getViewUser?.()?.id_SB||''].join(':');
  }
  function loanCurrent(view,l,seq){
    const current=window.ManttoRouter?.getCurrent?.();
    return state.loans===l&&l.scope===loanScope()&&l.seq===seq&&view.isConnected!==false&&(!current?.route||current.route==='almacen-prestamos');
  }
  function loanCan(action){
    return state.loans.context?.actions?.[action]===true&&(action==='vales'||!window.ManttoAuth?.isViewingAs?.());
  }
  function loanGet(path,params){return get(LOAN_API+path+qs(params),{force:true,dedupe:false});}
  function loanText(value){return escapeHtml(value==null||value===''?'—':value);}
  function loanKey(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[.,\s]/g,'');}
  function loanSub(row){
    if(row?.idSubsidiariaNs!=null)return String(row.idSubsidiariaNs);
    const matches=(state.loans.context?.subsidiaries||[]).filter(s=>[s.domain,s.id,...(s.aliases||[])].some(a=>loanKey(a)===loanKey(row?.empresa)));
    return matches.length===1?String(matches[0].id):'';
  }
  function loanDecimal(value,positive=true){
    const raw=String(value??'').trim(),match=/^(\d{1,16})(?:\.(\d{1,4}))?$/.exec(raw);
    if(!match)throw new Error('Usa cantidades decimales sin separadores, con hasta cuatro decimales.');
    const units=BigInt(match[1])*10000n+BigInt((match[2]||'').padEnd(4,'0'));
    if(positive&&units<=0n)throw new Error('La cantidad debe ser mayor que cero.');
    return units;
  }
  function loanDecimalText(units){return String(units/10000n)+'.'+String(units%10000n).padStart(4,'0');}
  function loanQty(value){return loanDecimalText(loanDecimal(value));}
  function loanId(value){
    const raw=String(value??'');
    if(!/^[1-9]\d{0,19}$/.test(raw)||BigInt(raw)>18446744073709551615n||(typeof value==='number'&&!Number.isSafeInteger(value)))throw new Error('Identificador de registro inválido.');
    return raw;
  }
  function loanRequired(value,max,label){
    const raw=String(value??'').trim();
    if(!raw||[...raw].length>max||/[\u0000-\u001f\u007f]/.test(raw))throw new Error(label+': completa el campo (máximo '+max+' caracteres).');
    return raw;
  }
  function loanUuid(){
    if(!window.crypto?.randomUUID)throw new Error('Se requiere una conexión segura para generar la solicitud de operación.');
    return window.crypto.randomUUID();
  }
  function loanWarehouseKey(row){return JSON.stringify([String(row.idSubsidiariaNs),String(row.idUbicacionNs)]);}
  function loanWarehouse(key){return (state.loans.context?.warehouses||[]).find(row=>loanWarehouseKey(row)===key);}
  function loanWarehouses(sub,kind){
    return (state.loans.context?.warehouses||[]).filter(row=>(!sub||String(row.idSubsidiariaNs)===String(sub))&&(!kind||row.tipo===kind));
  }
  function loanSubLabel(id){
    const sub=(state.loans.context?.subsidiaries||[]).find(s=>String(s.id)===String(id));
    return sub?.aliases?.[1]||sub?.aliases?.[0]||sub?.domain||id;
  }
  function loanOptions(values,current,placeholder){
    return (placeholder!=null?'<option value="">'+escapeHtml(placeholder)+'</option>':'')+
      values.map(entry=>'<option value="'+escapeHtml(entry.value)+'"'+(String(current??'')===String(entry.value)?' selected':'')+'>'+escapeHtml(entry.label)+'</option>').join('');
  }
  function loanField(label,content){return '<label class="alm-field"><span>'+escapeHtml(label)+'</span>'+content+'</label>';}
  function loanInput(name,value,options={}){
    return '<input name="'+escapeHtml(name)+'" type="'+escapeHtml(options.type||'text')+'" value="'+escapeHtml(value??'')+'"'+
      (options.required?' required':'')+(options.max?' maxlength="'+Number(options.max)+'"':'')+(options.placeholder?' placeholder="'+escapeHtml(options.placeholder)+'"':'')+
      (options.decimal?' inputmode="decimal" pattern="[0-9]+([.][0-9]{1,4})?"':'')+(options.disabled?' disabled':'')+'>';
  }
  function loanSelect(name,values,current,placeholder,disabled=false){
    return '<select name="'+escapeHtml(name)+'"'+(disabled?' disabled':'')+'>'+loanOptions(values,current,placeholder)+'</select>';
  }
  function loanButton(action,label,index,disabled=false,primary=false){
    const readOnly=['actualizar','limpiar-filtros','responsable-detalle','historial','historial-entrada','vale-entrega','vale-entrada','ultimo-vale','movimientos','cerrar-editor'].includes(action);
    return '<button type="button" class="'+(primary?'alm-loan-primary':'alm-table-action')+'" data-alm-loan-action="'+escapeHtml(action)+'"'+
      (index==null?'':' data-index="'+Number(index)+'"')+(readOnly?' data-viewer-readonly-allow="true"':' data-viewer-mutation="true"')+(disabled?' disabled':'')+'>'+escapeHtml(label)+'</button>';
  }
  function loanSection(title,subtitle,body){
    return '<section class="alm-card alm-loan-section"><div class="alm-section-head"><div><h2>'+escapeHtml(title)+'</h2><p>'+escapeHtml(subtitle||'')+'</p></div></div>'+body+'</section>';
  }
  function loanNote(title,message){
    return '<section class="alm-card alm-operational-note"><strong>'+escapeHtml(title)+'</strong><span>'+escapeHtml(message)+'</span></section>';
  }
  function loanTone(status){
    return ['VALIDADA','DEVUELTO','ACTIVO','CONCILIADO'].includes(status)?'ok':['RECHAZADA','CANCELADA','CANCELADO','INCONSISTENTE'].includes(status)?'error':'warn';
  }
  function loanStatus(status){return statusPill(String(status||'SIN ESTADO').replace(/_/g,' '),loanTone(status));}
  function loanAgeTone(label){
    return {'0-30 DIAS':'green','31-60 DIAS':'amber','61-90 DIAS':'amber','+90 DIAS':'red'}[label]||'neutral';
  }
  function loanAgeCards(summary){
    const ages=summary.ages||[];
    return ages.length?'<section class="alm-loan-age-grid">'+ages.map(row=>'<article class="alm-loan-age alm-loan-age-'+loanAgeTone(row.antiguedad)+'"><small>'+loanText(row.antiguedad)+'</small><strong>'+number(row.articulos,0)+' art.</strong><span>Valor pendiente: '+money(row.valorTotal)+'</span></article>').join('')+'</section>':loanNote('Antigüedad','Sin préstamos activos para el filtro.');
  }
  function loanCompanies(){
    const l=state.loans;
    return [...new Set([...(l.catalogs.companies||[]),...(l.context?.subsidiaries||[]).map(s=>s.aliases?.[1]||s.aliases?.[0]||s.domain)])].filter(Boolean);
  }
  function loanCompanyOptions(){
    return ['todas',...loanCompanies()].map(value=>'<button type="button" class="alm-loan-company'+(state.loans.company===value?' is-active':'')+'" data-alm-loan-company="'+escapeHtml(value)+'"><strong>'+escapeHtml(value==='todas'?'Todas':value)+'</strong><small>'+escapeHtml(value==='todas'?'Consolidado':'Empresa')+'</small></button>').join('');
  }
  function renderLoanPendingCompanies(){
    const l=state.loans,pending=l.pendingCompanies||{rows:[]};
    if(!loanCan('corregir')||!pending.available)return '';
    const allowed=(l.context?.subsidiaries||[]).flatMap(s=>[s.domain,...(s.aliases||[])].map(loanKey));
    const companies=['Corellian SA de CV','United Elevadores'].filter(value=>allowed.includes(loanKey(value))).map(value=>({value,label:value}));
    const rows=(pending.rows||[]).map((row,i)=>'<tr><td><strong>'+loanText(row.responsable)+'</strong></td><td>'+number(row.registros,0)+'</td><td>'+loanSelect('empresa',companies,'','Seleccionar empresa')+'</td><td>'+loanButton('asignar-empresa','Asignar',i,l.busy)+'</td></tr>');
    return loanSection('Pendientes de asignar empresa','Estos usuarios no están en nuestra BD. Clasifica únicamente con información verificada.',renderTable(['Responsable','Registros','Empresa','Acción'],rows,700));
  }
  function renderLoanSummary(){
    const l=state.loans,summary=l.summary||{kpis:{},ages:[],rows:[]},metrics=l.metrics||{},m=metrics.kpis||{},k=summary.kpis||{};
    const cards=[
      ['Piezas en préstamo','📦',number(m.piezasPendientes,4),'Saldo vigente','blue'],
      ['Valor pendiente','💰',money(m.valorPendiente),'Último precio publicado por AG','green'],
      ['Piezas entregadas','↗',number(m.piezasPrestadas,4),'Valor: '+money(m.montoPrestado)+' · histórico + altas','blue'],
      ['Piezas devueltas','↙',number(m.piezasDevueltas,4),'Devoluciones validadas','green'],
      ['Material dañado','⚠',number(m.piezasDanadas,4),'Valor: '+money(m.valorDanado),'amber'],
      ['OV por confirmar','📋',number(m.lineasConOvPendiente,0),'Líneas pendientes de NetSuite','amber'],
      ['Folios registrados','▤',number(m.folios,0),'Incluye folios históricos','purple'],
      ['Responsables','👤',number(k.responsables,0),'Con saldo activo','purple']
    ];
    const alerts=(Number(k.discrepanciasCosto||0)||Number(m.sinCosto||0))?loanNote('Discrepancia de costos en catálogo','El valor es parcial: '+number(m.sinCosto,0)+' líneas sin costo único. No se inventan precios.'):'';
    const inconsistent=Number(m.inconsistencias||0)?loanNote('Saldos inconsistentes','Existen '+number(m.inconsistencias,0)+' registros que deben revisarse antes de operar.'):'';
    const comparison=metrics.comparativo||{};
    const monthly=(comparison.observado||[]).map(row=>'<tr><td>'+loanText(row.mes)+'</td><td>'+number(row.folios,0)+'</td><td>'+number(row.piezas,4)+'</td><td>'+money(row.valor)+'</td></tr>');
    const rows=(summary.rows||[]).map((row,i)=>'<tr><td><strong>'+loanText(row.responsable)+'</strong></td><td>'+number(row.articulos,0)+'</td><td>'+number(row.cantidad,4)+'</td><td>'+money(row.valorTotal)+(row.discrepanciasCosto?'<small class="alm-cell-sub">valor parcial</small>':'')+'</td><td>'+(row.porcentaje==null?'—':number(row.porcentaje,1)+'%')+'</td><td>'+number(row.diasPrestamo,0)+'</td><td>'+dateText(row.desde)+'</td><td>'+number(row.sitios,0)+'</td><td>'+loanButton('responsable-detalle','Detalle',i)+'</td></tr>');
    return '<section class="alm-kpi-grid">'+cards.map(x=>kpi(...x)).join('')+'</section>'+alerts+inconsistent+loanAgeCards(summary)+
      loanSection('Comparativo mensual','Altas operativas observadas · no se calcula variación con histórico incompleto.',renderTable(['Mes','Folios','Piezas','Valor a costo actual'],monthly,560)+
        '<p class="alm-loan-muted">'+loanText(comparison.nota||'Sin información comparativa.')+'</p>')+
      loanSection('Préstamos por responsable','Saldos vigentes de la tabla almacen_ns_prestamos.',renderTable(['Responsable','Artículos','Cantidad','Valor total','% del total','Días','Desde','Sitios','Detalle'],rows,950))+renderLoanPendingCompanies()+
      loanNote('Recordatorio semanal','Lunes a partir de las 09:00 (CDMX). Configura el evento ALMACEN_PRESTAMOS_RECORDATORIO_SEMANAL en el Panel de Control. Se requiere vincular un usuario responsable y contar con permisos efectivos.');
  }
  function loanSourceCard(){
    const l=state.loans,c=l.context||{},source=c.source;
    return '<section class="alm-card alm-source-card"><div><strong>Fuente Aiven · Préstamos</strong><span>Tabla: almacen_ns_prestamos · '+number(l.catalogs.source?.filas||0,0)+' registros activos autorizados</span><small>Inventario 230: '+dateText(source?.fechaCorte)+' · '+(c.corteVigente?'Corte vigente':'Altas y conciliación bloqueadas hasta el corte del día')+'</small></div>'+statusPill(c.corteVigente?'Corte del día':'Corte no vigente',c.corteVigente?'ok':'warn')+'</section>';
  }
  function loanFilters(){
    const l=state.loans,ov=l.view==='ov';
    return '<form data-alm-loan-filter data-viewer-readonly-allow="true" class="alm-card alm-loan-section"><div class="alm-filter-row">'+
      loanField('Estado',loanSelect('status',[['ACTIVOS','Activos / parciales'],['DEVUELTOS','Devueltos'],['CANCELADOS','Cancelados'],['TODOS','Todos']].map(([value,label])=>({value,label})),l.status))+
      loanField('Responsable',loanSelect('responsible',[{value:'todos',label:'Todos'},...(l.catalogs.responsibles||[]).map(value=>({value,label:value}))],l.responsible))+
      loanField('Antigüedad',loanSelect('age',[{value:'todas',label:'Todas'},...(l.catalogs.ages||[]).map(value=>({value,label:value}))],l.age))+
      loanField('Buscar',loanInput('q',l.query,{max:120,placeholder:'Artículo, responsable o AG'}))+
      loanField('Folio exacto',loanInput('folio',l.folio,{max:100}))+
      loanField('Sitio exacto',loanInput('sitio',l.sitio,{max:500}))+
      loanField('Desde',loanInput('fechaDesde',l.fechaDesde,{type:'date'}))+loanField('Hasta',loanInput('fechaHasta',l.fechaHasta,{type:'date'}))+
      (ov?loanField('OV',loanSelect('ovOnly',[{value:'1',label:'Con OV vinculada'},{value:'0',label:'Todos los préstamos'}],l.ovOnly?'1':'0')):'')+
      '</div><div class="alm-loan-actions"><button type="submit" class="alm-loan-primary">Aplicar filtros</button>'+loanButton('limpiar-filtros','Limpiar')+'</div></form>';
  }
  function loanActive(row){return ['ACTIVO','PARCIAL'].includes(row.estatus)&&row.saldoPendiente!=null&&Number(row.saldoPendiente)>0;}
  function loanCanReturn(row){return loanActive(row)&&!!row.idArticuloNs&&!!row.idUbicacionNs&&!!row.almacenOrigen&&!!loanSub(row);}
  function loanRowActions(row,i,ov){
    const actions=[loanButton('historial','Historial',i)];
    if(loanCan('vales'))actions.push(loanButton('vale-entrega','Vale',i));
    if(loanCan('devolver')&&loanCanReturn(row)&&!ov)actions.push(loanButton('devolver-desde-detalle','Devolver',i));
    if(loanCan('corregir')&&loanActive(row)){
      actions.push(loanButton('responsable','Responsable',i));
      if(!row.idUbicacionNs&&String(row.folio||'').startsWith('HIST-')&&row.idArticuloNs)actions.push(loanButton('origen','Identificar origen',i));
    }
    if(loanCan('ov')&&loanActive(row))actions.push(loanButton('vincular-ov','Vincular OV',i));
    if(loanCan('cancelar')&&loanActive(row))actions.push(loanButton('cancelar','Cancelar folio',i));
    return '<div class="alm-loan-actions">'+actions.join('')+'</div>';
  }
  function loanOvReferences(row){
    const refs=row.referenciasOv||[];
    return refs.length?refs.map(ref=>'<div class="alm-loan-ref"><strong>'+loanText(ref.referenciaOv)+'</strong><small>'+loanText(ref.cantidad)+' pz · '+loanStatus(ref.estatus)+'</small></div>').join(''):'—';
  }
  function renderLoanDetail(ov=false){
    const l=state.loans,data=l.detail||{rows:[],summary:{},pagination:{}},summary=data.summary||{};
    const rows=(data.rows||[]).map((row,i)=>{
      const cost=row.costoDiscrepante?'<strong>Discrepancia de costo</strong><small class="alm-cell-sub">valor parcial</small>':money(row.costo);
      const shared='<tr><td><strong>'+loanText(row.folio)+'</strong><small class="alm-cell-sub">'+loanText(row.empresa)+'</small></td><td><strong>'+loanText(row.articulo)+'</strong><small class="alm-cell-sub">'+loanText(row.ag||row.codigo)+'</small></td><td>'+loanText(row.responsable)+'</td><td>'+loanText(row.sitio)+'</td>';
      if(ov)return shared+'<td>'+number(row.saldoPendiente,4)+'</td><td>'+loanOvReferences(row)+'</td><td>'+loanStatus(row.estatus)+'</td><td>'+loanRowActions(row,i,true)+'</td></tr>';
      return shared+'<td>'+loanText(row.almacenOrigen)+'</td><td>'+number(row.cantidadPrestada,4)+'</td><td>'+number(row.cantidadDevuelta,4)+'</td><td><strong>'+number(row.saldoPendiente,4)+'</strong></td><td>'+cost+'</td><td>'+dateText(row.fecha)+'<small class="alm-cell-sub">'+loanText(row.antiguedad)+'</small></td><td>'+loanStatus(row.estatus)+'</td><td>'+loanRowActions(row,i,false)+'</td></tr>';
    });
    const heads=ov?['Folio / empresa','Artículo','Responsable','Sitio','Saldo','OV vinculadas','Estado','Acciones']:['Folio / empresa','Artículo','Responsable','Sitio','Almacén origen','Prestadas','Devueltas','Pendientes','Valor saldo','Fecha / antigüedad','Estado','Acciones'];
    return (ov?loanNote('Regularización de OV','Sólo se vinculan referencias. El saldo no disminuye hasta recibir una confirmación verificable de NetSuite.'):'')+
      loanFilters()+'<section class="alm-mini-summary-grid"><article><small>Líneas filtradas</small><strong>'+number(summary.articulos,0)+'</strong></article><article><small>Saldo</small><strong>'+number(summary.cantidad,4)+'</strong></article><article><small>Valor</small><strong>'+money(summary.valorTotal)+'</strong></article></section>'+
      loanSection(ov?'Seguimiento de órdenes de venta':'Material en préstamo','Folios, cantidades originales y saldo calculado por el backend.',renderTable(heads,rows,ov?1140:1550)+operationalPager('loans',data.pagination));
  }
  function loanUserOptions(sub){
    return (state.loans.context?.users||[]).filter(u=>String(u.idSubsidiariaNs)===String(sub)).map(u=>({value:u.idUsuario,label:u.nombre+' · '+u.idUsuario}));
  }
  function loanReceiverOptions(sub,kind){
    return loanWarehouses(sub,kind).map(row=>({value:row.idUbicacionNs,label:row.almacen+' · '+row.idUbicacionNs}));
  }
  function loanDraftNotice(draft){
    return draft.pending?loanNote('Solicitud sin confirmación','Conservamos la misma solicitud. Reintenta antes de generar otra; editarla no cambia su identificador.'):'';
  }
  function renderLoanOutgoing(){
    const l=state.loans,d=l.salida,c=l.context||{},wh=loanWarehouse(d.warehouse),locked=!!d.pending||l.busy;
    if(!loanCan('crear'))return loanNote('Sin permiso de registro','Consulta los préstamos desde En préstamo.');
    const warehouses=loanWarehouses().filter(w=>w.tipo!=='Prestamo').map(w=>({value:loanWarehouseKey(w),label:loanSubLabel(w.idSubsidiariaNs)+' · '+w.almacen+' · '+w.idUbicacionNs}));
    const stock=l.stock||{rows:[],pagination:{}};
    const stockRows=(stock.rows||[]).map((row,i)=>'<tr><td><strong>'+loanText(row.articulo)+'</strong><small class="alm-cell-sub">'+loanText(row.ag)+' · NS '+loanText(row.idArticuloNs)+'</small></td><td>'+loanText(row.fisico)+'</td><td>'+loanText(row.reservado)+'</td><td>'+loanText(row.disponible)+'</td><td>'+(row.bloqueado?loanStatus(row.motivo):statusPill('Disponible','ok'))+'</td><td>'+loanButton('agregar-salida','Agregar',i,row.bloqueado||locked||!c.corteVigente||d.items.some(x=>String(x.idArticuloNs)===String(row.idArticuloNs)))+'</td></tr>');
    const cartRows=d.items.map((row,i)=>'<tr><td><strong>'+loanText(row.articulo)+'</strong><small class="alm-cell-sub">'+loanText(row.ag)+' · NS '+loanText(row.idArticuloNs)+'</small></td><td>'+loanText(row.disponible)+'</td><td>'+loanInput('cantidad',row.cantidad,{decimal:true,required:true,disabled:locked})+'</td><td>'+loanButton('quitar-salida','Quitar',i,locked)+'</td></tr>');
    return loanDraftNotice(d)+
      loanSection('Registrar salida','Un folio puede contener varios artículos del mismo almacén de origen. Destino: Almacén Préstamos.',
      '<div data-alm-loan-draft="salidas"><div class="alm-filter-row">'+
      loanField('Almacén de origen',loanSelect('warehouse',warehouses,d.warehouse,'Selecciona empresa y almacén',locked))+
      loanField('Usuario responsable (opcional)',loanSelect('idUsuarioResponsable',loanUserOptions(wh?.idSubsidiariaNs),d.idUsuarioResponsable,'Responsable externo o manual',locked))+
      loanField('Responsable',loanInput('responsable',d.responsable,{max:255,required:true,disabled:locked||!!d.idUsuarioResponsable}))+
      loanField('Sitio / AD',loanInput('sitio',d.sitio,{max:500,required:true,disabled:locked}))+'</div>'+
      '<p class="alm-loan-muted">Las existencias disponibles descuentan las reservas del corte vigente. La API valida nuevamente al registrar. '+(!c.corteVigente?'El corte del día aún no está disponible.':'')+'</p>'+
      (wh?'<form data-alm-loan-search="salidas" class="alm-loan-actions">'+loanInput('q',d.q,{max:120,placeholder:'Buscar artículo, AG o ID NS',disabled:locked})+
        '<button type="submit" class="alm-table-action"'+(locked?' disabled':'')+'>Buscar inventario</button></form>'+renderTable(['Artículo','Físico','Reservado','Disponible','Estado','Acción'],stockRows,800)+operationalPager('loan-stock',stock.pagination):empty('Selecciona el almacén para consultar sus artículos.'))+
      '<h3>Material seleccionado ('+d.items.length+'/100)</h3><div data-alm-loan-cart="salidas">'+renderTable(['Artículo','Disponible en consulta','Cantidad de salida','Acción'],cartRows,610)+'</div>'+
      '<div class="alm-loan-actions">'+(d.pending?loanButton('reintentar-salida','Reintentar misma solicitud',null,l.busy,true)+loanButton('editar-salida','Editar solicitud',null,l.busy):
        loanButton('registrar-salida','Registrar préstamo',null,l.busy||!d.items.length||!wh||!c.corteVigente,true)+loanButton('limpiar-salida','Limpiar captura',null,l.busy))+'</div></div>');
  }
  function renderLoanIncoming(){
    const l=state.loans,d=l.entrada,candidates=l.candidates||{rows:[],pagination:{}},locked=!!d.pending||l.busy;
    const candidateRows=(candidates.rows||[]).map((row,i)=>'<tr><td><strong>'+loanText(row.folio)+'</strong><small class="alm-cell-sub">'+loanText(row.empresa)+'</small></td><td>'+loanText(row.articulo)+'<small class="alm-cell-sub">'+loanText(row.ag)+'</small></td><td>'+loanText(row.responsable)+'</td><td>'+loanText(row.almacenOrigen)+'</td><td>'+number(row.saldoPendiente,4)+'</td><td>'+(!loanCanReturn(row)?loanStatus('ORIGEN_O_SALDO_NO_VALIDADO'):'<div class="alm-loan-actions">'+loanButton('agregar-funcional','Funcional',i,locked)+loanButton('agregar-danado','Dañado',i,locked)+'</div>')+'</td></tr>');
    const cartRows=d.items.map((row,i)=>'<tr><td><strong>'+loanText(row.folio)+'</strong><small class="alm-cell-sub">'+loanText(row.articulo)+'</small></td><td>'+loanText(row.saldo)+'</td><td>'+loanStatus(row.condicion)+'</td><td>'+(row.condicion==='FUNCIONAL'?loanText(row.almacenOrigen):
      loanSelect('idUbicacionReceptoraNs',loanReceiverOptions(row.sub,'Obsoletos'),row.idUbicacionReceptoraNs,'Selecciona Obsoletos',locked))+'</td><td>'+loanInput('cantidad',row.cantidad,{decimal:true,required:true,disabled:locked})+'</td><td>'+loanInput('observaciones',row.observaciones,{max:4000,disabled:locked})+'</td><td>'+loanButton('quitar-entrada','Quitar',i,locked)+'</td></tr>');
    const form=loanCan('devolver')?loanDraftNotice(d)+loanSection('Registrar devolución','Se valida al registrar. El material funcional regresa al almacén original; el dañado se dirige a Obsoletos.',
      '<div data-alm-loan-draft="entradas"><div class="alm-filter-row">'+loanField('Personal que devuelve',loanInput('personalDevuelve',d.personalDevuelve,{max:255,required:true,disabled:locked}))+
      loanField('Sitio de origen',loanInput('sitioOrigen',d.sitioOrigen,{max:500,required:true,disabled:locked}))+'</div>'+
      '<form data-alm-loan-search="entradas" class="alm-loan-actions">'+loanInput('q',d.q,{max:120,placeholder:'Buscar material activo',disabled:locked})+'<button class="alm-table-action" type="submit"'+(locked?' disabled':'')+'>Buscar</button></form>'+
      renderTable(['Folio / empresa','Artículo','Responsable','Origen','Saldo','Condición'],candidateRows,900)+operationalPager('loan-candidates',candidates.pagination)+
      '<h3>Material por devolver ('+d.items.length+'/100)</h3><div data-alm-loan-cart="entradas">'+renderTable(['Folio / artículo','Saldo','Condición','Almacén receptor','Cantidad','Observación','Acción'],cartRows,1040)+'</div>'+
      '<div class="alm-loan-actions">'+(d.pending?loanButton('reintentar-entrada','Reintentar misma solicitud',null,l.busy,true)+loanButton('editar-entrada','Editar solicitud',null,l.busy):
        loanButton('registrar-entrada','Registrar devolución',null,l.busy||!d.items.length,true)+loanButton('limpiar-entrada','Limpiar captura',null,l.busy))+'</div></div>'):'';
    const history=l.returns||{rows:[],pagination:{}};
    const rows=(history.rows||[]).map((row,i)=>'<tr><td><strong>'+loanText(row.folio)+'</strong><small class="alm-cell-sub">'+dateText(row.fecha)+'</small></td><td>'+loanText(row.articulo)+'</td><td>'+loanText(row.empresa)+'</td><td>'+loanText(row.personalDevuelve)+'</td><td>'+number(row.cantidadDevuelta,4)+'</td><td>'+loanText(row.condicion)+'</td><td>'+loanText(row.almacenReceptor)+'</td><td>'+loanStatus(row.estatus)+'</td><td><div class="alm-loan-actions">'+(loanCan('corregir')?loanButton('corregir-entrada','Corregir',i):'')+loanButton('historial-entrada','Historial',i)+(loanCan('vales')?loanButton('vale-entrada','Vale',i):'')+'</div></td></tr>');
    return form+loanSection('Historial de entradas','Registros validados, rechazados o cancelados; sin borrar movimientos anteriores.',
      '<form data-alm-loan-return-filter data-viewer-readonly-allow="true" class="alm-filter-row">'+loanField('Folio de devolución',loanInput('folio',l.returnFolio,{max:100}))+loanField('ID préstamo',loanInput('loanId',l.returnLoanId,{max:20}))+loanField('Estado',loanSelect('status',['TODOS','VALIDADA','PENDIENTE','RECHAZADA','CANCELADA'].map(value=>({value,label:value})),l.returnStatus))+'<button type="submit" class="alm-table-action">Filtrar</button></form>'+
      renderTable(['Folio / fecha','Artículo','Empresa','Devuelve','Cantidad','Condición','Receptor','Estado','Acción'],rows,1100)+operationalPager('loan-returns',history.pagination));
  }
  function renderLoanReconciliation(){
    const l=state.loans,data=l.reconciliation||{rows:[],pagination:{}};
    const rows=(data.rows||[]).map((row,i)=>'<tr><td><strong>'+loanText(row.folio)+'</strong><small class="alm-cell-sub">'+loanText(row.empresa)+'</small></td><td>'+loanText(row.articulo)+'</td><td>'+loanText(row.almacenOrigen)+'</td><td>'+number(row.cantidad,4)+'</td><td>'+loanText(row.stockSalida)+'</td><td>'+loanText(row.stockActual)+'</td><td>'+loanText(row.diferencia)+'</td><td>'+loanStatus(row.estado)+'</td><td>'+loanButton('movimientos','Contrastar 433',i)+'</td></tr>');
    return loanNote('Cortes de referencia','Una disminución no confirma por sí sola un préstamo. Sólo una línea 433 vigente con referencia exacta puede conciliar la salida. La conciliación física de entradas sigue pendiente.')+
      loanSection('Conciliación diaria','Corte activo: '+dateText(data.source?.fechaCorte),'<form data-alm-loan-recon-filter data-viewer-readonly-allow="true" class="alm-filter-row">'+loanField('Folio exacto',loanInput('folio',l.folio,{max:100}))+'<button type="submit" class="alm-table-action">Filtrar</button></form>'+
      renderTable(['Folio / empresa','Artículo','Origen','Salida','Stock inicial','Stock corte','Diferencia','Estado','Acción'],rows,1080)+operationalPager('loan-recon',data.pagination));
  }
  function loanHistoryEvents(events){
    if(!events?.length)return '<p class="alm-loan-muted">Sin cambios adicionales registrados.</p>';
    return '<div class="alm-loan-history">'+events.slice().reverse().map(e=>'<article><strong>'+loanText(e.tipo)+'</strong><small>'+(e.fechaUtc?humanDateText(e.fechaUtc):dateText(e.fechaCorte))+' · Usuario: '+loanText(e.actor)+'</small>'+
      '<p>'+loanText(e.motivo||e.resultado)+'</p><details><summary>Detalle de auditoría</summary><pre>'+escapeHtml(JSON.stringify(e,null,2))+'</pre></details></article>').join('')+'</div>';
  }
  function renderLoanEditor(){
    const l=state.loans,e=l.editor;if(!e)return '';
    const row=e.row,kind=e.kind,sub=loanSub(row);
    let fields='',title='',note='',submit=true;
    if(e.loading)return loanSection('Consultando detalle',loanText(row.folio),loading()+loanButton('cerrar-editor','Cerrar'));
    if(e.error)return loanSection('Detalle no disponible','',errorBlock(e.error)+loanButton('cerrar-editor','Cerrar'));
    if(kind==='historial'){
      const data=e.data||{};title='Historial de '+(data.folio||row.folio);submit=false;
      fields=loanHistoryEvents(data.historial)+(data.devoluciones||[]).map(x=>'<h3>'+loanText(x.folio)+'</h3>'+loanHistoryEvents(x.historial)).join('')+(data.devolucionesTruncadas?'<p class="alm-loan-muted">Se muestran las últimas 100 devoluciones.</p>':'');
    }else if(kind==='movimientos'){
      title='Contraste de movimientos · '+row.folio;note='El backend verifica el corte, la referencia, las fechas y la cantidad antes de confirmar.';
      const movements=e.data?.rows||[];
      const options=movements.filter(m=>m.clasificacion==='REFERENCIA_PRESTAMO'&&!Number(m.aplicado)).map(m=>({value:m.idMovimiento,label:(m.documento||m.idMovimiento)+' · '+m.cantidad+' · '+m.fecha}));
      fields=renderTable(['Documento','Tipo','Fecha','Cantidad','Clasificación','Aplicado'],movements.map(m=>'<tr><td>'+loanText(m.documento)+'</td><td>'+loanText(m.tipo)+'</td><td>'+dateText(m.fecha)+'</td><td>'+loanText(m.cantidad)+'</td><td>'+loanStatus(m.clasificacion)+'</td><td>'+(Number(m.aplicado)?'Sí':'No')+'</td></tr>'),740);
      submit=loanCan('conciliar')&&l.context?.corteVigente===true&&row.estado==='PENDIENTE_CONTRASTE_433'&&options.length>0&&e.data?.source?.loteImportacion===l.context?.source?.loteImportacion;
      if(submit)fields+=loanField('Movimiento verificable',loanSelect('idMovimiento',options,e.values?.idMovimiento,'Selecciona movimiento'));
      else fields+='<p class="alm-loan-muted">No hay evidencia suficiente o permiso para confirmar esta salida.</p>';
    }else if(kind==='responsable'){
      title='Cambiar responsable del folio';note='Se actualizan las líneas que conservan saldo activo.';
      fields=loanField('Usuario (opcional)',loanSelect('idUsuarioResponsable',loanUserOptions(sub),e.values?.idUsuarioResponsable??row.idUsuarioResponsable,'Manual / externo'))+
        loanField('Responsable',loanInput('responsable',e.values?.responsable??row.responsable,{required:true,max:255}));
    }else if(kind==='origen'){
      title='Identificar almacén histórico';note='Usa evidencia del origen real. No se crea una salida histórica de inventario.';
      fields=loanField('Almacén original',loanSelect('idUbicacionNs',loanReceiverOptions(sub),e.values?.idUbicacionNs,'Selecciona almacén'));
    }else if(kind==='vincular-ov'){
      title='Vincular orden de venta';note='La referencia permanece pendiente de confirmación NS. No se genera una OV ni se descuenta saldo.';
      fields=loanField('Referencia OV',loanInput('referenciaOv',e.values?.referenciaOv,{max:100,required:true}))+loanField('Cantidad',loanInput('cantidad',e.values?.cantidad,{decimal:true,required:true}));
    }else if(kind==='cancelar'){
      title='Cancelar folio completo';note='No se puede cancelar si tiene devoluciones, OV vinculadas o conciliación. La cancelación afecta todas sus líneas.';
    }else if(kind==='corregir-entrada'){
      title='Corregir devolución '+row.folio;note='Se conserva el historial y se recalcula el saldo. No se acredita inventario físico.';
      const cond=e.values?.condicion??row.condicion;
      fields=loanField('Estado',loanSelect('estatus',['VALIDADA','RECHAZADA','CANCELADA'].map(value=>({value,label:value})),e.values?.estatus??row.estatus))+
        loanField('Cantidad',loanInput('cantidad',e.values?.cantidad??row.cantidadExacta??row.cantidadDevuelta,{required:true,decimal:true}))+
        loanField('Condición',loanSelect('condicion',['FUNCIONAL','DAÑADO'].map(value=>({value,label:value})),cond))+
        loanField('Obsoletos (sólo dañado)',loanSelect('idUbicacionReceptoraNs',loanReceiverOptions(sub,'Obsoletos'),e.values?.idUbicacionReceptoraNs??row.idUbicacionReceptoraNs,'Selecciona destino'))+
        loanField('Observación',loanInput('observaciones',e.values?.observaciones??row.observaciones,{max:4000}));
    }else return '';
    if(submit)fields+=loanField('Motivo / evidencia',loanInput('motivo',e.values?.motivo,{max:1000,required:true}));
    return '<div id="alm-loan-editor">'+loanSection(title,note,'<form data-alm-loan-editor><div class="alm-loan-editor-fields">'+fields+'</div><div class="alm-loan-actions">'+
      (submit?'<button type="submit" class="alm-loan-primary"'+(l.busy?' disabled':'')+'>Guardar operación</button>':'')+loanButton('cerrar-editor','Cerrar',null,l.busy)+'</div></form>')+'</div>';
  }
  function renderLoans(){
    const l=state.loans;
    const tabs=LOAN_TABS.filter(([key])=>key!=='salidas'||loanCan('crear')).map(([key,label])=>'<button type="button" class="alm-subtab'+(l.view===key?' is-active':'')+'" data-alm-loan-view="'+key+'"'+(l.busy?' disabled':'')+'>'+label+'</button>').join('');
    const content=l.view==='salidas'?renderLoanOutgoing():l.view==='entradas'?renderLoanIncoming():l.view==='detalle'?renderLoanDetail():l.view==='ov'?renderLoanDetail(true):l.view==='conciliacion'?renderLoanReconciliation():renderLoanSummary();
    return shell('almacen-prestamos',loanSourceCard()+'<section class="alm-card alm-inventory-nav"><nav class="alm-subtabs">'+tabs+'</nav></section>'+
      '<section class="alm-loan-company-row">'+loanCompanyOptions()+'</section>'+
      (l.message?'<div class="alm-loan-success" role="status">'+escapeHtml(l.message)+(l.lastVoucher&&loanCan('vales')?loanButton('ultimo-vale','Descargar último vale'):'')+'</div>':'')+
      (l.error?'<div role="alert">'+errorBlock(l.error)+'</div>':'')+
      '<div class="alm-loan-actions">'+loanButton('actualizar','Actualizar',null,l.busy)+'</div>'+renderLoanEditor()+content);
  }
  function paintLoans(view,l){
    if(loanCurrent(view,l,l.seq)){view.innerHTML=renderLoans();bindLoans(view);}
  }
  function loanDetailQuery(l){return {company:l.company,responsible:l.responsible,age:l.age,q:l.query,folio:l.folio,sitio:l.sitio,
    fechaDesde:l.fechaDesde,fechaHasta:l.fechaHasta,status:l.status,page:l.page,conOv:l.view==='ov'&&l.ovOnly?'1':undefined};}
  async function loadLoans(view,{refreshContext=false}={}){
    const scope=loanScope();
    if(state.loans.scope!==scope){state.loans=newLoanState();state.loans.scope=scope;}
    const l=state.loans,seq=++l.seq;
    view.innerHTML=shell('almacen-prestamos',loading('Consultando préstamos...'));
    try{
      if(!l.context||refreshContext){
        const [context,catalogs]=await Promise.all([loanGet('/contexto'),loanGet('/catalogos')]);
        if(!loanCurrent(view,l,seq))return;
        l.context=context;l.catalogs=catalogs;state.source=context.source||null;
        if(l.view==='salidas'&&!loanCan('crear'))l.view='resumen';
        if(l.company!=='todas'&&!loanCompanies().includes(l.company))l.company='todas';
      }
      if(l.view==='resumen'){
        const [summary,metrics,pending]=await Promise.all([loanGet('/resumen',{company:l.company}),loanGet('/kpis',{company:l.company}),
          loanCan('corregir')?loanGet('/pendientes-empresa'):Promise.resolve({rows:[]})]);
        if(!loanCurrent(view,l,seq))return;Object.assign(l,{summary,metrics,pendingCompanies:pending});
      }else if(l.view==='detalle'||l.view==='ov'){
        const data=await loanGet('',loanDetailQuery(l));if(!loanCurrent(view,l,seq))return;l.detail=data;
      }else if(l.view==='salidas'){
        const d=l.salida,w=loanWarehouse(d.warehouse);
        const stock=w?await loanGet('/inventario',{idSubsidiariaNs:w.idSubsidiariaNs,idUbicacionNs:w.idUbicacionNs,q:d.q,page:d.page}):{rows:[],pagination:{page:1,pages:1,total:0}};
        if(!loanCurrent(view,l,seq))return;
        if(w&&stock.source?.loteImportacion!==l.context.source?.loteImportacion){
          l.context.corteVigente=false;l.error='Cambió el corte de inventario. Actualiza el contexto y revisa la captura antes de registrar.';
        }
        l.stock=stock;
      }else if(l.view==='entradas'){
        const [returns,candidates]=await Promise.all([loanGet('/devoluciones',{company:l.company,folio:l.returnFolio,loanId:l.returnLoanId,status:l.returnStatus,page:l.returnPage}),
          loanCan('devolver')?loanGet('',{company:l.company,status:'ACTIVOS',q:l.entrada.q,page:l.entrada.page}):Promise.resolve({rows:[]})]);
        if(!loanCurrent(view,l,seq))return;Object.assign(l,{returns,candidates});
      }else if(l.view==='conciliacion'){
        const data=await loanGet('/conciliacion',{company:l.company,folio:l.folio,page:l.page});if(!loanCurrent(view,l,seq))return;l.reconciliation=data;
      }
      paintLoans(view,l);
    }catch(error){if(loanCurrent(view,l,seq)){l.error=error.message||'Consulta no disponible.';view.innerHTML=shell('almacen-prestamos',errorBlock(l.error)+loanButton('actualizar','Reintentar'));bindLoans(view);}}
  }
  function loanClearFilters(l){
    Object.assign(l,{responsible:'todos',age:'todas',query:'',folio:'',sitio:'',fechaDesde:'',fechaHasta:'',status:'ACTIVOS',page:1});
  }
  function loanFormValues(form){return Object.fromEntries(new FormData(form));}
  function loanBuildOutgoing(l){
    const d=l.salida,w=loanWarehouse(d.warehouse);
    if(!loanCan('crear')||!w||!l.context?.corteVigente||!d.items.length||d.items.length>100)throw new Error('Selecciona almacén, corte vigente y material.');
    if(d.lote!==l.context.source?.loteImportacion)throw new Error('El corte cambió. Revisa la captura y selecciona nuevamente el material.');
    const body={solicitudId:d.solicitudId||loanUuid(),loteInventario:d.lote,idSubsidiariaNs:String(w.idSubsidiariaNs),idUbicacionNs:String(w.idUbicacionNs),
      responsable:loanRequired(d.responsable,255,'Responsable'),sitio:loanRequired(d.sitio,500,'Sitio'),
      items:d.items.map(x=>{const cantidad=loanQty(x.cantidad);if(loanDecimal(cantidad)>loanDecimal(x.disponible,false))throw new Error('Cantidad superior a la existencia consultada de '+x.articulo+'.');return {idArticuloNs:loanId(x.idArticuloNs),cantidad};})};
    if(d.idUsuarioResponsable)body.idUsuarioResponsable=loanId(d.idUsuarioResponsable);
    d.solicitudId=body.solicitudId;return body;
  }
  function loanBuildIncoming(l){
    const d=l.entrada;
    if(!loanCan('devolver')||!d.items.length||d.items.length>100)throw new Error('Selecciona material por devolver.');
    if(new Set(d.items.map(x=>x.sub)).size!==1)throw new Error('Un folio de devolución debe corresponder a una sola subsidiaria.');
    const totals=new Map();
    const body={solicitudId:d.solicitudId||loanUuid(),personalDevuelve:loanRequired(d.personalDevuelve,255,'Personal que devuelve'),
      sitioOrigen:loanRequired(d.sitioOrigen,500,'Sitio de origen'),items:d.items.map(x=>{
        const id=loanId(x.idPrestamo),cantidad=loanQty(x.cantidad),sum=(totals.get(id)||0n)+loanDecimal(cantidad);
        if(sum>loanDecimal(x.saldo,false))throw new Error('La cantidad supera el saldo consultado de '+x.articulo+'.');
        totals.set(id,sum);
        const item={idPrestamo:id,cantidad,condicion:x.condicion,observaciones:String(x.observaciones||'').trim()?loanRequired(x.observaciones,4000,'Observaciones'):null};
        if(x.condicion==='DAÑADO'){
          if(!loanReceiverOptions(x.sub,'Obsoletos').some(w=>String(w.value)===String(x.idUbicacionReceptoraNs)))throw new Error('Selecciona un almacén de Obsoletos de la empresa.');
          item.idUbicacionReceptoraNs=String(x.idUbicacionReceptoraNs);
        }return item;
      })};
    d.solicitudId=body.solicitudId;return body;
  }
  function loanAddReturn(row,condition){
    const l=state.loans,d=l.entrada,id=loanId(row.id),sub=loanSub(row);
    if(!loanCan('devolver')||!loanCanReturn(row)||d.pending||l.busy)throw new Error('No es posible agregar esta devolución.');
    if(d.items.some(x=>x.sub!==sub))throw new Error('Termina primero la devolución de la otra subsidiaria.');
    if(d.items.some(x=>x.idPrestamo===id&&x.condicion===condition))throw new Error('La línea con esa condición ya está agregada.');
    if(d.items.length>=100)throw new Error('Máximo 100 líneas por folio.');
    d.items.push({idPrestamo:id,sub,folio:row.folio,articulo:row.articulo,almacenOrigen:row.almacenOrigen,
      saldo:String(row.saldoPendienteExacto??row.saldoPendiente),condicion:condition,cantidad:'',idUbicacionReceptoraNs:'',observaciones:''});
  }
  function loanAssertOnline(){if(window.navigator?.onLine===false)throw new Error('Conéctate a Internet antes de registrar. No se guardan operaciones offline.');}
  async function loanSubmitDraft(view,l,kind,retry=false){
    const d=kind==='salidas'?l.salida:l.entrada,action=kind==='salidas'?'crear':'devolver';
    if(l.busy||!loanCan(action))return;
    loanAssertOnline();
    const payload=retry?d.pending:kind==='salidas'?loanBuildOutgoing(l):loanBuildIncoming(l);
    if(!payload)throw new Error('No hay una solicitud pendiente.');
    d.pending=payload;l.busy=true;l.error='';l.message='';paintLoans(view,l);
    try{
      const out=await sendJson(LOAN_API+(kind==='salidas'?'':'/devoluciones'),'POST',payload);
      if(!out?.ok||!out.folio)throw new Error('Respuesta sin folio confirmado. Reintenta la misma solicitud.');
      if(state.loans!==l||l.scope!==loanScope())return;
      if(kind==='salidas')l.salida=newLoanDraft(kind);else l.entrada=newLoanDraft(kind);
      l.message=(kind==='salidas'?'Préstamo registrado: ':'Devolución registrada: ')+out.folio+(out.repetido?' (solicitud recuperada)':'');
      l.lastVoucher={tipo:kind==='salidas'?'ENTREGA':'DEVOLUCION',folio:out.folio};
      l.busy=false;await loadLoans(view,{refreshContext:true});
    }catch(error){if(state.loans===l){l.error=error.message||'No se confirmó la operación.';l.busy=false;paintLoans(view,l);}}
    finally{l.busy=false;}
  }
  async function loanDownload(tipo,folio){
    if(!loanCan('vales'))throw new Error('No tienes permiso para descargar vales.');
    const path=LOAN_API+'/vales/'+encodeURIComponent(tipo)+'/'+encodeURIComponent(folio)+'?formato=html';
    const response=await fetch(apiBase()+path,{method:'GET',credentials:'include',headers:{...window.ManttoAuth?.authHeaders?.(),Accept:'text/html'},cache:'no-store'});
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.message||'No se pudo descargar el vale.');}
    if(!String(response.headers.get('Content-Type')||'').toLowerCase().includes('text/html'))throw new Error('El servidor no devolvió un vale HTML.');
    const blob=await response.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=String(folio).replace(/[^A-Z0-9_-]/gi,'_')+'.html';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function loanOpenEditor(view,l,kind,row){
    const editor={kind,row,values:{},loading:false,error:'',data:null};l.editor=editor;l.error='';
    if(kind==='historial'||kind==='movimientos'){
      editor.loading=true;paintLoans(view,l);
      try{
        editor.data=await loanGet('/'+encodeURIComponent(loanId(kind==='historial'?(row.idPrestamo??row.id):row.idPrestamo))+
          (kind==='historial'?'/historial':'/movimientos-conciliacion'));
      }catch(error){editor.error=error.message;}finally{editor.loading=false;}
    }
    if(l.editor===editor){paintLoans(view,l);view.querySelector('#alm-loan-editor')?.scrollIntoView?.({behavior:'smooth',block:'start'});}
  }
  async function loanSaveEditor(view,l,form){
    if(l.busy||!l.editor)return;loanAssertOnline();
    const e=l.editor,row=e.row,v=loanFormValues(form),kind=e.kind;
    e.values=v;
    const motive=loanRequired(v.motivo,1000,'Motivo / evidencia');
    let path,method='PATCH',body,permission;
    const id=loanId(kind==='movimientos'?row.idPrestamo:row.id);
    if(kind==='responsable'){
      permission='corregir';path='/'+id+'/responsable';body={responsable:loanRequired(v.responsable,255,'Responsable'),idUsuarioResponsable:v.idUsuarioResponsable?loanId(v.idUsuarioResponsable):null,motivo:motive};
    }else if(kind==='origen'){
      permission='corregir';path='/'+id+'/origen-historico';body={idUbicacionNs:loanRequired(v.idUbicacionNs,50,'Almacén'),motivo:motive};
    }else if(kind==='vincular-ov'){
      permission='ov';path='/'+id+'/ov';method='POST';body={referenciaOv:loanRequired(v.referenciaOv,100,'Referencia OV'),cantidad:loanQty(v.cantidad),motivo:motive};
    }else if(kind==='cancelar'){
      permission='cancelar';path='/'+id+'/cancelar';method='POST';body={motivo:motive};
      if(!window.confirm('¿Cancelar todo el folio '+row.folio+'?'))return;
    }else if(kind==='corregir-entrada'){
      permission='corregir';path='/devoluciones/'+id;body={cantidad:loanQty(v.cantidad),condicion:v.condicion,estatus:v.estatus,observaciones:v.observaciones||null,motivo:motive};
      if(v.condicion==='DAÑADO'&&v.estatus==='VALIDADA')body.idUbicacionReceptoraNs=loanRequired(v.idUbicacionReceptoraNs,50,'Obsoletos');
      if(v.estatus!=='VALIDADA'&&!window.confirm('¿Aplicar '+v.estatus+' a esta devolución?'))return;
    }else if(kind==='movimientos'){
      permission='conciliar';path='/'+id+'/conciliar';method='POST';
      const movement=(e.data?.rows||[]).find(m=>String(m.idMovimiento)===v.idMovimiento&&m.clasificacion==='REFERENCIA_PRESTAMO'&&!Number(m.aplicado));
      if(!movement||!l.context?.corteVigente||!e.data?.source?.loteImportacion)throw new Error('No hay movimiento verificable.');
      body={idMovimiento:loanId(movement.idMovimiento),loteInventario:e.data.source.loteImportacion,motivo:motive};
    }else return;
    if(!loanCan(permission))throw new Error('No tienes permiso para esta operación.');
    l.busy=true;l.error='';paintLoans(view,l);
    try{
      const out=await sendJson(LOAN_API+path,method,body);if(!out?.ok)throw new Error('No se confirmó la operación.');
      if(state.loans!==l||l.scope!==loanScope())return;
      l.editor=null;l.message='Operación registrada correctamente.';l.busy=false;await loadLoans(view,{refreshContext:true});
    }catch(error){l.error=error.message;l.busy=false;paintLoans(view,l);}finally{l.busy=false;}
  }
  async function loanAction(view,l,button){
    const action=button.dataset.almLoanAction,i=Number(button.dataset.index),row=l.detail?.rows?.[i];
    if(l.busy)return;
    l.error='';l.message='';
    if(action==='actualizar')return loadLoans(view,{refreshContext:true});
    if(action==='limpiar-filtros'){loanClearFilters(l);return loadLoans(view);}
    if(action==='responsable-detalle'){loanClearFilters(l);l.responsible=l.summary?.rows?.[i]?.responsable||'todos';l.view='detalle';return loadLoans(view);}
    if(action==='agregar-salida'){
      const d=l.salida,x=l.stock?.rows?.[i],w=loanWarehouse(d.warehouse);
      if(!loanCan('crear')||!x||x.bloqueado||d.pending||!w||!l.context?.corteVigente||l.stock?.source?.loteImportacion!==l.context?.source?.loteImportacion)throw new Error('Artículo o corte no disponible.');
      const id=loanId(x.idArticuloNs);
      if(d.items.length>=100||d.items.some(a=>a.idArticuloNs===id))throw new Error('Artículo duplicado o máximo de líneas alcanzado.');
      const lot=l.stock.source.loteImportacion;if(d.lote&&d.lote!==lot)throw new Error('Cambió el corte. Limpia la captura y selecciona el material nuevamente.');
      d.lote=lot;d.items.push({...x,idArticuloNs:id,cantidad:''});return paintLoans(view,l);
    }
    if(action==='quitar-salida'||action==='quitar-entrada'){
      const d=action==='quitar-salida'?l.salida:l.entrada;if(!d.pending&&Number.isInteger(i)&&i>=0&&i<d.items.length)d.items.splice(i,1);
      if(!d.items.length&&action==='quitar-salida')d.lote=null;return paintLoans(view,l);
    }
    if(action==='limpiar-salida'||action==='limpiar-entrada'){
      const kind=action==='limpiar-salida'?'salida':'entrada',d=l[kind];
      if(d.pending||d.solicitudId){if(!window.confirm('Comprueba que no se haya registrado un folio antes de iniciar una solicitud distinta. ¿Limpiar captura?'))return;}
      else if(d.items.length&&!window.confirm('¿Descartar el material seleccionado?'))return;
      l[kind]=newLoanDraft(kind==='salida'?'salidas':'entradas');return loadLoans(view);
    }
    if(action==='editar-salida'||action==='editar-entrada'){
      const d=action==='editar-salida'?l.salida:l.entrada;
      if(window.confirm('Se conservará el identificador original para impedir duplicados. ¿Editar la solicitud?'))d.pending=null;
      return paintLoans(view,l);
    }
    if(action==='registrar-salida'||action==='reintentar-salida')return loanSubmitDraft(view,l,'salidas',action==='reintentar-salida');
    if(action==='registrar-entrada'||action==='reintentar-entrada')return loanSubmitDraft(view,l,'entradas',action==='reintentar-entrada');
    if(action==='agregar-funcional'||action==='agregar-danado'){loanAddReturn(l.candidates?.rows?.[i],action==='agregar-danado'?'DAÑADO':'FUNCIONAL');return paintLoans(view,l);}
    if(action==='devolver-desde-detalle'){loanAddReturn(row,'FUNCIONAL');l.view='entradas';return loadLoans(view);}
    if(action==='vale-entrega')return loanDownload('ENTREGA',row.folio);
    if(action==='vale-entrada')return loanDownload('DEVOLUCION',l.returns.rows[i].folio);
    if(action==='ultimo-vale'&&l.lastVoucher)return loanDownload(l.lastVoucher.tipo,l.lastVoucher.folio);
    if(action==='cerrar-editor'){l.editor=null;return paintLoans(view,l);}
    if(action==='movimientos')return loanOpenEditor(view,l,action,l.reconciliation.rows[i]);
    if(action==='corregir-entrada'||action==='historial-entrada')return loanOpenEditor(view,l,action==='historial-entrada'?'historial':action,l.returns.rows[i]);
    if(['historial','responsable','origen','vincular-ov','cancelar'].includes(action)&&row)return loanOpenEditor(view,l,action,row);
    if(action==='asignar-empresa'){
      if(!loanCan('corregir'))throw new Error('Permiso de corrección requerido.');
      const pending=l.pendingCompanies.rows[i],empresa=button.closest('tr')?.querySelector('select[name=empresa]')?.value;
      if(!empresa||!pending)return;
      if(!window.confirm('¿Asignar '+empresa+' a los registros pendientes de '+pending.responsable+'?'))return;
      loanAssertOnline();l.busy=true;button.disabled=true;
      try{await sendJson(LOAN_API+'/pendientes-empresa','PATCH',{responsable:pending.responsable,empresa});l.message='Empresa asignada.';}
      finally{l.busy=false;}return loadLoans(view,{refreshContext:true});
    }
  }
  function bindLoans(view){
    const l=state.loans,run=fn=>Promise.resolve().then(fn).catch(error=>{if(state.loans===l){l.error=error.message||'Operación no disponible.';l.busy=false;paintLoans(view,l);}});
    view.querySelectorAll('[data-alm-loan-company]').forEach(b=>b.addEventListener('click',()=>{if(l.busy)return;l.company=b.dataset.almLoanCompany;l.page=1;l.returnPage=1;l.entrada.page=1;l.editor=null;loadLoans(view);}));
    view.querySelectorAll('[data-alm-loan-view]').forEach(b=>b.addEventListener('click',()=>{if(l.busy)return;l.view=b.dataset.almLoanView;l.editor=null;l.page=1;l.error='';l.message='';loadLoans(view);}));
    view.querySelectorAll('[data-alm-loan-action]').forEach(b=>b.addEventListener('click',()=>run(()=>loanAction(view,l,b))));
    const bindForm=(selector,fn)=>{const f=view.querySelector(selector);if(f)f.addEventListener('submit',event=>{event.preventDefault();if(!l.busy)run(()=>fn(f));});};
    bindForm('[data-alm-loan-filter]',form=>{const v=loanFormValues(form);if(v.fechaDesde&&v.fechaHasta&&v.fechaDesde>v.fechaHasta)throw new Error('El rango de fechas no es válido.');
      Object.assign(l,{status:v.status,responsible:v.responsible,age:v.age,query:v.q,folio:v.folio,sitio:v.sitio,fechaDesde:v.fechaDesde,fechaHasta:v.fechaHasta,page:1});if(l.view==='ov')l.ovOnly=v.ovOnly==='1';return loadLoans(view);});
    bindForm('[data-alm-loan-return-filter]',form=>{const v=loanFormValues(form);Object.assign(l,{returnFolio:v.folio,returnLoanId:v.loanId,returnStatus:v.status,returnPage:1});return loadLoans(view);});
    bindForm('[data-alm-loan-recon-filter]',form=>{l.folio=loanFormValues(form).folio;l.page=1;return loadLoans(view);});
    bindForm('[data-alm-loan-search="salidas"]',form=>{if(l.salida.pending)return;l.salida.q=loanFormValues(form).q;l.salida.page=1;return loadLoans(view);});
    bindForm('[data-alm-loan-search="entradas"]',form=>{if(l.entrada.pending)return;l.entrada.q=loanFormValues(form).q;l.entrada.page=1;return loadLoans(view);});
    bindForm('[data-alm-loan-editor]',form=>loanSaveEditor(view,l,form));
    const editor=view.querySelector('[data-alm-loan-editor]');
    if(editor)editor.addEventListener('change',event=>{
      if(event.target.name==='idUsuarioResponsable'&&l.editor?.kind==='responsable'){
        const user=(l.context.users||[]).find(u=>String(u.idUsuario)===event.target.value);
        if(user)editor.querySelector('[name=responsable]').value=user.nombre;
      }
    });
    for(const [kind,d] of [['salidas',l.salida],['entradas',l.entrada]]){
      const root=view.querySelector('[data-alm-loan-draft="'+kind+'"]');if(!root)continue;
      for(const name of kind==='salidas'?['responsable','sitio']:['personalDevuelve','sitioOrigen']){
        const input=root.querySelector('[name="'+name+'"]');input?.addEventListener('input',()=>{d[name]=input.value;});
      }
      if(kind==='salidas'){
        const warehouse=root.querySelector('[name=warehouse]');warehouse?.addEventListener('change',()=>{
          if(d.pending||l.busy)return;
          if(d.items.length&&!window.confirm('Cambiar almacén elimina la selección actual. ¿Continuar?')){warehouse.value=d.warehouse;return;}
          Object.assign(d,{warehouse:warehouse.value,items:[],lote:null,idUsuarioResponsable:'',q:'',page:1});loadLoans(view);
        });
        const user=root.querySelector('[name=idUsuarioResponsable]');user?.addEventListener('change',()=>{
          d.idUsuarioResponsable=user.value;const match=(l.context.users||[]).find(u=>String(u.idUsuario)===user.value);
          if(match)d.responsable=match.nombre;paintLoans(view,l);
        });
      }
      root.querySelectorAll('[data-alm-loan-cart] tbody tr').forEach((tr,index)=>{
        const item=d.items[index];if(!item)return;
        tr.querySelectorAll('input[name],select[name]').forEach(input=>input.addEventListener(input.tagName==='SELECT'?'change':'input',()=>{if(!d.pending)item[input.name]=input.value;}));
      });
    }
    bindOperationalPager(view,'loans',dir=>{l.page=Math.max(1,l.page+dir);return loadLoans(view);});
    bindOperationalPager(view,'loan-stock',dir=>{if(l.salida.pending)return;l.salida.page=Math.max(1,l.salida.page+dir);return loadLoans(view);});
    bindOperationalPager(view,'loan-candidates',dir=>{if(l.entrada.pending)return;l.entrada.page=Math.max(1,l.entrada.page+dir);return loadLoans(view);});
    bindOperationalPager(view,'loan-returns',dir=>{l.returnPage=Math.max(1,l.returnPage+dir);return loadLoans(view);});
    bindOperationalPager(view,'loan-recon',dir=>{l.page=Math.max(1,l.page+dir);return loadLoans(view);});
  }

  function renderGuards(){
    const catalogs=state.guards.catalogs||{}; const data=state.guards.data||{kpis:{},rows:[],pagination:{page:1,pages:1,total:0}};
    if(!state.source)return shell('almacen-resguardos',empty('No existe un cierre disponible de Almacén.'));
    if(!catalogs.available)return shell('almacen-resguardos',operationalDatasetCard('RESGUARDO','Fuente para Resguardos')+empty('No se detectó una hoja o conjunto compatible de Resguardos. No se fabrican resguardos a partir del inventario.'));
    const companyOptions='<option value="todas">Todas las subsidiarias</option>'+(catalogs.companies||[]).map(function(value){return '<option value="'+escapeHtml(value)+'"'+(state.guards.subsidiary===value?' selected':'')+'>'+escapeHtml(value)+'</option>';}).join('');
    const deptOptions='<option value="todos">Todos los departamentos</option>'+(catalogs.departments||[]).map(function(value){return '<option value="'+escapeHtml(value)+'"'+(state.guards.department===value?' selected':'')+'>'+escapeHtml(value)+'</option>';}).join('');
    const rows=(data.rows||[]).map(function(row){return '<tr><td>'+dateText(row.fecha)+'</td><td>'+escapeHtml(row.folio||'—')+'</td><td>'+escapeHtml(row.subsidiaria||'—')+'</td><td>'+escapeHtml(row.departamento||'—')+'</td><td>'+escapeHtml(row.ag||'—')+'</td><td>'+number(row.cantidad,2)+'</td><td>'+escapeHtml(row.unidad||'—')+'</td><td>'+escapeHtml(row.descripcion||'—')+'</td><td>'+escapeHtml(row.proyecto||'—')+'</td><td>'+escapeHtml(row.equipo||'—')+'</td><td>'+escapeHtml(row.entregadoPor||'—')+'</td><td>'+number(row.salida,2)+'</td><td>'+escapeHtml(row.folioSalida||'—')+'</td><td>'+dateText(row.fechaSalida)+'</td><td>'+escapeHtml(row.aCargoDe||'—')+'</td><td>'+number(row.totalPendiente,2)+'</td><td>'+escapeHtml(row.ubicacion||'—')+'</td><td>'+escapeHtml(row.conStock||'—')+'</td></tr>';});
    const k=data.kpis||{};
    return shell('almacen-resguardos',operationalDatasetCard('RESGUARDO','Fuente para Resguardos')+'<section class="alm-kpi-grid">'+kpi('Total resguardos','🔒',number(k.total,0),'Conjunto del cierre','purple')+kpi('Con salida registrada','✅',number(k.conSalida,0),'SALIDA distinta de 0','green')+kpi('Sin salida','⏳',number(k.sinSalida,0),'SALIDA vacía o 0','amber')+kpi('Filtrados','🔍',number(k.filtrados,0),'Filtros actuales','blue')+'</section><section class="alm-card alm-filter-card"><div class="alm-filter-row alm-filter-row-main"><label class="alm-field"><span>Buscar</span><input id="alm-guard-query" type="search" value="'+escapeHtml(state.guards.query)+'" placeholder="Descripción, proyecto, AG o folio..."></label><label class="alm-field"><span>Subsidiaria</span><select id="alm-guard-subsidiary">'+companyOptions+'</select></label><label class="alm-field"><span>Departamento</span><select id="alm-guard-department">'+deptOptions+'</select></label><label class="alm-field"><span>Salida</span><select id="alm-guard-exit"><option value="todos">Todos</option><option value="con"'+(state.guards.exitStatus==='con'?' selected':'')+'>Con salida registrada</option><option value="sin"'+(state.guards.exitStatus==='sin'?' selected':'')+'>Sin salida</option></select></label></div></section><section class="alm-card alm-table-card"><div class="alm-section-head"><div><h2>Resguardos</h2><p>Detalle proveniente del conjunto RESGUARDO del cierre seleccionado.</p></div>'+statusPill('30 por página','ok')+'</div>'+renderTable(['Fecha','Folio entrada','Subsidiaria','Depto.','AG','Cant.','Unidad','Descripción','Proyecto','No. equipo','Entregado por','Salida','Folio salida','Fecha salida','A cargo de','Total','Ubicación','Con stock'],rows,1980)+operationalPager('guards',data.pagination)+'</section>');
  }

  async function loadGuards(view){
    view.innerHTML=shell('almacen-resguardos',loading('Consultando resguardos...'));
    try{
      state.guards.catalogs=await get('/api/almacen/resguardos/catalogos',{force:true}); state.source=state.guards.catalogs.source||state.source;
      if(!state.guards.catalogs.available){view.innerHTML=renderGuards();return;}
      state.guards.data=await get('/api/almacen/resguardos'+qs({q:state.guards.query,company:state.guards.subsidiary,department:state.guards.department,exitStatus:state.guards.exitStatus,page:state.guards.page}),{force:true});
      view.innerHTML=renderGuards(); bindGuards(view);
    }catch(error){view.innerHTML=shell('almacen-resguardos',errorBlock(error.message));}
  }

  function bindGuards(view){
    const q=view.querySelector('#alm-guard-query');if(q)q.addEventListener('input',debounce(function(){state.guards.query=q.value;state.guards.page=1;loadGuards(view);},350));
    const company=view.querySelector('#alm-guard-subsidiary');if(company)company.addEventListener('change',function(){state.guards.subsidiary=company.value;state.guards.page=1;loadGuards(view);});
    const dept=view.querySelector('#alm-guard-department');if(dept)dept.addEventListener('change',function(){state.guards.department=dept.value;state.guards.page=1;loadGuards(view);});
    const exit=view.querySelector('#alm-guard-exit');if(exit)exit.addEventListener('change',function(){state.guards.exitStatus=exit.value;state.guards.page=1;loadGuards(view);});
    bindOperationalPager(view,'guards',function(dir){state.guards.page=Math.max(1,state.guards.page+dir);return loadGuards(view);});
  }

  function bindOperationalPager(view,scope,handler){
    view.querySelectorAll('[data-alm-op-page][data-alm-op-scope="'+scope+'"]').forEach(function(button){button.addEventListener('click',function(){if(button.disabled)return;const dir=button.dataset.almOpPage==='next'?1:-1;Promise.resolve(handler(dir)).catch(function(){});});});
  }


  // [Aster | 2026-08-30 | ALMACEN-AUDITORIA-AIVEN-V002]
  // F4 V002: auditoría operativa de solo lectura/contraste. Sin persistencia en navegador ni escrituras API.
  function auditModeCard(){
    return '<section class="alm-card alm-audit-mode"><div><strong>Auditoría persistente</strong><span>El esperado se copia del cierre seleccionado de almacen_fuente_excel. Conteos y observaciones se guardan en almacen_auditoria; nunca modifican el corte de NetSuite.</span></div>'+statusPill('Persistente','ok')+'</section>';
  }

  function auditMetrics(session){
    const items=(session&&session.items)||[];
    let completed=0, exact=0, expectedPieces=0, foundPieces=0, expectedValue=0, foundValue=0, valued=0;
    items.forEach(function(item){
      expectedPieces+=Number(item.expected||0);
      if(item.found===null||item.found===undefined||item.found==='')return;
      completed+=1;
      const found=Number(item.found||0), expected=Number(item.expected||0);
      foundPieces+=found;
      if(Math.abs(found-expected)<1e-9)exact+=1;
      if(item.expectedValue!==null&&item.expectedValue!==undefined&&item.unitValue!==null&&item.unitValue!==undefined){
        expectedValue+=Number(item.expectedValue||0); foundValue+=found*Number(item.unitValue||0); valued+=1;
      }
    });
    return {total:items.length,completed:completed,exact:exact,expectedPieces:expectedPieces,foundPieces:foundPieces,pieceDifference:foundPieces-expectedPieces,expectedValue:valued?expectedValue:null,foundValue:valued?foundValue:null,valueDifference:valued?(foundValue-expectedValue):null,valued:valued,matchPercent:items.length?(exact/items.length)*100:0};
  }

  function auditWarehouseCards(){
    const catalogs=state.audit.catalogs||{warehouses:[]};
    const q=String(state.audit.warehouseQuery||'').trim().toLowerCase();
    const company=state.audit.company;
    const rows=(catalogs.warehouses||[]).filter(function(row){
      if(company!=='todas'&&row.company!==company)return false;
      if(q&&!String(row.warehouse||'').toLowerCase().includes(q))return false;
      return true;
    });
    if(!rows.length)return empty('No hay almacenes con existencia positiva para los filtros actuales.');
    return '<div class="alm-audit-warehouse-grid">'+rows.map(function(row){
      const selected=state.audit.selectedCompany===row.company&&state.audit.selectedWarehouse===row.warehouse;
      return '<button type="button" class="alm-audit-warehouse'+(selected?' is-selected':'')+'" data-audit-company="'+escapeHtml(row.company)+'" data-audit-warehouse="'+escapeHtml(row.warehouse)+'"><div class="alm-audit-warehouse-head"><strong>'+escapeHtml(row.warehouse)+'</strong>'+statusPill(row.company,'ok')+'</div><span>'+escapeHtml(row.type||'—')+'</span><div class="alm-audit-warehouse-stats"><small><b>'+number(row.references,0)+'</b> referencias</small><small><b>'+number(row.pieces,2)+'</b> piezas</small><small><b>'+money(row.expectedValue)+'</b> valor</small></div></button>';
    }).join('')+'</div>';
  }

  function auditHistoryHtml(){
    const rows=state.audit.history||[];
    if(!rows.length)return '<section class="alm-card"><div class="alm-section-head"><div><h2>Auditorías del cierre</h2><p>Aún no hay auditorías persistidas para este cierre.</p></div></div></section>';
    return '<section class="alm-card"><div class="alm-section-head"><div><h2>Auditorías del cierre</h2><p>Conteos almacenados en almacen_auditoria.</p></div>'+statusPill(number(rows.length,0)+' registros','ok')+'</div><div class="alm-audit-history">'+rows.map(function(row){return '<div class="alm-audit-history-row"><div><strong>'+escapeHtml(row.folioAuditoria)+'</strong><small>'+escapeHtml(row.empresa||'—')+' · '+escapeHtml(row.almacen||'—')+'</small></div><div><strong>'+escapeHtml(row.estatus||'—')+'</strong><small>'+humanDateText(row.fechaInicio)+'</small></div><div><strong>'+number(row.capturadas,0)+' / '+number(row.referencias,0)+'</strong><small>capturadas</small></div><div><strong>'+(Number(row.diferencia||0)>0?'+':'')+number(row.diferencia,2)+'</strong><small>diferencia</small></div><div><strong>'+money(row.valorDiferencia)+'</strong><small>impacto</small></div><button type="button" data-audit-open="'+escapeHtml(row.folioAuditoria)+'">Abrir</button></div>';}).join('')+'</div></section>';
  }
  function renderAuditSelect(){
    const catalogs=state.audit.catalogs||{warehouses:[]};
    const history=auditHistoryHtml();
    if(!catalogs.source)return shell('almacen-auditoria',sourceCard()+auditModeCard()+history+empty('No existe un cierre de inventario disponible para auditar.'));
    if(!catalogs.available)return shell('almacen-auditoria',sourceCard()+auditModeCard()+history+empty('El cierre seleccionado no contiene almacenes con existencia positiva para auditar.'));
    const companies=['todas'].concat(Array.from(new Set((catalogs.warehouses||[]).map(function(row){return row.company;}))).sort());
    const companyOptions=companies.map(function(value){return '<option value="'+escapeHtml(value)+'"'+(state.audit.company===value?' selected':'')+'>'+(value==='todas'?'Todas las empresas':escapeHtml(value))+'</option>';}).join('');
    const canGenerate=Boolean(state.audit.selectedCompany&&state.audit.selectedWarehouse);
    return shell('almacen-auditoria',sourceCard()+auditModeCard()+history+'<section class="alm-card"><div class="alm-section-head"><div><h2>Nueva auditoría</h2><p>Selecciona un almacén del cierre consultado. Al iniciar, la muestra y sus valores esperados quedan fotografiados en almacen_auditoria.</p></div>'+statusPill('5% · 70/30','ok')+'</div><div class="alm-audit-method"><div><b>1</b><span><strong>Almacén</strong><small>Empresa + almacén con físico mayor a cero.</small></span></div><div><b>2</b><span><strong>Muestra</strong><small>5% de referencias; 70% por valor y 30% aleatorio.</small></span></div><div><b>3</b><span><strong>Persistencia</strong><small>Conteo y observaciones se guardan en la tabla de auditoría.</small></span></div></div></section><section class="alm-card alm-filter-card"><div class="alm-filter-row alm-filter-row-main"><label class="alm-field"><span>Empresa</span><select id="alm-audit-company">'+companyOptions+'</select></label><label class="alm-field alm-field-grow"><span>Buscar almacén</span><input id="alm-audit-warehouse-query" type="search" value="'+escapeHtml(state.audit.warehouseQuery)+'" placeholder="Nombre de almacén..."></label></div></section><section class="alm-card"><div class="alm-section-head"><div><h2>Almacenes disponibles</h2><p>Fuente: INVENTARIO del cierre seleccionado.</p></div></div>'+auditWarehouseCards()+'<div class="alm-audit-generate"><div>'+(canGenerate?'<strong>'+escapeHtml(state.audit.selectedWarehouse)+'</strong><small>'+escapeHtml(state.audit.selectedCompany)+'</small>':'<strong>Sin selección</strong><small>Selecciona un almacén para continuar.</small>')+'</div><button id="alm-audit-generate" type="button"'+(canGenerate?'':' disabled')+'>Iniciar auditoría</button></div></section>');
  }

  function auditFoundValue(item){ return item.found===null||item.found===undefined||item.unitValue===null||item.unitValue===undefined?null:Number(item.found)*Number(item.unitValue); }
  function renderAuditCapture(){
    const session=state.audit.session;
    if(!session)return renderAuditSelect();
    const metrics=auditMetrics(session);
    const locked=String(session.status||'').toUpperCase()==='CERRADA';
    const rows=(session.items||[]).map(function(item,index){
      const has=item.found!==null&&item.found!==undefined&&item.found!=='';
      const found=has?Number(item.found):null;
      const diff=has?found-Number(item.expected||0):null;
      const tone=!has?'pending':Math.abs(diff)<1e-9?'ok':'diff';
      return '<article class="alm-audit-item is-'+tone+'"><div class="alm-audit-item-main"><span class="alm-audit-index">'+String(index+1).padStart(2,'0')+'</span><div><strong>'+escapeHtml(item.article||item.code||'Sin descripción')+'</strong><small>'+escapeHtml(item.code||'Sin código')+(item.category?' · '+escapeHtml(item.category):'')+'</small></div></div><div class="alm-audit-expected"><span>Esperado</span><strong>'+number(item.expected,2)+'</strong><small>'+money(item.expectedValue)+'</small></div><div class="alm-audit-capture"><label><span>Encontrado</span><input type="number" min="0" step="any" data-audit-found="'+index+'" value="'+(has?escapeHtml(item.found):'')+'" placeholder="0"'+(locked?' disabled':'')+'></label><button type="button" data-audit-ok="'+index+'"'+(locked?' disabled':'')+'>✓ Correcto</button><label><span>Observaciones</span><textarea class="alm-audit-observations" data-audit-observations="'+index+'"'+(locked?' disabled':'')+'>'+escapeHtml(item.observaciones||'')+'</textarea></label><small class="alm-audit-save-state">'+(state.audit.saving?'Guardando...':'Guardado en Aiven')+'</small></div><div class="alm-audit-difference"><span>Diferencia</span><strong>'+(diff===null?'—':(diff>0?'+':'')+number(diff,2))+'</strong><small>'+(has&&item.unitValue!==null&&item.unitValue!==undefined?money(auditFoundValue(item)-Number(item.expectedValue||0)):'Valor —')+'</small></div></article>';
    }).join('');
    const allDone=metrics.completed===metrics.total&&metrics.total>0;
    return shell('almacen-auditoria',sourceCard()+auditModeCard()+'<section class="alm-card alm-audit-session-head"><button type="button" class="alm-link-button" id="alm-audit-cancel">← Guardar y salir</button><div><h2>Auditoría '+escapeHtml(session.folioAuditoria||session.sessionId||'')+' · '+escapeHtml(session.warehouse)+'</h2><p>'+escapeHtml(session.company)+' · '+number(session.sampleSize,0)+' referencias · Corte '+dateText(session.fechaCorte)+'</p></div>'+statusPill(locked?'Cerrada':number(metrics.completed,0)+' / '+number(metrics.total,0),locked?'ok':'warn')+'</section><section class="alm-kpi-grid">'+kpi('Capturados','🧾',number(metrics.completed,0)+' / '+number(metrics.total,0),'Conteos persistidos','blue')+kpi('Coincidencias','✅',number(metrics.exact,0),'Misma cantidad esperada','green')+kpi('Esperado','📦',number(metrics.expectedPieces,2)+' pz','Fotografía del cierre','purple')+kpi('Diferencia','±',(metrics.pieceDifference>0?'+':'')+number(metrics.pieceDifference,2)+' pz','Capturas actuales','amber')+'</section>'+ (state.audit.saveError?'<section class="alm-card alm-error-block"><strong>Error al guardar</strong><small>'+escapeHtml(state.audit.saveError)+'</small></section>':'') +'<section class="alm-audit-capture-list">'+rows+'</section><section class="alm-card alm-audit-footer"><div><strong>'+ (locked?'Auditoría cerrada':allDone?'Conteo completo':'Faltan '+number(metrics.total-metrics.completed,0)+' artículos') +'</strong><small>'+ (locked?'El histórico queda protegido contra cambios normales.':allDone?'Ya puedes cerrar la auditoría.':'Cada cambio se guarda en almacen_auditoria.') +'</small></div>'+(locked?'':'<button id="alm-audit-finish" type="button"'+(allDone?'':' disabled')+'>Cerrar auditoría</button>')+'</section>');
  }
  async function finalizeAudit(view){
    if(!state.audit.session)return;
    const metrics=auditMetrics(state.audit.session);
    if(metrics.completed!==metrics.total){alert('Completa todos los artículos antes de cerrar la auditoría.');return;}
    try{
      state.audit.saving=true;state.audit.saveError='';view.innerHTML=renderAuditCapture();bindAudit(view);
      const data=await sendJson('/api/almacen/auditoria/'+encodeURIComponent(state.audit.session.folioAuditoria)+'/cerrar','POST',{});
      const session=auditFromApi(data.audit);
      session.finishedAt=data.audit.fechaCierre;
      state.audit.session=session;
      state.audit.result={session:session,metrics:auditMetrics(session),finishedAt:data.audit.fechaCierre};
      state.audit.view='result';state.audit.saving=false;
      if(window.ManttoHttp&&window.ManttoHttp.invalidate)window.ManttoHttp.invalidate('/api/almacen/auditoria');
      document.dispatchEvent(new CustomEvent('mantto:data-mutated',{detail:{path:'/api/almacen/auditoria/'+session.folioAuditoria+'/cerrar',method:'POST',source:'almacen-auditoria'}}));
      view.innerHTML=renderAuditResult();bindAudit(view);
    }catch(error){state.audit.saving=false;state.audit.saveError=error.message;view.innerHTML=renderAuditCapture();bindAudit(view);}
  }

  function renderAuditResult(){
    const result=state.audit.result;
    if(!result)return renderAuditCapture();
    const session=result.session, metrics=result.metrics;
    const rows=session.items.map(function(item){
      const found=Number(item.found||0), diff=found-Number(item.expected||0), exact=Math.abs(diff)<1e-9;
      const valueDiff=item.valueDifference!=null?Number(item.valueDifference):(item.unitValue==null?null:diff*Number(item.unitValue));
      return '<tr><td>'+escapeHtml(item.article||'—')+'</td><td>'+escapeHtml(item.code||'—')+'</td><td>'+number(item.expected,2)+'</td><td>'+number(found,2)+'</td><td class="'+(exact?'alm-text-ok':'alm-text-diff')+'">'+(diff>0?'+':'')+number(diff,2)+'</td><td>'+money(item.expectedValue)+'</td><td>'+money(valueDiff)+'</td><td>'+statusPill(exact?'Correcto':'Diferencia',exact?'ok':'warn')+'</td></tr>';
    });
    return shell('almacen-auditoria',sourceCard()+auditModeCard()+'<section class="alm-card alm-audit-result-head"><div><span class="alm-eyebrow">Auditoría cerrada</span><h2>'+escapeHtml(session.warehouse)+'</h2><p>'+escapeHtml(session.company)+' · Folio '+escapeHtml(session.folioAuditoria||session.sessionId||'')+' · '+humanDateText(session.finishedAt||result.finishedAt)+'</p></div><div class="alm-audit-result-actions"><button type="button" class="alm-link-button" id="alm-audit-new">Regresar</button><button type="button" id="alm-audit-print">Imprimir / Guardar PDF</button></div></section><section class="alm-kpi-grid">'+kpi('Renglones correctos','✅',number(metrics.exact,0)+' / '+number(metrics.total,0),number(metrics.matchPercent,1)+'% coincidencia','green')+kpi('Piezas esperadas','📦',number(metrics.expectedPieces,2),'Fotografía del cierre','blue')+kpi('Piezas encontradas','🔎',number(metrics.foundPieces,2),(metrics.pieceDifference>0?'+':'')+number(metrics.pieceDifference,2)+' diferencia','amber')+kpi('Impacto valor','💰',money(metrics.valueDifference),metrics.valued+' artículos con valor comparable','purple')+'</section><section class="alm-card alm-table-card"><div class="alm-section-head"><div><h2>Detalle del contraste</h2><p>Resultado persistido en almacen_auditoria. El corte de NetSuite original permanece sin cambios.</p></div>'+statusPill('Persistido','ok')+'</div>'+renderTable(['Artículo','Código','Esperado','Encontrado','Diferencia','Valor esperado','Dif. valor','Estado'],rows,980)+'</section>');
  }

  function renderAudit(){
    if(state.audit.view==='capture')return renderAuditCapture();
    if(state.audit.view==='result')return renderAuditResult();
    return renderAuditSelect();
  }
  async function loadAudit(view){
    view.innerHTML=shell('almacen-auditoria',loading('Consultando cierre y auditorías...'));
    try{
      if(state.audit.view==='select'||!state.audit.catalogs){
        const responses=await Promise.all([
          get('/api/almacen/auditoria/catalogos',{force:true}),
          get('/api/almacen/auditoria/historico',{force:true})
        ]);
        state.audit.catalogs=responses[0];
        state.audit.history=responses[1].rows||[];
        state.source=state.audit.catalogs.source||state.source;
      }
      view.innerHTML=renderAudit(); bindAudit(view);
    }catch(error){view.innerHTML=shell('almacen-auditoria',errorBlock(error.message));}
  }
  async function generateAuditSample(view){
    if(!state.audit.selectedCompany||!state.audit.selectedWarehouse)return;
    const lot=selectedSourceLot()||(state.source&&state.source.loteImportacion)||'';
    if(!lot){view.innerHTML=shell('almacen-auditoria',errorBlock('Selecciona un cierre antes de iniciar la auditoría.'));return;}
    view.innerHTML=shell('almacen-auditoria',loading('Creando auditoría y fotografiando el cierre seleccionado...'));
    try{
      const data=await sendJson('/api/almacen/auditoria','POST',{loteImportacion:lot,company:state.audit.selectedCompany,warehouse:state.audit.selectedWarehouse});
      if(!data.audit)throw new Error('No se recibió la auditoría creada.');
      state.audit.session=auditFromApi(data.audit);
      state.audit.result=null; state.audit.view='capture'; state.audit.saveError='';
      if(window.ManttoHttp&&window.ManttoHttp.invalidate)window.ManttoHttp.invalidate('/api/almacen/auditoria');
      document.dispatchEvent(new CustomEvent('mantto:data-mutated',{detail:{path:'/api/almacen/auditoria',method:'POST',source:'almacen-auditoria'}}));
      view.innerHTML=renderAuditCapture(); bindAudit(view);
    }catch(error){view.innerHTML=shell('almacen-auditoria',errorBlock(error.message)+'<div class="alm-retry-row"><button type="button" id="alm-audit-retry">Volver a selección</button></div>'); const retry=view.querySelector('#alm-audit-retry');if(retry)retry.addEventListener('click',function(){state.audit.view='select';loadAudit(view);});}
  }

  async function persistAuditItem(view,index){
    const session=state.audit.session,item=session&&session.items&&session.items[index];
    if(!session||!item||!item.idAuditoria||String(session.status||'').toUpperCase()==='CERRADA')return;
    try{
      state.audit.saving=true;state.audit.saveError='';
      const data=await sendJson('/api/almacen/auditoria/'+encodeURIComponent(session.folioAuditoria)+'/items/'+encodeURIComponent(item.idAuditoria),'PATCH',{existenciaFisica:item.found,observaciones:item.observaciones||null});
      state.audit.session=auditFromApi(data.audit);state.audit.saving=false;
      if(window.ManttoHttp&&window.ManttoHttp.invalidate)window.ManttoHttp.invalidate('/api/almacen/auditoria');
      document.dispatchEvent(new CustomEvent('mantto:data-mutated',{detail:{path:'/api/almacen/auditoria/'+session.folioAuditoria,method:'PATCH',source:'almacen-auditoria'}}));
      view.innerHTML=renderAuditCapture();bindAudit(view);
    }catch(error){state.audit.saving=false;state.audit.saveError=error.message;view.innerHTML=renderAuditCapture();bindAudit(view);}
  }

  async function openAudit(view,folio){
    view.innerHTML=shell('almacen-auditoria',loading('Abriendo auditoría '+String(folio||'')+'...'));
    try{
      const data=await get('/api/almacen/auditoria/'+encodeURIComponent(folio),{force:true});
      const session=auditFromApi(data.audit);state.audit.session=session;state.audit.saveError='';
      if(String(data.audit.estatus||'').toUpperCase()==='CERRADA'){
        session.finishedAt=data.audit.fechaCierre;state.audit.result={session:session,metrics:auditMetrics(session),finishedAt:data.audit.fechaCierre};state.audit.view='result';
      }else{state.audit.result=null;state.audit.view='capture';}
      view.innerHTML=renderAudit();bindAudit(view);
    }catch(error){state.audit.view='select';view.innerHTML=shell('almacen-auditoria',errorBlock(error.message));}
  }
  function bindAudit(view){
    const company=view.querySelector('#alm-audit-company');if(company)company.addEventListener('change',function(){state.audit.company=company.value;state.audit.selectedCompany='';state.audit.selectedWarehouse='';view.innerHTML=renderAuditSelect();bindAudit(view);});
    const query=view.querySelector('#alm-audit-warehouse-query');if(query)query.addEventListener('input',debounce(function(){state.audit.warehouseQuery=query.value;view.innerHTML=renderAuditSelect();bindAudit(view);const fresh=view.querySelector('#alm-audit-warehouse-query');if(fresh){fresh.focus();fresh.setSelectionRange(fresh.value.length,fresh.value.length);}},250));
    view.querySelectorAll('[data-audit-company][data-audit-warehouse]').forEach(function(button){button.addEventListener('click',function(){state.audit.selectedCompany=button.dataset.auditCompany||'';state.audit.selectedWarehouse=button.dataset.auditWarehouse||'';view.innerHTML=renderAuditSelect();bindAudit(view);});});
    view.querySelectorAll('[data-audit-open]').forEach(function(button){button.addEventListener('click',function(){openAudit(view,button.dataset.auditOpen);});});
    const generate=view.querySelector('#alm-audit-generate');if(generate)generate.addEventListener('click',function(){generateAuditSample(view);});
    view.querySelectorAll('[data-audit-found]').forEach(function(input){input.addEventListener('input',function(){const idx=Number(input.dataset.auditFound);if(!state.audit.session||!state.audit.session.items[idx])return;state.audit.session.items[idx].found=input.value===''?null:Number(input.value);});input.addEventListener('change',function(){persistAuditItem(view,Number(input.dataset.auditFound));});});
    view.querySelectorAll('[data-audit-observations]').forEach(function(input){input.addEventListener('input',function(){const idx=Number(input.dataset.auditObservations);if(!state.audit.session||!state.audit.session.items[idx])return;state.audit.session.items[idx].observaciones=input.value||'';});input.addEventListener('change',function(){persistAuditItem(view,Number(input.dataset.auditObservations));});});
    view.querySelectorAll('[data-audit-ok]').forEach(function(button){button.addEventListener('click',function(){const idx=Number(button.dataset.auditOk);if(!state.audit.session||!state.audit.session.items[idx])return;state.audit.session.items[idx].found=Number(state.audit.session.items[idx].expected||0);persistAuditItem(view,idx);});});
    const cancel=view.querySelector('#alm-audit-cancel');if(cancel)cancel.addEventListener('click',function(){state.audit.session=null;state.audit.result=null;state.audit.view='select';loadAudit(view);});
    const finish=view.querySelector('#alm-audit-finish');if(finish)finish.addEventListener('click',function(){finalizeAudit(view);});
    const fresh=view.querySelector('#alm-audit-new');if(fresh)fresh.addEventListener('click',function(){state.audit.session=null;state.audit.result=null;state.audit.view='select';state.audit.selectedCompany='';state.audit.selectedWarehouse='';loadAudit(view);});
    const print=view.querySelector('#alm-audit-print');if(print)print.addEventListener('click',printAuditResult);
  }

  function printAuditResult(){
    const result=state.audit.result;if(!result)return;
    const s=result.session,m=result.metrics;
    const rows=s.items.map(function(item){const found=Number(item.found||0),diff=found-Number(item.expected||0),exact=Math.abs(diff)<1e-9;return '<tr><td>'+escapeHtml(item.article||'—')+'</td><td>'+escapeHtml(item.code||'—')+'</td><td>'+number(item.expected,2)+'</td><td>'+number(found,2)+'</td><td>'+(diff>0?'+':'')+number(diff,2)+'</td><td>'+(exact?'Correcto':'Diferencia')+'</td></tr>';}).join('');
    const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Auditoría '+escapeHtml(s.warehouse)+'</title><style>body{font-family:Arial,sans-serif;color:#15315f;padding:28px}h1{margin:0 0 4px}p{color:#66758d}.notice{padding:10px 12px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;margin:16px 0;font-size:12px}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{padding:8px;border-bottom:1px solid #e5e7eb;text-align:left;font-size:12px}th{background:#f8fafc}.metrics{display:flex;gap:12px;flex-wrap:wrap}.metric{border:1px solid #dbe4f0;border-radius:8px;padding:10px 14px}.metric b{display:block;font-size:18px}@media print{button{display:none}}</style></head><body><h1>Reporte de contraste de inventario</h1><p>'+escapeHtml(s.company)+' · '+escapeHtml(s.warehouse)+' · '+humanDateText(result.finishedAt)+'</p><div class="notice">Auditoría persistida en almacen_auditoria. Fuente esperada: cierre INVENTARIO seleccionado en Aiven. El histórico del corte de NetSuite permanece sin modificaciones.</div><div class="metrics"><div class="metric"><span>Renglones correctos</span><b>'+number(m.exact,0)+' / '+number(m.total,0)+'</b></div><div class="metric"><span>Piezas esperadas</span><b>'+number(m.expectedPieces,2)+'</b></div><div class="metric"><span>Piezas encontradas</span><b>'+number(m.foundPieces,2)+'</b></div><div class="metric"><span>Diferencia</span><b>'+(m.pieceDifference>0?'+':'')+number(m.pieceDifference,2)+'</b></div></div><table><thead><tr><th>Artículo</th><th>Código</th><th>Esperado</th><th>Encontrado</th><th>Diferencia</th><th>Estado</th></tr></thead><tbody>'+rows+'</tbody></table><p>Sesión: '+escapeHtml(s.sessionId||'')+' · Cierre: '+escapeHtml(s.loteImportacion||(state.source&&state.source.loteImportacion)||'')+'</p><button onclick="window.print()">Imprimir / Guardar PDF</button></body></html>';
    const popup=window.open('','_blank');if(!popup){alert('El navegador bloqueó la ventana de impresión.');return;}popup.document.open();popup.document.write(html);popup.document.close();
  }

  function renderPending(){ return ''; }

  function init(route){
    const view=document.getElementById('view-'+route);
    if(!ROUTES[route]||!view)return false;
    const seq=++state.requestSeq;
    view.dataset.almacenReady='f3-cierres-auditoria-v001';
    if(route==='almacen-dashboard') loadDashboard(view).catch(function(error){if(seq===state.requestSeq)view.innerHTML=shell(route,errorBlock(error.message));});
    else if(route==='almacen-inventario') loadInventario(view).catch(function(error){if(seq===state.requestSeq)view.innerHTML=shell(route,errorBlock(error.message));});
    else if(route==='almacen-stock') loadStock(view).catch(function(error){if(seq===state.requestSeq)view.innerHTML=shell(route,errorBlock(error.message));});
    else if(route==='almacen-prestamos') loadLoans(view,{refreshContext:true}).catch(function(error){if(seq===state.requestSeq)view.innerHTML=shell(route,errorBlock(error.message));});
    else if(route==='almacen-resguardos') loadGuards(view).catch(function(error){if(seq===state.requestSeq)view.innerHTML=shell(route,errorBlock(error.message));});
    else if(route==='almacen-auditoria') loadAudit(view).catch(function(error){if(seq===state.requestSeq)view.innerHTML=shell(route,errorBlock(error.message));});
    else view.innerHTML=renderPending(route);
    return true;
  }


  document.addEventListener('mantto:almacen-source-changed',function(){
    if(window.ManttoHttp&&window.ManttoHttp.invalidate)window.ManttoHttp.invalidate('/api/almacen');
    state.source=null;state.catalogs={companies:[],categories:[],warehouses:[]};state.dashboard=null;
    state.audit.catalogs=null;state.audit.history=[];state.audit.session=null;state.audit.result=null;state.audit.view='select';
    state.loans.context=null;
  });

  document.addEventListener('mantto:data-mutated',function(event){
    const path=String(event&&event.detail&&event.detail.path||'');
    if(path.includes('/api/almacen')&&window.ManttoHttp&&window.ManttoHttp.invalidate)window.ManttoHttp.invalidate('/api/almacen');
  });

  function resetLoanIdentity(){
    const old=state.loans;
    if(old.scope===loanScope())return;
    state.loans=newLoanState();
    const view=document.getElementById('view-almacen-prestamos');
    if(view){
      view.innerHTML='';
      if(window.ManttoRouter?.getCurrent?.()?.route==='almacen-prestamos')loadLoans(view,{refreshContext:true});
    }
  }
  document.addEventListener('mantto:view-user-changed',resetLoanIdentity);
  document.addEventListener('mantto:auth-ready',resetLoanIdentity);
  document.addEventListener('mantto:permissions-updated',function(){
    const l=state.loans;
    if(l.scope!==loanScope()){resetLoanIdentity();return;}
    const current=window.ManttoRouter?.getCurrent?.();
    if(current?.route==='almacen-prestamos'&&!l.busy){
      const view=document.getElementById('view-almacen-prestamos');
      if(view)loadLoans(view,{refreshContext:true});
    }else l.context=null;
  });
  window.ManttoAlmacen=Object.freeze({init:init});
})();
