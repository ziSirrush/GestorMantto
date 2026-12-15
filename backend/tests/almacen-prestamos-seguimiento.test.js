'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {exactTransferReference,parseOv,createLoanService,OV_PERMISSION,RECONCILE_PERMISSION}=require('../src/modules/almacen/almacen.prestamos-operation-service');
const scope={subsidiaryIds:['2'],subsidiaries:[{id:'2',domain:'CORELLIAN',aliases:['Corellian']}]};
const req={informationAccess:{actor_user_id:9,effective_user_id:9}};
const lot='4f040d33-9367-42ef-8cd6-691018b51cc2',folio='PRE-0123456789ABCDEF0123456789ABCDEF';
const movement=()=>({tipo:'Transferencia de inventario',documento:'TR-13',descripcion:'Referencia '+folio,fecha:'2026-12-14',cantidad:'-2.0000'});
function fixture(options={}){
 const writes=[],calls=[];
 const p={idPrestamo:'11',idArticuloNs:'33',folio,empresa:'Corellian',idSubsidiariaNs:'2',idUbicacionNs:'45',
   estatus:'ACTIVO',fecha:'2026-12-13',cantidad:'2.0000',stockSalida:'5.0000',loteSalida:'old',loteConciliado:null,referenciasOv:options.refs||null,...options.parent};
 const conn={async query(sql,args){
   calls.push({sql,args});
   if(sql.includes('FROM almacen_ns_prestamos WHERE id_prestamo IN'))return [[p]];
   if(sql.includes('FROM almacen_ns_prestamos_devoluciones WHERE id_prestamo IN'))return [options.returns||[]];
   if(sql.includes('FROM almacen_ns_movimientos m INNER JOIN'))return [[options.movement||movement()]];
   if(sql.startsWith('SELECT fisico FROM almacen_ns_inventario'))return [[{fisico:options.stock||'3.0000'}]];
   if(sql.startsWith('UPDATE almacen_ns_prestamos')){writes.push({sql,args});return [{affectedRows:1}];}
   throw Error('SQL inesperado: '+sql);
 },async beginTransaction(){},async commit(){},async rollback(){},release(){},destroy(){}};
 return {writes,calls,svc:createLoanService({async getConnection(){return conn}},
 {activeSource:async(_s,_c,o)=>{assert.equal(o.lock,true);return {loaded:true,loteImportacion:lot,fechaCorte:'2026-12-15'}},
 catalogLot:async()=>null,hasPermission:async(_id,perm)=>{calls.push(perm);return true},today:()=> '2026-12-15'})};
}
test('sólo referencia de transferencia exacta, no una salida genérica',()=>{
 assert.equal(exactTransferReference(movement(),folio),true);
 assert.equal(exactTransferReference({...movement(),tipo:'Factura'},folio),false);
 assert.equal(exactTransferReference({...movement(),descripcion:folio+'-OTRO'},folio),false);
 assert.equal(exactTransferReference({...movement(),descripcion:'otra'},folio),false);
});
test('OV pendiente: no confirma ni altera el saldo',async()=>{
 const f=fixture(),out=await f.svc.linkOv(scope,'11',{referenciaOv:'OV-123',cantidad:'1',motivo:'Instalado'},req);
 assert.equal(out.estatus,'PENDIENTE_CONFIRMACION_NS');assert.ok(f.calls.includes(OV_PERMISSION));
 assert.match(f.writes[0].sql,/ov_referencias_json=JSON_ARRAY_APPEND/);assert.ok(!f.writes[0].sql.includes('SET cantidad='));
 const g=fixture({refs:[{referenciaOv:'OV-123',cantidad:'1.0000',estatus:'PENDIENTE_CONFIRMACION_NS'}]});
 assert.equal((await g.svc.linkOv(scope,'11',{referenciaOv:'OV-123',cantidad:'1',motivo:'Instalado'},req)).repetido,true);
 assert.equal(g.writes.length,0);
 await assert.rejects(f.svc.linkOv(scope,'11',{referenciaOv:'OV-456',cantidad:'2.0001',motivo:'Instalado'},req),{code:'ALMACEN_PRESTAMOS_SALDO_INSUFICIENTE'});
 await assert.rejects(f.svc.linkOv(scope,'11',{referenciaOv:'OV-456',cantidad:'1',motivo:'Instalado',estatus:'CONFIRMADA'},req),{status:422});
});
test('conciliación requiere corte posterior, movimiento vigente, identidad y cantidad exacta',async()=>{
 const f=fixture(),out=await f.svc.confirmReconciliation(scope,'11',{idMovimiento:'91',loteInventario:lot,motivo:'Verificado'},req);
 assert.equal(out.ok,true);assert.ok(f.calls.includes(RECONCILE_PERMISSION));assert.match(f.writes[0].sql,/id_movimiento_conciliado=CAST/);
 for(const opts of [{movement:{...movement(),descripcion:'No vinculado'}},{movement:{...movement(),cantidad:'-1.0000'}},{movement:{...movement(),fecha:'2026-12-15'}},{stock:'4.0000'},{parent:{loteSalida:lot}}]){
  const g=fixture(opts);await assert.rejects(g.svc.confirmReconciliation(scope,'11',{idMovimiento:'91',loteInventario:lot,motivo:'Verificado'},req));assert.equal(g.writes.length,0);
 }
});
test('JSON OV no inventado',()=>{assert.deepEqual(parseOv(null),[]);assert.throws(()=>parseOv('{}'));});
