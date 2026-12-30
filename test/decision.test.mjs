import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {planChannel} from '../agents/osc/decision.mjs';
import {discoverCatalogs,verdicts} from '../agents/osc/preflight.mjs';
import {comparison} from '../agents/osc/viewer.mjs';
const rc=['BlurXTerminator','NoiseXTerminator','StarXTerminator'];
const names=[...rc,'PixelMath','Convolution','GradientCorrection'];
const baseline={core:{names,version:'1.9.6'},scripts:[],system:{workspaceFreeBytes:15*2**30},xterminators:rc.map(name=>({name,ran:true,device:'gpu',version:'2.7',mlVersion:'5'}))};
const pf={...baseline,...verdicts(baseline)};
const intake={masters:[{channel:'HaO',values:{pixel_scale_arcsec:.98}},{channel:'SO',values:{pixel_scale_arcsec:3}}]};
const metrics={edgeSpread:1,median:.004,mad:.0002,noise:.00004};
const decide=(delta={},key='H',source=pf)=>planChannel(source,intake,key,{...metrics,...delta},1.5);
test('low noise omits both denoise passes',()=>{
  const p=decide({noise:.00001});
  assert.equal(p.order,'skip');
  assert.ok(!p.tools.some(s=>s.includes('NXT')));
});
test('moderate noise denoises only the starless data',()=>{
  const p=decide();
  assert.ok(p.sharpen);
  assert.deepEqual(p.tools,['BXT correct','BXT sharpen','SXT','NXT starless','Stretch']);
  assert.equal(decide({},'S').sharpen,false);
});
test('high noise moves denoise before SXT and suppresses sharpening',()=>{
  const p=decide({noise:.00016,edgeSpread:1.6});
  assert.deepEqual(p.tools,['GradientCorrection','BXT correct','NXT linear','SXT','Stretch','NXT post']);
});
test('invalid input, incomplete RC test and unavailable GC stop the affected channel',()=>{
  for(const delta of [{median:.4},{noise:NaN},{mad:0},{edgeSpread:-1}])assert.throws(()=>decide(delta));
  assert.throws(()=>decide({},'H',{...pf,verdicts:{...pf.verdicts,StarXTerminator:'UNKNOWN'}}));
  const limited={...pf,core:{names:names.slice(0,-1)}};
  assert.throws(()=>decide({edgeSpread:2},'H',limited));
  assert.equal(decide({edgeSpread:1.5},'H',limited).gradient,false);
});
test('local SP without release assignment never authorizes SPCC',()=>{
  const r=verdicts({...baseline,catalogs:{files:['gdr4sp-s-1.xpsd']},gaia:{releases:[{files:[],valid:false}]}});
  assert.equal(r.verdicts.gaiaSp,'UNASSIGNED');
  assert.equal(r.flows.HOO,'ready');
  assert.notEqual(r.flows.SPCC,'database verified');
});
test('catalog discovery restricts the scan to files in the catalog directory',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'giga-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const f of ['MARS.xmars','gdr4sp-01.xpsd','other.xmlm'])fs.writeFileSync(path.join(dir,f),'');
  fs.mkdirSync(path.join(dir,'bad.xmars'));
  assert.equal(discoverCatalogs(dir).files.length,2);
});
test('comparison includes escaped adaptive decisions',()=>{
  const d=decide();
  d.reasons.push('<unsafe>');
  const html=comparison({},[d]);
  assert.match(html,/NXT starless/);
  assert.match(html,/&lt;unsafe&gt;/);
});
test('adaptive channel export cannot fall through to classic cache reads',()=>{
  const code=fs.readFileSync(new URL('../agents/llm/narrowband-prep.mjs',import.meta.url),'utf8');
  assert.match(code,/!nb.noCache && !opts.noCache && !opts.decide/);
  assert.match(code,/if\(!opts.decide\)try \{ await saveNbCache/);
  assert.match(code,/const out=path.join\(outputDir,m.id\+'\.xisf'\);[\s\S]*?w\.saveAs[\s\S]*?continue;\s*\}\s*const cf = path.join\(cacheDir/);
});
import {retryNoise} from '../agents/osc/decision.mjs';
import {retrySteps} from '../agents/osc/icons.mjs';
test('only a single isolated background noise failure may trigger one repair',()=>{
  const failure='BACKGROUND TOO NOISY: *** FAILS NOISE GATE (dark sky) ***';
  assert.ok(retryNoise('HOO_Deep',{failures:[failure]}));
  assert.ok(!retryNoise('HOO_Deep_NXT',{failures:[failure]}));
  assert.ok(!retryNoise('HOO_Deep',{failures:[failure,'contrast']}));
  assert.ok(!retryNoise('HOO_Deep',{failures:[]}));
  assert.ok(!retryNoise('SHO_Classic',{failures:[failure]}));
});
test('NXT retry targets only a distinct newly created copy',()=>{
  const [copy,nxt]=retrySteps('HOO_Deep');
  assert.equal(copy.target,'HOO_Deep');
  assert.equal(copy.output,'HOO_Deep_NXT');
  assert.equal(nxt.target,copy.output);
  assert.equal(nxt.type,'NoiseXTerminator');
  assert.throws(()=>retrySteps('other'));
});
