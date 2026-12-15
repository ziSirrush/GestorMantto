'use strict';

// [Aster | 2026-10-19 | ASTER-MG | ALMACEN NS FASE 1 BASE + FASE 2 SYNC V001]
// Reemplazo integral del router Excel. Conserva las rutas de los siete
// apartados del frontend; solo Inventario/Dashboard/Stock/Auditoria cuentan
// con informacion contrastable en las busquedas recibidas hasta la F2.

const express = require('express');
const { almacenNsAccessGuard } = require('./almacen.ns-access-guard');
const ns = require('./almacen.ns-query-service');
const { hasEffectivePermission,listEffectivePermissions } = require('../../services/permissions/effective-permission.service');
const { createLoanService,authorizedLoan,CREATE_PERMISSION,RETURN_PERMISSION,EDIT_PERMISSION,CANCEL_PERMISSION,OV_PERMISSION,RECONCILE_PERMISSION } = require('./almacen.prestamos-operation-service');
const LOAN_ACTIONS=Object.freeze({crear:CREATE_PERMISSION,devolver:RETURN_PERMISSION,corregir:EDIT_PERMISSION,cancelar:CANCEL_PERMISSION,ov:OV_PERMISSION,conciliar:RECONCILE_PERMISSION,vales:'ALMACEN_PRESTAMOS_OPERACIONES_VALES.VER'});
const loanOperations = createLoanService(require('../../config/db'), {
  activeSource:ns.activeSource, catalogLot:ns.catalogLot, hasPermission:hasEffectivePermission
});
const audit = require('./almacen.ns-audit-service');
const nsSyncRoutes = require('./almacen.ns-sync-routes');
const router = express.Router();
const { createPrestamosSyncRouter } = require('./almacen.prestamos-sync-routes');
router.use(createPrestamosSyncRouter(require('../../config/db')));
// Receptor Sheets M2M aislado de los permisos humanos y de Excel.
router.use('/sync', nsSyncRoutes);

const PERMISSION = Object.freeze({
  dashboard:'ALMACEN_DASHBOARD_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  inventario:'ALMACEN_INVENTARIOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  // Codigo legado existente en el Panel de Control. NO se inventa uno nuevo.
  stock:'ALMACEN_MOVIMIENTOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  prestamos:'ALMACEN_PRESTAMOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  resguardos:'ALMACEN_RESGUARDOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  auditoria:'ALMACEN_AUDITORIA_ACCESO_VISUAL_MODULO.ACCESO_VISUAL',
  carga:'ALMACEN_CARGA_ACCESO_VISUAL_MODULO.ACCESO_VISUAL'
});

function guard(permission){
  return almacenNsAccessGuard([permission]);
}
function guardAny(){
  return almacenNsAccessGuard(Object.values(PERMISSION));
}
function read(handler){
  return async (req,res,next)=>{
    try{const scope=ns.readScope(req);res.json(await handler(scope,req.query||{},req));}
    catch(e){next(e);}
  };
}
function write(handler){
  return async (req,res,next)=>{
    try{const scope=ns.readScope(req);res.json(await handler(scope,req.body||{},req));}
    catch(e){next(e);}
  };
}
function auditRead(handler){
  return async (req,res,next)=>{
    try{const scope=ns.readScope(req);res.json(await handler(scope,req));}
    catch(e){next(e);}
  };
}
function auditWrite(handler){
  return async (req,res,next)=>{
    try{const scope=ns.readScope(req);res.json(await handler(scope,req));}
    catch(e){next(e);}
  };
}

// La fuente es el ultimo corte NetSuite publicado, completo y ACTIVO.
router.get('/fuentes',...guardAny(),read(scope=>ns.listSources(scope)));
router.get('/dashboard',...guard(PERMISSION.dashboard),read(scope=>ns.getDashboard(scope)));
router.get('/inventario',...guard(PERMISSION.inventario),read((scope,q)=>ns.getInventory(scope,q)));
router.get('/inventario/catalogos',...guard(PERMISSION.inventario),read(scope=>ns.getCatalogs(scope)));
router.get('/inventario/empresa',...guard(PERMISSION.inventario),read((scope,q)=>ns.getCompany(scope,q)));
router.get('/inventario/almacenes',...guard(PERMISSION.inventario),read((scope,q)=>ns.getWarehouses(scope,q)));
router.get('/inventario/top',...guard(PERMISSION.inventario),read((scope,q)=>ns.getTop(scope,q)));

router.get('/stock',...guard(PERMISSION.stock),read((scope,q)=>ns.getStock(scope,q)));
router.get('/stock/reabasto',...guard(PERMISSION.stock),read((scope,q)=>ns.getStockReabasto(scope,q)));

router.get('/prestamos/contexto',...guard(PERMISSION.prestamos),auditRead(async(scope,req)=>{
  const permissions=await listEffectivePermissions(req.informationAccess.effective_user_id,Object.values(LOAN_ACTIONS));
  const actions=Object.fromEntries(Object.entries(LOAN_ACTIONS).map(([key,code])=>[key,permissions.get(code)===true&&(key==='vales'||!req.viewerContext?.active)]));
  return {...await ns.getLoanUiContext(scope,{includeUsers:actions.crear||actions.corregir}),actions};
}));
router.get('/prestamos/inventario',...guard(PERMISSION.prestamos),read(async(scope,q,req)=>{
  if(!await hasEffectivePermission(req.informationAccess.effective_user_id,CREATE_PERMISSION))
    throw Object.assign(new Error('Permiso de registro de préstamos requerido.'),{status:403,code:'FUNCTIONAL_PERMISSION_DENIED'});
  return ns.getLoanStockPage(scope,q);
}));
router.get('/prestamos/:id/historial',...guard(PERMISSION.prestamos),auditRead((scope,req)=>ns.getLoanHistory(scope,req.params.id)));
router.get('/prestamos/catalogos',...guard(PERMISSION.prestamos),read(scope=>ns.getLoanCatalogs(scope)));
router.get('/prestamos/pendientes-empresa',...guard(PERMISSION.prestamos),read(async(scope,q,req)=>
  !req.viewerContext?.active&&await hasEffectivePermission(req.informationAccess.effective_user_id,EDIT_PERMISSION)
    ?ns.getLoanPendingCompanies(scope):{ok:true,available:false,rows:[]}));
router.patch('/prestamos/pendientes-empresa',...guard(PERMISSION.prestamos),write(async(scope,body,req)=>{
  if(!await hasEffectivePermission(req.informationAccess.effective_user_id,EDIT_PERMISSION))
    throw Object.assign(new Error('Permiso de corrección requerido.'),{status:403,code:'FUNCTIONAL_PERMISSION_DENIED'});
  authorizedLoan(scope,{empresa:body.empresa});
  return ns.assignLoanCompany(scope,body);
}));
router.get('/prestamos/resumen',...guard(PERMISSION.prestamos),read((scope,q)=>ns.getLoanSummary(scope,q)));
router.get('/prestamos',...guard(PERMISSION.prestamos),read((scope,q)=>ns.getLoans(scope,q)));
router.post('/prestamos',...guard(PERMISSION.prestamos),write((scope,body,req)=>loanOperations.createLoan(scope,body,req)));
router.get('/prestamos/devoluciones',...guard(PERMISSION.prestamos),read((scope,q)=>ns.getLoanReturns(scope,q)));
router.post('/prestamos/devoluciones',...guard(PERMISSION.prestamos),write((scope,body,req)=>loanOperations.createReturn(scope,body,req)));
router.patch('/prestamos/devoluciones/:id',...guard(PERMISSION.prestamos),write((scope,body,req)=>loanOperations.changeReturn(scope,req.params.id,body,req)));
router.post('/prestamos/:id/cancelar',...guard(PERMISSION.prestamos),write((scope,body,req)=>loanOperations.cancelLoan(scope,req.params.id,body,req)));
router.patch('/prestamos/:id/responsable',...guard(PERMISSION.prestamos),write((scope,body,req)=>loanOperations.changeResponsible(scope,req.params.id,body,req)));
router.patch('/prestamos/:id/origen-historico',...guard(PERMISSION.prestamos),write((scope,body,req)=>loanOperations.linkHistoricalOrigin(scope,req.params.id,body,req)));
router.post('/prestamos/:id/ov',...guard(PERMISSION.prestamos),write((scope,body,req)=>loanOperations.linkOv(scope,req.params.id,body,req)));
router.post('/prestamos/:id/conciliar',...guard(PERMISSION.prestamos),write((scope,body,req)=>loanOperations.confirmReconciliation(scope,req.params.id,body,req)));
router.get('/prestamos/kpis',...guard(PERMISSION.prestamos),read((scope,q)=>ns.getLoanMetrics(scope,q)));
router.get('/prestamos/conciliacion',...guard(PERMISSION.prestamos),read((scope,q)=>ns.getLoanReconciliation(scope,q)));
router.get('/prestamos/:id/movimientos-conciliacion',...guard(PERMISSION.prestamos),auditRead((scope,req)=>ns.getReconciliationMovements(scope,req.params.id)));
router.get('/prestamos/vales/:tipo/:folio',...guard(PERMISSION.prestamos),async(req,res,next)=>{
  try{
    const scope=ns.readScope(req),uid=req.informationAccess.effective_user_id;
    if(!await hasEffectivePermission(uid,'ALMACEN_PRESTAMOS_OPERACIONES_VALES.VER'))return res.status(403).json({ok:false,message:'Permiso para consultar vales requerido.'});
    const voucher=await ns.getLoanVoucher(scope,String(req.params.tipo).toUpperCase(),String(req.params.folio).toUpperCase());
    res.set('Cache-Control','no-store');
    if(req.query.formato==='html'){
      res.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; sandbox");
      return res.attachment(voucher.folio+'.html').type('html').send(ns.renderVoucherHtml(voucher));
    }
    return res.json(voucher);
  }catch(e){next(e);}
});
router.get('/resguardos/catalogos',...guard(PERMISSION.resguardos),read(scope=>ns.getGuardCatalogs(scope)));
router.get('/resguardos',...guard(PERMISSION.resguardos),read((scope,q)=>ns.getGuards(scope,q)));

router.get('/auditoria/catalogos',...guard(PERMISSION.auditoria),read(scope=>ns.getAuditCatalogs(scope)));
router.get('/auditoria/muestra',...guard(PERMISSION.auditoria),read((scope,q)=>ns.getAuditSample(scope,q)));
router.get('/auditoria/historico',...guard(PERMISSION.auditoria),read((scope,q)=>audit.listAudits(scope,q)));
router.post('/auditoria',...guard(PERMISSION.auditoria),auditWrite((scope,req)=>audit.createAudit(scope,req.body||{},req)));
router.get('/auditoria/:folio',...guard(PERMISSION.auditoria),auditRead((scope,req)=>audit.getAudit(scope,req.params.folio)));
router.patch('/auditoria/:folio/items/:id',...guard(PERMISSION.auditoria),auditWrite((scope,req)=>audit.updateAuditItem(scope,req.params.folio,req.params.id,req.body||{},req)));
router.post('/auditoria/:folio/cerrar',...guard(PERMISSION.auditoria),auditWrite((scope,req)=>audit.closeAudit(scope,req.params.folio,req)));

// Carga de Informacion: consulta de lotes NetSuite, sin mutaciones Excel.
router.get('/importaciones/capabilities',...guard(PERMISSION.inventario),read(async scope=>({
  ok:true,canImport:false,source:await ns.activeSource(scope),loadRoute:'almacen-carga',provider:'NETSUITE_AIVEN'
})));
router.get('/carga/capabilities',...guard(PERMISSION.carga),read(async scope=>({
  ok:true,canImport:false,source:await ns.activeSource(scope),provider:'NETSUITE_AIVEN',
  message:'La importacion de Excel fue retirada. Sincronizacion mediante la API NetSuite existente.'
})));

module.exports=router;
