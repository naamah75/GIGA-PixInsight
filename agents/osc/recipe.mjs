// The same process graph drives live runs, native icons and offline replay.
export const styles = {
  Natural:  { h:.94, o:1.03, weight:.70, mid:.435, sat:2.24, local:.39, floor:.068, gamma:1.02, hue:[-.055,.019,.058], wide:.29, amplitude:.91 },
  Dramatic:{ h:.90, o:1.12, weight:.96, mid:.407, sat:2.46, local:.39, floor:.057, gamma:1.10, hue:[-.035,.006,.02], wide:.29, amplitude:.91 },
  Deep:     { h:1, o:1.05, weight:.58, mid:.42, sat:2.16, local:.43, floor:.069, gamma:.94, hue:[-.065,.024,.069], wide:.43, amplitude:.87 },
};
export const inputs = { GigaH:'FILTER_Ha.xisf', GigaO:'FILTER_O.xisf', GigaSH:'stars_linear_H.xisf', GigaSO:'stars_linear_O.xisf' };
export const rolloff = '$T-0.96*max(0,$T-0.74)*max(0,$T-0.74)';

function pm(id, target, output, expr, precise=false) {
  return { id, target, output, type:'PixelMath', expr:[expr].flat(), precise };
}
function balanced(input, gain) {
  return 'med('+input+')+'+gain+'*('+input+'-med('+input+'))';
}
function tone(seed, p, lum, tag) {
  const bgR=.11413+p.h*(.075-.11413), bgB=.11265+p.o*(.085-.11265);
  const bgG=bgB*p.weight+bgR*(1-p.weight);
  const d='('+lum+'-'+(.52*bgR+.48*bgB)+')';
  return [bgR,bgG,bgB].map((bg,c)=>{
    const ch='('+seed+'['+c+']-'+bg+')';
    const color='('+ch+'-'+d+')*('+p.sat+'-'+(p.sat-.55)+'*exp(-16*max(0,'+d+')))';
    const detail=p.local+'*('+lum+'-'+tag+'Low)+0.24*('+lum+'-'+tag+'Fine)';
    const x='max(0.00001,'+d+'+'+color+'+('+p.hue[c]+')*max(0,'+d+')+'+detail+')';
    const t='mtf('+p.mid+',min(1,'+x+'))';
    const stretched='exp('+p.gamma+'*ln(max(0.000001,'+t+')))';
    const neb='('+p.floor+'+'+p.amplitude+'*'+stretched+'+min(0,'+d+')*0.74+'+p.wide+'*('+lum+'-'+tag+'Wide))';
    return '1-(1-min(0.982,max(0.016,'+neb+')))*(1-mtf(0.66,GigaStars['+c+']))';
  });
}

export function buildRecipe({ sho=false, variants=Object.keys(styles), tuning={} }={}) {
  if (!Array.isArray(variants) || !variants.length || variants.some(n=>typeof n!=='string'||!Object.hasOwn(styles,n)) ||
      new Set(variants).size!==variants.length) throw Error('Invalid HOO variants');
  if (!tuning || typeof tuning!=='object' || Array.isArray(tuning) ||
      Object.entries(tuning).some(([k,v])=>!variants.includes(k)||!v||typeof v!=='object'||Array.isArray(v)))
    throw Error('Invalid tuning');
  const files = { ...inputs };
  const stars = [.85,.44,.19].map(w=>'0.978*mtf(0.0075,min(1,'+w+'*GigaSH+'+((1-w)*.68)+'*GigaSO))');
  const steps = [pm('GIGA_00_Stars','GigaSH','GigaStars',stars)];
  const outputs = [], settings = {};
  for (const name of variants) {
    const p = {...styles[name]};
    for (const [k,v] of Object.entries(tuning[name] || {})) {
      if(k==='local'&&Number.isFinite(v)&&v>=.3&&v<=.5){p.local=v;continue;}
      if (!['h','o','weight','mid','sat','gamma'].includes(k) || !Number.isFinite(v) ||
        (k==='weight' ? v<0 || v>1 : k==='mid' ? v<=0 || v>=1 : v<=0 || v>4)) throw Error('Invalid '+name+' '+k);
      p[k]=v;
    }
    settings[name]=p;
    const tag='G'+name.slice(0,2), seed=tag+'Seed', id='HOO_'+name, prefix='GIGA_'+name+'_';
    const h=tag+'H', o=tag+'O';
    steps.push(pm(prefix+'01_H','GigaH',h,balanced('GigaH',p.h),true),
      pm(prefix+'02_O','GigaO',o,balanced('GigaO',p.o),true),
      pm(prefix+'03_Color','GigaH',seed,[h,p.weight+'*'+o+' + '+(1-p.weight)+'*'+h,o],true));
    const lum='(0.52*'+seed+'[0]+0.48*'+seed+'[2])';
    let index=4;
    for (const [key,sigma] of [['Low',13],['Wide',55],['Fine',4]]) {
      steps.push(pm(prefix+'0'+index+++'_'+key,seed,tag+key,lum),
        {id:prefix+'0'+index+++'_Blur'+sigma,type:'Convolution',target:tag+key,sigma});
    }
    steps.push(pm(prefix+'10_Compose',seed,id,tone(seed,p,lum,tag)),pm(prefix+'11_Lights',id,null,rolloff));
    outputs.push(id);
  }
  if (sho) {
    files.GigaS='FILTER_S.xisf';
    // True SII in red, Ha in green and OIII in blue. The common star layer is unchanged.
    steps.push(pm('GIGA_SHO_01_Color','GigaH','SHO_Classic',['GigaS','GigaH','GigaO'].map((ch,i)=>
      '1-(1-'+ch+')*(1-mtf(0.66,GigaStars['+i+']))')),pm('GIGA_SHO_02_Lights','SHO_Classic',null,rolloff));
    outputs.push('SHO_Classic');
  }
  return {version:1,files,steps,outputs,settings};
}
