// Target intake adapted for explicitly selected OSC views. No implicit ideal curves.
function gigaClean(s){
   s=String(s??"").replace(/^'|'$/g,"").trim();
   return /^(none|unknown|null|n\/a|undefined|-)$/i.test(s)?"":s;
}
function gigaCurves(xml){
   const list=[];
   for(const m of xml.matchAll(/<Filter\s+name="([^"]+)"\s+channel="([^"]+)"/g))
      list.push({name:m[1].replace(/&amp;/g,"&").replace(/&quot;/g,'"'),channel:m[2]});
   return list;
}
function gigaMatch(db,q,channel){
   const norm=x=>gigaClean(x).toLowerCase().replace(/[^a-z0-9]/g,"");
   const key=norm(q);
   if(!key)return [];
   const names=db.filter(c=>c.channel===channel).map(c=>c.name);
   const exact=names.filter(n=>norm(n)===key);
   if(exact.length)return exact;
   const sensor=key.match(/(?:asi|imx)(\d{3,4})/);
   if(channel==="Q"&&sensor)return names.filter(n=>new RegExp("(^|[^0-9])"+sensor[1]+"([^0-9]|$)").test(n));
   return key.length>=5?names.filter(n=>norm(n).includes(key)):[];
}
function gigaReadMaster(w,channel,overrides,db){
   const v=w.mainView,im=v.image;
   const values={},sources={};
   function set(k,x,src){values[k]=x??null;sources[k]=x==null?"da verificare":src;}
   const kw=k=>w.keywords.find(x=>x.name===k);
   const val=k=>gigaClean(kw(k)?.value);
   const num=k=>val(k)!==""&&Number.isFinite(Number(val(k)))?Number(val(k)):null;
   set("view",v.id,"PixInsight");
   set("file",w.filePath||null,"PixInsight");
   set("geometry",im.width+" × "+im.height+" RGB "+im.bitsPerSample,"vista");
   set("hasWCS",!!w.hasAstrometricSolution,"PixInsight");
   for(const [key,prop,fit] of [["object","Observation:Object:Name","OBJECT"],["camera","Instrument:Camera:Name","INSTRUME"],
       ["filter","Instrument:Filter:Name","FILTER"],["telescope","Instrument:Telescope:Name","TELESCOP"]]){
      let p="";
      try{p=gigaClean(v.propertyValue(prop));}catch(e){}
      const original=p||val(fit);
      const user=gigaClean(overrides[key]);
      if(user&&user!==original&&!(key==="object"&&user===v.id))set(key,user,"utente");
      else set(key,original||null,p?prop:"FITS "+fit);
   }
   for(const k of ["EXPTIME","XPIXSZ","YPIXSZ","XBINNING","YBINNING","FOCALLEN","NCOMBINE"])set(k,num(k),"FITS "+k);
   set("ra",num("RA"),"FITS RA (gradi)");set("dec",num("DEC"),"FITS DEC (gradi)");
   let scale=null;
   if(values.hasWCS)try{
      const a=w.imageToCelestial(im.width/2,im.height/2),b=w.imageToCelestial(im.width/2+1,im.height/2);
      if(Number.isFinite(a.x)&&Number.isFinite(a.y)){
         set("ra",a.x,"centro WCS");set("dec",a.y,"centro WCS");
         const dx=((b.x-a.x+540)%360-180)*Math.cos(a.y*Math.PI/180);
         scale=3600*Math.hypot(dx,b.y-a.y);
      }
   }catch(e){}
   if(Number.isFinite(scale)&&scale>0)set("pixel_scale_arcsec",scale,"WCS locale, asse X");
   else {
      const included=/including binning/i.test(kw("XPIXSZ")?.comment||"");
      const bin=included?1:values.XBINNING;
      set("pixel_scale_arcsec",values.XPIXSZ>0&&bin>0&&values.FOCALLEN>0?
         206.265*values.XPIXSZ*bin/values.FOCALLEN:null,included?"XPIXSZ già binnato / FOCALLEN":"XPIXSZ × XBINNING / FOCALLEN, verificare ricampionamento");
   }
   for(const [key,lo,hi] of [["ra",0,360],["dec",-90,90],["pixel_scale_arcsec",0,Infinity]]){
      const x=overrides[key];
      if(x==null||x==="")continue;
      const n=Number(String(x).replace(",","."));
      if(!Number.isFinite(n)||n<lo||n>hi||(key==="ra"&&n===360)||(key==="pixel_scale_arcsec"&&n===0))throw Error("Valore non valido · "+key);
      if(n!==values[key])set(key,n,"utente");
   }
   const candidates={};
   for(const [key,name,band] of [["qe_curve",values.camera,"Q"],["filter_curve",values.filter,"PAN"]]){
      const matches=gigaMatch(db,name,band);candidates[key]=matches;
      const chosen=overrides[key];
      if(chosen&&db.some(c=>c.channel===band&&c.name===chosen))set(key,chosen,"utente · filters.xspd");
      else set(key,chosen!==""&&matches.length===1&&matches[0].toLowerCase()===String(name).toLowerCase()?matches[0]:null,"filters.xspd");
   }
   const missing=["object","camera","filter","telescope","ra","dec","pixel_scale_arcsec","qe_curve","filter_curve"].filter(k=>values[k]==null);
   return {channel,values,sources,candidates,missing};
}
