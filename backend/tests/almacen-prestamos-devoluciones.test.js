'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createLoanService,normalizeReturn,RETURN_PERMISSION}=require('../src/modules/almacen/almacen.prestamos-operation-service');
const scope={subsidiaryIds:['2'],subsidiaries:[{id:'2',domain:'CORELLIAN',aliases:['Corellian','Corellian SA de CV']}]};
const req={informationAccess:{actor_user_id:9,effective_user_id:9}};
const body=()=>({solicitudId:'af23c117-0489-4fa9-ae05-80fe04b73d09',personalDevuelve:'ANA',sitioOrigen:'AD 1',items:[
{idPrestamo:'11',cantidad:'1.2500',condicion:'FUNCIONAL'},{idPrestamo:'11',cantidad:'0.7500',condicion:'DAÑADO',idUbicacionReceptoraNs:'90'}]});
const parent=()=>({idPrestamo:'11',idArticuloNs:'33',folio:'PRE-X',empresa:'Corellian SA de CV',fecha:'2026-12-01',cantidad:'3.0000',
idSubsidiariaNs:'2',idUbicacionNs:'45',almacenOrigen:'General',estatus:'ACTIVO',loteConciliado:null});
function fixture(options={}){
 let rows=(options.returns||[]).slice(),staged=[],seq=10;
 const p=options.parent||parent(),calls=[],writes=[];
 const conn={
 async query(sql,args){
  calls.push({sql,args});
  if(sql.startsWith('SELECT folio_prestamo AS folio'))return [[{folio:p.folio}]];
  if(sql.includes('FROM almacen_ns_prestamos WHERE folio_prestamo=?'))return [[{idPrestamo:p.idPrestamo}]];
  if(sql.includes('FROM almacen_ns_prestamos WHERE id_prestamo IN'))return [[p].filter(x=>args.includes(x.idPrestamo))];
  if(sql.includes('FROM almacen_ns_prestamos_devoluciones WHERE id_devolucion='))return [rows.filter(x=>x.idDevolucion===args[0]).map(x=>({idPrestamo:x.idPrestamo}))];
  if(sql.includes('FROM almacen_ns_prestamos_devoluciones WHERE id_prestamo IN'))return [[...rows,...staged].filter(x=>args.includes(x.idPrestamo))];
  if(sql.includes('FROM almacen_ns_prestamos_devoluciones WHERE folio_devolucion=?'))return [rows.filter(x=>x.folio===args[0])];
  if(sql.includes('SELECT DISTINCT almacen_ubicacion'))return [[{almacen:options.warehouse||'Almacén Obsoleto'}]];
  if(sql.startsWith('INSERT INTO almacen_ns_prestamos_devoluciones')){
    writes.push({sql,args});if(options.fail)throw new Error('fallo escritura');
    const cols=sql.slice(sql.indexOf('(')+1,sql.indexOf(')')).split(',').filter(x=>x!=='fecha_resolucion');
    const count=args.length/cols.length;assert.ok(Number.isInteger(count));
    assert.equal((sql.match(/\?/g)||[]).length,args.length);
    for(let i=0;i<count;i++){
      const x=Object.fromEntries(cols.map((k,j)=>[k,args[i*cols.length+j]]));
      staged.push({idDevolucion:String(++seq),idPrestamo:x.id_prestamo,folio:x.folio_devolucion,linea:x.linea_folio,cantidad:x.cantidad_devuelta,
       condicion:x.condicion_material,estatus:x.estatus_validacion,fecha:x.fecha_devolucion,actor:x.created_by,hashSolicitud:x.hash_solicitud,
       idUbicacionReceptoraNs:x.id_ubicacion_receptora_ns,almacenReceptor:x.almacen_receptor});
    }return [{affectedRows:count}];
  }
  if(sql.startsWith('UPDATE almacen_ns_prestamos')){writes.push({sql,args});return [{affectedRows:1}];}
  throw Error('SQL inesperado: '+sql);
 },
 async beginTransaction(){calls.push('begin');staged=[]},async commit(){calls.push('commit');rows.push(...staged);staged=[]},
 async rollback(){calls.push('rollback');staged=[]},release(){calls.push('release')},destroy(){calls.push('destroy')}
 };
 const svc=createLoanService({async getConnection(){calls.push('acquire');return conn}},
 {activeSource:async()=>({loaded:true,loteImportacion:'lot'}),catalogLot:async()=>null,hasPermission:async(_id,code)=>{calls.push(code);return !options.denied},today:()=> '2026-12-15'});
 return {svc,calls,writes,rows:()=>rows};
}
test('devolución mixta: validación inmediata, destino derivado e idempotencia',async()=>{
 const f=fixture(),out=await f.svc.createReturn(scope,body(),req);assert.equal(out.items.length,2);
 assert.ok(out.items.every(x=>x.estatus==='VALIDADA'));assert.equal(out.items.find(x=>x.condicion==='FUNCIONAL').almacenReceptor,'General');
 assert.equal(out.items.find(x=>x.condicion==='DAÑADO').almacenReceptor,'Almacén Obsoleto');
 assert.ok(f.calls.includes(RETURN_PERMISSION));assert.equal(f.writes.length,1);
 const again=await f.svc.createReturn(scope,{...body(),items:body().items.reverse()},req);assert.equal(again.repetido,true);assert.equal(f.rows().length,2);
});
test('exceso acumulado, condición inválida y destino funcional impuesto',async()=>{
 const f=fixture(),input=body();input.items[0].cantidad='3';
 await assert.rejects(f.svc.createReturn(scope,input,req),{code:'ALMACEN_PRESTAMOS_SALDO_INSUFICIENTE'});assert.equal(f.writes.length,0);
 assert.throws(()=>normalizeReturn({...body(),items:[{idPrestamo:'11',cantidad:'1',condicion:'NUEVO'}]}));
 assert.throws(()=>normalizeReturn({...body(),items:[{idPrestamo:'11',cantidad:'1',condicion:'FUNCIONAL',idUbicacionReceptoraNs:'90'}]}));
});
test('falla cerrado con origen desconocido, Obsoletos inválido o empresa ajena',async()=>{
 for(const opts of [{parent:{...parent(),idUbicacionNs:null}},{warehouse:'General'},{parent:{...parent(),empresa:'United',idSubsidiariaNs:'5'}}]){
  const f=fixture(opts);await assert.rejects(f.svc.createReturn(scope,body(),req));assert.equal(f.writes.length,0);
 }
});
test('rollback y permiso separado',async()=>{
 const f=fixture({fail:true});await assert.rejects(f.svc.createReturn(scope,body(),req),/fallo escritura/);
 assert.equal(f.rows().length,0);assert.ok(f.calls.includes('rollback'));
 const d=fixture({denied:true});await assert.rejects(d.svc.createReturn(scope,body(),req),{status:403});
 assert.deepEqual(d.calls,['acquire',RETURN_PERMISSION,'release']);
});
test('cancelación prohibida con devoluciones incluso rechazadas',async()=>{
 const f=fixture({returns:[{idDevolucion:'8',idPrestamo:'11',estatus:'RECHAZADA',cantidad:'1.0000'}]});
 await assert.rejects(f.svc.cancelLoan(scope,'11',{motivo:'error'},req),{code:'ALMACEN_PRESTAMOS_CANCEL_DENIED'});assert.equal(f.writes.length,0);
 const ok=fixture();await ok.svc.cancelLoan(scope,'11',{motivo:'error'},req);assert.match(ok.writes[0].sql,/estatus_operativo='CANCELADO'/);
 assert.match(ok.writes[0].sql,/JSON_ARRAY_APPEND/);
});
test('corrección y rechazo trazables; exceso se bloquea',async()=>{
 const row={idDevolucion:'8',idPrestamo:'11',estatus:'VALIDADA',cantidad:'1.0000',condicion:'FUNCIONAL',idUbicacionReceptoraNs:'45',almacenReceptor:'General',observaciones:null};
 const f=fixture({returns:[row]});const out=await f.svc.changeReturn(scope,'8',{estatus:'RECHAZADA',motivo:'error'},req);
 assert.equal(out.estatus,'RECHAZADA');assert.match(f.writes[0].sql,/JSON_ARRAY_APPEND/);
 const g=fixture({returns:[row]});await assert.rejects(g.svc.changeReturn(scope,'8',{estatus:'VALIDADA',cantidad:'3.0001',motivo:'corregir'},req),{code:'ALMACEN_PRESTAMOS_SALDO_INSUFICIENTE'});
});
test('origen histórico sólo con evidencia y artículo identificado',async()=>{
 const f=fixture({parent:{...parent(),folio:null,idUbicacionNs:null,almacenOrigen:null}});
 const out=await f.svc.linkHistoricalOrigin(scope,'11',{idUbicacionNs:'45',motivo:'Vale original revisado'},req);
 assert.equal(out.folio,'HIST-11');assert.match(f.writes[0].sql,/JSON_ARRAY_APPEND/);
});
