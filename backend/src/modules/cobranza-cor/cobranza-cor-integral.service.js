'use strict';

// Todas las mutaciones del Estado de Cuenta integral serializan por PPNS.
const F=require('./cobranza-cor-integral.domain');
const {normalizarPago_cor,contramovimiento_cor,fechaOperativa_cor}=require('./cobranza-cor-pagos-manuales.domain');
const {snapshot,fail,cents,money}=F;
const same=(a,b)=>String(a)===String(b);
const norm=v=>String(v??'').trim().toUpperCase();
async function ready(connection,repo){
  return typeof repo.estadoCuentaIntegralReady_cor==='function'&&await repo.estadoCuentaIntegralReady_cor(connection)
    &&await repo.pagosManualesSchemaReady_cor(connection)&&await repo.seccionDSchemaReady_cor(connection);
}
async function load(connection,repo,ppns,{lock=true,open=true}={}){
  if(lock){
    const rows=await repo.lockFuenteEstadoCuentaPpns_cor(connection,ppns);
    if(!rows.length)fail('Estado de Cuenta no encontrado.',404);
  }
  const hitos=await repo.listFuenteEstadoCuenta_cor(connection,ppns,true,true);
  if(open&&hitos.some(h=>Number(h.edo_cuenta_cerrado)===1))fail('Estado de Cuenta cerrado; solo consulta.');
  const facturas=await repo.listFacturasEstadoCuenta_cor(connection,ppns,true);
  const aditivas=await repo.listAditivasEstadoCuenta_cor(connection,ppns,true);
  const movimientos=await require('./cobranza-cor-pagos-manuales.integration').listMovements_cor(connection,ppns,true);
  return {hitos,facturas,aditivas,movimientos,snap:snapshot({hitos,facturas,aditivas,movimientos})};
}
async function freeze(connection,state){
  // Clasificar antes de liberar el fondo; al cambiar la base no se reclasifica el excedente.
  for(const m of state.movimientos){
    const f=state.snap.invoices.get(String(m.id_factura_cor));
    if(f?.concept?.errores.length||m.importe_cobertura!=null||!state.snap.asignaciones.has(String(m.id_rel_pago)))continue;
    const amount=money(state.snap.asignaciones.get(String(m.id_rel_pago)));
    await connection.query('UPDATE cobranza_rel_pagos SET importe_cobertura=? WHERE id_rel_pago=? AND importe_cobertura IS NULL',[amount,m.id_rel_pago]);
    m.importe_cobertura=amount;
  }
}
function ensureConcept(state,tipo,id){
  const k=tipo==='HITO'?state.snap.hitoKey.get(String(id)):F.conceptKey(tipo,id);
  const c=state.snap.conceptos.get(k);
  if(!c)fail('Concepto no vigente.',404);
  if(c.errores.length)fail('Concepto requiere conciliación: '+c.errores.join('; '));
  return c;
}
function ensureInvoice(state,id){
  const f=state.snap.invoices.get(String(id));
  if(!f||!f.active||!f.concept)fail('Factura no vigente en el PPNS.',404);
  if(f.concept.errores.length)fail('Concepto requiere conciliación: '+f.concept.errores.join('; '));
  return f;
}
function checkDate(record){
  if(record.fecha_pago>fechaOperativa_cor())fail('La fecha efectiva de pago no puede ser futura.',400);
  return record;
}
function amount(value){
  if(!/^\d+(?:\.\d{1,2})?$/.test(String(value??''))||!(cents(value)>0))fail('Importe positivo con máximo dos decimales requerido.',400);
  return cents(value);
}
const fields=['id_factura_cor','importe_aplicado','fecha_pago','estatus_pago','moneda','tipo_cambio','importe_mxn','id_rel_pago_origen','origen_registro','created_by','updated_by','importe_cobertura','id_rel_pago_credito'];
async function insert(connection,record){
  const [result]=await connection.query('INSERT INTO cobranza_rel_pagos (id_pago_cor, '+fields.join(',')+') VALUES (NULL,'+fields.map(()=>'?').join(',')+')',fields.map(k=>record[k]??null));
  return {...record,id_rel_pago:result.insertId};
}
async function mutate(connection,repo,ppns,facturaId,pagoId,actor,payload,action){
  const state=await load(connection,repo,ppns);
  const f=ensureInvoice(state,facturaId);
  await freeze(connection,state);
  const base={id_factura_cor:f.row.id_factura_cor,origen_registro:'MANUAL',created_by:actor,updated_by:actor};
  let next=state.movimientos.slice(),result;
  if(action==='crear'){
    if(!f.puede_recibir_pago)fail('El hito/aditiva o la factura ya está cubierto.');
    const record=checkDate(normalizarPago_cor(payload,f.concept.moneda));
    result=await insert(connection,{...base,...record,importe_cobertura:money(Math.min(cents(record.importe_aplicado),f.saldo))});
    next.push(result);
  }else if(action==='aplicarCredito'||action==='devolverCredito'){
    if(payload.autorizado!==true)fail('Se requiere confirmación expresa de Cobranza.',400);
    const from=state.snap.creditos.get(String(payload.id_rel_pago_credito)),n=amount(payload.importe);
    if(!from||n>from.disponible||from.invoice.concept.moneda!==f.concept.moneda)fail('Crédito insuficiente o moneda distinta.');
    if(from.invoice.concept.errores.length)fail('El crédito de origen requiere conciliación.');
    if(action==='aplicarCredito'&&(!f.puede_recibir_pago||n>f.saldo))fail('La aplicación supera el saldo cobrable de destino.');
    if(action==='devolverCredito'&&from.invoice!==f)fail('La devolución debe registrarse en la factura de origen.');
    const refund=action==='devolverCredito';
    const record={...base,fecha_pago:fechaOperativa_cor(),moneda:f.concept.moneda,estatus_pago:refund?'Devuelto':'Pagado',
      ...(refund&&from.row.tipo_cambio!=null?{tipo_cambio:from.row.tipo_cambio,importe_mxn:-money(Math.round(n*Number(from.row.tipo_cambio)))}:{}),
      importe_aplicado:refund?-money(n):0,importe_cobertura:refund?0:money(n),id_rel_pago_credito:from.row.id_rel_pago};
    result=await insert(connection,record);next.push(result);
  }else{
    const original=state.movimientos.find(m=>same(m.id_rel_pago,pagoId)&&same(m.id_factura_cor,facturaId));
    if(!original||original.bloqueado||original.id_rel_pago_credito!=null||state.movimientos.some(m=>same(m.id_rel_pago_credito,pagoId)))fail('Pago no editable, revertido o con crédito utilizado.');
    if(action==='editar'){
      const record=checkDate(normalizarPago_cor(payload,f.concept.moneda));
      const old=cents(original.importe_aplicado),covered=cents(original.importe_cobertura);
      if(old==null)fail('Pago histórico pendiente de clasificación.');
      const n=cents(record.importe_aplicado);
      // Reducir cobertura si el pago baja; aplicar solo el incremento de dinero nuevo.
      const coverage=covered==null?Math.min(n,f.saldo):Math.min(n,covered+Math.max(0,Math.min(n-old,f.saldo)));
      result={...original,...record,importe_cobertura:money(coverage)};
      await connection.query('UPDATE cobranza_rel_pagos SET importe_aplicado=?,fecha_pago=?,estatus_pago=?,tipo_cambio=?,importe_mxn=?,importe_cobertura=?,updated_by=? WHERE id_rel_pago=? AND id_factura_cor=?',
        [record.importe_aplicado,record.fecha_pago,record.estatus_pago,record.tipo_cambio,record.importe_mxn,result.importe_cobertura,actor,pagoId,facturaId]);
      next=next.map(m=>m===original?result:m);
    }else if(action==='revertir'){
      const record=contramovimiento_cor(original,payload.estatus_pago,actor);
      result=await insert(connection,{...base,...record,importe_cobertura:-money(cents(original.importe_cobertura)||0)});
      next.push(result);
    }else fail('Acción inválida.',400);
  }
  // Cache histórico del bruto neto (incluidos registros futuros legados).
  // La lectura integral usa exclusivamente el ledger as-of y su cobertura.
  const raw=next.filter(m=>same(m.id_factura_cor,facturaId)).reduce((n,m)=>n+(cents(m.importe_aplicado)||0),0);
  const updatedFacturas=state.facturas.map(row=>same(row.id_factura_cor,facturaId)?{...row,pagado:money(raw)}:row);
  const after=snapshot({...state,facturas:updatedFacturas,movimientos:next}),target=after.invoices.get(String(facturaId));
  if(target.concept.errores.length)fail('Operación no conciliada: '+target.concept.errores.join('; '));
  const resultFields=F.invoiceFields(target);
  await connection.query('UPDATE cobranza_facturas_cor SET pagado=?,estatus_factura=?,updated_by=? WHERE id_factura_cor=? AND activo=1',[money(raw),resultFields.estatus_factura,actor,facturaId]);
  return {ok:true,id_rel_pago:result.id_rel_pago,id_factura_cor:facturaId,...resultFields,saldo_pendiente:resultFields.saldo};
}
module.exports={ready,load,freeze,ensureConcept,ensureInvoice,mutate};
