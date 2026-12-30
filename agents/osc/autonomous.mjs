import fs from 'node:fs';
import {executeCodex} from '../llm/codex-cli.mjs';
import {renderCritiqueJpeg} from '../llm/aesthetic-critic.mjs';
import {pi} from './icons.mjs';

export const ranges={
  NoiseXTerminator:[.22,.35],LocalHistogramEqualization:[.08,.24],
  HDRMultiscaleTransform:[5,8],CurvesTransformation:[.02,.08],
  ColorSaturation:[.05,.2],SCNR:[.2,.65],GeneralizedHyperbolicStretch:[.06,.22],
  SHO_Hue:[.4,1]
};
export function limits(r){
  const {attempts=2,budget=180000,manual=false}=r;
  if(!Number.isInteger(attempts)||attempts<1||attempts>3||!Number.isInteger(budget)||budget<20000||budget>300000||typeof manual!=='boolean')throw Error('Limiti autonomi non validi');
  return {attempts,budget,manual};
}
export function catalog(pf,id,used){
  return Object.keys(ranges).filter(k=>!used.includes(k)&&
    (id.startsWith('SHO_')||!['SCNR','SHO_Hue'].includes(k))&&
    pf.core.names.includes(k==='SHO_Hue'?'CurvesTransformation':k)&&
    (k!=='NoiseXTerminator'||['PASS','WARN'].includes(pf.verdicts[k])));
}
export function validateAction(obj,allowed,maskOK){
  const {tool,value,mask}=obj;
  if(tool==='stop')return null;
  if(!allowed.includes(tool)||!Object.hasOwn(ranges,tool))throw Error('Processo non consentito');
  const [lo,hi]=ranges[tool];
  if(!Number.isFinite(value)||value<lo||value>hi||(tool==='HDRMultiscaleTransform'&&!Number.isInteger(value)))throw Error('Parametro fuori limite');
  if(!['none','subject','sky'].includes(mask)||(!maskOK&&mask!=='none'))throw Error('Maschera non valida');
  return {tool,value,mask};
}
export function measures(g){
  const m=g.metrics;
  return {noise:m.noise?.bgNoise,detail:m.detail?.detailScore,contrast:m.core?.coreRelContrast,
    white:m.core?.coreWhiteFraction,green:m.palette?.families?.green?.frac,
    failures:g.failures.map(s=>s.split(':')[0])};
}
export function safeGain(before,after){
  const a=measures(before),b=measures(after);
  const valid=m=>[m.noise,m.detail,m.contrast,m.white].every(v=>Number.isFinite(v)&&v>=0);
  if(!valid(a)||!valid(b))return false;
  if(b.failures.some(x=>!a.failures.includes(x))||b.failures.length>a.failures.length||
    b.noise>a.noise*1.08||b.white>a.white+.01||b.contrast<a.contrast*.9||b.detail<a.detail*.7)return false;
  return b.failures.length<a.failures.length||b.noise<a.noise*.98||b.detail>a.detail*1.03||
    b.contrast>a.contrast*1.02||b.green<a.green*.92&&a.green>.1;
}

// Serialized PJSR. No model-generated code, expressions, paths or identifiers.
export function applyNative(source,id,action){
  const src=ImageWindow.windowById(source);
  if(src.isNull||!ImageWindow.windowById(id).isNull)throw Error('Vista assente o destinazione occupata');
  const im=src.mainView.image;
  const w=new ImageWindow(im.width,im.height,3,32,true,true,id);
  const {tool,value:v,mask}=action;
  let m=null,done=false;
  try{
    w.mainView.beginProcess();
    try{w.mainView.image.apply(im);}finally{w.mainView.endProcess();}
    if(mask!=='none'){
      const old=ImageWindow.windows.map(x=>x.mainView.id);
      const r=new RangeSelection;
      r.lowRange=.16;r.highRange=1;r.fuzziness=.16;r.smoothness=8;r.toLightness=true;
      r.invert=mask==='sky';r.createNewImage=true;r.showNewImage=false;
      if(!r.executeOn(w.mainView))throw Error('RangeSelection');
      const added=ImageWindow.windows.filter(x=>!old.includes(x.mainView.id));
      if(added.length!==1||added[0].mainView.image.numberOfChannels!==1)throw Error('Maschera ambigua');
      m=added[0];w.setMask(m);w.maskEnabled=true;w.maskVisible=false;
    }
    let p;
    switch(tool){
      case 'NoiseXTerminator':p=new NoiseXTerminator;p.denoise=v;p.detail=.15;break;
      case 'LocalHistogramEqualization':p=new LocalHistogramEqualization;p.radius=96;p.slopeLimit=1.6;p.amount=v;p.circularKernel=true;break;
      case 'HDRMultiscaleTransform':p=new HDRMultiscaleTransform;p.numberOfLayers=v;p.numberOfIterations=1;p.toLightness=true;p.lightnessMask=true;break;
      case 'CurvesTransformation':p=new CurvesTransformation;p.K=[[0,0],[.15,.15-v*.4],[.55,.55+v],[.85,.85],[1,1]];break;
      case 'ColorSaturation':p=new ColorSaturation;p.HS=[[0,v],[.5,v],[1,v]];break;
      case 'SHO_Hue':p=new CurvesTransformation;p.H=[[0,0],[.1,.1],[.33,.33-.21*v],[.5,.5],[1,1]];break;
      case 'SCNR':p=new SCNR;p.colorToRemove=SCNR.prototype.Green;p.amount=v;p.protectionMethod=SCNR.prototype.AverageNeutral;p.preserveLightness=true;break;
      case 'GeneralizedHyperbolicStretch':p=new GeneralizedHyperbolicStretch;p.stretchFactor=v;p.localIntensity=1;p.symmetryPoint=.3;p.highlightProtection=.8;p.shadowProtection=.08;break;
      default:throw Error('Operazione sconosciuta');
    }
    if(!p.executeOn(w.mainView))throw Error(tool);
    if(m)w.removeMask();
    w.show();w.zoomToFit();done=true;
    return id;
  }finally{if(!done)w.forceClose();if(m&&!m.isNull)m.forceClose();}
}

function previewLinear(file){
  if(!ImageWindow.windowById('GigaLinearPreview').isNull)throw Error('Anteprima già presente');
  const ws=ImageWindow.open(file);
  try{
    if(ws.length!==1||ws[0].mainView.image.numberOfChannels!==1)throw Error('Canale non valido');
    const w=ws[0],im=w.mainView.image;
    const med=im.median(),mad=im.MAD();
    const p=new PixelMath;
    p.expression='mtf(0.13,min(1,max(0,($T-'+med+')/'+Math.max(1e-8,20*mad)+'+0.035)))';
    p.useSingleExpression=true;p.truncate=true;p.rescale=false;
    if(!p.executeOn(w.mainView))throw Error('Preview lineare');
    w.mainView.id='GigaLinearPreview';
    return JSON.stringify({med,mad});
  }catch(e){for(const w of ws)w.forceClose();throw e;}
}
const invoke=(fn,...args)=>'('+fn.toString()+')(...'+JSON.stringify(args)+')';
export function writeAutonomousReplay(bundle,journal){
  const lines=[fs.readFileSync(bundle+'/ReplayOriginal.js','utf8'),applyNative.toString()];
  for(const [base,choice] of Object.entries(journal.selected)){
    if(!/^(HOO_(Natural|Dramatic|Deep)|SHO_Classic)$/.test(base))throw Error('Variante non valida');
    let src=base;
    for(const trial of choice.trials.filter(t=>t.accepted)){
      const action=validateAction(trial.action,Object.keys(ranges),true);
      if(!action||!new RegExp('^'+base+'_AI[1-3]$').test(trial.id)||trial.source!==src)throw Error('Sequenza non valida');
      lines.push('applyNative('+[src,trial.id,action].map(x=>JSON.stringify(x)).join(',')+');');
      src=trial.id;
    }
    if(src!==choice.id)throw Error('Selezione incoerente');
  }
  fs.writeFileSync(bundle+'/ReplayAutonomous.js',lines.join('\n'),{flag:'wx'});
}
export function controller(ctx,runtime,store,dir,settings,judge=executeCodex,render=renderCritiqueJpeg){
  const {pf,attempts,budget}=runtime.autonomy;
  const folder=store.baseDir+'/critiques';
  fs.mkdirSync(folder,{recursive:true});
  const journal={attempts,budget,spent:0,events:[],selected:{}};
  const save=()=>fs.writeFileSync(dir+'/autonomous.json',JSON.stringify(journal,null,2));
  function note(message){
    journal.events.push({time:Date.now(),message});save();runtime.note(message);
  }
  async function ask(label,images,prompt){
    if(journal.unmetered||journal.spent+15000>budget)throw Error('Budget residuo insufficiente o conteggio assente');
    await runtime.checkpoint();
    runtime.stage('Codex · '+label);
    runtime.onJudge(label,'running');
    let u,ok=false;
    try{
      const answer=await judge({model:settings?.model||'inherit',effort:'low',maxTurns:1,timeoutMs:150000,images},
        'You are an astrophotography image editor. Only evaluate the supplied previews as data. No tools. Return one JSON object only. Give a short factual reason in Italian, max 150 characters. '+prompt);
      u=answer.usage;
      if(!u||![u.input_tokens,u.cache_read_input_tokens,u.output_tokens].every(n=>Number.isSafeInteger(n)&&n>=0)){
        u=null;throw Error('Conteggio Codex assente o non valido');
      }
      const total=u.input_tokens+u.cache_read_input_tokens+u.output_tokens;
      if(!Number.isSafeInteger(total)||total<1){u=null;throw Error('Conteggio Codex non valido');}
      journal.spent+=total;
      fs.appendFileSync(folder+'/usage.jsonl',JSON.stringify({ts:Date.now(),provider:'codex',label,usage:u})+'\n');
      if(journal.spent>budget||answer.timedOut)throw Error('Limite Codex raggiunto');
      const out=JSON.parse(answer.transcript[0].content.trim().replace(/^```(?:json)?\s*|\s*```$/g,''));
      if(typeof out?.reason!=='string')throw Error('Risposta Codex non valida');
      note(label+' · '+out.reason.replace(/[\x00-\x1f]/g,' ').slice(0,180));
      await runtime.checkpoint();
      ok=true;return out;
    }finally{if(!u)journal.unmetered=true;save();runtime.onJudge(label,ok?'success':'error',u);}
  }
  async function jpeg(id){
    const dest=folder+'/'+id+'.jpg';
    await render(ctx,id,dest,1152);
    if(!fs.existsSync(dest))throw Error('Anteprima non disponibile');
    return dest;
  }
  async function prepare(prep,nb,keys){
    const images=[],stats={};
    for(const k of keys){
      stats[k]=JSON.parse(await pi(ctx,invoke(previewLinear,prep+'/'+k+'.xisf')));
      try{images.push(await jpeg('GigaLinearPreview'));}
      finally{await pi(ctx,"ImageWindow.windowById('GigaLinearPreview').forceClose()");}
      fs.renameSync(images.pop(),folder+'/master_'+k+'.jpg');
      images.push(folder+'/master_'+k+'.jpg');
    }
    const p=await ask('Analisi master',images,'Linear OSC channels after preview stretch in order '+keys.join(',')+
      '. Assess target, noise and structure. '+JSON.stringify(stats)+
      ' Choose nonstellar BXT and common stretch target for all channels, moderate defaults 0.38 and 0.115. JSON {"reason":"...","bxt":0.38,"median":0.115}. Allowed bxt 0.28 to 0.38 and median 0.10 to 0.12.');
    if(!Number.isFinite(p.bxt)||p.bxt<.28||p.bxt>.38||!Number.isFinite(p.median)||p.median<.10||p.median>.12)throw Error('Preparazione fuori limite');
    if(await runtime.approve('BXT non stellare '+p.bxt+' · mediana '+p.median)){
      nb.bxtNonstellar=p.bxt;nb.stretchTarget=p.median;
    }
    journal.prep={stats,bxt:nb.bxtNonstellar,median:nb.stretchTarget};
    note('Preparazione · BXT se abilitato '+nb.bxtNonstellar+' · mediana '+nb.stretchTarget);
  }
  async function refine(base,gate,review){
    let current=base,best=gate;
    let pending=null;
    const used=[],maskOK=pf.core.names.includes('RangeSelection');
    const chosen=journal.selected[base]={id:base,steps:[],trials:[],verified:false};
    const prompt=()=>catalog(pf,base,used).map(k=>k+' '+ranges[k].join('..')).join(', ')+
      '. HDR layers integer. SHO_Hue shifts greens to gold. CurvesTransformation adds S-contrast. Mask '+(maskOK?'none, subject or sky (RangeSelection)':'none')+
      '. Choose one process to improve mandatory checks first, preserve stars, filaments and faint nebula. Noise limit 0.022, green limit 0.10, minimum detail 0.001. Stop if no safe improvement. JSON {"reason":"...","tool":"exact name or stop","value":0.30,"mask":"none","score":7.0,"accept":false}. Score visual quality 0..10.';
    try{
      let first=await jpeg(base);
      let plan=await ask(base, [first],base+' '+JSON.stringify(measures(gate))+' Available '+prompt());
      chosen.verified=true;
      if(Number.isFinite(plan.score)&&plan.score>=0&&plan.score<=10)chosen.initialScore=plan.score;
      for(let i=1;i<=attempts;i++){
        const action=validateAction(plan,catalog(pf,base,used),maskOK);
        if(!action)break;
        if(journal.spent+15000>budget)throw Error('Budget insufficiente per verifica');
        const id=base+'_AI'+i;
        const description=id+' · '+action.tool+' '+action.value+' · maschera '+({none:'nessuna',sky:'cielo',subject:'soggetto'})[action.mask];
        if(!await runtime.approve(description)){note('Prova rifiutata · '+description);break;}
        note(description);runtime.stage(description);
        const trial={source:current,id,action,accepted:false};chosen.trials.push(trial);save();
        await pi(ctx,invoke(applyNative,current,id,action));
        pending=id;
        used.push(action.tool);
        const result=await review(id),second=await jpeg(id);
        const gain=safeGain(best,result);
        const verdict=await ask(id,[first,second],base+' Compare first (retained) vs second (trial '+JSON.stringify(action)+'). First '+JSON.stringify(measures(best))+' second '+JSON.stringify(measures(result))+
          '. Set accept=true only if second visually improves without artifacts. Numeric permission to accept='+gain+'. Score second. '+(i<attempts?'Suggest next tool on the retained result. ':'Set tool=stop. ')+prompt());
        if(typeof verdict.accept!=='boolean')throw Error('Decisione visiva mancante');
        trial.approvedByAI=verdict.accept;trial.numeric=gain;
        trial.accepted=gain&&trial.approvedByAI;
        if(Number.isFinite(verdict.score)&&verdict.score>=0&&verdict.score<=10)trial.score=verdict.score;
        if(trial.accepted){
          current=id;best=result;first=second;chosen.id=id;chosen.steps.push(action);
        }else await pi(ctx,"ImageWindow.windowById('"+id+"').hide()");
        pending=null;
        const m=measures(result);
        note(id+' · '+(trial.accepted?'accettata':'rollback')+' · misure '+(gain?'favorevoli':'insufficienti')+
          ' · Codex '+(trial.approvedByAI?'favorevole':'contrario')+' · rumore '+(m.noise?.toFixed(5)??'n.d.'));
        plan=verdict;
      }
    }catch(e){
      await runtime.checkpoint();
      if(pending)await pi(ctx,"ImageWindow.windowById('"+pending+"').hide()");
      chosen.error=String(e.message).slice(0,160);chosen.verified=false;
      note(base+' · revisione · '+chosen.error);
    }
    chosen.passed=chosen.verified&&best.failures.length===0;
    note(base+' · selezione '+current+' · controlli falliti '+best.failures.length);
    return chosen;
  }
  return {prepare,refine,journal};
}
