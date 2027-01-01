// [Lumbre | 2026-10-29 | LUMBRE-MG | CACHE_SIDEBAR_PERMISOS_V003]
const SERVICE_WORKER_VERSION = '20261021-offline-http-session-v001-limpieza-v002-back-history-v001-context-back-only-v001-cua-admin-wide-edit-v001-manual-fields-v001-int9-aj-f4-v001-instalaciones-duplicar-fila-v002-altas-cancelar-borrador-v001-csp-v001-viewer-channel-v002-sidebar-permissions-v004-20261106-modo-junta-cachefix-v004-20261109-dashboard-logistica-v001-20261109-dashboard-logistica-v002-20261109-pvo-comentarios-v001-20261109-detail-navigation-v001-20261109-detail-navigation-v002-20261109-detail-navigation-v003-20261110-expns-equipos-parados-v001-20261110-snapshot-lazy-v001-20261111-cx-script-tests-v001-20261111-cx-encuestas-close-v002-20261111-cx-single-close-v003-20261111-int9-incidencias-fl-v001-20261111-script-poll-resiliente-v002-20261111-int9-lotes-v001-20261112-contratistas-inline-readonly-v002-20261117-panel-united-v002-20261117-portal-blt-jf-sidebar-v001-20261117-visor-pwa-sidebar-v001-20261118-cobranza-cor-saldo-final-v001-20261118-lazy-modules-network-first-v001-20261119-portal-blt-jf-encuestas-v001-20261127-atencion-operacion-v001-20261127-resumen-exp-f1-v001-20261127-resumen-dgb-f2-v001-20261127-resumen-dgb-ancho-v001-20261127-criticos-sin-indicadores-v001-qa-v002-20261127-resumen-dgb-entregas-f3-v001-20261127-retiro-exp-f4-v001-20261130-resumen-listas-burbujas-v001-20261130-resumen-foto3-v001-20261130-operacion-portal-sidebar-v001-20261130-movimientos-criticos-semanal-v001-20261130-operacion-portal-v001-20261130-callcenter-ejecutivo-v001-20261203-arranque-permisos-v002-20261216-portal-pendientes-v001-20261221-dashboard-edicion-masiva-v001-20261221-filtro-produccion-lista-v002-20261231-dashboard-fabricacion-pendiente-v001-20261231-produccion-dinamica-v002';
// Nueva Fase 5: sincronización por backend protegido; respuestas API nunca se cachean.
const SHELL_CACHE = `blt-now-shell-${SERVICE_WORKER_VERSION}-catalog-f5-v001`;
const DEFAULT_URL = './index.html?push_open=notifications';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './manifest-github.json',
  './styles/base.css',
  './styles/home.css',
  './styles/device-permissions.css',
  './core/early-bootstrap.js',
  './core/daily-phrases.js',
  './core/config.js',
  './core/build-info.js',
  './core/app-update.js',
  './core/project-name.js',
  './core/push-notifications.js',
  './core/device-permissions.js',
  './core/auth.js',
  './core/viewer-readonly.js',
  './core/http.js',
  './core/data-sync.js',
  './core/human-time.js',
  './core/module-loader.js',
  './core/router.js',
  './core/estados-visuales.js',
  './core/pdf/pdf-engine.js',
  './core/rich-text.js',
  './core/details.js',
  './core/user-viewer.js',
  './core/offline-storage.js',
  './core/offline-scheduler.js',
  './core/offline-navigation.js',
  './core/offline-resumen-dia.js',
  './core/offline-instalaciones-proyectos.js',
  './core/offline-native-actions.js',
  './core/app.js',
  './modules/home/home.js',
  './modules/support/support.js',
  './modules/offline-pilot/offline-pilot.js',
  './modules/offline-pilot/offline-pilot.css',
  './modules/resumen-dia/resumen-dia.js',
  './modules/resumen-dia/resumen-dia.css',
  './modules/instalaciones-proyectos/instalaciones-proyectos.js',
  './modules/instalaciones-proyectos/instalaciones-proyectos.css',
  './modules/instalaciones-proyectos/instalaciones-proyectos.html',
  './assets/img/icons/icon-192.png',
  './assets/img/icons/icon-512.png'
];

// La pantalla original CORELLIAN y su puente son imprescindibles para abrir
// por primera vez un respaldo mientras no hay red. Si no se pueden descargar,
// preservar el worker anterior en lugar de activar uno con shell incompleto.
const REQUIRED_OFFLINE_COR_ASSETS = [
  './core/offline-instalaciones-proyectos.js',
  './core/offline-native-actions.js',
  './modules/instalaciones-proyectos/instalaciones-proyectos.js',
  './modules/instalaciones-proyectos/instalaciones-proyectos.css',
  './modules/instalaciones-proyectos/instalaciones-proyectos.html'
];
// No activar una PWA cuya pantalla de Resumen del Dia no pueda abrir offline.
const REQUIRED_OFFLINE_UNITED_ASSETS = [
  './core/offline-navigation.js',
  './core/offline-resumen-dia.js',
  './core/offline-storage.js',
  './core/offline-scheduler.js',
  './modules/resumen-dia/resumen-dia.js',
  './modules/resumen-dia/resumen-dia.css'
];
const REQUIRED_OFFLINE_ASSETS = [...new Set([
  ...REQUIRED_OFFLINE_COR_ASSETS,...REQUIRED_OFFLINE_UNITED_ASSETS
])];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    try {
      await Promise.all(REQUIRED_OFFLINE_ASSETS.map(asset => cache.add(asset)));
      // Optional assets may fail without invalidating an otherwise complete shell.
      await Promise.allSettled(SHELL_ASSETS.filter(asset =>
        !REQUIRED_OFFLINE_ASSETS.includes(asset)).map(asset => cache.add(asset)));
      await self.skipWaiting();
    } catch (error) {
      await caches.delete(SHELL_CACHE);
      throw error;
    }
  })());
});

function clientHasManagedUpdates(client) {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(Boolean(value));
    };
    const timer = setTimeout(() => finish(false), 900);
    channel.port1.onmessage = message => {
      const data = message.data || {};
      finish(data.type === 'BLT_VERSION_RESPONSE' && data.managedUpdate === true);
    };
    try {
      client.postMessage({ type:'BLT_VERSION_PROBE', serviceWorkerVersion:SERVICE_WORKER_VERSION }, [channel.port2]);
    } catch (error) {
      finish(false);
    }
  });
}

async function refreshLegacyClient(client) {
  if (await clientHasManagedUpdates(client)) return;
  const target = new URL(client.url);
  if (target.searchParams.get('blt_sw_update') === SERVICE_WORKER_VERSION) return;
  target.searchParams.set('blt_sw_update', SERVICE_WORKER_VERSION);
  await client.navigate(target.href);
}

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('blt-now-shell-') && key !== SHELL_CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
    const windows = await self.clients.matchAll({ type:'window', includeUncontrolled:true });
    await Promise.all(windows.map(refreshLegacyClient));
  })());
});

function isStaticShellRequest(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.includes('/api/')) return false;
  if (/build-info\.generated\.js$|change-audit\.generated\.js$/i.test(url.pathname)) return false;
  const scopePath = new URL('./', self.location.href).pathname;
  if (!url.pathname.startsWith(scopePath)) return false;
  const relativePath = url.pathname.slice(scopePath.length);
  if (!relativePath || relativePath === 'index.html') return true;
  if (relativePath === 'manifest.json' || relativePath === 'manifest-github.json') return true;
  if (/^(?:styles|core)\/.+\.(?:css|js|woff2?)$/i.test(relativePath)) return true;
  if (/^modules\/.+\.(?:css|js)$/i.test(relativePath)) return true;
  // Unico HTML dinamico certificado para consulta offline CORELLIAN.
  if (relativePath === 'modules/instalaciones-proyectos/instalaciones-proyectos.html') return true;
  return /^assets\/img\/icons\/.+\.(?:png|svg|ico|webp)$/i.test(relativePath);
}

// El cargador de módulos debe llegar fresco porque decide qué recursos lazy insertar.
function needsFreshMeetingAsset_cor(url) {
  const scopePath = new URL('./', self.location.href).pathname;
  if (!url.pathname.startsWith(scopePath)) return false;
  const path = url.pathname.slice(scopePath.length);
  return path === 'core/module-loader.js';
}

// Regla general: todo JS/CSS lazy bajo modules/ consulta red primero.
// Si la red falla, conserva el último recurso válido disponible en Cache Storage.
function isLazyModuleAsset_gnral(url) {
  const scopePath = new URL('./', self.location.href).pathname;
  if (!url.pathname.startsWith(scopePath)) return false;
  const path = url.pathname.slice(scopePath.length);
  return /^modules\/.+\.(?:js|css)$/i.test(path);
}

function needsFreshCxAsset_cor(url){
  const scopePath=new URL('./',self.location.href).pathname;
  if(!url.pathname.startsWith(scopePath))return false;
  return ['core/app.js','styles/base.css','modules/customer-experience-encuestas/customer-experience-encuestas.js','modules/customer-experience-encuestas/customer-experience-encuestas.css'].includes(url.pathname.slice(scopePath.length));
}

// Las reglas de visibilidad del panel son sensibles a cambios de roles.
// Consultar primero en red para no reusar JS anterior aun con ?v= distinto.
function needsFreshPanelAccessAsset_gnral(url){
  const scopePath=new URL('./',self.location.href).pathname;
  if(!url.pathname.startsWith(scopePath))return false;
  return [
    'core/auth.js',
    'core/user-viewer.js',
    'core/router.js',
    'modules/panel-control/panel-control.js'
  ].includes(url.pathname.slice(scopePath.length));
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Las respuestas autenticadas nunca entran a Cache Storage.
  if (url.origin === self.location.origin && url.pathname.includes('/api/')) {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch (_error) {
        const cached = await caches.match('./index.html', { ignoreSearch:true });
        return cached || Response.error();
      }
    })());
    return;
  }

  if (!isStaticShellRequest(request)) return;

  // Recursos lazy de modules/ y activos sensibles: consultar primero la version publicada
  // y conservar Cache Storage unicamente como fallback offline. Nunca cachear respuestas de /api/.
  if (
    isLazyModuleAsset_gnral(url)
    || needsFreshMeetingAsset_cor(url)
    || needsFreshCxAsset_cor(url)
    || needsFreshPanelAccessAsset_gnral(url)
  ) {
    event.respondWith((async () => {
      try {
        const live = await fetch(request, { cache:'no-store' });
        if (live && live.ok) {
          try {
            const cache = await caches.open(SHELL_CACHE);
            await cache.put(request, live.clone());
          } catch (_cacheError) {
            // Un error de cuota de cache no debe invalidar el JS descargado.
          }
        }
        return live;
      } catch (_networkError) {
        return (await caches.match(request, { ignoreSearch:true })) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch:true });
    if (cached) return cached;
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
});

function normalizePayload(event) {
  if (!event.data) return {};
  try { return event.data.json(); } catch (error) {
    try { return JSON.parse(event.data.text()); } catch (nestedError) { return {}; }
  }
}

function buildUrl(payload) {
  const params = new URLSearchParams();
  params.set('push_open', 'target');
  if (payload.route) params.set('push_route', payload.route);
  if (payload.action) params.set('push_action', payload.action);
  if (payload.referenceId != null) params.set('push_reference', String(payload.referenceId));
  if (payload.notificationId != null) params.set('push_notification_id', String(payload.notificationId));
  if (payload.type) params.set('push_type', payload.type);
  if (payload.focus) params.set('push_focus', payload.focus);
  return `./index.html?${params.toString()}`;
}

self.addEventListener('push', event => {
  const payload = normalizePayload(event);
  const title = payload.title || 'BLT NOW';
  const url = buildUrl(payload);
  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: payload.body || 'Tienes una nueva notificacion pendiente.',
      icon: payload.icon || './assets/img/icons/icon-192.png',
      badge: payload.badge || './assets/img/icons/icon-192.png',
      tag: payload.tag || `mantto-${payload.notificationId || Date.now()}`,
      renotify: true,
      requireInteraction: String(payload.priority || '').toUpperCase() === 'CRITICA',
      data: { url, target: payload }
    });

    const windows = await clients.matchAll({ type:'window', includeUncontrolled:true });
    windows.forEach(client => {
      client.postMessage({ type:'MANTTO_PUSH_RECEIVED', target:payload });
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = data.target || null;
  const url = data.url || DEFAULT_URL;
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        client.postMessage({ type: 'MANTTO_OPEN_PUSH_TARGET', target });
        return;
      }
    }
    if (clients.openWindow) await clients.openWindow(url);
  })());
});

