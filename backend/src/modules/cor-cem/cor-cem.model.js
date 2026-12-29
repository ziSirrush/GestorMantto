'use strict';
const crypto=require('node:crypto');
const {compile,makeEngine,validateGraph,CELL,CODE}=require('./cor-cem.engine');
function error(status,code,message){const e=new Error(message);e.statusCode=status;e.code=code;return e;}
const fail=(status,code,message)=>{throw error(status,code,message);};
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const json=(x)=>{if(x===null||x===undefined)return null;if(typeof x==='string'){try{return JSON.parse(x);}catch{fail(409,'CEM_CONFIG_INVALIDA','JSON de configuración inválido.');}}return x;};
const hash=x=>crypto.createHash('sha256').update(typeof x==='string'?x:canonical(x)).digest('hex');
function canonical(x){if(x instanceof Date)return JSON.stringify(x.toISOString());if(x===null||typeof x!=='object')return JSON.stringify(x);if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';}
function id(x){const n=Number(x);if(!Number.isSafeInteger(n)||n<=0)fail(400,'CEM_ID_INVALIDO','Identificador inválido.');return n;}
function rev(x){const n=Number(x);if(x===null||x===undefined||x===''||!Number.isSafeInteger(n)||n<0||n>4294967295)fail(400,'CEM_REV_INVALIDA','Revisión inválida.');return n;}
const FIELD_MAP=Object.freeze({
  PROYECTO:'PROY', NOMENCLATURA:'NOMEN', FECHA_COTIZACION:'I3', VENDEDOR:'H5',
  TIPO_EQUIPO:'C8', CUARTO_MAQUINAS:'C14', CIUDAD_INSTALACION:'C16', CIUDAD_AJUSTE:'C17', ZONA_INSTALACION:'C18',
  LUGAR_EMBARQUE:'E15', DESTINO:'H15', INCOTERM_MARITIMO:'C23', PUERTO_ENTRADA:'E24', PUERTO_ORIGEN:'H14', ESTADO_INSTALACION:'H12',
  CAPACIDAD_RESIDENCIAL_1:'E89', CAPACIDAD_RESIDENCIAL_2:'E90',
  COSTO_UNITARIO_EQUIPO:'E19', EXTRAS_BLT_UNITARIO:'E20', EXTRAS_OTROS_UNITARIO:'E21', NUMERO_EQUIPOS:'E22',
  CONTENEDORES_20:'E25', CONTENEDORES_40:'E26', CONTENEDORES_40HQ:'E27', MESES_MANTTO_GRATIS:'E28',
  METROS_ESCALERA:'I10', METROS_RAMPA:'I11', CONSIDERACIONES_MXN:'I16',
  UTILIDAD_COMERCIAL:'E47', UTILIDAD_RESIDENCIAL:'E92',
  IVA:'I8', INDIRECTOS_COMERCIAL:'E41', INDIRECTOS_RESIDENCIAL:'E84',
  FIN_WALMART_COMERCIAL:'E42', FIN_WALMART_RESIDENCIAL:'E85', VARIOS:'E43',
  CHK_WALMART:'M6', CHK_SATIC_USD:'M7', CHK_FIANZA_USD:'M8',
  CHK_TRANSPORTE_TECNICOS:'M9', CHK_VIATICOS_TECNICOS:'M10', CHK_TRANSPORTE_HERRAMIENTA:'M11',
  CHK_TRANSPORTE_SUPERVISOR:'M12', CHK_VIATICOS_SUPERVISOR:'M13', CHK_SATIC_MXN:'M14', CHK_FIANZA_MXN:'M15',
  CHK_ESPEJO:'M16', CHK_TRANSPORTE_AJUSTADOR:'M17', CHK_VIATICOS_AJUSTADOR:'M18'
});
const OUTPUTS=Object.freeze({
  COM_TOTAL_USD:'E95', COM_TOTAL_MXN:'E96', COM_SATIC_USD:'E98', COM_FIANZA_USD:'E99',
  COM_SATIC_MXN:'E100', COM_FIANZA_MXN:'E101', RES_TOTAL_USD:'I95', RES_TOTAL_MXN:'I96',
  RES_SATIC_USD:'I98', RES_FIANZA_USD:'I99', RES_SATIC_MXN:'I100', RES_FIANZA_MXN:'I101',
  COM_COMISION_TOTAL_DIVISA:'E104', COM_COMISION_TOTAL_MXN:'E105',
  RES_COMISION_TOTAL_DIVISA:'I104', RES_COMISION_TOTAL_MXN:'I105'
});
const ROWS=Object.freeze([...Array.from({length:16},(_,i)=>i+32),...Array.from({length:43},(_,i)=>i+50)]);
const LINKED=new Set(['PROYECTO','FECHA_COTIZACION','VENDEDOR','NUMERO_EQUIPOS']);
const ADMIN=new Set(['IVA','INDIRECTOS_COMERCIAL','INDIRECTOS_RESIDENCIAL','FIN_WALMART_COMERCIAL','FIN_WALMART_RESIDENCIAL','VARIOS']);
const RAW=/^CELDA_([A-Z]{1,3}[1-9][0-9]{0,5})$/;
function keyFor(code){return RAW.exec(code)?.[1]||FIELD_MAP[code]||OUTPUTS[code]||code;}
function unique(m,k,val){if(m.has(k))fail(409,'CEM_CONFIG_AMBIGUA','Hay vigencias simultáneas para una clave.');m.set(k,val);}
function finite(x){return typeof x==='number'&&Number.isFinite(x);}
function readParameter(row){if(row.tipo_valor==='BOOLEANO')return Number(row.valor_booleano)===1;if(['DECIMAL','ENTERO','PORCENTAJE'].includes(row.tipo_valor)){const value=Number(row.valor_decimal);if(!finite(value))fail(409,'CEM_CONFIG_INVALIDA','Parámetro numérico inválido.');return value;}return row.valor_texto;}
function exceptionValue(base,row){
  if(!row||row.operacion_valor==='HEREDAR')return base;
  if(row.operacion_valor==='SUSTITUIR'){
    const v=row.valor_decimal!==null&&row.valor_decimal!==undefined?Number(row.valor_decimal):json(row.valor_json);
    if((typeof v==='number'&&!finite(v))||!['number','string','boolean'].includes(typeof v)&&v!==null)fail(409,'CEM_CONFIG_INVALIDA','Excepción de valor inválida.');
    return v;
  }
  const n=Number(row.valor_decimal);if(!finite(base)||!finite(n))fail(409,'CEM_CONFIG_INVALIDA','Excepción requiere importe numérico.');
  const v=row.operacion_valor==='SUMAR'?base+n:row.operacion_valor==='MULTIPLICAR'?base*n:NaN;
  if(!finite(v))fail(409,'CEM_CONFIG_INVALIDA','Excepción de valor inválida.');return v;
}
function buildConfig(data){
  const elements=new Map(),byId=new Map(),options=new Map(),values=new Map(),formulas=new Map(),formulaMeta=new Map(),exceptions=new Map(),aliases=new Map([...Object.entries(FIELD_MAP),...Object.entries(OUTPUTS)]);
  for(const e of data.elements){if(!CODE.test(e.codigo))fail(409,'CEM_CONFIG_INVALIDA','Código de elemento inválido.');unique(elements,e.codigo,e);unique(byId,String(e.id_elemento),e);if(RAW.test(e.codigo))aliases.set(e.codigo,keyFor(e.codigo));}
  const elementFor=row=>{const e=byId.get(String(row.id_elemento));if(!e)fail(409,'CEM_CONFIG_INVALIDA','Elemento de configuración no vigente.');return e;};
  for(const x of data.exceptions){const e=elementFor(x);unique(exceptions,e.codigo+'\0'+(x.clave_detalle||''),x);}
  function rules(code,key=''){
    const e=elements.get(code);if(!e)return {visible:false,use:false,over:null,ids:[]};
    const general=exceptions.get(code+'\0'),specific=key===''?null:exceptions.get(code+'\0'+key);
    const denied=(r,p)=>r&&r[p]!==null&&r[p]!==undefined&&Number(r[p])===0;
    return {visible:e.visibilidad_base==='ASESOR'&&!denied(general,'puede_ver')&&!denied(specific,'puede_ver'),
      use:!denied(general,'puede_usar')&&!denied(specific,'puede_usar'),
      over:specific&&specific.operacion_valor!=='HEREDAR'?specific:general,
      ids:[general,specific].filter(Boolean).map(r=>String(r.id_excepcion))};
  }
  for(const x of data.options){const e=elementFor(x);unique(options,e.codigo+'\0'+x.clave,{...x,codigo:e.codigo});}
  const constants=new Map(),valueMeta=new Map(),denied=new Set();
  for(const x of data.values){
    const e=elementFor(x),k=x.clave??x.clave_tarifa,policy=rules(e.codigo,k);
    const base=x.source_kind==='TARIFA'?Number(x.importe):readParameter(x);
    const effective=exceptionValue(base,policy.over);
    const row={...x,codigo:e.codigo,clave:k,effective,policy};
    unique(values,e.codigo+'\0'+k,row);
    if(k==='GENERAL'&&(RAW.test(e.codigo)||ADMIN.has(e.codigo))){
      const cell=keyFor(e.codigo);
      if(policy.use)unique(constants,cell,effective);else denied.add(cell);
      valueMeta.set(cell,row);
    }
  }
  if(data.formulas.length===0||data.formulas.length>10000||data.values.length>45000)fail(409,'CEM_CONFIG_INCOMPLETA','El modelo CEM no está completo.');
  for(const x of data.formulas){
    const e=byId.get(String(x.id_elemento_resultado));if(!e)fail(409,'CEM_CONFIG_INVALIDA','Resultado de fórmula no vigente.');
    const key=keyFor(e.codigo);
    if(x.hash_expresion!==hash(x.expresion_dsl))fail(409,'CEM_CONFIG_INVALIDA','Hash de fórmula inválido.');
    let ast;try{ast=compile(x.expresion_dsl);}catch{fail(409,'CEM_CONFIG_INVALIDA','Fórmula publicada inválida.');}
    const declared=json(x.dependencias_json);
    if(!Array.isArray(declared)||ast.refs.some(r=>!declared.includes(r))||ast.lookups.some(r=>!declared.includes(r))||ast.ranges.some(r=>!declared.includes(r.a+':'+r.b)))fail(409,'CEM_CONFIG_INVALIDA','Dependencias de fórmula inconsistentes.');
    unique(formulas,key,ast);formulaMeta.set(key,x);if(!rules(e.codigo).use)denied.add(key);
  }
  for(const [code,cell] of Object.entries(OUTPUTS))if(elements.has(code)&&!formulas.has(cell))fail(409,'CEM_CONFIG_INCOMPLETA','Presupuesto sin fórmula vigente.');
  if(!elements.has('TIPO_EQUIPO')||!elements.has('MODO_COTIZACION')||!elements.has('ORIGEN_EQUIPO')||Object.keys(OUTPUTS).some(c=>!elements.has(c)))fail(409,'CEM_CONFIG_INCOMPLETA','Diccionario CEM incompleto.');
  try{validateGraph(formulas,aliases,new Set([...constants.keys(),...aliases.values(),...elements.keys()]));}catch{fail(409,'CEM_CONFIG_INVALIDA','Grafo de fórmulas inválido.');}
  function getOption(code,key){
    const x=options.get(code+'\0'+key),p=rules(code,key);
    if(!x||!p.visible||!p.use)fail(400,'CEM_OPCION_NO_PERMITIDA','Opción no disponible: '+code);
    return {row:x,value:exceptionValue(json(x.valor_json),p.over),ids:p.ids};
  }
  function catalogView(){
    const fields=[],catalogs=Object.create(null);
    for(const e of elements.values()){
      const p=rules(e.codigo);if(!p.visible||!p.use||!['CAPTURA','CATALOGO','CONDICION'].includes(e.tipo))continue;
      fields.push({codigo:e.codigo,seccion:e.seccion,etiqueta:e.etiqueta,tipo:e.tipo,tipo_valor:e.tipo_valor,unidad:e.unidad,orden:e.orden,solo_lectura:LINKED.has(e.codigo)||e.codigo==='MARCA_MODELO'||(p.over&&p.over.operacion_valor!=='HEREDAR'&&e.tipo!=='CATALOGO')===true});
    }
    for(const x of options.values()){
      const p=rules(x.codigo,x.clave);if(!p.visible||!p.use)continue;
      (catalogs[x.codigo]??=[]).push({clave:x.clave,etiqueta:x.etiqueta,orden:x.orden});
    }
    fields.sort((a,b)=>a.seccion.localeCompare(b.seccion)||a.orden-b.orden);
    for(const list of Object.values(catalogs))list.sort((a,b)=>a.orden-b.orden||a.clave.localeCompare(b.clave));
    return {fields,catalogs};
  }
  return {elements,options,values,constants,denied,formulas,formulaMeta,valueMeta,aliases,rules,getOption,catalogView,profile:data.profile,version:data.version};
}
function quoteSnapshot(q,equipos){
  const out={};for(const k of ['id_cotizacion','nombre_proyecto','id_cliente','cliente','id_contacto','contacto','ciudad','estado','zona','tipo_proyecto','id_asesor','asesor','fecha_cotizacion','numero_equipos','tipo_equipos'])out[k]=q[k]??null;
  out.equipos=equipos.map(x=>({id_cotizacion_equipo:x.id_cotizacion_equipo,tipo_equipo:x.tipo_equipo,cantidad:Number(x.cantidad),orden:Number(x.orden)}));
  return out;
}
function validateValue(e,value){
  if(value===null||value==='')return null;
  if(e.tipo_valor==='BOOLEANO'){if(typeof value!=='boolean')fail(400,'CEM_ENTRADA_INVALIDA','Se requiere booleano: '+e.codigo);return value;}
  if(['ENTERO','DECIMAL','MONTO','PORCENTAJE'].includes(e.tipo_valor)){
    if(typeof value!=='number'||!finite(value)||Math.abs(value)>1e12||(e.tipo_valor==='ENTERO'&&(!Number.isSafeInteger(value)||value<0))||(e.tipo_valor==='PORCENTAJE'&&(value<0||value>1)))fail(400,'CEM_ENTRADA_INVALIDA','Número fuera de rango: '+e.codigo);
    return value;
  }
  if(typeof value!=='string'||value.length>200||/[\u0000-\u001f]/.test(value))fail(400,'CEM_ENTRADA_INVALIDA','Texto inválido: '+e.codigo);
  return value;
}
function calculate(config,quote,payload){
  if(!record(payload)||!record(payload.entradas)||Object.keys(payload.entradas).length>80)fail(400,'CEM_ENTRADA_INVALIDA','Entradas CEM inválidas.');
  if(Object.keys(payload).some(k=>!['entradas','partidas','numero_revision_base','motivo_revision','confirmar'].includes(k)))fail(400,'CEM_ENTRADA_INVALIDA','Campo no permitido.');
  const data={},inputs=new Map(),optionTrace=[];
  // A restricted condition cannot be activated by a workbook default.
  for(const [code,cell] of Object.entries(FIELD_MAP)){const p=config.rules(code);if(!p.use&&code.startsWith('CHK_'))inputs.set(cell,false);}
  for(const [code,x] of Object.entries(payload.entradas)){
    const e=config.elements.get(code),policy=config.rules(code);
    if(!e||(!own(FIELD_MAP,code)&&!['ORIGEN_EQUIPO','MODO_COTIZACION'].includes(code))||LINKED.has(code)||ADMIN.has(code)||!['CAPTURA','CATALOGO','CONDICION'].includes(e.tipo)||!policy.visible||!policy.use)fail(400,'CEM_ENTRADA_NO_PERMITIDA','Entrada no autorizada: '+code);
    if(policy.over&&policy.over.operacion_valor!=='HEREDAR'&&e.tipo!=='CATALOGO')fail(400,'CEM_ENTRADA_NO_PERMITIDA','Valor definido por perfil: '+code);
    const val=validateValue(e,x);if(val===null)continue;
    if(e.tipo==='CATALOGO'){
      const selected=config.getOption(code,val);
      data[code]=val;optionTrace.push({codigo:code,clave:val,id_opcion:String(selected.row.id_opcion),id_version:String(selected.row.id_version),excepciones:selected.ids});
      if(code==='ORIGEN_EQUIPO'){if(!['EUROPEO','CHINA'].includes(val))fail(400,'CEM_ENTRADA_INVALIDA','Origen inválido.');inputs.set('V14',val==='EUROPEO');inputs.set('Q2',val==='CHINA');}
      else if(code==='MODO_COTIZACION'){if(!['COMERCIAL','RESIDENCIAL'].includes(val))fail(400,'CEM_ENTRADA_INVALIDA','Modo inválido.');inputs.set('V6',val==='COMERCIAL');inputs.set('V7',val==='RESIDENCIAL');}
      else {
        if(!['string','number','boolean'].includes(typeof selected.value))fail(409,'CEM_CONFIG_INVALIDA','Opción no escalar.');
        inputs.set(FIELD_MAP[code],selected.value);
      }
    }else {
      data[code]=val;inputs.set(FIELD_MAP[code],val);
    }
  }
  for(const [code,cell] of Object.entries(FIELD_MAP)){const p=config.rules(code),e=config.elements.get(code);if(!p.use||!e||LINKED.has(code)||ADMIN.has(code)||e.tipo==='CATALOGO'||!p.over||p.over.operacion_valor==='HEREDAR')continue;const effective=exceptionValue(config.constants.get(cell),p.over);inputs.set(cell,effective);if(p.visible)data[code]=effective;}
  if(!data.MODO_COTIZACION||!data.ORIGEN_EQUIPO||!data.TIPO_EQUIPO||!own(data,'COSTO_UNITARIO_EQUIPO'))fail(400,'CEM_ENTRADAS_REQUERIDAS','Selecciona origen, modo, tipo de equipo y costo unitario.');
  if(data.COSTO_UNITARIO_EQUIPO<0)fail(400,'CEM_ENTRADA_INVALIDA','Costo unitario negativo.');
  const qty=quote.equipos.length?quote.equipos.reduce((n,x)=>n+x.cantidad,0):Number(quote.numero_equipos||0);
  if(!Number.isSafeInteger(qty)||qty<1)fail(409,'CEM_EQUIPOS_FALTANTES','La cotización no tiene equipos registrados.');
  inputs.set('E22',qty);
  // H5 is a commission-table key, not the NOW advisor display name.
  // The published V1 value (or a per-profile CELDA_H5 exception) supplies it.
  inputs.set('I3',quote.fecha_cotizacion||null);inputs.set('PROY',quote.nombre_proyecto||'');inputs.set('NOMEN',data.NOMENCLATURA||null);
  const type=String(inputs.get('C8')||'').toLowerCase(), mapped=type==='elevador'?'Elevador':type==='escalera electrica'?'Escalera':type==='rampa'?'Rampa':type.includes('monta cargas')?'Montacargas':type==='montaplatos'?'Plataformas/Otros':'Plataformas/Otros';
  if(quote.equipos.length&&quote.equipos.some(x=>String(x.tipo_equipo).toLowerCase()!==mapped.toLowerCase()))fail(409,'CEM_EQUIPOS_MIXTOS','V1 calcula un tipo de equipo por CEM; la combinación requiere validación adicional.');
  const city=String(inputs.get('C16')||'').toLowerCase();inputs.set('W105',!!city&&!city.includes('monterrey')&&!city.includes('tulum'));inputs.set('W106',city.includes('monterrey'));inputs.set('W107',city.includes('tulum'));
  const parts=payload.partidas??[];if(!Array.isArray(parts)||parts.length>5)fail(400,'CEM_ENTRADA_INVALIDA','Partidas inválidas.');
  const seen=new Set(),partidas=[];
  for(const p of parts){
    if(!record(p)||Object.keys(p).some(k=>!['fila','aplica','pisos','capacidad'].includes(k))||!Number.isInteger(p.fila)||p.fila<9||p.fila>13||seen.has(p.fila)||typeof p.aplica!=='boolean')fail(400,'CEM_ENTRADA_INVALIDA','Partida inválida.');
    seen.add(p.fila);if(!config.rules('PARTIDA_APLICA').visible||!config.rules('PARTIDA_APLICA').use)fail(400,'CEM_ENTRADA_NO_PERMITIDA','Partidas fuera de perfil.');
    if(p.aplica){inputs.set('C'+p.fila,'si');if(type==='escalera electrica'||type==='rampa')fail(400,'CEM_ENTRADA_INVALIDA','El tipo de equipo no admite partidas de elevador.');}
    let pisos=null,capacidad=null;
    if(p.pisos!==undefined&&p.pisos!==null){
      if(!config.rules('PISOS').visible||!config.rules('PISOS').use||!Number.isSafeInteger(p.pisos)||p.pisos<0||p.pisos>1000)fail(400,'CEM_ENTRADA_INVALIDA','Pisos inválidos.');
      pisos=p.pisos;inputs.set('D'+p.fila,pisos);
    }
    if(p.capacidad){const o=config.getOption('CAPACIDAD',p.capacidad);capacidad=p.capacidad;inputs.set('E'+p.fila,o.value);optionTrace.push({codigo:'CAPACIDAD',clave:capacidad,id_opcion:String(o.row.id_opcion),id_version:String(o.row.id_version),excepciones:o.ids});}
    partidas.push({fila:p.fila,aplica:p.aplica,pisos,capacidad});
  }
  const lookups=new Map();
  const engine=makeEngine({constants:config.constants,formulas:config.formulas,inputs,aliases:config.aliases,denied:config.denied,
    lookup(code,key){const x=config.values.get(code+'\0'+key);if(!x||!x.policy.use)fail(409,'CEM_VALOR_NO_PERMITIDO','Valor fuera de perfil o no vigente.');lookups.set(code+'\0'+key,x);return x.effective;}});
  const resultados={},desglose=[],alerts=[];
  const read=(cell)=>{const r=engine.safe(cell);return r.error?{error:r.error}:{valor:r.value};};
  const readAmount=(cell)=>{const r=read(cell);return r.error?r:r.valor===null||typeof r.valor==='number'?r:{error:'CEM_DSL_TIPO'};};
  const mode=data.MODO_COTIZACION;
  for(const [code,cell] of Object.entries(OUTPUTS)){
    if(!config.rules(code).visible||!config.rules(code).use)continue;
    const r=readAmount(cell);const moneda=code.endsWith('MXN')?'MXN':data.ORIGEN_EQUIPO==='EUROPEO'&&(code==='COM_TOTAL_USD'||code==='COM_COMISION_TOTAL_DIVISA')?'EUR':'USD';
    resultados[code]={...r,moneda};if(r.error)alerts.push({codigo:code,error:r.error});
  }
  for(const r of ROWS){
    const p=config.rules('DESGLOSE_'+r);if(!p.visible||!p.use)continue;
    let label=read('B'+r).valor||read('C'+r).valor;if(typeof label!=='string'||!label.trim())continue;
    desglose.push({codigo:'DESGLOSE_'+r,concepto:label,moneda:r<=47?'USD':'MXN',subtotal:readAmount('G'+r),iva:readAmount('H'+r),total:readAmount('I'+r)});
  }
  const principal=mode==='COMERCIAL'?['COM_TOTAL_USD','COM_TOTAL_MXN']:['RES_TOTAL_USD','RES_TOTAL_MXN'];
  const prefix=mode==='COMERCIAL'?'COM_':'RES_';
  const listo=principal.every(c=>{const r=read(OUTPUTS[c]);return finite(r.valor)&&!r.error;})&&!alerts.some(a=>a.codigo.startsWith(prefix));
  // El snapshot separa configuración interna de los resultados visibles. Se
  // guardan únicamente los valores efectivos que se utilizaron al evaluar.
  const traced=[];for(const [code,cell] of Object.entries(FIELD_MAP)){const p=config.rules(code);if(p.over&&p.over.operacion_valor!=='HEREDAR'&&inputs.has(cell))traced.push({codigo:code,celda:cell,valor:inputs.get(cell),excepciones:p.ids});}
  for(const k of engine.used){const v=config.valueMeta.get(k);if(v)traced.push({celda:k,id_registro:String(v.id_parametro??v.id_tarifa),id_version:String(v.id_version),tabla:v.source_table,valor:v.effective,excepciones:v.policy.ids});}
  for(const v of lookups.values())traced.push({codigo:v.codigo,clave:v.clave,id_registro:String(v.id_parametro??v.id_tarifa),id_version:String(v.id_version),tabla:v.source_table,valor:v.effective,excepciones:v.policy.ids});
  const formulas=[];for(const k of engine.used){const f=config.formulaMeta.get(k);if(f)formulas.push({celda:k,id_formula:String(f.id_formula),id_version:String(f.id_version),hash:f.hash_expresion,expresion:f.expresion_dsl});}
  return {datos_entrada:{entradas:data,partidas},equipos:quote.equipos,configuracion:{valores:traced,opciones:optionTrace,inputs_motor:Object.fromEntries(inputs)},formulas,resultados,desglose,alertas:alerts,listo};
}
module.exports={error,fail,record,json,hash,canonical,id,rev,FIELD_MAP,OUTPUTS,ROWS,RAW,keyFor,buildConfig,quoteSnapshot,calculate,exceptionValue};
