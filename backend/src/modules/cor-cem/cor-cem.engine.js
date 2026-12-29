'use strict';

// DSL de CEM: datos, AST y funciones permitidas. No eval, Function ni ejecución de JS de usuario.
const CELL = /^[A-Z]{1,3}[1-9][0-9]{0,5}$/;
const CODE = /^[A-Z][A-Z0-9_]{0,99}$/;
const FUNCTIONS = Object.freeze({
  REF:[1,1], N:[1,1], EQ:[2,2], NE:[2,2], LT:[2,2], GT:[2,2], LE:[2,2], GE:[2,2],
  IFX:[3,3], IF:[3,3], ANDX:[1,100], AND:[1,100], ORX:[1,100], OR:[1,100],
  CAT:[1,100], ROUNDUP:[2,2], ROUNDDOWN:[2,2], ROUND:[2,2], SUM:[1,100], MAXX:[1,100],
  MAX:[1,100], MIN:[1,100], VLOOKUP:[3,3], RANGE:[2,2], UPLUS:[1,1], FLOOR:[1,1], ABS:[1,1],
  VAL:[1,2]
});
class CemFormulaError extends Error {
  constructor(code, message) { super(message); this.code=code; }
}
const err=(code,msg)=>{throw new CemFormulaError(code,msg);};
function colNum(c){let n=0;for(const ch of c)n=n*26+ch.charCodeAt(0)-64;return n;}
function numCol(n){let s='';while(n>0){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
function coord(c){if(typeof c!=='string'||!CELL.test(c))err('CEM_DSL_REF','Referencia de celda inválida.');const m=c.match(/^([A-Z]+)(\d+)$/);return [colNum(m[1]),Number(m[2])];}
function range(a,b){const [x,y]=coord(a),[u,v]=coord(b);if((Math.abs(x-u)+1)*(Math.abs(y-v)+1)>10000)err('CEM_DSL_LIMITE','Rango demasiado grande.');return {kind:'range',a,b};}
function* cells(r){const [x,y]=coord(r.a),[u,v]=coord(r.b);for(let i=Math.min(y,v);i<=Math.max(y,v);i++)for(let j=Math.min(x,u);j<=Math.max(x,u);j++)yield numCol(j)+i;}
function tokenize(source){
  if(typeof source!=='string'||source.length<1||source.length>4096)err('CEM_DSL_SINTAXIS','Longitud de fórmula inválida.');
  const tokens=[];let i=0;
  while(i<source.length){
    if(/\s/.test(source[i])){i++;continue;}
    const rest=source.slice(i);let m;
    if((m=rest.match(/^"(?:[^"\\\r\n]|\\["\\/bfnrt]|\\u[0-9a-fA-F]{4})*"/))){
      let value;try{value=JSON.parse(m[0]);}catch{err('CEM_DSL_SINTAXIS','Texto inválido.');}
      tokens.push({type:'literal',value});i+=m[0].length;
    }else if((m=rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/))){
      const value=Number(m[0]);if(!Number.isFinite(value))err('CEM_DSL_SINTAXIS','Número inválido.');tokens.push({type:'literal',value});i+=m[0].length;
    }else if((m=rest.match(/^[A-Za-z_][A-Za-z0-9_]{0,99}/))){
      const name=m[0].toUpperCase();tokens.push(['TRUE','FALSE','NULL'].includes(name)?{type:'literal',value:name==='TRUE'?true:name==='FALSE'?false:null}:{type:'id',value:name});i+=m[0].length;
    }else if((m=rest.match(/^(?:<=|>=|!=|==|<>|[+\-*/(),<>=])/))){
      tokens.push({type:m[0]});i+=m[0].length;
    }else err('CEM_DSL_SINTAXIS','Carácter u operación no permitida.');
    if(tokens.length>1024)err('CEM_DSL_LIMITE','Fórmula demasiado compleja.');
  }
  tokens.push({type:'eof'});return tokens;
}
function compile(source){
  const tokens=tokenize(source);let p=0,depth=0;const refs=new Set(),lookups=new Set(),ranges=[];
  const peek=()=>tokens[p], take=t=>{const v=peek();if(v.type!==t)err('CEM_DSL_SINTAXIS','Expresión incompleta.');p++;return v;};
  const precedence={'=':1,'==':1,'!=':1,'<>':1,'<':1,'>':1,'<=':1,'>=':1,'+':2,'-':2,'*':3,'/':3};
  function primary(){
    if(++depth>80)err('CEM_DSL_LIMITE','Anidación excesiva.');
    let n;const t=peek();
    if(t.type==='literal'){p++;n={type:'literal',value:t.value};}
    else if(t.type==='+'||t.type==='-'){p++;n={type:'unary',op:t.type,value:primary()};}
    else if(t.type==='('){p++;n=expression(0);take(')');}
    else if(t.type==='id'){
      p++;const name=t.value;
      if(peek().type!=='('){if(!CODE.test(name))err('CEM_DSL_REF','Identificador inválido.');refs.add(name);n={type:'ref',key:name};}
      else{
        if(!Object.hasOwn(FUNCTIONS,name))err('CEM_DSL_FUNCION','Función no autorizada: '+name);
        p++;const args=[];if(peek().type!==')'){do{args.push(expression(0));if(peek().type!==',')break;p++;}while(true);}take(')');
        const [min,max]=FUNCTIONS[name];if(args.length<min||args.length>max)err('CEM_DSL_ARGUMENTOS','Argumentos inválidos: '+name);
        if(name==='REF'){
          if(args[0].type!=='literal'||typeof args[0].value!=='string'||!CODE.test(args[0].value))err('CEM_DSL_REF','REF requiere una clave literal permitida.');
          refs.add(args[0].value);
        }
        if(name==='RANGE'){
          if(args.some(x=>x.type!=='literal'))err('CEM_DSL_REF','RANGE requiere coordenadas literales.');
          const r=range(args[0].value,args[1].value);ranges.push(r);
        }
        if(name==='VAL'){
          if(args[0].type!=='literal'||typeof args[0].value!=='string'||!CODE.test(args[0].value))err('CEM_DSL_REF','VAL requiere código literal.');
          lookups.add(args[0].value);
        }
        n={type:'call',name,args};
      }
    }else err('CEM_DSL_SINTAXIS','Se esperaba un valor.');
    depth--;return n;
  }
  function expression(min){let n=primary();while((precedence[peek().type]||0)>min){const op=peek().type;p++;n={type:'binary',op,left:n,right:expression(precedence[op])};}return n;}
  const ast=expression(0);take('eof');return {ast,refs:[...refs],lookups:[...lookups],ranges};
}
function numeric(x){if(x===null||x===undefined||x==='')return 0;if(typeof x==='boolean')return x?1:0;if(typeof x==='number')return x;if(typeof x==='string'){const t=x.trim();return t===''?0:Number(t);}return NaN;}
function cmp(a,b){
  const blank=v=>v===null||v===undefined;
  if(blank(a)&&blank(b))return 0;
  if(blank(a)){if(typeof b==='number')return b===0?0:0<b?-1:1;if(typeof b==='string')return b===''?0:-1;if(typeof b==='boolean')return b?-1:0;}
  if(blank(b))return -cmp(b,a);
  const rank=v=>typeof v==='number'?0:typeof v==='string'?1:2;
  if(typeof a!==typeof b)return rank(a)<rank(b)?-1:1;
  if(typeof a==='string'){a=a.toLowerCase();b=b.toLowerCase();}
  return a===b?0:a<b?-1:1;
}
const truth=v=>v===null||v===undefined||v===''?false:typeof v==='number'?v!==0:Boolean(v);
const scalar=v=>v===null||['boolean','string','number'].includes(typeof v);
function rounding(kind,x,d){
  x=numeric(x);d=numeric(d);if(!Number.isInteger(d)||Math.abs(d)>15)return NaN;
  const f=10**d;let n;if(kind==='ROUNDUP')n=Math.ceil(Math.abs(x)*f-1e-9)/f;else if(kind==='ROUNDDOWN')n=Math.floor(Math.abs(x)*f+1e-9)/f;else n=Math.round(Math.abs(x)*f)/f;
  return x<0?-n:n;
}
function makeEngine({constants=new Map(),formulas=new Map(),inputs=new Map(),aliases=new Map(),denied=new Set(),lookup=()=>err('CEM_DSL_LOOKUP','Valor no disponible.'),maxOperations=4000000}={}){
  const cache=new Map(),running=new Set(),used=new Set();let ops=0;
  function tick(){if(++ops>maxOperations)err('CEM_DSL_LIMITE','Límite de operaciones excedido.');}
  function get(key){
    tick();key=aliases.get(key)||key;if(denied.has(key))err('CEM_DSL_DENEGADO','Valor no permitido por el perfil.');if(cache.has(key))return cache.get(key);
    if(running.has(key))err('CEM_DSL_CICLO','Dependencia circular.');
    if(running.size>=1000)err('CEM_DSL_LIMITE','Profundidad de dependencias excedida.');
    used.add(key);let value;
    if(inputs.has(key))value=inputs.get(key);
    else if(formulas.has(key)){running.add(key);try{value=evaluate(formulas.get(key).ast);}finally{running.delete(key);}}
    else if(constants.has(key))value=constants.get(key);
    else if(CELL.test(key))value=null;
    else err('CEM_DSL_REF','Referencia no encontrada.');
    if(!scalar(value))err('CEM_DSL_TIPO','Valor no escalar.');
    cache.set(key,value);return value;
  }
  function evaluate(n){
    tick();
    if(n.type==='literal')return n.value;
    if(n.type==='ref')return get(n.key);
    if(n.type==='unary'){const a=numeric(evaluate(n.value));return n.op==='-'?-a:a;}
    if(n.type==='binary'){
      const a=evaluate(n.left),b=evaluate(n.right);switch(n.op){case '+':return numeric(a)+numeric(b);case '-':return numeric(a)-numeric(b);case '*':return numeric(a)*numeric(b);case '/':return numeric(a)/numeric(b);case '=':case '==':return cmp(a,b)===0;case '!=':case '<>':return cmp(a,b)!==0;case '<':return cmp(a,b)<0;case '>':return cmp(a,b)>0;case '<=':return cmp(a,b)<=0;case '>=':return cmp(a,b)>=0;default:err('CEM_DSL_SINTAXIS','Operador inválido.');}
    }
    const {name,args}=n;
    // IF es perezoso: no se evalúa la rama no seleccionada.
    if(name==='IFX'||name==='IF')return evaluate(truth(evaluate(args[0]))?args[1]:args[2]);
    const v=args.map(evaluate);
    switch(name){
      case 'REF':return get(v[0]);
      case 'VAL':return lookup(v[0],v.length===2?String(v[1]):'GENERAL');
      case 'N':return numeric(v[0]);
      case 'UPLUS':return v[0]===null||v[0]===undefined?0:v[0];
      case 'EQ':return cmp(v[0],v[1])===0;case 'NE':return cmp(v[0],v[1])!==0;case 'LT':return cmp(v[0],v[1])<0;case 'GT':return cmp(v[0],v[1])>0;case 'LE':return cmp(v[0],v[1])<=0;case 'GE':return cmp(v[0],v[1])>=0;
      case 'AND':case 'ANDX':return v.every(truth);
      case 'OR':case 'ORX':return v.some(truth);
      case 'CAT':return v.map(x=>x===null||x===undefined?'':typeof x==='boolean'?x?'TRUE':'FALSE':String(x)).join('');
      case 'ROUND':case 'ROUNDUP':case 'ROUNDDOWN':return rounding(name,v[0],v[1]);
      case 'FLOOR':return Math.floor(numeric(v[0]));case 'ABS':return Math.abs(numeric(v[0]));
      case 'RANGE':return range(v[0],v[1]);
      case 'SUM':case 'MAXX':case 'MAX':case 'MIN':{
        const values=[];for(const x of v){if(x&&x.kind==='range'){for(const cell of cells(x)){const val=get(cell);if(typeof val==='number')values.push(val);}}else values.push(numeric(x));}
        return name==='SUM'?values.reduce((a,b)=>a+b,0):values.length?(name==='MIN'?Math.min(...values):Math.max(...values)):0;
      }
      case 'VLOOKUP':{
        const [needle,r,index]=v;if(!r||r.kind!=='range')err('CEM_DSL_LOOKUP','Se requiere un rango.');
        const [x,y]=coord(r.a),[u,z]=coord(r.b),col=numeric(index);if(!Number.isInteger(col)||col<1||col>Math.abs(u-x)+1)err('CEM_DSL_LOOKUP','Columna de búsqueda inválida.');
        const nd=needle===null||needle===undefined?0:needle;for(let i=y;i<=z;i++){const value=get(numCol(x)+i);if(value===null||value===undefined||(value===''&&nd!==''))continue;if(cmp(value,nd)===0)return get(numCol(x+col-1)+i);}err('CEM_DSL_NA','#N/A');
      }
      default:err('CEM_DSL_FUNCION','Función inválida.');
    }
  }
  function safe(key){try{const v=get(key);return typeof v==='number'&&!Number.isFinite(v)?{error:'CEM_DSL_NUMERO'}:{value:v};}catch(e){return {error:e.code||'CEM_DSL_ERROR'};}}
  return {get,safe,used,operations:()=>ops};
}
function validateGraph(formulas, aliases=new Map(), known=new Set()){
  const map=formulas instanceof Map?formulas:new Map(formulas);
  // VLOOKUP depende de una fila elegida en tiempo de ejecución. Los rangos
  // no crean aristas incondicionales; se valida el ciclo efectivo al evaluar.
  for(const [key,node] of map){for(const ref of node.refs){const r=aliases.get(ref)||ref;if(!CELL.test(r)&&!map.has(r)&&!known.has(r))err('CEM_DSL_REF','Referencia desconocida en '+key);}}
  const done=new Set(),visiting=new Set();
  function visit(key){if(done.has(key)||!map.has(key))return;if(visiting.has(key))err('CEM_DSL_CICLO','Ciclo estático en '+key);if(visiting.size>1000)err('CEM_DSL_LIMITE','Grafo demasiado profundo.');visiting.add(key);for(const dep of map.get(key).refs)visit(aliases.get(dep)||dep);visiting.delete(key);done.add(key);}
  // IF puede encerrar dependencias condicionales; en el motor V1 hay referencias
  // que solo son válidas según una rama. Se controla además cada evaluación.
  for(const key of map.keys())visit(key);
}
module.exports={compile,makeEngine,validateGraph,range,cells,CELL,CODE,CemFormulaError};
