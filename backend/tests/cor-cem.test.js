'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../src/modules/cor-cem/cor-cem.engine');
const M=require('../src/modules/cor-cem/cor-cem.model');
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
function harness(){
 const events=[],revisions=[];
 const c={beginTransaction:async()=>events.push('begin'),commit:async()=>events.push('commit'),rollback:async()=>events.push('rollback'),release:()=>events.push('release')};
 const repo={lockQuote:async()=>{events.push('lock');return {};},clock:async()=> '2026-12-29 00:00:00.000000',profile:async()=>fixture().profile,version:async()=>fixture().version,config:async()=>fixture(),maxRevision:async()=>revisions.length?revisions.length-1:null,
  revision:async(c,qid,n)=>revisions.find(r=>r.numero_revision===n),insertRevision:async(c,r)=>{revisions.push({...r,id_cem:revisions.length+1});return revisions.length;},audit:async()=>events.push('audit')};
 const s=createService({db:{getConnection:async()=>c},repo,ventasRepository:{findById:async()=>quote,listEquipmentRows:async()=>quote.equipos},visibility:{resolveVisibilityScope:async()=>({source:'INFORMATION_ACCESS_GUARD'})}});
 return {s,events,revisions};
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
