'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../src/modules/cor-cem/cor-cem.engine');
const M=require('../src/modules/cor-cem/cor-cem.model');
const China=require('../src/modules/cor-cem/cor-cem.china');
const Repository=require('../src/modules/cor-cem/cor-cem.repository');
const {createService,identity,displayRevision}=require('../src/modules/cor-cem/cor-cem.service');
const {makePdf}=require('../src/modules/cor-cem/cor-cem.pdf');
const form=(expr)=>E.compile(expr);
test('DSL: arithmetic, lazy IF, ranges and exact VLOOKUP',()=>{
 const en=E.makeEngine({constants:new Map([['A1','x'],['B1',50],['A2','y'],['B2',70]]),formulas:new Map([['C1',form('IFX(TRUE,VLOOKUP("y",RANGE("A1","B2"),2),1/0)')],['C2',form('SUM(RANGE("B1","B2"))+ROUNDUP(2.1,0)')]])});
 assert.deepEqual(en.safe('C1'),{value:70});assert.deepEqual(en.safe('C2'),{value:123});
 for(const source of ['process.exit()','require("fs")','globalThis["x"]','new Date()','REF(A1)','RANGE("A1","ZZ99999")'])assert.throws(()=>form(source));
});
test('DSL: missing lookup, denied cell, cyclic references and nonfinite value are errors',()=>{
 const f=new Map([['C1',form('REF("C2")')],['C2',form('REF("C1")')],['C3',form('1/0')],['C4',form('REF("B1")')],['C5',form('VLOOKUP("none",RANGE("A1","B2"),2)')]]);
 assert.throws(()=>E.validateGraph(f),{code:'CEM_DSL_CICLO'});
 const en=E.makeEngine({formulas:f,denied:new Set(['B1'])});assert.equal(en.safe('C1').error,'CEM_DSL_CICLO');assert.equal(en.safe('C3').error,'CEM_DSL_NUMERO');assert.equal(en.safe('C4').error,'CEM_DSL_DENEGADO');assert.equal(en.safe('C5').error,'CEM_DSL_NA');
});
function fixture(exceptions=[]){
 const elements=[],values=[],options=[],formulas=[];
 function el(codigo,tipo,tipo_valor='DECIMAL',visibilidad_base='ASESOR'){const e={id_elemento:elements.length+1,codigo,tipo,tipo_valor,visibilidad_base,seccion:'EQUIPO',orden:elements.length,etiqueta:codigo};elements.push(e);return e.id_elemento;}
 const opt=(c,choices)=>{const i=el(c,'CATALOGO','OPCION');for(const value of choices)options.push({id_opcion:options.length+1,id_elemento:i,clave:value,etiqueta:value,valor_json:JSON.stringify(value),orden:1,id_version:1});};
 opt('TIPO_EQUIPO',['elevador','rampa']);opt('MODO_COTIZACION',['COMERCIAL','RESIDENCIAL']);opt('ORIGEN_EQUIPO',['CHINA','EUROPEO']);
 el('COSTO_UNITARIO_EQUIPO','CAPTURA','MONTO');
 opt('CUARTO_MAQUINAS',['Sin cuarto de maquinas','Con cuarto de maquinas']);
 opt('CIUDAD_INSTALACION',['Merida','Monterrey']);
 opt('INCOTERM_MARITIMO',['1 EX WORKS','2 CIF','3 FOB']);
 for(const k of ['CONTENEDORES_20','CONTENEDORES_40','CONTENEDORES_40HQ'])el(k,'CAPTURA','ENTERO');
 el('PARTIDA_APLICA','CONDICION','BOOLEANO');
 el('PISOS','CAPTURA','ENTERO');
 opt('CAPACIDAD',['450 - 900','450 - 1000','1000 - 1900']);
 const freight=el('CELDA_Z10','TARIFA','MONTO','INTERNO');
 values.push({id_elemento:freight,clave_tarifa:'GENERAL',importe:50,source_kind:'TARIFA',source_table:'cor_cem_tarifas_logistica',id_tarifa:1,id_version:1});
 const seller=el('CELDA_H5','PARAMETRO','TEXTO','INTERNO');
 values.push({id_elemento:seller,clave:'GENERAL',tipo_valor:'TEXTO',valor_texto:'CLAVE_COMISION_QA',id_parametro:2,id_version:1,source_kind:'PARAM',source_table:'cor_cem_parametros_costos'});
 for(const code of Object.keys(M.OUTPUTS)){
   const i=el(code,'RESULTADO','MONTO'),expr=code==='COM_TOTAL_USD'?'N(REF("E19"))*N(REF("E22"))':code==='COM_TOTAL_MXN'?'N(REF("Z10"))*N(REF("E22"))':'0',ast=form(expr);
   formulas.push({id_formula:formulas.length+1,id_elemento_resultado:i,id_version:1,expresion_dsl:expr,hash_expresion:M.hash(expr),dependencias_json:JSON.stringify(ast.refs)});
 }
 const ex=exceptions.map((x,i)=>({id_excepcion:i+1,id_elemento:elements.find(e=>e.codigo===x.element).id_elemento,clave_detalle:'',operacion_valor:'HEREDAR',...x}));
 return {elements,options,values,formulas,exceptions:ex,profile:{id_perfil:1,codigo:'TEST',nombre:'Test',id_asignacion:7},version:{id_version:1,codigo:'TEST'}};
}
const body={entradas:{TIPO_EQUIPO:'elevador',MODO_COTIZACION:'COMERCIAL',ORIGEN_EQUIPO:'CHINA',COSTO_UNITARIO_EQUIPO:1000}};
const quote={id_cotizacion:12,id_asesor:4,nombre_proyecto:'Proyecto QA',asesor:'Nombre NOW',equipos:[{tipo_equipo:'Elevador',cantidad:2}],numero_equipos:2};
test('uses NOW quantity, calculates on server, applies advisor freight override; no hidden tariff exposed in catalogs',()=>{
 const cfg=M.buildConfig(fixture([{element:'CELDA_Z10',operacion_valor:'MULTIPLICAR',valor_decimal:2}]));
 const r=M.calculate(cfg,quote,body);
 assert.equal(r.resultados.COM_TOTAL_USD.valor,2000);assert.equal(r.resultados.COM_TOTAL_MXN.valor,200);assert.equal(r.listo,true);
 assert.equal(r.configuracion.valores.find(v=>v.celda==='Z10').valor,100);assert.ok(!JSON.stringify(cfg.catalogView()).includes('CELDA_Z10'));
 assert.throws(()=>M.calculate(cfg,quote,{entradas:{...body.entradas,NUMERO_EQUIPOS:99}}),{code:'CEM_ENTRADA_NO_PERMITIDA'});
});
test('restrict options, protect formula hashes and reject overlapping rows',()=>{
 const deny=M.buildConfig(fixture([{element:'TIPO_EQUIPO',clave_detalle:'elevador',puede_ver:0,puede_usar:0}]));
 assert.ok(!deny.catalogView().catalogs.TIPO_EQUIPO.some(x=>x.clave==='elevador'));
 assert.throws(()=>M.calculate(deny,quote,body),{code:'CEM_OPCION_NO_PERMITIDA'});
 const bad=fixture();bad.formulas[0].hash_expresion='bad';assert.throws(()=>M.buildConfig(bad),{code:'CEM_CONFIG_INVALIDA'});
 const overlap=fixture();overlap.values.push(overlap.values[0]);assert.throws(()=>M.buildConfig(overlap),{code:'CEM_CONFIG_AMBIGUA'});
});
test('profile cannot make a private raw value visible; error is not converted to zero',()=>{
 const cfg=M.buildConfig(fixture([{element:'CELDA_Z10',puede_ver:1,puede_usar:0}]));
 assert.equal(cfg.rules('CELDA_Z10').visible,false);
 const r=M.calculate(cfg,quote,body);assert.equal(r.listo,false);assert.equal(r.resultados.COM_TOTAL_MXN.error,'CEM_DSL_DENEGADO');
});
const ctx={user:{id_SB:4},contextUser:{id_SB:4},informationAccess:{dominio:'CORELLIAN'}};
function harness(exceptions=[]){
 const events=[],revisions=[];let configReads=0;
 const c={beginTransaction:async()=>events.push('begin'),commit:async()=>events.push('commit'),rollback:async()=>events.push('rollback'),release:()=>events.push('release')};
 const repo={lockQuote:async()=>{events.push('lock');return {};},clock:async()=> '2026-12-29 00:00:00.000000',profile:async()=>fixture().profile,version:async()=>fixture().version,config:async()=>{configReads++;return fixture(exceptions);},maxRevision:async()=>revisions.length?revisions.length-1:null,
  revision:async(c,qid,n)=>{const r=revisions.find(r=>r.numero_revision===n);return r?{...r,entrada_json:r.datos_entrada_json,quote_json:r.datos_cotizacion_snapshot_json,importacion_json:r.importacion_meta_json}:null;},insertRevision:async(c,r)=>{revisions.push({...r,id_cem:revisions.length+1});return revisions.length;},audit:async()=>events.push('audit')};
 const s=createService({db:{getConnection:async()=>c},repo,ventasRepository:{findById:async()=>quote,listEquipmentRows:async()=>quote.equipos},visibility:{resolveVisibilityScope:async()=>({source:'INFORMATION_ACCESS_GUARD'})}});
 return {s,events,revisions,configReads:()=>configReads};
}
test('Original and Rev1 are immutable inserts; lock, audit and commit; no private snapshot in response',async()=>{
 const h=harness();const a=await h.s.save(ctx,12,body);assert.equal(a.nombre_revision,'ORIGINAL');
 const old=JSON.stringify(h.revisions[0]);const b=await h.s.save(ctx,12,{...body,numero_revision_base:0,motivo_revision:'Ajuste QA'});assert.equal(b.nombre_revision,'Rev1');
 assert.equal(JSON.stringify(h.revisions[0]),old);assert.equal(h.revisions[1].numero_revision_base,0);assert.ok(!JSON.stringify(b).includes('configuracion_efectiva'));
 assert.deepEqual(h.events,['begin','lock','audit','commit','release','begin','lock','audit','commit','release']);
 await assert.rejects(h.s.save(ctx,12,body),{code:'CEM_REV_BASE_REQUERIDA'});assert.equal(h.events.at(-2),'rollback');
});
test('not authorized to impersonate or read different advisor quote',async()=>{
 assert.throws(()=>identity({...ctx,contextUser:{id_SB:5}},true),{code:'CEM_SOLO_LECTURA'});
 assert.throws(()=>identity({user:{id_SB:4}}),{code:'CEM_ACCESO_DENEGADO'});
 const h=harness();await assert.rejects(h.s.bootstrap({...ctx,user:{id_SB:5},contextUser:{id_SB:5}},12),{code:'CEM_COTIZACION_NO_ENCONTRADA'});
});
test('PDF is generated from filtered results and has valid xref offsets, no internal data',()=>{
 const cfg=M.buildConfig(fixture([{element:'COM_TOTAL_MXN',puede_ver:0}]));
 const r=displayRevision(cfg,{id_cem:1,id_cotizacion:12,numero_revision:0,nombre_revision:'ORIGINAL',estado:'CALCULADA',entrada_json:'{"entradas":{},"partidas":[]}',quote_json:JSON.stringify(quote),resultados_json:'{"COM_TOTAL_USD":{"valor":2000,"moneda":"USD"},"COM_TOTAL_MXN":{"valor":999,"moneda":"MXN"}}'});
 const b=makePdf(r).toString('latin1');assert.match(b,/^%PDF-1.4/);assert.match(b,/COM_TOTAL_USD/);assert.doesNotMatch(b,/COM_TOTAL_MXN/);
 const start=Number(b.match(/startxref\n(\d+)/)[1]);assert.equal(b.slice(start,start+4),'xref');
});

// Synthetic supplier document, no real customer or supplier commercial data.
function china(format='DOCX'){
 const spec={capacidad_kg:750,velocidad_m_s:1.2,pisos:6,paradas:6,puertas:6};
 return {version_plantilla:'CHINA_V1',formato:format,sha256_archivo:'a'.repeat(64),tamano_archivo_bytes:50000,confirmado:true,
   cotizacion:{numero:'QA-001',fecha:'2026-01-02',pais:'Mexico'},
   precio:{referencia_equipo:'1#',tipo:'MRL',especificacion:{...spec},cantidad:2,moneda:'USD',precio_unitario:1250.25,total_linea:2500.5,cantidad_total:2,total_cotizacion:2500.5},
   embarque:{incoterm:'FOB',puerto_embarque:'PUERTO QA',referencia_equipo:'1#',cantidad:2,contenedores:{gp20:1,gp40:0,hq40:0},cantidad_total:2,contenedores_totales:{gp20:1,gp40:0,hq40:0}},
   equipo:{referencia:'1#',numero_cotizacion:'QA-001',pais:'México',proyecto:'Proyecto QA',ciudad_instalacion:'Mérida',tipo:'MRL',modelo:'MODELO QA',cantidad:2,especificacion:{...spec}}};
}
const chinaBody=(format='DOCX')=>({entradas:{MODO_COTIZACION:'COMERCIAL'},partidas:[{fila:10,aplica:true,capacidad:'450 - 900'}],importacion:china(format)});
test('China accepts the same normalized contract for DOCX, PDF and XLSX',()=>{
 for(const format of China.FORMATS){const input=China.readRequest(chinaBody(format),true);assert.equal(input.source.formato,format);assert.equal(input.source.equipo.ciudad_instalacion,'Mérida');}
});
test('China validates required structure, money, quantities, references and technical specs',()=>{
 const mutations=[
   x=>delete x.equipo,
   x=>x.formato='PNG',
   x=>x.confirmado=false,
   x=>x.cotizacion.fecha='2026-02-30',
   x=>x.precio.moneda='EUR',
   x=>x.precio.precio_unitario=1250.251,
   x=>x.precio.total_linea=2500,
   x=>x.precio.cantidad_total=3,
   x=>x.equipo.numero_cotizacion='OTRO',
   x=>x.equipo.especificacion.pisos=9,
   x=>x.embarque.contenedores_totales.gp40=3,
   x=>x.embarque.referencia_equipo='2#',
   x=>x.precio=[x.precio,x.precio],
   x=>x.embarque.incoterm='DDP',
   x=>x.sha256_archivo='no-hash',
   x=>x.tamano_archivo_bytes=China.MAX_FILE_BYTES+1
 ];
 for(const mutate of mutations){const x=china();mutate(x);assert.throws(()=>China.parseImport(x),{statusCode:400});}
});
test('China rejects bad structure and raw file data before any transaction/config load',async()=>{
 const h=harness();
 const bad=chinaBody();bad.importacion.archivo_base64='abcd';
 await assert.rejects(h.s.save(ctx,12,bad,true),{code:'CEM_CHINA_FORMATO_INVALIDO'});
 const huge=chinaBody();huge.importacion.archivo='a'.repeat(China.MAX_REQUEST_BYTES);
 await assert.rejects(h.s.save(ctx,12,huge,true),{code:'CEM_CHINA_CARGA_EXCESIVA'});
 const nested=chinaBody();nested.entradas.archivo='abcd';
 await assert.rejects(h.s.save(ctx,12,nested,true),{code:'CEM_CHINA_FORMATO_INVALIDO'});
 await assert.rejects(h.s.save(ctx,12,body,true),{code:'CEM_CHINA_REQUERIDA'});
 assert.deepEqual(h.events,[]);assert.equal(h.configReads(),0);
});
test('China maps existing allowed CEM fields and stores normalized origin on one revision',async()=>{
 const h=harness(),saved=await h.s.save(ctx,12,chinaBody('PDF'),true);
 assert.equal(saved.origen_captura,'PLANTILLA_CHINA');assert.equal(saved.nombre_revision,'ORIGINAL');
 assert.equal(saved.resultados.COM_TOTAL_USD.valor,2500.5);assert.equal(h.configReads(),1);
 assert.deepEqual(h.events,['begin','lock','audit','commit','release']);assert.equal(h.revisions.length,1);
 const row=h.revisions[0],input=JSON.parse(row.datos_entrada_json),meta=JSON.parse(row.importacion_meta_json);
 assert.equal(input.entradas.COSTO_UNITARIO_EQUIPO,1250.25);assert.equal(input.entradas.CIUDAD_INSTALACION,'Merida');
 assert.equal(input.entradas.CONTENEDORES_20,1);assert.equal(input.entradas.INCOTERM_MARITIMO,'3 FOB');
 assert.equal(input.entradas.CUARTO_MAQUINAS,'Sin cuarto de maquinas');assert.equal(input.partidas[0].pisos,6);
 assert.equal(input.partidas[0].capacidad,'450 - 900');assert.equal(input.entradas.PUERTO_ORIGEN,undefined);
 assert.equal(meta.datos_origen.embarque.puerto_embarque,'PUERTO QA');assert.equal(meta.verificacion_archivo,'DECLARADA_CLIENTE');
 assert.equal(meta.sha256_declarado,'a'.repeat(64));assert.equal(meta.datos_origen.precio.precio_unitario,1250.25);
 assert.equal(meta.mapeos_confirmados[0].clave_cem,'450 - 900');
 assert.ok(!JSON.stringify(saved.importacion).includes('1250.25'));
});
test('China quantity conflict is rejected before the CEM catalog is loaded',async()=>{
 const h=harness(),input=chinaBody();
 input.importacion.precio.cantidad=input.importacion.precio.cantidad_total=input.importacion.equipo.cantidad=input.importacion.embarque.cantidad=input.importacion.embarque.cantidad_total=1;
 input.importacion.precio.total_linea=input.importacion.precio.total_cotizacion=1250.25;
 await assert.rejects(h.s.save(ctx,12,input,true),{code:'CEM_CHINA_CANTIDAD_DIFERENTE'});
 assert.equal(h.revisions.length,0);assert.equal(h.configReads(),0);assert.equal(h.events.at(-2),'rollback');
});
test('China requires explicit capacity category; no selection of foreign port or overlapping range',async()=>{
 const h=harness(),input=chinaBody();delete input.partidas;
 await assert.rejects(h.s.save(ctx,12,input,true),{code:'CEM_CHINA_PARTIDA_REQUERIDA'});
 const alt=chinaBody();alt.partidas[0].capacidad='450 - 1000';
 assert.equal((await h.s.save(ctx,12,alt,true)).origen_captura,'PLANTILLA_CHINA');
});
test('China rejects project differences or changed cost without confirmation; preserves source in MIXTO',async()=>{
 const h=harness(),input=chinaBody();input.entradas.COSTO_UNITARIO_EQUIPO=1300;input.importacion.equipo.proyecto='Otro nombre QA';
 await assert.rejects(h.s.save(ctx,12,input,true),{code:'CEM_CHINA_DIFERENCIAS_PENDIENTES'});
 input.importacion.motivo_ajustes='Se confirmó el nombre interno y ajuste de costo';
 const saved=await h.s.save(ctx,12,input,true);assert.equal(saved.origen_captura,'MIXTO');
 const meta=JSON.parse(h.revisions[0].importacion_meta_json);assert.equal(meta.datos_origen.precio.precio_unitario,1250.25);
 assert.equal(meta.ajustes.find(x=>x.campo==='COSTO_UNITARIO_EQUIPO').valor_final,1300);
 assert.ok(meta.ajustes.some(x=>x.campo==='PROYECTO'));assert.equal(saved.resultados.COM_TOTAL_USD.valor,2600);
});
test('China revision inherits metadata and previous accepted adjustments, without reupload or overwrite',async()=>{
 const h=harness(),input=chinaBody();input.entradas.COSTO_UNITARIO_EQUIPO=1300;input.importacion.motivo_ajustes='Ajuste inicial QA';
 await h.s.save(ctx,12,input,true);const original=JSON.stringify(h.revisions[0]);
 const saved=await h.s.save(ctx,12,{entradas:{MODO_COTIZACION:'COMERCIAL'},numero_revision_base:0,motivo_revision:'Revisión QA'});
 assert.equal(saved.nombre_revision,'Rev1');assert.equal(saved.origen_captura,'MIXTO');assert.equal(saved.resultados.COM_TOTAL_USD.valor,2600);
 assert.equal(JSON.stringify(h.revisions[0]),original);
 const meta=JSON.parse(h.revisions[1].importacion_meta_json);assert.equal(meta.heredada_revision_base,true);
 assert.equal(meta.datos_origen.precio.precio_unitario,1250.25);assert.equal(meta.motivo_ajustes,'Revisión QA');
 assert.equal(JSON.parse(h.revisions[1].datos_entrada_json).partidas[0].pisos,6);
});
test('China import respects options and current profile; no raw document returned by detail',async()=>{
 const h=harness([{element:'CONTENEDORES_20',puede_ver:0,puede_usar:0}]);
 const saved=await h.s.save(ctx,12,chinaBody(),true);assert.equal(saved.origen_captura,'MIXTO');assert.equal(saved.estado,'BORRADOR');assert.equal(saved.listo,false);
 await assert.rejects(h.s.pdf(ctx,12,0),{code:'CEM_PDF_NO_DISPONIBLE'});
 const data=JSON.parse(h.revisions[0].datos_entrada_json);assert.equal(data.entradas.CONTENEDORES_20,undefined);
 const rev=await h.s.detail(ctx,12,0);
 assert.equal(rev.importacion.numero_cotizacion,'QA-001');assert.ok(!rev.importacion.campos_importados.includes('CONTENEDORES_20'));
 assert.equal(rev.importacion.datos_origen,undefined);assert.equal(rev.importacion.sha256_declarado,undefined);
 const denied=harness([{element:'TIPO_EQUIPO',clave_detalle:'elevador',puede_ver:0,puede_usar:0}]);
 await assert.rejects(denied.s.save(ctx,12,chinaBody(),true),{code:'CEM_CHINA_MAPEO_REQUERIDO'});assert.equal(denied.revisions.length,0);
});
test('China rejects change to European origin or a different equipment type',async()=>{
 const h=harness(),a=chinaBody();a.entradas.ORIGEN_EQUIPO='EUROPEO';await assert.rejects(h.s.save(ctx,12,a,true),{code:'CEM_CHINA_ORIGEN_INVALIDO'});
 const b=chinaBody();b.entradas.TIPO_EQUIPO='rampa';await assert.rejects(h.s.save(ctx,12,b,true),{code:'CEM_CHINA_TIPO_DIFERENTE'});
 assert.equal(h.revisions.length,0);
});
test('China preview does not create a revision and uses one configuration load',async()=>{
 const h=harness(),r=await h.s.calculate(ctx,12,chinaBody('XLSX'));
 assert.equal(r.origen_captura,'PLANTILLA_CHINA');assert.equal(r.resultados.COM_TOTAL_USD.valor,2500.5);assert.equal(h.configReads(),1);
 assert.equal(h.revisions.length,0);assert.ok(!h.events.includes('audit'));assert.ok(!h.events.includes('lock'));
});
test('China metadata is written and read through existing JSON column, without uploading a file',async()=>{
 let call;
 const c={query:async(sql,params)=>{call={sql,params};return [{insertId:1}];}};
 await Repository.insertRevision(c,{id_cotizacion:12,importacion_meta_json:'{"version_plantilla":"CHINA_V1"}'});
 const columns=call.sql.match(/\(([^)]+)\) VALUES/)[1].split(',');
 assert.ok(columns.includes('importacion_meta_json'));assert.equal(call.params[columns.indexOf('importacion_meta_json')],'{"version_plantilla":"CHINA_V1"}');
 await Repository.revision(c,12,0);assert.match(call.sql,/CAST\(importacion_meta_json AS CHAR\) AS importacion_json/);
});
