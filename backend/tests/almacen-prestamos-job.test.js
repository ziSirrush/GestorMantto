'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createPrestamosJob,weekKey,EVENT,VISUAL}=require('../src/jobs/almacenPrestamos.job');
const monday={year:'2026',month:'12',day:'14',hour:'09'};
const scope={subsidiaryIds:['2','3','5']};
function fixture(options={}){
 const calls=[],events=[],conn={async beginTransaction(){calls.push('begin')},async commit(){calls.push('commit')},async rollback(){calls.push('rollback')},
   release(){calls.push('release')},destroy(){},async query(sql,args){calls.push({sql,args});if(options.error)throw Error('fallo');return [{affectedRows:2}]}};
 const svc=createPrestamosJob({db:{async getConnection(){return conn}},activeSource:async(_s,_c,opts)=>{assert.equal(opts.lock,true);return {loaded:true,loteImportacion:'L1',fechaCorte:'2026-12-15'}},
   fullScope:scope,localParts:()=>monday,candidates:async()=>[{idUsuario:'9',empresa:'Corellian'},{idUsuario:'10',empresa:'United'},{idUsuario:'11',empresa:'Corellian'}],
   eventLookup:async code=>{assert.equal(code,EVENT);return {matriz_roles_configurada:options.noMatrix?0:1}},
   permission:async(uid,code)=>{assert.equal(code,VISUAL);return uid!==11},scopeForUser:async()=>({company:'Corellian'}),
   authorizeLoan:(s,row)=>{if(s.company!==row.empresa)throw Object.assign(Error('denied'),{status:404})},
   emit:async row=>{events.push(row);return {ok:true,created:1}},logger:{error(){}}});
 return {svc,calls,events};
}
test('corte diario sólo registra observación por lote; no acredita inventario ni confirma',async()=>{
 const f=fixture();assert.equal((await f.svc.capture()).revisados,2);
 assert.equal((await f.svc.capture()).revisados,0);
 const writes=f.calls.filter(x=>typeof x==='object');assert.equal(writes.length,1);
 assert.match(writes[0].sql,/NOT \(p.id_lote_inventario_revisado <=> \?\)/);
 assert.match(writes[0].sql,/IF\(i.fisico IS NULL,'SIN_DATO'/);
 assert.ok(!writes[0].sql.includes('id_lote_inventario_conciliado='));
});
test('recordatorio semanal: matriz, permiso, dominio y deduplicación',async()=>{
 const f=fixture();assert.equal((await f.svc.remind()).enviados,1);
 assert.deepEqual(f.events[0].destinatarios,[9]);assert.equal(f.events[0].eventInstanceKey,'almacen-prestamos-semanal:2026-12-14:9');
 assert.equal((await f.svc.remind()).omitido,true);assert.equal(f.events.length,1);
 const g=fixture({noMatrix:true});assert.equal((await g.svc.remind()).motivo,'MATRIZ_NO_CONFIGURADA');assert.equal(g.events.length,0);
});
test('lunes 09:00 hora civil; corte de semana y rollback',async()=>{
 assert.equal(weekKey({...monday,hour:'08'}),null);assert.equal(weekKey({...monday,day:'15'}),'2026-12-14');
 const f=fixture({error:true});await assert.rejects(f.svc.capture(),/fallo/);assert.ok(f.calls.includes('rollback'));assert.equal(f.calls.at(-1),'release');
});

test('job: calendario real mediante la utilidad pública de CDMX',()=>{
 const {mexicoCityParts}=require('../src/utils/temporal');
 // Lunes 14 de diciembre de 2026: 08:59 y 09:00 en CDMX (UTC-6).
 assert.equal(typeof mexicoCityParts,'function');
 assert.equal(weekKey(mexicoCityParts(new Date('2026-12-14T14:59:00Z'))),null);
 assert.equal(weekKey(mexicoCityParts(new Date('2026-12-14T15:00:00Z'))),'2026-12-14');
 assert.equal(weekKey(mexicoCityParts(new Date('2026-12-15T02:00:00Z'))),'2026-12-14');
});
