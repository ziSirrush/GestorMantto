'use strict';

// The browser reads the supplier document. This module only validates a small,
// structured JSON contract; no file, base64, URL, OCR or document parser.
const {fail,record,json,FIELD_MAP,rev}=require('./cor-cem.model');
const CONTRACT='CHINA_V1';
const FORMATS=Object.freeze(['DOCX','PDF','XLSX']);
const MAX_FILE_BYTES=20*1024*1024;
const MAX_REQUEST_BYTES=32*1024;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const invalid=()=>fail(400,'CEM_CHINA_FORMATO_INVALIDO','La cotización China no cumple la estructura requerida.');
function shape(x,required,optional=[]){
  if(!record(x)||required.some(k=>!own(x,k))||Object.keys(x).some(k=>!required.includes(k)&&!optional.includes(k)))invalid();
  return x;
}
function str(x,max=150){
  if(typeof x!=='string'||!x.trim()||x.length>max||/[\u0000-\u001f\u007f]/u.test(x))invalid();
  return x.trim().normalize('NFC');
}
function normalized(x){return String(x??'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toUpperCase();}
function integer(x,min,max){if(!Number.isSafeInteger(x)||x<min||x>max)invalid();return x;}
function decimal(x,min,max){if(typeof x!=='number'||!Number.isFinite(x)||x<min||x>max)invalid();return x;}
function cents(x,min=0){decimal(x,min,1e12);const c=Math.round(x*100);if(!Number.isSafeInteger(c)||Math.abs(x*100-c)>0.0005)invalid();return c;}
function date(x){
  if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))invalid();
  const d=new Date(x+'T00:00:00.000Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==x)invalid();return x;
}
const specKeys=['capacidad_kg','velocidad_m_s','pisos','paradas','puertas'];
function spec(x){
  shape(x,specKeys);
  return {capacidad_kg:integer(x.capacidad_kg,1,100000),velocidad_m_s:decimal(x.velocidad_m_s,0.01,100),pisos:integer(x.pisos,1,1000),paradas:integer(x.paradas,1,1000),puertas:integer(x.puertas,1,1000)};
}
const containerKeys=['gp20','gp40','hq40'];
function containers(x){
  shape(x,containerKeys);
  return Object.fromEntries(containerKeys.map(k=>[k,integer(x[k],0,100000)]));
}
function same(a,b){return normalized(a)===normalized(b);}
function parseImport(x){
  shape(x,['version_plantilla','formato','sha256_archivo','tamano_archivo_bytes','confirmado','cotizacion','precio','embarque','equipo'],['motivo_ajustes']);
  if(x.version_plantilla!==CONTRACT||!FORMATS.includes(x.formato)||x.confirmado!==true||typeof x.sha256_archivo!=='string'||!/^[a-fA-F0-9]{64}$/.test(x.sha256_archivo))invalid();
  const tamano=integer(x.tamano_archivo_bytes,1,MAX_FILE_BYTES);
  const h=shape(x.cotizacion,['numero','fecha','pais']);
  const cotizacion={numero:str(h.numero,100),fecha:date(h.fecha),pais:str(h.pais,100)};
  const p=shape(x.precio,['referencia_equipo','tipo','especificacion','cantidad','moneda','precio_unitario','total_linea','cantidad_total','total_cotizacion']);
  if(p.moneda!=='USD')fail(400,'CEM_CHINA_MONEDA_NO_ADMITIDA','El modelo China V1 requiere precios en USD.');
  const precio={referencia_equipo:str(p.referencia_equipo,60),tipo:str(p.tipo,80),especificacion:spec(p.especificacion),cantidad:integer(p.cantidad,1,10000),moneda:p.moneda,
    precio_unitario:cents(p.precio_unitario,0.01)/100,total_linea:cents(p.total_linea,0.01)/100,cantidad_total:integer(p.cantidad_total,1,10000),total_cotizacion:cents(p.total_cotizacion,0.01)/100};
  if(precio.cantidad!==precio.cantidad_total||cents(precio.precio_unitario)*precio.cantidad!==cents(precio.total_linea)||cents(precio.total_linea)!==cents(precio.total_cotizacion))fail(400,'CEM_CHINA_TOTALES_INCONSISTENTES','Los precios, cantidades o totales de la cotización no coinciden.');
  const b=shape(x.embarque,['incoterm','puerto_embarque','referencia_equipo','cantidad','contenedores','cantidad_total','contenedores_totales']);
  if(!['EXW','CIF','FOB'].includes(b.incoterm))fail(400,'CEM_CHINA_INCOTERM_NO_ADMITIDO','Incoterm no admitido por el modelo CEM V1.');
  const embarque={incoterm:b.incoterm,puerto_embarque:str(b.puerto_embarque,120),referencia_equipo:str(b.referencia_equipo,60),cantidad:integer(b.cantidad,1,10000),contenedores:containers(b.contenedores),cantidad_total:integer(b.cantidad_total,1,10000),contenedores_totales:containers(b.contenedores_totales)};
  const e=shape(x.equipo,['referencia','numero_cotizacion','pais','proyecto','ciudad_instalacion','tipo','modelo','cantidad','especificacion']);
  const equipo={referencia:str(e.referencia,60),numero_cotizacion:str(e.numero_cotizacion,100),pais:str(e.pais,100),proyecto:str(e.proyecto,200),ciudad_instalacion:str(e.ciudad_instalacion,120),tipo:str(e.tipo,80),modelo:str(e.modelo,120),cantidad:integer(e.cantidad,1,10000),especificacion:spec(e.especificacion)};
  if(!same(cotizacion.numero,equipo.numero_cotizacion)||!same(cotizacion.pais,equipo.pais)||!same(precio.referencia_equipo,equipo.referencia)||!same(embarque.referencia_equipo,equipo.referencia)||!same(precio.tipo,equipo.tipo)||precio.cantidad!==equipo.cantidad||embarque.cantidad!==equipo.cantidad||embarque.cantidad_total!==equipo.cantidad||containerKeys.some(k=>embarque.contenedores[k]!==embarque.contenedores_totales[k])||specKeys.some(k=>precio.especificacion[k]!==equipo.especificacion[k]))fail(400,'CEM_CHINA_SECCIONES_INCONSISTENTES','Las tablas de precio, embarque y ficha técnica no corresponden al mismo equipo.');
  return {version_plantilla:CONTRACT,formato:x.formato,sha256_archivo:x.sha256_archivo.toLowerCase(),tamano_archivo_bytes:tamano,confirmado:true,cotizacion,precio,embarque,equipo,...(own(x,'motivo_ajustes')?{motivo_ajustes:str(x.motivo_ajustes,500)}:{})};
}
function readRequest(body,requireImport=false){
  if(!record(body))fail(400,'CEM_ENTRADA_INVALIDA','Solicitud inválida.');
  if(Buffer.byteLength(JSON.stringify(body),'utf8')>MAX_REQUEST_BYTES)fail(413,'CEM_CHINA_CARGA_EXCESIVA','Envía solo los datos normalizados, no el documento.');
  if(!own(body,'importacion')){
    if(requireImport)fail(400,'CEM_CHINA_REQUERIDA','Se requieren datos estructurados de la cotización China.');
    if(Object.keys(body).some(k=>!['entradas','partidas','numero_revision_base','motivo_revision','confirmar'].includes(k)))fail(400,'CEM_ENTRADA_INVALIDA','Campo no permitido.');
    return {payload:body,source:null};
  }
  shape(body,['entradas','importacion'],['partidas','numero_revision_base','motivo_revision','confirmar']);
  if(!record(body.entradas)||Object.keys(body.entradas).length>80)invalid();
  for(const [key,v] of Object.entries(body.entradas)){
    if(!own(FIELD_MAP,key)&&!['ORIGEN_EQUIPO','MODO_COTIZACION'].includes(key))invalid();
    if(v!==null&&!(typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=200&&!/[\u0000-\u001f]/u.test(v)))invalid();
  }
  if(body.partidas!=null){
    if(!Array.isArray(body.partidas)||body.partidas.length>5)invalid();
    for(const p of body.partidas){
      shape(p,['fila','aplica'],['pisos','capacidad']);
      integer(p.fila,9,13);
      if(typeof p.aplica!=='boolean')invalid();
      if(p.pisos!=null)integer(p.pisos,0,1000);
      if(p.capacidad!=null&&p.capacidad!=='')str(p.capacidad,200);
    }
  }
  if(body.numero_revision_base!=null)rev(body.numero_revision_base);
  if(body.motivo_revision!=null)str(body.motivo_revision,500);
  if(own(body,'confirmar')&&typeof body.confirmar!=='boolean')invalid();
  const {importacion,...payload}=body;
  return {payload,source:parseImport(importacion)};
}
function inherited(raw){
  if(raw==null)return null;
  const meta=json(raw);
  if(!meta||meta.version_plantilla!==CONTRACT||!meta.datos_origen)fail(409,'CEM_CHINA_HISTORICO_INVALIDO','No se puede recuperar la importación de la revisión de origen.');
  const {motivo_ajustes,...source}=meta.datos_origen;
  return parseImport(source);
}
// Only catalog keys visible/usable under the current profile can be proposed.
// No query to Aiven is made here; cfg is the configuration already used by CEM.
function catalogKey(cfg,code,value){
  const matches=[];
  for(const opt of cfg.options.values()){
    if(opt.codigo===code&&same(opt.clave,value)){
      const r=cfg.rules(code,opt.clave);if(r.visible&&r.use)matches.push(opt.clave);
    }
  }
  return matches.length===1?matches[0]:null;
}
function checkQuote(quote,source){
  if(!source)return;
  const qty=quote.equipos.length?quote.equipos.reduce((sum,e)=>sum+Number(e.cantidad),0):Number(quote.numero_equipos);
  if(!Number.isSafeInteger(qty)||qty!==source.equipo.cantidad)fail(409,'CEM_CHINA_CANTIDAD_DIFERENTE','La cantidad de China no coincide con los equipos de la cotización NOW. Corrige la cotización antes de importar.');
  if(['MRL','MR'].includes(normalized(source.equipo.tipo))&&quote.equipos.some(e=>!same(e.tipo_equipo,'Elevador')))fail(409,'CEM_CHINA_TIPO_DIFERENTE','El equipo del documento China no coincide con el equipo registrado en NOW.');
}
function prepare(cfg,quote,payload,source,{fromBase=false,baseInputs=null,basePartidas=null}={}){
  if(!source)return {payload,source:null};
  checkQuote(quote,source);
  const data={...payload.entradas},rawType=normalized(source.equipo.tipo);
  const room=rawType==='MRL'?'Sin cuarto de maquinas':rawType==='MR'?'Con cuarto de maquinas':null;
  const original={ORIGEN_EQUIPO:'CHINA',COSTO_UNITARIO_EQUIPO:source.precio.precio_unitario,CONTENEDORES_20:source.embarque.contenedores.gp20,CONTENEDORES_40:source.embarque.contenedores.gp40,CONTENEDORES_40HQ:source.embarque.contenedores.hq40,INCOTERM_MARITIMO:{EXW:'1 EX WORKS',CIF:'2 CIF',FOB:'3 FOB'}[source.embarque.incoterm],CIUDAD_INSTALACION:source.equipo.ciudad_instalacion};
  if(room){original.TIPO_EQUIPO='elevador';original.CUARTO_MAQUINAS=room;}
  const mapped={},adjustments=[],unapplied=[];
  if(own(data,'ORIGEN_EQUIPO')&&data.ORIGEN_EQUIPO!=='CHINA')fail(400,'CEM_CHINA_ORIGEN_INVALIDO','La importación China no admite cambiar el origen a europeo.');
  if(room&&own(data,'TIPO_EQUIPO')&&!same(data.TIPO_EQUIPO,'elevador'))fail(409,'CEM_CHINA_TIPO_DIFERENTE','El tipo de equipo de la cotización China no coincide con el seleccionado.');
  for(const [code,value] of Object.entries(original)){
    const policy=cfg.rules(code),el=cfg.elements.get(code);
    if(!el||!policy.visible||!policy.use||(el.tipo!=='CATALOGO'&&policy.over&&policy.over.operacion_valor!=='HEREDAR')){
      unapplied.push({campo:code,motivo:'NO_EDITABLE_PERFIL'});continue;
    }
    // Preserve an already edited field from the base revision when the
    // editor did not send a replacement. Never reuse a field denied now.
    if(fromBase&&record(baseInputs)&&own(baseInputs,code)&&!own(data,code))data[code]=baseInputs[code];
    const expected=el.tipo==='CATALOGO'?catalogKey(cfg,code,value):value;
    if(expected===null){
      // A supplier label need not exist in NOW: the advisor selects an available
      // option explicitly; no arbitrary fallback or unapproved catalog insert.
      if(!own(data,code)||data[code]===null||data[code]==='')fail(400,'CEM_CHINA_MAPEO_REQUERIDO','Confirma una opción vigente para '+code+'.');
      adjustments.push({campo:code,motivo:'MAPEO_MANUAL',valor_origen:value});
      continue;
    }
    mapped[code]=expected;
    if(!own(data,code))data[code]=expected;
    else if(data[code]===null||data[code]==='')fail(400,'CEM_CHINA_CAMPO_NO_CONFIRMADO','Confirma el campo '+code+'.');
    else if(data[code]!==expected)adjustments.push({campo:code,motivo:'AJUSTE_MANUAL',valor_origen:value});
  }
  if(!room){
    if(fromBase&&record(baseInputs)&&own(baseInputs,'TIPO_EQUIPO')&&!own(data,'TIPO_EQUIPO'))data.TIPO_EQUIPO=baseInputs.TIPO_EQUIPO;
    if(!own(data,'TIPO_EQUIPO')||!data.TIPO_EQUIPO)fail(400,'CEM_CHINA_MAPEO_REQUERIDO','Confirma el tipo de equipo según el catálogo NOW.');
    adjustments.push({campo:'TIPO_EQUIPO',motivo:'MAPEO_MANUAL',valor_origen:source.equipo.tipo});
  }
  if(data.ORIGEN_EQUIPO!=='CHINA'||(room&&!same(data.TIPO_EQUIPO,'elevador')))fail(400,'CEM_CHINA_MAPEO_REQUERIDO','El perfil no dispone del origen o tipo requeridos por la cotización.');
  if(room&&!same(cfg.getOption('TIPO_EQUIPO',data.TIPO_EQUIPO).value,'elevador'))fail(409,'CEM_CHINA_TIPO_DIFERENTE','La configuración vigente no corresponde al equipo China.');
  // A single imported lift requires the advisor to choose its installation
  // line and capacity category. The exact number of floors comes from China.
  // Never guess a B9:B13 line or pick between overlapping load ranges.
  let partidas=payload.partidas;
  const partFields=['PARTIDA_APLICA','PISOS','CAPACIDAD'],extraFields=[],confirmedMappings=[];
  if(room&&partFields.every(code=>cfg.rules(code).visible&&cfg.rules(code).use)){
    if(partidas==null&&fromBase&&Array.isArray(basePartidas))partidas=basePartidas;
    const selected=Array.isArray(partidas)?partidas.filter(p=>record(p)&&p.aplica===true):[];
    if(selected.length!==1||!Number.isInteger(selected[0].fila)||selected[0].fila<10||selected[0].fila>13||!selected[0].capacidad||partidas.some(p=>p!==selected[0]&&record(p)&&(p.pisos!=null||p.capacidad)))fail(400,'CEM_CHINA_PARTIDA_REQUERIDA','Selecciona una partida de China y confirma el rango de capacidad del equipo.');
    const selectedPart={...selected[0]},sourceSpec=source.equipo.especificacion;
    if(selectedPart.pisos==null)selectedPart.pisos=sourceSpec.pisos;
    if(selectedPart.pisos!==sourceSpec.pisos)adjustments.push({campo:'PISOS',motivo:'AJUSTE_MANUAL',valor_origen:sourceSpec.pisos,valor_final:selectedPart.pisos});
    else extraFields.push('PISOS');
    const option=cfg.getOption('CAPACIDAD',selectedPart.capacidad);
    const label=normalized(option.value);
    const range=label.match(/^(\d+)\s*-\s*(\d+)$/),lower=label.match(/^(\d+)\s+Y MAYORES$/);
    const inRange=range?sourceSpec.capacidad_kg>=Number(range[1])&&sourceSpec.capacidad_kg<=Number(range[2]):lower?sourceSpec.capacidad_kg>=Number(lower[1]):null;
    if(inRange!==true)adjustments.push({campo:'CAPACIDAD',motivo:inRange===false?'AJUSTE_MANUAL':'MAPEO_MANUAL',valor_origen:sourceSpec.capacidad_kg,valor_final:selectedPart.capacidad});
    confirmedMappings.push({campo:'CAPACIDAD',valor_origen:sourceSpec.capacidad_kg,clave_cem:selectedPart.capacidad});
    partidas=partidas.map(p=>p===selected[0]?selectedPart:p);
  }else if(room){
    for(const code of partFields)if(!cfg.rules(code).visible||!cfg.rules(code).use)unapplied.push({campo:code,motivo:'NO_EDITABLE_PERFIL'});
  }
  if(quote.nombre_proyecto&&!same(quote.nombre_proyecto,source.equipo.proyecto))adjustments.push({campo:'PROYECTO',motivo:'DIFERENCIA_NOW'});
  if(quote.ciudad&&!same(quote.ciudad,source.equipo.ciudad_instalacion))adjustments.push({campo:'CIUDAD_COTIZACION',motivo:'DIFERENCIA_NOW'});
  // A later revision can reuse its confirmed source; its revision reason
  // applies to new differences. A newly imported file needs an explicit reason.
  const reason=source.motivo_ajustes??(fromBase&&typeof payload.motivo_revision==='string'?payload.motivo_revision.trim():null);
  if(adjustments.length&&!reason)fail(409,'CEM_CHINA_DIFERENCIAS_PENDIENTES','Confirma las diferencias entre China y NOW/CEM e indica su motivo.');
  return {payload:{...payload,entradas:data,...(partidas===undefined?{}:{partidas})},source,mapped,adjustments,unapplied,reason,fromBase,extraFields,confirmedMappings};
}
function finish(prepared,calc){
  if(!prepared.source)return {origen:'MANUAL',meta:null};
  const {source,mapped,adjustments,unapplied,reason,fromBase,extraFields,confirmedMappings}=prepared;
  const effective=calc.datos_entrada.entradas;
  const fields=Object.entries(mapped).filter(([key,value])=>own(effective,key)&&effective[key]===value).map(([key])=>key);
  const changes=adjustments.map(x=>({...x,...(own(effective,x.campo)?{valor_final:effective[x.campo]}:{})}));
  const origin=changes.length||unapplied.length?'MIXTO':'PLANTILLA_CHINA';
  // Never issue a calculated CEM/PDF if a supplier field couldn't be applied.
  // The draft and source are preserved; the advisor must resolve the profile
  // or catalog with an authorized operator. Do not disclose restricted values.
  if(unapplied.length){calc.listo=false;calc.alertas.push({codigo:'IMPORTACION_CHINA',error:'CEM_CHINA_CAMPOS_NO_APLICADOS'});}
  return {origen:origin,meta:{version_plantilla:CONTRACT,formato:source.formato,sha256_declarado:source.sha256_archivo,tamano_archivo_bytes:source.tamano_archivo_bytes,verificacion_archivo:'DECLARADA_CLIENTE',datos_origen:source,campos_importados:[...fields,...extraFields],mapeos_confirmados:confirmedMappings,ajustes:changes,no_aplicados:unapplied,motivo_ajustes:reason??null,heredada_revision_base:fromBase}};
}
function summary(raw,cfg){
  if(raw==null)return null;
  const m=json(raw);
  if(!m||m.version_plantilla!==CONTRACT||!m.datos_origen?.cotizacion)return null;
  // Never expose supplier prices, quantities, technical specs or original
  // payload from a historical revision without the current profile's rules.
  // Only document reference and the permitted CEM field codes are public here.
  const fields=Array.isArray(m.campos_importados)?m.campos_importados.filter(c=>typeof c==='string'&&cfg.rules(c).visible&&cfg.rules(c).use):[];
  return {version_plantilla:CONTRACT,formato:m.formato,numero_cotizacion:m.datos_origen.cotizacion.numero,fecha:m.datos_origen.cotizacion.fecha,campos_importados:fields,heredada_revision_base:m.heredada_revision_base===true};
}
module.exports={CONTRACT,FORMATS,MAX_FILE_BYTES,MAX_REQUEST_BYTES,parseImport,readRequest,inherited,checkQuote,prepare,finish,summary};
