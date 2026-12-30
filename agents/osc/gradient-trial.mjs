// Serialized into the dedicated PixInsight V8 worker. Use no external closures.
export function borderStats(img){
  const w=img.width,h=img.height,median=img.median(),mad=img.MAD()*1.4826;
  if(w<8||h<8||!(mad>0))throw Error('Griglia di fondo non misurabile');
  const edge=[],sides=[[],[],[],[]];
  try{
    for(let y=0;y<8;y++)for(let x=0;x<8;x++){
      if(x!==0&&x!==7&&y!==0&&y!==7)continue;
      img.selectedRect=new Rect(Math.floor(x*w/8),Math.floor(y*h/8),Math.floor((x+1)*w/8),Math.floor((y+1)*h/8));
      const z=(img.median()-median)/mad;
      if(!Number.isFinite(z))throw Error('Mediana non valida');
      edge.push(z);
      if(!x)sides[0].push(z);
      if(x===7)sides[1].push(z);
      if(!y)sides[2].push(z);
      if(y===7)sides[3].push(z);
    }
  }finally{img.resetSelections();}
  const sort=a=>a.sort((x,y)=>x-y);
  sort(edge);
  const mid=sides.map(a=>{sort(a);return (a[3]+a[4])/2;});
  const direction=Math.hypot(mid[0]-mid[1],mid[2]-mid[3]);
  const trimmed=edge[25]-edge[2];
  const diff=[],step=Math.max(1,Math.floor(Math.sqrt(w*h/10000)));
  for(let y=0;y<h;y+=step)for(let x=0;x+1<w;x+=step)
    diff.push(Math.abs(img.sample(x,y)-img.sample(x+1,y)));
  sort(diff);
  return {median,mad,noise:diff[Math.floor(diff.length/2)]*1.4826/Math.sqrt(2),
    edgeMin:edge[0],edgeMax:edge[27],rawSpread:edge[27]-edge[0],trimmed,direction,
    edgeSpread:Math.min(trimmed,direction)};
}

export function acceptsGradient(before,after){
  return Number.isFinite(after.edgeSpread)&&after.edgeSpread>=0&&after.edgeSpread<before.edgeSpread*.95&&
    after.edgeSpread*after.mad<before.edgeSpread*before.mad&&after.trimmed<=before.trimmed&&
    after.direction<=before.direction&&after.noise<=before.noise*1.1&&after.median>0&&after.median<.2;
}

export function gradientTrial(id,before,measure,accept){
  const src=ImageWindow.windowById(id);
  if(src.isNull||src.mainView.image.numberOfChannels!==1)throw Error('Canale non disponibile');
  const im=src.mainView.image;
  const trial=new ImageWindow(im.width,im.height,1,im.bitsPerSample,im.isReal,false,'GigaGradientTrial');
  function copy(to,from){
    to.beginProcess();
    try{to.image.apply(from);}finally{to.endProcess();}
  }
  try{
    copy(trial.mainView,im);
    let after;
    try{
      const p=new GradientCorrection;
      if(!p.executeOn(trial.mainView))return {applied:false,reason:'processo non eseguito'};
      after=measure(trial.mainView.image);
    }catch(e){return {applied:false,reason:String(e).slice(0,200)};}
    const applied=accept(before,after);
    if(applied)copy(src.mainView,trial.mainView.image);
    return {applied,after,reason:applied?'miglioramento verificato':'miglioramento insufficiente'};
  }finally{trial.forceClose();}
}
export async function tryGradient(ctx,id,before){
  const code='JSON.stringify(('+gradientTrial.toString()+')('+JSON.stringify(id)+','+JSON.stringify(before)+','+borderStats.toString()+','+acceptsGradient.toString()+'))';
  const r=await ctx.pjsr(code);
  if(r.status!=='ok')throw Error(r.error?.message||'Prova gradiente interrotta');
  return JSON.parse(r.result);
}
