(function(){
  'use strict';

  // [Aster | 2026-09-14 | ASTER-MG | FIX COBRANZA COR MAIN PPNS V002]
  if(window.ManttoCobranzaCorEstadosCuenta) return;

  const ROUTE = 'cobranza-estados-cuenta';
  const LIST_PATH = '/api/cobranza-cor/estados-cuenta';
  const SEARCH_DELAY_MS = 350;

  const state = {
    root:null,
    records:[],
    catalogYears:[],
    catalogContractual:[],
    selectedPpns:null,
    detail:null,
    invoiceSaving:false,
    paymentSaving:false,
    filters:{ q:'', anio:'', contractual:'' },
    listSequence:0,
    detailSequence:0,
    searchTimer:null,
    view:'list'
  };

  function currentNavigation_cor(){
    if(!window.ManttoRouter || typeof window.ManttoRouter.getCurrent !== 'function'){
      return { route:'', payload:null };
    }
    const current = window.ManttoRouter.getCurrent() || {};
    return { route:String(current.route || ''), payload:current.payload || null };
  }

  function isActive_cor(){ return currentNavigation_cor().route === ROUTE; }
  function currentPayload_cor(){ return currentNavigation_cor().payload; }

  function escapeHtml_cor(value){
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  function text_cor(value, fallback='—'){
    if(value === null || value === undefined) return fallback;
    const normalized = String(value).trim();
    return normalized || fallback;
  }

  function number_cor(value){
    if(value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function formatInteger_cor(value){
    const parsed = number_cor(value);
    return parsed === null ? '—' : new Intl.NumberFormat('es-MX',{maximumFractionDigits:0}).format(parsed);
  }

  function formatPercent_cor(value){
    const parsed = number_cor(value);
    if(parsed === null) return '—';
    return new Intl.NumberFormat('es-MX',{minimumFractionDigits:0,maximumFractionDigits:2}).format(parsed * 100) + '%';
  }

  function formatAmount_cor(value){
    const parsed = number_cor(value);
    if(parsed === null) return '—';
    return new Intl.NumberFormat('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2}).format(parsed);
  }

  function formatMoney_cor(value,currency){
    const parsed = number_cor(value);
    if(parsed === null) return '—';
    const code = String(currency || '').trim().toUpperCase();
    if(/^[A-Z]{3}$/.test(code) && code !== 'SIN_MONEDA'){
      try{
        return new Intl.NumberFormat('es-MX',{style:'currency',currency:code,minimumFractionDigits:2,maximumFractionDigits:2}).format(parsed);
      }catch(_error){}
    }
    return formatAmount_cor(parsed) + (code && code !== 'SIN_MONEDA' ? ' ' + code : '');
  }

  function formatDate_cor(value){
    const raw = String(value || '').trim();
    if(!raw) return '—';
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? match[3] + '/' + match[2] + '/' + match[1] : raw;
  }

  function formatDateTimeNow_cor(){
    return new Intl.DateTimeFormat('es-MX',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date());
  }

  function statusClass_cor(value){
    const status = String(value || '').trim().toUpperCase();
    if(!status) return 'is-neutral';
    if(status.includes('VENC') || status.includes('NO PAG') || status.includes('ADEUD') || status.includes('ATRAS')) return 'is-danger';
    if(status.includes('CORRIENTE') || status.includes('AL DIA') || status.includes('AL DÍA') || status.includes('PAGAD')) return 'is-ok';
    if(status.includes('PROCESO') || status.includes('ESPERA') || status.includes('REVIS') || status.includes('PARCIAL') || status.includes('APLICADO')) return 'is-warn';
    return 'is-neutral';
  }

  function apiGet_cor(path,options){
    if(!window.ManttoHttp || typeof window.ManttoHttp.get !== 'function'){
      return Promise.reject(new Error('Cliente HTTP central no disponible.'));
    }
    return window.ManttoHttp.get(path,options || {});
  }

  function apiRequest_cor(path,options){
    if(!window.ManttoHttp || typeof window.ManttoHttp.request !== 'function'){
      return Promise.reject(new Error('Cliente HTTP central no disponible.'));
    }
    return window.ManttoHttp.request(path,options || {});
  }

  function isViewerReadonly_cor(){
    const auth=window.ManttoAuth;
    if(auth&&typeof auth.getViewUser==='function'){
      try{return Boolean(auth.getViewUser());}catch(_error){}
    }
    const banner=document.getElementById('user-viewer-banner');
    return Boolean(banner&&!banner.hidden);
  }

  function ensureStyles_cor(){
    if(document.getElementById('ccor-ec-main-fuente-v001-style')) return;
    const style = document.createElement('style');
    style.id = 'ccor-ec-main-fuente-v001-style';
    style.textContent = `
      .ccor-ec-projects-table.ccor-ec-main-v001{min-width:1480px;border-collapse:separate;border-spacing:0}
      .ccor-ec-main-v001 thead th{background:#17365d;color:#fff;font-size:11px;line-height:1.15;text-transform:uppercase;letter-spacing:.02em;padding:9px 8px;white-space:nowrap;border-color:#294a73}
      .ccor-ec-main-v001 tbody td{font-size:12px;line-height:1.2;padding:8px 8px;vertical-align:middle;white-space:nowrap}
      .ccor-ec-main-v001 tbody tr{cursor:pointer}
      .ccor-ec-main-v001 tbody tr:hover td{background:rgba(23,54,93,.06)}
      .ccor-ec-main-v001 .ccor-ec-main-project,.ccor-ec-main-v001 .ccor-ec-main-client{white-space:normal;min-width:180px;max-width:300px}
      .ccor-ec-main-v001 .ccor-ec-main-initials{text-align:center;font-weight:700;min-width:72px}
      .ccor-ec-main-v001 .ccor-ec-main-count{text-align:center;font-variant-numeric:tabular-nums}
      .ccor-ec-main-v001 .ccor-ec-main-ppns{font-weight:800}
      .ccor-ec-main-v001 .ccor-ec-main-money{text-align:center;font-weight:700}
      .ccor-ec-main-v001 .ccor-ec-main-account{text-align:center}
      .ccor-ec-main-v001 .ccor-ec-main-contractual{min-width:120px}
      .ccor-ec-filters.ccor-ec-main-filters{grid-template-columns:minmax(180px,.7fr) minmax(180px,.8fr) minmax(280px,1.6fr) auto}
      .ccor-ec-project-header.ccor-ec-main-detail-header{grid-template-columns:repeat(4,minmax(140px,1fr))}
      @media(max-width:900px){
        .ccor-ec-filters.ccor-ec-main-filters{grid-template-columns:1fr}
        .ccor-ec-project-header.ccor-ec-main-detail-header{grid-template-columns:1fr 1fr}
      }
      @media(max-width:560px){.ccor-ec-project-header.ccor-ec-main-detail-header{grid-template-columns:1fr}}
    `;
    document.head.appendChild(style);
  }

  function buildListPath_cor(){
    const params = new URLSearchParams();
    if(state.filters.q) params.set('q',state.filters.q);
    if(state.filters.anio) params.set('anio',state.filters.anio);
    if(state.filters.contractual) params.set('contractual',state.filters.contractual);
    const query = params.toString();
    return LIST_PATH + (query ? '?' + query : '');
  }

  function errorMessage_cor(error,context){
    const status = Number(error && error.status);
    if(status === 401) return 'La sesión ya no está disponible. Vuelve a iniciar sesión.';
    if(status === 403) return 'No tienes permiso o alcance de información para consultar Cobranza COR.';
    if(status === 404 && context === 'list') return 'El endpoint de Estados de Cuenta no está disponible en este entorno.';
    if(status === 404) return 'El PPNS ya no existe en FUENTE o quedó fuera de tu alcance autorizado.';
    return text_cor(error && error.message,'No fue posible consultar Estados de Cuenta.');
  }

  function renderListShell_cor(){
    const root = state.root;
    if(!root) return;
    state.view = 'list';
    root.innerHTML = `
      <div class="ccor-ec-page ccor-ec-list-page">
        <section class="ccor-ec-card ccor-ec-hero">
          <div>
            <p class="ccor-ec-eyebrow">Cobranza · Corellian</p>
            <h1>Estados de Cuenta</h1>
            <p>Vista agrupada por PPNS a partir de FUENTE. Selecciona un registro para abrir su Estado de Cuenta.</p>
          </div>
          <div class="ccor-ec-hero-actions">
            <span id="ccor-ec-updated">Sin actualizar</span>
            <button id="ccor-ec-create-new" class="ccor-ec-btn ccor-ec-btn-primary" type="button">+ Crear nuevo</button>
            <button id="ccor-ec-refresh" class="ccor-ec-btn ccor-ec-btn-primary" type="button">Actualizar</button>
          </div>
        </section>

        <section class="ccor-ec-card ccor-ec-filters ccor-ec-main-filters" aria-label="Filtros de Estados de Cuenta">
          <label><span>Año</span><select id="ccor-ec-year"><option value="">Todos</option></select></label>
          <label><span>Contractual</span><select id="ccor-ec-contractual"><option value="">Todos</option></select></label>
          <label class="ccor-ec-search-field"><span>Buscar PPNS / Proyecto / Cliente</span><input id="ccor-ec-search" type="search" autocomplete="off" placeholder="Buscar..." /></label>
          <div class="ccor-ec-filter-total">PPNS: <b id="ccor-ec-total">0</b></div>
        </section>

        <section class="ccor-ec-card ccor-ec-projects-card">
          <div id="ccor-ec-list-status" class="ccor-ec-inline-status" aria-live="polite"></div>
          <div class="ccor-ec-table-wrap ccor-ec-projects-wrap">
            <table class="ccor-ec-table ccor-ec-projects-table ccor-ec-main-v001">
              <thead><tr>
                <th>PPNS</th>
                <th>Proyecto</th>
                <th>Cliente</th>
                <th>Supervisor</th>
                <th>Asesor</th>
                <th>Administrativo</th>
                <th>Hitos Suministro</th>
                <th>Hitos MXN</th>
                <th>Aditivas</th>
                <th>Monedas</th>
                <th>Estado de Cuenta</th>
                <th>Contractual</th>
              </tr></thead>
              <tbody id="ccor-ec-projects-body"></tbody>
            </table>
          </div>
        </section>
      </div>`;

    const contextSubtitle = document.getElementById('app-context-subtitle');
    if(contextSubtitle) contextSubtitle.textContent = 'Cobranza Corellian · Estados de Cuenta por PPNS';
    const search = document.getElementById('ccor-ec-search');
    if(search) search.value = state.filters.q;
  }

  function updateCatalogsFromRecords_cor(records){
    state.catalogYears = [...new Set((records || []).flatMap(row => Array.isArray(row && row.anios) ? row.anios : []).map(Number).filter(Number.isInteger))]
      .sort((a,b)=>b-a).map(String);
    state.catalogContractual = [...new Set((records || []).map(row => text_cor(row && row.contractual,'')).filter(Boolean))]
      .sort((a,b)=>a.localeCompare(b,'es'));

    const year = document.getElementById('ccor-ec-year');
    const contractual = document.getElementById('ccor-ec-contractual');
    if(year){
      year.innerHTML = '<option value="">Todos</option>' + state.catalogYears.map(v=>`<option value="${escapeHtml_cor(v)}">${escapeHtml_cor(v)}</option>`).join('');
      year.value = state.filters.anio;
    }
    if(contractual){
      contractual.innerHTML = '<option value="">Todos</option>' + state.catalogContractual.map(v=>`<option value="${escapeHtml_cor(v)}">${escapeHtml_cor(v)}</option>`).join('');
      contractual.value = state.filters.contractual;
    }
  }

  function renderListStatus_cor(message,kind){
    const node = document.getElementById('ccor-ec-list-status');
    if(!node) return;
    node.className = 'ccor-ec-inline-status' + (kind ? ' is-' + kind : '');
    node.textContent = message || '';
  }

  function renderList_cor(){
    const body = document.getElementById('ccor-ec-projects-body');
    const total = document.getElementById('ccor-ec-total');
    if(total) total.textContent = String(state.records.length);
    if(!body) return;
    if(!state.records.length){
      body.innerHTML = '<tr><td colspan="12" class="ccor-ec-table-empty">No se encontraron PPNS con los filtros seleccionados.</td></tr>';
      return;
    }

    body.innerHTML = state.records.map(row => {
      const ppns = text_cor(row.ppns,'');
      const currencies = Array.isArray(row.monedas) && row.monedas.length ? row.monedas.join('-') : '—';
      const available = row.estado_cuenta_disponible === true;
      return `
        <tr class="ccor-ec-project-row" data-ppns="${escapeHtml_cor(ppns)}" tabindex="0" role="button" aria-label="Abrir Estado de Cuenta ${escapeHtml_cor(ppns)}">
          <td class="ccor-ec-main-ppns">${escapeHtml_cor(text_cor(ppns))}</td>
          <td class="ccor-ec-main-project"><strong>${escapeHtml_cor(text_cor(row.proyecto))}</strong></td>
          <td class="ccor-ec-main-client">${escapeHtml_cor(text_cor(row.cliente))}</td>
          <td class="ccor-ec-main-initials">${escapeHtml_cor(text_cor(row.supervisor))}</td>
          <td class="ccor-ec-main-initials">${escapeHtml_cor(text_cor(row.asesor))}</td>
          <td class="ccor-ec-main-initials">${escapeHtml_cor(text_cor(row.administrativo))}</td>
          <td class="ccor-ec-main-count">${escapeHtml_cor(formatInteger_cor(row.hitos_suministro))}</td>
          <td class="ccor-ec-main-count">${escapeHtml_cor(formatInteger_cor(row.hitos_mxn))}</td>
          <td class="ccor-ec-main-count">${escapeHtml_cor(formatInteger_cor(row.aditivas))}</td>
          <td class="ccor-ec-main-money">${escapeHtml_cor(currencies)}</td>
          <td class="ccor-ec-main-account"><span class="ccor-ec-badge ${available ? 'is-ok' : 'is-neutral'}">${available ? 'Disponible' : 'No disponible'}</span></td>
          <td class="ccor-ec-main-contractual"><span class="ccor-ec-badge ${statusClass_cor(row.contractual)}">${escapeHtml_cor(text_cor(row.contractual))}</span></td>
        </tr>`;
    }).join('');
  }

    function getSummaryItems_cor(detail){
    return Array.isArray(detail && detail.resumen && detail.resumen.monedas)
      ? detail.resumen.monedas
      : [];
  }

  function getMovements_cor(detail){
    return Array.isArray(detail && detail.estado_cuenta)
      ? detail.estado_cuenta
      : [];
  }

  function isMxn_cor(currency){
    return String(currency || '').trim().toUpperCase() === 'MXN';
  }

  function isKnownForeign_cor(currency){
    const code = String(currency || '').trim().toUpperCase();
    return Boolean(code) && code !== 'MXN' && code !== 'SIN_MONEDA';
  }

  const DAY_MS_COR = 24 * 60 * 60 * 1000;

  function roundFrontendAmount_cor(value){
    const parsed = number_cor(value);
    return parsed === null
      ? null
      : Math.round((parsed + Number.EPSILON) * 100) / 100;
  }

  function invoiceKey_cor(value){
    return String(value || '').trim().toUpperCase();
  }

  function isoDateStamp_cor(value){
    const raw = String(value || '').trim();
    const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const stamp = Date.UTC(year,month - 1,day);
    const date = new Date(stamp);
    if(
      date.getUTCFullYear() !== year
      || date.getUTCMonth() !== month - 1
      || date.getUTCDate() !== day
    ){
      return null;
    }
    return stamp;
  }

  function isoDateFromStamp_cor(stamp){
    if(!Number.isFinite(stamp)) return null;
    const date = new Date(stamp);
    return [
      String(date.getUTCFullYear()).padStart(4,'0'),
      String(date.getUTCMonth() + 1).padStart(2,'0'),
      String(date.getUTCDate()).padStart(2,'0')
    ].join('-');
  }

  function estimatedPaymentDate_cor(row){
    const base = isoDateStamp_cor(row && row.fecha_vencimiento);
    const conditions = number_cor(row && row.condiciones_pago_dias);
    if(base === null || conditions === null || !Number.isInteger(conditions)){
      return null;
    }
    return isoDateFromStamp_cor(base + (conditions * DAY_MS_COR));
  }

  function daysOverdue_cor(estimatedDate,nowValue){
    const estimated = isoDateStamp_cor(estimatedDate);
    if(estimated === null) return null;
    const now = nowValue instanceof Date ? nowValue : new Date();
    const today = Date.UTC(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    return Math.round((today - estimated) / DAY_MS_COR);
  }

  function buildPagadoByFactura_cor(detail){
    const totals = new Map();
    const facturas = Array.isArray(detail && detail.facturas)
      ? detail.facturas
      : [];

    facturas.forEach(row=>{
      const key = invoiceKey_cor(row && row.factura);
      const paid = number_cor(
        row && (row.importe_pagado ?? row.pagado)
      );
      if(!key || paid === null) return;
      totals.set(
        key,
        roundFrontendAmount_cor((totals.get(key) || 0) + paid)
      );
    });

    return totals;
  }

  function applyFuenteRules_cor(detail,nowValue){
    const rows = Array.isArray(detail && detail.estado_cuenta)
      ? detail.estado_cuenta
      : [];
    const pagadoByFactura = buildPagadoByFactura_cor(detail);

    return rows.map(row=>{
      const sourceStatus = String(
        row && row.estatus_factura_fuente || ''
      ).trim().toUpperCase();
      const invoiceKey = invoiceKey_cor(
        row && (row.factura_fuente || row.factura)
      );

      const sourcePayment = number_cor(
        row && row.pago_total_fuente
      );
      const currentPayment = number_cor(
        row && row.pago_total
      );
      const accountedPayment = number_cor(
        row && row.pago_contabilizado
      );

      let payment = currentPayment !== null
        ? currentPayment
        : (accountedPayment !== null ? accountedPayment : sourcePayment);

      if(
        currentPayment === null
        && accountedPayment === null
        && sourceStatus === 'PARCIAL'
        && invoiceKey
        && pagadoByFactura.has(invoiceKey)
      ){
        payment = pagadoByFactura.get(invoiceKey);
      }

      if(payment === null) payment = 0;
      payment = roundFrontendAmount_cor(payment);

      if(row?.seccion_d===true)return {...row,estimado_pago:row.fecha_deuda,dias_vencimiento:row.dias_deuda,estatus_vencimiento:row.estado_deuda};
      const estimated = estimatedPaymentDate_cor(row);
      const days = estimated
        ? daysOverdue_cor(estimated,nowValue)
        : number_cor(row && row.dias_vencimiento);
      const dueStatus = days === null
        ? (String(row && row.estatus_vencimiento || '').trim() || null)
        : (days < 31 ? 'CORRIENTE' : 'VENCIDO');

      const total = number_cor(row && row.total);
      const backendPending = number_cor(
        row && row.pendiente_calculado
      );
      const pending = backendPending !== null
        ? roundFrontendAmount_cor(backendPending)
        : (total === null
          ? null
          : roundFrontendAmount_cor(total - payment));

      return {
        ...row,
        pago_total: payment,
        pago_contabilizado: payment,
        pendiente_calculado: pending,
        estimado_pago: estimated || (row && row.estimado_pago) || null,
        dias_vencimiento: days,
        estatus_vencimiento: dueStatus
      };
    });
  }

  function buildFrontendSummary_cor(rows){
    const buckets = new Map();

    (Array.isArray(rows) ? rows : []).forEach(row=>{
      const currency = String(
        row && row.moneda || 'SIN_MONEDA'
      ).trim().toUpperCase() || 'SIN_MONEDA';

      if(!buckets.has(currency)){
        buckets.set(currency,{
          moneda:currency,
          registros:0,
          pagados:0,
          no_pagados:0,
          subtotal:0,
          iva:0,
          total:0,
          cobrado:0,
          pendiente:0
        });
      }

      const bucket = buckets.get(currency);
      const total = number_cor(row && row.total) || 0;
      const paid = number_cor(row && row.pago_contabilizado) || 0;
      const pending = number_cor(row && row.pendiente_contabilizado)
        ?? (number_cor(row && row.pendiente_calculado) || 0);

      bucket.registros += 1;
      const isPaid = typeof row.es_pagado === 'boolean' ? row.es_pagado : Math.abs(pending) <= 0.005;
      bucket.pagados += isPaid ? 1 : 0;
      bucket.no_pagados += isPaid ? 0 : 1;
      if(row?.es_parcial_integrado!==true){
        bucket.subtotal += number_cor(row && row.subtotal) || 0;
        bucket.iva += number_cor(row && row.iva) || 0;
        bucket.total += total;
      }
      bucket.cobrado += paid;
      bucket.pendiente += pending;
    });

    const priority = new Map([
      ['USD',1],
      ['MXN',2],
      ['EUR',3],
      ['SIN_MONEDA',99]
    ]);

    return [...buckets.values()]
      .map(bucket=>{
        const total = roundFrontendAmount_cor(bucket.total) || 0;
        const cobrado = roundFrontendAmount_cor(bucket.cobrado) || 0;
        return {
          ...bucket,
          subtotal:roundFrontendAmount_cor(bucket.subtotal) || 0,
          iva:roundFrontendAmount_cor(bucket.iva) || 0,
          total,
          cobrado,
          pendiente:roundFrontendAmount_cor(bucket.pendiente) || 0,
          porcentaje_cobrado_calculado:
            total !== 0
              ? Math.round((cobrado / total) * 1000000) / 1000000
              : null
        };
      })
      .sort((a,b)=>{
        const left = priority.get(a.moneda) ?? 50;
        const right = priority.get(b.moneda) ?? 50;
        return left !== right
          ? left - right
          : a.moneda.localeCompare(b.moneda);
      });
  }

  function renderSummaryMini_cor(item,sectionClass){
    if(!item){
      return '<div class="ccor-ec-summary-empty">Sin movimientos</div>';
    }

    return `
      <div class="ccor-ec-summary-line ${sectionClass || ''}">
        <div class="ccor-ec-summary-currency">
          ${escapeHtml_cor(text_cor(item.moneda))}
        </div>

        <div>
          <span>Monto inicial</span>
          <b>${escapeHtml_cor(formatMoney_cor(item.total,item.moneda))}</b>
        </div>

        <div>
          <span>Monto cobrado</span>
          <b>${escapeHtml_cor(formatMoney_cor(item.cobrado,item.moneda))}</b>
        </div>

        <div>
          <span>Monto pendiente</span>
          <b>${escapeHtml_cor(formatMoney_cor(item.pendiente,item.moneda))}</b>
        </div>

        <div>
          <span>% cobrado</span>
          <b>${escapeHtml_cor(
            formatPercent_cor(item.porcentaje_cobrado_calculado)
          )}</b>
        </div>
      </div>`;
  }

  function renderSupplySummary_cor(summaryItems){
    const foreign = summaryItems.filter(
      item => isKnownForeign_cor(item.moneda)
    );

    if(!foreign.length){
      return '<div class="ccor-ec-summary-empty">Sin movimientos de moneda extranjera.</div>';
    }

    return foreign
      .map(item => renderSummaryMini_cor(item,'is-supply'))
      .join('');
  }

  function renderInstallationSummary_cor(summaryItems){
    const mxn = summaryItems.find(
      item => isMxn_cor(item.moneda)
    );

    return mxn
      ? renderSummaryMini_cor(mxn,'is-installation')
      : '<div class="ccor-ec-summary-empty">Sin movimientos en MXN.</div>';
  }

  function renderVencido_cor(row){
    const status = text_cor(
      row && row.estatus_vencimiento,
      ''
    );

    if(status) return status;

    const days = number_cor(
      row && row.dias_vencimiento
    );

    if(days !== null && days > 0){
      return formatInteger_cor(days) + ' días';
    }

    return '—';
  }

  function renderPaymentValue_cor(row){
    const amount = number_cor(row?.seccion_d===true?row.pago_cobranza:row && row.pago_contabilizado);
    return amount && amount > 0 ? formatAmount_cor(amount) : '—';
  }

  function paymentDates_cor(row){
    const values = Array.isArray(row && row.fechas_pago)
      ? row.fechas_pago
      : [];
    const normalized = [];
    values.forEach(value=>{
      const raw=String(value||'').trim();
      if(raw&&!normalized.includes(raw)) normalized.push(raw);
    });
    const direct=String(row&&row.fecha_pago||'').trim();
    if(!normalized.length&&direct) normalized.push(direct);
    return normalized;
  }

  function renderPaymentDates_cor(row){
    const dates=paymentDates_cor(row);
    return dates.length
      ? dates.map(formatDate_cor).join(' · ')
      : '—';
  }

  function renderPaymentCell_cor(row,section){
    const visible = section === 'supply'
      ? isKnownForeign_cor(row && row.moneda)
      : isMxn_cor(row && row.moneda);
    if(!visible) return '—';
    return escapeHtml_cor(renderPaymentValue_cor(row));
  }

  function renderPendingCell_cor(row){
    // Compatibilidad con respuestas de la API anterior durante la publicacion.
    if(row && row.aplicado_a_condicion && row.es_parcial_integrado!==true){
      return escapeHtml_cor('Aplicado a ' + text_cor(row.aplicado_a_condicion));
    }

    const value=formatAmount_cor(row?.seccion_d===true?row.saldo_por_cobrar:row && row.pendiente_calculado);
    const breakdown=Array.isArray(row&&row.desglose_pagos)?row.desglose_pagos:[];
    if(row&&row.pago_desglose_principal&&breakdown.length){
      return `<button class="ccor-ec-total-button ccor-ec-payment-breakdown-button" type="button"
        data-payment-breakdown-toggle
        data-payment-hito-id="${escapeHtml_cor(String(row.id_fuente_cor||''))}"
        aria-expanded="false">${escapeHtml_cor(value)}</button>`;
    }
    return escapeHtml_cor(value);
  }

  function renderMovementRows_cor(rows,section){
    if(!rows.length){
      return `
        <tr>
          <td colspan="12" class="ccor-ec-table-empty">
            Sin movimientos para esta sección.
          </td>
        </tr>`;
    }

    return rows.map(row => `
      <tr>
        <td>
          ${escapeHtml_cor(
            formatPercent_cor(row.es_parcial_integrado===true ? null : row.porcentaje)
          )}
        </td>

        <td class="ccor-ec-condition">
          ${escapeHtml_cor(
            text_cor(row.condicion)
          )}
        </td>

        <td>
          ${escapeHtml_cor(
            text_cor(row.factura)
          )}
        </td>

        <td>
          <b>${escapeHtml_cor(
            text_cor(row.moneda)
          )}</b>
        </td>

        <td class="ccor-ec-num">
          ${escapeHtml_cor(
            formatAmount_cor(row.es_parcial_integrado===true ? null : (row.seccion_d===true?row.subtotal_cobranza:row.subtotal))
          )}
        </td>

        <td class="ccor-ec-num">
          ${escapeHtml_cor(
            formatAmount_cor(row.es_parcial_integrado===true ? null : (row.seccion_d===true?row.iva_cobranza:row.iva))
          )}
        </td>

        <td class="ccor-ec-num">
          <b>${escapeHtml_cor(
            formatAmount_cor(row.es_parcial_integrado===true ? null : (row.seccion_d===true?row.total_cobranza:row.total))
          )}</b>
        </td>

        <td>
          ${escapeHtml_cor(
            renderPaymentDates_cor(row)
          )}
        </td>

        <td class="ccor-ec-num">
          ${renderPaymentCell_cor(row,'supply')}
        </td>

        <td class="ccor-ec-num">
          ${renderPaymentCell_cor(row,'installation')}
        </td>

        <td>
          ${escapeHtml_cor(
            renderVencido_cor(row)
          )}
        </td>

        <td class="ccor-ec-num ${row.aplicado_a_condicion && row.es_parcial_integrado!==true ? 'is-applied' : 'is-pending'}">
          ${renderPendingCell_cor(row)}
        </td>
      </tr>
    `).join('');
  }

  function renderTotalsRows_cor(summaryItems,section){
    const selected = section === 'supply'
      ? summaryItems.filter(
          item => isKnownForeign_cor(item.moneda)
        )
      : summaryItems.filter(
          item => isMxn_cor(item.moneda)
        );

    if(!selected.length){
      return '';
    }

    return selected.map(item => `
      <tr class="ccor-ec-total-row">

        <td colspan="4">
          TOTAL ${escapeHtml_cor(
            text_cor(item.moneda)
          )}
        </td>

        <td class="ccor-ec-num">
          ${escapeHtml_cor(
            formatAmount_cor(item.subtotal)
          )}
        </td>

        <td class="ccor-ec-num">
          ${escapeHtml_cor(
            formatAmount_cor(item.iva)
          )}
        </td>

        <td class="ccor-ec-num">
          ${escapeHtml_cor(
            formatAmount_cor(item.total)
          )}
        </td>

        <td>—</td>

        <td class="ccor-ec-num">
          ${
            section === 'supply'
              ? escapeHtml_cor(
                  formatAmount_cor(item.cobrado)
                )
              : '—'
          }
        </td>

        <td class="ccor-ec-num">
          ${
            section === 'installation'
              ? escapeHtml_cor(
                  formatAmount_cor(item.cobrado)
                )
              : '—'
          }
        </td>

        <td>—</td>

        <td class="ccor-ec-num">
          ${escapeHtml_cor(
            formatAmount_cor(item.pendiente)
          )}
        </td>

      </tr>
    `).join('');
  }

  function renderAccountTable_cor(
    title,
    section,
    rows,
    summaryItems
  ){
    const sectionClass =
      section === 'supply'
        ? 'is-supply'
        : 'is-installation';

    const percentLabel =
      section === 'supply'
        ? '% ME'
        : '% MXN';

    return `
      <section class="ccor-ec-account-section ${sectionClass}">

        <div class="ccor-ec-account-title">
          ${escapeHtml_cor(title)}
        </div>

        <div class="ccor-ec-table-wrap ccor-ec-detail-table-wrap">

          <table class="ccor-ec-table ccor-ec-detail-table">

            <thead>
              <tr>
                <th>${percentLabel}</th>
                <th>Condición</th>
                <th>Factura</th>
                <th>Mon</th>
                <th>${state.detail?.integral?.habilitado?'Subtotal cobrable':'Subtotal'}</th>
                <th>${state.detail?.integral?.habilitado?'IVA (referencia)':'IVA'}</th>
                <th>${state.detail?.integral?.habilitado?'Total sin IVA':'Total'}</th>
                <th>Fecha pago</th>
                <th>Pago M.E.</th>
                <th>Pago MXN</th>
                <th>Vencido</th>
                <th>Por cobrar</th>
              </tr>
            </thead>

            <tbody>
              ${renderMovementRows_cor(
                rows,
                section
              )}

              ${renderTotalsRows_cor(
                summaryItems,
                section
              )}
            </tbody>

          </table>

        </div>

      </section>`;
  }

  function renderAditivasSection_cor(detail){
    const rows = Array.isArray(detail && detail.aditivas) ? detail.aditivas : [];
    const body = rows.length ? rows.map(row => `
      <tr>
        <td>${escapeHtml_cor(text_cor(row.no_cot))}</td>
        <td>${escapeHtml_cor(formatDate_cor(row.fecha_cot))}</td>
        <td>${escapeHtml_cor(text_cor(row.departamento))}</td>
        <td>${escapeHtml_cor(text_cor(row.equipo))}</td>
        <td class="ccor-ec-aditivas-description">${escapeHtml_cor(text_cor(row.descripcion))}</td>
        <td>${escapeHtml_cor(text_cor(row.estatus_trabajos))}</td>
        <td><b>${escapeHtml_cor(text_cor(row.moneda))}</b></td>
        <td class="ccor-ec-num">${escapeHtml_cor(formatAmount_cor(row.monto_total))}</td>
        <td class="ccor-ec-num">${escapeHtml_cor(formatAmount_cor(row.monto_pagado))}</td>
        <td class="ccor-ec-num is-pending">${escapeHtml_cor(formatAmount_cor(row.pendiente_pago))}</td>
      </tr>`).join('') : '<tr><td colspan="10" class="ccor-ec-table-empty">Sin aditivas para este PPNS.</td></tr>';

    return `
      <section class="ccor-ec-account-section is-aditivas">
        <div class="ccor-ec-account-title">ADITIVAS</div>
        <div class="ccor-ec-table-wrap ccor-ec-detail-table-wrap">
          <table class="ccor-ec-table ccor-ec-detail-table ccor-ec-aditivas-table">
            <thead>
              <tr>
                <th>Cotización</th>
                <th>Fecha Cot</th>
                <th>Departamento</th>
                <th>Equipo</th>
                <th>Descripción</th>
                <th>Estatus trabajos</th>
                <th>Moneda</th>
                <th>Total</th>
                <th>Pagado</th>
                <th>Pendiente</th>
              </tr>
            </thead>
            <tbody>${body}</tbody>
          </table>
        </div>
      </section>`;
  }

  function renderUnknownCurrency_cor(rows){
    if(!rows.length){
      return '';
    }

    return `
      <section class="ccor-ec-card ccor-ec-unknown-card">

        <b>
          Movimientos sin moneda identificada:
          ${escapeHtml_cor(
            formatInteger_cor(rows.length)
          )}
        </b>

        <span>
          Estos registros no se clasifican como
          Suministro ni Instalación hasta que FUENTE
          indique la moneda.
        </span>

      </section>`;
  }

  function getFacturas_cor(detail){
    return Array.isArray(detail&&detail.facturas)?detail.facturas:[];
  }

  function getPagos_cor(detail){
    return Array.isArray(detail&&detail.pagos)?detail.pagos:[];
  }

  function paymentMatchKey_cor(value){
    return String(value===null||value===undefined?'':value)
      .trim().toUpperCase().replace(/\s+/g,' ')
      .replace(/[\s_-]*MXN$/,'').trim();
  }

  function getFacturaCatalog_cor(type){
    const catalog=state.detail&&state.detail.facturacion_catalogo?state.detail.facturacion_catalogo:{};
    return type==='ADITIVA'
      ? (Array.isArray(catalog.aditivas)?catalog.aditivas:[])
      : (Array.isArray(catalog.hitos)?catalog.hitos:[]);
  }

  function nullableNumberFromInput_cor(value){
    const raw=String(value===null||value===undefined?'':value).trim();
    if(!raw) return null;
    const parsed=Number(raw);
    return Number.isFinite(parsed)?parsed:null;
  }

  function closeFacturaTotalPopover_cor(){
    const popover=document.getElementById('ccor-ec-total-popover');
    if(!popover) return;
    popover.hidden=true;
    popover.innerHTML='';
    state.root?.querySelectorAll?.('[data-factura-total-toggle][aria-expanded="true"]')
      .forEach(button=>button.setAttribute('aria-expanded','false'));
  }

  function toggleFacturaTotalPopover_cor(button){
    const popover=document.getElementById('ccor-ec-total-popover');
    if(!popover||!button) return;
    const same=popover.dataset.facturaTotalId===String(button.dataset.facturaTotalId||'')
      && popover.hidden===false;
    closeFacturaTotalPopover_cor();
    if(same) return;

    const currency=String(button.dataset.currency||'').trim().toUpperCase();
    popover.dataset.facturaTotalId=String(button.dataset.facturaTotalId||'');
    popover.innerHTML=`
      <div><span>Subtotal</span><b>${escapeHtml_cor(formatMoney_cor(button.dataset.subtotal,currency))}</b></div>
      <div><span>IVA</span><b>${escapeHtml_cor(formatMoney_cor(button.dataset.iva,currency))}</b></div>
      <div class="is-total"><span>Total</span><b>${escapeHtml_cor(formatMoney_cor(button.dataset.total,currency))}</b></div>`;
    popover.hidden=false;
    button.setAttribute('aria-expanded','true');

    const rect=button.getBoundingClientRect();
    const popoverRect=popover.getBoundingClientRect();
    const viewportWidth=window.innerWidth||document.documentElement?.clientWidth||1024;
    const viewportHeight=window.innerHeight||document.documentElement?.clientHeight||768;
    const left=Math.max(8,Math.min(rect.left,viewportWidth-popoverRect.width-8));
    let top=rect.bottom+7;
    if(top+popoverRect.height>viewportHeight-8) top=Math.max(8,rect.top-popoverRect.height-7);
    popover.style.left=left+'px';
    popover.style.top=top+'px';
  }

  function closePaymentBreakdownPopover_cor(){
    const popover=document.getElementById('ccor-ec-payment-popover');
    if(!popover) return;
    popover.hidden=true;
    popover.innerHTML='';
    delete popover.dataset.paymentHitoId;
    state.root?.querySelectorAll?.('[data-payment-breakdown-toggle][aria-expanded="true"]')
      .forEach(button=>button.setAttribute('aria-expanded','false'));
  }

  function formatSaldoFinalHito_cor(row,currency){
    return row.seccion_d===true
      ? formatMoney_cor(row.saldo_por_cobrar_final,currency)
      : formatMoney_cor(row.saldo_final_hito ?? row.pendiente_calculado,currency);
  }

  function togglePaymentBreakdownPopover_cor(button){
    const popover=document.getElementById('ccor-ec-payment-popover');
    if(!popover||!button) return;
    const idHito=Number(button.dataset.paymentHitoId);
    const row=(Array.isArray(state.detail&&state.detail.estado_cuenta)?state.detail.estado_cuenta:[])
      .find(item=>Number(item&&item.id_fuente_cor)===idHito);
    const items=Array.isArray(row&&row.desglose_pagos)?row.desglose_pagos:[];
    if(!row||!items.length) return;

    const same=popover.dataset.paymentHitoId===String(idHito)&&popover.hidden===false;
    closePaymentBreakdownPopover_cor();
    if(same) return;

    const currency=String(row.moneda||'').trim().toUpperCase();
    popover.dataset.paymentHitoId=String(idHito);
    const totalLabel='Total ' + text_cor(row.condicion,'Anticipo');
    popover.innerHTML=`
      <div class="ccor-ec-payment-breakdown-row">
        <span><strong>${escapeHtml_cor(totalLabel)}</strong></span>
        <b>${escapeHtml_cor(formatMoney_cor(row.total,currency))}</b>
      </div>`+
      items.map(item=>{
        const dates=Array.isArray(item&&item.fechas_pago)?item.fechas_pago.filter(Boolean):[];
        const meta=[
          dates.length?dates.map(formatDate_cor).join(' · '):'',
          text_cor(item&&item.factura,'')
        ].filter(Boolean).join(' · ');
        return `<div class="ccor-ec-payment-breakdown-row">
          <span><strong>${escapeHtml_cor(text_cor(item&&item.etiqueta,'Pago'))}</strong>${meta?`<small>${escapeHtml_cor(meta)}</small>`:''}</span>
          <b>${escapeHtml_cor(formatMoney_cor(item&&item.importe,currency))}</b>
        </div>`;
      }).join('')+`
      <div class="is-total">
        <span>Por cobrar</span>
        <b>${escapeHtml_cor(formatSaldoFinalHito_cor(row,currency))}</b>
      </div>`;

    popover.hidden=false;
    button.setAttribute('aria-expanded','true');

    const rect=button.getBoundingClientRect();
    const popoverRect=popover.getBoundingClientRect();
    const viewportWidth=window.innerWidth||document.documentElement?.clientWidth||1024;
    const viewportHeight=window.innerHeight||document.documentElement?.clientHeight||768;
    const left=Math.max(8,Math.min(rect.left,viewportWidth-popoverRect.width-8));
    let top=rect.bottom+7;
    if(top+popoverRect.height>viewportHeight-8) top=Math.max(8,rect.top-popoverRect.height-7);
    popover.style.left=left+'px';
    popover.style.top=top+'px';
  }

  function facturaIds_cor(row){
    const ids=Array.isArray(row&&row.ids_factura_cor)
      ? row.ids_factura_cor.map(Number).filter(Number.isInteger)
      : [];
    const primary=Number(row&&row.id_factura_cor);
    if(Number.isInteger(primary)&&!ids.includes(primary)) ids.unshift(primary);
    return ids;
  }

  function renderFacturasRows_cor(rows){
    if(!rows.length) return '<tr><td colspan="10" class="ccor-ec-table-empty">No hay Facturas relacionadas a este Estado de Cuenta.</td></tr>';
    return rows.map(row=>{
      const paid=number_cor(row&&row.importe_pagado) ?? number_cor(row&&row.pagado) ?? 0;
      const difference=number_cor(row&&row.saldo);
      const appliedTo=text_cor(row&&row.aplicado_a_condicion,'');
      return `
      <tr ${manualMode_cor()?`data-ccor-manual-factura="${escapeHtml_cor(row.id_factura_cor)}"`:''}>
        <td><b>${escapeHtml_cor(text_cor(row.factura))}</b>${row.es_provisional?' (Provisional)':''}</td>
        <td>${escapeHtml_cor(text_cor(row.tipo_concepto))}</td>
        <td class="ccor-ec-condition">${escapeHtml_cor(text_cor(row.concepto))}</td>
        <td>${escapeHtml_cor(formatDate_cor(row.fecha_factura))}</td>
        <td><b>${escapeHtml_cor(text_cor(row.moneda))}</b></td>
        <td class="ccor-ec-num">
          <button class="ccor-ec-total-button" type="button"
            data-factura-total-toggle
            data-factura-total-id="${escapeHtml_cor(String(row.id_factura_cor||row.factura||''))}"
            data-subtotal="${escapeHtml_cor(String(row.subtotal??''))}"
            data-iva="${escapeHtml_cor(String(row.iva??''))}"
            data-total="${escapeHtml_cor(String(row.total??''))}"
            data-currency="${escapeHtml_cor(String(row.moneda||''))}"
            aria-expanded="false">
            ${escapeHtml_cor(formatAmount_cor(row.total))}
          </button>
        </td>
        <td class="ccor-ec-num"><b>${escapeHtml_cor(formatAmount_cor(paid))}</b>${state.detail?.integral?.habilitado?'<small> · Aplicado '+escapeHtml_cor(formatAmount_cor(row.importe_cobertura))+'</small>':''}</td>
        <td class="ccor-ec-num ${appliedTo?'is-applied':'is-pending'}">
          ${appliedTo
            ? `<span class="ccor-ec-badge is-warn">Aplicado a ${escapeHtml_cor(appliedTo)}</span>`
            : (Number(row.saldo_a_favor)>0?`<span class="ccor-ec-badge is-ok">A favor ${escapeHtml_cor(formatAmount_cor(row.saldo_a_favor))}</span> · Pendiente ${escapeHtml_cor(formatAmount_cor(difference))}`:escapeHtml_cor(formatAmount_cor(difference)))}
        </td>
        <td><span class="ccor-ec-badge ${statusClass_cor(row.estatus_factura)}">${escapeHtml_cor(text_cor(row.estatus_factura))}</span></td>
        <td>${escapeHtml_cor(formatDate_cor(row.fecha_vencimiento))}</td>
        ${state.detail?.integral?.habilitado&&manualCanEdit_cor()?'<td><button type="button" class="ccor-f6-btn" data-factura-edit="'+escapeHtml_cor(row.id_factura_cor)+'">Editar</button> <button type="button" class="ccor-f6-btn" data-factura-remove="'+escapeHtml_cor(row.id_factura_cor)+'">Eliminar</button></td>':''}
      </tr>`;
    }).join('');
  }

  function renderFacturasSection_cor(detail){
    const rows=getFacturas_cor(detail);
    const readonly=isViewerReadonly_cor()||(manualReady_cor(detail)&&!manualCanEdit_cor(detail));
    return `
      <section class="ccor-ec-card ccor-ec-facturas-section">
        <div class="ccor-ec-facturas-head">
          <div><b>Facturas</b><span>Relación común para Hitos y Aditivas del Estado de Cuenta.</span></div>
          ${readonly?'':`<button id="ccor-ec-factura-nueva" class="ccor-ec-btn ccor-ec-btn-primary" type="button">+ Nueva factura</button>`}
        </div>
        <div id="ccor-ec-factura-status" class="ccor-ec-inline-status" aria-live="polite"></div>
        <div id="ccor-ec-factura-form" class="ccor-ec-factura-form" hidden>
          <label><span>Tipo</span><select id="ccor-ec-factura-tipo"><option value="HITO">Hito</option><option value="ADITIVA">Aditiva</option></select></label>
          <label class="is-wide"><span>Concepto</span><select id="ccor-ec-factura-concepto"></select></label>
          <label><span>Factura *</span><input id="ccor-ec-factura-folio" maxlength="150" autocomplete="off"></label>
          ${detail.integral?.habilitado?'<label><span>Provisional (sin folio definitivo)</span><input type="checkbox" id="ccor-ec-factura-provisional"></label>':''}
          <label><span>Fecha factura</span><input id="ccor-ec-factura-fecha" type="date"></label>
          <label><span>Moneda</span><input id="ccor-ec-factura-moneda" maxlength="3" readonly></label>
          <label><span>Subtotal</span><input id="ccor-ec-factura-subtotal" type="number" step="0.01"></label>
          <label><span>IVA</span><input id="ccor-ec-factura-iva" type="number" step="0.01"></label>
          <label><span>Total</span><input id="ccor-ec-factura-total" type="number" step="0.01" readonly></label>
          <label><span>Estatus factura</span><select id="ccor-ec-factura-estatus" ${detail.integral?.habilitado?'disabled':''}><option value="">Sin estatus</option><option value="No pagado">No pagado</option><option value="Pagado">Pagado</option></select></label>
          <label><span>Fecha vencimiento</span><input id="ccor-ec-factura-vencimiento" type="date"></label>
          <div class="ccor-ec-factura-form-actions"><button id="ccor-ec-factura-cancelar" class="ccor-ec-btn" type="button">Cancelar</button><button id="ccor-ec-factura-guardar" class="ccor-ec-btn ccor-ec-btn-primary" type="button">Guardar factura</button></div>
          <small class="ccor-ec-factura-note">${detail.integral?.habilitado?'El saldo cobrable se calcula sin IVA; la factura se cubre por pagos efectivos.':'El estatus de cobranza no se calcula automáticamente desde las asignaciones de Pagos.'}</small>
        </div>
        <div class="ccor-ec-table-wrap ccor-ec-facturas-wrap">
          <table class="ccor-ec-table ccor-ec-facturas-table" ${detail.integral?.habilitado?'data-ccor-integral-mode="1"':''} ${manualMode_cor(detail)?`data-ccor-manual-mode="1" data-ccor-manual-editable="${readonly?0:1}"`:''}>
            ${detail.integral?.habilitado?`<thead><tr><th>Factura</th><th>Tipo</th><th>Concepto</th><th>Fecha</th><th>Mon</th><th>Total factura con IVA</th><th>Recibido / Aplicado sin IVA</th><th>Diferencia</th><th>Estatus</th><th>Vencimiento</th>${manualCanEdit_cor(detail)?'<th>Acciones</th>':''}</tr></thead>`:'<thead><tr><th>Factura</th><th>Tipo</th><th>Concepto</th><th>Fecha</th><th>Mon</th><th>Total</th><th>Pagado</th><th>Diferencia</th><th>Estatus</th><th>Vencimiento</th></tr></thead>'}
            <tbody>${renderFacturasRows_cor(rows)}</tbody>
          </table>
        </div>
        <div id="ccor-ec-total-popover" class="ccor-ec-total-popover" role="dialog" aria-label="Desglose del total de la factura" hidden></div>
      </section>`;
  }


  function manualMode_cor(detail=state.detail){
    return detail?.pagos_manuales?.habilitado===true;
  }
  function manualReady_cor(detail=state.detail){
    return manualMode_cor(detail)&&detail.pagos_manuales.estructura_lista===true;
  }
  function manualCanEdit_cor(detail=state.detail){
    return manualReady_cor(detail)&&detail.pagos_manuales.puede_editar===true&&!isViewerReadonly_cor();
  }
  function manualCanPreview_cor(detail=state.detail){
    return manualMode_cor(detail)&&!manualReady_cor(detail)&&!isViewerReadonly_cor();
  }
  function manualInvoiceEligible_cor(row,detail=state.detail){
    if(manualReady_cor(detail))return row?.puede_recibir_pago===true;
    // Antes del corte solo se previsualiza; la API validara el saldo real.
    return Number(row?.saldo)>0 && ['MXN','USD','EUR'].includes(String(row?.moneda||'').toUpperCase())
      && !/^(PAGADO|CANCEL|ANUL|APLICADO)/i.test(String(row?.estatus_factura||'').trim());
  }
  function manualMovements_cor(detail=state.detail){
    return Array.isArray(detail?.pagos_manuales?.movimientos)?detail.pagos_manuales.movimientos:[];
  }
  function manualInvoice_cor(id){
    return getFacturas_cor(state.detail).find(row=>Number(row.id_factura_cor)===Number(id));
  }
  function manualToday_cor(){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{
      timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'
    }).formatToParts(new Date()).map(item=>[item.type,item.value]));
    return parts.year+'-'+parts.month+'-'+parts.day;
  }
  function renderManualPaymentsSection_cor(detail){
    const editable=manualCanEdit_cor(detail);
    const preview=manualCanPreview_cor(detail);
    const pending=!manualReady_cor(detail);
    const rows=manualMovements_cor(detail);
    const credits=new Map();
    getFacturas_cor(detail).forEach(row=>{
      const credit=number_cor(row.saldo_a_favor)||0;
      if(credit>0)credits.set(row.moneda,(credits.get(row.moneda)||0)+credit);
    });
    const body=rows.map(row=>`<tr data-ccor-manual-id="${escapeHtml_cor(row.id_rel_pago)}">
      <td><b>${escapeHtml_cor(text_cor(row.factura))}</b></td>
      <td class="ccor-ec-num">${escapeHtml_cor(formatAmount_cor(row.importe_aplicado))}${row.id_rel_pago_credito!=null&&Number(row.importe_cobertura)>0?' · Aplicación crédito '+escapeHtml_cor(formatAmount_cor(row.importe_cobertura)):''}</td>
      <td>${escapeHtml_cor(text_cor(row.moneda))}</td>
      <td>${escapeHtml_cor(formatDate_cor(row.fecha_pago))}${detail.integral?.habilitado&&row.fecha_pago>manualToday_cor()?' · Fecha futura (sin efecto al corte)':''}</td>
      <td>${escapeHtml_cor(text_cor(row.estatus_pago))}</td>
      <td>${row.tipo_cambio==null?'—':escapeHtml_cor(row.tipo_cambio+' · '+formatMoney_cor(row.importe_mxn,'MXN'))}</td>
      ${editable?`<td>${row.bloqueado!==false?'Histórico / revertido':`<div class="ccor-f6-actions">
        <button type="button" class="ccor-f6-btn" data-ccor-manual-edit="${escapeHtml_cor(row.id_rel_pago)}">Editar</button>
        <button type="button" class="ccor-f6-btn ccor-f6-btn-danger" data-ccor-manual-reverse="${escapeHtml_cor(row.id_rel_pago)}">Eliminar</button>
      </div>`}</td>`:''}
      </tr>`).join('');
    const available=getFacturas_cor(detail).some(row=>manualInvoiceEligible_cor(row,detail));
    return `<section class="ccor-ec-card ccor-ec-pagos-section">
      <div class="ccor-ec-facturas-head"><div><b>PAGOS</b><span>Pagos registrados directamente contra Facturas de este Estado de Cuenta.</span></div>
        ${editable||preview?`<button type="button" class="ccor-ec-btn ccor-ec-btn-primary" data-ccor-manual-open ${available||preview?'':'disabled'}>+ Crear nuevo</button>`:''}</div>
      ${pending?'<p class="ccor-ec-inline-status is-warn">Pendiente de migrar SQL: se conservan los saldos vigentes de Fuente y Facturas. El nuevo formulario está disponible para revisión, sin guardar pagos todavía.</p>':''}
      ${credits.size?`<p><b>Saldo a favor:</b> ${[...credits].map(([currency,value])=>escapeHtml_cor(formatMoney_cor(value,currency)+' '+currency)).join(' · ')}</p>`:''}
      ${detail.integral?.habilitado&&editable&&detail.integral.creditos.length?`<div class="ccor-ec-factura-form">
        <label><span>Crédito de origen</span><select id="ccor-ec-credit-source">${detail.integral.creditos.map(c=>'<option value="'+escapeHtml_cor(c.id_rel_pago)+'">'+escapeHtml_cor(c.factura+' · '+formatMoney_cor(c.disponible,c.moneda)+' '+c.moneda)+'</option>').join('')}</select></label>
        <label><span>Factura destino</span><select id="ccor-ec-credit-dest"><option value="">Selecciona...</option>${getFacturas_cor(detail).filter(f=>f.puede_recibir_pago).map(f=>'<option value="'+escapeHtml_cor(f.id_factura_cor)+'">'+escapeHtml_cor(f.factura+' · '+f.concepto+' · '+f.moneda)+'</option>').join('')}</select></label>
        <label><span>Importe sin IVA</span><input type="number" min="0.01" step="0.01" id="ccor-ec-credit-amount"></label>
        <button type="button" class="ccor-ec-btn" data-credit-apply>Aplicar saldo a favor</button>
        <button type="button" class="ccor-ec-btn" data-credit-refund>Registrar devolución</button>
      </div>`:''}
      <div id="ccor-ec-pago-status" class="ccor-ec-inline-status" aria-live="polite"></div>
      <form id="ccor-ec-manual-form" class="ccor-ec-factura-form" hidden></form>
      <div class="ccor-ec-table-wrap ccor-ec-pagos-wrap"><table class="ccor-ec-table ccor-ec-pagos-manuales-table">
        ${detail.integral?.habilitado?'<thead><tr><th>Factura</th><th>Valor sin IVA</th><th>Mon</th><th>Fecha de Pago</th><th>Estatus</th><th>TDC</th>':'<thead><tr><th>Factura</th><th>Valor</th><th>Mon</th><th>Fecha de Pago</th><th>Estatus</th><th>TDC</th>'}${editable?'<th>Acciones</th>':''}</tr></thead>
        <tbody>${body||`<tr><td colspan="${editable?7:6}" class="ccor-ec-table-empty">${pending?'Historial pendiente de migración.':'Sin pagos registrados.'}</td></tr>`}</tbody>
      </table></div></section>`;
  }
  function closeManualForm_cor(){
    const form=document.getElementById('ccor-ec-manual-form');
    if(form&&!state.paymentSaving){form.hidden=true;form.innerHTML='';}
  }
  function syncManualTdc_cor(){
    const form=document.getElementById('ccor-ec-manual-form');
    if(!form||form.hidden||form.dataset.mode==='revertir')return;
    const invoice=manualInvoice_cor(form.querySelector('[name=factura]')?.value);
    const currency=invoice?.moneda||'';
    const code=form.querySelector('[data-manual-moneda]');
    if(code)code.textContent=currency;
    const check=form.querySelector('[name=tdc]');
    const field=form.querySelector('[name=tipo_cambio]');
    const checkLabel=form.querySelector('[data-manual-tdc-label]');
    const fieldLabel=form.querySelector('[data-manual-tdc-field]');
    if(!check||!field||!checkLabel||!fieldLabel)return;
    const usd=currency==='USD';
    checkLabel.hidden=!usd;check.disabled=!usd;
    if(!usd)check.checked=false;
    const enabled=usd&&check.checked;
    fieldLabel.hidden=!enabled;field.disabled=!enabled;field.required=enabled;
    if(!enabled)field.value='';
  }
  function openManualForm_cor({facturaId=null,pagoId=null,reverse=false}={}){
    const editable=manualCanEdit_cor();
    const preview=manualCanPreview_cor();
    if((!editable&&!preview)||state.paymentSaving||(!editable&&(pagoId!=null||reverse)))return;
    const form=document.getElementById('ccor-ec-manual-form');
    if(!form)return;
    const movement=pagoId==null?null:manualMovements_cor().find(row=>Number(row.id_rel_pago)===Number(pagoId));
    if(pagoId!=null&&(!movement||movement.bloqueado!==false))return;
    if(reverse&&!movement)return;
    if(movement)facturaId=movement.id_factura_cor;
    const selected=manualInvoice_cor(facturaId);
    if(movement&&!selected)return;
    const candidates=movement?[selected]:getFacturas_cor(state.detail).filter(row=>manualInvoiceEligible_cor(row));
    if((!candidates.length&&!preview)||(!movement&&facturaId!=null&&!candidates.some(row=>Number(row.id_factura_cor)===Number(facturaId))))return;
    form.dataset.mode=reverse?'revertir':movement?'editar':'crear';
    form.dataset.pagoId=movement?String(movement.id_rel_pago):'';
    form.dataset.facturaId=movement?String(movement.id_factura_cor):'';
    if(reverse){
      form.innerHTML=`<div class="is-wide"><b>Revertir pago · ${escapeHtml_cor(movement.factura)}</b><p>Se conserva el pago original. Nuevo movimiento: ${escapeHtml_cor(formatMoney_cor(-Number(movement.importe_aplicado),movement.moneda))}</p></div>
        <label><span>Estatus</span><select name="estatus_pago" required><option value="">Seleccionar...</option><option value="Cancelado">Cancelado</option><option value="Devuelto">Devuelto</option></select></label>
        <div class="ccor-ec-factura-form-actions"><button type="button" class="ccor-ec-btn" data-ccor-manual-close>Volver</button><button class="ccor-ec-btn ccor-ec-btn-primary" type="submit">Confirmar</button></div>`;
    }else{
      const options=candidates.map(row=>`<option value="${escapeHtml_cor(row.id_factura_cor)}"${Number(row.id_factura_cor)===Number(facturaId)?' selected':''}>${escapeHtml_cor(text_cor(row.factura)+' · '+text_cor(row.concepto,'')+' · '+text_cor(row.moneda)+' · Pendiente '+formatAmount_cor(row.saldo))}</option>`).join('');
      form.innerHTML=`<label class="is-wide"><span>Factura *</span><select name="factura" required ${movement?'disabled':''}><option value="">Seleccionar factura...</option>${options}</select></label>
        <label><span>Valor (<span data-manual-moneda></span>) *</span><input name="importe_aplicado" type="number" step="0.01" min="0.01" required value="${escapeHtml_cor(movement?.importe_aplicado??'')}"></label>
        <label><span>Fecha de Pago *</span><input name="fecha_pago" type="date" required max="${manualToday_cor()}" value="${escapeHtml_cor(movement?.fecha_pago||manualToday_cor())}"></label>
        <label><span>Estatus *</span><select name="estatus_pago" required><option value="">Seleccionar...</option>${['Parcial','Pagado'].map(value=>`<option value="${value}"${movement?.estatus_pago===value?' selected':''}>${value}</option>`).join('')}</select></label>
        <label data-manual-tdc-label hidden><span>TDC</span><input type="checkbox" name="tdc" ${movement?.tipo_cambio!=null?'checked':''}></label>
        <label data-manual-tdc-field hidden><span>Tipo de cambio (MXN/USD)</span><input name="tipo_cambio" type="number" min="0.000001" step="0.000001" value="${escapeHtml_cor(movement?.tipo_cambio??'')}"></label>
        <div class="ccor-ec-factura-form-actions"><button type="button" class="ccor-ec-btn" data-ccor-manual-close>Cancelar</button><button type="submit" class="ccor-ec-btn ccor-ec-btn-primary" ${editable?'':'disabled'}>Guardar</button></div>${preview?'<small class="ccor-ec-factura-note">El guardado estará disponible al completar la migración SQL y validar el permiso de edición.</small>':''}`;
    }
    form.hidden=false;
    syncManualTdc_cor();
    form.scrollIntoView?.({block:'nearest'});
    form.querySelector('select:not([disabled]),input:not([disabled])')?.focus();
  }
  async function saveManualForm_cor(form){
    if(!manualCanEdit_cor()||state.paymentSaving||!form.reportValidity())return;
    const mode=form.dataset.mode;
    if(!['crear','editar','revertir'].includes(mode))return;
    const invoiceId=Number(form.dataset.facturaId||form.querySelector('[name=factura]')?.value);
    const invoice=manualInvoice_cor(invoiceId);
    if(!invoice||(mode==='crear'&&!manualInvoiceEligible_cor(invoice)))return;
    const ppns=String(state.detail?.proyecto?.ppns||'');
    if(!ppns)return;
    const payload={estatus_pago:form.querySelector('[name=estatus_pago]')?.value};
    if(mode!=='revertir'){
      payload.importe_aplicado=form.querySelector('[name=importe_aplicado]')?.value;
      payload.fecha_pago=form.querySelector('[name=fecha_pago]')?.value;
      payload.tipo_cambio=invoice.moneda==='USD'&&form.querySelector('[name=tdc]')?.checked
        ?form.querySelector('[name=tipo_cambio]')?.value:null;
    }
    let path=LIST_PATH+'/'+encodeURIComponent(ppns)+'/facturas/'+invoiceId+'/pagos-manuales';
    if(mode!=='crear')path+='/'+Number(form.dataset.pagoId);
    if(mode==='revertir')path+='/revertir';
    state.paymentSaving=true;
    const submit=form.querySelector('[type=submit]');
    if(submit)submit.disabled=true;
    setPagoStatus_cor('Guardando pago...','loading');
    try{
      await apiRequest_cor(path,{method:mode==='editar'?'PUT':'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload),dedupe:false});
      window.ManttoHttp?.invalidate?.(LIST_PATH+'/'+encodeURIComponent(ppns));
      window.ManttoHttp?.invalidate?.('/api/cobranza-cor/pagos/conciliacion');
      if(isActive_cor()&&String(state.selectedPpns||'').toUpperCase()===ppns.toUpperCase())await loadDetail_cor(ppns,{force:true});
    }catch(error){
      if(isActive_cor()&&String(state.selectedPpns||'').toUpperCase()===ppns.toUpperCase())setPagoStatus_cor(text_cor(error?.message,'No fue posible guardar el pago.'),'error');
    }finally{state.paymentSaving=false;if(submit)submit.disabled=false;}
  }

  // Seccion E01: usar exclusivamente el saldo de fondo conciliado por la API.
  // No reconstruir importes desde pagos o porcentajes en el navegador.
  function renderFondoGarantiaSection_cor(detail){
    if(detail?.seccion_d!==true)return '';
    const rows=getMovements_cor(detail).filter(row=>row.seccion_d===true&&row.es_parcial_integrado!==true&&row.fondo_garantia===true);
    if(detail.integral?.habilitado)rows.push(...(detail.aditivas||[]).filter(a=>a.fondo_garantia).map(a=>({...a,condicion:'Aditiva '+(a.no_cot||a.id_aditiva_cor)})));
    const totals=new Map();
    for(const row of rows){
      const c=String(row.moneda||'').trim().toUpperCase();
      if(!/^(MXN|USD|EUR)$/.test(c))continue;
      const bucket=totals.get(c)||{importe:0,pendiente:0,sinImporte:false,sinPendiente:false};
      for(const [key,missing,field] of [['importe','sinImporte','fondo_garantia_importe'],['pendiente','sinPendiente','fondo_garantia_pendiente']]){
        const v=number_cor(row[field]);
        if(v===null||!Number.isSafeInteger(Math.round(v*100)))bucket[missing]=true;
        else{const sum=bucket[key]+Math.round(v*100);if(!Number.isSafeInteger(sum))bucket[missing]=true;else bucket[key]=sum;}
      }
      totals.set(c,bucket);
    }
    const body=rows.map(row=>'<tr><td>'+escapeHtml_cor(text_cor(row.condicion))+'</td><td>'+escapeHtml_cor(text_cor(row.moneda))+'</td><td>'+escapeHtml_cor(formatPercent_cor(row.porcentaje_fondo_garantia))+'</td><td class="ccor-ec-num">'+escapeHtml_cor(formatAmount_cor(row.fondo_garantia_importe))+'</td><td class="ccor-ec-num is-pending">'+escapeHtml_cor(formatAmount_cor(row.fondo_garantia_pendiente))+'</td></tr>').join('');
    const footer=[...totals].map(([c,b])=>'<tr class="ccor-ec-total-row"><td colspan="3">TOTAL '+escapeHtml_cor(c)+'</td><td class="ccor-ec-num">'+escapeHtml_cor(formatAmount_cor(b.sinImporte?null:b.importe/100))+'</td><td class="ccor-ec-num is-pending">'+escapeHtml_cor(formatAmount_cor(b.sinPendiente?null:b.pendiente/100))+'</td></tr>').join('');
    return '<section class="ccor-ec-card ccor-ec-fondo-section"><div class="ccor-ec-account-title">FONDO DE GARANTÍA</div><p class="ccor-ec-muted" style="padding:0 12px">Retenciones activas por hito, sin duplicar sus parcialidades. Al liberar una retención deja de aparecer aquí y su saldo pasa a cobranza. Totales separados por moneda; sin sumar monedas no identificadas.</p>'+
      '<div class="ccor-ec-table-wrap"><table class="ccor-ec-table ccor-ec-detail-table"><thead><tr><th>Hito</th><th>Moneda</th><th>Retención %</th><th>Fondo pactado / aplicado</th><th>Fondo pendiente</th></tr></thead><tbody>'+
      (body||'<tr><td colspan="5" class="ccor-ec-table-empty">Sin fondos de garantía activos.</td></tr>')+footer+'</tbody></table></div></section>';
  }

  function renderPagosSection_cor(detail){
    if(manualMode_cor(detail))return renderManualPaymentsSection_cor(detail);
    const pagos=getPagos_cor(detail);
    const facturas=getFacturas_cor(detail);
    const ocupadas=new Set((Array.isArray(detail&&detail.relaciones_pagos)?detail.relaciones_pagos:[])
      .map(row=>Number(row&&row.id_factura_cor)));
    const readonly=isViewerReadonly_cor();
    const facturasById=new Map();
    facturas.forEach(row=>facturaIds_cor(row).forEach(id=>facturasById.set(id,row)));
    const disponibles=facturas.filter(row=>
      !facturaIds_cor(row).some(id=>ocupadas.has(id))
    );
    const body=pagos.length?pagos.map(pago=>{
      const idPago=Number(pago.id_pago_cor);
      const asignadas=Array.isArray(pago.facturas)?pago.facturas:[];
      const links=asignadas.map(relacion=>{
        const idFactura=Number(relacion.id_factura_cor);
        const factura=facturasById.get(idFactura);
        const label=factura?`${text_cor(factura.factura)} · ${text_cor(factura.tipo_concepto)}`:`Factura #${idFactura}`;
        return `<div class="ccor-ec-pago-link" data-pago-link="${idFactura}">
          <span>${escapeHtml_cor(label)}</span>
          ${readonly?`<b>${escapeHtml_cor(formatAmount_cor(relacion.importe_aplicado))}</b>`:`
            <input type="number" min="0.01" step="0.01" value="${escapeHtml_cor(relacion.importe_aplicado)}" data-pago-importe="${idFactura}" aria-label="Importe aplicado a ${escapeHtml_cor(label)}">
            <button type="button" data-pago-guardar="${idFactura}" aria-label="Guardar importe de ${escapeHtml_cor(label)}">Guardar</button>
            <button type="button" data-pago-quitar="${idFactura}" aria-label="Quitar ${escapeHtml_cor(label)}">Quitar</button>`}
        </div>`;
      }).join('');
      const facturaOrigenKey=paymentMatchKey_cor(pago.no_factura);
      const disponiblesPago=disponibles.filter(factura=>facturaOrigenKey&&paymentMatchKey_cor(factura.factura)===facturaOrigenKey);
      const options=disponiblesPago.map(factura=>`<option value="${escapeHtml_cor(factura.id_factura_cor)}">${escapeHtml_cor(text_cor(factura.factura))} · ${escapeHtml_cor(text_cor(factura.tipo_concepto))} · ${escapeHtml_cor(text_cor(factura.concepto))}</option>`).join('');
      return `<tr data-pago-id="${idPago}">
        <td><b>${escapeHtml_cor(idPago)}</b></td>
        <td>${escapeHtml_cor(text_cor(pago.complemento_pago))}</td>
        <td>${escapeHtml_cor(formatDate_cor(pago.fecha_pago))}</td>
        <td class="ccor-ec-num">${escapeHtml_cor(formatAmount_cor(pago.importe_complemento_pago===null?null:Math.abs(Number(pago.importe_complemento_pago))))}</td>
        <td class="ccor-ec-pago-facturas">
          <div class="ccor-ec-pago-links">${links}</div>
          ${readonly?'':`<div class="ccor-ec-pago-add">
            <select data-pago-factura aria-label="Elegir Factura para Pago ${idPago}" ${disponiblesPago.length?'':'disabled'}><option value="">${disponiblesPago.length?'Elegir factura...':'Sin factura coincidente'}</option>${options}</select>
            <input type="number" min="0.01" step="0.01" data-pago-nuevo-importe placeholder="Importe aplicado" aria-label="Importe aplicado para Pago ${idPago}" ${disponiblesPago.length?'':'disabled'}>
            <button type="button" data-pago-agregar ${disponiblesPago.length?'':'disabled'}>Agregar</button>
          </div>`}
        </td>
        <td><span class="ccor-ec-badge ${asignadas.length?'is-ok':'is-warn'}">${asignadas.length?'Alineado':'Pendiente'}</span></td>
      </tr>`;
    }).join(''):'<tr><td colspan="6" class="ccor-ec-table-empty">No hay Pagos relacionados con este proyecto. Asígnalos desde el módulo de Pagos.</td></tr>';
    return `<section class="ccor-ec-card ccor-ec-pagos-section">
      <div class="ccor-ec-facturas-head"><div><b>PAGOS</b><span>Se muestran los Pagos alineados al proyecto; después pueden relacionarse con sus Facturas.</span></div></div>
      <div id="ccor-ec-pago-status" class="ccor-ec-inline-status" aria-live="polite"></div>
      <div class="ccor-ec-table-wrap ccor-ec-pagos-wrap"><table class="ccor-ec-table ccor-ec-pagos-table">
        <thead><tr><th>ID Pago</th><th>Complemento Pago</th><th>Fecha Pago</th><th>Importe</th><th>Factura</th><th>Estado</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>
    </section>`;
  }

  function setPagoStatus_cor(message,kind){
    const node=document.getElementById('ccor-ec-pago-status');
    if(!node) return;
    node.className='ccor-ec-inline-status'+(kind?' is-'+kind:'');
    node.textContent=message||'';
  }

  async function savePagoFactura_cor(idPago,idFactura,importe,method){
    if(state.paymentSaving||isViewerReadonly_cor()) return false;
    if(!Number.isInteger(idPago)||idPago<=0||!Number.isInteger(idFactura)||idFactura<=0) return false;
    const amount=String(importe===null||importe===undefined?'':importe).trim();
    if(method!=='DELETE'&&(!/^\d+(?:\.\d{1,2})?$/.test(amount)||Number(amount)<=0)){
      setPagoStatus_cor('Captura un importe aplicado positivo, con hasta dos decimales.','error');
      return false;
    }
    const ppns=String(state.detail&&state.detail.proyecto&&state.detail.proyecto.ppns||state.selectedPpns||'').trim();
    const path=LIST_PATH+'/'+encodeURIComponent(ppns)+'/pagos/'+idPago+'/facturas/'+idFactura;
    state.paymentSaving=true;
    setPagoStatus_cor('Guardando asignación...','loading');
    try{
      await apiRequest_cor(path,{method,headers:{'Content-Type':'application/json','Accept':'application/json'},
        ...(method==='DELETE'?{}:{body:JSON.stringify({importe_aplicado:Number(amount)})}),dedupe:false});
      if(window.ManttoHttp&&typeof window.ManttoHttp.invalidate==='function') window.ManttoHttp.invalidate(LIST_PATH+'/'+encodeURIComponent(ppns));
      await loadDetail_cor(ppns,{force:true});
      return true;
    }catch(error){
      setPagoStatus_cor(text_cor(error&&error.message,'No fue posible guardar la asignación.'),'error');
      return false;
    }finally{
      state.paymentSaving=false;
    }
  }

  function setFacturaStatus_cor(message,kind){
    const node=document.getElementById('ccor-ec-factura-status');
    if(!node) return;
    node.className='ccor-ec-inline-status'+(kind?' is-'+kind:'');
    node.textContent=message||'';
  }

  function selectedFacturaConcept_cor(){
    const type=String(document.getElementById('ccor-ec-factura-tipo')?.value||'HITO').toUpperCase();
    const id=Number(document.getElementById('ccor-ec-factura-concepto')?.value);
    return getFacturaCatalog_cor(type).find(row=>Number(row&&row.id_concepto)===id)||null;
  }

  function syncFacturaTotal_cor(){
    const subtotal=nullableNumberFromInput_cor(document.getElementById('ccor-ec-factura-subtotal')?.value);
    const iva=nullableNumberFromInput_cor(document.getElementById('ccor-ec-factura-iva')?.value);
    const total=document.getElementById('ccor-ec-factura-total');
    if(!total) return;
    total.value=subtotal===null&&iva===null?'':String(Math.round((((subtotal||0)+(iva||0))+Number.EPSILON)*100)/100);
  }

  function prefillFacturaConcept_cor(){
    const concept=selectedFacturaConcept_cor();
    const moneda=document.getElementById('ccor-ec-factura-moneda');
    const subtotal=document.getElementById('ccor-ec-factura-subtotal');
    const iva=document.getElementById('ccor-ec-factura-iva');
    if(moneda) moneda.value=String(concept&&concept.moneda||'');
    if(subtotal) subtotal.value=concept&&concept.subtotal!==null&&concept.subtotal!==undefined?String(concept.subtotal):'';
    if(iva) iva.value=concept&&concept.iva!==null&&concept.iva!==undefined?String(concept.iva):'';
    syncFacturaTotal_cor();
  }

  function syncFacturaConceptOptions_cor(){
    const type=String(document.getElementById('ccor-ec-factura-tipo')?.value||'HITO').toUpperCase();
    const select=document.getElementById('ccor-ec-factura-concepto');
    if(!select) return;
    const rows=getFacturaCatalog_cor(type).filter(row=>row.puede_facturar!==false||state.editFacturaId);
    select.innerHTML='<option value="">Selecciona...</option>'+rows.map(row=>`<option value="${escapeHtml_cor(row.id_concepto)}">${escapeHtml_cor(text_cor(row.label))}</option>`).join('');
    prefillFacturaConcept_cor();
  }

  function openFacturaForm_cor(editId=null){
    const form=document.getElementById('ccor-ec-factura-form');
    if(!form||isViewerReadonly_cor()) return;
    state.editFacturaId=editId;
    form.hidden=false;
    setFacturaStatus_cor('','');
    const row=editId?manualInvoice_cor(editId):null;
    const set=(name,value)=>{const el=document.getElementById('ccor-ec-factura-'+name);if(el)el.value=value??'';};
    const type=document.getElementById('ccor-ec-factura-tipo'),concept=document.getElementById('ccor-ec-factura-concepto');
    type.disabled=concept.disabled=!!row;
    if(row)type.value=row.tipo_concepto;
    syncFacturaConceptOptions_cor();
    const provisional=document.getElementById('ccor-ec-factura-provisional');
    if(provisional)provisional.checked=!!row?.es_provisional;
    if(row){
      concept.value=row.tipo_concepto==='HITO'?row.id_fuente_cor:row.id_aditiva_cor;
      set('folio',row.factura);set('fecha',row.fecha_factura);set('moneda',row.moneda);
      set('subtotal',row.subtotal);set('iva',row.iva);set('vencimiento',row.fecha_vencimiento);syncFacturaTotal_cor();
    }else{set('folio','');set('fecha','');set('vencimiento','');}
  }

  function closeFacturaForm_cor(){
    const form=document.getElementById('ccor-ec-factura-form');
    if(form) form.hidden=true;
    state.editFacturaId=null;
    setFacturaStatus_cor('','');
  }

  async function saveFactura_cor(){
    if(state.invoiceSaving||isViewerReadonly_cor()) return false;
    const type=String(document.getElementById('ccor-ec-factura-tipo')?.value||'').toUpperCase();
    const idConcepto=Number(document.getElementById('ccor-ec-factura-concepto')?.value);
    const factura=String(document.getElementById('ccor-ec-factura-folio')?.value||'').trim();
    if(!['HITO','ADITIVA'].includes(type)){setFacturaStatus_cor('Selecciona Hito o Aditiva.','error');return false;}
    if(!Number.isInteger(idConcepto)||idConcepto<=0){setFacturaStatus_cor('Selecciona el concepto relacionado.','error');return false;}
    const provisional=document.getElementById('ccor-ec-factura-provisional')?.checked===true;
    if(!factura&&!provisional){setFacturaStatus_cor('Captura la Factura o selecciona Provisional.','error');return false;}
    const payload={
      tipo_concepto:type,
      id_concepto:idConcepto,
      factura,es_provisional:provisional,
      fecha_factura:String(document.getElementById('ccor-ec-factura-fecha')?.value||'').trim()||null,
      subtotal:nullableNumberFromInput_cor(document.getElementById('ccor-ec-factura-subtotal')?.value),
      iva:nullableNumberFromInput_cor(document.getElementById('ccor-ec-factura-iva')?.value),
      total:nullableNumberFromInput_cor(document.getElementById('ccor-ec-factura-total')?.value),
      estatus_factura:String(document.getElementById('ccor-ec-factura-estatus')?.value||'').trim()||null,
      fecha_vencimiento:String(document.getElementById('ccor-ec-factura-vencimiento')?.value||'').trim()||null
    };
    state.invoiceSaving=true;
    const button=document.getElementById('ccor-ec-factura-guardar');
    if(button){button.disabled=true;button.textContent='Guardando...';}
    setFacturaStatus_cor('Guardando Factura...','loading');
    try{
      const ppns=String(state.detail&&state.detail.proyecto&&state.detail.proyecto.ppns||state.selectedPpns||'').trim();
      await apiRequest_cor(LIST_PATH+'/'+encodeURIComponent(ppns)+'/facturas'+(state.editFacturaId?'/'+encodeURIComponent(state.editFacturaId):''),{method:state.editFacturaId?'PUT':'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload),dedupe:false});
      if(window.ManttoHttp&&typeof window.ManttoHttp.invalidate==='function') window.ManttoHttp.invalidate(LIST_PATH+'/'+encodeURIComponent(ppns));
      state.editFacturaId=null;
      await loadDetail_cor(ppns,{force:true});
      return true;
    }catch(error){
      setFacturaStatus_cor(text_cor(error&&error.message,'No fue posible guardar la Factura.'),'error');
      return false;
    }finally{
      state.invoiceSaving=false;
      if(button){button.disabled=false;button.textContent='Guardar factura';}
    }
  }

  async function mutateIntegral_cor(path,method,payload,status){
    if(!manualCanEdit_cor()||!state.detail?.integral?.habilitado||state.paymentSaving||state.invoiceSaving)return;
    state.paymentSaving=true;
    const ppns=String(state.detail.proyecto.ppns);
    try{
      await apiRequest_cor(LIST_PATH+'/'+encodeURIComponent(ppns)+path,{method,headers:{'Content-Type':'application/json','Accept':'application/json'},...(payload?{body:JSON.stringify(payload)}:{}),dedupe:false});
      if(window.ManttoHttp?.invalidate)window.ManttoHttp.invalidate(LIST_PATH+'/'+encodeURIComponent(ppns));
      await loadDetail_cor(ppns,{force:true});
    }catch(error){status(text_cor(error.message,'No se pudo guardar.'),'error');}
    finally{state.paymentSaving=false;}
  }
  function creditAction_cor(refund){
    const source=document.getElementById('ccor-ec-credit-source'),dest=document.getElementById('ccor-ec-credit-dest'),value=document.getElementById('ccor-ec-credit-amount');
    const credit=state.detail.integral.creditos.find(c=>String(c.id_rel_pago)===source?.value);
    const target=refund?credit?.id_factura_cor:Number(dest?.value);
    const amount=String(value?.value||'');
    if(!credit||!target||!(Number(amount)>0)||Number(amount)>credit.disponible){setPagoStatus_cor('Selecciona crédito, destino e importe válido.','error');return;}
    const f=manualInvoice_cor(target);
    if(!refund&&(!f||f.moneda!==credit.moneda||!f.puede_recibir_pago||Number(amount)>f.saldo)){setPagoStatus_cor('El destino debe tener saldo suficiente y la misma moneda.','error');return;}
    if(!window.confirm((refund?'¿Confirmar devolución de ':'¿Autorizar aplicación de ')+amount+' '+credit.moneda+'?'))return;
    mutateIntegral_cor('/facturas/'+encodeURIComponent(target)+(refund?'/devolver-credito':'/aplicar-credito'),'POST',{id_rel_pago_credito:credit.id_rel_pago,importe:amount,autorizado:true},setPagoStatus_cor);
  }

  function renderDetail_cor(){
    const root = state.root;
    const detail = state.detail;

    if(!root || !detail){
      return;
    }

    const project = detail.proyecto || {};
    const quality = detail.calidad || {};

    const movements =
      applyFuenteRules_cor(detail);

    const summaryItems =
      detail.seccion_d===true ? getSummaryItems_cor(detail) : buildFrontendSummary_cor(movements);

    const supplyRows =
      movements.filter(
        row => isKnownForeign_cor(
          row && row.moneda
        )
      );

    const installationRows =
      movements.filter(
        row => isMxn_cor(
          row && row.moneda
        )
      );

    const unknownRows =
      movements.filter(
        row =>
          !isKnownForeign_cor(
            row && row.moneda
          )
          &&
          !isMxn_cor(
            row && row.moneda
          )
      );

    const years = [
      ...new Set(
        movements
          .map(
            row => number_cor(
              row && row.anio_proyecto
            )
          )
          .filter(
            value => value !== null
          )
      )
    ]
      .sort((a,b) => b-a)
      .join(' - ');

    const currencies =
      summaryItems
        .map(
          item => text_cor(
            item && item.moneda,
            ''
          )
        )
        .filter(Boolean)
        .join(' - ');

    state.view = 'detail';

    root.innerHTML = `
      <div class="ccor-ec-page ccor-ec-detail-page">

        <div class="ccor-ec-detail-toolbar">

          <span>
            Fecha de consulta:
            <b>${escapeHtml_cor(
              formatDateTimeNow_cor()
            )}</b>
          </span>

        </div>

        <section class="ccor-ec-detail-title">

          <div>

            <p class="ccor-ec-eyebrow">
              Cobranza · Corellian
            </p>

            <h1>
              Estado de Cuenta
            </h1>

          </div>

          <div class="ccor-ec-hero-actions">
            ${detail.integral?.cerrado?'<span class="ccor-ec-badge is-ok">Cerrado · solo consulta</span>':detail.integral?.habilitado&&manualCanEdit_cor(detail)?'<button type="button" class="ccor-ec-btn" data-estado-cerrar '+(detail.integral.motivos_cierre.length?'disabled':'')+'>Cerrar Estado de Cuenta</button>':''}
            ${manualReady_cor(detail)&&!manualCanEdit_cor(detail)?'':`<button id="ccor-ec-edit class="ccor-ec-btn ccor-ec-btn-primary" type="button">Editar</button>`}
            <span
              class="ccor-ec-badge ${statusClass_cor(project.contractual)}"
            >
              ${escapeHtml_cor(
                text_cor(project.contractual)
              )}
            </span>
          </div>

        </section>


        ${detail.integral?.habilitado&&!detail.integral.cerrado&&detail.integral.motivos_cierre.length?`<details class="ccor-ec-card"><summary>Validaciones de cierre pendientes (${detail.integral.motivos_cierre.length})</summary><ul>${detail.integral.motivos_cierre.map(r=>'<li>'+escapeHtml_cor(r)+'</li>').join('')}</ul></details>`:''}
        <section class="ccor-ec-card ccor-ec-project-header">

          <div>
            <span>Proyecto</span>
            <b>${escapeHtml_cor(
              text_cor(project.proyecto)
            )}</b>
          </div>

          <div>
            <span>PPNS</span>
            <b>${escapeHtml_cor(
              text_cor(project.ppns)
            )}</b>
          </div>

          <div>
            <span>Cliente</span>
            <b>${escapeHtml_cor(
              text_cor(project.cliente)
            )}</b>
          </div>

          <div>
            <span>Contractual</span>
            <b>${escapeHtml_cor(
              text_cor(project.contractual)
            )}</b>
          </div>

          <div>
            <span>Año</span>
            <b>${escapeHtml_cor(
              years || '—'
            )}</b>
          </div>

        </section>


        <section class="ccor-ec-summary-grid">

          <article
            class="ccor-ec-card ccor-ec-summary-card is-supply"
          >

            <div class="ccor-ec-summary-title">

              <div>
                <span class="ccor-ec-summary-icon">
                  ◎
                </span>

                <b>
                  SUMINISTRO
                </b>
              </div>

              <small>
                Moneda extranjera
              </small>

            </div>

            ${renderSupplySummary_cor(
              summaryItems
            )}

          </article>


          <article
            class="ccor-ec-card ccor-ec-summary-card is-installation"
          >

            <div class="ccor-ec-summary-title">

              <div>
                <span class="ccor-ec-summary-icon">
                  ⌁
                </span>

                <b>
                  INSTALACIÓN
                </b>
              </div>

              <small>
                Moneda nacional · MXN
              </small>

            </div>

            ${renderInstallationSummary_cor(
              summaryItems
            )}

          </article>

        </section>


        ${renderAccountTable_cor(
          'SUMINISTRO',
          'supply',
          supplyRows,
          summaryItems
        )}


        ${renderAccountTable_cor(
          'INSTALACIÓN',
          'installation',
          installationRows,
          summaryItems
        )}


        <div id="ccor-ec-payment-popover" class="ccor-ec-total-popover ccor-ec-payment-popover" role="dialog" aria-label="Desglose de pagos del hito" hidden></div>

        ${renderAditivasSection_cor(detail)}

        ${renderUnknownCurrency_cor(
          unknownRows
        )}

        ${renderFacturasSection_cor(detail)}

        ${renderPagosSection_cor(detail)}

        ${renderFondoGarantiaSection_cor(detail)}

        <section class="ccor-ec-info-grid">

          <article class="ccor-ec-card ccor-ec-info-card">

            <h3>
              Información de FUENTE
            </h3>

            <dl>

              <div>
                <dt>Proyecto</dt>
                <dd>
                  ${escapeHtml_cor(
                    text_cor(project.proyecto)
                  )}
                </dd>
              </div>

              <div>
                <dt>PPNS</dt>
                <dd>
                  ${escapeHtml_cor(
                    text_cor(project.ppns)
                  )}
                </dd>
              </div>

              <div>
                <dt>Cliente</dt>
                <dd>
                  ${escapeHtml_cor(
                    text_cor(project.cliente)
                  )}
                </dd>
              </div>

              <div>
                <dt>Año</dt>
                <dd>
                  ${escapeHtml_cor(
                    years || '—'
                  )}
                </dd>
              </div>

            </dl>

          </article>


          <article class="ccor-ec-card ccor-ec-info-card">

            <h3>
              Estado de Cuenta
            </h3>

            <dl>

              <div>
                <dt>Contractual</dt>
                <dd>
                  ${escapeHtml_cor(
                    text_cor(project.contractual)
                  )}
                </dd>
              </div>

              <div>
                <dt>Monedas</dt>
                <dd>
                  ${escapeHtml_cor(
                    currencies || '—'
                  )}
                </dd>
              </div>

              <div>
                <dt>Movimientos</dt>
                <dd>
                  ${escapeHtml_cor(
                    formatInteger_cor(
                      movements.length
                    )
                  )}
                </dd>
              </div>

              <div>
                <dt>Estado</dt>
                <dd>
                  ${
                    quality.tiene_estado_cuenta
                      ? 'Disponible'
                      : 'Sin movimientos'
                  }
                </dd>
              </div>

            </dl>

          </article>


          <article class="ccor-ec-card ccor-ec-info-card">

            <h3>
              Movimientos de FUENTE
            </h3>

            <dl>

              <div>
                <dt>Total</dt>
                <dd>
                  ${escapeHtml_cor(
                    formatInteger_cor(
                      movements.length
                    )
                  )}
                </dd>
              </div>

              <div>
                <dt>Suministro</dt>
                <dd>
                  ${escapeHtml_cor(
                    formatInteger_cor(
                      supplyRows.length
                    )
                  )}
                </dd>
              </div>

              <div>
                <dt>Instalación</dt>
                <dd>
                  ${escapeHtml_cor(
                    formatInteger_cor(
                      installationRows.length
                    )
                  )}
                </dd>
              </div>

              <div>
                <dt>Sin moneda</dt>
                <dd>
                  ${escapeHtml_cor(
                    formatInteger_cor(
                      unknownRows.length
                    )
                  )}
                </dd>
              </div>

            </dl>

            <p class="ccor-ec-info-note">
              Hitos contractuales y parciales por factura
              del Estado de Cuenta del PPNS.
            </p>

          </article>

        </section>

      </div>`;

    const contextSubtitle =
      document.getElementById(
        'app-context-subtitle'
      );

    if(contextSubtitle){
      contextSubtitle.textContent =
        'Estado de Cuenta · ' +
        text_cor(
          project.proyecto,
          project.ppns || 'PPNS'
        );
    }

    try{
      window.scrollTo({
        top:0,
        behavior:'smooth'
      });
    }catch(_error){
      window.scrollTo(0,0);
    }
  }

  function renderDetailLoading_cor(){
    if(!state.root) return;
    state.view='detail';
    state.root.innerHTML='<div class="ccor-ec-page"><section class="ccor-ec-card ccor-ec-loading-card"><span class="ccor-ec-spinner" aria-hidden="true"></span><div><b>Cargando Estado de Cuenta...</b><small>Consultando FUENTE por PPNS.</small></div></section></div>';
  }

  function renderDetailError_cor(message){
    if(!state.root) return;
    state.root.innerHTML=`<div class="ccor-ec-page"><section class="ccor-ec-card ccor-ec-error-card"><div><h2>No fue posible abrir el Estado de Cuenta</h2><p>${escapeHtml_cor(message)}</p></div></section></div>`;
  }

  async function loadDetail_cor(ppns,options){
    const normalized = String(ppns || '').trim();
    if(!normalized) return;
    state.selectedPpns = normalized;
    state.detail = null;
    renderDetailLoading_cor();
    const sequence = ++state.detailSequence;
    try{
      const payload = await apiGet_cor(LIST_PATH + '/' + encodeURIComponent(normalized),{force:Boolean(options && options.force),cacheTtlMs:0});
      if(sequence !== state.detailSequence || !isActive_cor()) return;
      state.detail = payload || null;
      renderDetail_cor();
    }catch(error){
      if(sequence !== state.detailSequence || !isActive_cor()) return;
      renderDetailError_cor(errorMessage_cor(error,'detail'));
    }
  }

  async function loadList_cor(options){
    const sequence = ++state.listSequence;
    if(state.view !== 'list') renderListShell_cor();
    renderListStatus_cor('Cargando PPNS...','loading');
    try{
      const payload = await apiGet_cor(buildListPath_cor(),{force:Boolean(options && options.force),cacheTtlMs:0});
      if(sequence !== state.listSequence || !isActive_cor()) return;
      state.records = Array.isArray(payload && payload.data) ? payload.data : [];
      state.selectedPpns = null;
      state.detail = null;
      updateCatalogsFromRecords_cor(state.records);
      renderList_cor();
      renderListStatus_cor(state.records.length ? '' : 'No hay PPNS para los filtros actuales.',state.records.length ? '' : 'empty');
      const updated = document.getElementById('ccor-ec-updated');
      if(updated) updated.textContent = 'Actualizado ' + formatDateTimeNow_cor();
    }catch(error){
      if(sequence !== state.listSequence || !isActive_cor()) return;
      state.records=[];
      renderList_cor();
      renderListStatus_cor(errorMessage_cor(error,'list'),'error');
    }
  }

  function openDetailRoute_cor(ppns){
    const normalized = String(ppns || '').trim();
    if(!normalized) return;
    if(window.ManttoRouter && typeof window.ManttoRouter.go === 'function'){
      window.ManttoRouter.go(ROUTE,{ppns:normalized},{navigationType:'open'});
      return;
    }
    loadDetail_cor(normalized,{force:true});
  }

  function openForm_cor(mode,ppns){
    const normalizedMode = String(mode || '').trim().toLowerCase() === 'edit' ? 'edit' : 'create';
    const normalizedPpns = String(ppns || '').trim();
    if(normalizedMode === 'edit' && !normalizedPpns) return false;

    const payload = normalizedMode === 'edit'
      ? {mode:'edit',ppns:normalizedPpns}
      : {mode:'create'};

    if(window.ManttoRouter && typeof window.ManttoRouter.go === 'function'){
      window.ManttoRouter.go(ROUTE,payload,{navigationType:'open'});
      return true;
    }

    if(window.ManttoCobranzaCorEstadoCuentaForm && typeof window.ManttoCobranzaCorEstadoCuentaForm.init === 'function'){
      window.ManttoCobranzaCorEstadoCuentaForm.init(payload);
      return true;
    }
    return false;
  }

  function applyFilterAndReload_cor(){ state.view='list'; loadList_cor({force:true}); }

  function bindEvents_cor(){
    const root = state.root;
    if(!root || root.dataset.ccorEstadosCuentaBound === '1') return;
    root.dataset.ccorEstadosCuentaBound='1';

    root.addEventListener('submit',event=>{
      if(event.target.id==='ccor-ec-manual-form'){event.preventDefault();saveManualForm_cor(event.target);}
    });
    root.addEventListener('click',event=>{
      const editFactura=event.target.closest('[data-factura-edit]');
      if(editFactura){openFacturaForm_cor(editFactura.dataset.facturaEdit);return;}
      const removeFactura=event.target.closest('[data-factura-remove]');
      if(removeFactura){if(window.confirm('¿Eliminar esta factura sin historial de pagos?'))mutateIntegral_cor('/facturas/'+encodeURIComponent(removeFactura.dataset.facturaRemove),'DELETE',null,setFacturaStatus_cor);return;}
      if(event.target.closest('[data-credit-apply]')){creditAction_cor(false);return;}
      if(event.target.closest('[data-credit-refund]')){creditAction_cor(true);return;}
      if(event.target.closest('[data-estado-cerrar]')){if(window.confirm('¿Confirmas cerrar el Estado de Cuenta? Quedará de solo consulta.'))mutateIntegral_cor('/cerrar','POST',{},(msg)=>window.alert(msg));return;}
      const createManual=event.target.closest('[data-ccor-manual-open]');
      if(createManual){openManualForm_cor({facturaId:createManual.dataset.ccorManualOpen||null});return;}
      const editManual=event.target.closest('[data-ccor-manual-edit]');
      if(editManual){openManualForm_cor({pagoId:editManual.dataset.ccorManualEdit});return;}
      const reverseManual=event.target.closest('[data-ccor-manual-reverse]');
      if(reverseManual){openManualForm_cor({pagoId:reverseManual.dataset.ccorManualReverse,reverse:true});return;}
      if(event.target.closest('[data-ccor-manual-close]')){closeManualForm_cor();return;}
      const paymentBreakdown=event.target.closest('[data-payment-breakdown-toggle]');
      if(paymentBreakdown){
        closeFacturaTotalPopover_cor();
        togglePaymentBreakdownPopover_cor(paymentBreakdown);
        return;
      }
      const facturaTotal=event.target.closest('[data-factura-total-toggle]');
      if(facturaTotal){
        closePaymentBreakdownPopover_cor();
        toggleFacturaTotalPopover_cor(facturaTotal);
        return;
      }
      if(!event.target.closest('#ccor-ec-total-popover')) closeFacturaTotalPopover_cor();
      if(!event.target.closest('#ccor-ec-payment-popover')) closePaymentBreakdownPopover_cor();
      const pagoAgregar=event.target.closest('[data-pago-agregar]');
      if(pagoAgregar){
        const row=pagoAgregar.closest('[data-pago-id]');
        const idPago=Number(row&&row.dataset.pagoId);
        const idFactura=Number(row&&row.querySelector('[data-pago-factura]')?.value);
        const importe=row&&row.querySelector('[data-pago-nuevo-importe]')?.value;
        if(!idFactura){setPagoStatus_cor('Elige una Factura para el Pago.','error');return;}
        savePagoFactura_cor(idPago,idFactura,importe,'PUT');
        return;
      }
      const pagoGuardar=event.target.closest('[data-pago-guardar]');
      if(pagoGuardar){
        const row=pagoGuardar.closest('[data-pago-id]');
        const link=pagoGuardar.closest('[data-pago-link]');
        savePagoFactura_cor(Number(row&&row.dataset.pagoId),Number(link&&link.dataset.pagoLink),link&&link.querySelector('[data-pago-importe]')?.value,'PUT');
        return;
      }
      const pagoQuitar=event.target.closest('[data-pago-quitar]');
      if(pagoQuitar){
        const row=pagoQuitar.closest('[data-pago-id]');
        const link=pagoQuitar.closest('[data-pago-link]');
        savePagoFactura_cor(Number(row&&row.dataset.pagoId),Number(link&&link.dataset.pagoLink),null,'DELETE');
        return;
      }
      if(event.target.closest('#ccor-ec-factura-nueva')){ openFacturaForm_cor(); return; }
      if(event.target.closest('#ccor-ec-factura-cancelar')){ closeFacturaForm_cor(); return; }
      if(event.target.closest('#ccor-ec-factura-guardar')){ saveFactura_cor(); return; }
      if(event.target.closest('#ccor-ec-create-new')){ openForm_cor('create'); return; }
      if(event.target.closest('#ccor-ec-edit')){
        const ppns = state.detail && state.detail.proyecto ? state.detail.proyecto.ppns : state.selectedPpns;
        openForm_cor('edit',ppns);
        return;
      }
      if(event.target.closest('#ccor-ec-refresh')){ loadList_cor({force:true}); return; }
      const row=event.target.closest('[data-ppns]');
      if(row) openDetailRoute_cor(row.dataset.ppns);
    });

    root.addEventListener('keydown',event=>{
      if(event.key === 'Escape'){closeFacturaTotalPopover_cor();closePaymentBreakdownPopover_cor();return;}
      if(event.key !== 'Enter' && event.key !== ' ') return;
      const row=event.target.closest('[data-ppns]');
      if(!row) return;
      event.preventDefault();
      openDetailRoute_cor(row.dataset.ppns);
    });

    root.addEventListener('change',event=>{
      if(event.target.closest('#ccor-ec-manual-form')&&['factura','tdc'].includes(event.target.name)){syncManualTdc_cor();return;}
      if(event.target.id === 'ccor-ec-factura-tipo'){ syncFacturaConceptOptions_cor(); return; }
      if(event.target.id === 'ccor-ec-factura-concepto'){ prefillFacturaConcept_cor(); return; }
      if(event.target.id === 'ccor-ec-year'){
        state.filters.anio=String(event.target.value || '');
        applyFilterAndReload_cor();
      }else if(event.target.id === 'ccor-ec-contractual'){
        state.filters.contractual=String(event.target.value || '');
        applyFilterAndReload_cor();
      }
    });

    root.addEventListener('input',event=>{
      if(event.target.id === 'ccor-ec-factura-subtotal' || event.target.id === 'ccor-ec-factura-iva'){ syncFacturaTotal_cor(); return; }
      if(event.target.id !== 'ccor-ec-search') return;
      state.filters.q=String(event.target.value || '').trim();
      if(state.searchTimer) window.clearTimeout(state.searchTimer);
      state.searchTimer=window.setTimeout(()=>{ state.searchTimer=null; applyFilterAndReload_cor(); },SEARCH_DELAY_MS);
    });
  }

  async function init_cor(){
    if(!isActive_cor()) return false;
    const root=document.getElementById('view-placeholder');
    if(!root) return false;
    state.root=root;
    ensureStyles_cor();
    bindEvents_cor();
    const payload=currentPayload_cor();
    const requestedMode=String(payload && payload.mode || '').trim().toLowerCase();
    const requestedPpns=String(payload && payload.ppns || '').trim();

    if(requestedMode === 'create' || requestedMode === 'edit'){
      state.view='form';
      if(window.ManttoCobranzaCorEstadoCuentaForm && typeof window.ManttoCobranzaCorEstadoCuentaForm.init === 'function'){
        await window.ManttoCobranzaCorEstadoCuentaForm.init({mode:requestedMode,ppns:requestedPpns});
        return true;
      }
      root.innerHTML='<div class="ccor-ec-page"><section class="ccor-ec-card ccor-ec-error-card"><div><h2>No fue posible abrir el formulario</h2><p>El recurso de Crear/Editar Estado de Cuenta no está disponible.</p></div></section></div>';
      return false;
    }

    if(requestedPpns){
      state.view='detail';
      await loadDetail_cor(requestedPpns,{force:true});
      return true;
    }
    state.view='list';
    renderListShell_cor();
    renderList_cor();
    await loadList_cor({force:true});
    return true;
  }

  function refresh_cor(){
    if(!isActive_cor()) return Promise.resolve(false);
    const payload=currentPayload_cor();
    const requestedMode=String(payload && payload.mode || '').trim().toLowerCase();
    const requestedPpns=String(payload && payload.ppns || '').trim();
    if(requestedMode === 'create' || requestedMode === 'edit'){
      if(window.ManttoCobranzaCorEstadoCuentaForm && typeof window.ManttoCobranzaCorEstadoCuentaForm.init === 'function'){
        return Promise.resolve(window.ManttoCobranzaCorEstadoCuentaForm.init({mode:requestedMode,ppns:requestedPpns}));
      }
      return Promise.resolve(false);
    }
    return requestedPpns ? loadDetail_cor(requestedPpns,{force:true}) : loadList_cor({force:true});
  }

  window.ManttoCobranzaCorEstadosCuenta=Object.freeze({init:init_cor,refresh:refresh_cor});
})();

/* [Aster | 2026-09-30 | ASTER-MG | COBRANZA COR FASE 4 DETALLE FACTURAS V001] */
