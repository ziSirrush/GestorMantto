'use strict';

const db = require('../../config/db');
const {
  buildPortafolioScopeSqlInline_gnral,
  hasUnrestrictedUnitedScope_gnral,
  zoneIds_gnral
} = require('../../services/information-record-scope-gnral.service');

function parseJson(value, fallback = []) {
  if (value == null) return fallback;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch (_error) { return fallback; }
}

function positiveInt(value, fallback, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function normalizeText(value) {
  return String(value == null ? '' : value).trim();
}

function normalizeType(value) {
  const type = normalizeText(value).toUpperCase();
  return ['ENTRA_CRITICO', 'SALE_CRITICO'].includes(type) ? type : '';
}

function equipmentKey(value) {
  return normalizeText(value).toUpperCase();
}

async function getVisibleEquipmentCodes(req, equipmentCodes) {
  const requested = [...new Set((equipmentCodes || [])
    .map(normalizeText)
    .filter(Boolean))];
  if (!requested.length) return new Set();

  const scope = buildPortafolioScopeSqlInline_gnral(req, 'p');
  const placeholders = requested.map(() => '?').join(', ');
  const [rows] = await db.query(`
    SELECT DISTINCT p.numero_equipo
    FROM portafolio p
    WHERE p.estado_registro = 1
      AND p.numero_equipo IN (${placeholders})
      AND ${scope.sql}
  `, requested);

  return new Set(rows.map((row) => equipmentKey(row.numero_equipo)).filter(Boolean));
}

async function listCuts(_req, res, next) {
  try {
    const [rows] = await db.query(`
      SELECT
        id_corte,
        anio_iso,
        semana_iso,
        fecha_inicio,
        fecha_fin,
        fecha_corte,
        criterio_fallas,
        criterio_dias,
        estado,
        created_at
      FROM criticos_cortes_semanales
      WHERE estado = 'CERRADO'
      ORDER BY anio_iso DESC, semana_iso DESC
      LIMIT 260
    `);

    return res.json({
      ok: true,
      source: 'aiven',
      data: rows
    });
  } catch (error) {
    return next(error);
  }
}

// Totales congelados para la llave maestra UNITED; para usuarios territoriales
// el mismo alcance vigente del snapshot oficial, sin devolver filas históricas.
async function getWeeklySummary(req, res, next) {
  try {
    const rawYear = req.query?.anio;
    const year = String(rawYear ?? '');
    if (typeof rawYear !== 'string' || !/^\d{4}$/.test(year) || Number(year) < 1900 || Number(year) > 9999) {
      return res.status(400).json({ok:false,code:'MOVIMIENTOS_CRITICOS_ANIO_INVALIDO',message:'Selecciona un año ISO válido.'});
    }
    const corporate = hasUnrestrictedUnitedScope_gnral(req);
    if (!corporate && !(zoneIds_gnral(req) || []).length) {
      return res.status(403).json({ok:false,code:'MOVIMIENTOS_CRITICOS_ALCANCE_REQUERIDO',message:'Sin alcance UNITED autorizado.'});
    }
    const columns = `c.id_corte,c.anio_iso,c.semana_iso,c.fecha_inicio,c.fecha_fin,c.fecha_corte,
      c.criterio_fallas,c.criterio_dias`;
    let rows;
    if (corporate) {
      [rows] = await db.query(`
        SELECT ${columns}, c.total_equipos_evaluados AS equipos_totales,
          c.total_equipos_criticos AS equipos_criticos
        FROM criticos_cortes_semanales c
        WHERE c.anio_iso = ? AND c.estado = 'CERRADO'
        ORDER BY c.semana_iso ASC
      `, [Number(year)]);
    } else {
      const scope = buildPortafolioScopeSqlInline_gnral(req, 'p');
      // Sólo se expanden los códigos y fallas de las semanas del año.
      // MySQL 8.4 / estructura Portafolio utf8mb3, índice único numero_equipo.
      // NULL representa un corte cuya integridad de conteo no es verificable.
      [rows] = await db.query(`
        SELECT ${columns},
          CASE WHEN JSON_TYPE(c.snapshot_json) = 'ARRAY'
             AND JSON_LENGTH(c.snapshot_json) = c.total_equipos_evaluados
            THEN COUNT(DISTINCT p.numero_equipo) ELSE NULL END AS equipos_totales,
          CASE WHEN JSON_TYPE(c.snapshot_json) = 'ARRAY'
             AND JSON_LENGTH(c.snapshot_json) = c.total_equipos_evaluados
            THEN COUNT(DISTINCT CASE WHEN j.fallas >= c.criterio_fallas THEN p.numero_equipo END)
            ELSE NULL END AS equipos_criticos
        FROM criticos_cortes_semanales c
        LEFT JOIN JSON_TABLE(c.snapshot_json, '$[*]' COLUMNS(
          equipo VARCHAR(100) PATH '$.equipo' NULL ON EMPTY NULL ON ERROR,
          fallas BIGINT PATH '$.fallas_blt_u35' NULL ON EMPTY NULL ON ERROR
        )) AS j ON TRUE
        LEFT JOIN portafolio p
          ON p.numero_equipo = CONVERT(j.equipo USING utf8mb3) COLLATE utf8mb3_general_ci
         AND p.estado_registro = 1
         AND (${scope.sql})
        WHERE c.anio_iso = ? AND c.estado = 'CERRADO'
        GROUP BY c.id_corte
        ORDER BY c.semana_iso ASC
      `, [Number(year)]);
    }
    const count = value => {
      const n = Number(value);
      return value != null && value !== '' && Number.isSafeInteger(n) && n >= 0 ? n : null;
    };
    const data = rows.map(row => {
      let total = count(row.equipos_totales), critical = count(row.equipos_criticos);
      if (total === null || critical === null || critical > total) total = critical = null;
      return {
        id_corte:row.id_corte, anio_iso:Number(row.anio_iso), semana_iso:Number(row.semana_iso),
        fecha_inicio:row.fecha_inicio, fecha_fin:row.fecha_fin, fecha_corte:row.fecha_corte,
        criterio_fallas:row.criterio_fallas, criterio_dias:row.criterio_dias,
        equipos_totales:total, equipos_criticos:critical
      };
    });
    return res.json({ok:true,source:'aiven',mode:'MOVIMIENTOS_CRITICOS_RESUMEN_SEMANAL_V001',
      anio_iso:Number(year),alcance:corporate?'CORPORATIVO_HISTORICO':'EQUIPOS_VISIBLES_ACTUALES',data});
  } catch (error) {
    return next(error);
  }
}

async function loadSelectedCut(req) {
  const anio = Number.parseInt(req.query.anio, 10);
  const semana = Number.parseInt(req.query.semana, 10);

  if (Number.isInteger(anio) && Number.isInteger(semana)) {
    const [rows] = await db.query(`
      SELECT *
      FROM criticos_cortes_semanales
      WHERE anio_iso = ?
        AND semana_iso = ?
        AND estado = 'CERRADO'
      LIMIT 1
    `, [anio, semana]);
    return rows[0] || null;
  }

  const [rows] = await db.query(`
    SELECT *
    FROM criticos_cortes_semanales
    WHERE estado = 'CERRADO'
    ORDER BY anio_iso DESC, semana_iso DESC
    LIMIT 1
  `);
  return rows[0] || null;
}

async function getMovements(req, res, next) {
  try {
    const cut = await loadSelectedCut(req);
    if (!cut) {
      return res.json({
        ok: true,
        source: 'aiven',
        corte: null,
        kpis: { total: 0, entradas: 0, salidas: 0 },
        data: []
      });
    }

    const rawMovements = parseJson(cut.movimientos_json, []);
    const movements = Array.isArray(rawMovements) ? rawMovements : [];
    const visibleCodes = await getVisibleEquipmentCodes(
      req,
      movements.map((row) => row.equipo)
    );

    const type = normalizeType(req.query.tipo);
    const search = normalizeText(req.query.search || req.query.buscar).toLowerCase();
    const zoneId = positiveInt(req.query.zona_id, 0, 0, 999999999);

    const filtered = movements.filter((row) => {
      if (!visibleCodes.has(equipmentKey(row.equipo))) return false;
      if (type && normalizeType(row.tipo) !== type) return false;
      if (zoneId && Number(row.zona_id) !== zoneId) return false;
      if (search) {
        const haystack = [
          row.equipo,
          row.proyecto,
          row.referencia_en_sitio,
          row.zona,
          row.supervisor
        ].map((value) => normalizeText(value).toLowerCase()).join(' | ');
        if (!haystack.includes(search)) return false;
      }
      return true;
    });

    const kpis = filtered.reduce((acc, row) => {
      acc.total += 1;
      if (row.tipo === 'ENTRA_CRITICO') acc.entradas += 1;
      else if (row.tipo === 'SALE_CRITICO') acc.salidas += 1;
      return acc;
    }, { total: 0, entradas: 0, salidas: 0 });

    return res.json({
      ok: true,
      source: 'aiven',
      corte: {
        id_corte: cut.id_corte,
        anio_iso: cut.anio_iso,
        semana_iso: cut.semana_iso,
        fecha_inicio: cut.fecha_inicio,
        fecha_fin: cut.fecha_fin,
        fecha_corte: cut.fecha_corte,
        criterio_fallas: cut.criterio_fallas,
        criterio_dias: cut.criterio_dias,
        linea_base: !cut.id_corte_anterior
      },
      kpis,
      data: filtered
    });
  } catch (error) {
    return next(error);
  }
}

async function getCurrentSnapshot(req, res, next) {
  try {
    const cut = await loadSelectedCut(req);
    if (!cut) return res.json({ ok: true, source: 'aiven', corte: null, data: [] });

    const rawSnapshot = parseJson(cut.snapshot_json, []);
    const snapshot = Array.isArray(rawSnapshot) ? rawSnapshot : [];
    const visibleCodes = await getVisibleEquipmentCodes(req, snapshot.map((row) => row.equipo));
    const onlyCritical = String(req.query.solo_criticos || '').toLowerCase();
    const filterCritical = ['1', 'true', 'si', 'sí'].includes(onlyCritical);

    const data = snapshot.filter((row) => {
      if (!visibleCodes.has(equipmentKey(row.equipo))) return false;
      if (filterCritical && !row.es_critico) return false;
      return true;
    });

    return res.json({
      ok: true,
      source: 'aiven',
      corte: {
        id_corte: cut.id_corte,
        anio_iso: cut.anio_iso,
        semana_iso: cut.semana_iso,
        fecha_inicio: cut.fecha_inicio,
        fecha_fin: cut.fecha_fin,
        fecha_corte: cut.fecha_corte,
        criterio_fallas: cut.criterio_fallas,
        criterio_dias: cut.criterio_dias
      },
      data
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listCuts,
  getWeeklySummary,
  getMovements,
  getCurrentSnapshot
};
