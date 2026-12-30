// Read-only Explorer. Catalog membership never grants process execution rights.
function gigaSourceGaia(intake){
   const v=intake.masters[0]?.values;
   const known=Number.isFinite(v?.ra)&&Number.isFinite(v?.dec)&&v.ra>=0&&v.ra<360&&Math.abs(v.dec)<=90;
   try{return JSON.parse(gigaGaia(known?v.ra:0,known?v.dec:0));}catch(e){return {error:String(e)};}
}
function gigaExplorer(parent,api){
   const inv=gigaInventory(),d=new Dialog;
   d.windowTitle="GIGA Process Explorer   ·   PixInsight "+inv.version+"   /   "+inv.build;
   const box=(...items)=>{const s=new VerticalSizer;s.spacing=7;s.margin=10;items.forEach(x=>s.add(x));return s;};
   const row=(...items)=>{const s=new HorizontalSizer;s.spacing=7;items.forEach(x=>x?s.add(x):s.addStretch());return s;};
   const label=t=>{const x=new Label(d);x.text=t;return x;};
   const button=(t,fn)=>{const b=new PushButton(d);b.text=t;b.onClick=safe(fn);return b;};
   const edit=(s="")=>{const e=new Edit(d);e.text=s;return e;};
   const input=edit(), list=new ComboBox(d), count=label(inv.names.length+" processi");
   const summary=new TextBox(d);summary.readOnly=true;summary.setMinSize(650,300);
   const usage={BlurXTerminator:"OSC · correzione e dettaglio",NoiseXTerminator:"OSC · riduzione rumore",StarXTerminator:"OSC · separazione stelle",PixelMath:"OSC · canali e composizione",Convolution:"OSC · contrasto locale",GradientCorrection:"OSC · correzione condizionale",Gaia:"Preflight · cataloghi",MultiscaleGradientCorrection:"Preflight · MARS"};
   let visible=[];
   function describe(){
      const name=visible[list.currentItem];
      if(!name){summary.text="Nessuna corrispondenza";return;}
      try{
         const p=gigaDetails(name);
         const flag=x=>x===true?"sì":x===false?"no":"n.d.";
         summary.text=[name+"   ·   "+(p.category||"categoria n.d."),usage[name]||"Inventario · nessuna nuova autorizzazione GIGA",
            "Viste "+flag(p.views)+"   /   Globale "+flag(p.global),"","PARAMETRI PREDEFINITI",p.defaults,"","COSTANTI",
            ...Object.keys(p.constants).map(k=>k+" = "+p.constants[k])].join("\n");
      }catch(e){summary.text=name+" · "+String(e);}
   }
   function search(){
      visible=inv.names.filter(n=>n.toLowerCase().includes(input.text.trim().toLowerCase()));
      list.clear();visible.forEach(n=>list.addItem(n));
      count.text=visible.length+" / "+inv.names.length+" processi";
      if(visible.length)list.currentItem=Math.max(0,visible.indexOf("BlurXTerminator"));
      describe();
   }
   input.onTextUpdated=search;list.onItemSelected=describe;search();
   const directory=()=>{const id=read(home+"/explorer.json")?.id;return valid(id)?home+"/"+id:"";};
   const state=label("Ultimo preflight");
   function refresh(){
      const f=directory(),s=f&&read(f+"/status.json");
      state.text=s?String(s.stage).slice(0,76):"Preflight completo non ancora eseguito";
   }
   function prior(){
      const f=directory(),p=f&&read(f+"/agentic/preflight.json");
      if(!p){summary.text="Nessun rapporto completo disponibile.";return;}
      const lines=[p.checkedAt+"   ·   PI "+p.core.version+" build "+p.core.build,
         "Risultato storico · ripetere dopo aggiornamenti o cambio del campo",
         "OSC   "+p.flows.HOO+"    /    SPCC   "+p.flows.SPCC,
         "RAM   "+(p.system.totalMemoryBytes/2**30).toFixed(1)+" GiB    /    Disco libero   "+(p.system.workspaceFreeBytes/2**30).toFixed(1)+" GiB"];
      for(const [which,g] of [["principale",p.sourceGaia],["di lavoro",p.gaia]]){
         const arr=g?.releases?.filter(r=>r.valid).map(r=>r.release)||[];
         lines.push("Gaia "+which+"   "+(g?.error||(!g?"non verificato":arr.join(", ")||"nessun catalogo valido"))+(g?.search?"   /   "+g.search.sources+" sorgenti":""));
      }
      const statusText={assigned:"percorsi assegnati",matched:"già sincronizzato",preserved:"configurazione diversa conservata",unsupported:"non supportato",error:"errore"};
      for(const row of p.gaiaSync||[])lines.push(row.release+"   ·   "+statusText[row.status]+(row.error?"   "+row.error:""));
      if(p.astrometry){
         lines.push("WCS  "+(p.astrometry.hasWCS==null?"n.d.":p.astrometry.hasWCS?"presente":"assente")+"   /   "+p.astrometry.online);
         lines.push("Gaia/SP principale "+p.astrometry.sourceSP+" · lavoro "+p.astrometry.localSP+" · XPSD locali "+p.catalogs.files.filter(f=>/\.xpsd$/i.test(f)).length);
      }
      lines.push("MARS   "+(p.mars?.status||"n.d.")+"   /   copertura "+(p.mars?.covered==null?"non verificata":p.mars.covered?"sì":"no"));
      for(const r of p.mars?.results||[])lines.push(r.file.split("/").pop()+"   ·   "+r.status+"   /   riferimenti "+(r.referenceImages??"n.d."));
      for(const x of p.xterminators||[])lines.push(x.name+"   "+p.verdicts[x.name]+"   "+(x.version||"—")+"   /   ML "+(x.mlVersion||"—")+"   /   "+(x.device||"—"));
      for(const x of p.scripts)lines.push(x.name+"   "+(x.installed?x.version||"presente":"non trovato"));
      summary.text=lines.join("\n");
   }
   function run(){
      if(File.exists(home+"/active.json")||running(read(directory()+"/status.json")))throw Error("Altro lavoro in corso.");
      const intake=api.intake(),sourceGaia=gigaSourceGaia(intake);
      const id="job-"+Date.now()+"-"+Math.floor(Math.random()*1e8),dir=home+"/"+id;
      File.createDirectory(dir,true);
      File.writeTextFile(dir+"/request.json",JSON.stringify({source:CoreApplication.instance,sourceGaia,mode:"local",variants:["Natural"],sho:false,preflightOnly:true,intake}));
      File.writeTextFile(dir+"/status.json",JSON.stringify({state:"queued",stage:"Avvio preflight",updated:Date.now()}));
      File.writeTextFile(home+"/explorer.json",JSON.stringify({id}));
      try{
         const ok=ExternalProcess.startDetached(node,[worker,id]);
         if(ok===false||ok===0)throw Error("Avvio preflight fallito");
      }catch(e){File.writeTextFile(dir+"/status.json",JSON.stringify({state:"error",stage:String(e)}));throw e;}
      if(File.exists(GIGA_MONITOR))try{api.monitor(id);}catch(e){console.warningln(String(e));}
      d.ok();parent.ok();
   }
   const folder=button("Rapporti",()=>{
      if(directory())ExternalProcess.startDetached("explorer.exe",[directory().split("/").join(String.fromCharCode(92))]);
   });
   const top=row(label("Cerca"),input,null,count);
   d.sizer=box(top,list,summary,state,label("Il preflight assegna i cataloghi Gaia/SP mancanti nella nuova istanza e prova RC Astro e MARS."),
      row(button("Parametri",describe),button("Ultimo esito",prior),folder,null,button("Preflight completo",run),button("Chiudi",()=>d.cancel())));
   refresh();d.adjustToContents();d.execute();
}

function gigaTargetDialog(master,db,previous){
   const d=new Dialog;d.windowTitle="GIGA Target Intake   ·   "+master.channel;
   const s=new VerticalSizer;s.margin=12;s.spacing=8;d.sizer=s;
   const fields={},v=master.values;
   function add(title,w){const l=new Label(d);l.text=title;l.setMinWidth(155);const r=new HorizontalSizer;r.spacing=8;r.add(l);r.add(w,100);s.add(r);}
   const info=new Label(d);info.text=v.view+"    /    "+v.geometry+"    /    "+(v.hasWCS?"WCS presente":"senza WCS");s.add(info);
   for(const [k,title] of Object.entries({object:"Oggetto",camera:"Camera",filter:"Filtro",telescope:"Telescopio",ra:"AR (gradi)",dec:"Dec (gradi)",pixel_scale_arcsec:"Scala (arcsec/px)"})){
      const e=new Edit(d);e.setMinWidth(355);e.text=String(v[k]??"");e.toolTip=master.sources[k];fields[k]=e;add(title,e);
   }
   const choices={};
   for(const [key,band,title] of [["qe_curve","Q","Curva QE"],["filter_curve","PAN","Curva filtro OSC"]]){
      const c=new ComboBox(d),candidates=master.candidates[key];
      const names=["",...new Set([...candidates,...db.filter(x=>x.channel===band).map(x=>x.name)])];
      names.forEach(n=>c.addItem(n?(candidates.includes(n)?"★ ":"")+n:"Non assegnata"));
      c.currentItem=Math.max(0,names.indexOf(v[key]||""));choices[key]={c,names};add(title,c);
   }
   const note=new Label(d);note.text="★ Corrispondenza proposta. Conferma la curva o lasciala non assegnata.\n"+db.length+" curve nel database locale. I valori vuoti restano da verificare.";s.add(note);
   const preview=new TextBox(d);preview.readOnly=true;preview.setMinHeight(116);
   preview.text=Object.keys(v).map(k=>k+"    "+(v[k]??"—")+"    ·    "+master.sources[k]).join("\n");s.add(preview);
   const buttons=new HorizontalSizer;buttons.spacing=8;buttons.addStretch();
   const cancel=new PushButton(d);cancel.text="Annulla";cancel.onClick=()=>d.cancel();buttons.add(cancel);
   const save=new PushButton(d);save.text="Conferma";buttons.add(save);s.add(buttons);
   let result=null;
   save.onClick=safe(()=>{
      const obj={...previous};
      for(const [k,e] of Object.entries(fields))obj[k]=e.text.trim();
      for(const [k,x] of Object.entries(choices))obj[k]=x.names[x.c.currentItem];
      for(const k of ["ra","dec","pixel_scale_arcsec"]){
         if(!obj[k])continue;
         const n=Number(obj[k].replace(",","."));
         if(!Number.isFinite(n)||(k==="ra"&&(n<0||n>=360))||(k==="dec"&&Math.abs(n)>90)||(k==="pixel_scale_arcsec"&&n<=0))throw Error("Controlla "+k);
      }
      result=obj;d.ok();
   });
   d.adjustToContents();d.execute();return result;
}
