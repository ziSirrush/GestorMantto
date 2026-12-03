'use strict';

// Saldos contractuales por moneda. El motor de Estado de Cuenta determina el
// importe; este modulo solamente lo clasifica y agrupa para el dashboard.
const CURRENCIES_COR = Object.freeze(['MXN','USD','EUR']);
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
function top_cor(map){
  return [...map.values()].sort((a,b)=>b.cents-a.cents||a.label.localeCompare(b.label,'es'))
    .slice(0,10).map(({cents,...row})=>({...row,importe:cents/100}));
}
function buildDashboard_cor({projects,rowsByProject,moneda,fechaCorte}){
  const cut=stamp_cor(fechaCorte);
  if(cut===null||!CURRENCIES_COR.includes(moneda)) throw new TypeError('Moneda o fecha de corte invalida.');
  const summary={total:0,corriente:0,vencido:0,sin_fecha:0};
  const aging=new Map(AGING_COR.map(k=>[k,0]));
  const topDebtors=new Map(),topHitos=new Map();
  const quality={sin_moneda:0,sin_importe:0,hitos_con_saldo:0,hitos_sin_fecha:0,proyectos_con_saldo:0};
  const addRank=(map,key,row,cents)=>{
    const current=map.get(key);
    if(current) current.cents=add_cor(current.cents,cents);
    else map.set(key,{...row,cents});
  };
  for(const project of projects){
    const rows=rowsByProject.get(key_cor(project.ppns))||[];
    const byId=new Map(rows.filter(r=>r.id_fuente_cor!=null).map(r=>[String(r.id_fuente_cor),r]));
    let hasBalance=false;
    for(const row of rows){
      // El saldo contabilizado del ultimo parcial es el unico saldo del grupo.
      const amount=cents_cor(row.pendiente_contabilizado??row.pendiente_calculado);
      const parent=row.id_hito_principal!=null?byId.get(String(row.id_hito_principal)):null;
      const hito=parent||row;
      const currency=key_cor(hito.moneda);
      if(!CURRENCIES_COR.includes(currency)){
        if(amount===null||amount>0) quality.sin_moneda++;
        continue;
      }
      if(currency!==moneda) continue;
      if(amount===null){if(row.es_parcial_integrado!==true)quality.sin_importe++;continue;}
      if(amount<=0) continue;
      hasBalance=true;quality.hitos_con_saldo++;
      summary.total=add_cor(summary.total,amount);
      // El plazo y nombre pertenecen al hito principal, no al ultimo pago.
      const overdue=daysOverdue_cor(hito,cut);
      if(overdue===null){
        summary.sin_fecha=add_cor(summary.sin_fecha,amount);quality.hitos_sin_fecha++;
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
    if(hasBalance)quality.proyectos_con_saldo++;
  }
  if(summary.total!==add_cor(add_cor(summary.corriente,summary.vencido),summary.sin_fecha)||
     summary.vencido!==[...aging.values()].reduce(add_cor,0))throw new Error('Inconsistencia de saldos del dashboard.');
  return {
    moneda,fecha_corte:fechaCorte,
    kpis:Object.fromEntries(Object.entries(summary).map(([k,v])=>[k,v/100])),
    anejamiento:[...aging].map(([rango,v])=>({rango,importe:v/100})),
    top_deudores:top_cor(topDebtors),top_hitos:top_cor(topHitos),calidad:quality
  };
}
module.exports={CURRENCIES_COR,key_cor,today_cor,daysOverdue_cor,filterProjects_cor,catalog_cor,buildDashboard_cor};
