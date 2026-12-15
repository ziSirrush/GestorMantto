(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else if(root&&root.document)api.install(root,root.document);
})(typeof window==='object'?window:null,function(){
  'use strict';
  // C01. Mejora progresiva: no sustituir select, no alterar sus opciones,
  // no crear otra fuente de datos y no modificar la logica de cada formulario.
  const RESULT_LIMIT=50;
  const GENERAL=new Set(['home','usuarios','panel-control','help','support-request','soporte-solicitudes','tareas','offline-configuracion']);
  const OPT_OUT='[data-select-search="off"],[data-viewer-mutation="true"],.viewer-readonly-control,[inert]';
  const BLOCKED='[hidden],[aria-hidden="true"],[aria-disabled="true"],'+OPT_OUT;

  function routeAllowed(route){
    const name=String(route||'');
    // United/Nevera y vistas mixtas permanecen sin cambios.
    if(name==='ventas-fotos-mapa'||name.startsWith('cobranza-uni-'))return false;
    return GENERAL.has(name)||/^(?:instalaciones|ventas|logistica)-/.test(name)||
      /^cobranza-(?:dashboard|estados-cuenta|aditivas|facturas|pagos)(?:-|$)/.test(name);
  }
  function normalize(value){
    return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  }
  function optionLabel(option){return String(option.label||option.textContent||option.value||'Sin valor');}
  function optionAllowed(option){
    return Boolean(option&&!option.disabled&&!option.hidden&&option.getAttribute?.('aria-hidden')!=='true'&&
      !option.closest?.('optgroup[disabled],optgroup[hidden]'));
  }
  function matches(select,query='',limit=RESULT_LIMIT){
    const tokens=normalize(query).split(/\s+/).filter(Boolean);
    const items=[];
    let total=0;
    for(const option of Array.from(select?.options||[])){
      if(!optionAllowed(option))continue;
      const value=normalize(optionLabel(option)+' '+option.value);
      if(!tokens.every(token=>value.includes(token)))continue;
      total++;
      if(items.length<limit)items.push(option);
    }
    return {items,total};
  }
  function supports(select){
    return Boolean(select&&select.tagName==='SELECT'&&!select.multiple&&Number(select.size||0)<=1&&
      !select.hidden&&select.getAttribute('aria-hidden')!=='true'&&select.getAttribute('tabindex')!=='-1'&&
      !select.closest(OPT_OUT));
  }
  function enabled(select){
    return supports(select)&&!select.disabled&&!select.matches(':disabled')&&!select.closest(BLOCKED);
  }
  function choose(select,option,EventCtor){
    if(!enabled(select)||!optionAllowed(option))return false;
    const index=Array.from(select.options).indexOf(option);
    if(index<0)return false; // Catálogo reemplazado mientras se buscaba.
    if(index===select.selectedIndex)return true;
    select.selectedIndex=index;
    select.dispatchEvent(new EventCtor('input',{bubbles:true}));
    select.dispatchEvent(new EventCtor('change',{bubbles:true}));
    return true;
  }

  function install(win,doc){
    if(!win.MutationObserver||!win.HTMLDialogElement||typeof win.HTMLDialogElement.prototype.showModal!=='function')return null;
    let view=null,route='',observer=null,frame=0,dialog=null,active=null;
    const controls=new Map();
    const getRoute=()=>String(win.ManttoRouter?.getCurrent?.().route||'');
    function permitted(){
      return Boolean(win.ManttoAuth?.getUser?.()&&!win.ManttoAuth?.isViewingAs?.());
    }
    function live(){
      return Boolean(view?.isConnected&&view.classList.contains('active')&&routeAllowed(route)&&getRoute()===route&&permitted());
    }
    function usable(select){
      return live()&&view.contains(select)&&enabled(select)&&select.getClientRects().length>0&&
        win.getComputedStyle(select).visibility!=='hidden';
    }
    function clearDialog(){
      active=null;
      if(!dialog)return;
      dialog.input.value='';
      dialog.results.replaceChildren();
      dialog.status.textContent='';
      dialog.current.textContent='';
    }
    function closeDialog(){
      clearDialog();
      if(dialog?.node.open)dialog.node.close();
    }
    function make(tag,cls,text){
      const node=doc.createElement(tag);
      if(cls)node.className=cls;
      if(text!=null)node.textContent=text;
      return node;
    }
    function ensureDialog(){
      if(dialog)return dialog;
      const node=make('dialog','mg-select-search-dialog');
      node.setAttribute('aria-label','Buscar en lista desplegable');
      const header=make('div','mg-select-search-header');
      const heading=make('h2','', 'Buscar en lista');
      const close=make('button','mg-select-search-close','Cerrar');
      close.type='button';close.addEventListener('click',closeDialog);
      header.append(heading,close);
      const current=make('p','mg-select-search-current');
      const input=make('input','mg-select-search-input');
      input.type='search';input.placeholder='Buscar por nombre o código';
      input.setAttribute('aria-label','Buscar opción');input.autocomplete='off';
      const status=make('p','mg-select-search-status');
      status.setAttribute('role','status');status.setAttribute('aria-live','polite');
      const results=make('div','mg-select-search-results');
      results.setAttribute('role','group');results.setAttribute('aria-label','Opciones encontradas');
      node.append(header,current,input,status,results);
      input.addEventListener('input',renderResults);
      input.addEventListener('keydown',event=>{
        if(event.key==='ArrowDown'){
          const first=results.querySelector('button');if(first){event.preventDefault();first.focus();}
        }else if(event.key==='Enter'){
          event.preventDefault();
          if(results.childElementCount===1)results.firstElementChild.click();
        }
      });
      node.addEventListener('cancel',event=>{event.preventDefault();closeDialog();});
      node.addEventListener('close',()=>{if(!node.open)clearDialog();});
      doc.body.appendChild(node);
      dialog={node,input,status,results,current};
      return dialog;
    }
    function renderResults(){
      if(!active||!usable(active.select)){closeDialog();return;}
      const select=active.select;
      const {items,total}=matches(select,dialog.input.value);
      const fragment=doc.createDocumentFragment();
      for(const option of items){
        const button=make('button','mg-select-search-option',optionLabel(option));
        button.type='button';
        if(option===select.options[select.selectedIndex]){
          button.classList.add('is-selected');
          button.setAttribute('aria-current','true');
        }
        button.addEventListener('click',()=>{
          // Revalidar identidad, permisos, control y opcion; nunca una copia antigua.
          if(!active||active.select!==select||!usable(select)){closeDialog();return;}
          if(choose(select,option,win.Event))closeDialog();
          else renderResults();
        });
        fragment.appendChild(button);
      }
      dialog.results.replaceChildren(fragment);
      dialog.status.textContent=total===0?'Sin coincidencias':total>items.length?
        'Mostrando '+items.length+' de '+total+' opciones. Refina la búsqueda.':
        total+' opción'+(total===1?'':'es');
    }
    function openSearch(select){
      if(!usable(select))return;
      const popup=ensureDialog();
      closeDialog();
      active={select};
      popup.current.textContent='Selección actual: '+(select.selectedIndex>=0?optionLabel(select.options[select.selectedIndex]):'Sin selección');
      renderResults();
      if(!active)return;
      popup.node.showModal();
      popup.input.focus();
    }
    function removeControl(select){
      const button=controls.get(select);
      if(button)button.remove();
      controls.delete(select);
      if(active?.select===select)closeDialog();
    }
    function reconcile(){
      frame=0;
      if(!live()){detach();return;}
      const available=new Set();
      for(const select of view.querySelectorAll('select')){
        // Los selects invisibles personalizados y las listas multiples se conservan.
        if(!supports(select)||select.disabled||select.matches(':disabled')||
          select.getAttribute('aria-disabled')==='true'||win.getComputedStyle(select).display==='none'||
          matches(select,'',0).total<2)continue;
        available.add(select);
        let button=controls.get(select);
        if(!button){
          button=make('button','mg-select-search-trigger','Buscar');
          button.type='button';
          button.title='Buscar una opción sin sustituir la lista';
          button.setAttribute('aria-haspopup','dialog');
          button.addEventListener('click',event=>{
            event.preventDefault();event.stopPropagation();openSearch(select);
          });
          controls.set(select,button);
        }
        // No envolver ni mover el select original: conserva IDs, CSS y handlers.
        if(select.nextElementSibling!==button)select.insertAdjacentElement('afterend',button);
      }
      for(const select of controls.keys())if(!available.has(select))removeControl(select);
      if(active){
        if(!usable(active.select))closeDialog();
        else renderResults();
      }
    }
    function detach(){
      if(observer){observer.disconnect();observer=null;}
      if(frame){win.cancelAnimationFrame(frame);frame=0;}
      closeDialog();
      for(const select of [...controls.keys()])removeControl(select);
      view=null;route='';
    }
    function schedule(){
      if(!frame)frame=win.requestAnimationFrame(reconcile);
    }
    function hasSelect(node){
      return node?.nodeType===1&&(node.matches('select,option,optgroup')||Boolean(node.querySelector('select')));
    }
    function relevant(record){
      const target=record.target;
      if(record.type==='attributes'){
        return target===view||target.matches?.('select,option,optgroup,fieldset')||
          Boolean(target.querySelector?.('select'));
      }
      if(target.closest?.('select'))return true;
      return [...record.addedNodes,...record.removedNodes].some(hasSelect);
    }
    function activate(){
      const nextRoute=getRoute(),next=doc.querySelector('.view.active');
      if(!permitted()||!routeAllowed(nextRoute)||!next){detach();return;}
      if(next===view&&route===nextRoute){schedule();return;}
      detach();view=next;route=nextRoute;
      observer=new win.MutationObserver(records=>{if(records.some(relevant))schedule();});
      observer.observe(view,{subtree:true,childList:true,attributes:true,
        attributeFilter:['disabled','hidden','aria-disabled','aria-hidden','inert','multiple','size','tabindex','class','style','data-select-search']});
      schedule();
    }
    doc.addEventListener('mantto:navigation',activate);
    doc.addEventListener('mantto:auth-ready',activate);
    doc.addEventListener('mantto:permissions-updated',()=>{closeDialog();activate();});
    doc.addEventListener('mantto:view-user-changed',()=>{detach();activate();});
    doc.addEventListener('mantto:logout',detach);
    doc.addEventListener('mantto:session-expired',detach);
    // Cambiar la lista original conserva su semantica normal y cierra la busqueda.
    doc.addEventListener('change',event=>{if(active?.select===event.target)closeDialog();});
    activate();
    return Object.freeze({activate,detach});
  }
  return Object.freeze({normalize,routeAllowed,matches,optionAllowed,supports,enabled,choose,install});
});
