// Standalone functions serialized into PixInsight's V8 engine.
export function extract(primary, sulfur, folder) {
  const owned=[];
  let width, height;
  function open(file,id) {
    const wins=ImageWindow.open(file);
    owned.push(...wins);
    const rgb=wins.filter(w=>w.mainView.image.numberOfChannels===3);
    if(rgb.length!==1) throw Error('Expected one RGB master per file');
    const v=rgb[0].mainView, im=v.image;
    if(im.numberOfChannels!==3 || (width && (width!==im.width || height!==im.height)))
      throw Error('Expected registered RGB frames with identical dimensions');
    width=im.width; height=im.height;
    v.id=id;
    return v;
  }
  function channel(v,id,expr) {
    const p=new PixelMath;
    p.expression=expr; p.useSingleExpression=true; p.createNewImage=true;
    p.newImageId='GigaExtract'+id; p.newImageColorSpace=PixelMath.Gray;
    p.newImageSampleFormat=PixelMath.f32; p.truncate=true; p.rescale=false;
    if(!p.executeOn(v)) throw Error('Extraction failed '+id);
    const w=ImageWindow.windowById(p.newImageId);
    if(w.isNull) throw Error('Missing channel '+id);
    owned.push(w);
    const dest=folder+'/'+id+'.xisf';
    if(File.exists(dest)||!w.saveAs(dest,false,false,false,false)) throw Error('Cannot save '+id);
  }
  try {
    const a=open(primary,'GigaRGB');
    const b=sulfur && open(sulfur,'GigaSII');
    channel(a,'H','GigaRGB[0]');
    channel(a,'O','0.65*GigaRGB[1]+0.35*GigaRGB[2]');
    if(b) channel(b,'S','GigaSII[0]');
    return JSON.stringify([width,height]);
  } finally {for(const w of owned.reverse()) if(!w.isNull) w.forceClose();}
}

export function exportVariant(id,dir) {
  const w=ImageWindow.windowById(id), im=w.mainView.image, dest=dir+'/'+id;
  if(im.numberOfChannels!==3 || File.exists(dest+'.xisf') || File.exists(dest+'.png')) throw Error('Unsafe export');
  const p=new ImageWindow(im.width,im.height,3,16,false,true,'GigaPNG');
  try {
    p.mainView.beginProcess();
    try {p.mainView.image.apply(im);} finally {p.mainView.endProcess();}
    if(!p.saveAs(dest+'.png',false,false,false,false)) throw Error('PNG export failed');
  } finally {p.forceClose();}
  if(!w.saveAs(dest+'.xisf',false,false,false,false)) throw Error('XISF export failed');
  w.mainView.id=id;
  return id;
}
