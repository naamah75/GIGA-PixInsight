import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {makeTrace,instrument,prepareTrace} from '../agents/osc/trace.mjs';
function worker(){
  const files={};
  const ctx=vm.createContext({BRIDGE_DIR:'test',writeTextFile:(key,v)=>files[key]=JSON.parse(v)});
  const trace=vm.runInContext('('+makeTrace.toString()+')()',ctx);
  ctx.gigaExec=trace.exec;
  trace.begin({tool:'run_script',trace:{origin:'osc/frames.mjs:4',stage:'Estrazione'}});
  return {trace,files,run:code=>vm.runInContext(instrument(code),ctx)};
}
test('trace records actual calls, not strings, constructors or skipped branches',()=>{
  const {trace,files,run}=worker();
  trace.step('GIGA_Natural_05_Blur13');
  assert.equal(run(`
   class Convolution {constructor(){this.sigma=13;} executeOn(v){return v.value+this.sigma;}}
   const steps=[new Convolution]; const str='foo.executeOn(v)';
   if(false)steps[0].executeOn({});
   steps[0].executeOn({id:'GNaLow',value:1});`),14);
  trace.end('success');
  const rows=files['test/trace-1.json'];
  assert.equal(rows.length,2);
  assert.equal(rows[1].name,'Convolution');
  assert.equal(rows[1].target,'GNaLow');
  assert.match(rows[1].detail,/Blur13.*sigma=13/);
  assert.equal(rows[0].status,'success');
  assert.equal(files['test/live.json'].status,'success');
});
test('failed process, throw and subsequent command keep distinct results',()=>{
  const {trace,files,run}=worker();
  assert.equal(run('var p={executeGlobal(){return false;}}; p.executeGlobal()'),false);
  assert.throws(()=>run('var q={executeOn(){throw Error("bad")}}; q.executeOn({})'),/bad/);
  trace.end('error');trace.begin({tool:'list_open_images'});trace.end('success');
  assert.deepEqual(files['test/trace-1.json'].map(r=>r.status),['error','error','error']);
  assert.equal(files['test/trace-2.json'][0].name,'list_open_images');
});
test('script source and fallback preserve invalid code without copying its body to metadata',()=>{
  const cmd={tool:'run_script',parameters:{code:'broken.executeOn('}};
  prepareTrace(cmd,'check','at fn (file:///C:/project/agents/ops/stretch.mjs:42:4)');
  assert.equal(cmd.parameters.code,'broken.executeOn(');
  assert.deepEqual(cmd.trace,{origin:'ops/stretch.mjs:42 · solo script',stage:'check'});
});
