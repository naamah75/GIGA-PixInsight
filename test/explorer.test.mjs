import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {location,verdicts,inspect} from '../agents/osc/preflight.mjs';
import {gaiaPjsr,marsPjsr,xterminatorsPjsr,interpretMarsRun,interpretXterminator} from '../agents/osc/vendor/probes.mjs';
import {normalizeWinPathsInCode} from '../agents/ops/platform.mjs';

const load=name=>fs.readFileSync(new URL('../pjsr/GIGA/'+name+'.jsh',import.meta.url),'utf8');
const lib={};
vm.runInNewContext(load('Intake'),lib);
const master=(keywords={},more={})=>({mainView:{id:'Master',image:{width:100,height:100,bitsPerSample:32}},
  keywords:Object.entries(keywords).map(([name,value])=>({name,value})),...more});
const read=(w,overrides={},db=[])=>lib.gigaReadMaster(w,'HaO',overrides,db);
const names=['BlurXTerminator','NoiseXTerminator','StarXTerminator','PixelMath','Convolution'];
const core={names,version:'1.9.6',instance:2};

test('Explorer only lists processes, without constructing them',()=>{
  let n=0;
  class ProcessInstance{}
  class Sample extends ProcessInstance{constructor(){super();n++;}toSource(){return 'defaults';}}
  const api={ProcessInstance,Sample,Other:class{},CoreApplication:{}};
  vm.runInNewContext(load('Inventory'),api);
  assert.deepEqual([...api.gigaInventory().names],['Sample']);
  assert.equal(n,0);
  assert.throws(()=>api.gigaDetails('Other'));
  assert.equal(api.gigaDetails('Sample').defaults,'defaults');
  assert.equal(n,1);
});
test('WCS has precedence and handles RA wrap, metadata remain intact',()=>{
  const w=master({RA:3,FILTER:"'none'"},{hasAstrometricSolution:true,imageToCelestial:x=>({x:x===50?359.9999:0.0001,y:0})});
  const m=read(w,{filter:'Optolong L-eNhance'});
  assert.equal(m.sources.filter,'utente');
  assert.equal(m.values.ra,359.9999);
  assert.ok(Math.abs(m.values.pixel_scale_arcsec-0.72)<1e-6);
  assert.equal(read(w).values.filter,null);
});
test('Scale needs known binning and never counts explicit binning twice',()=>{
  const w=master({XPIXSZ:4,FOCALLEN:400});
  assert.equal(read(w).values.pixel_scale_arcsec,null);
  w.keywords.push({name:'XBINNING',value:2});
  assert.ok(Math.abs(read(w).values.pixel_scale_arcsec-4.1253)<1e-10);
  w.keywords[0].comment='including binning';
  assert.ok(Math.abs(read(w).values.pixel_scale_arcsec-2.06265)<1e-10);
});
test('QE candidates remain proposals, incorrect bands are rejected',()=>{
  const db=lib.gigaCurves('<Filter name="Sony IMX585" channel="Q"/><Filter name="Alt 585" channel="Q"/><Filter name="Ideal" channel="PAN"/>');
  const w=master({INSTRUME:'ZWO ASI585MC Pro'});
  assert.equal(read(w,{},db).candidates.qe_curve.length,2);
  assert.equal(read(w,{qe_curve:'Ideal'},db).values.qe_curve,null);
  assert.equal(read(w,{qe_curve:'Sony IMX585'},db).values.qe_curve,'Sony IMX585');
});
test('Coordinates validate ranges and accept the origin',()=>{
  assert.deepEqual(location({ra:0,dec:0}),[0,0]);
  assert.equal(location({ra:0,dec:91}),null);
  assert.equal(location({ra:null,dec:0}),null);
  assert.throws(()=>read(master(),{ra:360}));
});
test('Windows bridge preserves the syntax of every probe',()=>{
  for(const s of [gaiaPjsr(0,0),marsPjsr(['C:\\Local Files\\a.xmars'],0,0),xterminatorsPjsr()]){
    new vm.Script(normalizeWinPathsInCode(s));
  }
  assert.match(gaiaPjsr(0,0),/s.centerRA = 0; s.centerDec = 0;/);
});
test('MARS reports the least covered band, RC reads the active device',()=>{
  const m=interpretMarsRun({log:['4 reference image(s) available','0 reference image(s) available']});
  assert.equal(m.referenceImages,0);
  assert.equal(interpretMarsRun({log:['Invalid or corrupted XMARS file']}).status,'corrupt');
  assert.equal(interpretXterminator({name:names[0],installed:true,ok:true,log:['Using GPU']}).device,'gpu');
});
test('No Gaia inheritance, no false readiness on RC failure or low disk',()=>{
  const p={core,system:{workspaceFreeBytes:11*2**30},scripts:[],sourceGaia:{search:{ok:true,sources:10}}};
  assert.equal(verdicts(p).verdicts.gaiaSp,'UNKNOWN');
  assert.equal(verdicts(p).flows.HOO,'unverified');
  p.xterminators=[{name:names[0],ran:false}];
  assert.match(verdicts(p).flows.HOO,/blocked/);
  p.system.workspaceFreeBytes=0;
  assert.match(verdicts(p).flows.HOO,/disco/);
});
test('Quick preflight calls inventory only, persists reports, rejects primary instance',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'giga-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let calls=0;
  const ctx={pjsr:async code=>{calls++;assert.match(code,/gigaInventory/);return {result:JSON.stringify(core)};}};
  await inspect(ctx,dir,{source:1},()=>{},false);
  assert.equal(calls,1);
  assert.ok(fs.existsSync(path.join(dir,'agentic/work/target-info.md')));
  await assert.rejects(inspect(ctx,dir,{source:2},()=>{},false),/dedicata/);
});
