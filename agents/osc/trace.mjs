import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);

// Instrument call sites, never the PixInsight prototypes. Preserve the receiver,
// argument evaluation order and return value, including conditional execution.
export function instrument(code){
  if(!/\.execute(On|Global)\s*\(/.test(code))return code;
  const ts=require('typescript');
  const src=ts.createSourceFile('osc.js',code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  if(src.parseDiagnostics.length)throw Error('PJSR non analizzabile');
  const edits=[],classes=new Set();
  function visit(n){
    if(ts.isNewExpression(n)&&ts.isIdentifier(n.expression))classes.add(n.expression.text);
    if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&!n.questionDotToken){
      const prop=n.expression,method=prop.name.text;
      if(['executeOn','executeGlobal'].includes(method)&&!prop.questionDotToken){
        edits.push([n.getStart(src),n.getStart(src),'gigaExec(']);
        edits.push([prop.expression.end,n.arguments.pos,',"'+method+'",__gigaTypes'+(n.arguments.length?',':'')]);
      }
    }
    ts.forEachChild(n,visit);
  }
  visit(src);
  if(!edits.length)return code;
  const names=[...classes].filter(n=>/^[A-Z][a-zA-Z0-9]+$/.test(n));
  for(const [a,b,t] of edits.sort((a,b)=>b[0]-a[0]))code=code.slice(0,a)+t+code.slice(b);
  return 'var __gigaTypes='+JSON.stringify(names)+';\n'+code;
}

export function prepareTrace(cmd,stage,stack){
  const origin=(stack||'').split('\n').filter(l=>!l.includes('ctx.pjsr')).map(l=>l.replaceAll('\\','/').match(/\/agents\/((?:osc|ops|llm)\/[\w/-]+\.mjs:\d+)/)?.[1])
    .find(x=>x&&!x.startsWith('ops/bridge.')&&!x.startsWith('osc/control.'));
  cmd.trace={stage,origin:origin||cmd.tool};
  const p=cmd.parameters;
  if(cmd.tool==='run_script'&&typeof p?.code==='string'){
    try{p.code=instrument(p.code);}catch{cmd.trace.origin+=' · solo script';}
  }
}

// Embedded only in the dedicated worker. One snapshot per command also
// preserves very short steps and the last started operation after a crash.
export function makeTrace(){
  let seq=0,rows=[],step='';
  function flush(){
    try{
      writeTextFile(BRIDGE_DIR+'/trace-'+seq+'.json',JSON.stringify(rows));
      const last=rows[rows.length-1];
      const live=last.status==='running'||rows[0].status!=='running'?last:rows[0];
      writeTextFile(BRIDGE_DIR+'/live.json',JSON.stringify(live));
    }catch{}
  }
  function begin(cmd){
    step='';seq++;
    rows=[{at:Date.now(),name:cmd.tool==='run_script'?'PJSR':cmd.tool,
      target:cmd.trace?.origin||'',detail:cmd.trace?.stage||'',status:'running'}];
    flush();
  }
  function finish(r,status){
    if(!r)return;
    r.status=status;r.ms=Date.now()-r.at;flush();
  }
  function exec(p,method,types,...args){
    let name='ProcessInstance',target='',detail=step;
    step='';
    try{
      for(const type of types){
        try{if(p instanceof eval(type)){name=type;break;}}catch{}
      }
      if(name==='ProcessInstance'&&p.constructor?.name&&p.constructor.name!=='Object')name=p.constructor.name;
      target=args[0]?.id||'';
      const fields={
        BlurXTerminator:['correct_only','sharpen_stars','sharpen_nonstellar','adjust_star_halos','auto_nonstellar_psf'],
        NoiseXTerminator:['denoise','detail'],StarXTerminator:['output_stars','unscreen_stars','overlap'],
        Convolution:['sigma','shape','aspectRatio'],PixelMath:['newImageId','use64BitWorkingImage','rescale'],
        IntegerResample:['zoomFactor'],Resample:['xSize','ySize'],
        LocalHistogramEqualization:['radius','slopeLimit','amount'],
        HDRMultiscaleTransform:['numberOfLayers','numberOfIterations','toLightness','lightnessMask'],
        SCNR:['amount','preserveLightness'],RangeSelection:['lowRange','highRange','fuzziness','smoothness','invert'],
        GeneralizedHyperbolicStretch:['stretchFactor','localIntensity','symmetryPoint','highlightProtection','shadowProtection'],
        ColorSaturation:['HS'],CurvesTransformation:['K','H']
      };
      for(const key of fields[name]||[]){
        const v=p[key];
        if(v!==undefined&&v!=='')detail+='  '+key+'='+ (typeof v==='number'?+v.toFixed(5):String(v).slice(0,60));
      }
    }catch{}
    const row={at:Date.now(),name,target,detail:detail.trim(),status:'running'};
    rows.push(row);flush();
    try{
      const result=p[method](...args);
      finish(row,result===false?'error':'success');
      return result;
    }catch(e){finish(row,'error');throw e;}
  }
  return {begin,exec,step:s=>{step=s;},end:status=>finish(rows[0],status)};
}
