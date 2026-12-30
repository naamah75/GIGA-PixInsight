import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {generateBrief} from '../classifier.mjs';
import {ArtifactStore} from '../artifact-store.mjs';
import {createBridgeContext} from '../ops/bridge.mjs';
import {evaluateFinishGates} from '../llm/tools.mjs';
import {runNarrowbandPrep} from '../llm/narrowband-prep.mjs';
import {checkCodex} from '../llm/codex-cli.mjs';
import {buildRecipe} from './recipe.mjs';
import {retryNoise} from './decision.mjs';
import {pi,runRecipe,writeBundle,applyRetry} from './icons.mjs';
import {extract,exportVariant} from './frames.mjs';
import {comparison} from './viewer.mjs';
import {controller,writeAutonomousReplay} from './autonomous.mjs';

const portable=p=>path.resolve(p).replaceAll('\\','/');
const invoke=(fn,...args)=>'('+fn.toString()+')(...'+JSON.stringify(args)+')';
async function digest(file) {
  const hash=createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export function planOsc(o,opts={}) {
  if(!o || typeof o!=='object') throw Error('Missing osc settings');
  for(const key of Object.keys(o))
    if(!['haO','sO','registered','instance','mode','outputDir','variants','tuning','prepared'].includes(key))
      throw Error('Unknown OSC setting '+key);
  for(const key of Object.keys(opts))
    if(!['configPath','provider','intent','dryRun','prepOnly'].includes(key)) throw Error('Unsupported OSC option '+key);
  if(!Number.isInteger(o.instance)||o.instance<1) throw Error('Specify the dedicated PixInsight instance');
  if(!['local','assisted','autonomous'].includes(o.mode)) throw Error('Select local, assisted or autonomous mode');
  if(!o.outputDir || !o.haO || (o.sO && (o.registered!==true || portable(o.sO)===portable(o.haO))))
    throw Error('Specify outputDir, Ha/O and a distinct registered S/O master for SHO');
  for(const f of [o.haO,o.sO,o.outputDir,o.prepared].filter(Boolean))
    if(typeof f!=='string'|| /['\r\n]/.test(portable(f))) throw Error('Unsafe path');
  if(opts.prepOnly && o.prepared) throw Error('Already prepared');
  return buildRecipe({sho:!!o.sO,variants:o.variants,tuning:o.tuning});
}

export async function runOsc(config,opts,provider,models,runtime={}) {
  const preference=runtime.preference;
  const o=preference?{...config.osc,variants:preference.variants,tuning:{[preference.style]:preference.values}}:config.osc;
  const recipe=planOsc(o,opts);
  if(opts.dryRun) return console.log('OSC',o.mode,recipe.outputs,recipe.steps.length,'icons',recipe.files);
  const assisted=o.mode==='assisted'&&!opts.prepOnly;
  const autonomous=o.mode==='autonomous';
  if(autonomous&&(!runtime.autonomy||provider!=='codex'||o.prepared||opts.prepOnly))throw Error('Usa GIGA Control Center per la modalità autonoma');
  if((assisted||autonomous) && provider==='codex') checkCodex();
  const a=fs.realpathSync(o.haO), b=o.sO && fs.realpathSync(o.sO);
  if(b && fs.statSync(a).ino===fs.statSync(b).ino && fs.statSync(a).dev===fs.statSync(b).dev)
    throw Error('Duplicate master');
  const ctx=runtime.context || createBridgeContext({log:console.log}), send=ctx.pjsr;
  ctx.pjsr=code=>send('if(CoreApplication.instance!=='+o.instance+')throw Error("Wrong PixInsight instance");\n'+code);
  if(Number(await pi(ctx,'ImageWindow.windows.length'))!==0) throw Error('Use an empty dedicated PixInsight instance');
  fs.mkdirSync(o.outputDir,{recursive:true});
  const dir=portable(fs.mkdtempSync(path.join(o.outputDir,'OSC-')));
  const prep=o.prepared ? portable(o.prepared) : dir+'/prep';
  const store=new ArtifactStore(), palette=b?'SHO':'HOO';
  console.log('OSC run',store.runId,dir);
  runtime.onRun?.(store.runId,dir);
  const files={sourceFolder:prep,Ha:prep+'/H.xisf',O:prep+'/O.xisf',...(b?{S:prep+'/S.xisf'}:{}),
    palette,starless:true,deliverStarless:true,targetName:'GigaBase',outputDir:dir,
    narrowband:{palette:palette.toLowerCase(),stretchTarget:.115,bxtNonstellar:.38,
      nxtLinear:{H:.28,O:.38,S:.35},nxtPost:{H:.23,O:.32,S:.60}}};
  const cfg={version:2,name:config.name||'OSC emission nebula',provider,files};
  const ai=autonomous?controller(ctx,runtime,store,dir,models.aesthetic_critic):null;
  const baselineKeys=['_roi','_baselineTexture','_baselineDetail','_hasL','_psfPrep','_nbPrep'];
  const fingerprints=[await digest(a),b?await digest(b):null];
  if(b && fingerprints[0]===fingerprints[1]) throw Error('Identical Ha/O and S/O data');
  const manifest={a,b:b||null,fingerprints,runId:store.runId,provider,osc:o,prep};
  const save=(file,data)=>fs.writeFileSync(dir+'/'+file,JSON.stringify(data,null,2),{flag:'wx'});
  if(preference)save('preference-used.json',preference);
  save('run.json',manifest);
  if(!o.prepared) {
    runtime.stage?.('Estrazione canali OSC');
    fs.mkdirSync(prep);
    const copy=(src,id)=>{
      if(!/^\.(xisf|fits?|fts)$/i.test(path.extname(src))) throw Error('Expected FITS or XISF');
      const dest=dir+'/'+id+path.extname(src);
      fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL);
      return dest;
    };
    console.log('Dimensions',await pi(ctx,invoke(extract,copy(a,'HaO'),b?copy(b,'SO'):null,prep)));
    if(ai)await ai.prepare(prep,files.narrowband,b?['H','O','S']:['H','O']);
  } else {
    const old=JSON.parse(fs.readFileSync(prep+'/osc.json'));
    if(old.a!==a || old.b!==(b||null) || JSON.stringify(old.fingerprints)!==JSON.stringify(fingerprints))
      throw Error('Prepared data from another target');
    manifest.baseline=old.baseline;
    manifest.decisions=old.decisions;
  }
  // Keep the fixed PixInsight view identifier separate from the classifier's sky target.
  const targetName=cfg.name.match(/\b(?:NGC|IC|M|SH2)[ -]?\d+\b/i)?.[0] || cfg.name;
  const brief=generateBrief({...cfg,files:{...files,targetName}},{intent:opts.intent||cfg.name+' '+palette});
  Object.assign(brief,{provider,runLabel:store.runId.slice(-8),criticSettings:models.aesthetic_critic,
    models:{...brief.models,critic:models.aesthetic_critic.model}});
  if(provider==='codex') brief.codexModels=models;
  for(const key of baselineKeys) if(Object.hasOwn(manifest.baseline||{},key)) brief[key]=manifest.baseline[key];
  store.saveBrief(brief);
  if(!o.prepared) {
    runtime.stage?.('Preparazione dei canali e separazione stelle');
    const decisions=[];
    const decide=runtime.decide?(key,g,limit)=>{
      const choice=runtime.decide(key,g,limit);
      decisions.push(choice);
      save('decision-'+key+'.json',choice);
      return choice;
    }:null;
    await runNarrowbandPrep(ctx,cfg,{
      decide,noCache:!!decide,onStage:runtime.stage,onGradient:runtime.onGradient,
      onTrial(key,msg,trial){
        save('gradient-'+key+'.json',trial);
        runtime.onTrial?.(key,msg);
      },
      outputDir:prep,runDir:store.baseDir,brief,log:console.log
    });
    if(decide){manifest.decisions=decisions;save('decisions.json',decisions);}
    manifest.baseline=Object.fromEntries(baselineKeys.map(key=>[key,brief[key]]));
    store.saveBrief(brief);
  }
  const sources=Object.fromEntries(Object.entries(recipe.files).map(([k,f])=>[k,prep+'/'+f]));
  for(const file of Object.values(sources)) if(!fs.existsSync(file)) throw Error('Missing '+file);
  if(!o.prepared) fs.writeFileSync(prep+'/osc.json',JSON.stringify(manifest),{flag:'wx'});
  if(opts.prepOnly) return console.log('Prepared',prep);
  const bundle=dir+'/ProcessIcons';
  runtime.stage?.('Generazione delle Process Icons');
  const graph=await writeBundle(ctx,bundle,sources,{sho:!!b,variants:o.variants,tuning:o.tuning});
  runtime.stage?.('Composizione delle varianti');
  const ids=await runRecipe(ctx,graph,bundle);
  brief.dataDescription.starless=false;
  store.saveBrief(brief);
  const reports={},retries=[];
  async function reviewVariant(id){
    runtime.stage?.('Esportazione e controlli di qualità · '+id);
    await pi(ctx,invoke(exportVariant,id,dir));
    const review=structuredClone(brief);
    review.dataDescription.workflow=id.split('_')[0];
    const gate=await evaluateFinishGates(ctx,store,review,id,'giga_orchestrator',
      {mode:'run',aesthetic:assisted,reference:false,variantId:id,onCritic:()=>runtime.stage?.('Critica visiva Codex · '+id),
        onJudge:(status,usage)=>runtime.onJudge?.(id,status,usage)});
    save(id+'.json',gate);
    reports[id]=gate;
    runtime.onGate?.(id,gate);
    console.log(id,gate.failures,gate.report?.critic);
    return gate;
  }
  for(const id of ids){
    let gate=await reviewVariant(id);
    if(ai){
      const selected=await ai.refine(id,gate,reviewVariant);
      if(!selected.passed)process.exitCode=2;
      fs.writeFileSync(dir+'/Compare.html',comparison(reports,manifest.decisions,preference,ai.journal));
      continue;
    }
    if(!assisted&&runtime.decide&&retryNoise(id,gate)){
      runtime.stage?.(id+' · rumore oltre soglia, una prova NXT su copia');
      const copy=await applyRetry(ctx,id);
      retries.push(id);
      gate=await reviewVariant(copy);
    }
    if(gate.failures.length || (assisted && !gate.report?.critic)) process.exitCode=2;
  }
  if(retries.length){
    await writeBundle(ctx,dir+'/ProcessIcons-NXT',sources,{sho:!!b,variants:o.variants,tuning:o.tuning},retries);
    save('repairs.json',retries.map(id=>({id,output:id+'_NXT',denoise:.32,passed:!reports[id+'_NXT'].failures.length})));
  }
  if(ai)writeAutonomousReplay(bundle,ai.journal);
  fs.writeFileSync(dir+'/Compare.html',comparison(reports,manifest.decisions,preference,ai?.journal),{flag:ai?'w':'wx'});
  console.log('Review candidates',dir+'/Compare.html');
}
