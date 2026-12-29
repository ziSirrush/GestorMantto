'use strict';
const {fail}=require('./cor-cem.model');
const q=async(c,s,p=[]) => (await c.query(s,p))[0];
const active=a=>`${a}.activo=1 AND ${a}.vigente_desde<=? AND (${a}.vigente_hasta IS NULL OR ${a}.vigente_hasta>?)`;
const published=a=>`${active(a)} AND ${a}.estado='PUBLICADA' AND ${a}.carga_completa=1 AND ${a}.validacion_completa=1`;
const times=(at,n)=>Array(n*2).fill(at);
const tables=Object.freeze({
  PARAMETROS_COSTOS:{name:'cor_cem_parametros_costos',key:['id_elemento','clave'],kind:'PARAM'},
  PARAMETROS_ADMIN:{name:'cor_cem_parametros_admin',key:['id_elemento','clave'],kind:'PARAM'},
  TARIFAS_EQUIPO:{name:'cor_cem_tarifas_equipo',key:['id_elemento','clave_tarifa'],kind:'TARIFA'},
  TARIFAS_LOGISTICA:{name:'cor_cem_tarifas_logistica',key:['id_elemento','clave_tarifa'],kind:'TARIFA'},
  TARIFAS_INSTALACION:{name:'cor_cem_tarifas_instalacion',key:['id_elemento','clave_tarifa'],kind:'TARIFA'},
  CATALOGOS_EQUIPO:{name:'cor_cem_catalogos_equipo',key:['id_elemento','clave'],kind:'OPCION'},
  CATALOGOS_LOGISTICA:{name:'cor_cem_catalogos_logistica',key:['id_elemento','clave'],kind:'OPCION'},
  FORMULAS:{name:'cor_cem_formulas',key:['id_elemento_resultado'],kind:'FORMULA'},
  EXCEPCIONES:{name:'cor_cem_perfiles_excepciones',key:['id_perfil','id_elemento','clave_detalle'],kind:'EXCEPCION'}
});
async function clock(c){return (await q(c,"SELECT DATE_FORMAT(UTC_TIMESTAMP(6),'%Y-%m-%d %H:%i:%s.%f') AS at"))[0].at;}
async function profile(c,advisor,at){
  const r=await q(c,`SELECT a.id_asignacion,p.id_perfil,p.codigo,p.nombre FROM cor_cem_asesores_perfiles a
    JOIN cor_cem_perfiles p ON p.id_perfil=a.id_perfil WHERE a.id_asesor=? AND ${active('a')} AND ${active('p')} LIMIT 2`,[advisor,...times(at,2)]);
  if(r.length!==1)fail(403,'CEM_PERFIL_NO_VIGENTE','No hay un perfil CEM vigente inequívoco.');
  return r[0];
}
async function version(c,at){return (await q(c,`SELECT id_version,codigo,descripcion FROM cor_cem_versiones v WHERE ${published('v')} ORDER BY vigente_desde DESC,id_version DESC LIMIT 1`,times(at,1)))[0]||null;}
async function config(c,p,v,at,draft=null){
  const elements=await q(c,`SELECT e.* FROM cor_cem_elementos e JOIN cor_cem_versiones v USING(id_version) WHERE (${active('e')} AND ${published('v')})${draft?' OR (e.id_version=? AND e.activo=0)':''}`,[...times(at,2),...(draft?[draft]:[])]);
  const out={elements,profile:p,version:v,options:[],values:[],formulas:[],exceptions:[]};
  for(const t of Object.values(tables)){
    const special=t.kind==='OPCION'||t.kind==='EXCEPCION'?',CAST(r.valor_json AS CHAR) AS valor_json':t.kind==='FORMULA'?',CAST(r.dependencias_json AS CHAR) AS dependencias_json':'';
    const args=[...times(at,2),...(draft?[draft]:[])];
    let restriction='';
    if(t.kind==='EXCEPCION'){if(!p?.id_perfil)continue;restriction=' AND r.id_perfil=?';args.push(p.id_perfil);}
    const rows=await q(c,`SELECT r.*${special} FROM ${t.name} r JOIN cor_cem_versiones v USING(id_version)
      WHERE ((${active('r')} AND ${published('v')}${t.kind==='FORMULA'?" AND r.estado_validacion='APROBADA'":''})${draft?' OR (r.id_version=? AND r.activo=0)':''})${restriction}`,args);
    // A draft represents a delta: substitute only identical natural keys.
    const key=r=>t.key.map(k=>String(r[k])).join('\0');
    const deltaKeys=new Set(draft?rows.filter(r=>String(r.id_version)===String(draft)).map(key):[]);
    const merged=draft?rows.filter(r=>String(r.id_version)===String(draft)||!deltaKeys.has(key(r))):rows;
    const tagged=merged.map(r=>({...r,source_kind:t.kind,source_table:t.name}));
    out[t.kind==='FORMULA'?'formulas':t.kind==='EXCEPCION'?'exceptions':t.kind==='OPCION'?'options':'values'].push(...tagged);
  }
  return out;
}
async function lockQuote(c,id){return (await q(c,'SELECT id_cotizacion FROM ventas_cotizaciones_cor WHERE id_cotizacion=? AND activo=1 FOR UPDATE',[id]))[0];}
const metadata='id_cem,id_cotizacion,numero_revision,numero_revision_base,nombre_revision,estado,activo,origen_captura,fecha_calculo,creado_en,creado_por,motivo_revision';
async function list(c,id,before,limit){return q(c,`SELECT ${metadata} FROM cor_cem_cotizaciones WHERE id_cotizacion=? AND activo=1${before===null?'':' AND numero_revision<?'} ORDER BY numero_revision DESC LIMIT ?`,[id,...(before===null?[]:[before]),limit]);}
async function revision(c,id,n){return (await q(c,`SELECT ${metadata},id_version_corte,id_perfil,id_asignacion,hash_snapshot,
  CAST(datos_cotizacion_snapshot_json AS CHAR) AS quote_json,CAST(equipos_snapshot_json AS CHAR) AS equipos_json,
  CAST(datos_entrada_json AS CHAR) AS entrada_json,CAST(resultados_json AS CHAR) AS resultados_json,
  CAST(desglose_json AS CHAR) AS desglose_json,CAST(importacion_meta_json AS CHAR) AS importacion_json,plantilla_pdf_ref
  FROM cor_cem_cotizaciones WHERE id_cotizacion=? AND numero_revision=? AND activo=1`,[id,n]))[0];}
async function maxRevision(c,id){return (await q(c,'SELECT MAX(numero_revision) AS n FROM cor_cem_cotizaciones WHERE id_cotizacion=?',[id]))[0].n;}
async function insertRevision(c,r){
  const fields=['id_cotizacion','numero_revision','numero_revision_base','id_asesor','id_perfil','id_asignacion','id_version_corte','estado','origen_captura','importacion_meta_json','fecha_calculo','datos_cotizacion_snapshot_json','equipos_snapshot_json','datos_entrada_json','configuracion_efectiva_json','formulas_efectivas_json','resultados_json','desglose_json','plantilla_pdf_ref','hash_snapshot','creado_por','motivo_revision'];
  return (await q(c,`INSERT INTO cor_cem_cotizaciones (${fields.join(',')}) VALUES (${fields.map(()=>'?').join(',')})`,fields.map(k=>r[k]))).insertId;
}
async function audit(c,{version=null,actor,entity,record=null,action,after=null,reason=null}){return q(c,'INSERT INTO cor_cem_auditoria (id_version,id_usuario,entidad,id_registro,accion,despues_json,motivo) VALUES (?,?,?,?,?,?,?)',[version,actor,entity,record,action,after===null?null:JSON.stringify(after),reason]);}
async function batches(c){return q(c,'SELECT id_version,codigo,descripcion,estado,activo,carga_completa,validacion_completa,formulas_declaradas,formulas_importadas,creado_en,validado_en,publicado_en FROM cor_cem_versiones ORDER BY id_version DESC LIMIT 100');}
async function batch(c,id,lock=false){return (await q(c,'SELECT * FROM cor_cem_versiones WHERE id_version=?'+(lock?' FOR UPDATE':''),[id]))[0];}
async function element(c,code){return (await q(c,'SELECT id_elemento,codigo,tipo,tipo_valor FROM cor_cem_elementos WHERE codigo=? AND activo=1',[code]))[0];}
async function createBatch(c,b,actor){return (await q(c,"INSERT INTO cor_cem_versiones (codigo,descripcion,fuente_archivo,fuente_ref,formulas_declaradas,formulas_importadas,carga_completa,creado_por) VALUES (?,?,?,?,?,?,1,?)",[b.codigo,b.descripcion,'PLANTILLA_CEM_JSON',b.base,b.formulas,b.formulas,actor])).insertId;}
async function stage(c,t,row,version,actor){
  const all={...row,id_version:version,creado_por:actor};
  const keys=Object.keys(all);
  return q(c,`INSERT INTO ${t.name} (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`,Object.values(all));
}
async function validateBatch(c,id,actor,at){return q(c,"UPDATE cor_cem_versiones SET estado='VALIDADA',validacion_completa=1,validado_en=?,validado_por=? WHERE id_version=? AND estado='BORRADOR' AND carga_completa=1",[at,actor,id]);}
async function publish(c,id,actor,at){
  // Lock all version rows in a consistent order. Serializes publication and prevents
  // two administrators from activating different deltas concurrently.
  await q(c,'SELECT id_version FROM cor_cem_versiones ORDER BY id_version FOR UPDATE');
  for(const t of Object.values(tables)){
    const join=t.key.map(k=>`old.${k}=n.${k}`).join(' AND ');
    await q(c,`UPDATE ${t.name} old JOIN ${t.name} n ON ${join} AND n.id_version=? AND n.activo=0
       SET old.activo=0,old.vigente_hasta=?,old.inactivado_en=?,old.inactivado_por=?
       WHERE old.activo=1 AND old.vigente_hasta IS NULL`,[id,at,at,actor]);
    const extra=t.kind==='FORMULA'?",estado_validacion='APROBADA',validado_en=?,validado_por=?":'';
    await q(c,`UPDATE ${t.name} SET activo=1,vigente_desde=?${extra} WHERE id_version=? AND activo=0`,[at,...(t.kind==='FORMULA'?[at,actor]:[]),id]);
  }
  await q(c,'UPDATE cor_cem_elementos SET activo=1,vigente_desde=? WHERE id_version=? AND activo=0',[at,id]);
  await q(c,"UPDATE cor_cem_versiones SET estado='PUBLICADA',activo=1,vigente_desde=?,publicado_en=?,publicado_por=? WHERE id_version=? AND estado='VALIDADA'",[at,at,actor,id]);
}
module.exports={q,tables,clock,profile,version,config,lockQuote,list,revision,maxRevision,insertRevision,audit,batches,batch,element,createBatch,stage,validateBatch,publish};
