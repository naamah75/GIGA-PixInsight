import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {controller,catalog,limits,validateAction,safeGain,writeAutonomousReplay} from '../agents/osc/autonomous.mjs';
import {configFor} from '../agents/osc/control.mjs';
const pf={core:{names:['NoiseXTerminator','RangeSelection','SCNR','CurvesTransformation','HDRMultiscaleTransform']},verdicts:{NoiseXTerminator:'PASS'}};
const id='HOO_Natural';
const act={tool:'NoiseXTerminator',value:.31,mask:'sky',reason:'rumore'};
const gate=(bgNoise,failures=[])=>({failures,metrics:{noise:{bgNoise},detail:{detailScore:.006},core:{coreWhiteFraction:.001,coreRelContrast:.08}}});
test('autonomous OSC requires validated isolated adaptive config and bounds',()=>{
  const r={source:1,mode:'autonomous',variants:['Natural'],sho:false,adaptive:true};
  assert.equal(configFor('job',r,2).osc.mode,r.mode);
  for(const item of [{adaptive:false},{attempts:4},{attempts:0},{manual:'true'},{budget:1e8}])
    assert.throws(()=>configFor('job',{...r,...item},2));
});
test('only allowlisted installed operations, scalar parameters and supported masks',()=>{
  const allowed=catalog(pf,id,[]);
  assert.ok(!allowed.includes('SCNR'));
  assert.ok(catalog(pf,'SHO_Classic',[]).includes('SHO_Hue'));
  assert.ok(!catalog(pf,id,['NoiseXTerminator']).includes('NoiseXTerminator'));
  for(const item of [{tool:'eval'},{tool:'SCNR'},{value:.4},{value:'0.3'},{value:NaN},{tool:'HDRMultiscaleTransform',value:5.1},{mask:'$T'}])
    assert.throws(()=>validateAction({...act,...item},allowed,true));
  assert.throws(()=>validateAction(act,allowed,false));
  assert.deepEqual(validateAction({...act,code:'evil()'},allowed,true),{tool:act.tool,value:.31,mask:'sky'});
});
test('reject new failures, missing measurements and material degradation',()=>{
  assert.equal(safeGain(gate(.03),gate(.01,['DETAIL TOO LOW: bad'])),false);
  assert.equal(safeGain(gate(.03),gate(undefined)),false);
  assert.equal(safeGain(gate(.03),gate(.04)),false);
  assert.equal(safeGain(gate(.03,['noise']),gate(.02)),true);
});
function fixture(t,replies,opts={}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'giga-auto-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const commands=[],events=[];
  const ctx={async pjsr(code){commands.push(code);return {status:'ok'};}};
  const runtime={autonomy:{pf,...limits(opts)},stage(){},note(){},async checkpoint(){},async approve(){return !opts.deny;},onJudge:(...a)=>events.push(a)};
  const judge=async()=>({usage:opts.noUsage?undefined:{input_tokens:opts.input??3000,cache_read_input_tokens:6000,output_tokens:100},transcript:[{content:JSON.stringify(replies.shift())}]});
  const ai=controller(ctx,runtime,{baseDir:dir},dir,{},judge,async(c,i,d)=>fs.writeFileSync(d,'fixture'));
  return {ai,commands,events,dir};
}
test('rollback preserves base for next attempt, replay includes only the approved chain',async t=>{
  const {ai,commands,dir,events}=fixture(t,[act,{tool:'CurvesTransformation',value:.04,mask:'none',accept:false,reason:'rifiuto'},{accept:true,reason:'ok',tool:'stop'}]);
  const s=await ai.refine(id,gate(.025),async()=>gate(.019));
  assert.equal(s.id,id+'_AI2');assert.equal(s.trials[1].source,id);
  assert.equal(commands.length,3);assert.ok(commands[1].includes('.hide()'));
  assert.equal(ai.journal.spent,27300);assert.equal(events.length,6);
  fs.writeFileSync(dir+'/ReplayOriginal.js','// test');
  writeAutonomousReplay(dir,ai.journal);
  const replay=fs.readFileSync(dir+'/ReplayAutonomous.js','utf8');
  assert.ok(replay.includes(id+'_AI2')&&!replay.includes(id+'_AI1'));
});
test('manual rejection and insufficient reserve prevent execution',async t=>{
  for(const opts of [{deny:true},{budget:20000}]){
    const {ai,commands}=fixture(t,[act],opts);
    const s=await ai.refine(id,gate(.03,['noise']),()=>assert.fail());
    assert.equal(s.id,id);assert.equal(commands.length,0);assert.equal(ai.journal.spent,9100);
  }
});
test('AI approval cannot override a numeric rollback',async t=>{
  const {ai}=fixture(t,[act,{accept:true,tool:'stop',reason:'ok'}]);
  const s=await ai.refine(id,gate(.025),async()=>gate(.03));
  assert.equal(s.id,id);assert.equal(s.trials[0].accepted,false);
});
test('budget overrun is counted once, missing usage blocks subsequent turns',async t=>{
  for(const opts of [{noUsage:true},{budget:20000,input:17000}]){
    const {ai,commands,events}=fixture(t,[act,act],opts);
    for(const name of [id,'HOO_Deep']){
      const s=await ai.refine(name,gate(.02),()=>assert.fail());
      assert.equal(s.passed,false);
    }
    assert.equal(ai.journal.spent,opts.noUsage?0:23100);
    assert.equal(events.length,2);
    assert.equal(commands.length,0);
  }
});
test('invalid model plan does not execute, missing verdict hides the trial',async t=>{
  const invalid=fixture(t,[{...act,tool:'run_script'}]);
  assert.equal((await invalid.ai.refine(id,gate(.02),()=>assert.fail())).passed,false);
  assert.equal(invalid.commands.length,0);
  const bad=fixture(t,[act,{}]);
  const choice=await bad.ai.refine(id,gate(.02),async()=>gate(.015));
  assert.equal(choice.passed,false);
  assert.equal(choice.id,id);
  assert.match(bad.commands.at(-1),/HOO_Natural_AI1.*hide/);
});
