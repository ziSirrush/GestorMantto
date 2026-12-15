'use strict';

// BLT NOW | Almacen > Prestamos | Fase 2: alta atomica multiarticulo.
// Las filas historicas permanecen intactas. Inventario 230 es solo lectura.
// La conciliacion no se presume: si cambia el corte, las reservas anteriores
// sin evidencia conciliada bloquean nuevas salidas del mismo articulo/almacen.
const crypto = require('node:crypto');
const { mexicoCityDate } = require('../../utils/temporal');

const CREATE_PERMISSION = 'ALMACEN_PRESTAMOS_OPERACIONES_REGISTRAR.CREAR';
const RETURN_PERMISSION = 'ALMACEN_PRESTAMOS_OPERACIONES_DEVOLVER.CREAR';
const EDIT_PERMISSION = 'ALMACEN_PRESTAMOS_OPERACIONES_CORREGIR.EDITAR';
const CANCEL_PERMISSION = 'ALMACEN_PRESTAMOS_OPERACIONES_CANCELAR.DESACTIVAR';
const OV_PERMISSION = 'ALMACEN_PRESTAMOS_OPERACIONES_OV.EDITAR';
const RECONCILE_PERMISSION = 'ALMACEN_PRESTAMOS_OPERACIONES_CONCILIAR.EJECUTAR';
const DESTINATION = 'Almacén Préstamos';
const MAX_LINES = 100;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const MAX_U64 = 18446744073709551615n;
const MAX_DEC4 = 99999999999999999999n;
const sha = value => crypto.createHash('sha256').update(value).digest('hex');

function error(message, status = 422, code = 'ALMACEN_PRESTAMOS_INVALID', details) {
  const e = new Error(message);
  Object.assign(e, {status,code});
  if (details) e.details = details;
  return e;
}
function object(value, fields, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !fields.includes(key))) throw error(label + ': campos inválidos.');
}
function text(value, max, name) {
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > max ||
      /[\u0000-\u001f\u007f]/.test(value)) throw error(name + ': texto inválido.');
  return value.trim();
}
function uuid(value, name) {
  if (typeof value !== 'string' || !UUID.test(value)) throw error(name + ': UUID requerido.');
  return value.toLowerCase();
}
function articleId(value) {
  if ((typeof value !== 'string' && typeof value !== 'number') ||
      (typeof value === 'number' && !Number.isSafeInteger(value)) ||
      !/^[1-9]\d{0,19}$/.test(String(value)) || BigInt(value) > MAX_U64)
    throw error('ID de artículo NetSuite inválido; enviar IDs grandes como texto.');
  return String(value);
}
function decimalUnits(value, label, input = false) {
  // DECIMAL(20,4): sin redondeo binario, sin notación científica.
  // Para fracciones en JSON exigir texto; los enteros seguros también son válidos.
  if (input && typeof value === 'number' && !Number.isSafeInteger(value))
    throw error(label + ': enviar cantidades fraccionarias como texto decimal.');
  if (typeof value !== 'string' && typeof value !== 'number')
    throw error(label + ': decimal inválido.');
  const match = /^(-?)(\d{1,24})(?:\.(\d{1,4}))?$/.exec(String(value));
  if (!match) throw error(label + ': decimal inválido.');
  const units = BigInt(match[2]) * 10000n + BigInt((match[3] || '').padEnd(4,'0'));
  const signed = match[1] ? -units : units;
  if (input && (signed <= 0n || signed > MAX_DEC4)) throw error(label + ': cantidad positiva fuera de rango.');
  return signed;
}
function formatUnits(units) {
  const sign = units < 0n ? '-' : '';
  const abs = units < 0n ? -units : units;
  return sign + String(abs / 10000n) + '.' + String(abs % 10000n).padStart(4,'0');
}
function normalizePayload(input) {
  object(input,['solicitudId','loteInventario','idSubsidiariaNs','idUbicacionNs','responsable','sitio','items','idUsuarioResponsable'],'Préstamo');
  const normalized = {
    solicitudId:uuid(input.solicitudId,'solicitudId'),
    loteInventario:uuid(input.loteInventario,'loteInventario'),
    idSubsidiariaNs:text(input.idSubsidiariaNs,50,'Subsidiaria'),
    idUbicacionNs:text(input.idUbicacionNs,50,'Almacén de origen'),
    responsable:text(input.responsable,255,'Responsable'),
    sitio:text(input.sitio,500,'Sitio')
  };
  if(input.idUsuarioResponsable!=null) normalized.idUsuarioResponsable=articleId(input.idUsuarioResponsable);
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > MAX_LINES)
    throw error('Enviar entre 1 y ' + MAX_LINES + ' artículos.');
  const seen = new Set();
  normalized.items = input.items.map(item => {
    object(item,['idArticuloNs','cantidad'],'Artículo');
    const id = articleId(item.idArticuloNs);
    if (seen.has(id)) throw error('No se admiten artículos repetidos en el mismo folio.');
    seen.add(id);
    return {idArticuloNs:id,cantidad:formatUnits(decimalUnits(item.cantidad,'Cantidad',true))};
  }).sort((a,b) => BigInt(a.idArticuloNs) < BigInt(b.idArticuloNs) ? -1 : 1);
  return normalized;
}
function companyKey(value) {
  return String(value == null ? '' : value).normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[\s.,]/g, '');
}

function authorizedLoan(scope,row) {
  const matches=(scope?.subsidiaries||[]).filter(s=>
    (scope?.subsidiaryIds||[]).includes(String(s.id)) &&
    (row.idSubsidiariaNs==null||String(s.id)===String(row.idSubsidiariaNs)) &&
    [s.domain,String(s.id),...(s.aliases||[])].some(x=>companyKey(x)===companyKey(row.empresa)));
  if(matches.length!==1)throw error('Préstamo no disponible en tu alcance.',404,'ALMACEN_PRESTAMOS_NOT_FOUND');
  return matches[0];
}
function condition(value){
  if(!['FUNCIONAL','DAÑADO'].includes(value))throw error('Condición física: FUNCIONAL o DAÑADO.');
  return value;
}
function optionalText(value,max,name){return value==null||value===''?null:text(value,max,name);}
function normalizeReturn(input){
  object(input,['solicitudId','personalDevuelve','sitioOrigen','items'],'Devolución');
  const out={solicitudId:uuid(input.solicitudId,'solicitudId'),personalDevuelve:text(input.personalDevuelve,255,'Personal'),
    sitioOrigen:text(input.sitioOrigen,500,'Sitio')};
  if(!Array.isArray(input.items)||!input.items.length||input.items.length>MAX_LINES)throw error('Cantidad de líneas inválida.');
  const seen=new Set();
  out.items=input.items.map(item=>{
    object(item,['idPrestamo','cantidad','condicion','idUbicacionReceptoraNs','observaciones'],'Devolución');
    const id=articleId(item.idPrestamo),cond=condition(item.condicion),key=id+':'+cond;
    if(seen.has(key))throw error('Línea duplicada.');seen.add(key);
    const dest=optionalText(item.idUbicacionReceptoraNs,50,'Almacén receptor');
    if(cond==='DAÑADO'&&!dest)throw error('Selecciona el almacén de Obsoletos.');
    if(cond==='FUNCIONAL'&&dest)throw error('El material funcional regresa al almacén original.');
    return {idPrestamo:id,cantidad:formatUnits(decimalUnits(item.cantidad,'Cantidad',true)),
      condicion:cond,idUbicacionReceptoraNs:dest,observaciones:optionalText(item.observaciones,4000,'Observaciones')};
  }).sort((a,b)=>a.idPrestamo===b.idPrestamo?a.condicion.localeCompare(b.condicion):BigInt(a.idPrestamo)<BigInt(b.idPrestamo)?-1:1);
  return out;
}
function parseOv(value){
  if(value==null)return [];
  const rows=typeof value==='string'?JSON.parse(value):value;
  if(!Array.isArray(rows))throw error('Referencias OV inconsistentes.',409);
  return rows;
}
function exactTransferReference(row,folio){
  if(!/^PRE-[A-F0-9]{32}$/i.test(folio||'')||companyKey(row.tipo)!=='TRANSFERENCIADEINVENTARIO')return false;
  return [row.documento,row.descripcion].some(x=>String(x||'').toUpperCase().split(/[^A-Z0-9_-]+/).includes(folio.toUpperCase()));
}
function actorId(req) {
  const info = req && req.informationAccess;
  const actor = Number(info && info.actor_user_id);
  if (!Number.isSafeInteger(actor) || actor <= 0 || actor !== Number(info && info.effective_user_id) ||
      req?.viewerContext?.active) throw error('La operación requiere identidad efectiva propia.',403,'ALMACEN_PRESTAMOS_ACTOR_DENIED');
  return actor;
}
function companyFor(scope, subsidiaryId) {
  const ids = scope && scope.subsidiaryIds;
  const companies = scope && scope.subsidiaries;
  const company = Array.isArray(companies) && companies.find(row => String(row.id) === subsidiaryId);
  if (!Array.isArray(ids) || !ids.includes(subsidiaryId) || !company)
    throw error('Subsidiaria fuera de tu alcance autorizado.',403,'ALMACEN_NS_SCOPE_UNRESOLVED');
  // Usar el alias oficial del Guard, compatible con las consultas historicas.
  const name = company.aliases?.[1] || company.aliases?.[0];
  if (!name) throw error('No se pudo resolver la empresa.',403,'ALMACEN_NS_SCOPE_UNRESOLVED');
  return name;
}
const idList = ids => ids.map(() => 'CAST(? AS UNSIGNED)').join(',');
async function getLoanReservations(conn,lot,subsidiary,location,ids){
  if(!ids.length)return new Map();
  const [rows]=await conn.query(
    'SELECT CAST(id_articulo_ns AS CHAR) AS idArticuloNs, '+
    'SUM(CASE WHEN id_lote_inventario_salida=? THEN cantidad ELSE 0 END) AS reservado, '+
    'SUM(CASE WHEN NOT (id_lote_inventario_salida <=> ?) THEN 1 ELSE 0 END) AS cortesPendientes '+
    "FROM almacen_ns_prestamos WHERE folio_prestamo IS NOT NULL AND estatus_operativo='ACTIVO' AND id_lote_inventario_conciliado IS NULL "+
    'AND id_subsidiaria_ns=? AND id_ubicacion_origen_ns=? AND id_articulo_ns IN ('+idList(ids)+') GROUP BY id_articulo_ns',
    [lot,lot,subsidiary,location,...ids]);
  return new Map(rows.map(row=>[String(row.idArticuloNs),row]));
}
function loanStockState(row,reservation){
  const physical=decimalUnits(row.fisico,'Existencia del corte');
  const reserved=decimalUnits(reservation?.reservado??'0','Reserva');
  const prior=Number(reservation?.cortesPendientes||0)>0;
  const available=physical-reserved;
  return {physical,reserved,available,prior,blocked:prior||physical<0n||reserved<0n||available<0n};
}
function response(rows, repeated) {
  return {
    ok:true, repetido:repeated, folio:rows[0].folio,
    fecha:rows[0].fecha, idSubsidiariaNs:rows[0].idSubsidiariaNs,
    idUbicacionNs:rows[0].idUbicacionNs, almacenOrigen:rows[0].almacenOrigen,
    almacenDestino:rows[0].almacenDestino, responsable:rows[0].responsable,
    sitio:rows[0].sitio, loteInventario:rows[0].loteInventario,
    items:rows.map(row => ({
      idPrestamo:String(row.idPrestamo), linea:Number(row.linea),
      idArticuloNs:String(row.idArticuloNs), articulo:row.articulo,
      ag:row.ag, cantidad:String(row.cantidad)
    }))
  };
}
async function readFolio(conn, folio) {
  const [rows] = await conn.query(
    'SELECT CAST(id_prestamo AS CHAR) AS idPrestamo, folio_prestamo AS folio, linea_folio AS linea, ' +
    'CAST(id_articulo_ns AS CHAR) AS idArticuloNs, nombre_articulo AS articulo, ag, cantidad, ' +
    'id_subsidiaria_ns AS idSubsidiariaNs,id_ubicacion_origen_ns AS idUbicacionNs, ' +
    'almacen_origen AS almacenOrigen,almacen_destino AS almacenDestino,responsable,sitio,fecha_evento AS fecha, ' +
    'id_lote_inventario_salida AS loteInventario,hash_solicitud AS hashSolicitud,created_by AS actor ' +
    'FROM almacen_ns_prestamos WHERE folio_prestamo=? ORDER BY linea_folio', [folio]
  );
  return rows;
}
function sameRequest(rows, actor, input, digest) {
  return rows.length === input.items.length && rows.every((row,i) =>
    Number(row.actor) === actor && row.hashSolicitud === digest &&
    row.idSubsidiariaNs === input.idSubsidiariaNs && row.idUbicacionNs === input.idUbicacionNs &&
    Number(row.linea) === i+1 && String(row.idArticuloNs) === input.items[i].idArticuloNs &&
    String(row.cantidad) === input.items[i].cantidad);
}
function createLoanService(db, {activeSource,catalogLot,hasPermission,today=mexicoCityDate}) {
  if (!db || ![activeSource,catalogLot,hasPermission,today].every(x=>typeof x==='function'))
    throw new Error('Dependencias oficiales de Prestamos incompletas.');
  async function createLoan(scope, body, req) {
    const input = normalizePayload(body);
    const actor = actorId(req);
    const company = companyFor(scope,input.idSubsidiariaNs);
    // El cliente provee una clave de reintento, no el folio ni el actor.
    // Namespace por usuario; el hash del contenido evita reutilizar la clave
    // para una operación distinta, incluso después de cambiar el corte.
    const folio = 'PRE-' + sha(JSON.stringify([actor,input.solicitudId])).slice(0,32).toUpperCase();
    const digest = sha(JSON.stringify(input));
    const ids = input.items.map(row=>row.idArticuloNs);
    const slots = idList(ids);
    const conn = await db.getConnection();
    let transaction = false;
    let discard = false;
    try {
      // El router ya exige el acceso visual y alcance maestro; esta es la
      // segunda capa funcional (alta). No es una aprobación de negocio.
      if (!await hasPermission(actor,CREATE_PERMISSION,conn))
        throw error('No tienes permiso para registrar préstamos.',403,'FUNCTIONAL_PERMISSION_DENIED');
      await conn.beginTransaction();
      transaction = true;
      // El publicador de Inventario 230 bloquea esta misma fila activa antes de
      // mover existencias. Se serializan las altas y los cambios de corte.
      // No hay snapshot de lectura previo a adquirir el bloqueo.
      const source = await activeSource(scope,conn,{lock:true});
      const existing = await readFolio(conn,folio);
      if (existing.length) {
        if (!sameRequest(existing,actor,input,digest))
          throw error('La solicitud ya se utilizó con otros datos.',409,'ALMACEN_PRESTAMOS_REQUEST_CONFLICT');
        await conn.commit(); transaction=false;
        return response(existing,true);
      }
      if(input.idUsuarioResponsable)await validateResponsible(conn,scope,input.idSubsidiariaNs,input.idUsuarioResponsable,input.responsable);
      const date = today();
      if (!source?.loaded || source.loteImportacion !== input.loteInventario || source.fechaCorte !== date)
        throw error('Se requiere el corte activo del día. Actualiza el inventario y reintenta.',409,'ALMACEN_PRESTAMOS_CORTE_INVALID');
      const [stock] = await conn.query(
        'SELECT CAST(id_articulo_ns AS CHAR) AS idArticuloNs,articulo,almacen_ubicacion AS almacen,fisico ' +
        'FROM almacen_ns_inventario WHERE id_lote=? AND id_subsidiaria_ns=? AND id_ubicacion_ns=? ' +
        'AND id_articulo_ns IN ('+slots+')',
        [source.loteImportacion,input.idSubsidiariaNs,input.idUbicacionNs,...ids]
      );
      const stockById = new Map(stock.map(row=>[String(row.idArticuloNs),row]));
      if (stock.length !== ids.length || stockById.size !== ids.length || ids.some(id=>!stockById.has(id)))
        throw error('Uno o más artículos no existen en el almacén y corte autorizados.',409,'ALMACEN_PRESTAMOS_STOCK_NOT_FOUND');
      const warehouses = new Set(stock.map(row=>String(row.almacen || '').trim()));
      if (warehouses.size !== 1 || ![...warehouses][0])
        throw error('No se pudo identificar de manera unívoca el almacén de origen.',409,'ALMACEN_PRESTAMOS_WAREHOUSE_INVALID');
      const warehouse = [...warehouses][0];
      const reservedById=await getLoanReservations(conn,source.loteImportacion,input.idSubsidiariaNs,input.idUbicacionNs,ids);
      for(const item of input.items){
        const stockState=loanStockState(stockById.get(item.idArticuloNs),reservedById.get(item.idArticuloNs));
        if(stockState.prior)
          throw error('Existe una reserva de un corte anterior sin conciliar.',409,'ALMACEN_PRESTAMOS_CONCILIACION_PENDIENTE',{idArticuloNs:item.idArticuloNs});
        const requested=decimalUnits(item.cantidad,'Cantidad',true);
        if(stockState.blocked||stockState.available<requested)
          throw error('Existencia insuficiente para registrar el préstamo.',409,'ALMACEN_PRESTAMOS_STOCK_INSUFICIENTE',{
            idArticuloNs:item.idArticuloNs,disponible:formatUnits(stockState.available>0n?stockState.available:0n),solicitado:item.cantidad
          });
      }
      // El AG y la categoria provienen del catalogo publicado, no del cliente.
      // Costo oficial sigue calculándose por AG en prestamos-query-service.
      // Si falta un AG o hay ambigüedad, queda NULL: no inventamos costos.
      const catalog = await catalogLot(conn);
      let catalogById = new Map();
      if (catalog) {
        const [rows] = await conn.query(
          'SELECT CAST(id_articulo_ns AS CHAR) AS idArticuloNs, ' +
          "CASE WHEN COUNT(DISTINCT NULLIF(TRIM(numero_parte_fabricante_original),''))=1 THEN MAX(NULLIF(TRIM(numero_parte_fabricante_original),'')) ELSE NULL END AS ag, " +
          "CASE WHEN COUNT(DISTINCT NULLIF(TRIM(categoria_articulo),''))=1 THEN MAX(NULLIF(TRIM(categoria_articulo),'')) ELSE NULL END AS categoria " +
          'FROM almacen_ns_catalogo_articulos WHERE id_lote=? AND id_articulo_ns IN ('+slots+') GROUP BY id_articulo_ns',
          [catalog,...ids]
        );
        catalogById = new Map(rows.map(row=>[String(row.idArticuloNs),row]));
      }
      const columns = [
        'folio_prestamo','linea_folio','id_articulo_ns','nombre_articulo','numero_parte_fabricante_original',
        'categoria_articulo','codigo','empresa','fecha_evento','ag','responsable','id_usuario_responsable','sitio','cantidad',
        'id_subsidiaria_ns','id_ubicacion_origen_ns','almacen_origen','almacen_destino',
        'id_lote_inventario_salida','stock_corte_salida','hash_solicitud','created_by','updated_by'
      ];
      const values = input.items.map((item,i)=>{
        const row = stockById.get(item.idArticuloNs), cat = catalogById.get(item.idArticuloNs);
        const ag = cat?.ag || null;
        return [
          folio,i+1,item.idArticuloNs,row.articulo,ag,cat?.categoria || null,ag || item.idArticuloNs,
          company,date,ag,input.responsable,input.idUsuarioResponsable||null,input.sitio,item.cantidad,input.idSubsidiariaNs,input.idUbicacionNs,
          warehouse,DESTINATION,source.loteImportacion,formatUnits(decimalUnits(row.fisico,'Existencia del corte')),
          digest,actor,actor
        ];
      });
      const placeholders = values.map(()=> '('+columns.map(()=>'?').join(',')+')').join(',');
      const [result] = await conn.query(
        'INSERT INTO almacen_ns_prestamos ('+columns.join(',')+') VALUES '+placeholders,values.flat()
      );
      if (Number(result.affectedRows)!==values.length) throw new Error('Alta incompleta del folio.');
      const saved = await readFolio(conn,folio);
      if (!sameRequest(saved,actor,input,digest)) throw new Error('No se pudo verificar el folio persistido.');
      await conn.commit(); transaction=false;
      return response(saved,false);
    } catch (e) {
      if (transaction) {
        try { await conn.rollback(); }
        catch { discard=true; conn.destroy(); }
      }
      if (['ER_BAD_FIELD_ERROR','ER_NO_SUCH_TABLE'].includes(e?.code))
        throw error('La ampliación SQL de Préstamos aún no está instalada.',409,'ALMACEN_PRESTAMOS_SCHEMA_REQUIRED');
      if (['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT','ER_DUP_ENTRY'].includes(e?.code))
        throw error('Conflicto concurrente; reintenta la misma solicitud.',409,'ALMACEN_PRESTAMOS_RETRY');
      throw e;
    } finally {
      if (!discard) conn.release();
    }
  }
  async function validateResponsible(conn,scope,subsidiaryId,uid,name){
    const sub=(scope.subsidiaries||[]).find(s=>String(s.id)===String(subsidiaryId));
    const [users]=await conn.query('SELECT nombre,empresa FROM usuarios WHERE id_SB=CAST(? AS UNSIGNED) AND estado=1',[uid]);
    if(!sub||users.length!==1||companyKey(users[0].nombre)!==companyKey(name)||
       ![sub.domain,...(sub.aliases||[])].some(a=>companyKey(a)===companyKey(users[0].empresa)))
      throw error('Usuario activo y empresa no coinciden.',409);
  }
  // Operaciones de escritura: identidad y permiso independientes de lectura.
  async function transaction(req,permission,work){
    const actor=actorId(req),conn=await db.getConnection();
    let began=false,discard=false;
    try{
      if(!await hasPermission(actor,permission,conn))throw error('Permiso de operación requerido.',403,'FUNCTIONAL_PERMISSION_DENIED');
      await conn.beginTransaction();began=true;
      const result=await work(conn,actor);
      await conn.commit();began=false;return result;
    }catch(e){
      if(began)try{await conn.rollback();}catch{discard=true;conn.destroy();}
      if(['ER_BAD_FIELD_ERROR','ER_NO_SUCH_TABLE'].includes(e?.code))throw error('Aplica primero los SQL de Préstamos.',409,'ALMACEN_PRESTAMOS_SCHEMA_REQUIRED');
      if(['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT','ER_DUP_ENTRY'].includes(e?.code))throw error('Conflicto concurrente. Reintenta la misma solicitud.',409,'ALMACEN_PRESTAMOS_RETRY');
      throw e;
    }finally{if(!discard)conn.release();}
  }
  const parentColumns='CAST(id_prestamo AS CHAR) AS idPrestamo,CAST(id_articulo_ns AS CHAR) AS idArticuloNs, '+
    'folio_prestamo AS folio,linea_folio AS linea,empresa,fecha_evento AS fecha,cantidad, '+
    'id_subsidiaria_ns AS idSubsidiariaNs,id_ubicacion_origen_ns AS idUbicacionNs,almacen_origen AS almacenOrigen, '+
    'almacen_destino AS almacenDestino,estatus_operativo AS estatus,id_lote_inventario_conciliado AS loteConciliado, '+
    'responsable,id_usuario_responsable AS idUsuarioResponsable,sitio,ag,nombre_articulo AS articulo, ' +
    'id_lote_inventario_salida AS loteSalida,stock_corte_salida AS stockSalida,CAST(id_movimiento_conciliado AS CHAR) AS movimientoConciliado,ov_referencias_json AS referenciasOv';
  async function lockParents(conn,scope,ids){
    const [rows]=await conn.query('SELECT '+parentColumns+' FROM almacen_ns_prestamos WHERE id_prestamo IN ('+
      idList(ids)+') ORDER BY id_prestamo FOR UPDATE',ids);
    if(rows.length!==ids.length)throw error('Préstamo no disponible.',404,'ALMACEN_PRESTAMOS_NOT_FOUND');
    return new Map(rows.map(r=>[String(r.idPrestamo),{...r,subsidiary:authorizedLoan(scope,r)}]));
  }
  async function lockReturns(conn,ids){
    const [rows]=await conn.query('SELECT CAST(id_devolucion AS CHAR) AS idDevolucion,CAST(id_prestamo AS CHAR) AS idPrestamo, '+
      'folio_devolucion AS folio,linea_folio AS linea,cantidad_devuelta AS cantidad,condicion_material AS condicion, '+
      'estatus_validacion AS estatus,fecha_devolucion AS fecha,id_ubicacion_receptora_ns AS idUbicacionReceptoraNs, '+
      'almacen_receptor AS almacenReceptor,observaciones,personal_devuelve AS personalDevuelve,sitio_origen AS sitioOrigen, '+
      'created_by AS actor,hash_solicitud AS hashSolicitud FROM almacen_ns_prestamos_devoluciones WHERE id_prestamo IN ('+
      idList(ids)+') ORDER BY id_prestamo,id_devolucion FOR UPDATE',ids);
    return rows;
  }
  function pending(parent,returns,exclude=null){
    if(parent.estatus!=='ACTIVO'||parent.cantidad==null)throw error('Préstamo inactivo o inconsistente.',409,'ALMACEN_PRESTAMOS_SALDO_INVALID');
    let units=decimalUnits(parent.cantidad,'Cantidad original');
    for(const r of returns)if(String(r.idPrestamo)===String(parent.idPrestamo)&&r.estatus==='VALIDADA'&&String(r.idDevolucion)!==exclude)
      units-=decimalUnits(r.cantidad,'Cantidad devuelta');
    if(units<0n)throw error('Saldo histórico inconsistente.',409,'ALMACEN_PRESTAMOS_SALDO_INVALID');
    return units;
  }
  async function warehouse(conn,scope,sub,loc,obsoleto=false){
    const source=await activeSource(scope,conn);
    if(!source?.loaded)throw error('No existe corte con ubicaciones autorizadas.',409,'ALMACEN_PRESTAMOS_WAREHOUSE_INVALID');
    const [rows]=await conn.query('SELECT DISTINCT almacen_ubicacion AS almacen FROM almacen_ns_inventario '+
      'WHERE id_lote=? AND id_subsidiaria_ns=? AND id_ubicacion_ns=? AND almacen_ubicacion IS NOT NULL',[source.loteImportacion,sub,loc]);
    const names=new Set(rows.map(r=>String(r.almacen||'').trim()).filter(Boolean));
    if(names.size!==1)throw error('Almacén no identificado en el corte.',409,'ALMACEN_PRESTAMOS_WAREHOUSE_INVALID');
    const name=[...names][0];
    if(obsoleto&&!companyKey(name).includes('OBSOLETO'))throw error('El material dañado sólo regresa a Obsoletos.',409,'ALMACEN_PRESTAMOS_WAREHOUSE_INVALID');
    return {id:loc,name,lote:source.loteImportacion};
  }
  async function destination(conn,scope,parent,item){
    if(!parent.idUbicacionNs||!parent.almacenOrigen||!parent.idArticuloNs)
      throw error('Identifica el artículo y el almacén original del préstamo histórico.',409,'ALMACEN_PRESTAMOS_ORIGEN_REQUIRED');
    if(item.condicion==='FUNCIONAL')return {id:parent.idUbicacionNs,name:parent.almacenOrigen};
    if(!item.idUbicacionReceptoraNs)throw error('Selecciona Obsoletos.');
    return warehouse(conn,scope,String(parent.subsidiary.id),item.idUbicacionReceptoraNs,true);
  }
  const appendHistory="JSON_ARRAY_APPEND(COALESCE(historial_operativo,JSON_ARRAY()),'$',CAST(? AS JSON))";
  const event=(tipo,actor,motivo,antes,despues)=>JSON.stringify({tipo,actor,motivo,fechaUtc:new Date().toISOString(),antes,despues});
  function returnResponse(folio,rows,repetido){
    return {ok:true,repetido,folio,items:rows.map(r=>({idDevolucion:String(r.idDevolucion),idPrestamo:String(r.idPrestamo),
      linea:Number(r.linea),cantidad:String(r.cantidad),condicion:r.condicion,estatus:r.estatus,fecha:r.fecha,
      idUbicacionReceptoraNs:r.idUbicacionReceptoraNs,almacenReceptor:r.almacenReceptor}))};
  }
  async function createReturn(scope,body,req){
    const input=normalizeReturn(body);
    return transaction(req,RETURN_PERMISSION,async(conn,actor)=>{
      const ids=[...new Set(input.items.map(x=>x.idPrestamo))],folio='DEV-'+sha(JSON.stringify([actor,input.solicitudId])).slice(0,32).toUpperCase();
      const digest=sha(JSON.stringify(input)),parents=await lockParents(conn,scope,ids);
      if(new Set([...parents.values()].map(x=>String(x.subsidiary.id))).size!==1)throw error('Un folio corresponde a una subsidiaria.');
      const returns=await lockReturns(conn,ids);
      const existing=returns.filter(r=>r.folio===folio).sort((a,b)=>Number(a.linea)-Number(b.linea));
      if(existing.length){
        if(existing.length!==input.items.length||existing.some(r=>r.hashSolicitud!==digest||Number(r.actor)!==actor))
          throw error('Solicitud de devolución reutilizada.',409,'ALMACEN_PRESTAMOS_REQUEST_CONFLICT');
        return returnResponse(folio,existing,true);
      }
      // La misma solicitud con otros padres nunca puede crear otro folio.
      const [collision]=await conn.query('SELECT id_devolucion FROM almacen_ns_prestamos_devoluciones WHERE folio_devolucion=? LIMIT 1',[folio]);
      if(collision.length)throw error('Solicitud de devolución reutilizada.',409,'ALMACEN_PRESTAMOS_REQUEST_CONFLICT');
      const requested=new Map(),destinations=[],date=today();
      for(const item of input.items){
        const parent=parents.get(item.idPrestamo),total=(requested.get(item.idPrestamo)||0n)+decimalUnits(item.cantidad,'Cantidad',true);
        if(total>pending(parent,returns))throw error('La devolución supera el saldo.',409,'ALMACEN_PRESTAMOS_SALDO_INSUFICIENTE',{idPrestamo:item.idPrestamo});
        if(parent.fecha&&parent.fecha>date)throw error('Fecha original posterior a la devolución.',409);
        requested.set(item.idPrestamo,total);
        destinations.push(await destination(conn,scope,parent,item));
      }
      const columns=['id_prestamo','folio_devolucion','linea_folio','fecha_devolucion','cantidad_devuelta','personal_devuelve',
        'sitio_origen','condicion_material','observaciones','estatus_validacion','resuelto_por','fecha_resolucion','created_by',
        'updated_by','hash_solicitud','id_ubicacion_receptora_ns','almacen_receptor'];
      const values=input.items.map((x,i)=>[x.idPrestamo,folio,i+1,date,x.cantidad,input.personalDevuelve,input.sitioOrigen,
        x.condicion,x.observaciones,'VALIDADA',actor,actor,actor,digest,destinations[i].id,destinations[i].name]);
      const [write]=await conn.query('INSERT INTO almacen_ns_prestamos_devoluciones ('+columns.join(',')+') VALUES '+
        values.map(()=>'(?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),?,?,?,?,?)').join(','),values.flat());
      if(Number(write.affectedRows)!==values.length)throw new Error('Devolución incompleta.');
      const saved=(await lockReturns(conn,ids)).filter(r=>r.folio===folio).sort((a,b)=>Number(a.linea)-Number(b.linea));
      if(saved.length!==values.length)throw new Error('No se verificó la devolución.');
      return returnResponse(folio,saved,false);
    });
  }
  async function changeReturn(scope,idValue,body,req){
    const id=articleId(idValue);
    object(body,['cantidad','condicion','idUbicacionReceptoraNs','observaciones','estatus','motivo'],'Corrección');
    const motivo=text(body.motivo,1000,'Motivo'),status=body.estatus;
    if(!['VALIDADA','RECHAZADA','CANCELADA'].includes(status))throw error('Estatus inválido.');
    return transaction(req,EDIT_PERMISSION,async(conn,actor)=>{
      const [lookup]=await conn.query('SELECT CAST(id_prestamo AS CHAR) AS idPrestamo FROM almacen_ns_prestamos_devoluciones WHERE id_devolucion=CAST(? AS UNSIGNED)',[id]);
      if(lookup.length!==1)throw error('Devolución no disponible.',404);
      const pid=String(lookup[0].idPrestamo),parent=(await lockParents(conn,scope,[pid])).get(pid);
      const returns=await lockReturns(conn,[pid]),before=returns.find(r=>String(r.idDevolucion)===id);
      if(!before||parent.estatus!=='ACTIVO')throw error('Devolución no disponible.',409);
      // Una corrección del saldo no acredita existencias físicas de NS.
      const item={cantidad:body.cantidad==null?String(before.cantidad):formatUnits(decimalUnits(body.cantidad,'Cantidad',true)),
        condicion:body.condicion==null?condition(before.condicion):condition(body.condicion),
        observaciones:body.observaciones===undefined?before.observaciones:optionalText(body.observaciones,4000,'Observaciones')};
      if(status==='VALIDADA'&&decimalUnits(item.cantidad,'Cantidad',true)>pending(parent,returns,id))
        throw error('La corrección supera el saldo.',409,'ALMACEN_PRESTAMOS_SALDO_INSUFICIENTE');
      const dest=status==='VALIDADA'?await destination(conn,scope,parent,{...item,idUbicacionReceptoraNs:
        optionalText(body.idUbicacionReceptoraNs,50,'Almacén')||(item.condicion==='DAÑADO'&&before.condicion==='DAÑADO'?before.idUbicacionReceptoraNs:null)}):
        {id:before.idUbicacionReceptoraNs,name:before.almacenReceptor};
      const after={...item,estatus:status,idUbicacionReceptoraNs:dest.id,almacenReceptor:dest.name};
      await conn.query('UPDATE almacen_ns_prestamos_devoluciones SET cantidad_devuelta=?,condicion_material=?,observaciones=?, '+
        'estatus_validacion=?,resuelto_por=?,fecha_resolucion=UTC_TIMESTAMP(3),observaciones_validacion=?, '+
        'id_ubicacion_receptora_ns=?,almacen_receptor=?,updated_by=?,historial_operativo='+appendHistory+
        ' WHERE id_devolucion=CAST(? AS UNSIGNED)',[item.cantidad,item.condicion,item.observaciones,status,actor,motivo,
          dest.id,dest.name,actor,event('CORRECCION_DEVOLUCION',actor,motivo,before,after),id]);
      return {ok:true,idDevolucion:id,...after};
    });
  }
  async function folioParents(conn,scope,id){
    const [anchor]=await conn.query('SELECT folio_prestamo AS folio FROM almacen_ns_prestamos WHERE id_prestamo=CAST(? AS UNSIGNED)',[id]);
    if(anchor.length!==1)throw error('Préstamo no disponible.',404);
    let ids=[id];
    if(anchor[0].folio){
      const [rows]=await conn.query('SELECT CAST(id_prestamo AS CHAR) AS idPrestamo FROM almacen_ns_prestamos WHERE folio_prestamo=? ORDER BY id_prestamo',[anchor[0].folio]);
      ids=rows.map(r=>String(r.idPrestamo));
    }
    return lockParents(conn,scope,ids);
  }
  async function cancelLoan(scope,idValue,body,req){
    const id=articleId(idValue);object(body,['motivo'],'Cancelación');
    const motivo=text(body.motivo,1000,'Motivo');
    return transaction(req,CANCEL_PERMISSION,async(conn,actor)=>{
      const parents=await folioParents(conn,scope,id),ids=[...parents.keys()],returns=await lockReturns(conn,ids);
      if(returns.length||[...parents.values()].some(r=>r.loteConciliado||parseOv(r.referenciasOv).length))throw error('No se cancela un préstamo con devoluciones o conciliación.',409,'ALMACEN_PRESTAMOS_CANCEL_DENIED');
      for(const r of parents.values()){
        if(r.estatus==='CANCELADO')continue;
        await conn.query("UPDATE almacen_ns_prestamos SET estatus_operativo='CANCELADO',updated_by=?,historial_operativo="+appendHistory+
          ' WHERE id_prestamo=CAST(? AS UNSIGNED)',[actor,event('CANCELACION',actor,motivo,{estatus:r.estatus},{estatus:'CANCELADO'}),r.idPrestamo]);
      }
      return {ok:true,folio:[...parents.values()][0].folio||'HIST-'+id,estatus:'CANCELADO',lineas:ids.length};
    });
  }
  async function changeResponsible(scope,idValue,body,req){
    const id=articleId(idValue);object(body,['responsable','idUsuarioResponsable','motivo'],'Responsable');
    const name=text(body.responsable,255,'Responsable'),motivo=text(body.motivo,1000,'Motivo');
    const uid=body.idUsuarioResponsable==null?null:articleId(body.idUsuarioResponsable);
    return transaction(req,EDIT_PERMISSION,async(conn,actor)=>{
      const parents=await folioParents(conn,scope,id),returns=await lockReturns(conn,[...parents.keys()]);
      if(![...parents.values()].some(r=>r.estatus==='ACTIVO'&&pending(r,returns)>0n))throw error('No hay saldo activo.',409);
      if(uid)for(const sub of new Set([...parents.values()].map(r=>String(r.subsidiary.id))))
        await validateResponsible(conn,scope,sub,uid,name);
      for(const r of parents.values()){
        if(r.estatus!=='ACTIVO'||pending(r,returns)===0n)continue;
        await conn.query('UPDATE almacen_ns_prestamos SET responsable=?,id_usuario_responsable=?,updated_by=?,historial_operativo='+appendHistory+
          ' WHERE id_prestamo=CAST(? AS UNSIGNED)',[name,uid,actor,event('CAMBIO_RESPONSABLE',actor,motivo,
            {responsable:r.responsable,idUsuarioResponsable:r.idUsuarioResponsable},{responsable:name,idUsuarioResponsable:uid}),r.idPrestamo]);
      }
      return {ok:true,responsable:name,idUsuarioResponsable:uid};
    });
  }
  async function linkHistoricalOrigin(scope,idValue,body,req){
    const id=articleId(idValue);object(body,['idUbicacionNs','motivo'],'Origen histórico');
    const loc=text(body.idUbicacionNs,50,'Almacén'),motivo=text(body.motivo,1000,'Evidencia');
    return transaction(req,EDIT_PERMISSION,async(conn,actor)=>{
      const p=(await lockParents(conn,scope,[id])).get(id);
      if(p.folio||p.estatus!=='ACTIVO'||p.idUbicacionNs||!p.idArticuloNs)throw error('Sólo se identifica el origen faltante de un histórico con artículo identificado.',409);
      const dest=await warehouse(conn,scope,String(p.subsidiary.id),loc);
      await conn.query('UPDATE almacen_ns_prestamos SET id_subsidiaria_ns=?,id_ubicacion_origen_ns=?,almacen_origen=?,updated_by=?,historial_operativo='+appendHistory+
        ' WHERE id_prestamo=CAST(? AS UNSIGNED)',[String(p.subsidiary.id),loc,dest.name,actor,event('ORIGEN_HISTORICO',actor,motivo,
          {almacenOrigen:null},{idUbicacionNs:loc,almacenOrigen:dest.name,loteVerificado:dest.lote}),id]);
      return {ok:true,folio:'HIST-'+id,almacenOrigen:dest.name,idUbicacionNs:loc};
    });
  }
  // OV: 433 no transmite el estado confirmado de la OV. La referencia
  // pendiente jamás descuenta saldo ni escribe en NetSuite.
  async function linkOv(scope,idValue,body,req){
    const id=articleId(idValue);object(body,['referenciaOv','cantidad','motivo'],'Vinculación OV');
    const reference=text(body.referenciaOv,100,'Referencia OV'),motivo=text(body.motivo,1000,'Motivo');
    const qty=formatUnits(decimalUnits(body.cantidad,'Cantidad',true));
    return transaction(req,OV_PERMISSION,async(conn,actor)=>{
      const p=(await lockParents(conn,scope,[id])).get(id),returns=await lockReturns(conn,[id]);
      const refs=parseOv(p.referenciasOv),existing=refs.find(x=>companyKey(x.referenciaOv)===companyKey(reference));
      if(existing){
        if(existing.cantidad!==qty)throw error('OV vinculada con otra cantidad.',409,'ALMACEN_PRESTAMOS_OV_CONFLICT');
        return {ok:true,repetido:true,...existing};
      }
      const allocated=refs.reduce((n,x)=>n+decimalUnits(x.cantidad,'OV pendiente',true),0n);
      if(allocated+decimalUnits(qty,'Cantidad',true)>pending(p,returns))
        throw error('La OV supera el saldo pendiente.',409,'ALMACEN_PRESTAMOS_SALDO_INSUFICIENTE');
      const row={referenciaOv:reference,cantidad:qty,estatus:'PENDIENTE_CONFIRMACION_NS',actor,fechaUtc:new Date().toISOString()};
      await conn.query("UPDATE almacen_ns_prestamos SET ov_referencias_json=JSON_ARRAY_APPEND(COALESCE(ov_referencias_json,JSON_ARRAY()),'$',CAST(? AS JSON)),updated_by=?,historial_operativo="+appendHistory+
        ' WHERE id_prestamo=CAST(? AS UNSIGNED)',[JSON.stringify(row),actor,event('OV_VINCULADA',actor,motivo,null,row),id]);
      return {ok:true,repetido:false,...row};
    });
  }
  async function confirmReconciliation(scope,idValue,body,req){
    const id=articleId(idValue);object(body,['idMovimiento','loteInventario','motivo'],'Conciliación');
    const movementId=articleId(body.idMovimiento),lot=uuid(body.loteInventario,'Corte'),motivo=text(body.motivo,1000,'Evidencia');
    return transaction(req,RECONCILE_PERMISSION,async(conn,actor)=>{
      const source=await activeSource(scope,conn,{lock:true});
      if(!source?.loaded||source.loteImportacion!==lot||source.fechaCorte!==today())
        throw error('Se requiere el corte activo del día.',409,'ALMACEN_PRESTAMOS_CORTE_INVALID');
      const p=(await lockParents(conn,scope,[id])).get(id);
      if(p.loteConciliado){
        if(p.movimientoConciliado===movementId)return {ok:true,repetido:true,loteInventario:p.loteConciliado,idMovimiento:movementId};
        throw error('Préstamo ya conciliado.',409);
      }
      if(p.estatus!=='ACTIVO'||!p.folio||!p.loteSalida||p.loteSalida===lot||p.stockSalida==null)
        throw error('No existe corte posterior comparable.',409,'ALMACEN_PRESTAMOS_CONCILIACION_PENDIENTE');
      const [rows]=await conn.query('SELECT CAST(m.id_movimiento AS CHAR) AS idMovimiento,m.tipo_transaccion AS tipo,'+
        'm.numero_documento AS documento,m.descripcion,m.fecha_transaccion AS fecha,m.cantidad '+
        'FROM almacen_ns_movimientos m INNER JOIN almacen_ns_lotes l ON l.id_lote=m.ultimo_lote_id '+
        "WHERE m.id_movimiento=CAST(? AS UNSIGNED) AND m.estado_origen='VIGENTE' AND l.tipo_fuente='MOVIMIENTOS_433' AND l.estado='PUBLICADO' AND l.es_completo=1 "+
        'AND m.id_articulo_ns=CAST(? AS UNSIGNED) AND m.id_subsidiaria_ns=? AND m.id_ubicacion_ns=? FOR UPDATE',
        [movementId,p.idArticuloNs,String(p.subsidiary.id),p.idUbicacionNs]);
      const m=rows[0],qty=decimalUnits(p.cantidad,'Cantidad');
      if(!m||!m.fecha||!p.fecha||m.fecha<p.fecha||m.fecha>=source.fechaCorte||
         qty<=0n||decimalUnits(m.cantidad,'Movimiento')!==-qty||!exactTransferReference(m,p.folio))
        throw error('El movimiento 433 no acredita inequívocamente este folio.',409,'ALMACEN_PRESTAMOS_MOVIMIENTO_NO_ACREDITA');
      const [stock]=await conn.query('SELECT fisico FROM almacen_ns_inventario WHERE id_lote=? AND id_articulo_ns=CAST(? AS UNSIGNED) AND id_subsidiaria_ns=? AND id_ubicacion_ns=?',
        [lot,p.idArticuloNs,String(p.subsidiary.id),p.idUbicacionNs]);
      if(stock.length!==1||decimalUnits(p.stockSalida,'Stock inicial')-decimalUnits(stock[0].fisico,'Stock actual')<qty)
        throw error('El corte no acredita la disminución.',409,'ALMACEN_PRESTAMOS_CONCILIACION_PENDIENTE');
      await conn.query('UPDATE almacen_ns_prestamos SET id_lote_inventario_conciliado=?,id_movimiento_conciliado=CAST(? AS UNSIGNED),updated_by=?,historial_operativo='+appendHistory+
        ' WHERE id_prestamo=CAST(? AS UNSIGNED)',[lot,movementId,actor,event('SALIDA_CONCILIADA',actor,motivo,
          {lote:p.loteSalida,stock:String(p.stockSalida)},{lote:lot,stock:String(stock[0].fisico),idMovimiento:movementId}),id]);
      return {ok:true,repetido:false,loteInventario:lot,idMovimiento:movementId};
    });
  }
  return {createLoan,createReturn,changeReturn,cancelLoan,changeResponsible,linkHistoricalOrigin,linkOv,confirmReconciliation};
}
module.exports = {createLoanService,normalizePayload,normalizeReturn,decimalUnits,formatUnits,companyKey,authorizedLoan,CREATE_PERMISSION,RETURN_PERMISSION,EDIT_PERMISSION,CANCEL_PERMISSION,OV_PERMISSION,RECONCILE_PERMISSION,parseOv,exactTransferReference,getLoanReservations,loanStockState,MAX_LINES};
