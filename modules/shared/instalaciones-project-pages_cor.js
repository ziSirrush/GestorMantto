(function(){
  'use strict';
  // La UI conserva páginas de 30. La precarga agrupa hasta 300 proyectos por
  // solicitud para no recalcular el universo SQL una vez por cada página visual.
  function create_cor(fetchPage, pageSize=30, backgroundSize=300){
    let generation=0,key='',pages=new Map(),pending=new Map(),total=null,scope=null,background=null;
    const batchPages=Math.max(1,Math.floor(backgroundSize/pageSize));
    function reset(nextKey){
      generation++;key=nextKey;pages=new Map();pending=new Map();total=null;scope=null;background=null;
    }
    function fetchRange(offset,limit,metadata){
      const started=generation,requests=pending,queryKey=key;
      const offsets=Array.from({length:Math.ceil(limit/pageSize)},(_,i)=>offset+i*pageSize);
      let job;
      job=Promise.resolve().then(()=>fetchPage(queryKey,offset,metadata,limit)).then(response=>{
        if(started!==generation)throw new Error('Consulta de proyectos reemplazada.');
        if(!Array.isArray(response?.data)||!Number.isSafeInteger(Number(response.total))||
          Number(response.total)<0||Number(response.offset)!==offset||Number(response.limit)!==limit||
          response.data.length>limit)throw new Error('Respuesta de paginación inválida.');
        if(scope!==null&&scope!==response.scope_signature)throw new Error('El alcance de proyectos cambió; actualiza la consulta.');
        scope=response.scope_signature;total=Number(response.total);
        // Guardar únicamente páginas completas del resultado, incluida la última.
        for(const pageOffset of offsets){
          if(pageOffset>=total&&pageOffset!==offset)break;
          const index=pageOffset-offset;
          const data=response.data.slice(index,index+pageSize);
          const expected=Math.max(0,Math.min(pageSize,total-pageOffset));
          if(data.length!==expected)throw new Error('La página llegó incompleta; actualiza la consulta.');
          pages.set(pageOffset,{...response,data,offset:pageOffset,limit:pageSize});
        }
        return response;
      }).finally(()=>{for(const pageOffset of offsets)if(requests.get(pageOffset)===job)requests.delete(pageOffset);});
      for(const pageOffset of offsets)requests.set(pageOffset,job);
      return job;
    }
    function request(offset,metadata=false){
      if(!metadata&&pages.has(offset))return Promise.resolve(pages.get(offset));
      const existing=pending.get(offset);
      return (existing||fetchRange(offset,pageSize,metadata)).then(()=>{
        const page=pages.get(offset);
        if(!page)throw new Error('La consulta de proyectos cambió.');
        return page;
      });
    }
    function prefetch(){
      if(background)return background;
      const started=generation;
      let task;
      task=(async()=>{
        for(let offset=0;started===generation&&total!==null&&offset<total;){
          if(pages.has(offset)){offset+=pageSize;continue;}
          if(pending.has(offset)){await request(offset);offset+=pageSize;continue;}
          let size=pageSize;
          while(size<pageSize*batchPages&&offset+size<total&&
                !pages.has(offset+size)&&!pending.has(offset+size))size+=pageSize;
          await fetchRange(offset,size,false);
          offset+=size;
        }
        return started===generation;
      })().catch(error=>{
        if(started===generation)console.warn('[INSTALACIONES] Precarga interrumpida:',error.message||error);
        return false;
      }).finally(()=>{if(background===task)background=null;});
      background=task;return task;
    }
    return Object.freeze({reset,request,prefetch});
  }
  window.ManttoInstalacionesProjectPages_cor=Object.freeze({create:create_cor});
})();
