'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const ROUTE='cobranza-dashboard';
const CODE='COBRANZA_DASHBOARD_ACCESO_VISUAL_MODULO.ACCESO_VISUAL';
function fixture({route=ROUTE}={}){
  const listeners=new Map(),requests=[],timers=[],moduleLoads=[],events=[];
  const cls=()=>{const values=new Set();return {add:v=>values.add(v),remove:v=>values.delete(v),contains:v=>values.has(v),toggle(v,on){if(on)values.add(v);else values.delete(v);}}};
  const view=()=>({classList:cls(),style:{},scrollTop:0,innerHTML:'',setAttribute(){},removeAttribute(){},querySelectorAll(){return [];}});
  const views={'view-home':view(),'view-placeholder':view(),'view-operacion-portal-resumen-dia':view()};
  const group={dataset:{group:route===ROUTE?'cobranza':'operacion',company:route===ROUTE?'CORELLIAN':'UNITED'},classList:cls(),hidden:true,querySelector(){return null;},querySelectorAll(){return [item];}};
  const permission=route===ROUTE?CODE:'OPERACION_PORTAL_RESUMEN_DIA_ACCESO_VISUAL_MODULO.ACCESO_VISUAL';
  const item={dataset:{route,permission:route.replace(/-/g,'_'),permissionCode:permission},hidden:true,classList:cls(),
    closest:()=>group,matches:s=>s==='.side-item[data-permission]',setAttribute(){}};
  const on=(name,fn)=>listeners.set(name,[...(listeners.get(name)||[]),fn]);
  const emit=(name,event={})=>Promise.all((listeners.get(name)||[]).map(fn=>fn(event)));
  const doc={body:{classList:cls()},getElementById:id=>views[id]||null,addEventListener:on,
    dispatchEvent(event){events.push(event.type);for(const fn of listeners.get(event.type)||[])fn(event);},
    querySelector(selector){if(selector.includes('data-route="'+route+'"'))return item;return null;},
    querySelectorAll(selector){
      if(selector==='.view')return Object.values(views);
      if(selector==='.side-item'||selector==='.side-item[data-permission]'||selector==='[data-permission-code]')return [item];
      if(selector==='.side-group')return [group];return [];
    }};
  let user={id_SB:7,roles:['Supervisor']},initialized=0;
  const storage=new Map(),win={location:{hash:'#/'+route},scrollY:0,pageYOffset:0,
    sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
    setTimeout(fn,ms){timers.push({fn,ms});return timers.length;},clearTimeout(){},scrollTo(){},addEventListener:on,
    ManttoAuth:{getUser:()=>user,getActorUser:()=>user,isViewingAs:()=>false,apiGet(url){
      let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});requests.push({url,resolve,reject});return promise;
    }},
    ManttoModuleLoader:{ensure:async r=>{moduleLoads.push(r);return true;}},
    ManttoCobranzaCorDashboard:{init(){initialized++;}},
    history:{state:null,replaceState(state,_title,hash){this.state=state;win.location.hash=hash;},pushState(state,_title,hash){this.state=state;win.location.hash=hash;}}};
  const sandbox={window:win,document:doc,CSS:{escape:String},Element:class{},MutationObserver:class{observe(){}},
    console:{error(){},warn(){},log(){}},CustomEvent:class{constructor(type,opts){this.type=type;this.detail=opts?.detail;}}};
  vm.runInNewContext(read('core/router.js'),sandbox);
  vm.runInNewContext(read('core/user-viewer.js'),sandbox);
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const response=(allowed,id=7)=>({data:{usuario_id:id,catalogo:[{
    agrupacion_codigo:route===ROUTE?'COBRANZA':'OPERACION',agrupacion_nombre:route===ROUTE?'Cobranza':'Operación',agrupacion_empresa:route===ROUTE?'CORELLIAN':'UNITED',
    agrupacion_activo:1,modulo_codigo:item.dataset.permission.toUpperCase(),modulo_nombre:route,modulo_ruta_frontend:route,modulo_activo:1,
    id_subelemento_accion:1,codigo_permiso:permission
  }],permisos:[{id_subelemento_accion:1,configurado:true,efectivo:allowed}]}});
  return {win,views,item,requests,timers,moduleLoads,events,emit,tick,response,
    initialized:()=>initialized,logout:()=>{user=null;return emit('mantto:logout');}};
}
test('F5: no restaura por tiempo ni carga el modulo antes de confirmar sesion y permisos',async()=>{
  const f=fixture();await f.emit('DOMContentLoaded');
  for(const t of f.timers.slice())t.fn();
  await f.tick();
  assert.equal(f.moduleLoads.length,0);assert.equal(f.requests.length,0);
  assert.equal(f.win.location.hash,'#/cobranza-dashboard');
  const start=f.emit('mantto:auth-ready');await f.tick();
  assert.equal(f.requests.length,1);assert.equal(f.win.ManttoPermissions.sessionPermissionStatus(),'pending');
  assert.equal(f.item.hidden,true);assert.equal(f.moduleLoads.length,0);assert.equal(f.initialized(),0);
  assert.match(f.views['view-placeholder'].innerHTML,/Validando permisos/);
  assert.doesNotMatch(f.views['view-placeholder'].innerHTML,/Acceso restringido/);
  f.requests[0].resolve(f.response(true));await start;await f.tick();
  assert.equal(f.win.ManttoPermissions.sessionPermissionStatus(),'ready');
  assert.deepEqual(f.moduleLoads,[ROUTE]);assert.equal(f.initialized(),1);
  assert.equal(f.item.hidden,false);assert.equal(f.win.ManttoRouter.getCurrent().route,ROUTE);
  assert.equal(f.events.filter(e=>e==='mantto:permissions-updated').length,1);
});
test('denegacion confirmada nunca inicializa el modulo protegido',async()=>{
  const f=fixture();const start=f.emit('mantto:auth-ready');await f.tick();
  f.requests[0].resolve(f.response(false));await start;await f.tick();
  assert.match(f.views['view-placeholder'].innerHTML,/Acceso restringido/);
  assert.equal(f.initialized(),0);assert.equal(f.moduleLoads.length,0);assert.equal(f.item.hidden,true);
});
test('error de permisos no se presenta como denegacion ni permite abrir el modulo',async()=>{
  const f=fixture();const start=f.emit('mantto:auth-ready');await f.tick();
  f.requests[0].reject(new Error('API no disponible'));await start;await f.tick();
  assert.equal(f.win.ManttoPermissions.sessionPermissionStatus(),'error');
  assert.match(f.views['view-placeholder'].innerHTML,/No fue posible validar los permisos/);
  assert.doesNotMatch(f.views['view-placeholder'].innerHTML,/No tienes permiso/);
  assert.equal(f.moduleLoads.length,0);assert.equal(f.initialized(),0);assert.equal(f.item.hidden,true);
});
test('la espera tambien protege una ruta de Operacion, sin cambio de sus permisos',async()=>{
  const route='operacion-portal-resumen-dia',f=fixture({route});
  const start=f.emit('mantto:auth-ready');await f.tick();assert.equal(f.moduleLoads.length,0);
  f.requests[0].resolve(f.response(true));await start;await f.tick();
  assert.deepEqual(f.moduleLoads,[route]);assert.equal(f.win.ManttoRouter.getCurrent().route,route);
});
test('cerrar sesion durante la espera invalida la respuesta tardia',async()=>{
  const f=fixture();const start=f.emit('mantto:auth-ready');await f.tick();
  await f.logout();f.requests[0].resolve(f.response(true));await start;await f.tick();
  assert.equal(f.win.ManttoPermissions.sessionPermissionStatus(),'cancelled');
  assert.equal(f.win.ManttoPermissions.canNavigate(ROUTE),false);
  assert.equal(f.initialized(),0);assert.equal(f.moduleLoads.includes(ROUTE),false);
});
test('respuesta de otro usuario no libera la ruta',async()=>{
  const f=fixture();const start=f.emit('mantto:auth-ready');await f.tick();
  f.requests[0].resolve(f.response(true,99));await start;await f.tick();
  assert.equal(f.win.ManttoPermissions.sessionPermissionStatus(),'error');
  assert.equal(f.initialized(),0);assert.equal(f.moduleLoads.length,0);
});

test('una ruta offline verificada conserva su acceso local si falla la consulta de permisos',async()=>{
  const route='resumen',f=fixture({route});
  f.win.ManttoOfflineNavigation={canOpenRouteOffline:r=>r===route};
  const start=f.emit('mantto:auth-ready');await f.tick();
  f.requests[0].reject(new Error('Sin conexion'));await start;await f.tick();
  assert.deepEqual(f.moduleLoads,[route]);
  assert.equal(f.win.ManttoPermissions.sessionPermissionStatus(),'error');
});
