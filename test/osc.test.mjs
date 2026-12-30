import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {buildRecipe} from '../agents/osc/recipe.mjs';
import {replayCode} from '../agents/osc/icons.mjs';
import {planOsc} from '../agents/osc/workflow.mjs';
import {extract} from '../agents/osc/frames.mjs';
import {comparison} from '../agents/osc/viewer.mjs';

const cfg={instance:4,haO:'master.xisf',mode:'local',outputDir:'out'};
test('three independent HOO chains with editable native processes',()=>{
  const r=planOsc(cfg);
  assert.deepEqual(r.outputs,['HOO_Natural','HOO_Dramatic','HOO_Deep']);
  assert.equal(r.steps.length,34);
  assert.equal(new Set(r.steps.map(s=>s.id)).size,34);
  const known=new Set(Object.keys(r.files));
  for(const s of r.steps) {
    assert.ok(known.has(s.target));
    if(s.output) {assert.ok(!known.has(s.output));known.add(s.output);}
  }
  assert.equal(r.steps.filter(s=>s.type==='Convolution').length,9);
  assert.ok(!r.files.GigaS);
  assert.ok(r.outputs.every(k=>known.has(k)));
});
test('SHO requires declared registered, distinct data',()=>{
  for(const bad of [{sO:'s.fit'},{sO:cfg.haO,registered:true},{instance:0},{mode:'auto'},{sho:true}])
    assert.throws(()=>planOsc({...cfg,...bad}));
  const r=planOsc({...cfg,sO:'s.fit',registered:true,mode:'assisted'});
  assert.equal(r.files.GigaS,'FILTER_S.xisf');
  assert.equal(r.outputs.at(-1),'SHO_Classic');
  for(const [i,ch] of ['GigaS','GigaH','GigaO'].entries()) assert.ok(r.steps.at(-2).expr[i].includes(ch));
  assert.throws(()=>planOsc(cfg,{approve:true}));
});
test('bounded tuning without arbitrary expressions or changes to defaults',()=>{
  for(const tuning of [{Deep:{h:'X'}},{Deep:{gamma:NaN}},{Deep:{weight:1.2}},{x:{}},{Deep:{a:1}}])
    assert.throws(()=>buildRecipe({tuning}));
  assert.throws(()=>buildRecipe({variants:['Deep','Deep']}));
  const r=buildRecipe({variants:['Natural'],tuning:{Natural:{weight:.5}}});
  assert.equal(r.steps.length,12);
  assert.equal(r.settings.Natural.weight,.5);
  assert.equal(buildRecipe().settings.Natural.weight,.70);
});
test('replay checks pre-existing views and icons before opening files',()=>{
  const portable=replayCode(buildRecipe(),null,true);
  assert.ok(portable.includes('File.extractDrive( #__FILE__ )+File.extractDirectory( #__FILE__ )'));
  new vm.Script(portable.replaceAll('#__FILE__','"C:/test folder/ReplayIcons.js"'));
  const js=replayCode(buildRecipe(),'.',true);
  assert.throws(()=>vm.runInNewContext(js,{ImageWindow:{windowById:id=>({isNull:id!=='HOO_Deep'})}}),/already open/);
  assert.throws(()=>vm.runInNewContext(js,{ImageWindow:{windowById:()=>({isNull:true})},
    ProcessInstance:{fromIcon:()=>null}}),/Wrong icon/);
});
test('mono crop ignored, mismatched S and ambiguous RGB rejected, copies closed',()=>{
  const win=(numberOfChannels,width=10)=>({mainView:{image:{numberOfChannels,width,height:10}},forceClose(){this.closed=true;}});
  const a=[win(1),win(3)],b=[win(3,12)];
  const js='('+extract.toString()+')("a","b","out")';
  assert.throws(()=>vm.runInNewContext(js,{ImageWindow:{open:f=>f==='a'?a:b}}),/dimensions/);
  assert.ok([...a,...b].every(w=>w.closed));
  assert.throws(()=>vm.runInNewContext(js,{ImageWindow:{open:()=>[win(3),win(3)]}}),/one RGB/);
});
test('comparison escapes audit text and exposes gate failures',()=>{
  const html=comparison({HOO_Deep:{failures:['<bad>'],warnings:[]}});
  assert.ok(html.includes('1 controlli falliti')&&html.includes('&lt;bad&gt;')&&!html.includes('<bad>'));
});
