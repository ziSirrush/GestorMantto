(function(root,factory){
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else if(!root.ManttoCobranzaCorProyeccion)root.ManttoCobranzaCorProyeccion=factory();
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  const CURRENCIES=['MXN','USD','EUR'],RANGES=['1-30','31-60','61-90','91-180','181+'];
  const FILTERS=['cliente','ppns','supervisor','asesor'];
  const KPIS=['total','corriente','vencido','sin_fecha'],QUALITY=['sin_importe','hitos_con_saldo','hitos_sin_fecha'];
  const key=v=>String(v??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ');
  const filterKey=filters=>JSON.stringify(FILTERS.map(k=>key(filters[k])));
  function cents(v){
    if(typeof v!=='number'||!Number.isFinite(v)||v<0)throw new TypeError('Importe de resumen invalido.');
    const n=Math.round(v*100);
    if(!Number.isSafeInteger(n))throw new RangeError('Importe fuera del rango seguro.');
    return n;
  }
  function count(v){
    if(!Number.isSafeInteger(v)||v<0)throw new TypeError('Conteo de resumen invalido.');
    return v;
  }
  function add(a,b){
    const v=a+b;
    if(!Number.isSafeInteger(v))throw new RangeError('Total fuera del rango seguro.');
    return v;
  }
  function validSnapshot(data){
    if(!data?.ok||data.version_snapshot!==1||data.moneda!=='TODAS'||!Array.isArray(data.proyectos_resumen)
      ||!Number.isSafeInteger(data.proyectos_consultados)||data.proyectos_resumen.length!==data.proyectos_consultados)return false;
    const ids=new Set();
    return data.proyectos_resumen.every(p=>{
      if(!key(p?.ppns)||ids.has(key(p.ppns)))return false;
      ids.add(key(p.ppns));
      return Number.isSafeInteger(p.sin_moneda)&&p.sin_moneda>=0&&Array.isArray(p.monedas)
        &&p.monedas.length===CURRENCIES.length&&CURRENCIES.every(c=>p.monedas.some(b=>b?.moneda===c))
        &&p.monedas.every(b=>b.kpis&&b.calidad&&Array.isArray(b.anejamiento)&&Array.isArray(b.hitos));
    });
  }
  function bucket(){
    return {kpis:Object.fromEntries(KPIS.map(k=>[k,0])),aging:new Map(RANGES.map(r=>[r,0])),
      calidad:{sin_moneda:0,sin_importe:0,hitos_con_saldo:0,hitos_sin_fecha:0,proyectos_con_saldo:0},
      deudores:[],hitos:new Map()};
  }
  function top(rows){
    return rows.sort((a,b)=>b.cents-a.cents||a.label.localeCompare(b.label,'es')
      ||String(a.ppns||'').localeCompare(String(b.ppns||''),'es')
      ||String(a.hito||'').localeCompare(String(b.hito||''),'es'))
      .slice(0,10).map(({cents,...r})=>({...r,importe:cents/100}));
  }
  // Solo proyeccion de agregados precomputados; moneda no forma parte de este filtro.
  function project(data,filters={}){
    const selected=data.proyectos_resumen.filter(p=>FILTERS.every(k=>!key(filters[k])||key(p[k])===key(filters[k])));
    const buckets=new Map(CURRENCIES.map(c=>[c,bucket()]));
    const calidad={sin_moneda:0,sin_importe:0,hitos_con_saldo:0,hitos_sin_fecha:0,proyectos_con_saldo:0};
    for(const p of selected){
      calidad.sin_moneda=add(calidad.sin_moneda,count(p.sin_moneda));
      let hasBalance=false;
      for(const b of p.monedas){
        const target=buckets.get(b.moneda);
        for(const k of KPIS)target.kpis[k]=add(target.kpis[k],cents(b.kpis[k]));
        for(const a of b.anejamiento){
          if(!target.aging.has(a.rango))throw new TypeError('Rango de anejamiento invalido.');
          target.aging.set(a.rango,add(target.aging.get(a.rango),cents(a.importe)));
        }
        for(const k of QUALITY){
          const n=count(b.calidad[k]);target.calidad[k]=add(target.calidad[k],n);calidad[k]=add(calidad[k],n);
        }
        if(b.kpis.total>0){hasBalance=true;target.calidad.proyectos_con_saldo++;}
        for(const h of b.hitos){
          const n=cents(h.importe),hito=String(h.hito||'Sin hito identificado');
          if(!n)continue;
          const cliente=p.cliente||'Sin cliente identificado';
          target.deudores.push({label:cliente,cliente,ppns:p.ppns,proyecto:p.proyecto||p.ppns,hito,cents:n});
          const id=key(hito),old=target.hitos.get(id);
          if(old)old.cents=add(old.cents,n);
          else target.hitos.set(id,{label:hito,hito,cents:n});
        }
      }
      if(hasBalance)calidad.proyectos_con_saldo++;
    }
    const desglose_monedas=[...buckets].map(([moneda,b])=>{
      const k=b.kpis;
      if(k.total!==add(add(k.corriente,k.vencido),k.sin_fecha)||k.vencido!==[...b.aging.values()].reduce(add,0))
        throw new Error('Inconsistencia de saldos del resumen.');
      return {moneda,fecha_corte:data.fecha_corte,
        kpis:Object.fromEntries(KPIS.map(k=>[k,b.kpis[k]/100])),
        anejamiento:[...b.aging].map(([rango,v])=>({rango,importe:v/100})),
        top_deudores:top(b.deudores),top_hitos:top([...b.hitos.values()]),calidad:b.calidad};
    });
    return {moneda:'TODAS',fecha_corte:data.fecha_corte,proyectos_consultados:selected.length,calidad,desglose_monedas};
  }
  return Object.freeze({filterKey,validSnapshot,project});
});
