'use strict';

// Seccion D. Motor unico de retencion y deuda sobre el saldo conciliado.
// Los pagos originales no se modifican. Los parciales no duplican contrato.
const key=v=>String(v??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ');
const yes=v=>v===true||v===1||v==='1';
const number=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);
const cents=v=>{const n=number(v);if(n===null)return null;const c=Math.round(n*100);if(!Number.isSafeInteger(c))throw new RangeError('Importe fuera del rango seguro.');return c;};
const money=v=>v===null?null:v/100;
const date=v=>{const s=String(v??'').trim();if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const n=Date.parse(s+'T00:00:00Z');return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?s:null;};
const current=f=>!!String(f?.factura??'').trim()&&![false,0,'0'].includes(f.activo)&&![f.estatus_factura,f.estatus_factura_origen,f.estatus_cobranza].some(v=>/^(CANCELAD[OA]S?|ANULAD[OA]S?|CANCELLED|CANCELED)(?:\b|$)/.test(key(v)));
function config(activo,pct){return {activo:yes(activo),porcentaje:yes(activo)?(number(pct)??0):0};}
function same(a,b){return a.activo===b.activo&&Math.abs(a.porcentaje-b.porcentaje)<0.0000005;}
function general(rows){
  const explicit=rows.filter(x=>x.fondo_garantia_general!=null).map(x=>config(x.fondo_garantia_general,x.porcentaje_fondo_garantia_general));
  if(explicit.length&&explicit.every(x=>same(x,explicit[0])))return explicit[0];
  const legacy=rows.map(x=>config(x.fondo_garantia,x.porcentaje_fondo_garantia));
  return !explicit.length&&legacy.length&&legacy.every(x=>same(x,legacy[0]))?legacy[0]:config(false,0);
}
function individual(row,g){return row.fondo_garantia_individual!=null?yes(row.fondo_garantia_individual):!same(config(row.fondo_garantia,row.porcentaje_fondo_garantia),g);}
function fund(row,g){return individual(row,g)?config(row.fondo_garantia,row.porcentaje_fondo_garantia):g;}
// Misma regla de enlace que rollupPartialHitos_cor. Los nombres ambiguos no se infieren.
function parents(rows){
  const index=new Map(),out=new Map();
  const k=(currency,name)=>JSON.stringify([currency,name]);
  for(const r of rows){const name=key(r.condicion),currency=key(r.moneda);if(!name||!currency||/^PARCIAL(?:\s|$)/.test(name))continue;const id=k(currency,name);if(!index.has(id))index.set(id,[]);index.get(id).push(r);}
  for(const r of rows){const name=key(r.condicion),currency=key(r.moneda);if(!currency||!/^PARCIAL\s+/.test(name)||(number(r.porcentaje)??0)!==0)continue;
    const n=name.replace(/^PARCIAL\s+/,''),nd=n.replace(/^DE\s+/,'');let found=[];
    for(const candidate of new Set([n,nd,n.replace(/\s+(?:\d+|\(\d+\))$/,''),nd.replace(/\s+(?:\d+|\(\d+\))$/,'')])){found=index.get(k(currency,candidate))||[];if(found.length)break;}
    if(found.length===1&&number(found[0].total)>0)out.set(r,found[0]);
  }return out;
}
// Una factura activa, aun cancelada, sigue vinculada hasta que se retire
// la relacion. No se puede alterar su concepto ni su padre contractual.
function lockedHitoIds(rows,facturas){
  const byId=new Map(rows.map(r=>[String(r.id_fuente_cor),r])),parent=parents(rows),locked=new Set();
  for(const f of facturas||[]){
    if([false,0,'0'].includes(f.activo)||key(f.tipo_concepto)!=='HITO')continue;
    const row=byId.get(String(f.id_fuente_cor));
    if(!row)continue;
    locked.add(String(row.id_fuente_cor));
    if(parent.has(row))locked.add(String(parent.get(row).id_fuente_cor));
  }
  return locked;
}
function protectHitos(rows,facturas,changes){
  const locked=lockedHitoIds(rows,facturas);
  const previous=new Map(rows.map(r=>[String(r.id_fuente_cor),r]));
  const fail=(id)=>{throw Object.assign(new Error('El hito '+id+' tiene facturas asociadas; no se puede modificar su estructura ni eliminarlo.'),{statusCode:409,code:'COBRANZA_COR_HITO_FACTURADO'});};
  const normalized=v=>v==null||v===''?null:String(v).trim();
  const sameNumber=(a,b,scale)=>number(a)===null||number(b)===null?number(a)===number(b):Math.round(Number(a)*scale)===Math.round(Number(b)*scale);
  for(const change of changes){
    const id=String(change.id_fuente_cor);
    if(!locked.has(id))continue;
    const old=previous.get(id);
    if(change.eliminar)fail(id);
    if(normalized(old.condicion)!==normalized(change.condicion)||key(old.moneda)!==key(change.moneda)
      ||!sameNumber(old.porcentaje,change.porcentaje,1000000)
      ||(old.orden_hito!=null&&!sameNumber(old.orden_hito,change.orden_hito,1))
      ||['subtotal','iva','total'].some(field=>!sameNumber(old[field],change[field],100)))fail(id);
    // Conservar precision original: los cambios operativos (deuda, fondo,
    // promesa) no deben reescribir una base monetaria historica redondeada.
    for(const field of ['condicion','moneda','porcentaje','orden_hito','subtotal','iva','total'])change[field]=old[field];
  }
  // No permitir que se desvincule un parcial facturado por un cambio de
  // nombre, moneda o ambiguedad introducida en otra fila.
  const byChange=new Map(changes.filter(r=>r.id_fuente_cor!=null).map(r=>[String(r.id_fuente_cor),r]));
  const updated=rows.filter(r=>!byChange.get(String(r.id_fuente_cor))?.eliminar)
    .map(r=>({...r,...byChange.get(String(r.id_fuente_cor))}))
    .concat(changes.filter(r=>r.id_fuente_cor==null&&!r.eliminar));
  const oldParents=parents(rows),newParents=parents(updated);
  const newById=new Map(updated.filter(r=>r.id_fuente_cor!=null).map(r=>[String(r.id_fuente_cor),r]));
  for(const id of locked){
    const before=oldParents.get(previous.get(id))?.id_fuente_cor??null;
    const after=newParents.get(newById.get(id))?.id_fuente_cor??null;
    if(String(before)!==String(after))fail(id);
  }
  return locked;
}
function invoiceIndex(rows,facturas){
  const parent=parents(rows),byId=new Map(rows.map(r=>[String(r.id_fuente_cor),r])),grouped=new Map();
  for(const f of facturas||[]){if(!current(f)||key(f.tipo_concepto)!=='HITO')continue;const r=byId.get(String(f.id_fuente_cor));if(!r)continue;const p=parent.get(r)||r;const k=String(p.id_fuente_cor);if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(f);}
  return {parent,byId,grouped};
}
function due(facturas,promesa){
  if(!facturas.length)return date(promesa);
  if(facturas.length>1&&facturas.some(f=>!date(f.fecha_factura)))return null;
  const sorted=[...facturas].sort((a,b)=>String(date(b.fecha_factura)||'').localeCompare(String(date(a.fecha_factura)||''))||Number(b.id_factura_cor||0)-Number(a.id_factura_cor||0));
  return date(sorted[0].fecha_vencimiento);
}
function retention(total,g){
  if(total===null)return null;
  const ppm=Math.round(g.porcentaje*1000000);
  if(!Number.isSafeInteger(ppm)||ppm<0||ppm>100000)throw new RangeError('Fondo de garantia fuera del tope autorizado de 10%.');
  return Number((BigInt(Math.max(total,0))*BigInt(ppm)+500000n)/1000000n);
}
function calculate(total,saldo,g,deuda){
  const t=cents(total),b=cents(saldo),r=retention(t,g);
  if(t===null||b===null)return {fondo_garantia_importe:money(r),fondo_garantia_pendiente:null,saldo_por_cobrar:null,adeudo:null};
  const fg=Math.min(Math.max(b,0),r),net=Math.max(b-fg,0);
  return {fondo_garantia_importe:money(r),fondo_garantia_pendiente:money(fg),saldo_por_cobrar:money(net),adeudo:money(deuda?net:0)};
}
function decorate(rows,sourceRows,facturas,corte){
  const g=general(sourceRows),ix=invoiceIndex(sourceRows,facturas),groups=new Map();
  for(const r of rows){const id=String(r.id_hito_principal??r.id_fuente_cor);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(r);}
  for(const [id,group] of groups){
    const root=group.find(r=>r.es_parcial_integrado!==true)||group[0],raw=ix.byId.get(id)||root;
    const cfg=fund(raw,g),invoices=ix.grouped.get(id)||[],last=group[group.length-1];
    const finalBalance=last.pendiente_contabilizado??last.pendiente_calculado;
    const pending=calculate(root.total,finalBalance,cfg,false);
    const enabled=raw.deuda==null?pending.saldo_por_cobrar>0&&invoices.length>0:yes(raw.deuda);
    const promesa=date(raw.fecha_promesa_pago),eligible=enabled&&(invoices.length>0||!!promesa);
    const fecha=due(invoices,promesa);
    const days=fecha&&date(corte)?Math.round((Date.parse(corte)-Date.parse(fecha))/86400000):null;
    const final=calculate(root.total,finalBalance,cfg,eligible);
    const status=final.adeudo==null?'SIN IMPORTE':final.adeudo<=0?'SIN ADEUDO':days===null?'SIN FECHA':days>0?'VENCIDO':'CORRIENTE';
    let accumulated=0,accounted=0;
    const gross=cents(root.total),retained=retention(gross,cfg),net=gross===null?null:gross-retained;
    const sub=cents(root.subtotal),tax=cents(root.iva);
    const netSub=sub===null?null:sub-retention(sub,cfg);
    const netTax=tax===null?null:net!==null&&netSub!==null?net-netSub:tax-retention(tax,cfg);
    for(const row of group){
      const isRoot=row===root;
      const calc=calculate(root.total,row.pendiente_calculado,cfg,eligible);
      accumulated+=cents(row.pago_contabilizado)??0;
      const next=net===null?accumulated:Math.min(accumulated,net);
      Object.assign(row,{
        seccion_d:true,deuda:enabled,fecha_promesa_pago:promesa,tiene_factura_vigente:invoices.length>0,
        fondo_garantia:cfg.activo,porcentaje_fondo_garantia:cfg.porcentaje,
        fondo_garantia_general:g.activo,porcentaje_fondo_garantia_general:g.porcentaje,
        fondo_garantia_individual:individual(raw,g),
        fecha_deuda:fecha,dias_deuda:days,estado_deuda:status,
        fondo_garantia_importe:isRoot?final.fondo_garantia_importe:0,
        fondo_garantia_pendiente:isRoot?final.fondo_garantia_pendiente:0,
        saldo_por_cobrar:calc.saldo_por_cobrar,
        saldo_por_cobrar_final:isRoot?final.saldo_por_cobrar:null,
        adeudo_contabilizado:row===last?final.adeudo:0,
        pendiente_cobranza:row===last?final.saldo_por_cobrar:0,
        subtotal_cobranza:isRoot?money(netSub):null,iva_cobranza:isRoot?money(netTax):null,
        total_cobranza:isRoot?money(net):null,pago_cobranza:money(next-accounted)
      });
      accounted=next;
    }
  }return rows;
}
module.exports={yes,config,general,individual,fund,parents,lockedHitoIds,protectHitos,invoiceIndex,current,due,calculate,decorate};
