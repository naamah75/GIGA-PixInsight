import fs from 'node:fs';
import path from 'node:path';
import {styles} from './recipe.mjs';

const jobId=/^job-\d{13}-\d{1,9}$/;
const axes=['oxygen','color','light','contrast'];
const clean=x=>typeof x==='string'?x.toLowerCase().replace(/[^a-z0-9]/g,''):'';
export function setup(intake){
  if(!Array.isArray(intake?.masters))return '';
  const v=intake.masters.find(m=>m?.channel==='HaO')?.values;
  const keys=['camera','telescope','filter'].map(k=>clean(v?.[k]));
  return keys.every(k=>k&&!['none','unknown','na','null','undefined'].includes(k))?keys.join('/'):'';
}
function read(file){
  try{
    if(fs.lstatSync(file).isSymbolicLink())return null;
    return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  }catch{return null;}
}
export function history(root,key){
  if(!key||!fs.existsSync(root))return [];
  const votes=[];
  for(const entry of fs.readdirSync(root,{withFileTypes:true})){
    if(!entry.isDirectory()||!jobId.test(entry.name))continue;
    const job=path.join(root,entry.name);
    const v=read(path.join(job,'preference.json'));
    if(v?.version!==1||v.active!==true||!Number.isSafeInteger(v.updated)||
       typeof v.style!=='string'||!Object.hasOwn(styles,v.style)||!axes.every(k=>[-1,0,1].includes(v[k])))continue;
    const s=read(path.join(job,'status.json'));
    if(s?.id!==entry.name||!['done','review'].includes(s.state)||typeof s.dir!=='string'||
       !/^OSC-[\w-]+$/.test(path.basename(s.dir))||path.dirname(path.resolve(s.dir))!==path.join(path.resolve(job),'results'))continue;
    const req=read(path.join(job,'request.json'));
    if(setup(req?.intake)!==key||req.sho!==false)continue;
    const name='HOO_'+v.style;
    if(!Array.isArray(s.gates)||!s.gates.some(g=>g?.name===name&&g.failures===0))continue;
    const report=read(path.join(s.dir,name+'.json'));
    const noise=report?.metrics?.noise?.bgNoise;
    if(!Array.isArray(report?.failures)||report.failures.length||!Number.isFinite(noise)||noise<0)continue;
    votes.push({id:s.id,style:v.style,updated:v.updated,correctOnly:v.correctOnly===true,noise,...Object.fromEntries(axes.map(k=>[k,v[k]]))});
  }
  return votes.sort((a,b)=>b.updated-a.updated).slice(0,20);
}

// Use only explicit feedback. Always start from the original recipe, never compound it.
export function personalize(root,request,osc){
  if(request.adaptive!==true||request.usePreferences!==true||request.sho!==false||osc.sO)return null;
  const key=setup(request.intake);
  const votes=history(root,key).filter(v=>osc.variants.includes(v.style));
  if(!votes.length)return null;
  const weights=new Map();
  for(const v of votes)weights.set(v.style,(weights.get(v.style)||0)+1);
  const style=[...weights.keys()].sort((a,b)=>weights.get(b)-weights.get(a))[0];
  const group=votes.filter(v=>v.style===style),base=styles[style];
  const avg=k=>group.reduce((a,v)=>a+v[k],0)/group.length;
  const guarded=avg('noise')>.015;
  const delta=k=>guarded&&avg(k)>0?avg(k)*.5:avg(k);
  const round=x=>Number(x.toFixed(5));
  const values={o:round(base.o+.06*avg('oxygen')),sat:round(base.sat+.15*avg('color')),
    mid:round(base.mid-.02*delta('light')),local:round(base.local+.05*delta('contrast'))};
  const variants=[style,...osc.variants.filter(k=>k!==style)];
  const correctOnly=group.filter(v=>v.correctOnly).length>group.length/2;
  const summary='Preferenze HOO · '+style+' · '+group.length+(group.length===1?' voto':' voti')+' · OIII '+values.o+' · saturazione '+values.sat+
    ' · mezzitoni '+values.mid+' · contrasto locale '+values.local+(correctOnly?' · BXT solo correzione su tutti i canali':'');
  return {version:1,key,style,variants,values,correctOnly,guarded,meanNoise:avg('noise'),votes,summary};
}
