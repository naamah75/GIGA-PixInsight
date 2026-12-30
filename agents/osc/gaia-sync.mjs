// Pass only validated SP paths. The actual change runs inside the private PI worker.
import fs from 'node:fs';

export function assignments(source,usable=f=>{
  try{return fs.statSync(f).isFile();}catch{return false;}
}){
  const result=[];
  for(const name of ['DR4/SP','DR3/SP']){
    const r=Array.isArray(source?.releases)&&source.releases.find(x=>x?.release===name);
    if(!r?.valid||!r.ok||r.error||!r.meanSpectra||!Array.isArray(r.files)||!r.files.length)continue;
    const files=r.files.map(f=>typeof f==='string'?f.replaceAll('\\','/'):'');
    if(!files.every(f=>/^[a-z]:\/[^:\r\n\0]+\.xpsd$/i.test(f)&&!f.split('/').includes('..')&&usable(f)))continue;
    if(new Set(files.map(f=>f.toLowerCase())).size===files.length)result.push({name,files});
  }
  return result;
}

// Serialized to PJSR. Never use a best-available release for configuration.
export function configureWorker(source,worker,entries){
  if(!Number.isSafeInteger(source)||source<1||!Number.isSafeInteger(worker)||worker<=1||
     worker===source||CoreApplication.instance!==worker||ImageWindow.windows.length)
    throw Error('Configurazione Gaia rifiutata · istanza non sicura');
  const results=[];
  function info(id){
    const g=new Gaia;
    g.command='get-info';g.dataRelease=id;g.verbosity=0;
    if(!g.executeGlobal())throw Error('get-info fallito');
    const files=[];
    for(const row of g.databaseFilePaths)files.push(String(typeof row==='string'?row:row[0]));
    return {files,valid:!!g.isValid&&!!g.databaseHasMeanSpectrumData,index:g.astrometricIndexFilePath||''};
  }
  const key=files=>JSON.stringify(files.map(f=>f.split(String.fromCharCode(92)).join('/').toLowerCase()).sort());
  for(const e of entries){
    const out={release:e.name,status:'error'};
    results.push(out);
    try{
      const id=e.name==='DR4/SP'?Gaia.DataRelease_4_SP:e.name==='DR3/SP'?4:undefined;
      if(id===undefined){out.status='unsupported';continue;}
      const before=info(id);
      out.before=before.files;
      if(before.files.length){
        out.status=before.valid&&key(before.files)===key(e.files)?'matched':'preserved';
        continue;
      }
      if(before.valid||!e.files.length||!e.files.every(f=>File.exists(f)))throw Error('File non verificabili');
      const p=new Gaia;
      p.command='configure';p.dataRelease=id;p.verbosity=0;
      p.databaseFilePaths=e.files.map(f=>[f]);
      p.astrometricIndexFilePath='';
      if(!p.executeGlobal())throw Error('configure fallito');
      const after=info(id);
      out.after=after.files;
      if(!after.valid||key(after.files)!==key(e.files)||before.index!==after.index)
        throw Error('Verifica percorsi o indice fallita');
      out.status='assigned';
    }catch(err){out.error=String(err);}
  }
  return JSON.stringify(results);
}

export async function syncGaia(ask,request,worker){
  const entries=assignments(request.sourceGaia);
  if(!entries.length)return [];
  const args=JSON.stringify([request.source,worker,entries]);
  return ask('('+configureWorker.toString()+')(...'+args+')');
}
