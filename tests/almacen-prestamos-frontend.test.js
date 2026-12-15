'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../modules/almacen/almacen.js'),'utf8');
const injection='window.__loanTest={state,loanCan,loanId,loanQty,loanBuildOutgoing,loanBuildIncoming,loanAddReturn,loadLoans,renderLoans,renderLoanEditor,loanSubmitDraft,sourceAwarePath,loanWarehouseKey};';
const instrumented=source.replace('window.ManttoAlmacen=Object.freeze({init:init});',injection+'\nwindow.ManttoAlmacen=Object.freeze({init:init});');
const lot='4f040d33-9367-42ef-8cd6-691018b51cc2',uid='af23c117-0489-4fa9-ae05-80fe04b73d09';
const warehouse={idSubsidiariaNs:'2',idUbicacionNs:'45',almacen:'General',tipo:'General'};
const obsolete={idSubsidiariaNs:'2',idUbicacionNs:'90',almacen:'Obsoletos',tipo:'Obsoletos'};
function fixture(options={}){
 const writes=[],reads=[],events={},view={innerHTML:'',isConnected:true,dataset:{},querySelectorAll(){return []},querySelector(){return null}};
 let identity='9:9:',viewer=false,uuidCalls=0,fail=!!options.fail;
 const row={id:'9007199254740993',idArticuloNs:'99',folio:'PRE-0123456789ABCDEF0123456789ABCDEF',empresa:'Corellian',idSubsidiariaNs:'2',
  idUbicacionNs:'45',almacenOrigen:'General',articulo:'Parte <A>',responsable:'Ana',sitio:'AD1',estatus:'ACTIVO',
  saldoPendiente:2.5,saldoPendienteExacto:'2.5000',cantidadPrestada:2.5,cantidadDevuelta:0,referenciasOv:[]};
 const c={source:{loteImportacion:lot,fechaCorte:'2026-12-15',loaded:true},corteVigente:true,
  subsidiaries:[{id:'2',domain:'CORELLIAN',aliases:['Corellian','Corellian SA de CV']}],warehouses:[warehouse,obsolete],users:[{idUsuario:'9',nombre:'Ana',idSubsidiariaNs:'2'}],
  actions:{crear:true,devolver:true,corregir:true,cancelar:true,ov:true,conciliar:true,vales:true,...options.actions}};
 const window={ManttoRouter:{getCurrent:()=>({route:'almacen-prestamos'})},crypto:{randomUUID:()=>{uuidCalls++;return uid}},
  navigator:{onLine:true},sessionStorage:{getItem:()=> 'historico'},confirm:()=>true,
  ManttoAuth:{isViewingAs:()=>viewer,api:async(url,opts)=>{
    const body=JSON.parse(opts.body);writes.push({url,body});
    if(fail){fail=false;throw new Error('Conexión interrumpida');}return {ok:true,folio:row.folio};
  }},
  ManttoHttp:{scopeKey:()=>identity,get:async url=>{
    reads.push(url);const pathname=url.split('?')[0];
    if(pathname.endsWith('/contexto'))return c;
    if(pathname.endsWith('/catalogos'))return {companies:['Corellian'],responsibles:['Ana'],ages:['0-30 DIAS'],source:{filas:1}};
    if(pathname.endsWith('/resumen'))return {kpis:{responsables:1},ages:[],rows:[]};
    if(pathname.endsWith('/kpis'))return {kpis:{piezasPendientes:2.5},comparativo:{coberturaCompleta:false,observado:[]}};
    if(pathname.endsWith('/pendientes-empresa'))return {available:false,rows:[]};
    return {rows:[row],summary:{cantidad:2.5},pagination:{page:1,pages:1,total:1}};
  }}};
 const document={addEventListener:(name,fn)=>events[name]=fn,getElementById:()=>view};
 vm.runInNewContext(instrumented,{window,document,URLSearchParams,URL,Intl,Date,BigInt,JSON,Map,Set,console,setTimeout,clearTimeout});
 const h=window.__loanTest,l=h.state.loans;l.scope=identity;l.context=c;l.catalogs={companies:['Corellian'],responsibles:['Ana'],ages:['0-30 DIAS'],source:{filas:1}};
 return {h,l,view,writes,reads,window,row,events,uuidCalls:()=>uuidCalls,setViewer(v){viewer=v},switchUser(){identity='10:10:'}};
}
function outgoing(f){
 const d=f.l.salida;Object.assign(d,{warehouse:f.h.loanWarehouseKey(warehouse),lote:lot,responsable:'Ana',idUsuarioResponsable:'9',sitio:'AD1',
  items:[{idArticuloNs:'9007199254740993',articulo:'Parte A',disponible:'0.3000',cantidad:'0.1'}]});return d;
}
test('seis vistas y permisos de lectura; no usar cierre histórico para una operación',async()=>{
 const f=fixture();await f.h.loadLoans(f.view,{refreshContext:true});
 for(const name of ['Dashboard','Salidas','Entradas','En préstamo','Conciliación','OV'])assert.ok(f.view.innerHTML.includes(name),name);
 assert.ok(f.view.innerHTML.includes('Recordatorio semanal'));
 assert.equal(f.h.sourceAwarePath('/api/almacen/prestamos/inventario?q=A'),'/api/almacen/prestamos/inventario?q=A');
 assert.ok(f.h.sourceAwarePath('/api/almacen/inventario').includes('loteImportacion=historico'));
 f.setViewer(true);f.l.view='detalle';f.l.detail={rows:[f.row],summary:{},pagination:{}};
 const html=f.h.renderLoans();assert.ok(!html.includes('data-alm-loan-action="cancelar"'));
 assert.ok(!html.includes('data-alm-loan-action="devolver-desde-detalle"'));assert.ok(html.includes('data-viewer-readonly-allow="true"'));
 assert.ok(html.includes('Parte &lt;A&gt;'));
});
test('salida: IDs exactos, decimal textual, clave estable y corte vigente',()=>{
 const f=fixture(),d=outgoing(f),body=f.h.loanBuildOutgoing(f.l);
 assert.equal(body.items[0].idArticuloNs,'9007199254740993');assert.equal(body.items[0].cantidad,'0.1000');
 assert.equal(body.idUbicacionNs,'45');assert.equal(body.idUsuarioResponsable,'9');
 assert.equal(body.solicitudId,f.h.loanBuildOutgoing(f.l).solicitudId);assert.equal(f.uuidCalls(),1);
 d.items[0].cantidad='0.3001';assert.throws(()=>f.h.loanBuildOutgoing(f.l),/superior/);
 d.items[0].cantidad='0.1';d.lote='anterior';assert.throws(()=>f.h.loanBuildOutgoing(f.l),/corte cambió/i);
 assert.throws(()=>f.h.loanId(9007199254740992),/Identificador/);assert.throws(()=>f.h.loanQty('1.00001'),/decimales/);
});
test('devolución mixta: suma por préstamo y destino de Obsoletos',()=>{
 const f=fixture(),d=f.l.entrada;d.personalDevuelve='Ana';d.sitioOrigen='AD1';
 f.h.loanAddReturn(f.row,'FUNCIONAL');f.h.loanAddReturn(f.row,'DAÑADO');
 d.items[0].cantidad='1.2500';d.items[1].cantidad='1.2500';d.items[1].idUbicacionReceptoraNs='90';
 const body=f.h.loanBuildIncoming(f.l);assert.equal(body.items.length,2);
 assert.equal(body.items[0].idUbicacionReceptoraNs,undefined);assert.equal(body.items[1].idUbicacionReceptoraNs,'90');
 d.items[1].cantidad='1.2501';assert.throws(()=>f.h.loanBuildIncoming(f.l),/supera el saldo/);
 d.items[1].cantidad='1';d.items[1].idUbicacionReceptoraNs='45';assert.throws(()=>f.h.loanBuildIncoming(f.l),/Obsoletos/);
 assert.throws(()=>f.h.loanAddReturn(f.row,'FUNCIONAL'),/ya está agregada/);
 assert.throws(()=>f.h.loanAddReturn({...f.row,id:'100',idSubsidiariaNs:'5'},'FUNCIONAL'),/otra subsidiaria/);
});
test('reintento: mismo cuerpo y UUID, sin escribir en modo visor',async()=>{
 const f=fixture({fail:true});outgoing(f);f.l.view='salidas';
 await f.h.loanSubmitDraft(f.view,f.l,'salidas');
 assert.ok(f.l.salida.pending);assert.equal(f.writes.length,1);assert.equal(f.uuidCalls(),1);
 const first=JSON.stringify(f.writes[0].body);
 f.setViewer(true);await f.h.loanSubmitDraft(f.view,f.l,'salidas',true);assert.equal(f.writes.length,1);
 f.setViewer(false);await f.h.loanSubmitDraft(f.view,f.l,'salidas',true);
 assert.equal(f.writes.length,2);assert.equal(JSON.stringify(f.writes[1].body),first);assert.equal(f.l.salida.items.length,0);
 assert.ok(f.view.innerHTML.includes('Préstamo registrado'));
});
test('OV y conciliación no afirman confirmaciones automáticas; historial escapado',()=>{
 const f=fixture();f.l.view='ov';f.l.detail={rows:[{...f.row,referenciasOv:[{referenciaOv:'OV-1',cantidad:'1.0000',estatus:'PENDIENTE_CONFIRMACION_NS'}]}],summary:{},pagination:{}};
 let html=f.h.renderLoans();assert.ok(html.includes('PENDIENTE CONFIRMACION NS'));assert.ok(html.includes('El saldo no disminuye'));
 f.l.view='conciliacion';f.l.reconciliation={rows:[{...f.row,idPrestamo:f.row.id,estado:'SIN_EXISTENCIA_CONTRASTABLE'}],pagination:{}};
 html=f.h.renderLoans();assert.ok(html.includes('La conciliación física de entradas sigue pendiente'));
 f.l.editor={kind:'historial',row:f.row,data:{folio:f.row.folio,historial:[{tipo:'CAMBIO',motivo:'<script>alert(1)</script>'}]}};
 assert.ok(f.h.renderLoanEditor().includes('&lt;script&gt;'));assert.ok(!f.h.renderLoanEditor().includes('<script>'));
});
test('cambio de identidad descarta borradores anteriores',async()=>{
 const f=fixture();outgoing(f);f.switchUser();await f.h.loadLoans(f.view,{refreshContext:true});
 assert.equal(f.h.state.loans.salida.items.length,0);assert.equal(f.h.state.loans.scope,'10:10:');
});
