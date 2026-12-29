'use strict';
const M=require('./cor-cem.model');
const {compile}=require('./cor-cem.engine');
const R=require('./cor-cem.repository');
const China=require('./cor-cem.china');
const {makePdf}=require('./cor-cem.pdf');
const {fail,id,rev,record,json,hash}=M;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function text(v,max,required=true){if(v==null&&!required)return null;if(typeof v!=='string'||v.trim().length===0||v.length>max||/[\x00-\x1f]/.test(v))fail(400,'CEM_DATO_INVALIDO','Texto inválido.');return v.trim();}
function identity(ctx,write=false){
  if(ctx?.informationAccess?.dominio!=='CORELLIAN')fail(403,'CEM_ACCESO_DENEGADO','Acceso CEM no autorizado.');
  const actor=id(ctx.user?.id_SB),effective=id((ctx.contextUser||ctx.user)?.id_SB);
  if(write&&actor!==effective)fail(403,'CEM_SOLO_LECTURA','No se permite escritura en modo Ver como.');
  return {actor,effective};
}
function filterResults(cfg,results){return Object.fromEntries(Object.entries(results||{}).filter(([k])=>own(M.OUTPUTS,k)&&cfg.rules(k).visible&&cfg.rules(k).use));}
function viewCalculation(cfg,r){return {listo:r.listo,resultados:filterResults(cfg,r.resultados),alertas:r.alertas};}
function visibleInput(cfg,code,value){return cfg.rules(code).visible&&cfg.rules(code).use&&(cfg.elements.get(code)?.tipo!=='CATALOGO'||(cfg.rules(code,value).visible&&cfg.rules(code,value).use));}
function displayRevision(cfg,r,detail=false){
  const inputs=json(r.entrada_json),q=json(r.quote_json);
  const safe={id_cem:r.id_cem,id_cotizacion:r.id_cotizacion,numero_revision:r.numero_revision,numero_revision_base:r.numero_revision_base,nombre_revision:r.nombre_revision,estado:r.estado,origen_captura:r.origen_captura,fecha_calculo:r.fecha_calculo,creado_en:r.creado_en,creado_por:r.creado_por,motivo_revision:r.motivo_revision,hash_snapshot:r.hash_snapshot,
    cotizacion:{id_cotizacion:q.id_cotizacion,nombre_proyecto:q.nombre_proyecto,cliente:q.cliente,asesor:q.asesor},
    entradas:Object.fromEntries(Object.entries(inputs.entradas||{}).filter(([k,v])=>visibleInput(cfg,k,v))),
    partidas:cfg.rules('PARTIDA_APLICA').visible&&cfg.rules('PARTIDA_APLICA').use?(inputs.partidas||[]).map(p=>({fila:p.fila,aplica:p.aplica,...(visibleInput(cfg,'PISOS',p.pisos)?{pisos:p.pisos}:{}),...(visibleInput(cfg,'CAPACIDAD',p.capacidad)?{capacidad:p.capacidad}:{})})):[],
    resultados:filterResults(cfg,json(r.resultados_json))};
  if(r.importacion_json!=null)safe.importacion=China.summary(r.importacion_json,cfg);
  if(detail)safe.desglose=(json(r.desglose_json)||[]).filter(d=>cfg.rules(d.codigo).visible&&cfg.rules(d.codigo).use);
  return safe;
}
function createService({db,repo=R,ventasRepository,visibility}){
  async function tx(fn){
    const c=await db.getConnection();
    try{await c.beginTransaction();const v=await fn(c);await c.commit();return v;}
    catch(e){try{await c.rollback();}catch{}if(e.code==='ER_NO_SUCH_TABLE')fail(503,'CEM_ESQUEMA_PENDIENTE','El esquema CEM no está disponible.');if(e.code==='ER_DUP_ENTRY')fail(409,'CEM_CONFLICTO','El registro ya existe; consulta el estado actual.');throw e;}
    finally{c.release();}
  }
  async function access(c,ctx,quoteId,write=false,lock=false){
    const {actor,effective}=identity(ctx,write),qid=id(quoteId);
    const scope=await visibility.resolveVisibilityScope(c,ctx);
    // Scope must come from the general information guard, not a fallback.
    if(scope.source!=='INFORMATION_ACCESS_GUARD')fail(403,'CEM_ACCESO_DENEGADO','Acceso CEM no autorizado.');
    if(lock&&!await repo.lockQuote(c,qid))fail(404,'CEM_COTIZACION_NO_ENCONTRADA','Cotización no disponible.');
    const row=await ventasRepository.findById(c,qid,{scope});
    if(!row||Number(row.id_asesor)!==effective)fail(404,'CEM_COTIZACION_NO_ENCONTRADA','Cotización no disponible para este asesor.');
    const at=await repo.clock(c),p=await repo.profile(c,effective,at);
    return {actor,effective,qid,row,at,p};
  }
  async function configured(c,a){
    const v=await repo.version(c,a.at);
    if(!v)fail(409,'CEM_CATALOGO_NO_PUBLICADO','No existe una configuración CEM publicada.');
    return M.buildConfig(await repo.config(c,a.p,v,a.at));
  }
  async function snapshot(c,a){return M.quoteSnapshot(a.row,await ventasRepository.listEquipmentRows(c,a.qid));}
  const getRevision=async(c,a,n)=>{const r=await repo.revision(c,a.qid,rev(n));if(!r)fail(404,'CEM_REV_NO_ENCONTRADA','Revisión CEM no disponible.');return r;};
  return {
    bootstrap:(ctx,qid)=>tx(async c=>{
      const a=await access(c,ctx,qid),cfg=await configured(c,a),q=await snapshot(c,a);
      return {cotizacion:q,perfil:{codigo:a.p.codigo,nombre:a.p.nombre},version:cfg.version,...cfg.catalogView()};
    }),
    calculate:async(ctx,qid,body)=>{
      const request=China.readRequest(body);
      return tx(async c=>{
        const a=await access(c,ctx,qid,true),q=await snapshot(c,a);
        const base=request.source===null&&request.payload.numero_revision_base!=null?await getRevision(c,a,request.payload.numero_revision_base):null;
        const source=request.source??China.inherited(base?.importacion_json);
        China.checkQuote(q,source);
        const cfg=await configured(c,a);
        const prepared=China.prepare(cfg,q,request.payload,source,{fromBase:!!base&&!!source,baseInputs:base?json(base.entrada_json)?.entradas:null,basePartidas:base?json(base.entrada_json)?.partidas:null});
        const calc=M.calculate(cfg,q,prepared.payload),origin=China.finish(prepared,calc);
        return {...viewCalculation(cfg,calc),origen_captura:origin.origen,...(origin.meta?{importacion:China.summary(origin.meta,cfg)}:{})};
      });
    },
    history:(ctx,qid,query={})=>tx(async c=>{
      const a=await access(c,ctx,qid);
      const limit=query.limit===undefined?30:id(query.limit);if(limit>100)fail(400,'CEM_LIMITE','Máximo 100 revisiones.');
      const before=query.before===undefined?null:rev(query.before);
      return {revisiones:await repo.list(c,a.qid,before,limit)};
    }),
    detail:(ctx,qid,n,detail=false)=>tx(async c=>{
      const a=await access(c,ctx,qid),cfg=await configured(c,a);
      return displayRevision(cfg,await getRevision(c,a,n),detail);
    }),
    save:async(ctx,qid,body,requireImport=false)=>{
      // Reject an incompatible import before loading CEM data or taking a lock.
      const request=China.readRequest(body,requireImport);
      return tx(async c=>{
        // Lock the parent quote before selecting the next revision number.
        const a=await access(c,ctx,qid,true,true),q=await snapshot(c,a);
        const input=request.payload;
        const max=await repo.maxRevision(c,a.qid),n=max===null?0:Number(max)+1;
        if(n>4294967295)fail(409,'CEM_REV_LIMITE','Límite de revisiones.');
        const base=input.numero_revision_base==null?null:rev(input.numero_revision_base);
        if((n===0&&base!==null)||(n>0&&(base===null||base>=n)))fail(409,'CEM_REV_BASE_REQUERIDA','Selecciona la revisión de origen.');
        const previous=base!==null?await getRevision(c,a,base):null;
        const reason=text(input.motivo_revision,500,n>0);
        const source=request.source??China.inherited(previous?.importacion_json);
        China.checkQuote(q,source);
        const cfg=await configured(c,a);
        const prepared=China.prepare(cfg,q,input,source,{fromBase:!request.source&&!!source,baseInputs:previous?json(previous.entrada_json)?.entradas:null,basePartidas:previous?json(previous.entrada_json)?.partidas:null});
        const calc=M.calculate(cfg,q,prepared.payload),origin=China.finish(prepared,calc);
        const estado=calc.listo?'CALCULADA':'BORRADOR';
        const content={quote:q,equipos:calc.equipos,entrada:calc.datos_entrada,config:calc.configuracion,formulas:calc.formulas,resultados:calc.resultados,desglose:calc.desglose,...(origin.meta?{importacion:origin.meta}:{})};
        const saved={id_cotizacion:a.qid,numero_revision:n,numero_revision_base:base,id_asesor:a.effective,id_perfil:a.p.id_perfil,id_asignacion:a.p.id_asignacion,id_version_corte:cfg.version.id_version,estado,origen_captura:origin.origen,importacion_meta_json:origin.meta?JSON.stringify(origin.meta):null,fecha_calculo:calc.listo?a.at:null,datos_cotizacion_snapshot_json:JSON.stringify(content.quote),equipos_snapshot_json:JSON.stringify(content.equipos),datos_entrada_json:JSON.stringify(content.entrada),configuracion_efectiva_json:JSON.stringify(content.config),formulas_efectivas_json:JSON.stringify(content.formulas),resultados_json:JSON.stringify(content.resultados),desglose_json:JSON.stringify(content.desglose),plantilla_pdf_ref:'CEM_RESUMEN_PRELIMINAR_V1',hash_snapshot:hash(JSON.parse(JSON.stringify(content))),creado_por:a.actor,motivo_revision:reason};
        const cem=await repo.insertRevision(c,saved);
        await repo.audit(c,{version:saved.id_version_corte,actor:a.actor,entity:'cor_cem_cotizaciones',record:cem,action:'NUEVA_REVISION',after:{id_cotizacion:a.qid,numero_revision:n,hash_snapshot:saved.hash_snapshot,origen_captura:origin.origen},reason});
        return {id_cem:cem,numero_revision:n,nombre_revision:n===0?'ORIGINAL':'Rev'+n,estado,origen_captura:origin.origen,...viewCalculation(cfg,calc),...(origin.meta?{importacion:China.summary(origin.meta,cfg)}:{})};
      });
    },
    pdf:(ctx,qid,n)=>tx(async c=>{
      const a=await access(c,ctx,qid,true),cfg=await configured(c,a),r=await getRevision(c,a,n);
      if(r.estado!=='CALCULADA')fail(409,'CEM_PDF_NO_DISPONIBLE','Solo se exportan revisiones calculadas.');
      const view=displayRevision(cfg,r);
      const bytes=makePdf(view);
      await repo.audit(c,{version:r.id_version_corte,actor:a.actor,entity:'cor_cem_cotizaciones',record:r.id_cem,action:'EXPORTACION_PDF',after:{numero_revision:r.numero_revision,plantilla:r.plantilla_pdf_ref}});
      return bytes;
    }),
    batches:ctx=>tx(async c=>{identity(ctx);return {lotes:await repo.batches(c)};}),
    template:(ctx,query={})=>tx(async c=>{
      identity(ctx);if(!own(repo.tables,query.tabla))fail(400,'CEM_PLANTILLA_INVALIDA','Selecciona una tabla.');
      const t=repo.tables[query.tabla],limit=query.limit==null?100:id(query.limit),after=query.after==null?0:rev(query.after);
      if(limit>500)fail(400,'CEM_LIMITE','Máximo 500 registros por página.');
      const pk={PARAM:'id_parametro',TARIFA:'id_tarifa',OPCION:'id_opcion',FORMULA:'id_formula',EXCEPCION:'id_excepcion'}[t.kind];
      const fk=t.kind==='FORMULA'?'id_elemento_resultado':'id_elemento';
      const at=await repo.clock(c);
      const cast=t.kind==='OPCION'||t.kind==='EXCEPCION'?',CAST(r.valor_json AS CHAR) AS valor_json':t.kind==='TARIFA'?',CAST(r.dimensiones_json AS CHAR) AS dimensiones_json':'';
      const rows=await repo.q(c,`SELECT e.codigo AS elemento,e.etiqueta AS etiqueta_elemento,r.*${cast}
        FROM ${t.name} r JOIN cor_cem_elementos e ON e.id_elemento=r.${fk}
        JOIN cor_cem_versiones v ON v.id_version=r.id_version
        WHERE r.activo=1 AND r.vigente_desde<=? AND (r.vigente_hasta IS NULL OR r.vigente_hasta>?)
        AND v.estado='PUBLICADA' AND v.activo=1 AND v.carga_completa=1 AND v.validacion_completa=1
        AND v.vigente_desde<=? AND (v.vigente_hasta IS NULL OR v.vigente_hasta>?)
        AND e.activo=1 AND r.${pk}>? ORDER BY r.${pk} LIMIT ?`,[at,at,at,at,after,limit]);
      const changes=rows.map(r=>{
        const base={tabla:query.tabla,elemento:r.elemento};
        if(t.kind==='FORMULA')return {...base,expresion:r.expresion_dsl};
        if(t.kind==='PARAM')return {...base,clave:r.clave,tipo_valor:r.tipo_valor,valor:r.valor_decimal!=null?Number(r.valor_decimal):r.valor_booleano!=null?Number(r.valor_booleano)===1:r.valor_texto};
        if(t.kind==='TARIFA')return {...base,clave:r.clave_tarifa,concepto:r.concepto,valor:Number(r.importe),moneda:r.moneda,unidad:r.unidad,dimensiones:json(r.dimensiones_json)};
        if(t.kind==='OPCION')return {...base,clave:r.clave,etiqueta:r.etiqueta,valor:json(r.valor_json),orden:r.orden};
        return {...base,id_perfil:r.id_perfil,clave_detalle:r.clave_detalle,puede_ver:r.puede_ver==null?null:Number(r.puede_ver)===1,puede_usar:r.puede_usar==null?null:Number(r.puede_usar)===1,operacion_valor:r.operacion_valor,valor:r.valor_decimal==null?json(r.valor_json):Number(r.valor_decimal),motivo:r.motivo};
      });
      return {cambios:changes,cursor:rows.length===limit?rows.at(-1)[pk]:null};
    }),
    profiles:ctx=>tx(async c=>{identity(ctx);const at=await repo.clock(c);return {perfiles:await repo.q(c,'SELECT id_perfil,codigo,nombre,descripcion FROM cor_cem_perfiles WHERE activo=1 AND vigente_desde<=? AND (vigente_hasta IS NULL OR vigente_hasta>?) ORDER BY nombre LIMIT 500',[at,at])};}),
    stage:(ctx,body)=>tx(async c=>{
      const {actor}=identity(ctx,true);
      if(!record(body)||!Array.isArray(body.cambios)||body.cambios.length<1||body.cambios.length>500)fail(400,'CEM_PLANTILLA_INVALIDA','La plantilla debe contener de 1 a 500 cambios.');
      const code=text(body.codigo,100),description=text(body.descripcion,255),at=await repo.clock(c),current=await repo.version(c,at);
      if(!current)fail(409,'CEM_BASE_PENDIENTE','Publica primero la carga inicial validada.');
      const changes=[];
      for(const item of body.cambios){
        if(!record(item)||!own(repo.tables,item.tabla))fail(400,'CEM_PLANTILLA_INVALIDA','Tabla no admitida.');
        const t=repo.tables[item.tabla],e=await repo.element(c,text(item.elemento,100));
        if(!e)fail(400,'CEM_ELEMENTO_DESCONOCIDO','Elemento no vigente.');
        const row=await normalizeChange(c,repo,t,e,item,at);
        changes.push({t,row});
      }
      const seen=new Set();
      for(const {t,row} of changes){const k=t.name+'\0'+t.key.map(k=>row[k]).join('\0');if(seen.has(k))fail(400,'CEM_PLANTILLA_DUPLICADA','Clave repetida.');seen.add(k);}
      const formulas=changes.filter(x=>x.t.kind==='FORMULA').length;
      const batch=await repo.createBatch(c,{codigo:code,descripcion:description,base:String(current.id_version),formulas},actor);
      for(const {t,row} of changes)await repo.stage(c,t,row,batch,actor);
      await repo.audit(c,{version:batch,actor,entity:'cor_cem_versiones',record:batch,action:'ALTA',after:{codigo:code,cambios:changes.length}});
      return {id_version:batch,estado:'BORRADOR',cambios:changes.length};
    }),
    validate:(ctx,bid,body)=>tx(async c=>{
      const {actor}=identity(ctx,true),b=await repo.batch(c,id(bid),true);
      if(!b||b.estado!=='BORRADOR'||Number(b.carga_completa)!==1)fail(409,'CEM_LOTE_NO_VALIDABLE','El lote no tiene carga completa.');
      if(!record(body)||!Array.isArray(body.casos)||body.casos.length<1||body.casos.length>20)fail(400,'CEM_QA_REQUERIDO','Se requieren casos esperados de QA.');
      const reason=text(body.evidencia,500),at=await repo.clock(c),base=await repo.version(c,at);
      if(b.fuente_archivo==='PLANTILLA_CEM_JSON'&&String(base?.id_version)!==String(b.fuente_ref))fail(409,'CEM_BASE_CAMBIO','Configura un lote sobre la publicación actual.');
      if(b.fuente_archivo!=='PLANTILLA_CEM_JSON'&&base)fail(409,'CEM_BASE_CAMBIO','La carga inicial no puede publicarse sobre un catálogo vigente.');
      const draftData=await repo.config(c,null,b,at,b.id_version);
      const cfg=M.buildConfig(draftData);
      const affected=await repo.q(c,'SELECT DISTINCT id_perfil FROM cor_cem_perfiles_excepciones WHERE id_version=?',[b.id_version]);
      const verified=new Set();
      for(const scenario of body.casos){
        if(!record(scenario)||!record(scenario.cotizacion)||!record(scenario.entrada)||!record(scenario.esperados)||!Array.isArray(scenario.cotizacion.equipos)||scenario.cotizacion.equipos.length>50||!Object.keys(scenario.esperados).length)fail(400,'CEM_QA_INVALIDO','Caso QA inválido.');
        let scenarioCfg=cfg;
        if(scenario.id_perfil!=null){const profileId=id(scenario.id_perfil);scenarioCfg=M.buildConfig(await repo.config(c,{id_perfil:profileId},b,at,b.id_version));verified.add(String(profileId));}
        const result=M.calculate(scenarioCfg,scenario.cotizacion,scenario.entrada);
        const mode=scenario.entrada.entradas?.MODO_COTIZACION;
        const principal=mode==='COMERCIAL'?['COM_TOTAL_USD','COM_TOTAL_MXN']:['RES_TOTAL_USD','RES_TOTAL_MXN'];
        if(!principal.every(k=>own(scenario.esperados,k)))fail(400,'CEM_QA_INVALIDO','Incluye ambos totales del modo.');
        for(const [k,expected] of Object.entries(scenario.esperados)){
          const actual=result.resultados[k]?.valor;
          if(typeof expected!=='number'||!Number.isFinite(expected)||typeof actual!=='number'||!Number.isFinite(actual)||Math.abs(actual-expected)>0.01)fail(409,'CEM_QA_NO_COINCIDE','El caso no coincide con los totales esperados.');
        }
      }
      if(affected.some(p=>!verified.has(String(p.id_perfil))))fail(400,'CEM_QA_PERFIL_REQUERIDO','Cada perfil modificado necesita un caso QA propio.');
      const actualCount=draftData.formulas.filter(f=>String(f.id_version)===String(b.id_version)).length;
      if(actualCount!==Number(b.formulas_importadas)||actualCount!==Number(b.formulas_declaradas))fail(409,'CEM_FORMULAS_INCOMPLETAS','El conteo de fórmulas de la carga no coincide.');
      await repo.validateBatch(c,b.id_version,actor,at);
      await repo.audit(c,{version:b.id_version,actor,entity:'cor_cem_versiones',record:b.id_version,action:'VALIDACION',after:{casos:body.casos.length,hash_qa:hash(body.casos)},reason});
      return {id_version:b.id_version,estado:'VALIDADA'};
    }),
    publish:(ctx,bid,body)=>tx(async c=>{
      const {actor}=identity(ctx,true);
      // Acquire global version lock before reading state or starting publication.
      await repo.q(c,'SELECT id_version FROM cor_cem_versiones ORDER BY id_version FOR UPDATE');
      const b=await repo.batch(c,id(bid),true),reason=text(body?.motivo,500),at=await repo.clock(c);
      if(!b||b.estado!=='VALIDADA'||Number(b.validacion_completa)!==1||Number(b.validado_por)===actor)fail(409,'CEM_PUBLICACION_NO_AUTORIZADA','Requiere validación previa de otra persona.');
      const base=await repo.version(c,at);
      if(b.fuente_archivo==='PLANTILLA_CEM_JSON'?String(base?.id_version)!==String(b.fuente_ref):!!base)fail(409,'CEM_BASE_CAMBIO','La base cambió después de validar.');
      M.buildConfig(await repo.config(c,null,b,at,b.id_version));
      await repo.publish(c,b.id_version,actor,at);
      await repo.audit(c,{version:b.id_version,actor,entity:'cor_cem_versiones',record:b.id_version,action:'PUBLICACION',reason});
      return {id_version:b.id_version,estado:'PUBLICADA'};
    }),
    createProfile:(ctx,body)=>tx(async c=>{
      const {actor}=identity(ctx,true),at=await repo.clock(c),codigo=text(body?.codigo,100),nombre=text(body?.nombre,150),descripcion=text(body?.descripcion,500,false);
      const p=await repo.q(c,'INSERT INTO cor_cem_perfiles (codigo,nombre,descripcion,activo,vigente_desde,creado_por) VALUES (?,?,?,1,?,?)',[codigo,nombre,descripcion,at,actor]);
      await repo.audit(c,{actor,entity:'cor_cem_perfiles',record:p.insertId,action:'ALTA',after:{codigo}});
      return {id_perfil:p.insertId,codigo};
    }),
    assignProfile:(ctx,body)=>tx(async c=>{
      const {actor}=identity(ctx,true),advisor=id(body?.id_asesor),profile=id(body?.id_perfil),reason=text(body?.motivo,500),at=await repo.clock(c);
      if(!(await repo.q(c,'SELECT id_SB FROM usuarios WHERE id_SB=? FOR UPDATE',[advisor])).length)fail(404,'CEM_USUARIO_NO_ENCONTRADO','Usuario no disponible.');
      if(!(await repo.q(c,'SELECT id_perfil FROM cor_cem_perfiles WHERE id_perfil=? AND activo=1 AND vigente_desde<=? AND (vigente_hasta IS NULL OR vigente_hasta>?) FOR UPDATE',[profile,at,at])).length)fail(409,'CEM_PERFIL_NO_VIGENTE','Perfil no vigente.');
      await repo.q(c,'UPDATE cor_cem_asesores_perfiles SET activo=0,vigente_hasta=?,inactivado_en=?,inactivado_por=? WHERE id_asesor=? AND activo=1 AND vigente_hasta IS NULL',[at,at,actor,advisor]);
      const a=await repo.q(c,'INSERT INTO cor_cem_asesores_perfiles (id_asesor,id_perfil,motivo,activo,vigente_desde,creado_por) VALUES (?,?,?,1,?,?)',[advisor,profile,reason,at,actor]);
      await repo.audit(c,{actor,entity:'cor_cem_asesores_perfiles',record:a.insertId,action:'ASIGNACION',after:{id_asesor:advisor,id_perfil:profile},reason});
      return {id_asignacion:a.insertId};
    })
  };
}
async function normalizeChange(c,repo,t,e,x,at){
  const key=x.clave??'GENERAL';text(key,t.kind==='TARIFA'?180:t.kind==='OPCION'?160:100);
  const num=(v)=>{if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e12)fail(400,'CEM_VALOR_INVALIDO','Importe inválido.');return v;};
  const scalar=v=>typeof v==='boolean'||typeof v==='string'&&v.length<=500||typeof v==='number'&&Number.isFinite(v);
  if(t.kind==='FORMULA'){
    if(e.tipo!=='FORMULA'&&e.tipo!=='RESULTADO')fail(400,'CEM_FORMULA_INVALIDA','El elemento no es una fórmula.');
    const expression=text(x.expresion,16000);let ast;try{ast=compile(expression);}catch{fail(400,'CEM_FORMULA_INVALIDA','Expresión no admitida.');}
    return {id_elemento_resultado:e.id_elemento,codigo_formula:e.codigo,expresion_dsl:expression,dependencias_json:JSON.stringify([...new Set([...ast.refs,...ast.lookups,...ast.ranges.map(r=>r.a+':'+r.b)])]),hash_expresion:hash(expression)};
  }
  if(t.kind==='PARAM'){
    const value=x.valor,type=x.tipo_valor;
    if(!['DECIMAL','ENTERO','PORCENTAJE','BOOLEANO','TEXTO','OPCION'].includes(type)||!scalar(value))fail(400,'CEM_VALOR_INVALIDO','Tipo de valor inválido.');
    let d=null,b=null,s=null;
    if(type==='BOOLEANO'){if(typeof value!=='boolean')fail(400,'CEM_VALOR_INVALIDO','Booleano requerido.');b=Number(value);}
    else if(['DECIMAL','ENTERO','PORCENTAJE'].includes(type)){d=num(value);if(type==='ENTERO'&&!Number.isSafeInteger(d)||type==='PORCENTAJE'&&(d<0||d>1))fail(400,'CEM_VALOR_INVALIDO','Número fuera de rango.');}
    else{if(typeof value!=='string')fail(400,'CEM_VALOR_INVALIDO','Texto requerido.');s=value;}
    // Changing element storage class is disallowed; the initial dictionary
    // defines where the value lives.
    const existing=await repo.q(c,`SELECT id_parametro FROM ${t.name} WHERE id_elemento=? AND clave=? AND activo=1`,[e.id_elemento,key]);
    if(!existing.length)fail(400,'CEM_PARAMETRO_DESCONOCIDO','Usa una clave de parámetro vigente.');
    return {id_elemento:e.id_elemento,clave:key,tipo_valor:type,valor_decimal:d,valor_booleano:b,valor_texto:s};
  }
  if(t.kind==='OPCION'){
    if(e.tipo!=='CATALOGO')fail(400,'CEM_OPCION_INVALIDA','Opción inválida.');
    const fixed=e.codigo==='ORIGEN_EQUIPO'?{CHINA:{origen:'CHINA',moneda:'USD'},EUROPEO:{origen:'EUROPEO',moneda:'EUR'}}:e.codigo==='MODO_COTIZACION'?{COMERCIAL:{modo:'COMERCIAL'},RESIDENCIAL:{modo:'RESIDENCIAL'}}:null;
    if(fixed?(!own(fixed,key)||!record(x.valor)||M.hash(fixed[key])!==M.hash(x.valor)):!scalar(x.valor))fail(400,'CEM_OPCION_INVALIDA','Opción inválida.');
    const order=x.orden??0;if(!Number.isInteger(order)||order<0||order>65535)fail(400,'CEM_OPCION_INVALIDA','Orden inválido.');
    return {id_elemento:e.id_elemento,clave:key,etiqueta:text(x.etiqueta,200),valor_json:JSON.stringify(x.valor),orden:order};
  }
  if(t.kind==='TARIFA'){
    if(e.tipo!=='TARIFA'&&e.tipo!=='PARAMETRO')fail(400,'CEM_TARIFA_INVALIDA','Concepto no admite tarifa.');
    if(!record(x.dimensiones)||JSON.stringify(x.dimensiones).length>4000||!['MXN','USD','EUR'].includes(x.moneda))fail(400,'CEM_TARIFA_INVALIDA','Dimensiones o moneda inválidas.');
    return {id_elemento:e.id_elemento,clave_tarifa:key,concepto:text(x.concepto,200),dimensiones_json:JSON.stringify(x.dimensiones),importe:num(x.valor),moneda:x.moneda,unidad:text(x.unidad,60)};
  }
  if(t.kind==='EXCEPCION'){
    const pid=id(x.id_perfil);
    if(!(await repo.q(c,'SELECT id_perfil FROM cor_cem_perfiles WHERE id_perfil=? AND activo=1 AND vigente_desde<=? AND (vigente_hasta IS NULL OR vigente_hasta>?)',[pid,at,at])).length)fail(409,'CEM_PERFIL_NO_VIGENTE','Perfil no vigente.');
    const flag=v=>{if(v==null)return null;if(typeof v!=='boolean')fail(400,'CEM_VALOR_INVALIDO','Se requiere booleano.');return Number(v);};
    const op=x.operacion_valor??'HEREDAR';
    if(!['HEREDAR','SUSTITUIR','SUMAR','MULTIPLICAR'].includes(op))fail(400,'CEM_VALOR_INVALIDO','Operación inválida.');
    let decimal=null,value=null;
    if(op!=='HEREDAR'){
      if(op==='SUMAR'||op==='MULTIPLICAR'||typeof x.valor==='number')decimal=num(x.valor);
      else{if(!scalar(x.valor))fail(400,'CEM_VALOR_INVALIDO','Valor inválido.');value=JSON.stringify(x.valor);}
    }
    const detail=x.clave_detalle==null||x.clave_detalle===''?'':text(x.clave_detalle,180);
    if(op!=='HEREDAR'&&e.tipo==='RESULTADO'||op!=='HEREDAR'&&e.tipo==='FORMULA')fail(400,'CEM_VALOR_INVALIDO','No se sustituyen resultados ni fórmulas por perfil.');
    if(op!=='HEREDAR'&&['ORIGEN_EQUIPO','MODO_COTIZACION'].includes(e.codigo))fail(400,'CEM_VALOR_INVALIDO','Origen y modo solo admiten restricciones.');
    return {id_perfil:pid,id_elemento:e.id_elemento,clave_detalle:detail,puede_ver:flag(x.puede_ver),puede_usar:flag(x.puede_usar),operacion_valor:op,valor_decimal:decimal,valor_json:value,motivo:text(x.motivo,500)};
  }
  fail(400,'CEM_PLANTILLA_INVALIDA','Tipo de cambio no admitido.');
}
let singleton;
function production(){return singleton??=createService({db:require('../../config/db'),ventasRepository:require('../ventas-cotizaciones/ventas-cotizaciones.repository'),visibility:require('../ventas/ventas-visibility.service')});}
module.exports={createService,production,identity,displayRevision};
