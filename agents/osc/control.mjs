// Detached worker for the native panel. No shell, arbitrary scripts or caller-supplied commands.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {createBridgeContext} from '../ops/bridge.mjs';
import {getCritiqueUsage} from '../llm/aesthetic-critic.mjs';
import {resolveAgentModels} from '../llm/agent-models.mjs';
import {planOsc,runOsc} from './workflow.mjs';
import {personalize} from './preferences.mjs';
import {planChannel} from './decision.mjs';
import {inspect} from './preflight.mjs';
import {prepareTrace,makeTrace} from './trace.mjs';
import {limits} from './autonomous.mjs';

const project=fileURLToPath(new URL('../../',import.meta.url));
const root=path.join(os.homedir(),'.pixinsight-mcp','control');
const file=p=>p.replaceAll('\\','/');
const marker='watcher-instance.txt';
export function folder(id) {
  if(!/^job-\d{13}-\d{1,9}$/.test(id))throw Error('ID lavoro non valido');
  return path.join(root,id);
}
export function configFor(job,request,instance){
  if(!Number.isSafeInteger(request.source)||request.source<1||instance===request.source)
    throw Error('Istanza principale protetta');
  if(typeof request.sho!=='boolean'||!Array.isArray(request.variants))throw Error('Scelte mancanti');
  const osc={instance,haO:path.join(job,'HaO.xisf'),outputDir:path.join(job,'results'),
    variants:request.variants,mode:request.mode};
  if(request.sho){
    if(request.registered!==true)throw Error('Registrazione SII non confermata');
    Object.assign(osc,{registered:true,sO:path.join(job,'SO.xisf')});
  }
  planOsc(osc);
  if(request.mode==='autonomous'){
    if(request.adaptive!==true)throw Error('Autonomia richiede preflight adattivo');
    limits(request);
  }
  const name=String(request.target||'OSC').replace(/[^a-zA-Z0-9 _+-]/g,' ').slice(0,100);
  return {version:2,name,provider:'codex',osc};
}
export function privateWatcher(source,bridge) {
  const match='var BRIDGE_DIR = File.homeDirectory + "/.pixinsight-mcp/bridge";';
  if(!source.includes(match))throw Error('Watcher incompatibile');
  return source.replace(/\r?\n/g,'\r\n').replace(match,()=> 'var BRIDGE_DIR = '+JSON.stringify(file(bridge))+';\nvar gigaTrace=('+makeTrace.toString()+')(), gigaExec=gigaTrace.exec;')
    .replace('#define MCP_WITH_SOLVER','// No plate solving required for registered OSC data.');
}
export function usageFor(u) {
  const input=u.input_tokens,cache=u.cache_read_input_tokens,output=u.output_tokens;
  return {calls:u.calls,input,cache,output,total:input+cache+output,
    usd:(input*2.5+cache*.25+output*15)/1e6};
}
export function startWorker(script) {
  const exe=path.join(process.env.ProgramFiles,'PixInsight','bin','PixInsight.exe');
  // On Windows a non-detached child can be terminated when Node's job ends.
  const child=spawn(exe,['-n','-r='+file(script),'--no-startup-check-updates'],
    {stdio:'ignore',cwd:project,detached:true});
  child.unref();
  return child;
}
export async function stopWorker(bridge,exited) {
  fs.writeFileSync(path.join(bridge,'shutdown'),'stop');
  const live=path.join(bridge,marker);
  for(let n=0;n<100 && !exited() && fs.existsSync(live);n++)await wait(100);
  return !fs.existsSync(live);
}
function write(fileName,data){
  fs.writeFileSync(fileName+'.tmp',JSON.stringify(data));
  fs.renameSync(fileName+'.tmp',fileName);
}
export async function launch(id){
  const job=folder(id), bridge=path.join(job,'bridge'), at=f=>path.join(job,f);
  const status=at('status.json'), lock=path.join(root,'active.json');
  fs.writeFileSync(at('started'),String(process.pid),{flag:'wx'});
  const data={id,state:'running',stage:'Controllo master',gates:[],decisions:[],pid:process.pid,judges:[],traceVersion:1};
  let timer,child,locked=false,exited=false,runDir;
  const report=()=>{
    if(runDir)data.usage=usageFor(getCritiqueUsage(runDir));
    data.updated=Date.now();
    write(status,data);
  };
  const cancel=()=>fs.existsSync(at('cancel'));
  const check=()=>{if(cancel())throw Error('Annullato');if(exited)throw Error('Istanza dedicata chiusa');};
  const stage=s=>{data.stage=s;report();};
  try{
    report();
    try {fs.writeFileSync(lock,JSON.stringify({id,pid:process.pid}),{flag:'wx'});locked=true;}
    catch{throw Error('Altro lavoro attivo. Controlla la sessione precedente.');}
    const request=JSON.parse(fs.readFileSync(at('request.json'),'utf8'));
    const config=configFor(job,request,request.source+1);
    for(const src of request.preflightOnly?[]:[config.osc.haO,config.osc.sO].filter(Boolean))
      if(!fs.statSync(src).isFile()||fs.lstatSync(src).isSymbolicLink())throw Error('Copia non valida');
    for(const drive of [job,os.tmpdir()]){
      const stat=fs.statfsSync(drive);
      if(!request.preflightOnly&&stat.bavail*stat.bsize<10*2**30)throw Error('Servono almeno 10 GB liberi');
    }
    fs.mkdirSync(bridge);
    const script=at('worker.js');
    fs.writeFileSync(script,privateWatcher(fs.readFileSync(path.join(project,'pjsr','pixinsight-mcp-watcher.js'),'utf8'),bridge),{flag:'wx'});
    stage('Avvio istanza dedicata · conferma eventuali avvisi in PixInsight');
    child=startWorker(script);
    child.once('error',()=>{exited=true;});
    child.once('exit',()=>{exited=true;});
    timer=setInterval(()=>{try{report();}catch{}},2000);
    const owner=path.join(bridge,marker);
    for(let i=0;i<720&&!data.instance;i++){
      check();
      if(fs.existsSync(owner)&&fs.existsSync(path.join(bridge,'watcher-state.json')))
        data.instance=Number(fs.readFileSync(owner,'utf8').trim());
      if(!data.instance)await wait(250);
    }
    if(!data.instance)throw Error('Timeout avvio PixInsight. Controlla gli avvisi.');
    const cfg=configFor(job,request,data.instance);
    const closed=()=>exited||!fs.existsSync(owner);
    async function checkpoint(){
      check();
      while(fs.existsSync(at('pause'))){data.state='paused';check();await wait(400);}
      data.state='running';check();
      if(closed()||Number(fs.readFileSync(owner,'utf8'))!==data.instance)throw Error('Watcher privato disconnesso');
    }
    const context=createBridgeContext({cmdDir:path.join(bridge,'commands'),resDir:path.join(bridge,'results'),
      beforeSend:checkpoint,isClosed:closed,prepareCommand:(cmd,stack)=>prepareTrace(cmd,data.stage,stack)});
    await checkpoint();
    const probe=await context.pjsr('JSON.stringify([CoreApplication.instance,ImageWindow.windows.length])');
    if(probe.status!=='ok'||probe.result!==JSON.stringify([data.instance,0]))throw Error('Istanza dedicata non vuota o non valida');
    stage('Connessione verificata');
    const pf=await inspect(context,job,request,stage,request.preflightOnly===true||request.adaptive===true,data.instance);
    check();
    const sync=(pf.gaiaSync||[]).map(r=>r.release+' · '+r.status);
    data.decisions.push(...sync);
    if(request.adaptive===true)write(path.join(root,'explorer.json'),{id});
    if(request.preflightOnly){
      data.state=pf.flows.HOO==='ready'?'done':'review';
      data.stage='Preflight · '+pf.core.names.length+' processi · OSC '+pf.flows.HOO;
      data.decisions.push(...Object.entries(pf.verdicts).map(([k,v])=>k+' · '+v));
      return;
    }
    if(pf.flows.HOO.startsWith('blocked'))throw Error(pf.flows.HOO);
    const preference=personalize(root,request,cfg.osc);
    if(preference){
      data.decisions.push(preference.summary);
      stage('Applicazione preferenze · '+preference.style);
    }else if(request.usePreferences&&request.adaptive){
      data.decisions.push('Ricetta standard · nessun voto compatibile con setup e varianti');
    }
    const autonomy=request.mode==='autonomous'?{...limits(request),pf}:null;
    let serial=0;
    await runOsc(cfg,{},'codex',resolveAgentModels({},cfg,'codex'),{
      context,stage,preference,
      autonomy,checkpoint,
      note(message){data.decisions.push(message);report();},
      async approve(message){
        await checkpoint();
        if(!autonomy?.manual)return true;
        const n=++serial;
        data.pending=n;stage('Approvazione · '+message);
        const until=Date.now()+600000;
        try{
          while(Date.now()<until){
            await checkpoint();
            if(fs.existsSync(at('reject-'+n)))return false;
            if(fs.existsSync(at('approve-'+n)))return true;
            await wait(500);
          }
          return false;
        }finally{delete data.pending;report();}
      },
      onJudge(target,status,usage){
        if(status==='running'||status==='cached')data.judges.push({target,status,at:Date.now()});
        else{
          const row=data.judges.at(-1);
          if(!row||row.status!=='running')return;
          Object.assign(row,{status,ms:Date.now()-row.at,usage:usage?usageFor({...usage,calls:1}):null});
        }
        report();
      },
      decide:request.adaptive===true?(key,g,limit)=>{
        const choice=planChannel(pf,request.intake,key,g,limit,preference);
        data.decisions.push(key+' · '+choice.tools.join(' → '),...choice.reasons.slice(0,3).map(s=>key+' · '+s));
        report();
        return choice;
      }:null,
      onTrial(key,msg){data.decisions.push(key+' · '+msg);report();},
      onGradient(key,value,limit){
        if(request.adaptive===true)return;
        if(Number.isFinite(value))data.decisions.push(key+' · gradiente '+value.toFixed(2)+'σ '+
          (value>limit?'> '+limit+'σ → correzione prevista':'≤ '+limit+'σ → preservo il fondo'));
        report();
      },
      onRun(run,dir){data.run=run;data.dir=dir;runDir=path.join(os.homedir(),'.pixinsight-mcp','runs',run);report();},
      onGate(name,g){data.gates.push({name,failures:g.failures.length,warnings:g.warnings.length,
        score:g.report?.critic?.score??null,flaws:g.report?.critic?.flaws?.slice(0,5)??[]});report();}
    });
    check();
    data.state=process.exitCode===2?'review':'done';
    data.stage=process.exitCode===2?'Controlli da rivedere':'Completato · risultati disponibili';
  }catch(e){
    data.state=cancel()?'cancelled':'error';data.stage=cancel()?'Elaborazione annullata':String(e.message).slice(0,400);
    process.exitCode=1; console.error(e);
  }finally{
    clearInterval(timer);
    try{
      if(child&&fs.existsSync(bridge)){
        data.stopped=await stopWorker(bridge,()=>exited);
        if(!data.stopped)data.stage+=' · Verifica arresto PI';
      }
      report();
    }finally{if(locked)fs.unlinkSync(lock);}
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const id=process.argv[2],job=folder(id);
  process.chdir(project);
  const log=fs.createWriteStream(path.join(job,'worker.log'),{flags:'a'});
  globalThis.console=new console.Console(log,log);
  await launch(id);
  log.end();
}
