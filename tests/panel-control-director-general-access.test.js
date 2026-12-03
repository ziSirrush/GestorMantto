'use strict';
// BLT NOW | 2026-11-09 | Panel de Control para Director General (principal o secundario).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');
const auth = read('core/auth.js');
const viewer = read('core/user-viewer.js');

function runHeader(user, viewingAs = false) {
  const panel = { dataset: { route: 'panel-control' }, style: { display: 'none' } };
  const experimental = { dataset: { group: 'experimental-ns' }, style: { display: 'none' } };
  const services = { dataset: { route: 'services' }, style: { display: 'none' } };
  const start = auth.indexOf('  function applyUserToHeader(){');
  const end = auth.indexOf('  function hideBootstrap()', start);
  assert.ok(start > 0 && end > start);
  vm.runInNewContext(auth.slice(start, end) + '\napplyUserToHeader();', {
    getUser: () => user,
    isViewingAs: () => viewingAs,
    $: () => null,
    document: {
      querySelectorAll: selector => selector === '.programmer'
        ? [panel, experimental, services] : []
    }
  });
  return { panel: panel.style.display, experimental: experimental.style.display, services: services.style.display };
}

async function runSidebar(user, viewingAs = false, failingSession = false) {
  const panel = {
    dataset: { permission: 'panel_control', route: 'panel-control' },
    hidden: false,
    closest() { return null; },
    matches(selector) { return selector === '.side-item[data-permission]'; },
    setAttribute() {}
  };
  const listeners = new Map();
  const document = {
    body: { classList: { toggle() {} } },
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll(selector) {
      if (selector === '.side-item[data-permission]' || selector === '[data-permission]') return [panel];
      return [];
    },
    addEventListener(name, callback) { listeners.set(name, callback); },
    dispatchEvent() {}
  };
  const window = {
    ManttoAuth: {
      getUser: () => user,
      getActorUser: () => user,
      isViewingAs: () => viewingAs,
      async apiGet() {
        if (failingSession) throw new Error('Sesion no disponible');
        return { data: {
          usuario_id: user.id_SB,
          catalogo: [], permisos: [], puede_usar_visor: false
        } };
      }
    },
    ManttoRouter: { getCurrent: () => ({ route: 'home' }), reset() {} },
    setTimeout() {},
    addEventListener() {}
  };
  vm.runInNewContext(viewer, {
    window, document, console: { error() {}, warn() {} },
    CSS: { escape: v => String(v) },
    Element: class Element {},
    MutationObserver: class MutationObserver { observe() {} },
    CustomEvent: class CustomEvent {}
  }, { filename: 'core/user-viewer.js' });

  const initialization = window.ManttoUserViewer.init();
  const hiddenBeforeVerification = panel.hidden;
  await initialization;
  return { hiddenBeforeVerification, hiddenAfterVerification: panel.hidden };
}

const roles = [
  { description: 'Director General principal', user: { id_SB: 1, rol: 'Director General', roles: ['Director General'] }, allowed: true },
  { description: 'Director General secundario', user: { id_SB: 2, rol: 'Director Mantenimiento', roles: ['Director Mantenimiento', 'Director General'] }, allowed: true },
  { description: 'Programador maestro secundario', user: { id_SB: 3, rol: 'Director Finanzas', roles: ['Director Finanzas', 'Programador'] }, allowed: true },
  { description: 'Programador United con acceso limitado', user: { id_SB: 4, rol: 'Programador United', roles: ['Programador United'] }, allowed: true },
  { description: 'Programador United como rol principal legacy sin secundarios', user: { id_SB: 7, rol: 'Programador United', roles: [] }, allowed: true },
  { description: 'Programador Corellian sin rol maestro', user: { id_SB: 5, rol: 'Programador Corellian', roles: ['Programador Corellian'] }, allowed: false },
  { description: 'Rol ajeno', user: { id_SB: 6, rol: 'Director Ventas', roles: ['Director Ventas'] }, allowed: false }
];

for (const scenario of roles) {
  test('Panel de Control por rol: ' + scenario.description, async () => {
    const header = runHeader(scenario.user);
    assert.equal(header.panel === '', scenario.allowed);
    const sidebar = await runSidebar(scenario.user);
    assert.equal(sidebar.hiddenBeforeVerification, true);
    assert.equal(sidebar.hiddenAfterVerification, !scenario.allowed);
  });
}

test('Director General no desbloquea las otras superficies reservadas a Programador', () => {
  const director = runHeader({ id_SB: 9, rol: 'Director General', roles: ['Director General'] });
  assert.equal(director.panel, '');
  assert.equal(director.experimental, 'none');
  assert.equal(director.services, 'none');
});

test('Programador United mantiene superficies legacy y accede a Panel de Control', () => {
  const united = runHeader({ id_SB: 8, rol: 'Programador United', roles: ['Programador United'] });
  assert.equal(united.panel, '');
  assert.equal(united.experimental, '');
});

test('Modo visor no muestra el acceso administrativo', async () => {
  const director = { id_SB: 10, rol: 'Director General', roles: ['Director General'] };
  assert.equal(runHeader(director, true).panel, 'none');
  const sidebar = await runSidebar(director, true);
  assert.equal(sidebar.hiddenAfterVerification, true);
});

test('Fallo de permisos de sesion conserva Panel de Control oculto', async () => {
  const director = { id_SB: 11, rol: 'Director General', roles: ['Director General'] };
  const sidebar = await runSidebar(director, false, true);
  assert.equal(sidebar.hiddenBeforeVerification, true);
  assert.equal(sidebar.hiddenAfterVerification, true);
});

test('Backend limita Panel de Control a Director General y Programador maestro', () => {
  const controller = read('backend/src/controllers/panel-control.controller.js');
  assert.match(controller, /function actorCanManage\(req\)/);
  assert.match(controller, /roles\.has\('Director General'\)/);
  const gate=controller.slice(controller.indexOf('function actorCanManage(req)'),controller.indexOf('function actorCanManageUserPermissions('));
  assert.doesNotMatch(gate,/Programador United|Programador Corellian/);
  assert.match(read('index.html'), /class="side-item side-standalone programmer" data-permission="panel_control"/);
});

test('Programador United administra permisos individuales de catalogos United, sin roles', () => {
  const controller=read('backend/src/controllers/panel-control.controller.js');
  const frontend=read('modules/panel-control/panel-control.js');
  const scoped=controller.slice(controller.indexOf('function actorCanManageUserPermissions('),controller.indexOf('function companySql('));
  const userWriter=controller.slice(controller.indexOf('async function saveUserPermissions('),controller.indexOf('async function saveUserRoles('));
  const roleWriter=controller.slice(controller.indexOf('async function saveRolePermissions('),controller.indexOf('async function getUserPermissions('));
  assert.match(scoped,/roles\.has\('Programador United'\)/);
  assert.match(scoped,/companies:\s*\['UNITED'\]/);
  assert.match(controller,/'UNITED ELEVADORES'/);
  assert.match(userWriter,/denyUnlessUserPermissionManager/);
  assert.match(userWriter,/actorPermissionScope\(req\)/);
  assert.match(roleWriter,/denyUnlessManager/);
  assert.doesNotMatch(roleWriter,/denyUnlessUserPermissionManager/);
  assert.match(frontend,/function isRestrictedUnited\(\)/);
  assert.match(frontend,/const roleSection=usersMode&&!isRestrictedUnited\(\)/);
  assert.match(frontend,/isRestrictedUnited\(\)\?\x60<button data-tab="users"/);
});

test('PWA renueva scripts de roles del Panel de Control, evitando versiones cacheadas', () => {
  const html=read('index.html');
  const loader=read('core/module-loader.js');
  const worker=read('service-worker.js');
  assert.match(html,/core\/auth\.js\?v=20261117-panel-united-v002/);
  assert.match(html,/core\/user-viewer\.js\?v=20261117-visor-pwa-sidebar-v001/);
  assert.match(loader,/panel-control\.js\?v=20261117-panel-united-v002/);
  assert.match(worker,/20261117-panel-united-v002/);
  assert.match(worker,/function needsFreshPanelAccessAsset_gnral\(url\)/);
  assert.match(worker,/needsFreshPanelAccessAsset_gnral\(url\)/);
  assert.match(worker,/'core\/auth\.js'/);
  assert.match(worker,/'core\/user-viewer\.js'/);
});
