// ProcessInstance classification adapted from mxcoppell/pixinsight-connector (MIT).
function gigaInventory(){
   const names=[],g=globalThis;
   for(const k of Object.getOwnPropertyNames(g)){
      if(!/^[A-Z][A-Za-z0-9_]*$/.test(k))continue;
      try{const c=g[k];if(typeof c==="function"&&c.prototype instanceof ProcessInstance)names.push(k);}catch(e){}
   }
   const a=CoreApplication;
   return {version:[a.versionMajor,a.versionMinor,a.versionRelease].join("."),build:a.versionBuild,instance:a.instance,names:names.sort()};
}
function gigaDetails(name){
   const c=globalThis[name];
   if(typeof c!=="function"||!(c.prototype instanceof ProcessInstance))throw Error("Processo non disponibile");
   const p=new c;
   const call=k=>{try{return p[k]();}catch(e){return null;}};
   const constants={};
   for(const k of Object.getOwnPropertyNames(c))if(/^[A-Z]/.test(k)&&typeof c[k]==="number")constants[k]=c[k];
   return {id:call("processId"),category:call("processCategory"),views:call("canProcessViews"),global:call("canProcessGlobal"),
      constants,defaults:p.toSource("JavaScript","P")};
}
