import fs from 'node:fs';
import path from 'node:path';
import { buildRecipe } from './recipe.mjs';

// These two functions are also embedded in the portable V8 script.
function processFor(step) {
  if(step.type==='NoiseXTerminator'){
    const n=new NoiseXTerminator;
    n.denoise=.32;n.detail=.15;
    return n;
  }
  if (step.type === 'Convolution') {
    const c = new Convolution;
    c.mode=Convolution.Parametric; c.shape=2; c.aspectRatio=1; c.sigma=step.sigma;
    return c;
  }
  const p = new PixelMath;
  p.expression=step.expr[0]; p.useSingleExpression=step.expr.length===1;
  if (!p.useSingleExpression) { p.expression1=step.expr[1]; p.expression2=step.expr[2]; }
  p.use64BitWorkingImage=!!step.precise; p.truncate=true; p.rescale=false;
  p.createNewImage=!!step.output;
  if (step.output) {
    p.newImageId=step.output;
    p.newImageColorSpace=p.useSingleExpression ? PixelMath.Gray : PixelMath.RGB;
    p.newImageSampleFormat=PixelMath.f32;
  }
  return p;
}

function replay(recipe, dir, useIcons) {
  const owned=[], keep=[], dims=[];
  let success=false;
  const ids = Object.keys(recipe.files).concat(recipe.steps.filter(s=>s.output).map(s=>s.output));
  for (const id of ids) if (!ImageWindow.windowById(id).isNull) throw Error('View already open: '+id);
  const processes=recipe.steps.map(s=>{
    const p=useIcons ? ProcessInstance.fromIcon(s.id) : processFor(s);
    if (!p || p.processId()!==s.type) throw Error('Wrong icon: '+s.id);
    if (s.type==='PixelMath' && (p.createNewImage!==!!s.output || (s.output && p.newImageId!==s.output)))
      throw Error('Keep target and output id unchanged: '+s.id);
    return p;
  });
  try {
    for (const id of Object.keys(recipe.files)) {
      const file=dir+'/inputs/'+recipe.files[id];
      if (!File.exists(file)) throw Error('Missing input: '+file);
      const a=ImageWindow.open(file);
      owned.push(...a);
      if (a.length!==1) throw Error('Expected one mono image in '+file);
      const im=a[0].mainView.image;
      if (!dims.length) dims.push(im.width,im.height);
      if (im.numberOfChannels!==1 || im.width!==dims[0] || im.height!==dims[1]) throw Error('Input mismatch: '+id);
      a[0].mainView.id=id;
    }
    for (let i=0;i<recipe.steps.length;i++) {
      const s=recipe.steps[i],target=ImageWindow.windowById(s.target);
      if (s.output && !ImageWindow.windowById(s.output).isNull) throw Error('Duplicate output '+s.output);
      if (target.isNull || !owned.some(w=>w.mainView.id===s.target)) throw Error('Invalid target '+s.target);
      if (typeof gigaProcessStep==='function') gigaProcessStep(s.type,s.id);
      if (!processes[i].executeOn(target.mainView)) throw Error('Failed: '+s.id);
      if (s.output) {
        const w=ImageWindow.windowById(s.output);
        if (w.isNull) throw Error('Missing output '+s.output);
        owned.push(w);
        if (recipe.outputs.includes(s.output)) keep.push(w);
      }
    }
    for (const w of keep) { w.show(); w.zoomToFit(); }
    success=true;
    return JSON.stringify(keep.map(w=>w.mainView.id));
  } finally {
    for (const w of owned.reverse()) if (!w.isNull && (!success || !keep.includes(w))) w.forceClose();
  }
}

function serialize(recipe) {
  const parts=[], icons=[];
  for (const s of recipe.steps) {
    const p=processFor(s);
    const instance=s.id+'_instance';
    const raw=p.toSource('XPSM 1.0').trim();
    if (!/^<instance [^>]* id="[^"]+"/.test(raw)) throw Error('Unknown XPSM format');
    parts.push(raw.replace(/ id="[^"]+"/,' id="'+instance+'"'));
    const col=['Stars','Natural','Dramatic','Deep','SHO'].findIndex(key=>s.id.includes(key));
    const row=Number(s.id.match(/_(\d\d)_/)[1]);
    icons.push('<icon id="'+s.id+'" instance="'+instance+'" xpos="'+(45+225*Math.max(0,col-1))+'" ypos="'+(30+55*row)+'" workspace="GIGA"/>');
  }
  return ['<?xml version="1.0" encoding="UTF-8"?>','<xpsm version="1.0" xmlns="http://www.pixinsight.com/xpsm">', ...parts,...icons,'</xpsm>'].join('\n');
}

const quotePath = p => JSON.stringify(path.resolve(p).replaceAll('\\','/'));
export async function pi(ctx,code) {
  const result=await ctx.pjsr(code);
  if (result.status==='error') throw Error(result.error?.message || 'PJSR error');
  return result.result;
}

export function replayCode(recipe,dir,useIcons=false) {
  const root=dir ? quotePath(dir) : '(File.extractDrive( #__FILE__ )+File.extractDirectory( #__FILE__ ))';
  return '('+replay.toString()+')('+JSON.stringify(recipe)+','+root+','+useIcons+')';
}

export async function runRecipe(ctx,recipe,dir,useIcons=false) {
  const result=await pi(ctx,processFor.toString()+'\n'+replayCode(recipe,dir,useIcons));
  const ids=JSON.parse(result);
  if (JSON.stringify(ids)!==JSON.stringify(recipe.outputs)) throw Error('Incomplete replay');
  return ids;
}

export function retrySteps(id){
  if(!/^HOO_(Natural|Dramatic|Deep)$/.test(id))throw Error('Unsupported variant');
  const prefix='GIGA_'+id.slice(4),output=id+'_NXT';
  return [{id:prefix+'_12_Copy',type:'PixelMath',target:id,output,expr:['$T[0]','$T[1]','$T[2]']},
    {id:prefix+'_13_Denoise',type:'NoiseXTerminator',target:output}];
}
export async function applyRetry(ctx,id){
  const steps=retrySteps(id);
  const code=`(function(steps){
    var output=steps[0].output;
    if(!ImageWindow.windowById(output).isNull)throw Error('Duplicate repair');
    for(var i=0;i<steps.length;i++){
      var v=ImageWindow.windowById(steps[i].target);
      if(v.isNull||!processFor(steps[i]).executeOn(v.mainView))throw Error('Repair failed');
    }
    return output;
  })(${JSON.stringify(steps)})`;
  const result=await pi(ctx,processFor.toString()+'\n'+code);
  if(result!==steps[0].output)throw Error('Repair output missing');
  return result;
}
export async function writeBundle(ctx,dir,sources,options={},retries=[]) {
  const recipe=buildRecipe(options);
  for(const id of retries){
    if(!recipe.outputs.includes(id))throw Error('Missing retry target');
    recipe.steps.push(...retrySteps(id));recipe.outputs.push(id+'_NXT');
  }
  fs.mkdirSync(dir,{recursive:true});
  fs.mkdirSync(path.join(dir,'inputs'));
  for (const [id,file] of Object.entries(recipe.files))
    fs.copyFileSync(sources[id],path.join(dir,'inputs',file),fs.constants.COPYFILE_EXCL);
  const xml=await pi(ctx,processFor.toString()+'\n('+serialize.toString()+')('+JSON.stringify(recipe)+')');
  if (!xml.endsWith('</xpsm>') || xml.split('<icon ').length-1!==recipe.steps.length) throw Error('Incomplete XPSM');
  const write=(file,data)=>fs.writeFileSync(path.join(dir,file),data,{flag:'wx'});
  write('GIGA.xpsm',xml);
  write('recipe.json',JSON.stringify(recipe,null,2));
  write('Targets.txt',recipe.steps.map(s=>s.id+'  ->  '+s.target+'  =>  '+(s.output||s.target)).join('\n'));
  for (const [file,useIcons] of [['ReplayIcons.js',true],['ReplayOriginal.js',false]]) {
    write(file,'#engine v8\n// Generated by GIGA. Inputs stay on disk. Existing views are never replaced.\n'+
      processFor.toString()+'\n'+replayCode(recipe,null,useIcons)+';\n');
  }
  return recipe;
}
