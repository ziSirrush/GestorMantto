'use strict';

const express = require('express');
const controller = require('./cobranza-cor.controller');
const pagosController = require('./cobranza-cor-pagos.controller');
const pagosModuloController = require('./cobranza-cor-pagos-modulo.controller');
const manualPayments = require('./cobranza-cor-pagos-manuales.integration');
const { requireAuth } = require('../../middleware/auth.middleware');
const { requireHistoricalSyncEnabled } = require('../../middleware/historical-sync.middleware');
const { requireIntegrationAuthFor } = require('../../middleware/integration-auth.middleware');
const {
  humanInformationGuard_gnral,
  requireCompleteInformationDomain_gnral
} = require('../../middleware/information-access-gnral.middleware');

const router = express.Router();

const requireCobranzaCorIntegration = requireIntegrationAuthFor('INTEGRATION_VENTAS_ID', {
  whenDisabled: [requireAuth, requireHistoricalSyncEnabled]
});

const requireDashboardCor = humanInformationGuard_gnral({
  permissionCode: 'COBRANZA_DASHBOARD_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  domain: 'CORELLIAN',
  groupingCode: 'COBRANZA'
});

const requireEstadosCuentaCor = humanInformationGuard_gnral({
  permissionCode: 'COBRANZA_ESTADOS_CUENTA_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  domain: 'CORELLIAN',
  groupingCode: 'COBRANZA'
});

const requireAditivasCor = humanInformationGuard_gnral({
  permissionCode: 'COBRANZA_ADITIVAS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  domain: 'CORELLIAN',
  groupingCode: 'COBRANZA'
});

const requirePagosCor = humanInformationGuard_gnral({
  permissionCode: 'COBRANZA_PAGOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  domain: 'CORELLIAN',
  groupingCode: 'COBRANZA'
});
const requirePagosCorCompleteDomain = requireCompleteInformationDomain_gnral('CORELLIAN');

function rejectViewerMutation_cor(req, res, next) {
  if (req.viewerContext && req.viewerContext.active && req.viewerContext.readOnly) {
    return res.status(403).json({
      ok: false,
      code: 'VIEWER_READ_ONLY',
      message: 'El Visor de usuarios es de solo lectura. Sal del visor para realizar cambios en Cobranza.'
    });
  }
  return next();
}

router.post('/carga/fuente', requireCobranzaCorIntegration, manualPayments.rejectLegacyEstadoCuentaIfReady_cor, controller.cargarFuente_cor);
router.post('/carga/aditivas', requireCobranzaCorIntegration, controller.cargarAditivas_cor);
router.post('/carga/facturas', requireCobranzaCorIntegration, manualPayments.rejectLegacyEstadoCuentaIfReady_cor, controller.cargarFacturas_cor);
router.post('/carga/pagos', requireCobranzaCorIntegration, manualPayments.rejectLegacyIfEnabled_cor, pagosController.cargarPagos_cor);

// Modulo Pagos: toda la operacion se realiza desde la tabla main.
router.get('/pagos/conciliacion', ...requirePagosCor, requirePagosCorCompleteDomain, manualPayments.conciliacion_cor);
router.get('/pagos', ...requirePagosCor, requirePagosCorCompleteDomain, manualPayments.rejectLegacyIfEnabled_cor, pagosModuloController.listarPagos_cor);
router.get('/pagos/proyectos', ...requirePagosCor, requirePagosCorCompleteDomain, manualPayments.rejectLegacyIfEnabled_cor, pagosModuloController.listarProyectos_cor);
router.put('/pagos/proyecto/masivo', ...requirePagosCor, requirePagosCorCompleteDomain, rejectViewerMutation_cor, manualPayments.rejectLegacyIfEnabled_cor, pagosModuloController.asignarProyectoMasivo_cor);
router.put('/pagos/:idPagoCor/proyecto', ...requirePagosCor, requirePagosCorCompleteDomain, rejectViewerMutation_cor, manualPayments.rejectLegacyIfEnabled_cor, pagosModuloController.asignarProyecto_cor);
router.delete('/pagos/:idPagoCor/proyecto', ...requirePagosCor, requirePagosCorCompleteDomain, rejectViewerMutation_cor, manualPayments.rejectLegacyIfEnabled_cor, pagosModuloController.quitarProyecto_cor);

router.get('/dashboard', ...requireDashboardCor, controller.dashboard_cor);
router.get('/estados-cuenta', ...requireEstadosCuentaCor, controller.listarEstadosCuenta_cor);
router.get('/estados-cuenta/crear-nuevo/catalogo', ...requireEstadosCuentaCor, controller.catalogoCrearEstadoCuenta_cor);
router.post('/estados-cuenta', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.requireEditIfEnabled_cor, controller.crearEstadoCuenta_cor);
router.get('/estados-cuenta/:ppns/formulario', ...requireEstadosCuentaCor, controller.formularioEstadoCuenta_cor);
router.put('/estados-cuenta/:ppns', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.requireEditIfEnabled_cor, controller.actualizarEstadoCuenta_cor);
router.post('/estados-cuenta/:ppns/facturas', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.requireEditIfEnabled_cor, controller.crearFacturaEstadoCuenta_cor);
router.put('/estados-cuenta/:ppns/pagos/:idPagoCor/facturas/:idFacturaCor', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.rejectLegacyEstadoCuentaIfReady_cor, controller.guardarRelacionPagoFacturaEstadoCuenta_cor);
router.delete('/estados-cuenta/:ppns/pagos/:idPagoCor/facturas/:idFacturaCor', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.rejectLegacyEstadoCuentaIfReady_cor, controller.quitarRelacionPagoFacturaEstadoCuenta_cor);
router.post('/estados-cuenta/:ppns/facturas/:idFacturaCor/pagos-manuales', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.handler_cor('crear'));
router.put('/estados-cuenta/:ppns/facturas/:idFacturaCor/pagos-manuales/:idRelPago', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.handler_cor('editar'));
router.post('/estados-cuenta/:ppns/facturas/:idFacturaCor/pagos-manuales/:idRelPago/revertir', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.handler_cor('revertir'));
router.post('/estados-cuenta/:ppns/cerrar', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.requireEditIfEnabled_cor, controller.cerrarEstadoCuenta_cor);
router.post('/estados-cuenta/:ppns/facturas/:idFacturaCor/aplicar-credito', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.handler_cor('aplicarCredito'));
router.post('/estados-cuenta/:ppns/facturas/:idFacturaCor/devolver-credito', ...requireEstadosCuentaCor, rejectViewerMutation_cor, manualPayments.handler_cor('devolverCredito'));
router.get('/estados-cuenta/:ppns', ...requireEstadosCuentaCor, controller.detalleEstadoCuenta_cor);

router.get('/aditivas', ...requireAditivasCor, controller.aditivas_cor);
router.post('/aditivas', ...requireAditivasCor, rejectViewerMutation_cor, controller.crearAditiva_cor);
router.get('/aditivas/:idAditivaCor', ...requireAditivasCor, controller.detalleAditiva_cor);
router.put('/aditivas/:idAditivaCor', ...requireAditivasCor, rejectViewerMutation_cor, controller.actualizarAditiva_cor);

router.get('/adeudos-contractuales', requireAuth, controller.adeudosContractuales_cor);

module.exports = router;
