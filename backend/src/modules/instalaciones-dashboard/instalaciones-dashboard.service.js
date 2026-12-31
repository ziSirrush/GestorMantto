'use strict';

const db = require('../../config/db');
const interactionsService = require('../../services/interactions/interactions.service');
const repository = require('./instalaciones-dashboard.repository');
const ajusteInt9 = require('../instalaciones-programacion-personal/instalaciones-programacion-personal.conciliacion.service');
const montajeInt9 = require('../instalaciones-programacion-personal/instalaciones-programacion-personal.montadores.service');
const documentationRepository = require('../instalaciones-documentacion/instalaciones-documentacion.repository');
const { DATE_FIELDS_COR, PERCENT_FIELDS_COR, MULTILINE_FIELDS_COR, normalizeEditedFields_cor } =
  require('../instalaciones-administracion/instalaciones-administracion.field-policy');

const DOCUMENTATION_PAGE_SIZE_COR = 30;

const PERMISSIONS_COR = Object.freeze({
  acceso_visual: 'INSTALACIONES_DASHBOARD_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  selector_ver: 'INSTALACIONES_DASHBOARD_SELECTOR_SUPERVISORES_SELECTOR.VER',
  selector_filtrar: 'INSTALACIONES_DASHBOARD_SELECTOR_SUPERVISORES_SELECTOR.FILTRAR',
  comentarios_ver: 'INSTALACIONES_DASHBOARD_COMENTARIOS_JUNTA_LISTADO.VER',
  reporte_selector_ver: 'INSTALACIONES_DASHBOARD_REPORTE_SECCION_SELECTOR.VER',
  reporte_selector_filtrar: 'INSTALACIONES_DASHBOARD_REPORTE_SECCION_SELECTOR.FILTRAR',
  reporte_listado_ver: 'INSTALACIONES_DASHBOARD_REPORTE_SECCION_LISTADO.VER',
  reporte_abrir_detalle: 'INSTALACIONES_DASHBOARD_REPORTE_SECCION_LISTADO.ABRIR_DETALLE',
  reporte_editar: 'INSTALACIONES_DASHBOARD_REPORTE_SECCION_LISTADO.EDITAR',
  proyectos_ver: 'INSTALACIONES_DASHBOARD_PROYECTOS_ACTIVOS_LISTADO.VER',
  proyectos_abrir_detalle: 'INSTALACIONES_DASHBOARD_PROYECTOS_ACTIVOS_LISTADO.ABRIR_DETALLE',
  aditivas_indicadores_ver: 'INSTALACIONES_DASHBOARD_ADITIVAS_INDICADORES.VER',
  aditivas_pendientes_ver: 'INSTALACIONES_DASHBOARD_ADITIVAS_PENDIENTES.VER',
  adeudos_ver: 'INSTALACIONES_DASHBOARD_ADEUDOS_CONTRACTUALES_LISTADO.VER',
  adeudos_abrir_detalle: 'INSTALACIONES_DASHBOARD_ADEUDOS_CONTRACTUALES_LISTADO.ABRIR_DETALLE'
});

const REPORT_SECTIONS_COR = Object.freeze([
  {
    codigo: '01-SUS', nombre: 'Equipos Suspendidos', notificaciones: false,
    columnas: [
      ['CPVP', 'fecha_cpvp', 'fecha'], ['FABRICACIÓN', 'estatus_produccion', 'texto'],
      ['FECHA DE DESCARGA', 'fecha_descarga', 'fecha'], ['ULTIMA VISITA', 'fecha_visita', 'fecha'],
      ['COMENTARIO', 'comentarios_fl', 'comentario'], ['% OC', 'avance_oc', 'pct'],
      ['ULTIMA CCNR', 'fecha_ccnr', 'fecha']
    ]
  },
  {
    codigo: '02-OC', nombre: 'Equipos en Obra Civil', notificaciones: true,
    columnas: [
      ['CPVP', 'fecha_cpvp', 'fecha'], ['FABRICACIÓN', 'estatus_produccion', 'texto'],
      ['FECHA DE DESCARGA', 'fecha_descarga', 'fecha'], ['ULTIMA VISITA', 'fecha_visita', 'fecha'],
      ['COMENTARIO', 'comentarios_fl', 'comentario'], ['% OC', 'avance_oc', 'pct'],
      ['ULTIMA CCNR', 'fecha_ccnr', 'fecha']
    ]
  },
  {
    codigo: '03-PM', nombre: 'Equipos Proximos a Montar', notificaciones: true,
    columnas: [
      ['CPVP', 'fecha_cpvp', 'fecha'], ['FABRICACIÓN', 'estatus_produccion', 'texto'],
      ['FECHA DE DESCARGA', 'fecha_descarga', 'fecha'], ['ULTIMA VISITA', 'fecha_visita', 'fecha'],
      ['COMENTARIO', 'comentarios_fl', 'comentario'], ['% OC', 'avance_oc', 'pct'],
      ['ULTIMA CCNR', 'fecha_ccnr', 'fecha'], ['POSIBLE RECEPCIÓN DE CUBO', 'fecha_posible_recepcion_cubo', 'fecha']
    ]
  },
  {
    codigo: '04-M', nombre: 'Equipos en Montaje', notificaciones: true,
    columnas: [
      ['CCR', 'fecha_ccr', 'fecha'], ['SUB', 'subcontratista', 'texto'],
      ['INICIO DE MONTAJE', 'fecha_inicio_montaje', 'fecha'],
      ['FIN DE MONTAJE', ['fecha_fin_montaje_modificado', 'fecha_fin_montaje_planeado'], 'fecha'],
      ['DIAS RESTANTES', 'dias_restantes', 'texto'], ['ULTIMA VISITA', 'fecha_visita', 'fecha'],
      ['% M', 'avance_mo', 'pct'], ['COMENTARIO', 'comentarios_fl', 'comentario']
    ]
  },
  {
    codigo: '05-PA', nombre: 'Equipos Proximos a Ajustar', notificaciones: true,
    columnas: [
      ['REVISIÓN POR SUPERVISOR', 'fecha_revision_supervisor', 'fecha'],
      ['REVISIÓN POR AJUSTE', 'fecha_minuta_revision_ajuste', 'fecha'],
      ['¿LIBERADO?', 'fecha_liberacion_ajuste', 'texto'], ['CTI', 'fecha_cti', 'fecha'],
      ['ULTIMA VISITA', 'fecha_visita', 'fecha'], ['COMENTARIO', 'comentarios_fl', 'comentario'],
      ['POSIBLE INICIO DE AJUSTE', 'fecha_posible_inicio_ajuste', 'fecha']
    ]
  },
  {
    codigo: '06-A', nombre: 'Equipos en Ajuste', notificaciones: true,
    columnas: [
      ['AJUSTADOR', 'ajustador', 'texto'], ['INICIO DE AJUSTE', 'fecha_inicio_ajuste', 'fecha'],
      ['FIN DE AJUSTE', 'fecha_fin_ajuste_planeado', 'fecha'],
      ['FIN DE AJUSTE MODIFICADO', 'fecha_fin_ajuste_modificado', 'fecha'],
      ['COMENTARIO', 'comentarios_fl', 'comentario']
    ]
  },
  {
    codigo: '07-PE', nombre: 'Equipos Proximos a Entregar', notificaciones: true,
    columnas: [
      ['INSPECCIÓN DE CALIDAD', 'fecha_protocolo_aceptacion', 'fecha'],
      ['ESTATUS DE INSPECCIÓN', 'estatus_inspeccion_calidad', 'texto'],
      ['¿PENDIENTES?', 'pendientes_calidad', 'texto'], ['ENTREGA AL CLIENTE (CAF-PG)', 'fecha_entrega_cliente', 'fecha'],
      ['FORMATO', 'formato_caf_pg', 'texto'], ['EL EQUIPO SE QUEDA', 'estatus_equipo_entrega', 'texto']
    ]
  },
  {
    codigo: '08-T', nombre: 'Equipos Entregados', notificaciones: true,
    columnas: [
      ['INSPECCIÓN DE CALIDAD', 'fecha_protocolo_aceptacion', 'fecha'],
      ['ESTATUS DE INSPECCIÓN', 'estatus_inspeccion_calidad', 'texto'],
      ['¿PENDIENTES?', 'pendientes_calidad', 'texto'], ['ENTREGA AL CLIENTE (CAF-PG)', 'fecha_entrega_cliente', 'fecha'],
      ['FORMATO', 'formato_caf_pg', 'texto'], ['EL EQUIPO SE QUEDA', 'estatus_equipo_entrega', 'texto']
    ]
  }
]);

// Una sola politica backend: campos almacenados visibles despues de Referencia en sitio.
const QUICK_EDIT_BASE_FIELDS_COR = ['ciudad', 'supervisor_fl', 'vendedor'];
const QUICK_EDIT_EXTRA_FIELDS_COR = Object.freeze({
  '02-OC': ['fecha_posible_recepcion_cubo'],
  '04-M': ['fecha_minuta_revision_ajuste', 'fecha_liberacion_ajuste', 'evaluacion_subcontrato'],
  '05-PA': ['ajustador', 'numero_pisos', 'numero_desembarques', 'numero_puertas', 'capacidad_kg'],
  '06-A': ['numero_pisos', 'numero_desembarques', 'numero_puertas', 'capacidad_kg'],
  '07-PE': ['comentarios_fl'],
  '08-T': ['comentarios_fl']
});
const QUICK_EDIT_COMPUTED_COR = new Set(['dias_restantes', 'dias_sin_visita', 'dias_sin_ccnr']);
const QUICK_EDIT_FIELDS_COR = Object.freeze(Object.fromEntries(REPORT_SECTIONS_COR.map(section => [
  section.codigo,
  new Set([
    'estatus',
    ...QUICK_EDIT_BASE_FIELDS_COR,
    ...section.columnas.flatMap(column => Array.isArray(column[1]) ? column[1] : [column[1]]),
    ...(QUICK_EDIT_EXTRA_FIELDS_COR[section.codigo] || [])
  ].filter(field => !QUICK_EDIT_COMPUTED_COR.has(field)))
])));
const QUICK_EDIT_LABELS_COR = Object.freeze({
  ...Object.fromEntries(REPORT_SECTIONS_COR.flatMap(section => section.columnas.flatMap(column =>
    (Array.isArray(column[1]) ? column[1] : [column[1]]).map(field => [field, column[0]])
  ))),
  estatus: 'Estatus',
  ciudad: 'Ciudad',
  supervisor_fl: 'Supervisor',
  vendedor: 'Asesor',
  fecha_posible_recepcion_cubo: 'Posible recepción de cubo',
  fecha_minuta_revision_ajuste: 'Revisión por Ajuste',
  fecha_liberacion_ajuste: 'Liberado por Ajuste',
  evaluacion_subcontrato: 'Evaluación Subcontrato',
  ajustador: 'Ajustador',
  numero_pisos: 'No. Pisos',
  numero_desembarques: 'No. Desembarques',
  numero_puertas: 'No. Puertas',
  capacidad_kg: 'Capacidad (kg)',
  comentarios_fl: 'Comentario'
});


const REPORT_STATUS_CODES_COR = new Set(REPORT_SECTIONS_COR.map(item => item.codigo));

function makeError_cor(statusCode, code, message, details) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}

function normalizeSupervisorList_cor(raw, options = {}) {
  const source = Array.isArray(raw) ? raw : [raw];
  const values = source
    .flatMap(value => String(value == null ? '' : value).split(','))
    .map(value => value.trim())
    .filter(Boolean);

  const unique = Array.from(new Set(values));
  if (!unique.length && options.required !== false) {
    throw makeError_cor(
      400,
      'INSTALACIONES_DASHBOARD_SUPERVISORES_REQUIRED',
      'Selecciona al menos un supervisor.'
    );
  }
  if (unique.length > 50) {
    throw makeError_cor(
      400,
      'INSTALACIONES_DASHBOARD_SUPERVISORES_LIMIT',
      'No se pueden consultar más de 50 supervisores por solicitud.'
    );
  }
  if (unique.some(value => value.length > 100)) {
    throw makeError_cor(
      400,
      'INSTALACIONES_DASHBOARD_SUPERVISOR_INVALID',
      'Se recibió un identificador de supervisor inválido.'
    );
  }
  return unique;
}

function booleanQuery_cor(value) {
  return ['1', 'true', 'yes', 'on', 'si', 'sí'].includes(String(value == null ? '' : value).trim().toLowerCase());
}

function dashboardScope_cor(query = {}) {
  const special = String(query.filtro_especial || query.special || '').trim().toUpperCase();
  const ajusteActivo = special === 'AFL' || booleanQuery_cor(query.ajuste_activo);
  const modoJunta = booleanQuery_cor(query.modo_junta);
  const supervisors = normalizeSupervisorList_cor(query.supervisores, { required: !ajusteActivo });

  return {
    supervisors,
    ajusteActivo,
    modoJunta,
    filtroEspecial: ajusteActivo ? 'AFL' : null
  };
}

function permissionObject_cor(rows) {
  const result = {};
  Object.entries(PERMISSIONS_COR).forEach(([key, code]) => {
    result[key] = Boolean(rows[code]);
  });
  return result;
}

function numberOrNull_cor(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}


function percentNumber_cor(value) {
  if (value === null || value === undefined || value === '' || value === '-') return null;
  let text = String(value).trim().replace(',', '.');
  const hadPercent = text.includes('%');
  text = text.replace('%', '');
  const parsed = Number.parseFloat(text);
  if (!Number.isFinite(parsed)) return null;
  if (hadPercent) return parsed;
  return parsed <= 1 ? parsed * 100 : parsed;
}

function positivePage_cor(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function boolNumber_cor(value) {
  return Number(value) === 1;
}

function mapDocumentationSummary_cor(row) {
  return {
    total_equipos: Number(row?.total_equipos || 0),
    documentos_requeridos: Number(row?.documentos_requeridos || 0),
    documentos_generados: Number(row?.documentos_generados || 0),
    documentos_pendientes: Number(row?.documentos_pendientes || 0),
    equipos_completos: Number(row?.equipos_completos || 0),
    equipos_con_pendientes: Number(row?.equipos_con_pendientes || 0),
    cumplimiento_porcentaje: Number(row?.cumplimiento_porcentaje || 0)
  };
}

function mapDocumentationRow_cor(row) {
  return {
    id_ins_fl: Number(row.id_ins_fl),
    id_proyecto: row.id_proyecto || null,
    proyecto: row.proyecto || null,
    referencia_sitio: row.referencia_sitio || null,
    supervisor: row.supervisor_fl || null,
    estado: row.estado || null,
    ciudad: row.ciudad || null,
    estatus: row.estatus || null,
    documentos: {
      cpvp: { valor: row.fecha_cpvp ?? null, generado: boolNumber_cor(row.doc_cpvp_generado) },
      ccnr: { valor: row.fecha_ccnr ?? null, generado: boolNumber_cor(row.doc_ccnr_generado) },
      ccr: { valor: row.fecha_ccr ?? null, generado: boolNumber_cor(row.doc_ccr_generado) },
      condiciones_obra: { valor: row.condiciones_obra ?? null, generado: boolNumber_cor(row.doc_condiciones_obra_generado) },
      cti: { valor: row.fecha_cti ?? null, generado: boolNumber_cor(row.doc_cti_generado) },
      revision_supervisor: { valor: row.fecha_revision_supervisor ?? null, generado: boolNumber_cor(row.doc_revision_supervisor_generado) },
      evaluacion_montaje: { valor: row.evaluacion_subcontrato ?? null, generado: boolNumber_cor(row.doc_evaluacion_montaje_generado) },
      minuta_interfon: { valor: row.minuta_interfon ?? null, generado: boolNumber_cor(row.doc_minuta_interfon_generado) },
      certificado_regulador: { valor: row.certificado_regulador ?? null, generado: boolNumber_cor(row.doc_certificado_regulador_generado) }
    },
    documentos_requeridos: Number(row.documentos_requeridos || 0),
    documentos_generados_progreso: Number(row.documentos_generados_progreso || 0),
    documentos_pendientes: Number(row.documentos_pendientes || 0),
    cumplimiento_porcentaje: Number(row.cumplimiento_porcentaje || 0)
  };
}

async function getMeetingDocumentation_cor(supervisors, requestedPage) {
  const scope = { dashboard_initials: supervisors };
  const summary = mapDocumentationSummary_cor(
    await documentationRepository.getSupervisorSummary_cor(scope)
  );
  const totalRows = summary.total_equipos;
  const totalPages = Math.max(1, Math.ceil(totalRows / DOCUMENTATION_PAGE_SIZE_COR));
  const page = Math.min(positivePage_cor(requestedPage), totalPages);
  const offset = (page - 1) * DOCUMENTATION_PAGE_SIZE_COR;
  const rows = totalRows > 0
    ? await documentationRepository.listRows_cor(
        scope,
        { q:'', estado:'', estatus:'', documentacion:'TODOS' },
        DOCUMENTATION_PAGE_SIZE_COR,
        offset
      )
    : [];

  return {
    visible: true,
    selected_supervisors: [...supervisors],
    resumen: summary,
    pagination: {
      page,
      page_size: DOCUMENTATION_PAGE_SIZE_COR,
      total_rows: totalRows,
      total_pages: totalPages,
      has_previous: page > 1,
      has_next: page < totalPages
    },
    rows: rows.map(mapDocumentationRow_cor),
    business_rule: 'Misma regla de Documentación Pendiente: 04-M requiere 6 documentos; 05-PA, 06-A y 07-PE requieren 9.'
  };
}

function isEmptyMarker_cor(value) {
  if (value === null || value === undefined) return true;
  const text = String(value).trim();
  return text === '' || text === '-' || text === '.';
}

function dateYmd_cor(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const text = String(value).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function commonVisitCcnrFlags_cor(row) {
  const diasVisita = numberOrNull_cor(row.dias_sin_visita);
  const enSitio = String(row.estatus_produccion || '').trim() === 'En Sitio';
  const ccnrNoAplica = String(row.fecha_ccnr ?? '').trim().toUpperCase() === 'N/A';
  const tieneCcnr = !isEmptyMarker_cor(row.fecha_ccnr);
  const diasCcnr = numberOrNull_cor(row.dias_sin_ccnr);
  const flags = [];

  if (!ccnrNoAplica && enSitio && !tieneCcnr) flags.push({ emoji: '‼️', texto: 'Falta 1era CCNR' });
  if (!ccnrNoAplica && enSitio && tieneCcnr && diasCcnr !== null && diasCcnr >= 45) {
    flags.push({ emoji: '⚠️', texto: 'Actualizar CCNR' });
  }
  if (diasVisita !== null && diasVisita >= 45) flags.push({ emoji: '📅', texto: 'Requiere visita' });

  return { flags, diasVisita };
}

function notificationsForRow_cor(row, todayYmd) {
  const status = String(row.estatus || '').trim();
  const result = [];

  if (status === '02-OC') {
    const common = commonVisitCcnrFlags_cor(row);
    if (common.diasVisita !== null && common.diasVisita > 200) {
      result.push({ emoji: '✂️', texto: 'Mayor a 200 dias sin visita (posible suspension)' });
    }
    result.push(...common.flags);
  } else if (status === '03-PM') {
    const common = commonVisitCcnrFlags_cor(row);
    const pctOc = percentNumber_cor(row.avance_oc);
    if (pctOc === 100) result.push({ emoji: '📌', texto: 'Deberia estar en montaje' });
    else if (pctOc !== null && pctOc >= 95) result.push({ emoji: '☢️', texto: 'Programar montador' });
    result.push(...common.flags);
  } else if (status === '04-M') {
    const dias = numberOrNull_cor(row.dias_restantes);
    if (dias !== null) {
      if (dias < 0) result.push({ emoji: '⏰', texto: 'Montaje con atraso' });
      else if (dias <= 3) result.push({ emoji: '🔴', texto: 'Quedan 3 dias o menos para terminar el montaje' });
      else if (dias <= 7) result.push({ emoji: '🟠', texto: 'Quedan 7 dias o menos para terminar el montaje' });
      else if (dias <= 14) result.push({ emoji: '🟡', texto: 'Quedan 14 dias o menos para terminar el montaje' });
    }
    if (isEmptyMarker_cor(row.fecha_ccr)) result.push({ emoji: '🚫', texto: 'Falta CCR' });
    const diasVisita = numberOrNull_cor(row.dias_sin_visita);
    if (diasVisita !== null && diasVisita >= 45) result.push({ emoji: '📅', texto: 'Requiere visita' });
  } else if (status === '05-PA') {
    if (isEmptyMarker_cor(row.fecha_revision_supervisor)) result.push({ emoji: '👁️', texto: 'Falta revision de supervisor' });
    if (String(row.fecha_liberacion_ajuste || '').trim().toUpperCase() !== 'SI') result.push({ emoji: '👎', texto: 'No liberado por ajuste' });
    if (isEmptyMarker_cor(row.fecha_cti)) result.push({ emoji: '🚫', texto: 'Falta CTI' });
    const diasVisita = numberOrNull_cor(row.dias_sin_visita);
    if (diasVisita !== null && diasVisita >= 45) result.push({ emoji: '📅', texto: 'Requiere visita' });
  } else if (status === '06-A') {
    const planned = dateYmd_cor(row.fecha_fin_ajuste_planeado);
    if (planned && todayYmd && planned < todayYmd) result.push({ emoji: '⏰', texto: 'Ajuste con retraso' });
    if (!isEmptyMarker_cor(row.fecha_fin_ajuste_modificado)) result.push({ emoji: '❌', texto: 'Fin ajuste modificado' });
    if (isEmptyMarker_cor(row.fecha_revision_supervisor)) result.push({ emoji: '👁️', texto: 'Falta revision de supervisor' });
    if (String(row.fecha_liberacion_ajuste || '').trim().toUpperCase() !== 'SI') result.push({ emoji: '👎', texto: 'No liberado por ajuste' });
    if (isEmptyMarker_cor(row.fecha_cti)) result.push({ emoji: '🚫', texto: 'Falta CTI' });
    const diasVisita = numberOrNull_cor(row.dias_sin_visita);
    if (diasVisita !== null && diasVisita >= 45) result.push({ emoji: '📅', texto: 'Requiere visita' });
  } else if (status === '07-PE') {
    if (String(row.pendientes_calidad || '').trim() === 'Con Pendientes') result.push({ emoji: '❌', texto: 'Pendientes calidad' });
  } else if (status === '08-T') {
    if (String(row.pendientes_calidad || '').trim() === 'Con Pendientes') result.push({ emoji: '❌', texto: 'Pendientes calidad' });
    if (String(row.formato_caf_pg || '').trim() !== 'Original') result.push({ emoji: '🚫', texto: 'Formato original falta' });
    if (String(row.estatus_equipo_entrega || '').trim() === 'Detenido') result.push({ emoji: '🛑', texto: 'Se queda detenido' });
  }

  return result;
}

const COBRANZA_COR_ROUTES = Object.freeze({
  aditivas: '/api/cobranza-cor/aditivas',
  adeudos_contractuales: '/api/cobranza-cor/adeudos-contractuales'
});

function pendingAditivasCor_cor(includeIndicators, includePending) {
  return {
    allowed_indicadores: Boolean(includeIndicators),
    allowed_pendientes: Boolean(includePending),
    available: false,
    supported: false,
    source_domain: 'CORELLIAN',
    source_route: COBRANZA_COR_ROUTES.aditivas,
    source_table: null,
    status: 'PENDING_COBRANZA_COR_TABLES',
    total_registros: 0,
    indicadores: null,
    pendientes: [],
    message: 'Cobranza Corellian aún no tiene las tablas fuente creadas. La ruta queda reservada y no se consulta información de United.'
  };
}

function pendingContractualCor_cor(allowed) {
  return {
    allowed: Boolean(allowed),
    available: false,
    supported: false,
    source_domain: 'CORELLIAN',
    source_route: COBRANZA_COR_ROUTES.adeudos_contractuales,
    source_table: null,
    status: 'PENDING_COBRANZA_COR_TABLES',
    rows: [],
    message: 'Los adeudos contractuales de Cobranza Corellian quedan referenciados, pero su tabla fuente aún no existe. No se usa Cobranza United como sustituto.'
  };
}

async function getBootstrap_cor(userId) {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw makeError_cor(401, 'INSTALACIONES_DASHBOARD_USER_REQUIRED', 'Sesión sin usuario válido.');
  }

  const permissionCodes = Object.values(PERMISSIONS_COR);
  const [rules, permissionRows] = await Promise.all([
    repository.getRulesDate_cor(),
    repository.getEffectivePermissionsBulk_cor(userId, permissionCodes)
  ]);
  const permissions = permissionObject_cor(permissionRows);

  const [supervisors, aflUser, ajusteActivoTotal] = permissions.selector_ver
    ? await Promise.all([
        repository.getSupervisors_cor(),
        repository.getSpecialAflUser_cor(),
        repository.getAjusteActivoCount_cor()
      ])
    : [[], null, 0];

  return {
    generated_at: new Date().toISOString(),
    rules_date: rules.fecha_actual,
    current_year: rules.anio_actual,
    supervisors: supervisors.map(row => ({
      supervisor: row.supervisor,
      total_equipos: Number(row.total_equipos) || 0
    })),
    special_filters: permissions.selector_ver ? [{
      codigo: 'AFL',
      tipo: 'AJUSTE_ACTIVO',
      etiqueta: 'AFL · Alejandro Flores',
      usuario_id: aflUser ? Number(aflUser.id_SB) : 38,
      usuario_nombre: aflUser ? aflUser.nombre : 'Alejandro Flores',
      iniciales_bd: aflUser ? aflUser.iniciales : 'ALF',
      usuario_verificado: Boolean(aflUser && Number(aflUser.estado) === 1),
      total_equipos: Number(ajusteActivoTotal) || 0,
      regla: { estatus: repository.AJUSTE_STATUS_COR || '06-A', activo: 1 }
    }] : [],
    meeting_mode: {
      supported: true,
      hides: ['comentarios_junta', 'proyectos_activos'],
      note: 'Modo Junta evita consultar y mostrar Comentarios de Junta y Proyectos Activos.'
    },
    sections: permissions.reporte_selector_ver ? REPORT_SECTIONS_COR : [],
    permissions,
    compatibility: {
      aditivas: pendingAditivasCor_cor(
        permissions.aditivas_indicadores_ver,
        permissions.aditivas_pendientes_ver
      ),
      adeudos_contractuales: pendingContractualCor_cor(permissions.adeudos_ver)
    }
  };
}

async function getSummary_cor(userId, query) {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw makeError_cor(401, 'INSTALACIONES_DASHBOARD_USER_REQUIRED', 'Sesión sin usuario válido.');
  }

  const scope = dashboardScope_cor(query);
  const supervisors = scope.supervisors;
  const relevantCodes = [
    PERMISSIONS_COR.comentarios_ver,
    PERMISSIONS_COR.proyectos_ver,
    PERMISSIONS_COR.reporte_listado_ver,
    PERMISSIONS_COR.aditivas_indicadores_ver,
    PERMISSIONS_COR.aditivas_pendientes_ver,
    PERMISSIONS_COR.adeudos_ver
  ];
  const permissionRows = await repository.getEffectivePermissionsBulk_cor(userId, relevantCodes);
  const canComments = Boolean(permissionRows[PERMISSIONS_COR.comentarios_ver]);
  const canProjects = Boolean(permissionRows[PERMISSIONS_COR.proyectos_ver]);
  const canDocumentation = Boolean(permissionRows[PERMISSIONS_COR.reporte_listado_ver]);
  const canAditivaIndicators = Boolean(permissionRows[PERMISSIONS_COR.aditivas_indicadores_ver]);
  const canAditivaPending = Boolean(permissionRows[PERMISSIONS_COR.aditivas_pendientes_ver]);
  const canContractual = Boolean(permissionRows[PERMISSIONS_COR.adeudos_ver]);
  const showComments = canComments && !scope.modoJunta;
  const showProjects = canProjects && !scope.modoJunta;
  const showDocumentation = canDocumentation && scope.modoJunta && supervisors.length > 0;
  const needsProjects = showProjects;
  const repositoryOptions = { ajusteActivo: scope.ajusteActivo };

  const [comments, activeProjects, documentation] = await Promise.all([
    showComments
      ? repository.listCommentsByUserAndSupervisors_cor(userId, supervisors, repositoryOptions)
      : Promise.resolve([]),
    needsProjects
      ? repository.listActiveProjects_cor(supervisors, repositoryOptions)
      : Promise.resolve([]),
    showDocumentation
      ? getMeetingDocumentation_cor(supervisors, query.documentacion_page)
      : Promise.resolve({
          visible: false,
          selected_supervisors: [...supervisors],
          resumen: null,
          pagination: { page:1, page_size:DOCUMENTATION_PAGE_SIZE_COR, total_rows:0, total_pages:1, has_previous:false, has_next:false },
          rows: [],
          message: supervisors.length
            ? 'Documentación Pendiente se muestra únicamente en Modo Junta.'
            : 'Selecciona al menos un supervisor para consultar Documentación Pendiente.'
        })
  ]);

  return {
    generated_at: new Date().toISOString(),
    selected_supervisors: supervisors,
    filtro_especial: scope.filtroEspecial,
    modo_junta: scope.modoJunta,
    scope: {
      ajuste_activo: scope.ajusteActivo,
      estatus_forzado: scope.ajusteActivo ? (repository.AJUSTE_STATUS_COR || '06-A') : null,
      activo: scope.ajusteActivo ? 1 : null
    },
    blocks: {
      comentarios_junta: {
        allowed: canComments,
        visible: !scope.modoJunta,
        skipped: scope.modoJunta,
        total: showComments ? comments.length : 0,
        rows: showComments ? comments : []
      },
      proyectos_activos: {
        allowed: canProjects,
        visible: !scope.modoJunta,
        skipped: scope.modoJunta,
        total: showProjects ? activeProjects.length : 0,
        rows: showProjects ? activeProjects : []
      },
      documentacion_pendiente: {
        allowed: canDocumentation,
        visible: showDocumentation,
        skipped: !showDocumentation,
        ...documentation
      },
      aditivas: pendingAditivasCor_cor(canAditivaIndicators, canAditivaPending),
      adeudos_contractuales: pendingContractualCor_cor(canContractual)
    }
  };
}

function reportSelection_cor(query, scope) {
  const modern = Object.prototype.hasOwnProperty.call(query,'secciones') ||
    Object.prototype.hasOwnProperty.call(query,'vip');
  const vipOnly = booleanQuery_cor(query.vip);
  const rawRequested = Object.prototype.hasOwnProperty.call(query,'secciones')
    ? query.secciones : (query.seccion || query.estatus || '');
  const requested = [...new Set((Array.isArray(rawRequested) ? rawRequested : [rawRequested])
    .flatMap(value => String(value ?? '').split(',')).map(value => value.trim()).filter(Boolean))];
  const forced = repository.AJUSTE_STATUS_COR || '06-A';
  const selected = scope.ajusteActivo ? [forced] :
    (!requested.length && vipOnly ? REPORT_SECTIONS_COR.map(item => item.codigo) : requested);
  if (!selected.length || selected.length > REPORT_SECTIONS_COR.length ||
      selected.some(code => !REPORT_STATUS_CODES_COR.has(code)) ||
      (!modern && !scope.ajusteActivo && selected.length !== 1)) {
    throw makeError_cor(400,'INSTALACIONES_DASHBOARD_SECTION_INVALID',
      'Selecciona una o más secciones válidas entre 01-SUS y 08-T, o el filtro VIP.');
  }
  return {modern,vipOnly,requested,sections:REPORT_SECTIONS_COR.filter(item => selected.includes(item.codigo))};
}

async function getReport_cor(query = {}) {
  const scope = dashboardScope_cor(query);
  const supervisors = scope.supervisors;
  const {modern,vipOnly,requested,sections} = reportSelection_cor(query,scope);
  const statuses = sections.map(item => item.codigo);
  const rules = await repository.getRulesDate_cor();
  // Una sola consulta para todas las etapas; filas sin duplicar.
  const rows = await repository.listReportRows_cor(
    supervisors, modern ? statuses : statuses[0], rules.anio_actual,
    { ajusteActivo: scope.ajusteActivo, ...(vipOnly ? {vipOnly:true} : {}) }
  );
  const data = rows.map(row => ({...row,notificaciones:notificationsForRow_cor(row,rules.fecha_actual)}));
  return {
    generated_at:new Date().toISOString(), rules_date:rules.fecha_actual,
    current_year:rules.anio_actual, selected_supervisors:supervisors,
    filtro_especial:scope.filtroEspecial, modo_junta:scope.modoJunta,
    requested_section:requested[0] || null, section_forced:scope.ajusteActivo,
    section:sections.length===1?sections[0]:null,
    ...(modern ? {sections,requested_sections:requested,vip_only:vipOnly} : {}),
    total:data.length, rows:data
  };
}


// Evaluación de Subcontrato sigue almacenada como TEXT. La captura desde Modo Junta
// solo acepta una fecha ISO válida; vacío se guarda como NULL. "Pendiente" es solo UI.
function normalizeEvaluacionSubcontrato_cor(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return null;
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) {
      return text;
    }
  }
  throw makeError_cor(400, 'INSTALACIONES_DASHBOARD_VALUE_INVALID', 'Selecciona una fecha válida o deja Pendiente marcado.');
}

// Validación de Estatus de producción con la misma regla que Administración (cuatro códigos autorizados).
// Un valor sin cambio respecto al original no se valida, como en Administración.
function assertProductionStatusValue_cor(value, originals) {
  require('../instalaciones-administracion/instalaciones-administracion.estados.service')
    .assertProductionStatus_cor({ estatus_produccion: value }, originals);
}

async function productionStatusCatalog_cor() {
  const repository = require('../instalaciones-administracion/instalaciones-administracion.repository');
  const estados = require('../instalaciones-administracion/instalaciones-administracion.estados.service');
  const values = await repository.listProductionStatusValues_cor();
  return values.map(value => ({
    value,
    label: Object.hasOwn(estados.PRODUCTION_STATUS_LABELS_COR, value) ? estados.PRODUCTION_STATUS_LABELS_COR[value] : value
  }));
}

function normalizeQuickEditValue_cor(field, value) {
  if (field === 'estatus') {
    const status = String(value == null ? '' : value).trim().toUpperCase();
    if (!REPORT_STATUS_CODES_COR.has(status)) {
      throw makeError_cor(400, 'INSTALACIONES_DASHBOARD_STATUS_INVALID', 'El estatus seleccionado no pertenece al reporte.');
    }
    return status;
  }
  if (field === 'evaluacion_subcontrato') return normalizeEvaluacionSubcontrato_cor(value);
  const text = String(value == null ? '' : value);
  if (DATE_FIELDS_COR.includes(field) || PERCENT_FIELDS_COR.includes(field)) {
    if (!text.trim()) return '';
    try {
      return normalizeEditedFields_cor({ [field]: text.trim() })[field];
    } catch (error) {
      throw makeError_cor(400, 'INSTALACIONES_DASHBOARD_VALUE_INVALID', error.message || 'Valor inválido.');
    }
  }
  if (MULTILINE_FIELDS_COR.includes(field)) return text.slice(0, 65535);
  return text.trim().slice(0, 255);
}

function interactionValue_cor(value) {
  const text = String(value == null ? '' : value);
  return text.length > 1200 ? text.slice(0, 1200) + '…' : text;
}

async function recordDashboardEdit_cor(req, connection, current, updated, field, nextValue, bulk = false) {
  const id = Number(current.id_ins_fl);
  const previousValue = String(current[field] ?? '');
  const currentStatus = String(current.estatus || '').trim();
  const label = QUICK_EDIT_LABELS_COR[field];
  const reference = String((updated && updated.referencia_sitio) || current.referencia_sitio || id);
  return interactionsService.recordFromRequest_gnral(req, {
    tipo_interaccion: field === 'estatus' ? 'CAMBIAR_ESTATUS' : 'EDITAR',
    modulo: 'instalaciones-dashboard',
    entidad: 'equipo',
    id_referencia: reference,
    titulo: bulk ? 'Edición masiva desde Modo Junta' : field === 'estatus' ? 'Cambio de estatus desde Modo Junta' : 'Edición rápida desde Modo Junta',
    descripcion: label + ' actualizado en ' + reference + '.',
    ruta_destino: 'instalaciones-dashboard',
    payload_json: {
      id_ins_fl: id,
      id_proyecto: (updated && updated.id_proyecto) || current.id_proyecto || null,
      proyecto: (updated && updated.proyecto) || current.proyecto || null,
      referencia_sitio: (updated && updated.referencia_sitio) || current.referencia_sitio || null,
      campo: field,
      valor_anterior: interactionValue_cor(previousValue),
      valor_nuevo: interactionValue_cor(nextValue),
      estatus_anterior: currentStatus,
      estatus_actual: (updated && updated.estatus) || currentStatus
    },
    detalle_json: {
      source: bulk ? 'instalaciones-dashboard-modo-junta-masivo' : 'instalaciones-dashboard-modo-junta',
      section_before: currentStatus,
      section_after: (updated && updated.estatus) || currentStatus,
      field
    },
    metodo_http: 'PATCH',
    endpoint: req.originalUrl || (bulk ? '/api/instalaciones/dashboard/reporte/edicion-masiva' : '/api/instalaciones/dashboard/reporte/:id_ins_fl/celda')
  }, { executor: connection });
}

async function updateQuickEdit_cor(req, userId, idInsFl, body = {}) {
  if (!Number.isInteger(userId) || userId <= 0) {
    throw makeError_cor(401, 'INSTALACIONES_DASHBOARD_USER_REQUIRED', 'Sesión sin usuario válido.');
  }
  const id = Number(idInsFl);
  if (!Number.isInteger(id) || id <= 0) {
    throw makeError_cor(400, 'INSTALACIONES_DASHBOARD_ROW_INVALID', 'El equipo indicado no es válido.');
  }
  if (req && req.viewerContext && req.viewerContext.active) {
    throw makeError_cor(403, 'VIEWER_READ_ONLY', 'El Visor de usuarios es de solo lectura y no permite editar equipos.');
  }
  if (!booleanQuery_cor(body.modo_junta)) {
    throw makeError_cor(400, 'INSTALACIONES_DASHBOARD_MEETING_MODE_REQUIRED', 'La edición rápida solo está disponible en Modo Junta.');
  }

  const field = String(body.campo || body.field || '').trim();
  if (!QUICK_EDIT_LABELS_COR[field]) {
    throw makeError_cor(400, 'INSTALACIONES_DASHBOARD_FIELD_INVALID', 'El campo solicitado no está habilitado para edición rápida.');
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const current = await repository.getReportRowById_cor(id, connection, true);
    if (!current || Number(current.activo) !== 1) {
      throw makeError_cor(404, 'INSTALACIONES_DASHBOARD_ROW_NOT_FOUND', 'El equipo ya no está disponible en el reporte activo.');
    }

    const currentStatus = String(current.estatus || '').trim();
    const allowed = QUICK_EDIT_FIELDS_COR[currentStatus];
    if (!allowed || !allowed.has(field)) {
      throw makeError_cor(
        403,
        'INSTALACIONES_DASHBOARD_FIELD_NOT_ALLOWED',
        'Ese campo no está habilitado para edición rápida en la sección actual.',
        { estatus: currentStatus, campo: field }
      );
    }

    const nextValue = normalizeQuickEditValue_cor(field, body.valor);
    const storedValue = nextValue == null ? '' : nextValue;
    const previousValue = current[field] == null ? '' : String(current[field]);
    if (Object.prototype.hasOwnProperty.call(body, 'valor_anterior') &&
        previousValue !== String(body.valor_anterior == null ? '' : body.valor_anterior)) {
      throw makeError_cor(409, 'INSTALACIONES_DASHBOARD_STALE_VALUE',
        'El campo cambió desde que abriste la edición. Actualiza la tabla antes de volver a intentar.');
    }
    if (field === 'estatus_produccion') assertProductionStatusValue_cor(storedValue, [{ estatus_produccion: previousValue }]);
    if (previousValue === storedValue) {
      await connection.commit();
      return { changed: false, field, previous_value: previousValue, value: nextValue,
        row: { ...current, notificaciones: notificationsForRow_cor(current, (await repository.getRulesDate_cor()).fecha_actual) },
        interaction: null };
    }

    const affected = await repository.updateReportField_cor(id, field, nextValue, connection, allowed);
    if (affected !== 1) {
      throw makeError_cor(409, 'INSTALACIONES_DASHBOARD_UPDATE_CONFLICT', 'El equipo cambió mientras se intentaba guardar. Vuelve a cargar la sección.');
    }

    const updated = await repository.getReportRowById_cor(id, connection, false);
    const interaction = await recordDashboardEdit_cor(req, connection, current, updated, field, nextValue);

    await connection.commit();
    // Guardado humano confirmado: reconciliar solo este equipo y el campo editado.
    // Cada motor decide si debe crear, actualizar, historizar o no modificar.
    await ajusteInt9.notifySaved(id,[field]);
    await montajeInt9.notifySaved(id,[field]);
    return {
      changed: true,
      field,
      previous_value: previousValue,
      value: nextValue,
      row: { ...updated, notificaciones: notificationsForRow_cor(updated, (await repository.getRulesDate_cor()).fecha_actual) },
      interaction: interaction ? { id_interaccion: interaction.id_interaccion, tipo_interaccion: interaction.tipo_interaccion } : null
    };
  } catch (error) {
    try { await connection.rollback(); } catch (_rollbackError) {}
    throw error;
  } finally {
    connection.release();
  }
}

// Una transacción para toda la columna, no una petición por equipo.
async function updateBulkEdit_cor(req, userId, body = {}, canAccessRow) {
  if (!Number.isSafeInteger(userId) || userId <= 0)
    throw makeError_cor(401, 'USER_REQUIRED', 'Sesión inválida.');
  if (req?.viewerContext?.active)
    throw makeError_cor(403, 'VIEWER_READ_ONLY', 'Visor de solo lectura.');
  if (!booleanQuery_cor(body.modo_junta))
    throw makeError_cor(400, 'MEETING_MODE_REQUIRED', 'Modo Junta requerido.');

  const field = String(body.campo || '').trim();
  const section = String(body.seccion || '').trim();
  const allowed = QUICK_EDIT_FIELDS_COR[section];
  if (!(allowed instanceof Set) || !allowed.has(field) ||
      !Object.prototype.hasOwnProperty.call(QUICK_EDIT_LABELS_COR, field))
    throw makeError_cor(403, 'FIELD_NOT_ALLOWED', 'Campo no autorizado.');
  if (typeof canAccessRow !== 'function')
    throw makeError_cor(403, 'SCOPE_FORBIDDEN', 'Alcance de información no disponible.');

  const items = body.equipos;
  if (!Array.isArray(items) || !items.length || items.length > 100)
    throw makeError_cor(400, 'INVALID_SELECTION', 'Selecciona entre 1 y 100 equipos.');
  if (typeof body.valor !== 'string')
    throw makeError_cor(400, 'INVALID_VALUE', 'Valor no válido.');

  const expected = new Map();
  for (const item of items) {
    const id = item?.id_ins_fl;
    if (!Number.isSafeInteger(id) || id <= 0 || expected.has(id) ||
        !Object.prototype.hasOwnProperty.call(item, 'valor_anterior') ||
        (item.valor_anterior !== null && typeof item.valor_anterior !== 'string'))
      throw makeError_cor(400, 'INVALID_EQUIPMENT', 'Equipo duplicado o selección inválida.');
    expected.set(id, String(item.valor_anterior ?? ''));
  }

  const ids = [...expected.keys()].sort((a,b) => a-b);
  const nextValue = normalizeQuickEditValue_cor(field, body.valor);
  const storedValue = nextValue == null ? '' : nextValue;
  if (field === 'estatus_produccion') {
    assertProductionStatusValue_cor(storedValue, [...expected.values()].map(value => ({ estatus_produccion: value })));
  }
  if (['ajustador','subcontratista'].includes(field)) {
    const catalog = await require('../instalaciones-programacion-personal/instalaciones-programacion-personal.service').catalogoAsignacion_cor();
    const options = catalog[field];
    if (!Array.isArray(options) || (nextValue !== '' && !options.includes(nextValue)))
      throw makeError_cor(400, 'PERSONAL_INVALID', 'Selecciona personal activo del catálogo.');
  }
  const rules = await repository.getRulesDate_cor();
  const connection = await db.getConnection();
  const changes = [];
  let resultRows = [];
  try {
    await connection.beginTransaction();
    const currentRows = await repository.getReportRowsByIds_cor(ids, connection, true);
    if (currentRows.length !== ids.length)
      throw makeError_cor(409, 'MISSING_EQUIPMENT', 'Existen equipos no disponibles.');

    for (const row of currentRows) {
      const id = Number(row.id_ins_fl);
      if (canAccessRow(row) !== true)
        throw makeError_cor(403, 'SCOPE_FORBIDDEN', 'Equipo fuera de tu alcance.');
      if (Number(row.activo) !== 1 || String(row.estatus || '').trim() !== section)
        throw makeError_cor(409, 'SECTION_CHANGED', 'Un equipo cambió de condición.', {id_ins_fl:id});
      const previousValue = String(row[field] ?? '');
      if (previousValue !== expected.get(id))
        throw makeError_cor(409, 'STALE_VALUE', 'Un equipo fue modificado por otro usuario.', {id_ins_fl:id});
      if (previousValue !== storedValue) changes.push(row);
    }

    const changedIds = changes.map(row => Number(row.id_ins_fl));
    if (changedIds.length) {
      const affected = await repository.updateReportFieldsBulk_cor(changedIds, field, nextValue, connection, allowed);
      if (affected !== changedIds.length)
        throw makeError_cor(409, 'UPDATE_CONFLICT', 'Actualización incompleta.');
    }
    resultRows = changedIds.length
      ? await repository.getReportRowsByIds_cor(ids, connection)
      : currentRows;
    const updatedMap = new Map(resultRows.map(row => [Number(row.id_ins_fl),row]));
    if (updatedMap.size !== ids.length || ids.some(id=>!updatedMap.has(id)))
      throw makeError_cor(409, 'UPDATE_CONFLICT', 'No se pudieron verificar los equipos.');
    for (const current of changes) {
      const updated = updatedMap.get(Number(current.id_ins_fl));
      if (String(updated[field] ?? '') !== storedValue)
        throw makeError_cor(409, 'UPDATE_CONFLICT', 'El valor almacenado no coincide.');
      await recordDashboardEdit_cor(req, connection, current, updated, field, nextValue, true);
    }
    await connection.commit();
  } catch (error) {
    try { await connection.rollback(); } catch (_) {}
    throw error;
  } finally { connection.release(); }

  // INT9 se ejecuta después del commit; un fallo aquí no revierte FL.
  const reconciliationWarnings = [];
  for (const row of changes) {
    const id = Number(row.id_ins_fl);
    let warning = false;
    for (const engine of [ajusteInt9, montajeInt9]) {
      try {
        const result = await engine.notifySaved(id, [field]);
        if (['ERROR_PENDIENTE_CONCILIACION','REQUIERE_ATENCION'].includes(result?.estado))
          warning = true;
      } catch (error) {
        warning = true;
        console.error('[INSTALACIONES_DASHBOARD_BULK_INT9]', id, error?.code || 'ERROR');
      }
    }
    if (warning) reconciliationWarnings.push(id);
  }
  // No devolver información de filas que salieron del alcance al reasignarlas.
  const removedIds = resultRows.filter(row => !canAccessRow(row)).map(row=>Number(row.id_ins_fl));
  return {
    field, value:nextValue, selected:ids.length, changed:changes.length,
    unchanged:ids.length-changes.length, reconciliation_warnings:reconciliationWarnings,
    removed_ids:removedIds,
    rows:resultRows.filter(row=>!removedIds.includes(Number(row.id_ins_fl))).map(row=>({
      ...row, notificaciones:notificationsForRow_cor(row,rules.fecha_actual)
    }))
  };
}

module.exports = {
  PERMISSIONS_COR,
  REPORT_SECTIONS_COR,
  productionStatusCatalog_cor,
  getBootstrap_cor,
  getSummary_cor,
  getReport_cor,
  updateQuickEdit_cor,
  updateBulkEdit_cor
};

