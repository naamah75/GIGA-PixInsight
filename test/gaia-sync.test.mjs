import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {assignments,configureWorker} from '../agents/osc/gaia-sync.mjs';
import {normalizeWinPathsInCode} from '../agents/ops/platform.mjs';

const file='C:/Catalogs/data.xpsd';
const source={releases:[{release:'DR4/SP',files:[file],valid:true,ok:true,meanSpectra:true}]};
const entries=assignments(source,()=>true);
function worker(instance=2,count=0){
  const files=new Map(),writes=[];
  class Gaia{
    static DataRelease_4_SP=7;
    executeGlobal(){
      if(this.command==='configure'){
        assert.equal(this.astrometricIndexFilePath,'');
        writes.push(this.dataRelease);files.set(this.dataRelease,this.databaseFilePaths);
      }
      this.databaseFilePaths=files.get(this.dataRelease)||[];
      this.isValid=this.databaseHasMeanSpectrumData=this.databaseFilePaths.length>0;
      this.astrometricIndexFilePath='unrelated.xpsd';
      return true;
    }
  }
  const ctx={Gaia,ImageWindow:{windows:Array(count)},CoreApplication:{instance},File:{exists:()=>true}};
  const run=(source=1,target=2)=>JSON.parse(vm.runInNewContext(normalizeWinPathsInCode('('+configureWorker.toString()+')(...'+JSON.stringify([source,target,entries])+')'),ctx));
  return {run,files,writes};
}
test('only complete SP assignments from the source can be reused',()=>{
  assert.equal(entries.length,1);
  for(const delta of [{files:[]},{files:['C:/bad.txt']},{files:[file,file]},{files:['../x.xpsd']},{release:'DR3'},{error:'invalid'},{valid:false},{meanSpectra:false}]){
    assert.deepEqual(assignments({releases:[{...source.releases[0],...delta}]},()=>true),[]);
  }
  assert.deepEqual(assignments(source,()=>false),[]);
});
test('worker assigns only the missing release and then leaves it alone',()=>{
  const {run,writes,files}=worker();
  files.set(3,[['different']]);
  assert.equal(run()[0].status,'assigned');
  assert.equal(run()[0].status,'matched');
  assert.deepEqual(writes,[7]);
  assert.equal(files.get(3)[0][0],'different');
});
test('custom catalog paths stay in place',()=>{
  const {run,writes,files}=worker();
  files.set(7,[['C:/custom.xpsd']]);
  assert.equal(run()[0].status,'preserved');
  assert.equal(writes.length,0);
});
test('primary, occupied and unexpected instances refuse configuration',()=>{
  assert.throws(()=>worker(1).run(2,1));
  assert.throws(()=>worker(2).run(2,2));
  assert.throws(()=>worker(2,1).run());
  assert.throws(()=>worker(3).run());
});
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {inspect} from '../agents/osc/preflight.mjs';
test('deep preflight forwards the same coordinates to MARS after Gaia',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gaia-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));

  t.mock.method(os,'homedir',()=>dir);
  const local=path.join(dir,'AppData','Local','PixInsight','Catalogs');
  fs.mkdirSync(local,{recursive:true});
  fs.writeFileSync(path.join(local,'example.xmars'),'');
  const results=[{names:['Gaia'],instance:2,version:'1.9.6'},{releases:[]},
    {runs:[{file:'example.xmars',ok:true,log:['2 reference image(s) available']}]},[]];
  const sent=[];
  const ctx={pjsr:async s=>{sent.push(s);return {result:JSON.stringify(results.shift())};}};
  const request={source:1,intake:{masters:[{values:{ra:92.43,dec:20.51},sources:{}}]}};
  const data=await inspect(ctx,dir,request,()=>{},true,2);
  assert.match(sent[1],/centerRA = 92\.43/);
  assert.match(sent[2],/92\.43, 20\.51/);
  assert.equal(data.mars.covered,true);
});
