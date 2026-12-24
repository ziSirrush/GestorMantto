'use strict';

// Cobranza COR: dinero recibido, cobertura y crédito son magnitudes distintas.
// Toda la contabilidad es en centavos de la moneda original, sin IVA.
const D=require('./cobranza-cor-deuda.domain');
const {fechaOperativa_cor}=require('./cobranza-cor-pagos-manuales.domain');
const key=v=>String(v??'').trim().toUpperCase();
const id=v=>String(v??'');
const positive=v=>['PARCIAL','PAGADO','DIFERIDO'].includes(key(v));
const reversed=v=>['CANCELADO','DEVUELTO'].includes(key(v));
const cents=v=>{
  if(v==null||v==='')return null;
  const match=/^(-?)(\d+)(?:\.(\d+))?$/.exec(String(v).trim());
  if(!match)return null;
  const decimals=(match[3]||'').padEnd(3,'0');
  const magnitude=BigInt(match[2])*100n+BigInt(decimals.slice(0,2))+(Number(decimals[2])>=5?1n:0n);
  const value=Number(match[1]?-magnitude:magnitude);
  return Number.isSafeInteger(value)?value:null;
};
const money=c=>c==null?null:c/100;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const conceptKey=(tipo,ident)=>key(tipo)+':'+id(ident);
function fail(message,statusCode=409){throw Object.assign(new Error(message),{statusCode,code:'COBRANZA_COR_INTEGRAL'});}
function config(base,row,g){
  const f=g?D.fund(row,g):D.config(row.fondo_garantia,row.porcentaje_fondo_garantia);
  if(base===null||base<0||!Number.isFinite(f.porcentaje)||f.porcentaje<0||f.porcentaje>.10)return {base:null,fondo:null,cobrable:null};
  const fondo=Number((BigInt(base)*BigInt(Math.round(f.porcentaje*1000000))+500000n)/1000000n);
  return {base,fondo,cobrable:base-fondo};
}
function snapshot({hitos=[],aditivas=[],facturas=[],movimientos=[],fecha=fechaOperativa_cor()}){
  const conceptos=new Map(), hitoKey=new Map(), invoices=new Map(), creditos=new Map(), asignaciones=new Map(), errors=[];
  const g=D.general(hitos), parents=D.parents(hitos);
  for(const h of hitos){
    const root=parents.get(h)||h,k=conceptKey('HITO',root.id_fuente_cor);
    hitoKey.set(id(h.id_fuente_cor),k);
    if(!conceptos.has(k))conceptos.set(k,{key:k,tipo:'HITO',id:root.id_fuente_cor,row:root,moneda:key(root.moneda),...config(cents(root.subtotal),root,g),cobertura:0,recibido:0,facturas:[],errores:[]});
  }
  for(const a of aditivas){
    if([a.estatus_trabajos,a.estatus_cobranza].some(v=>/^(CANCEL|ANUL)/.test(key(v))))continue;
    const k=conceptKey('ADITIVA',a.id_aditiva_cor);
    conceptos.set(k,{key:k,tipo:'ADITIVA',id:a.id_aditiva_cor,row:a,moneda:key(a.moneda),...config(cents(a.monto_subtotal),a),cobertura:0,recibido:0,facturas:[],errores:[]});
  }
  const error=(c,msg)=>{errors.push(msg);if(c&&!c.errores.includes(msg))c.errores.push(msg);};
  const duplicates=new Map();
  for(const f of facturas){
    const k=key(f.tipo_concepto)==='HITO'?hitoKey.get(id(f.id_fuente_cor)):conceptKey('ADITIVA',f.id_aditiva_cor);
    const c=conceptos.get(k),active=D.current(f);
    const entry={row:f,concept:c,active,base:cents(f.subtotal),cobertura:0,recibido:0,credito:0,documental:0};
    entry.legacyPartial=!!c&&c.tipo==='HITO'&&id(c.id)!==id(f.id_fuente_cor)&&entry.base===0;
    invoices.set(id(f.id_factura_cor),entry);
    if(!active)continue;
    if(!c){error(null,'Factura sin concepto vigente: '+f.id_factura_cor);continue;}
    c.facturas.push(entry);
    if(entry.base===null||entry.base<0||key(f.moneda)!==c.moneda)error(c,'Factura con subtotal o moneda sin conciliar: '+f.id_factura_cor);
    const dup=JSON.stringify([key(f.tipo_concepto),id(f.id_fuente_cor??f.id_aditiva_cor),key(f.factura).replace(/[\s_-]*MXN$/,'')]);
    if(duplicates.has(dup))error(c,'Folio duplicado en el mismo concepto: '+f.factura);else duplicates.set(dup,entry);
  }
  for(const c of conceptos.values())if(c.base===null||!['MXN','USD','EUR'].includes(c.moneda))error(c,'Concepto sin subtotal o moneda válida: '+c.key);
  const byId=new Map(movimientos.map(m=>[id(m.id_rel_pago),m]));
  // El bruto persistido es solo una caché histórica. Si no coincide con el
  // ledger, no inferir un pago inexistente ni permitir cerrar el concepto.
  const rawCash=new Map();
  for(const m of movimientos)rawCash.set(id(m.id_factura_cor),(rawCash.get(id(m.id_factura_cor))||0)+(cents(m.importe_aplicado)||0));
  for(const f of invoices.values())if(f.active&&f.concept&&f.row.pagado!=null&&cents(f.row.pagado)!==(rawCash.get(id(f.row.id_factura_cor))||0))error(f.concept,'Importe histórico no conciliado: factura '+f.row.id_factura_cor);
  const current=m=>validDate(m.fecha_pago)&&m.fecha_pago<=fecha;
  const annulled=new Set(), reverseIds=new Set();
  for(const m of movimientos){
    if(m.id_rel_pago_origen==null)continue;
    const original=byId.get(id(m.id_rel_pago_origen)),f=invoices.get(id(m.id_factura_cor));
    if(!original||id(original.id_factura_cor)!==id(m.id_factura_cor)||!reversed(m.estatus_pago)||cents(original.importe_aplicado)!==-cents(m.importe_aplicado)){
      error(f?.concept,'Contramovimiento no conciliado: '+m.id_rel_pago);continue;
    }
    if(reverseIds.has(id(original.id_rel_pago)))error(f?.concept,'Reversión duplicada: '+original.id_rel_pago);
    reverseIds.add(id(original.id_rel_pago));
    if(current(m)){annulled.add(id(original.id_rel_pago));annulled.add(id(m.id_rel_pago));}
  }
  const active=[], transfers=[];
  for(const m of movimientos){
    const f=invoices.get(id(m.id_factura_cor)),c=f?.concept,mid=id(m.id_rel_pago);
    if(!f?.active||!c){if(!annulled.has(mid)&&m.id_rel_pago_origen==null&&cents(m.importe_aplicado)!==0)error(c,'Pago en factura no vigente: '+mid);continue;}
    if(annulled.has(mid)||m.id_rel_pago_origen!=null)continue;
    if(!validDate(m.fecha_pago)){error(c,'Pago sin fecha efectiva: '+mid);continue;}
    if(!current(m))continue;
    if(key(m.moneda)!==c.moneda){error(c,'Pago en moneda incompatible: '+mid);continue;}
    if(m.id_rel_pago_credito!=null){transfers.push(m);continue;}
    const amount=cents(m.importe_aplicado);
    if(!positive(m.estatus_pago)||amount===null||amount<=0){error(c,'Pago no conciliado: '+mid);continue;}
    f.recibido+=amount;c.recibido+=amount;active.push(m);
  }
  const coverage=(m,amount)=>{
    const f=invoices.get(id(m.id_factura_cor)),c=f.concept;
    asignaciones.set(id(m.id_rel_pago),amount);
    f.cobertura+=amount;c.cobertura+=amount;
    creditos.set(id(m.id_rel_pago),{row:m,invoice:f,disponible:cents(m.importe_aplicado)-amount});
  };
  // Los importes ya clasificados prevalecen ante la liberación del fondo.
  for(const m of active){
    if(m.importe_cobertura==null)continue;
    const amount=cents(m.importe_cobertura),f=invoices.get(id(m.id_factura_cor));
    if(amount===null||amount<0||amount>cents(m.importe_aplicado)){error(f.concept,'Cobertura histórica inválida: '+m.id_rel_pago);continue;}
    coverage(m,amount);
  }
  // Importes históricos que todavía no fueron clasificados: reconstruir una
  // asignación provisional por orden efectivo, sin alterar su dinero recibido.
  const ordered=active.filter(m=>m.importe_cobertura==null).sort((a,b)=>a.fecha_pago.localeCompare(b.fecha_pago)||Number(a.id_rel_pago)-Number(b.id_rel_pago));
  for(const m of ordered){
    const f=invoices.get(id(m.id_factura_cor)),c=f.concept;
    const available=Math.max(0,Math.min((f.legacyPartial?c.cobrable??0:f.base??0)-f.cobertura,(c.cobrable??0)-c.cobertura));
    coverage(m,Math.min(cents(m.importe_aplicado),available));
  }
  transfers.sort((a,b)=>a.fecha_pago.localeCompare(b.fecha_pago)||Number(a.id_rel_pago)-Number(b.id_rel_pago));
  for(const m of transfers){
    const target=invoices.get(id(m.id_factura_cor)),c=target.concept,from=creditos.get(id(m.id_rel_pago_credito));
    const cash=cents(m.importe_aplicado),amount=cents(m.importe_cobertura);
    if(from&&from.invoice===target&&key(m.estatus_pago)==='DEVUELTO'&&cash<0&&amount===0&&-cash<=from.disponible){
      from.disponible+=cash;target.recibido+=cash;c.recibido+=cash;asignaciones.set(id(m.id_rel_pago),0);continue;
    }
    if(!from||from.invoice.concept.moneda!==c.moneda||cash!==0||amount===null||amount<=0||amount>from.disponible){
      error(c,'Aplicación de crédito sin conciliar: '+m.id_rel_pago);continue;
    }
    from.disponible-=amount;
    target.cobertura+=amount;c.cobertura+=amount;
    asignaciones.set(id(m.id_rel_pago),amount);
  }
  for(const v of creditos.values())v.invoice.credito+=v.disponible;
  for(const c of conceptos.values()){
    if(!Number.isSafeInteger(c.cobertura)||!Number.isSafeInteger(c.recibido))error(c,'Importe acumulado fuera del rango seguro: '+c.key);
    if(c.tipo==='ADITIVA'&&(cents(c.row.pagado_sin_iva)>0||cents(c.row.monto_pagado)>0)&&!c.facturas.some(f=>movimientos.some(m=>id(m.id_factura_cor)===id(f.row.id_factura_cor))))error(c,'Aditiva con pagos históricos sin relaciones: '+c.key);
    if(c.cobrable!=null&&c.cobertura>c.cobrable)error(c,'Cobertura superior a la base exigible: '+c.key);
    c.saldo=c.cobrable==null?null:Math.max(0,c.cobrable-c.cobertura);
    c.credito=c.facturas.reduce((n,f)=>n+f.credito,0);
    // La deuda no se multiplica por facturas sobreasignadas. El saldo
    // contractual se distribuye por vencimiento de cada factura; si falta
    // facturar un tramo, queda con la fecha de promesa del concepto.
    let agingRemaining=c.saldo;
    const byDue=[...c.facturas].sort((a,b)=>(a.row.fecha_vencimiento||'9999-12-31').localeCompare(b.row.fecha_vencimiento||'9999-12-31')||Number(a.row.id_factura_cor)-Number(b.row.id_factura_cor));
    c.vencimientos=[];
    for(const f of byDue){
      const amount=agingRemaining==null||f.base==null?0:Math.max(0,Math.min(agingRemaining,f.base-f.cobertura));
      if(amount>0){c.vencimientos.push({importe:amount,fecha:f.row.fecha_vencimiento||null,id_factura_cor:f.row.id_factura_cor});agingRemaining-=amount;}
    }
    if(agingRemaining>0)c.vencimientos.push({importe:agingRemaining,fecha:c.row.fecha_promesa_pago||null,id_factura_cor:null});
    for(const f of c.facturas){
      if(!f.legacyPartial&&f.base!=null&&f.cobertura>f.base)error(c,'Cobertura superior al subtotal de factura: '+f.row.id_factura_cor);
      f.documental=f.base==null?null:Math.max(0,f.base-f.cobertura);
      f.saldo=f.documental==null||c.saldo==null?null:Math.min(f.documental,c.saldo);
      f.cobrable=f.saldo==null?null:f.cobertura+f.saldo;
      f.puede_recibir_pago=f.saldo>0&&c.errores.length===0;
    }
  }
  return {conceptos,hitoKey,invoices,creditos,asignaciones,errors};
}
function invoiceFields(f){
  if(!f)return {};
  const active=f.active&&!!f.concept;
  const status=!f.active?'Cancelada':!active?'Sin conciliar':f.legacyPartial&&f.cobertura>0?'Aplicado a '+f.concept.row.condicion:f.cobertura>0&&f.saldo===0?'Pagado':f.cobertura>0?'Parcial':'No pagado';
  return {importe_pagado:money(f.recibido),pagado:money(f.recibido),importe_cobertura:money(f.cobertura),importe_cobrable:money(f.cobrable),saldo:money(f.saldo),saldo_documental:money(f.documental),saldo_a_favor:money(f.credito),estatus_factura:status,puede_recibir_pago:active&&f.puede_recibir_pago===true,es_provisional:Number(f.row.es_provisional)===1,
    aplicado_a_condicion:f.legacyPartial&&f.cobertura>0?f.concept.row.condicion:null,
    bloqueada_por_hito:active&&f.documental>0&&f.saldo===0};
}
function closingReasons(snap,movimientos,fecha=fechaOperativa_cor()){
  const reasons=[...snap.errors];
  if(!snap.conceptos.size)reasons.push('No hay conceptos.');
  for(const c of snap.conceptos.values()){
    if(c.saldo!==0)reasons.push(c.key+': pendiente por cobrar.');
    if(c.fondo!==0)reasons.push(c.key+': fondo de garantía pendiente.');
    if(c.credito>0)reasons.push(c.key+': saldo a favor pendiente.');
    if(c.facturas.some(f=>f.documental!==0||Number(f.row.es_provisional)===1))reasons.push(c.key+': factura pendiente o provisional.');
  }
  if(movimientos.some(m=>validDate(m.fecha_pago)&&m.fecha_pago>fecha&&m.id_rel_pago_origen==null&&!movimientos.some(r=>id(r.id_rel_pago_origen)===id(m.id_rel_pago)&&validDate(r.fecha_pago)&&r.fecha_pago<=fecha)))reasons.push('Existen pagos con fecha futura.');
  return [...new Set(reasons)];
}
module.exports={snapshot,invoiceFields,closingReasons,conceptKey,cents,money,fail};
