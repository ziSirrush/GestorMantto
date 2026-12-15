'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const dbPath=require.resolve('../src/config/db.js');
const calls=[];
const lot='4f040d33-9367-42ef-8cd6-691018b51cc2';
const scope={domains:['CORELLIAN'],subsidiaryIds:['2'],subsidiaries:[{id:'2',domain:'CORELLIAN',aliases:['Corellian','Corellian SA de CV']}]};
let mode='context';
const fakeDb={async query(sql,args){
 calls.push({sql,args});
 if(sql.includes('clave_inventario_activo=1'))return [[{loteImportacion:lot,fechaCorte:require('../src/utils/temporal').mexicoCityDate()}]];
 if(sql.includes('COUNT(*) AS filas FROM almacen_ns_inventario'))return [[{filas:3}]];
 if(sql.includes('GROUP BY id_subsidiaria_ns,id_ubicacion_ns HAVING'))return [[{idSubsidiariaNs:'2',idUbicacionNs:'45',almacen:'General'}]];
 if(sql.includes('FROM usuarios WHERE estado=1'))return [[{idUsuario:'9',nombre:'Ana',empresa:'Corellian SA de CV'},{idUsuario:'10',nombre:'Otro',empresa:'United'}]];
 if(sql.includes("tipo_fuente='CATALOGO_ARTICULOS'"))return [[]];
 if(sql.includes('AS cortesPendientes'))return [[{idArticuloNs:'9007199254740993',reservado:'0.1000',cortesPendientes:0},{idArticuloNs:'12',reservado:'0.0000',cortesPendientes:1}]];
 if(sql.startsWith('SELECT CAST(v.idArticuloNs AS CHAR)'))return [[{idArticuloNs:'9007199254740993',articulo:'A',fisico:'0.3000'},{idArticuloNs:'12',articulo:'B',fisico:'9.0000'}]];
 if(sql.startsWith('SELECT COUNT(*) AS total FROM ('))return [[{total:2}]];
 if(sql.includes('p.historial_operativo AS historial'))return [mode==='denied'?[]:[{id:'1',empresa:'Corellian',idSubsidiariaNs:'2',folio:'HIST-1',historial:'[{"tipo":"ORIGEN_HISTORICO"}]'}]];
 if(sql.includes('historial_operativo AS historial')&&sql.includes('FROM almacen_ns_prestamos_devoluciones'))return [[{id:'3',folio:'DEV-X',historial:null}]];
 throw Error('SQL no reconocido: '+sql);
}};
require.cache[dbPath]={id:dbPath,filename:dbPath,loaded:true,exports:fakeDb};
const ns=require('../src/modules/almacen/almacen.ns-query-service');
test('contexto: almacenes con identidad real, usuarios activos sólo del alcance y corte vigente',async()=>{
 calls.length=0;const out=await ns.getLoanUiContext(scope,{includeUsers:true});
 assert.equal(out.corteVigente,true);assert.equal(out.warehouses[0].idUbicacionNs,'45');
 assert.deepEqual(out.users,[{idUsuario:'9',nombre:'Ana',idSubsidiariaNs:'2'}]);
 assert.ok(calls.some(x=>x.sql.includes('id_subsidiaria_ns IN (?)')&&x.args.some(a=>Array.isArray(a)&&a[0]==='2')));
 calls.length=0;await ns.getLoanUiContext(scope);assert.ok(!calls.some(x=>x.sql.includes('FROM usuarios')));
});
test('existencia por ubicación sin agrupar: decimal exacto, reserva y bloqueo anterior',async()=>{
 calls.length=0;const out=await ns.getLoanStockPage(scope,{idSubsidiariaNs:'2',idUbicacionNs:'45',q:'A'});
 assert.equal(out.rows[0].idArticuloNs,'9007199254740993');assert.equal(out.rows[0].disponible,'0.2000');
 assert.equal(out.rows[1].bloqueado,true);assert.equal(out.rows[1].disponible,null);assert.equal(out.rows[1].motivo,'CONCILIACION_PENDIENTE');
 assert.ok(calls.some(x=>x.sql.includes('v.idSubsidiariaNs=? AND v.idUbicacionNs=?')&&x.args.includes('45')));
 calls.length=0;await assert.rejects(ns.getLoanStockPage(scope,{idSubsidiariaNs:'5',idUbicacionNs:'45'}),{status:403});assert.equal(calls.length,0);
});
test('historial separado y protegido por el padre',async()=>{
 calls.length=0;mode='context';const out=await ns.getLoanHistory(scope,'1');
 assert.equal(out.historial[0].tipo,'ORIGEN_HISTORICO');assert.deepEqual(out.devoluciones[0].historial,[]);
 assert.ok(calls[0].sql.includes('p.id_subsidiaria_ns IN (?)'));
 calls.length=0;mode='denied';await assert.rejects(ns.getLoanHistory(scope,'1'),{status:404});assert.equal(calls.length,1);
});
