'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const html=read('index.html'),router=read('core/router.js'),viewer=read('core/user-viewer.js');
const specs=[
  {
    "key": "OPERACION_PORTAL_RESUMEN_DEL_DIA",
    "route": "operacion-portal-resumen-dia",
    "title": "Resumen del día (Portal)",
    "code": "OPERACION_PORTAL_RESUMEN_DEL_DIA_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  },
  {
    "key": "OPERACION_PORTAL_ALERTAS_PRIORITARIAS",
    "route": "operacion-portal-alertas-prioritarias",
    "title": "Alertas prioritarias (Portal)",
    "code": "OPERACION_PORTAL_ALERTAS_PRIORITARIAS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  },
  {
    "key": "OPERACION_PORTAL_EQUIPOS_DETENIDOS",
    "route": "operacion-portal-equipos-detenidos",
    "title": "Equipos detenidos (Portal)",
    "code": "OPERACION_PORTAL_EQUIPOS_DETENIDOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  },
  {
    "key": "OPERACION_PORTAL_EQUIPOS_CRITICOS",
    "route": "operacion-portal-equipos-criticos",
    "title": "Equipos críticos (Portal)",
    "code": "OPERACION_PORTAL_EQUIPOS_CRITICOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  },
  {
    "key": "OPERACION_PORTAL_TICKETS_ABIERTOS",
    "route": "operacion-portal-tickets-abiertos",
    "title": "Tickets abiertos (Portal)",
    "code": "OPERACION_PORTAL_TICKETS_ABIERTOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  },
  {
    "key": "OPERACION_PORTAL_INFOGRAFIAS",
    "route": "operacion-portal-infografias",
    "title": "Infografías (Portal)",
    "code": "OPERACION_PORTAL_INFOGRAFIAS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  }
];

const pendingSpecs=[
  {
    "group": "OPERACION",
    "key": "OPERACION_PORTAL_MANTENIMIENTOS",
    "route": "operacion-portal-mantenimientos",
    "title": "Mantenimientos (Portal)",
    "code": "OPERACION_PORTAL_MANTENIMIENTOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  },
  {
    "group": "PORTAFOLIO",
    "key": "PORTAFOLIO_PORTAL_MOVIMIENTOS_PORTAFOLIO",
    "route": "portafolio-portal-movimientos-portafolio",
    "title": "Movimientos portafolio (Portal)",
    "code": "PORTAFOLIO_PORTAL_MOVIMIENTOS_PORTAFOLIO_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  },
  {
    "group": "PORTAFOLIO",
    "key": "PORTAFOLIO_PORTAL_PORTAFOLIO_ACTUAL",
    "route": "portafolio-portal-portafolio-actual",
    "title": "Portafolio actual (Portal)",
    "code": "PORTAFOLIO_PORTAL_PORTAFOLIO_ACTUAL_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  },
  {
    "group": "PORTAFOLIO",
    "key": "PORTAFOLIO_PORTAL_BUSCADOR_GLOBAL",
    "route": "portafolio-portal-buscador-global",
    "title": "Buscador Global (Portal)",
    "code": "PORTAFOLIO_PORTAL_BUSCADOR_GLOBAL_ACCESO_VISUAL_MODULO.ACCESO_VISUAL"
  }
];

function fixture(grants=[],options={}){
  const list=options.specs||specs;
  const cls=()=>{const values=new Set();return {add(v){values.add(v);},remove(v){values.delete(v);},
    contains(v){return values.has(v);},toggle(v,on){if(on)values.add(v);else values.delete(v);}};};
  const groups=Object.fromEntries(['OPERACION','PORTAFOLIO'].map(code=>[code,{
    dataset:{group:code.toLowerCase()},classList:cls(),hidden:true,
    querySelector(){return null;},querySelectorAll(selector){return selector==='.side-item'?items.filter(item=>item.closest('.side-group')===this):[];}
  }]));
  const items=list.map(s=>({hidden:true,classList:cls(),dataset:{route:s.route,permission:s.key.toLowerCase(),permissionCode:s.code},
    closest(selector){return selector==='.side-group'?groups[s.group||'OPERACION']:null;},matches(selector){return selector==='.side-item[data-permission]';},setAttribute(){}}));
  const view=()=>({classList:cls(),style:{},innerHTML:'',scrollTop:0,setAttribute(){},removeAttribute(){},querySelectorAll(){return [];}});
  const views=Object.fromEntries(['home','placeholder',...list.map(s=>s.route)].map(r=>['view-'+r,view()]));
  const catalog=options.missing?[]:list.map((s,i)=>({
    id_subelemento_accion:i+1,agrupacion_codigo:s.group||'OPERACION',agrupacion_nombre:s.group==='PORTAFOLIO'?'Portafolio':'Operación',
    agrupacion_empresa:'United Elevadores',agrupacion_activo:1,modulo_codigo:s.key,
    modulo_nombre:s.title,modulo_ruta_frontend:s.route,modulo_activo:options.inactive===i?0:1,
    modulo_interno_visual:0,codigo_permiso:s.code
  }));
  catalog.push({id_subelemento_accion:99,agrupacion_codigo:'PORTAL_BLT_JF',agrupacion_empresa:'United Elevadores',
    agrupacion_activo:1,modulo_activo:1,codigo_permiso:'PORTAL_BLT_JF_EQUIPOS_CRITICOS_ACCESO_VISUAL_MODULO.ACCESO_VISUAL'});
  const document={body:{classList:cls()},getElementById:id=>views[id]||null,
    querySelector(selector){if(selector==='.view.active')return Object.values(views).find(v=>v.classList.contains('active'))||null;
      if(selector.includes('[data-route='))return items.find(e=>selector.includes('data-route="'+e.dataset.route+'"'))||null;return null;},
    querySelectorAll(selector){if(selector==='.view')return Object.values(views);
      if(['.side-item','.side-item[data-permission]','[data-permission-code]'].includes(selector))return items;
      if(selector==='.side-group')return Object.values(groups);return [];},addEventListener(){},dispatchEvent(){}};
  const user={id_SB:11,rol:'Supervisor',roles:['Supervisor']};
  const window={ManttoAuth:{getUser:()=>user,getActorUser:()=>user,isViewingAs:()=>false,
    apiGet:async()=>({data:{usuario_id:11,catalogo:catalog,permisos:[
      ...list.map((_,i)=>({id_subelemento_accion:i+1,configurado:true,efectivo:grants.includes(i)})),
      {id_subelemento_accion:99,configurado:true,efectivo:true}
    ]}})},location:{hash:''},setTimeout(){},clearTimeout(){},scrollTo(){},addEventListener(){}};
  const sandbox={window,document,console,CSS:{escape:String},Element:class{},
    MutationObserver:class{observe(){}},CustomEvent:class{}};
  vm.runInNewContext(viewer,sandbox);
  vm.runInNewContext(router,sandbox);
  return {window,views,items,init:()=>window.ManttoUserViewer.init()};
}

test('siete entradas Portal y contenedores independientes dentro de Operación',()=>{
  const group=html.split('<section class="side-group" data-group="operacion">')[1].split('</section>')[0];
  assert.equal((group.match(/data-route="operacion-portal-/g)||[]).length,7);
  assert.equal((group.match(/class="side-item"/g)||[]).length,14);
  const jf=html.split('<section class="side-group" data-company="UNITED" data-group="portal-blt-jf">')[1].split('</section>')[0];
  assert.equal((jf.match(/class="side-item"/g)||[]).length,9);
  for(const s of specs){
    const button=group.split('\n').find(line=>line.includes('data-route="'+s.route+'"'));
    assert.ok(button);
    assert.ok(button.includes('data-permission-code="'+s.code+'"'));
    assert.ok(button.includes('data-permission="'+s.key.toLowerCase()+'"'));
    assert.ok(button.includes('type="button" hidden'));
    assert.ok(button.includes('<b>'+s.title+'</b>'));
    assert.equal(html.split('id="view-'+s.route+'"').length,2);
    assert.ok(router.includes("'"+s.route+"':'"+s.title+"'"));
  }
  assert.match(read('service-worker.js'),/20261130-operacion-portal-sidebar-v001/);
});
test('sin catálogo o con permiso JF solamente las seis rutas quedan bloqueadas',async()=>{
  for(const options of [{},{missing:true}]){
    const f=fixture([],options);
    for(const s of specs)assert.equal(f.window.ManttoPermissions.canNavigate(s.route),false);
    await f.init();
    for(let i=0;i<specs.length;i++){
      const s=specs[i];assert.equal(f.items[i].hidden,true);
      assert.equal(f.window.ManttoPermissions.canNavigate(s.route),false);
      await f.window.ManttoRouter.go(s.route);
      assert.equal(f.views['view-placeholder'].classList.contains('active'),true);
      assert.match(f.views['view-placeholder'].innerHTML,/Acceso restringido/);
      assert.equal(f.views['view-'+s.route].classList.contains('active'),false);
    }
  }
});
test('cada permiso habilita exclusivamente su contenedor; módulo inactivo permanece bloqueado',async()=>{
  for(let i=0;i<specs.length;i++){
    const f=fixture([i]);await f.init();
    for(let j=0;j<specs.length;j++){
      assert.equal(f.items[j].hidden,j!==i);
      assert.equal(f.window.ManttoPermissions.canNavigate(specs[j].route),j===i);
    }
    const s=specs[i];await f.window.ManttoRouter.go(s.route);
    const active=f.views['view-'+s.route];
    assert.equal(active.classList.contains('active'),true);
    assert.ok(active.innerHTML.includes(s.title));
    assert.match(active.innerHTML,/no disponible/);
    const inactive=fixture([i],{inactive:i});await inactive.init();
    assert.equal(inactive.window.ManttoPermissions.canNavigate(s.route),false);
    await inactive.window.ManttoRouter.go(s.route);
    assert.match(inactive.views['view-placeholder'].innerHTML,/Acceso restringido/);
  }
});

test('cuatro módulos Portal pendientes: entradas, grupos, permisos exactos y contenedores',()=>{
  for(const s of pendingSpecs){
    const group=html.split('<section class="side-group" data-group="'+s.group.toLowerCase()+'">')[1].split('</section>')[0];
    const button=group.split('\n').find(line=>line.includes('data-route="'+s.route+'"'));
    assert.ok(button);
    assert.ok(button.includes('data-permission-code="'+s.code+'"'));
    assert.ok(button.includes('data-permission="'+s.key.toLowerCase()+'"'));
    assert.ok(button.includes('type="button" hidden'));
    assert.ok(button.includes('<b>'+s.title+'</b>'));
    assert.equal(html.split('id="view-'+s.route+'"').length,2);
    assert.ok(router.includes("'"+s.route+"':'"+s.title+"'"));
  }
  assert.match(read('service-worker.js'),/20261216-portal-pendientes-v001/);
});

test('nuevas rutas: acceso individual, fail-closed y ningún iframe ni pase',async()=>{
  for(let i=0;i<pendingSpecs.length;i++){
    const s=pendingSpecs[i];
    for(const opts of [{},{inactive:i},{missing:true}]){
      const f=fixture([i],{...opts,specs:pendingSpecs});
      let portalInitCalls=0;
      f.window.ManttoPortalBltJf={init(){portalInitCalls++;throw new Error('No se debe iniciar el portal');}};
      for(const pending of pendingSpecs)assert.equal(f.window.ManttoPermissions.canNavigate(pending.route),false);
      await f.init();
      for(let j=0;j<pendingSpecs.length;j++){
        const allowed=i===j&&!opts.missing&&opts.inactive!==i;
        assert.equal(f.items[j].hidden,!allowed);
        assert.equal(f.window.ManttoPermissions.canNavigate(pendingSpecs[j].route),allowed);
        await f.window.ManttoRouter.go(pendingSpecs[j].route);
        if(allowed){
          const active=f.views['view-'+pendingSpecs[j].route];
          assert.equal(active.classList.contains('active'),true);
          assert.ok(active.innerHTML.includes(pendingSpecs[j].title));
          assert.match(active.innerHTML,/Contenido pendiente de integrar/);
          assert.doesNotMatch(active.innerHTML,/<iframe/i);
        }else{
          assert.equal(f.views['view-placeholder'].classList.contains('active'),true);
          assert.match(f.views['view-placeholder'].innerHTML,/Acceso restringido/);
          assert.equal(f.views['view-'+pendingSpecs[j].route].classList.contains('active'),false);
        }
      }
      assert.equal(portalInitCalls,0);
    }
  }
});
