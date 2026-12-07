'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createLoanService,normalizePayload,decimalUnits,formatUnits,CREATE_PERMISSION} =
  require('../src/modules/almacen/almacen.prestamos-operation-service');

const LOT='4f040d33-9367-42ef-8cd6-691018b51cc2';
const KEY='af23c117-0489-4fa9-ae05-80fe04b73d09';
const DATE='2026-12-07';
const scope={subsidiaryIds:['2'],subsidiaries:[{id:'2',domain:'CORELLIAN',aliases:['Corellian','Corellian SA de CV']}]};
const req={informationAccess:{actor_user_id:9,effective_user_id:9}};
const input=()=>({solicitudId:KEY,loteInventario:LOT,idSubsidiariaNs:'2',idUbicacionNs:'45',
  responsable:'ANA',sitio:'AD 1',items:[{idArticuloNs:'22',cantidad:'1.2500'},{idArticuloNs:'11',cantidad:'2'}]});
const stock=()=>[
  {idArticuloNs:'11',articulo:'Parte A',almacen:'General',fisico:'5.0000'},
  {idArticuloNs:'22',articulo:'Parte B',almacen:'General',fisico:'2.0000'}
];
function fixture(options={}) {
  let records=[],pending=[],nextId=0;
  const calls=[],writes=[];
  const conn={
    async query(sql,params){
      calls.push({sql,params});
      if (sql.includes('FROM almacen_ns_prestamos WHERE folio_prestamo=?')) {
        if(options.schemaMissing)throw Object.assign(new Error('unknown column'),{code:'ER_BAD_FIELD_ERROR'});
        return [[...records,...pending].filter(x=>x.folio===params[0])];
      }
      if(sql.includes('FROM almacen_ns_inventario WHERE id_lote=')) return [options.stock || stock()];
      if(sql.includes('AS cortesPendientes')) return [options.reservations || []];
      if(sql.includes('FROM almacen_ns_catalogo_articulos')) return [[
        {idArticuloNs:'11',ag:'AG-11',categoria:'Control'},
        {idArticuloNs:'22',ag:null,categoria:null}
      ]];
      if(sql.startsWith('INSERT INTO almacen_ns_prestamos')){
        writes.push({sql,params});
        if(options.failInsert)throw new Error('fallo simulado');
        const columns=sql.slice(sql.indexOf('(')+1,sql.indexOf(')')).split(',');
        const count=params.length/columns.length;
        for(let i=0;i<count;i++){
          const r=Object.fromEntries(columns.map((key,j)=>[key,params[i*columns.length+j]]));
          pending.push({idPrestamo:String(++nextId),folio:r.folio_prestamo,linea:r.linea_folio,
            idArticuloNs:r.id_articulo_ns,articulo:r.nombre_articulo,ag:r.ag,cantidad:r.cantidad,
            idSubsidiariaNs:r.id_subsidiaria_ns,idUbicacionNs:r.id_ubicacion_origen_ns,
            almacenOrigen:r.almacen_origen,almacenDestino:r.almacen_destino,responsable:r.responsable,
            sitio:r.sitio,fecha:r.fecha_evento,loteInventario:r.id_lote_inventario_salida,
            hashSolicitud:r.hash_solicitud,actor:r.created_by});
        }
        return [{affectedRows:count}];
      }
      throw new Error('SQL no reconocido: '+sql);
    },
    async beginTransaction(){calls.push('begin');pending=[]},
    async commit(){calls.push('commit');records.push(...pending);pending=[]},
    async rollback(){calls.push('rollback');pending=[]},
    release(){calls.push('release')},destroy(){calls.push('destroy')}
  };
  const db={async getConnection(){calls.push('acquire');return conn}};
  const svc=createLoanService(db,{
    async activeSource(s,c,flags){assert.equal(c,conn);assert.equal(s,scope);assert.equal(flags.lock,true);calls.push('lock-cut');return options.source===undefined?{loaded:true,loteImportacion:LOT,fechaCorte:DATE}:options.source},
    async catalogLot(c){assert.equal(c,conn);return options.noCatalog?null:'catalog'},
    async hasPermission(actor,code,c){assert.equal(actor,9);assert.equal(c,conn);assert.equal(code,CREATE_PERMISSION);calls.push('permission');return !options.denied},
    today:()=>DATE
  });
  return {svc,calls,writes,records:()=>records};
}
test('alta multiarticulo atómica, folio único, origen oficial y valores canónicos',async()=>{
  const f=fixture(),out=await f.svc.createLoan(scope,input(),req);
  assert.equal(out.ok,true);assert.equal(out.repetido,false);assert.match(out.folio,/^PRE-[A-F0-9]{32}$/);
  assert.equal(out.items.length,2);assert.equal(out.items[0].idArticuloNs,'11');
  assert.equal(out.items[0].cantidad,'2.0000');assert.equal(out.items[1].cantidad,'1.2500');
  assert.equal(out.almacenOrigen,'General');assert.equal(out.almacenDestino,'Almacén Préstamos');
  assert.equal(out.fecha,DATE);assert.equal(out.items[0].ag,'AG-11');assert.equal(out.items[1].ag,null);
  assert.equal(f.writes.length,1);assert.equal(f.records().length,2);
  assert.ok(f.calls.indexOf('permission')<f.calls.indexOf('begin'));
  assert.ok(f.calls.indexOf('lock-cut')<f.calls.indexOf('commit'));
  assert.equal(f.calls.at(-1),'release');
  const queries=f.calls.filter(x=>typeof x==='object');
  assert.ok(queries.filter(x=>x.sql.startsWith('INSERT')).every(x=>x.sql.startsWith('INSERT INTO almacen_ns_prestamos')));
  assert.ok(queries.some(x=>x.sql.includes('id_subsidiaria_ns=?')&&x.params.includes('2')&&x.params.includes('45')));
});
test('reintento idempotente incluso con orden distinto; rechaza cambio de contenido',async()=>{
  const f=fixture(),first=await f.svc.createLoan(scope,input(),req);
  const reversed=input();reversed.items.reverse();
  const again=await f.svc.createLoan(scope,reversed,req);
  assert.equal(again.folio,first.folio);assert.equal(again.repetido,true);assert.equal(f.writes.length,1);
  const changed=input();changed.sitio='Otro';
  await assert.rejects(f.svc.createLoan(scope,changed,req),{status:409,code:'ALMACEN_PRESTAMOS_REQUEST_CONFLICT'});
  assert.equal(f.records().length,2);
});
test('alcance y visor: no se adquiere conexión ni se confía en identidad del cliente',async()=>{
  const f=fixture();
  await assert.rejects(f.svc.createLoan(scope,{...input(),idSubsidiariaNs:'5'},req),{status:403});
  await assert.rejects(f.svc.createLoan(scope,input(),{...req,viewerContext:{active:true}}),{status:403});
  await assert.rejects(f.svc.createLoan(scope,input(),{informationAccess:{actor_user_id:9,effective_user_id:8}}),{status:403});
  await assert.rejects(f.svc.createLoan(scope,{...input(),created_by:9},req),{status:422});
  assert.deepEqual(f.calls,[]);
});
test('permiso visual no basta para registrar; falla antes de iniciar transacción',async()=>{
  const f=fixture({denied:true});
  await assert.rejects(f.svc.createLoan(scope,input(),req),{status:403,code:'FUNCTIONAL_PERMISSION_DENIED'});
  assert.deepEqual(f.calls,['acquire','permission','release']);
});
test('cantidades exactas, límites, IDs grandes y duplicados',()=>{
  assert.equal(formatUnits(decimalUnits('1.0001','cantidad',true)),'1.0001');
  assert.equal(normalizePayload({...input(),items:[{idArticuloNs:'18446744073709551615',cantidad:'0.0001'}]}).items[0].idArticuloNs,'18446744073709551615');
  for(const item of [
    {idArticuloNs:'11',cantidad:'0'},
    {idArticuloNs:'11',cantidad:'-1'},
    {idArticuloNs:'11',cantidad:'1.00001'},
    {idArticuloNs:'11',cantidad:0.1},
    {idArticuloNs:'18446744073709551616',cantidad:'1'},
    {idArticuloNs:'11',cantidad:'10000000000000000.0000'}
  ])assert.throws(()=>normalizePayload({...input(),items:[item]}),{status:422});
  assert.throws(()=>normalizePayload({...input(),items:[input().items[0],input().items[0]]}),{status:422});
});
test('corte obsoleto, no publicado o de otro día: falla cerrado',async()=>{
  for(const source of [null,{loaded:false,loteImportacion:LOT,fechaCorte:DATE},{loaded:true,loteImportacion:LOT,fechaCorte:'2026-12-06'},{loaded:true,loteImportacion:KEY,fechaCorte:DATE}]){
    const f=fixture({source});
    await assert.rejects(f.svc.createLoan(scope,input(),req),{code:'ALMACEN_PRESTAMOS_CORTE_INVALID'});
    assert.equal(f.writes.length,0);assert.ok(f.calls.includes('rollback'));assert.equal(f.calls.at(-1),'release');
  }
});
test('reserva exacta del mismo corte impide sobreasignar existencias',async()=>{
  const f=fixture({reservations:[{idArticuloNs:'22',reservado:'0.7501',cortesPendientes:0}]});
  await assert.rejects(f.svc.createLoan(scope,input(),req),{code:'ALMACEN_PRESTAMOS_STOCK_INSUFICIENTE'});
  assert.equal(f.writes.length,0);
  const exact=fixture({reservations:[{idArticuloNs:'22',reservado:'0.7500',cortesPendientes:0}]});
  assert.equal((await exact.svc.createLoan(scope,input(),req)).ok,true);
});
test('corte anterior no conciliado: no se presume salida de NS ni se duplica el descuento',async()=>{
  const f=fixture({reservations:[{idArticuloNs:'11',reservado:'0.0000',cortesPendientes:1}]});
  await assert.rejects(f.svc.createLoan(scope,input(),req),{code:'ALMACEN_PRESTAMOS_CONCILIACION_PENDIENTE'});
  assert.equal(f.writes.length,0);
});
test('artículo ajeno al almacén o almacén sin identificación se rechazan',async()=>{
  for(const rows of [[stock()[0]],[stock()[0],{...stock()[1],almacen:'Otro'}]]){
    const f=fixture({stock:rows});
    await assert.rejects(f.svc.createLoan(scope,input(),req),{status:409});
    assert.equal(f.writes.length,0);
  }
});
test('catálogo ausente no inventa AG ni costos',async()=>{
  const f=fixture({noCatalog:true});
  const r=await f.svc.createLoan(scope,input(),req);
  assert.ok(r.items.every(i=>i.ag===null));
  assert.ok(!f.writes[0].sql.includes('costo_unitario'));
});
test('rollback ante fallo de escritura; SQL pendiente no habilita altas',async()=>{
  const f=fixture({failInsert:true});
  await assert.rejects(f.svc.createLoan(scope,input(),req),/fallo simulado/);
  assert.equal(f.records().length,0);assert.ok(f.calls.includes('rollback'));
  const missing=fixture({schemaMissing:true});
  await assert.rejects(missing.svc.createLoan(scope,input(),req),{code:'ALMACEN_PRESTAMOS_SCHEMA_REQUIRED'});
  assert.equal(missing.writes.length,0);assert.ok(missing.calls.includes('rollback'));
});
test('contrato de escritura protegido y corte bloqueado por el mismo registro que el publicador',()=>{
  const root=path.resolve(__dirname,'../src/modules/almacen');
  const routes=fs.readFileSync(path.join(root,'almacen.routes.js'),'utf8');
  const query=fs.readFileSync(path.join(root,'almacen.ns-query-service.js'),'utf8');
  const sync=fs.readFileSync(path.join(root,'almacen.ns-sync-service.js'),'utf8');
  assert.match(routes,/router\.post\('\/prestamos',\.\.\.guard\(PERMISSION\.prestamos\)/);
  assert.match(routes,/hasPermission:hasEffectivePermission/);
  assert.match(query,/clave_inventario_activo=1[\s\S]*?lock \? ' FOR UPDATE'/);
  assert.match(sync,/FROM almacen_ns_lotes WHERE tipo_fuente='INVENTARIO_230' AND activo=1 FOR UPDATE/);
});
