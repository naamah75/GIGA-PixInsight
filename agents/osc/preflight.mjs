// GIGA adapter for the MIT pixinsight-preflight and pixinsight-target-intake skills.
import {syncGaia} from './gaia-sync.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {gaiaPjsr,marsPjsr,xterminatorsPjsr,interpretMarsRun,interpretXterminator} from './vendor/probes.mjs';
const RC=['BlurXTerminator','NoiseXTerminator','StarXTerminator'];
const inventory=fs.readFileSync(new URL('../../pjsr/GIGA/Inventory.jsh',import.meta.url),'utf8');
const read=f=>{try{return fs.readFileSync(f,'utf8');}catch{return null;}};
function settings(source){
  const cfg='core-'+String(source).padStart(3,'0')+'-pxi.settings';
  for(const d of ['Pleiades','PixInsight']){
    const xml=read(path.join(process.env.APPDATA||'',d,cfg));
    if(xml!==null)return [...new Set([...xml.matchAll(/<v k="MARSDatabaseFilePath\d+" t="s">([^<]+)<\/v>/g)]
      .map(m=>m[1].replaceAll('&amp;','&')).filter(p=>path.isAbsolute(p)&&/\.xmars$/i.test(p)))];
  }
  return null;
}
export function discoverCatalogs(root=path.join(os.homedir(),'AppData','Local','PixInsight','Catalogs')){
  const files=[];
  try{
    for(const f of fs.readdirSync(root,{withFileTypes:true}))
      if(f.isFile()&&/\.(?:xmars|xpsd)$/i.test(f.name))files.push(path.join(root,f.name).replaceAll('\\','/'));
  }catch(e){return {files,error:e.code};}
  return {files,error:null};
}
function scripts(){
  return ['ImageSolver','AstrometricSolutionVerifier','DistortionEvaluator','FFTRegistration','MosaicByCoordinates'].map(name=>{
    const src=read(path.join(process.env.ProgramFiles||'C:/Program Files','PixInsight','src','scripts',name,name+'.js'));
    let version=src?.match(/^#define\s+VERSION\s+"([^"]+)"/m)?.[1]??null;
    if(name==='ImageSolver'&&src?.includes('__PJSR_IMAGE_SOLVER_VERSION'))
      version=read(path.join(process.env.ProgramFiles||'C:/Program Files','PixInsight','include','pjsr','astrometry','ImageSolverEngine.js'))
        ?.match(/^#define\s+__PJSR_IMAGE_SOLVER_VERSION\s+"([^"]+)"/m)?.[1]??null;
    return {name,installed:src!==null,version};
  });
}
export function location(t){
  const {ra,dec}=t||{};
  return Number.isFinite(ra)&&Number.isFinite(dec)&&ra>=0&&ra<360&&Math.abs(dec)<=90?[ra,dec]:null;
}
export function verdicts(p){
  const g=p.gaia,m=p.mars;
  const supported=(version,min)=>/^\d+\.\d+\.\d+$/.test(version)&&version.split('.').reduce((n,v)=>n*1000+Number(v),0)>=min;
  const verdict={PixInsight:supported(p.core.version,1009005)?'PASS':'WARN',memory:p.system.totalMemoryBytes>=16*2**30?'PASS':'WARN',disk:p.system.workspaceFreeBytes>=10*2**30?'PASS':'FAIL'};
  verdict.gaiaSp=!g?.search?.error&&g?.search?.ok&&g.search.sources>0&&g.releases?.some(x=>x.release===g.search.release&&/\/SP$/.test(x.release)&&x.valid&&x.meanSpectra)?'PASS':g?.error||!g?'UNKNOWN':'FAIL';
  if(g?.releases?.some(x=>x.valid&&x.meanSpectra)&&g.search?.ok&&g.search.sources===0)verdict.gaiaSp='UNKNOWN';
  if(g?.releases?.length&&g.releases.every(x=>!x.valid&&!x.files?.length)&&p.catalogs?.files.some(f=>/gdr[34]sp.*\.xpsd$/i.test(path.basename(f))))verdict.gaiaSp='UNASSIGNED';
  verdict.mars=m?.results?.length&&m.results.every(r=>r.status==='readable')?'PASS':!m||m.error||m.status==='unknown'?'UNKNOWN':'FAIL';
  for(const name of RC){
    const x=p.xterminators?.find(v=>v.name===name);
    verdict[name]=!p.core.names.includes(name)?'FAIL':!x?'UNKNOWN':!x.ran?'FAIL':x.device!=='gpu'||!x.version||!x.mlVersion?'WARN':'PASS';
  }
  for(const s of p.scripts)verdict[s.name]=s.installed&&(s.name!=='ImageSolver'||supported(s.version,6005000))?'PASS':'WARN';
  const required=[...RC,'PixelMath','Convolution'];
  const missing=required.filter(n=>!p.core.names.includes(n)||verdict[n]==='FAIL');
  if(verdict.disk==='FAIL')missing.push('spazio disco');
  const osc=missing.length?'blocked: '+missing.join(', '):RC.some(k=>verdict[k]==='UNKNOWN')?'unverified':'ready';
  const sp=verdict.gaiaSp==='PASS';
  return {verdicts:verdict,flows:{HOO:osc,SHO:osc==='ready'?'requires registered SII master':osc,
    SPCC:sp&&p.core.names.includes('SpectrophotometricColorCalibration')?'database verified':'unverified or unavailable',
    MGC:verdict.mars==='PASS'&&m.covered===true?'coverage verified':'coverage not verified'}};
}
export function targetMarkdown(t,mars){
  const clean=v=>String(v??'da verificare').replace(/[|\r\n]/g,' ').replace(/</g,'&lt;');
  const rows=['# Target info','','| Campo | Valore | Fonte |','|---|---|---|'];
  for(const m of t?.masters||[]){
    for(const [key,value] of Object.entries(m.values))rows.push('| '+m.channel+'.'+key+' | '+clean(value)+' | '+clean(m.sources[key])+' |');
  }
  for(const r of mars?.results||[])rows.push('| MARS · '+clean(r.file)+' | '+clean(r.referenceImages)+' | '+clean(r.status)+' |');
  rows.push('| MARS | '+clean(mars?.covered)+' | MGC sul centro del campo |','',
    'Stime OSC derivate dai canali. Nessuna sostituzione automatica delle curve o della correzione del gradiente.');
  return rows.join('\n');
}
export async function inspect(ctx,job,request,stage,deep=true,worker=null){
  const dir=path.join(job,'agentic'),work=path.join(dir,'work');
  fs.mkdirSync(work,{recursive:true});
  const save=(f,o)=>fs.writeFileSync(path.join(dir,f),JSON.stringify(o,null,2));
  async function ask(code){
    const r=await ctx.pjsr(code);
    if(r.status==='error')throw Error(r.error?.message||'PJSR');
    return JSON.parse(r.result);
  }
  const core=await ask(inventory+'\nJSON.stringify(gigaInventory())');
  if(!core.names.length||core.instance===request.source)throw Error('Inventario istanza dedicata non valido');
  const stat=fs.statfsSync(job);
  const target=request.intake||{masters:[]},coord=location(target.masters[0]?.values);
  const data={schema:1,checkedAt:new Date().toISOString(),deep,core,scripts:scripts(),coordinates:coord,
    sourceInstance:request.source,sourceGaia:request.sourceGaia??null,
    system:{freeMemoryBytes:os.freemem(),totalMemoryBytes:os.totalmem(),workspaceFreeBytes:stat.bsize*stat.bavail}};
  if(worker!==null&&worker!==core.instance)throw Error('Istanza di lavoro cambiata');
  if(worker!==null&&request.sourceGaia&&core.names.includes('Gaia')){
    stage('Sincronizzazione Gaia/SP · istanza '+worker);
    try{data.gaiaSync=await syncGaia(ask,request,worker);}
    catch(e){data.gaiaSync=[{release:'Gaia/SP',status:'error',error:e.message}];}
  }
  const pos=coord||[0,0];
  if(deep||data.gaiaSync?.length){
    stage('Preflight · cataloghi Gaia e ricerca locale');
    try{data.gaia=await ask(gaiaPjsr(...pos));}catch(e){data.gaia={error:e.message};}
  }
  if(deep){
    stage('Preflight · verifica MARS e copertura del campo');
    const configured=settings(request.source);
    data.catalogs=discoverCatalogs();
    const files=[...new Set([...(configured||[]).map(f=>f.replaceAll('\\','/')),...data.catalogs.files.filter(f=>/\.xmars$/i.test(f))])];
    data.mars={files,configured,status:files.length?(configured?.length?'configured':'discovered'):data.catalogs.error?'unknown':'none-found',covered:null,results:[]};
    if(files?.length)try{
      const m=await ask(marsPjsr(files,...pos));
      const rows=m.runs.map(run=>{const row=interpretMarsRun(run);
        if(row.referenceImages>0&&(!run.ok||row.errors.length))row.status='unknown';
        return row;});
      data.mars.results=rows;
      if(coord&&rows.some(r=>r.status==='readable'&&r.referenceImages>0))data.mars.covered=true;
      else if(coord&&rows.length===files.length&&rows.every(r=>r.status==='readable'&&r.referenceImages===0))data.mars.covered=false;
    }catch(e){data.mars.error=e.message;}
    stage('Preflight · test sintetici RC Astro');
    try{data.xterminators=(await ask(xterminatorsPjsr())).map(interpretXterminator);}
    catch(e){data.rcError=e.message;}
  }
  Object.assign(data,verdicts(data));
  data.astrometry={hasWCS:target.masters[0]?.values?.hasWCS??null,
    online: data.scripts.find(s=>s.name==='ImageSolver')?.installed?'ImageSolver · online non testato':'non verificato',
    localSP:data.verdicts.gaiaSp,sourceSP:data.sourceGaia?verdicts({...data,gaia:data.sourceGaia}).verdicts.gaiaSp:'UNKNOWN'};
  save('preflight.json',data);
  save('work/target-info.json',{...target,marsCoverage:data.mars?.covered??null});
  fs.writeFileSync(path.join(work,'target-info.md'),targetMarkdown(target,data.mars));
  return data;
}
