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
  // La conversión es local, con seis decimales y redondeo exacto a centavos por KPI.
  // El total es la suma de las tres clasificaciones redondeadas.
  function parseRate(value){
    const raw=String(value??'').trim();
    if(!/^\d{1,7}(?:\.\d{1,6})?$/.test(raw))return null;
    const [whole,decimal='']=raw.split('.');
    const units=BigInt(whole)*1000000n+BigInt(decimal.padEnd(6,'0'));
    return units>0n?units:null;
  }
  function consolidated(view,rates={}){
    const fx={MXN:1000000n,USD:parseRate(rates.USD),EUR:parseRate(rates.EUR)};
    if(fx.USD===null||fx.EUR===null)return {disponible:false,kpis:null};
    const blocks=view?.desglose_monedas;
    if(!Array.isArray(blocks)||blocks.length!==3||!CURRENCIES.every(c=>blocks.filter(b=>b.moneda===c).length===1))throw new TypeError('Monedas incompletas.');
    const result={};
    let total=0;
    for(const k of ['corriente','vencido','sin_fecha']){
      let sum=0n;
      for(const b of blocks)sum+=BigInt(cents(b.kpis[k]))*fx[b.moneda];
      const rounded=Number((sum+500000n)/1000000n);
      if(!Number.isSafeInteger(rounded))throw new RangeError('Conversion fuera del rango seguro.');
      result[k]=rounded/100;total=add(total,rounded);
    }
    return {disponible:true,kpis:{total:total/100,...result}};
  }
  function signedCents(value){
    if(typeof value!=='number'||!Number.isFinite(value))throw new TypeError('Importe de aditivas invalido.');
    const rounded=Math.round(value*100);
    if(!Number.isSafeInteger(rounded))throw new RangeError('Importe fuera del rango seguro.');
    return rounded;
  }
  function projectAditivas(data,selected){
    if(data.aditivas_disponible!==true)return null;
    const fields=[['monto_total','sin_total'],['monto_pagado','sin_pagado'],['pendiente_pago','sin_pendiente']];
    const buckets=new Map(CURRENCIES.map(moneda=>[moneda,{moneda,registros:0,monto_total:0,monto_pagado:0,pendiente_pago:0,sin_total:0,sin_pagado:0,sin_pendiente:0}]));
    let sin_moneda=0;
    for(const p of selected){
      const a=p.aditivas;
      if(!a||!Array.isArray(a.monedas)||a.monedas.length!==3||!CURRENCIES.every(c=>a.monedas.filter(b=>b.moneda===c).length===1))throw new TypeError('Resumen de aditivas incompleto.');
      sin_moneda=add(sin_moneda,count(a.sin_moneda));
      for(const b of a.monedas){
        const target=buckets.get(b.moneda),n=count(b.registros);
        target.registros=add(target.registros,n);
        for(const [amount,missing] of fields){
          const absent=count(b[missing]);
          if(absent>n||(absent>0?b[amount]!==null:b[amount]===null))throw new TypeError('Importe de aditivas incompleto.');
          target[missing]=add(target[missing],absent);
          if(!absent)target[amount]=add(target[amount],signedCents(b[amount]));
        }
      }
    }
    return {sin_moneda,monedas:[...buckets.values()].map(b=>({...b,...Object.fromEntries(fields.map(([amount,missing])=>[amount,b[missing]>0?null:b[amount]/100]))}))};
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
    return {moneda:'TODAS',fecha_corte:data.fecha_corte,proyectos_consultados:selected.length,calidad,desglose_monedas,aditivas:projectAditivas(data,selected)};
  }
  return Object.freeze({filterKey,validSnapshot,project,consolidated});
});
