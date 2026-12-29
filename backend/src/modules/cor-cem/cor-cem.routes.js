'use strict';
const express=require('express');
const {humanInformationGuard_gnral}=require('../../middleware/information-access-gnral.middleware');
const {production}=require('./cor-cem.service');
const {MAX_REQUEST_BYTES}=require('./cor-cem.china');
const router=express.Router();
const guard=code=>humanInformationGuard_gnral({permissionCodesAny:['VENTAS_CEM_'+code],domain:'CORELLIAN',groupingCodesAny:['VENTAS']});
const context=req=>({user:req.user,contextUser:req.contextUser||req.user,informationAccess:req.informationAccess||null});
function endpoint(method,args,status=200,pdf=false){
  return async(req,res,next)=>{
    try{
      const value=await production()[method](context(req),...args(req));
      res.set('Cache-Control','private, no-store');
      if(pdf)return res.status(status).type('application/pdf').attachment('CEM-'+Number(req.params.id)+'-Rev'+Number(req.params.revision)+'.pdf').send(value);
      return res.status(status).json(value);
    }catch(e){
      if(Number.isInteger(e.statusCode)&&typeof e.code==='string'&&e.code.startsWith('CEM_'))return res.status(e.statusCode).json({code:e.code,message:e.message});
      return next(e);
    }
  };
}
const root='/cotizaciones/:id/cem';
// No multipart, binary upload or document parser on the API.
function jsonOnly(req,res,next){
  if(!req.is('application/json'))return res.status(415).json({code:'CEM_JSON_REQUERIDO',message:'Envía únicamente datos JSON normalizados.'});
  if(Number(req.get('content-length'))>MAX_REQUEST_BYTES)return res.status(413).json({code:'CEM_CHINA_CARGA_EXCESIVA',message:'Envía solo los datos normalizados, no el documento.'});
  return next();
}
router.get(root+'/bootstrap',...guard('COTIZACION.VER'),endpoint('bootstrap',r=>[r.params.id]));
router.post(root+'/calcular',jsonOnly,...guard('COTIZACION.CALCULAR'),endpoint('calculate',r=>[r.params.id,r.body]));
router.get(root+'/revisiones',...guard('COTIZACION.VER'),endpoint('history',r=>[r.params.id,r.query]));
router.post(root+'/revisiones',jsonOnly,...guard('COTIZACION.GUARDAR'),endpoint('save',r=>[r.params.id,r.body],201));
router.get(root+'/revisiones/:revision',...guard('COTIZACION.VER'),endpoint('detail',r=>[r.params.id,r.params.revision]));
router.get(root+'/revisiones/:revision/desglose',...guard('DESGLOSE.VER'),endpoint('detail',r=>[r.params.id,r.params.revision,true]));
router.post(root+'/revisiones/:revision/pdf',...guard('COTIZACION.EXPORTAR'),endpoint('pdf',r=>[r.params.id,r.params.revision],200,true));
router.post(root+'/importar-china',jsonOnly,...guard('COTIZACION.GUARDAR'),endpoint('save',r=>[r.params.id,r.body,true],201));
router.get('/cem/admin/plantilla',...guard('ADMIN.VER'),endpoint('template',r=>[r.query]));
router.get('/cem/admin/perfiles',...guard('ADMIN.PERFILES'),endpoint('profiles',()=>[]));
router.get('/cem/admin/lotes',...guard('ADMIN.VER'),endpoint('batches',()=>[]));
router.post('/cem/admin/lotes',...guard('ADMIN.CARGAR'),endpoint('stage',r=>[r.body],201));
router.post('/cem/admin/lotes/:lote/validar',...guard('ADMIN.VALIDAR'),endpoint('validate',r=>[r.params.lote,r.body]));
router.post('/cem/admin/lotes/:lote/publicar',...guard('ADMIN.PUBLICAR'),endpoint('publish',r=>[r.params.lote,r.body]));
router.post('/cem/admin/perfiles',...guard('ADMIN.PERFILES'),endpoint('createProfile',r=>[r.body],201));
router.post('/cem/admin/asignaciones',...guard('ADMIN.PERFILES'),endpoint('assignProfile',r=>[r.body],201));
module.exports=router;
