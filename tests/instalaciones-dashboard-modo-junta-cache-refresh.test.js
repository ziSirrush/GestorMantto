'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const frontend = read('modules/instalaciones-dashboard/instalaciones-dashboard_cor.js');
const loader = read('core/module-loader.js');
const index = read('index.html');
const sw = read('service-worker.js');
const REV = loader.match(/instalaciones-dashboard_cor\.js\?v=([^'"]+)/)?.[1];
const CSS_REV = loader.match(/instalaciones-dashboard_cor\.css\?v=([^'"]+)/)?.[1];
const PRIOR_REV = '20261110-snapshot-lazy-v001';

test('Dashboard actualiza sus recursos lazy y service worker los consulta en red', () => {
  assert.ok(REV, 'Debe existir un token de cache para Dashboard JS');
  assert.equal(REV, CSS_REV, 'Dashboard JS y CSS deben usar el mismo token');
  assert.notEqual(REV, PRIOR_REV, 'El token del Dashboard no puede ser la revision anterior');
  assert.match(index,/core\/module-loader\.js\?v=[^"]+/);
  assert.match(sw, /function isLazyModuleAsset_gnral\(url\)/);
  assert.match(sw, /\^modules\\\/\.\+\\\.\(\?:js\|css\)\$/i);
  assert.match(sw, /isLazyModuleAsset_gnral\(url\)/);
  assert.match(sw, /fetch\(request, \{ cache:'no-store' \}\)/);
});

test('Modo Junta renderiza Asesor, Ciudad, Supervisor y CPVP como celdas editables', () => {
  const visualStart = frontend.indexOf('function installationStatusStyle_cor(');
  const visualEnd = frontend.indexOf('const DASHBOARD_CONFIG_KEY_PREFIX_COR', visualStart);
  const blockStart = frontend.indexOf('const QUICK_EDIT_FIELDS_COR =');
  const blockEnd = frontend.indexOf('const PERMISSIONS_COR =', blockStart);
  const editStart = frontend.indexOf('function quickEditConfig_cor(');
  const editEnd = frontend.indexOf('function dateInputValue_cor(', editStart);
  const renderStart = frontend.indexOf('function resolveColumnValue_cor(');
  const renderEnd = frontend.indexOf('async function loadSummary_cor(', renderStart);
  assert.ok(visualStart >= 0 && visualEnd > visualStart, 'Deben incluirse las funciones visuales reales');
  assert.ok(blockStart >= 0 && blockEnd > blockStart);
  assert.ok(editStart >= 0 && editEnd > editStart);
  assert.ok(renderStart >= 0 && renderEnd > renderStart);
  const node = { innerHTML: '' };
  const paletteWindow = {};
  vm.runInNewContext(read('core/instalaciones-estatus-colores.js'), { window:paletteWindow });
  const context = {
    window:paletteWindow,
    state: { meetingMode: true, report: null },
    raw: value => String(value == null ? '' : value).trim(),
    esc: value => String(value == null ? '' : value),
    closeCellEditor_cor: () => {},
    clearBulk_cor: () => {},
    hasPermission_cor: () => true,
    formatDate_cor: value => String(value),
    formatPct_cor: value => String(value),
    formatInteger_cor: value => String(value),
    emptyRow_cor: () => '<tr><td>Sin equipos</td></tr>',
    bindResultRows_cor: () => {},
    $: id => id === 'idb-cor-report-result' ? node : null
  };
  const source = frontend.slice(visualStart, visualEnd) + '\n' +
    frontend.slice(blockStart, blockEnd) + '\n' +
    frontend.slice(editStart, editEnd) + '\n' +
    frontend.slice(renderStart, renderEnd) + '\nthis.paint = renderReport_cor;';
  vm.runInNewContext(source, context);
  context.paint({
    section: { codigo: '02-OC', nombre: 'En Obra Civil',
      columnas: [['CPVP','fecha_cpvp','fecha'],['COMENTARIO','comentarios_fl','comentario']] },
    total: 1,
    rows: [{
      id_ins_fl: 42, proyecto: 'Prueba', referencia_sitio: 'EQ-42',
      ciudad: 'Toluca', supervisor_fl: 'AB', vendedor: 'CD',
      estatus: '02-OC', fecha_cpvp: '2026-11-06', comentarios_fl: '',
      notificaciones: []
    }]
  });
  for (const field of ['ciudad','supervisor_fl','vendedor','fecha_cpvp','estatus']) {
    assert.match(node.innerHTML, new RegExp('data-field="' + field + '"'),
      'Falta la celda editable para ' + field);
  }
  assert.match(node.innerHTML, /data-idb-cor-cell-edit/);
  assert.match(node.innerHTML, /aria-label="Editar Asesor/);
  assert.match(node.innerHTML, /--ins-status-color:#FF9999/, '02-OC conserva el color aprobado');
  assert.match(node.innerHTML, /idb-cor-equipment-stage/, 'Se distingue visualmente la referencia');
});

test('El service worker consulta Dashboard JS online antes de devolver cache antiguo', async () => {
  const listeners = {};
  const operations = [];
  const networkResponse = { ok:true, clone:() => ({ok:true}) };
  const cache = { put: async () => { operations.push('put'); } };
  const context = {
    URL,
    self: {
      location: new URL('https://zisirrush.github.io/GestorMantto/service-worker.js'),
      addEventListener: (name, handler) => { listeners[name] = handler; }
    },
    caches: {
      open: async () => { operations.push('open'); return cache; },
      match: async () => { operations.push('cache-match'); return {ok:true}; }
    },
    fetch: async () => { operations.push('network-first'); return networkResponse; },
    Response: {error:() => ({ok:false})}
  };
  vm.runInNewContext(sw, context);
  let responseTask;
  listeners.fetch({
    request: {
      url:'https://zisirrush.github.io/GestorMantto/modules/instalaciones-dashboard/instalaciones-dashboard_cor.js?v=' + REV,
      method:'GET', mode:'cors'
    },
    respondWith: task => { responseTask = task; }
  });
  assert.ok(responseTask);
  const result = await responseTask;
  assert.equal(result, networkResponse);
  assert.deepEqual(operations, ['network-first','open','put']);
});


test('El service worker aplica network-first a cualquier JS y CSS lazy de modules', async () => {
  for (const relativePath of [
    'modules/cobranza-cor/cobranza-cor-estados-cuenta.js?v=prueba-general',
    'modules/ventas/ventas.css?v=prueba-general'
  ]) {
    const listeners = {};
    const operations = [];
    const networkResponse = { ok:true, clone:() => ({ok:true}) };
    const cache = { put: async () => { operations.push('put'); } };
    const context = {
      URL,
      self: {
        location: new URL('https://zisirrush.github.io/GestorMantto/service-worker.js'),
        addEventListener: (name, handler) => { listeners[name] = handler; }
      },
      caches: {
        open: async () => { operations.push('open'); return cache; },
        match: async () => { operations.push('cache-match'); return {ok:true}; }
      },
      fetch: async () => { operations.push('network-first'); return networkResponse; },
      Response: {error:() => ({ok:false})}
    };
    vm.runInNewContext(sw, context);

    let responseTask;
    listeners.fetch({
      request: {
        url:'https://zisirrush.github.io/GestorMantto/' + relativePath,
        method:'GET',
        mode:'cors'
      },
      respondWith: task => { responseTask = task; }
    });

    assert.ok(responseTask, 'El recurso lazy debe ser manejado por el service worker.');
    const result = await responseTask;
    assert.equal(result, networkResponse);
    assert.deepEqual(operations, ['network-first','open','put']);
  }
});

function dashboardForMeetingTest(){
  const calls = [];
  const nodes = {};
  const document = {
    addEventListener(){},
    getElementById(id){
      return id === 'view-instalaciones-dashboard'
        ? {querySelectorAll: selector => nodes[selector] || []} : null;
    }
  };
  const window = {ManttoRouter:{open:(route,payload) => calls.push({route,...payload})}};
  vm.runInNewContext(read('core/instalaciones-estatus-colores.js'), {window});
  const sandbox = {window,document};
  const source = frontend.replace('  window.ManttoInstalacionesDashboard_cor = {',
    '  window.meetingTest = {state, reportColumns_cor, renderReportGroup_cor, bindResultRows_cor, projectCellContent_cor};\n  window.ManttoInstalacionesDashboard_cor = {');
  vm.runInNewContext(source,sandbox);
  return { ...window.meetingTest, calls, nodes, window };
}

const paSection = {codigo:'05-PA',nombre:'Proximos a Ajustar',columnas:[
  ['REVISIÓN POR SUPERVISOR','fecha_revision_supervisor','fecha'],
  ['REVISIÓN POR AJUSTE','fecha_minuta_revision_ajuste','fecha'],
  ['¿LIBERADO?','fecha_liberacion_ajuste','texto'],
  ['CTI','fecha_cti','fecha'],
  ['ULTIMA VISITA','fecha_visita','fecha'],
  ['COMENTARIO','comentarios_fl','comentario'],
  ['POSIBLE INICIO DE AJUSTE','fecha_posible_inicio_ajuste','fecha']
]};
const restoreFields = columns => Array.from(columns, item=>item[1]);

test('05-PA: Comentario sigue a Estatus solo en Modo Junta, sin duplicarse',()=>{
  const {state,reportColumns_cor,renderReportGroup_cor} = dashboardForMeetingTest();
  assert.deepEqual(restoreFields(reportColumns_cor(paSection)),restoreFields(paSection.columnas));
  state.meetingMode = true;
  state.permissions = {reporte_editar:true};
  const fields = restoreFields(reportColumns_cor(paSection));
  assert.deepEqual(fields,[
    'estatus','comentarios_fl','numero_pisos','numero_desembarques','numero_puertas','capacidad_kg',
    'fecha_revision_supervisor','fecha_minuta_revision_ajuste','fecha_liberacion_ajuste','fecha_cti',
    'fecha_visita','fecha_posible_inicio_ajuste','ajustador'
  ]);
  state.report = {section:paSection};
  const html = renderReportGroup_cor(paSection,[{id_ins_fl:42,estatus:'05-PA',comentarios_fl:'Prueba'}],{});
  assert.match(html,/<th(?: scope="col")?>Estatus<\/th><th(?: scope="col")?>Comentario<\/th>/);
  assert.match(html,/data-field="estatus"[^>]*>.*?<\/td><td[^>]*data-field="comentarios_fl"/);
  assert.equal(restoreFields(paSection.columnas).filter(field=>field==='comentarios_fl').length,1);
});

test('DS: proyecto y equipo tienen destinos independientes y conservan permisos y alertas',()=>{
  const {state,renderReportGroup_cor,bindResultRows_cor,projectCellContent_cor,calls,nodes,window} = dashboardForMeetingTest();
  const project = 'Proyecto "A" & B', reference = 'EQ-42';
  const row = {proyecto:project,referencia_sitio:reference,estatus:'05-PA',notificaciones:[{emoji:'👁️',texto:'Alerta'}]};
  const projectCell = {dataset:{idbCorReportProject:project}};
  const equipmentCell = {dataset:{equipmentProject:project,equipmentReference:reference}};
  nodes['[data-idb-cor-report-project]'] = [projectCell];
  nodes['[data-equipment-project][data-equipment-reference]'] = [equipmentCell];
  state.permissions = {reporte_abrir_detalle:true};
  for(const mode of [false,true]){
    state.meetingMode=mode;
    const html=renderReportGroup_cor(paSection,[row],{});
    assert.match(html,/<td data-idb-cor-project-alerts data-idb-cor-report-project="Proyecto &quot;A&quot; &amp; B">/);
    assert.match(html,/class="idb-cor-project-link"/);
    assert.match(html,/<td data-equipment-project="Proyecto &quot;A&quot; &amp; B" data-equipment-reference="EQ-42">/);
    assert.match(html,/class="idb-cor-equipment-link"/);
    assert.doesNotMatch(html,/<tr[^>]*data-equipment-project/);
    assert.match(html,/idb-cor-alert/);
  }
  bindResultRows_cor();
  bindResultRows_cor();
  projectCell.onclick();
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],{route:'detalle',type:'proyecto',id:project,template:'cliente-unificado',source:'instalaciones-dashboard',projectName:project});
  equipmentCell.onclick();
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1],{route:'detalle',type:'equipo',id:project+'|||'+reference,source:'instalaciones-dashboard',projectName:project,referencia_sitio:reference});
  // La actualización de alertas en la celda no elimina el control de navegación.
  assert.match(projectCellContent_cor(row),/class="idb-cor-project-link"/);
  window.ManttoDetails = {openProyecto:(id,opts)=>calls.push({id,...opts})};
  projectCell.onclick();
  assert.equal(calls[2].id,project);
  assert.equal(calls[2].template,'cliente-unificado');
  state.permissions.reporte_abrir_detalle=false;
  projectCell.onclick();
  equipmentCell.onclick();
  assert.equal(calls.length,3,'Permisos revocados bloquean los clics existentes');
  const deniedHtml=renderReportGroup_cor(paSection,[row],{});
  assert.doesNotMatch(deniedHtml,/data-idb-cor-report-project|data-equipment-reference|idb-cor-project-link|idb-cor-equipment-link/);
  assert.match(deniedHtml,/idb-cor-alert/);
});

test('Modo Junta: las etapas tienen scroll vertical independiente con encabezados fijos',()=>{
  const {state,renderReportGroup_cor} = dashboardForMeetingTest();
  const css = read('modules/instalaciones-dashboard/instalaciones-dashboard_cor.css');
  const sections = ['01-SUS','02-OC','03-PM','04-M','05-PA','06-A','07-PE','08-T'].map(code=>({...paSection,codigo:code}));
  for(const section of sections){
    const row = {id_ins_fl:42,proyecto:'Proyecto',referencia_sitio:'EQ',estatus:section.codigo};
    for(const mode of [false,true]){
      state.meetingMode=mode;
      state.permissions={reporte_abrir_detalle:true,reporte_editar:true};
      state.report={section,rows:[row]};
      const html=renderReportGroup_cor(section,[row],{});
      assert.match(html,/<thead><tr><th(?: scope="col")?>Proyecto<\/th><th(?: scope="col")?>Equipo<\/th>/);
      assert.match(html,/class="idb-cor-project-link"/);
      assert.match(html,/class="idb-cor-equipment-link"/);
      if(mode){
        assert.match(html,/<div class="idb-cor-table-wrap idb-cor-meeting-table-wrap" tabindex="0" role="region" aria-label="Tabla de /);
        assert.match(html,/data-idb-cor-cell-edit/);
      }else{
        assert.match(html,/<div class="idb-cor-table-wrap"><table/);
        assert.doesNotMatch(html,/idb-cor-meeting-table-wrap/);
      }
    }
  }
  assert.match(css,/\.idb-cor-report-group>\.idb-cor-meeting-table-wrap\{[^}]*max-height:min\(60vh,540px\)[^}]*overflow:auto/);
  assert.match(css,/\.idb-cor-table th\{[^}]*position:sticky;top:0;z-index:1/);
});

