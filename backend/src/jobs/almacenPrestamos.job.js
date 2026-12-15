'use strict';

// Corte 230 ya publicado: conservar sólo observaciones de salidas operativas
// pendientes. No crear otra copia del inventario ni conciliar por inferencia.
// Recordatorio semanal: motor oficial y destinatario explícitamente vinculado.
const EVENT='ALMACEN_PRESTAMOS_RECORDATORIO_SEMANAL';
const VISUAL='ALMACEN_PRESTAMOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL';
const INTERVAL_MS=15*60*1000;
function weekKey(parts){
  const date=new Date(parts.year+'-'+parts.month+'-'+parts.day+'T00:00:00Z');
  const day=date.getUTCDay()||7;
  if(day===1&&Number(parts.hour)<9)return null;
  date.setUTCDate(date.getUTCDate()-day+1);
  return date.toISOString().slice(0,10);
}
function createPrestamosJob({db,activeSource,fullScope,candidates,eventLookup,permission,scopeForUser,authorizeLoan,emit,localParts,logger}){
  let lastLot=null,lastWeek=null,running=false,timer=null;
  async function capture(){
    const conn=await db.getConnection();let began=false,discard=false;
    try{
      await conn.beginTransaction();began=true;
      const source=await activeSource(fullScope,conn,{lock:true});
      if(!source?.loaded||source.loteImportacion===lastLot){
        await conn.commit();began=false;return {revisados:0,lote:source?.loteImportacion||null};
      }
      const lot=source.loteImportacion;
      // No convertir ausencia de una fila de inventario a cero. El historial
      // conserva el stock de referencia original y el observado por corte.
      const [res]=await conn.query("UPDATE almacen_ns_prestamos p LEFT JOIN almacen_ns_inventario i ON i.id_lote=? "+
        'AND i.id_articulo_ns=p.id_articulo_ns AND i.id_subsidiaria_ns=p.id_subsidiaria_ns AND i.id_ubicacion_ns=p.id_ubicacion_origen_ns '+
        "SET p.historial_operativo=JSON_ARRAY_APPEND(COALESCE(p.historial_operativo,JSON_ARRAY()),'$',JSON_OBJECT("+
        "'tipo','CORTE_DIARIO','actor',NULL,'lote',?,'fechaCorte',?,'stockSalida',CAST(p.stock_corte_salida AS CHAR),"+
        "'stockObservado',CAST(i.fisico AS CHAR),'resultado',IF(i.fisico IS NULL,'SIN_DATO','PENDIENTE_CONTRASTE_433'))),"+
        'p.id_lote_inventario_revisado=?,p.stock_corte_revision=i.fisico '+
        "WHERE p.estatus_operativo='ACTIVO' AND p.folio_prestamo IS NOT NULL AND p.id_lote_inventario_conciliado IS NULL "+
        'AND p.id_subsidiaria_ns IN (?) AND p.id_lote_inventario_salida<>? AND NOT (p.id_lote_inventario_revisado <=> ?)',
        [lot,lot,source.fechaCorte,lot,fullScope.subsidiaryIds,lot,lot]);
      await conn.commit();began=false;lastLot=lot;
      return {lote:lot,revisados:Number(res.affectedRows||0)};
    }catch(e){
      if(began)try{await conn.rollback();}catch{discard=true;conn.destroy();}
      throw e;
    }finally{if(!discard)conn.release();}
  }
  async function remind(now=new Date()){
    const key=weekKey(localParts(now));
    if(!key||key===lastWeek)return {omitido:true};
    const event=await eventLookup(EVENT);
    // No saltarse el Panel de Control mediante el modo legacy.
    if(!event||Number(event.matriz_roles_configurada)!==1)return {omitido:true,motivo:'MATRIZ_NO_CONFIGURADA'};
    const byUser=new Map();
    for(const row of await candidates()){
      const uid=Number(row.idUsuario);
      if(!Number.isSafeInteger(uid)||uid<=0)continue;
      if(!byUser.has(uid))byUser.set(uid,[]);
      byUser.get(uid).push(row);
    }
    let sent=0;
    for(const [uid,rows] of byUser){
      if(!await permission(uid,VISUAL))continue;
      const scope=await scopeForUser(uid);
      if(!scope)continue;
      let allowed=false;
      for(const row of rows){try{authorizeLoan(scope,row);allowed=true;break;}catch(e){if(e.status!==404)throw e;}}
      if(!allowed)continue;
      const result=await emit({codigoEvento:EVENT,destinatarios:[uid],zonaOperativaNoAplica:true,excludeActor:false,
        eventInstanceKey:'almacen-prestamos-semanal:'+key+':'+uid,titulo:'Préstamos pendientes',
        mensaje:'Tienes material pendiente de devolución. Consulta tus préstamos en BLT NOW.',ruta:'#/almacen-prestamos'});
      if(!result?.ok)throw Error('No se completó la emisión del recordatorio.');
      sent+=Number(result.created||0);
    }
    lastWeek=key;
    return {semana:key,enviados:sent};
  }
  async function check(){
    if(running)return;
    running=true;
    try{
      try{await capture();}catch(e){logger.error('[ALMACEN_PRESTAMOS_CORTE]',e);}
      try{await remind();}catch(e){logger.error('[ALMACEN_PRESTAMOS_RECORDATORIO]',e);}
    }finally{running=false;}
  }
  function start(){
    if(timer)return timer;
    check().catch(e=>logger.error('[ALMACEN_PRESTAMOS_JOB]',e));
    timer=setInterval(()=>check().catch(e=>logger.error('[ALMACEN_PRESTAMOS_JOB]',e)),INTERVAL_MS);
    timer.unref?.();return timer;
  }
  function stop(){if(timer)clearInterval(timer);timer=null;}
  return {capture,remind,check,start,stop};
}
let job=null;
function startAlmacenPrestamosJob(){
  if(String(process.env.ALMACEN_PRESTAMOS_JOB_ENABLED||'true').toLowerCase()==='false')return null;
  if(!job){
    const db=require('../config/db'),ns=require('../modules/almacen/almacen.ns-query-service');
    const {buildAlmacenNsScope}=require('../modules/almacen/almacen.ns-access-guard');
    const {authorizedLoan}=require('../modules/almacen/almacen.prestamos-operation-service');
    const {getLoanReminderCandidates}=require('../modules/almacen/almacen.prestamos-query-service');
    const {hasEffectivePermission}=require('../services/permissions/effective-permission.service');
    const {resolveMasterAccess_gnral}=require('../services/alcance/alcance-resolver.service');
    const notificationRepository=require('../services/notifications/notification.repository');
    const {emitBusinessEventSafe_gnral}=require('../services/notifications/notification-business-emitter.service');
    const {mexicoCityParts}=require('../utils/temporal'),logger=require('../shared/logger');
    job=createPrestamosJob({db,activeSource:ns.activeSource,fullScope:buildAlmacenNsScope({corellian:true,united:true}),
      candidates:getLoanReminderCandidates,eventLookup:code=>notificationRepository.findEvent(db,code),
      permission:hasEffectivePermission,authorizeLoan:authorizedLoan,emit:emitBusinessEventSafe_gnral,localParts:mexicoCityParts,logger,
      async scopeForUser(uid){
        const identity={id_SB:uid};
        const corellian=await resolveMasterAccess_gnral(db,identity,'CORELLIAN');
        const united=await resolveMasterAccess_gnral(db,identity,'UNITED');
        return buildAlmacenNsScope({corellian:corellian.enabled===true,united:united.enabled===true});
      }});
  }
  return job.start();
}
function stopAlmacenPrestamosJob(){job?.stop();}
module.exports={createPrestamosJob,weekKey,startAlmacenPrestamosJob,stopAlmacenPrestamosJob,EVENT,VISUAL};
