import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {configFor,folder,privateWatcher,usageFor} from '../agents/osc/control.mjs';
import {createBridgeContext} from '../agents/ops/bridge.mjs';
const request={source:1,mode:'local',variants:['Natural','Deep'],target:'NGC 2175',sho:false};
const id='job-1798457770239-86326826';
test('Control Center never accepts the source instance or paths from request',()=>{
  for(const key of ['../run',id+'/..','x',id+'-test'])assert.throws(()=>folder(key));
  const job=folder(id);
  assert.throws(()=>configFor(job,request,1));
  assert.throws(()=>configFor(job,{...request,source:'1'},2));
  assert.throws(()=>configFor(job,{...request,mode:'automatic'},2));
  const cfg=configFor(job,{...request,haO:'../original.xisf',provider:'other'},2);
  assert.equal(cfg.osc.haO,path.join(job,'HaO.xisf'));
  assert.equal(cfg.provider,'codex');
  assert.equal(cfg.osc.instance,2);
  assert.deepEqual(cfg.osc.variants,request.variants);
});
test('second master requires explicit registration',()=>{
  const job=folder(id);
  assert.throws(()=>configFor(job,{...request,sho:true},3));
  assert.equal(configFor(job,{...request,mode:'assisted',sho:true,registered:true},3).osc.sO,path.join(job,'SO.xisf'));
});
test('private watcher uses only the job IPC folder',()=>{
  const src=fs.readFileSync(new URL('../pjsr/pixinsight-mcp-watcher.js',import.meta.url),'utf8');
  const w=privateWatcher(src,'C:\\Test folder\\bridge');
  assert.match(w,/var BRIDGE_DIR = "C:\/Test folder\/bridge";/);
  assert.ok(!w.includes('File.homeDirectory + "/.pixinsight-mcp/bridge"'));
  assert.ok(!w.includes('#define MCP_WITH_SOLVER'));
  assert.throws(()=>privateWatcher('old version','x'));
});
test('cancellation stops a send before a command becomes visible',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'giga-cc-'));
  t.after(()=>fs.rmdirSync(dir));
  const ctx=createBridgeContext({cmdDir:dir,resDir:dir,beforeSend(){throw Error('cancel');}});
  await assert.rejects(ctx.listImages(),/cancel/);
  assert.deepEqual(fs.readdirSync(dir),[]);
});
test('Codex reference estimate counts cached input once',()=>{
  const r=usageFor({input_tokens:32257,cache_read_input_tokens:88594,output_tokens:1094,calls:7});
  assert.equal(r.total,121945); assert.equal(r.usd,.119201);
});
test('panel snapshots copies and starts a detached worker without running a watcher',()=>{
  const panel=fs.readFileSync(new URL('../pjsr/GIGA/GIGAControlCenter.js',import.meta.url),'utf8');
  new vm.Script(panel.replace(/^#.*$/gm,'').replaceAll('#__FILE__','"GIGAControlCenter.js"'));
  assert.match(panel,/^#feature-icon GIGA\.svg$/m);
  assert.match(panel,/Bitmap\.fromSVGFile\(icons\+"GIGA\.svg"/);
  assert.ok(fs.existsSync(new URL('../pjsr/GIGA/GIGA.svg',import.meta.url)));
  assert.match(panel,/ExternalProcess\.startDetached\(node,\[worker,id\]\)/);
  assert.doesNotMatch(panel,/runWatcher\(|view\.window\.saveAs|view\.window\.forceClose/);
  assert.match(panel,/#feature-id GIGAControlCenter : NAAMAH Systems > GIGA Control Center/);
});
