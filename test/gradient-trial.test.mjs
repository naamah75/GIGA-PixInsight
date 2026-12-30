import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {borderStats,gradientTrial,acceptsGradient} from '../agents/osc/gradient-trial.mjs';
function grid(fn){
  const img={width:8,height:8,median(){return this.selectedRect?fn(this.selectedRect.x,this.selectedRect.y):10;},
    MAD:()=>1/1.4826,resetSelections(){this.selectedRect=null;},sample:fn};
  return vm.runInNewContext('('+borderStats.toString()+')(img)',{img,Rect:class{constructor(x,y){this.x=x;this.y=y;}}});
}
test('isolated bright edge does not imply a gradient',()=>{
  const r=grid((x,y)=>x===3&&!y?13:10);
  assert.equal(r.rawSpread,3);assert.equal(r.edgeSpread,0);
});
test('broad directional gradients survive trimming',()=>{
  assert.ok(grid((x,y)=>10+x*.5).edgeSpread>1.5);
  assert.ok(grid((x,y)=>10+y*.5).edgeSpread>1.5);
});
for(const mode of ['worse','failed','improved','noisy']){
  test('temporary trial '+mode,()=>{
    const src={numberOfChannels:1,value:1,apply(other){this.value=other.value;}};
    let closed=0;
    class Window{
      constructor(){this.mainView={image:{...src},beginProcess(){},endProcess(){}};}
      forceClose(){closed++;}
      static windowById(){const w=new Window();w.mainView.image=src;return w;}
    }
    class GC{executeOn(v){v.image.value=2;if(mode==='failed')throw Error('rejected');return true;}}
    const before={edgeSpread:2,trimmed:2,direction:2,mad:1,median:.01,noise:.001};
    const measure=()=>({...before,edgeSpread:mode==='worse'?3:1,noise:mode==='noisy'?.01:.001});
    const result=vm.runInNewContext('('+gradientTrial.toString()+')("H",before,measure,accept)',{ImageWindow:Window,GradientCorrection:GC,before,measure,accept:acceptsGradient});
    assert.equal(result.applied,mode==='improved');assert.equal(src.value,mode==='improved'?2:1);assert.equal(closed,1);
  });
}
