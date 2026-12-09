'use strict';

// Saldos contractuales por moneda. El motor de Estado de Cuenta determina el
// importe; este modulo solamente lo clasifica y agrupa para el dashboard.
const CURRENCIES_COR = Object.freeze(['MXN','USD','EUR']);
const ALL_CURRENCIES_COR = 'TODAS';
const CURRENCY_FILTERS_COR = Object.freeze([ALL_CURRENCIES_COR,...CURRENCIES_COR]);
const AGING_COR = Object.freeze(['1-30','31-60','61-90','91-180','181+']);
const DAY_MS_COR = 86400000;
const clean_cor = value => String(value ?? '').trim();
const key_cor = value => clean_cor(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ');
const cents_cor = value => {
  if(value == null || value === '') return null;
  const n=Number(value);
  if(!Number.isFinite(n)) return null;
  const cents=Math.round(n*100);
  if(!Number.isSafeInteger(cents)) throw new RangeError('Importe fuera del rango seguro de centavos.');
  return cents;
};
function add_cor(a,b){
  const total=a+b;
  if(!Number.isSafeInteger(total)) throw new RangeError('Total fuera del rango seguro de centavos.');
  return total;
}
function stamp_cor(value){
  const s=clean_cor(value);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const n=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n:null;
}
function today_cor(now=new Date()){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{
    timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(now).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
function daysOverdue_cor(row,cut){
  if(row?.seccion_d===true){const due=stamp_cor(row.fecha_deuda);return due===null?null:(cut-due)/DAY_MS_COR;}
  const base=stamp_cor(row?.fecha_vencimiento);
  const raw=row?.condiciones_pago_dias;
  if(base===null||raw==null||raw===''||!Number.isSafeInteger(Number(raw))) return null;
  const days=(cut-base)/DAY_MS_COR-Number(raw);
  return Number.isSafeInteger(days)?days:null;
}
function filterProjects_cor(projects,query={}){
  return projects.filter(p=>['cliente','ppns','supervisor','asesor'].every(k=>{
    const filter=key_cor(query[k]);
    return !filter||key_cor(p[k])===filter;
  }));
}
function catalog_cor(projects){
  const values=k=>[...new Set(projects.map(p=>clean_cor(p[k])).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
  return {
    cliente:values('cliente'),supervisor:values('supervisor'),asesor:values('asesor'),
    proyectos:projects.map(p=>({ppns:clean_cor(p.ppns),proyecto:clean_cor(p.proyecto)}))
      .sort((a,b)=>(a.proyecto||a.ppns).localeCompare(b.proyecto||b.ppns,'es')||a.ppns.localeCompare(b.ppns))
  };
}
function top_cor(map,limit=10){
  const rows=[...map.values()].sort((a,b)=>b.cents-a.cents||a.label.localeCompare(b.label,'es')
    ||String(a.ppns||'').localeCompare(String(b.ppns||''),'es')
    ||String(a.hito||'').localeCompare(String(b.hito||''),'es'));
  return (limit===null?rows:rows.slice(0,limit)).map(({cents,...row})=>({...row,importe:cents/100}));
}
function emptyCurrency_cor(){
  return {
    summary:{total:0,corriente:0,vencido:0,sin_fecha:0},
    aging:new Map(AGING_COR.map(k=>[k,0])),
    topDebtors:new Map(),topHitos:new Map(),
    quality:{sin_moneda:0,sin_importe:0,hitos_con_saldo:0,hitos_sin_fecha:0,proyectos_con_saldo:0}
  };
}
function buildDashboard_cor({projects,rowsByProject,moneda,fechaCorte,rankLimit=10}){
  const cut=stamp_cor(fechaCorte);
  if(cut===null||!CURRENCY_FILTERS_COR.includes(moneda)) throw new TypeError('Moneda o fecha de corte invalida.');
  const all=moneda===ALL_CURRENCIES_COR;
  const buckets=new Map((all?CURRENCIES_COR:[moneda]).map(c=>[c,emptyCurrency_cor()]));
  const quality={sin_moneda:0,sin_importe:0,hitos_con_saldo:0,hitos_sin_fecha:0,proyectos_con_saldo:0};
  const addRank=(map,key,row,cents)=>{
    const current=map.get(key);
    if(current) current.cents=add_cor(current.cents,cents);
    else map.set(key,{...row,cents});
  };
  for(const project of projects){
    const rows=rowsByProject.get(key_cor(project.ppns))||[];
    const byId=new Map(rows.filter(r=>r.id_fuente_cor!=null).map(r=>[String(r.id_fuente_cor),r]));
    const projectCurrencies=new Set();
    for(const row of rows){
      // El saldo contabilizado del ultimo parcial es el unico saldo del grupo.
      const amount=cents_cor(row.seccion_d===true?row.adeudo_contabilizado:(row.pendiente_contabilizado??row.pendiente_calculado));
      const parent=row.id_hito_principal!=null?byId.get(String(row.id_hito_principal)):null;
      const hito=parent||row;
      const currency=key_cor(hito.moneda);
      if(!CURRENCIES_COR.includes(currency)){
        if(amount===null||amount>0) quality.sin_moneda++;
        continue;
      }
      // Una sola pasada sobre los hitos conciliados, sin sumar divisas.
      const bucket=buckets.get(currency);
      if(!bucket)continue;
      const {summary,aging,topDebtors,topHitos,quality:q}=bucket;
      if(amount===null){if(row.es_parcial_integrado!==true)q.sin_importe++;continue;}
      if(amount<=0) continue;
      projectCurrencies.add(currency);q.hitos_con_saldo++;
      summary.total=add_cor(summary.total,amount);
      // El plazo y nombre pertenecen al hito principal, no al ultimo pago.
      const overdue=daysOverdue_cor(row.seccion_d===true?row:hito,cut);
      if(overdue===null){
        summary.sin_fecha=add_cor(summary.sin_fecha,amount);q.hitos_sin_fecha++;
      }else if(overdue<=0)summary.corriente=add_cor(summary.corriente,amount);
      else{
        summary.vencido=add_cor(summary.vencido,amount);
        const bucket=overdue<=30?'1-30':overdue<=60?'31-60':overdue<=90?'61-90':overdue<=180?'91-180':'181+';
        aging.set(bucket,add_cor(aging.get(bucket),amount));
      }
      const label=clean_cor(hito.condicion)||'Sin hito identificado';
      const cliente=clean_cor(project.cliente)||'Sin cliente identificado';
      const ppns=clean_cor(project.ppns);
      const proyecto=clean_cor(project.proyecto)||ppns;
      addRank(topDebtors,JSON.stringify([key_cor(ppns),key_cor(label)]),
        {label:cliente,cliente,ppns,proyecto,hito:label},amount);
      addRank(topHitos,key_cor(label),{label,hito:label},amount);
    }
    if(projectCurrencies.size)quality.proyectos_con_saldo++;
    for(const c of projectCurrencies)buckets.get(c).quality.proyectos_con_saldo++;
  }
  for(const bucket of buckets.values()){
    for(const k of ['sin_importe','hitos_con_saldo','hitos_sin_fecha'])quality[k]+=bucket.quality[k];
  }
  if(!all){
    const bucket=buckets.get(moneda);
    bucket.quality.sin_moneda=quality.sin_moneda;
    return finishCurrency_cor(bucket,moneda,fechaCorte,rankLimit);
  }
  // Solo conteos son globales; los importes existen exclusivamente por moneda.
  return {moneda,fecha_corte:fechaCorte,calidad:quality,
    desglose_monedas:[...buckets].map(([c,bucket])=>finishCurrency_cor(bucket,c,fechaCorte,rankLimit))};
}
function finishCurrency_cor(bucket,moneda,fechaCorte,rankLimit){
  const {summary,aging,topDebtors,topHitos,quality}=bucket;
  if(summary.total!==add_cor(add_cor(summary.corriente,summary.vencido),summary.sin_fecha)||
     summary.vencido!==[...aging.values()].reduce(add_cor,0))throw new Error('Inconsistencia de saldos del dashboard.');
  return {
    moneda,fecha_corte:fechaCorte,
    kpis:Object.fromEntries(Object.entries(summary).map(([k,v])=>[k,v/100])),
    anejamiento:[...aging].map(([rango,v])=>({rango,importe:v/100})),
    top_deudores:top_cor(topDebtors,rankLimit),top_hitos:top_cor(topHitos,rankLimit),calidad:quality
  };
}
// Resumen minimo autorizado, nunca facturas, pagos, usuarios o filas crudas.
// Mantener monedas y calidad separadas: NULL no equivale a cero.
function aditivasSnapshot_cor(rows){
  const fields=[['monto_total','sin_total'],['monto_pagado','sin_pagado'],['pendiente_pago','sin_pendiente']];
  const buckets=new Map(CURRENCIES_COR.map(moneda=>[moneda,{moneda,registros:0,monto_total:0,monto_pagado:0,pendiente_pago:0,sin_total:0,sin_pagado:0,sin_pendiente:0}]));
  let sin_moneda=0;
  const count=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw new TypeError('Conteo de aditivas invalido.');return n;};
  for(const row of rows||[]){
    const n=count(row.registros),b=buckets.get(key_cor(row.moneda));
    if(!b){sin_moneda=add_cor(sin_moneda,n);continue;}
    b.registros=add_cor(b.registros,n);
    for(const [amount,missing] of fields){
      const absent=count(row[missing]),value=cents_cor(row[amount]);
      if(absent>n||(value===null&&absent!==n))throw new TypeError('Agregado de aditivas incompleto.');
      b[missing]=add_cor(b[missing],absent);
      b[amount]=add_cor(b[amount],value??0);
    }
  }
  return {sin_moneda,monedas:[...buckets.values()].map(b=>({...b,...Object.fromEntries(fields.map(([amount,missing])=>[amount,b[missing]>0?null:b[amount]/100]))}))};
}

function buildDashboardSnapshot_cor({projects,rowsByProject,fechaCorte,aditivasByProject=null}){
  const proyectos_resumen=projects.map(project=>{
    const result=buildDashboard_cor({projects:[project],rowsByProject,moneda:ALL_CURRENCIES_COR,fechaCorte,rankLimit:null});
    return {
      ppns:clean_cor(project.ppns),proyecto:clean_cor(project.proyecto),cliente:clean_cor(project.cliente),
      supervisor:clean_cor(project.supervisor),asesor:clean_cor(project.asesor),sin_moneda:result.calidad.sin_moneda,
      ...(aditivasByProject?{aditivas:aditivasSnapshot_cor(aditivasByProject.get(key_cor(project.ppns))||[])}:{}),
      monedas:result.desglose_monedas.map(b=>({
        moneda:b.moneda,kpis:b.kpis,anejamiento:b.anejamiento,
        calidad:{sin_importe:b.calidad.sin_importe,hitos_con_saldo:b.calidad.hitos_con_saldo,hitos_sin_fecha:b.calidad.hitos_sin_fecha},
        // Sin truncar: un hito fuera de varios top 10 puede entrar al ranking combinado.
        hitos:b.top_hitos.map(({hito,importe})=>({hito,importe}))
      }))
    };
  });
  return {moneda:ALL_CURRENCIES_COR,fecha_corte:fechaCorte,version_snapshot:1,...(aditivasByProject?{aditivas_disponible:true}:{}),proyectos_resumen};
}
module.exports={CURRENCIES_COR,ALL_CURRENCIES_COR,CURRENCY_FILTERS_COR,key_cor,today_cor,daysOverdue_cor,filterProjects_cor,catalog_cor,buildDashboard_cor,buildDashboardSnapshot_cor,aditivasSnapshot_cor};
