'use strict';
// Exportación provisional. No persistimos el archivo ni datos internos.
const ascii=s=>String(s??'').replace(/[^\x20-\x7e\xa0-\xff]/g,'?').replace(/[\\()]/g,'\\$&');
function makePdf(view){
  const lines=['BLT NOW | CEM (formato preliminar)','Cotización: '+view.id_cotizacion+' | '+view.nombre_revision,'Proyecto: '+(view.cotizacion.nombre_proyecto||''),'Cliente: '+(view.cotizacion.cliente||''),'Asesor: '+(view.cotizacion.asesor||''),'','Resultantes autorizadas:'];
  for(const [k,r] of Object.entries(view.resultados)){if(typeof r.valor==='number'&&Number.isFinite(r.valor))lines.push(k+': '+r.valor.toFixed(2)+' '+r.moneda);}
  const fit=lines.flatMap(s=>String(s).match(/.{1,85}/g)||['']).slice(0,43);
  const body='BT /F1 11 Tf 45 780 Td 16 TL\n'+fit.map((s,i)=>(i?'T* ':'')+'('+ascii(s)+') Tj').join('\n')+'\nET';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Length '+Buffer.byteLength(body,'latin1')+' >>\nstream\n'+body+'\nendstream'];
  let pdf='%PDF-1.4\n',offsets=[0];
  objects.forEach((obj,i)=>{offsets.push(Buffer.byteLength(pdf,'latin1'));pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
  const start=Buffer.byteLength(pdf,'latin1');
  pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
  return Buffer.from(pdf,'latin1');
}
module.exports={makePdf};
