import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {personalize,history,setup} from '../agents/osc/preferences.mjs';
import {buildRecipe} from '../agents/osc/recipe.mjs';

const request={adaptive:true,usePreferences:true,sho:false,intake:{masters:[{channel:'HaO',values:{
  camera:'ASI585MC',telescope:'FF90 APO',filter:'L-eNhance'}}]}};
const osc={variants:['Dramatic','Natural']};
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'giga-pref-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const save=(file,v)=>fs.writeFileSync(file,JSON.stringify(v));
  function vote(n,extra={},failures=[]){
    const id='job-1798542295011-'+n,job=path.join(root,id),dir=path.join(job,'results','OSC-Test');
    fs.mkdirSync(dir,{recursive:true});
    const v={version:1,active:true,style:'Natural',updated:n,color:-1,light:1,oxygen:1,contrast:1,note:'private',...extra};
    save(job+'/request.json',request);
    save(job+'/preference.json',v);
    save(job+'/status.json',{dir,id,state:'review',gates:[{name:'HOO_'+v.style,failures:0}]});
    save(dir+'/HOO_'+v.style+'.json',{failures,metrics:{noise:{bgNoise:.019}}});
    return job;
  }
  return {root,vote};
}
test('only explicit compatible feedback changes a selected HOO recipe',t=>{
  const {root,vote}=fixture(t);
  assert.equal(personalize(root,request,osc),null);
  vote(1);
  const p=personalize(root,request,osc);
  assert.deepEqual(p.variants,['Natural','Dramatic']);
  assert.deepEqual(p.values,{o:1.09,sat:2.09,mid:.425,local:.415});
  assert.ok(!JSON.stringify(p).includes('private'));
  const r=buildRecipe({variants:p.variants,tuning:{Natural:p.values}});
  assert.equal(r.outputs[0],'HOO_Natural');
  assert.equal(r.settings.Natural.local,.415);
  assert.equal(buildRecipe().settings.Natural.local,.39);
  assert.throws(()=>buildRecipe({tuning:{Natural:{local:2}}}));
});
test('classic, disabled, SHO, unknown or different setup and deselected style stay unchanged',t=>{
  const {root,vote}=fixture(t);vote(1);
  for(const delta of [{adaptive:false},{usePreferences:false},{sho:true},{intake:null}]){
    assert.equal(personalize(root,{...request,...delta},osc),null);
  }
  for(const filter of ['none','L-Synergy','']){
    const req=structuredClone(request);req.intake.masters[0].values.filter=filter;
    assert.equal(personalize(root,req,osc),null);
  }
  assert.equal(personalize(root,request,{variants:['Deep']}),null);
});
import {planChannel} from '../agents/osc/decision.mjs';
import vm from 'node:vm';
test('disabled, malformed or failed feedback never influences the recipe',t=>{
  const {root,vote}=fixture(t);
  vote(1,{active:false});vote(2,{color:3});vote(3,{},['noise']);vote(4,{style:'Unknown'});
  const j=vote(5);fs.writeFileSync(j+'/preference.json','bad');
  assert.deepEqual(history(root,setup(request.intake)),[]);
});
test('recent tie-break, voting and bounded corrections',t=>{
  const {root,vote}=fixture(t);
  vote(1);vote(2,{style:'Dramatic'});
  assert.equal(personalize(root,request,osc).style,'Dramatic');
  vote(3,{oxygen:-1});
  assert.equal(personalize(root,request,osc).values.o,1.03);
  for(let n=4;n<=25;n++)vote(n);
  const p=personalize(root,request,osc);
  assert.equal(p.votes.length,20);
  assert.equal(p.values.o,1.09);
});
test('preference can suppress sharpening but cannot bypass a failed tool',t=>{
  const {root,vote}=fixture(t);vote(1,{correctOnly:true});
  const p=personalize(root,request,osc);
  const names=['PixelMath','Convolution','StarXTerminator','BlurXTerminator','NoiseXTerminator'];
  const pf={core:{names},verdicts:Object.fromEntries([...names,'disk'].map(n=>[n,'PASS']))};
  const intake={masters:[{channel:'HaO',values:{pixel_scale_arcsec:1}}]};
  const run=p=>planChannel(pf,intake,'H',{noise:.0002,mad:.001,median:.01,edgeSpread:1},1.5,p);
  assert.equal(run().sharpen,true);
  assert.equal(run(p).sharpen,false);
  pf.verdicts.BlurXTerminator='FAIL';
  assert.throws(()=>run(p));
});
test('native dialog saves and suspends the same vote in isolation',t=>{
  const {root,vote}=fixture(t);const job=vote(1);
  const controls=[];
  class Control{
    constructor(){this.currentItem=0;controls.push(this);}
    addItem(){} clear(){} setMinWidth(){} add(){} addStretch(){} adjustToContents(){} execute(){} ok(){}
  }
  const ctx={safe:f=>f,read:p=>JSON.parse(fs.readFileSync(p)),File:{writeTextFile:fs.writeFileSync},
    Dialog:Control,VerticalSizer:Control,HorizontalSizer:Control,Edit:Control,Label:Control,ComboBox:Control,PushButton:Control,CheckBox:Control};
  vm.runInNewContext(fs.readFileSync(new URL('../pjsr/GIGA/Preferences.jsh',import.meta.url),'utf8'),ctx);
  ctx.gigaPreferenceJobs=()=>[{folder:job,id:path.basename(job),dir:'OSC-test',v:request.intake.masters[0].values,items:[{name:'Natural',noise:.019}]}];
  ctx.gigaPreferences();
  const active=controls.find(c=>c.text?.startsWith('Usa questo voto'));
  const save=controls.find(c=>c.text==='Salva voto');
  active.checked=false;save.onClick();
  assert.equal(personalize(root,request,osc),null);
  active.checked=true;save.onClick();
  assert.equal(personalize(root,request,osc).votes.length,1);
});
