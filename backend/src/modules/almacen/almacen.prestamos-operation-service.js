'use strict';

// BLT NOW | Almacen > Prestamos | Fase 2: alta atomica multiarticulo.
// Las filas historicas permanecen intactas. Inventario 230 es solo lectura.
// La conciliacion no se presume: si cambia el corte, las reservas anteriores
// sin evidencia conciliada bloquean nuevas salidas del mismo articulo/almacen.
const crypto = require('node:crypto');
const { mexicoCityDate } = require('../../utils/temporal');

const CREATE_PERMISSION = 'ALMACEN_PRESTAMOS_OPERACIONES_REGISTRAR.CREAR';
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
  object(input,['solicitudId','loteInventario','idSubsidiariaNs','idUbicacionNs','responsable','sitio','items'],'Préstamo');
  const normalized = {
    solicitudId:uuid(input.solicitudId,'solicitudId'),
    loteInventario:uuid(input.loteInventario,'loteInventario'),
    idSubsidiariaNs:text(input.idSubsidiariaNs,50,'Subsidiaria'),
    idUbicacionNs:text(input.idUbicacionNs,50,'Almacén de origen'),
    responsable:text(input.responsable,255,'Responsable'),
    sitio:text(input.sitio,500,'Sitio')
  };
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
      const [reservations] = await conn.query(
        'SELECT CAST(id_articulo_ns AS CHAR) AS idArticuloNs, ' +
        'SUM(CASE WHEN id_lote_inventario_salida=? THEN cantidad ELSE 0 END) AS reservado, ' +
        'SUM(CASE WHEN NOT (id_lote_inventario_salida <=> ?) THEN 1 ELSE 0 END) AS cortesPendientes ' +
        'FROM almacen_ns_prestamos WHERE folio_prestamo IS NOT NULL AND id_lote_inventario_conciliado IS NULL ' +
        'AND id_subsidiaria_ns=? AND id_ubicacion_origen_ns=? AND id_articulo_ns IN ('+slots+') GROUP BY id_articulo_ns',
        [source.loteImportacion,source.loteImportacion,input.idSubsidiariaNs,input.idUbicacionNs,...ids]
      );
      const reservedById = new Map(reservations.map(row=>[String(row.idArticuloNs),row]));
      for (const item of input.items) {
        const row = stockById.get(item.idArticuloNs);
        const reservation = reservedById.get(item.idArticuloNs);
        if (Number(reservation?.cortesPendientes || 0)>0)
          throw error('Existe una reserva de un corte anterior sin conciliar.',409,'ALMACEN_PRESTAMOS_CONCILIACION_PENDIENTE',{idArticuloNs:item.idArticuloNs});
        const physical = decimalUnits(row.fisico,'Existencia del corte');
        const reserved = decimalUnits(reservation?.reservado ?? '0','Reserva');
        const available = physical-reserved;
        const requested = decimalUnits(item.cantidad,'Cantidad',true);
        if (physical < 0n || reserved < 0n || available < requested)
          throw error('Existencia insuficiente para registrar el préstamo.',409,'ALMACEN_PRESTAMOS_STOCK_INSUFICIENTE',{
            idArticuloNs:item.idArticuloNs,disponible:formatUnits(available>0n?available:0n),solicitado:item.cantidad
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
        'categoria_articulo','codigo','empresa','fecha_evento','ag','responsable','sitio','cantidad',
        'id_subsidiaria_ns','id_ubicacion_origen_ns','almacen_origen','almacen_destino',
        'id_lote_inventario_salida','stock_corte_salida','hash_solicitud','created_by','updated_by'
      ];
      const values = input.items.map((item,i)=>{
        const row = stockById.get(item.idArticuloNs), cat = catalogById.get(item.idArticuloNs);
        const ag = cat?.ag || null;
        return [
          folio,i+1,item.idArticuloNs,row.articulo,ag,cat?.categoria || null,ag || item.idArticuloNs,
          company,date,ag,input.responsable,input.sitio,item.cantidad,input.idSubsidiariaNs,input.idUbicacionNs,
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
  return {createLoan};
}
module.exports = {createLoanService,normalizePayload,decimalUnits,formatUnits,CREATE_PERMISSION,MAX_LINES};
