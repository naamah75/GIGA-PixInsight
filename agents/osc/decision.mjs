// A single optional repair for a local HOO candidate. Never relax the gate.
export function retryNoise(id,gate){
  return /^HOO_(Natural|Dramatic|Deep)$/.test(id)&&gate.failures.length===1&&
    /^BACKGROUND TOO NOISY: .*FAILS NOISE GATE/.test(gate.failures[0]);
}

// Local OSC policy. Only the executor maps these bounded decisions to PJSR.
export function planChannel(pf,intake,key,g,limit,preference=null){
  const has=name=>pf.core.names.includes(name);
  for(const name of ['PixelMath','Convolution','StarXTerminator','BlurXTerminator','NoiseXTerminator']){
    if(!has(name)||(/Terminator$/.test(name)&&!['PASS','WARN'].includes(pf.verdicts[name])))
      throw Error('Processo non verificato · '+name);
  }
  if(pf.verdicts.disk!=='PASS')throw Error('Spazio insufficiente');
  const {edgeSpread,median,mad,noise}=g;
  if(![edgeSpread,median,mad,noise,limit].every(Number.isFinite)||median<=0||median>=.2||mad<=0||noise<0||edgeSpread<0)
    throw Error('Controlla linearità e statistiche del canale '+key);
  const target=intake?.masters?.find(m=>m.channel===(key==='S'?'SO':'HaO'))?.values||{};
  const scale=target.pixel_scale_arcsec;
  const ratio=noise/mad;
  const noisy=ratio>=.55,quiet=ratio<.12;
  const gradient=edgeSpread>limit;
  if(gradient&&!has('GradientCorrection'))throw Error('Gradiente oltre soglia ma GradientCorrection assente');
  const order=quiet?'skip':noisy?'before':'after';
  const sharpen=!preference?.correctOnly&&!noisy&&Number.isFinite(scale)&&scale>0&&scale<=2;
  const post=noisy;
  const tools=[...(gradient?['GradientCorrection']:[]),'BXT correct',...(sharpen?['BXT sharpen']:[]),
    ...(order==='before'?['NXT linear']:[]),'SXT',...(order==='after'?['NXT starless']:[]),'Stretch',...(post?['NXT post']:[])];
  const reasons=[
    'Bordo '+(Number.isFinite(g.rawSpread)?g.rawSpread.toFixed(2)+'σ · robusto ':'')+edgeSpread.toFixed(2)+'σ, soglia '+limit+'σ · '+(gradient?'prova su copia':'preservo il fondo'),
    'Rumore relativo '+ratio.toFixed(2)+' · '+(quiet?'evito denoise':noisy?'denoise prima delle stelle e dopo lo stretch':'denoise sulla nebulosa senza stelle'),
    'Scala '+(Number.isFinite(scale)?scale.toFixed(3):'ignota')+' arcsec/px · '+(sharpen?'dettaglio moderato':preference?.correctOnly?'solo correzione per preferenza':'solo correzione ottica'),
    'OSC a banda stretta · SPCC esclusa sui canali sintetici, MGC richiede dati fotometrici calibrati'];
  return {key,metrics:g,ratio,scale:scale??null,filter:target.filter??null,gradient,order,post,sharpen,tools,reasons};
}
