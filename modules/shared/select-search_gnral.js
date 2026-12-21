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
    // El popover se ancla al select y vive en la capa superior del navegador.
    // Si no está disponible, conservar el desplegable nativo sin botones extra.
    if(!win.MutationObserver||typeof win.HTMLElement?.prototype?.showPopover!=='function')return null;
    let view=null,route='',observer=null,frame=0,popup=null,active=null;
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
    function make(tag,cls,text){
      const node=doc.createElement(tag);
      if(cls)node.className=cls;
      if(text!=null)node.textContent=text;
      return node;
    }
    function focusSelect(select){
      if(select&&usable(select))select.focus({preventScroll:true});
    }
    function closeSearch(restore=false){
      const select=active?.select;
      active=null;
      if(popup){
        if(popup.node.matches(':popover-open'))popup.node.hidePopover();
        popup.input.value='';
        popup.input.removeAttribute('aria-activedescendant');
        popup.input.setAttribute('aria-expanded','false');
        popup.results.replaceChildren();
        popup.status.textContent='';
        popup.node.remove();
        popup=null;
      }
      if(restore)focusSelect(select);
    }
    function updatePosition(){
      if(!active||!popup)return;
      if(!usable(active.select)){closeSearch();return;}
      const rect=active.select.getBoundingClientRect();
      const viewport=win.visualViewport;
      const leftEdge=viewport?.offsetLeft||0,topEdge=viewport?.offsetTop||0;
      const width=viewport?.width||win.innerWidth,height=viewport?.height||win.innerHeight;
      const rightEdge=leftEdge+width,bottomEdge=topEdge+height,gap=4;
      if(rect.bottom<=topEdge||rect.top>=bottomEdge||rect.right<=leftEdge||rect.left>=rightEdge){closeSearch();return;}
      const below=bottomEdge-rect.bottom-gap-8,above=rect.top-topEdge-gap-8;
      const upwards=below<240&&above>below;
      const space=Math.max(0,upwards?above:below);
      const panelWidth=Math.min(Math.max(rect.width,240),Math.max(0,width-16));
      const left=Math.min(Math.max(rect.left,leftEdge+8),rightEdge-panelWidth-8);
      const maxHeight=Math.min(360,Math.max(space,Math.min(160,height-16)));
      Object.assign(popup.node.style,{left:left+'px',width:panelWidth+'px',maxHeight:maxHeight+'px',
        top:upwards&&space>=maxHeight?'auto':Math.max(topEdge+8,Math.min(upwards?rect.top-gap-maxHeight:rect.bottom+gap,bottomEdge-8-maxHeight))+'px',
        bottom:upwards&&space>=maxHeight?(win.innerHeight-rect.top+gap)+'px':'auto'});
    }
    function makePopup(select){
      const node=make('div','mg-select-search-popup');
      node.setAttribute('popover','manual');
      const search=make('div','mg-select-search-field');
      const input=make('input','mg-select-search-input');
      input.type='search';input.placeholder='Buscar opción';input.autocomplete='off';
      input.setAttribute('aria-label','Buscar opción');
      input.setAttribute('role','combobox');
      input.setAttribute('aria-autocomplete','list');
      input.setAttribute('aria-controls','mg-select-search-list');
      input.setAttribute('aria-expanded','true');
      search.appendChild(input);
      const status=make('p','mg-select-search-status');
      status.setAttribute('role','status');status.setAttribute('aria-live','polite');
      const results=make('div','mg-select-search-results');
      results.id='mg-select-search-list';results.setAttribute('role','listbox');
      results.setAttribute('aria-label','Opciones de la lista');
      node.append(search,results,status);
      input.addEventListener('input',event=>{
        event.stopPropagation();if(!active)return;
        active.limit=RESULT_LIMIT;active.index=-1;renderResults(false);
      });
      input.addEventListener('keydown',event=>{
        if(!active)return;
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          event.preventDefault();event.stopPropagation();
          const next=active.index+(event.key==='ArrowDown'?1:-1);
          if(next>=active.items.length&&active.items.length<active.total){
            active.limit+=RESULT_LIMIT;renderResults(true);
          }
          highlight(Math.max(0,Math.min(next,active.items.length-1)),true);
        }else if(event.key==='Enter'){
          event.preventDefault();event.stopPropagation();
          if(active.items[active.index])commitOption(active.items[active.index]);
        }else if(event.key==='Tab'){
          // Regresar al select para continuar el orden natural del formulario.
          closeSearch(true);
        }
      });
      results.addEventListener('scroll',()=>{
        if(!active||active.items.length>=active.total)return;
        if(results.scrollTop+results.clientHeight>=results.scrollHeight-24){
          active.limit+=RESULT_LIMIT;renderResults(true);
        }
      });
      // El popup no forma parte de un label/form; dentro de un dialog modal
      // permanece en su mismo contexto interactivo.
      (select.closest('dialog[open]')||view).appendChild(node);
      return {node,input,status,results};
    }
    function highlight(index,scroll=false){
      if(!active||!popup)return;
      active.index=active.items.length?index:-1;
      for(let i=0;i<popup.results.children.length;i++){
        const option=popup.results.children[i];
        option.classList.toggle('is-active',i===active.index);
      }
      const current=popup.results.children[active.index];
      if(current){
        popup.input.setAttribute('aria-activedescendant',current.id);
        if(scroll)current.scrollIntoView({block:'nearest'});
      }else popup.input.removeAttribute('aria-activedescendant');
    }
    function commitOption(option){
      const select=active?.select;
      if(!select||!usable(select)){closeSearch();return;}
      if(choose(select,option,win.Event)){
        closeSearch();focusSelect(select);
      }else renderResults(false);
    }
    function renderResults(preserve=false){
      if(!active||!usable(active.select)){closeSearch();return;}
      const select=active.select,previous=active.items[active.index],scroll=popup.results.scrollTop;
      const {items,total}=matches(select,popup.input.value,active.limit);
      active.items=items;active.total=total;
      const fragment=doc.createDocumentFragment();
      items.forEach((option,index)=>{
        const button=make('button','mg-select-search-option',optionLabel(option));
        button.type='button';button.tabIndex=-1;button.id='mg-select-search-option-'+index;
        button.setAttribute('role','option');
        const selected=option===select.options[select.selectedIndex];
        button.setAttribute('aria-selected',String(selected));
        if(selected)button.classList.add('is-selected');
        // Evitar perder el foco del buscador antes de seleccionar con ratón.
        button.addEventListener('mousedown',event=>event.preventDefault());
        button.addEventListener('click',()=>commitOption(option));
        fragment.appendChild(button);
      });
      popup.results.replaceChildren(fragment);
      popup.results.scrollTop=preserve?scroll:0;
      const preferred=preserve?items.indexOf(previous):items.indexOf(select.options[select.selectedIndex]);
      highlight(preferred>=0?preferred:0);
      popup.status.textContent=total===0?'Sin coincidencias':total>items.length?
        'Mostrando '+items.length+' de '+total+' opciones':
        total+' opción'+(total===1?'':'es');
      updatePosition();
    }
    function openSearch(select){
      if(!usable(select))return false;
      if(active?.select===select)return true;
      closeSearch();
      popup=makePopup(select);
      active={select,limit:RESULT_LIMIT,index:-1,items:[],total:0};
      try{
        popup.node.showPopover();
      }catch(_error){closeSearch();return false;}
      renderResults();
      if(!active)return false;
      popup.input.focus({preventScroll:true});
      return true;
    }
    function addControl(select){
      let closedByPointer=false;
      const pointer=event=>{
        closedByPointer=false;
        if(event.defaultPrevented||event.button!==0||!usable(select))return;
        if(active?.select===select){
          // La segunda pulsación cierra la lista como un select nativo.
          closedByPointer=true;event.preventDefault();closeSearch(true);return;
        }
        if(openSearch(select))event.preventDefault();
      };
      const click=event=>{
        // El click posterior al pointerdown no debe volver a abrir el panel.
        if(closedByPointer&&event.detail!==0){
          closedByPointer=false;event.preventDefault();return;
        }
        closedByPointer=false;
        if(!event.defaultPrevented&&usable(select)&&openSearch(select))event.preventDefault();
      };
      select.addEventListener('pointerdown',pointer);
      select.addEventListener('click',click);
      controls.set(select,()=>{select.removeEventListener('pointerdown',pointer);
        select.removeEventListener('click',click);});
    }
    function removeControl(select){
      controls.get(select)?.();
      controls.delete(select);
      if(active?.select===select)closeSearch();
    }
    function reconcile(){
      frame=0;
      if(!live()){detach();return;}
      const available=new Set();
      for(const select of view.querySelectorAll('select')){
        // Los selects invisibles personalizados y las listas multiples se conservan.
        if(!enabled(select)||win.getComputedStyle(select).display==='none'||matches(select,'',0).total<2)continue;
        available.add(select);
        if(!controls.has(select))addControl(select);
      }
      for(const select of controls.keys())if(!available.has(select))removeControl(select);
      if(active){
        if(!usable(active.select))closeSearch();
        else renderResults(true);
      }
    }
    function detach(){
      if(observer){observer.disconnect();observer=null;}
      if(frame){win.cancelAnimationFrame(frame);frame=0;}
      closeSearch();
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
      if(popup?.node.contains(target))return false;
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
        attributeFilter:['disabled','hidden','aria-disabled','aria-hidden','inert','multiple','size','tabindex','class','style','data-select-search','data-viewer-mutation']});
      schedule();
    }
    function outside(event){
      if(active&&event.target!==active.select&&!popup?.node.contains(event.target))closeSearch();
    }
    doc.addEventListener('pointerdown',outside,true);
    doc.addEventListener('focusin',outside,true);
    // Transferir foco al buscador no equivale a salir del editor: un select
    // nativo conserva el foco al desplegarse. Proteger solo esta transición
    // para los editores que cierran/guardan al recibir blur o focusout.
    function internalBlur(event){
      if(active&&event.target===active.select&&popup?.node.contains(event.relatedTarget)){
        event.stopImmediatePropagation();
      }
    }
    doc.addEventListener('blur',internalBlur,true);
    doc.addEventListener('focusout',internalBlur,true);
    doc.addEventListener('keydown',event=>{
      if(active&&event.key==='Escape'){
        event.preventDefault();event.stopImmediatePropagation();closeSearch(true);return;
      }
      const select=event.target;
      if(!event.defaultPrevented&&controls.has(select)&&!event.ctrlKey&&!event.metaKey&&
        ['ArrowDown','ArrowUp',' ','Enter','F4'].includes(event.key)&&openSearch(select)){
        event.preventDefault();event.stopImmediatePropagation();
      }
    },true);
    doc.addEventListener('scroll',event=>{
      if(active&&!popup?.node.contains(event.target))updatePosition();
    },true);
    win.addEventListener('resize',updatePosition);
    win.visualViewport?.addEventListener('resize',updatePosition);
    win.visualViewport?.addEventListener('scroll',updatePosition);
    doc.addEventListener('mantto:navigation',activate);
    doc.addEventListener('mantto:auth-ready',activate);
    doc.addEventListener('mantto:permissions-updated',()=>{closeSearch();activate();});
    doc.addEventListener('mantto:view-user-changed',()=>{detach();activate();});
    doc.addEventListener('mantto:logout',detach);
    doc.addEventListener('mantto:session-expired',detach);
    doc.addEventListener('change',event=>{if(active?.select===event.target)closeSearch();});
    activate();
    return Object.freeze({activate,detach});
  }
  return Object.freeze({normalize,routeAllowed,matches,optionAllowed,supports,enabled,choose,install});
});
