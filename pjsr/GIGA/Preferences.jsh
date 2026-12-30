// Explicit, local feedback for existing completed runs. Never evaluate text from a report.
function gigaPreferenceJobs(){
   const jobs=[],find=new FileFind;
   if(!File.directoryExists(home))return jobs;
   try{
      if(find.begin(home+"/job-*"))do{
         if(!find.isDirectory||find.isRedirectionPoint||!valid(find.name))continue;
         const folder=home+"/"+find.name,r=read(folder+"/request.json"),s=read(folder+"/status.json");
         if(!s||s.id!==find.name||!["done","review"].includes(s.state)||r?.sho!==false)continue;
         const v=r.intake?.masters?.find(m=>m.channel==="HaO")?.values,base=folder+"/results/";
         if(!v?.camera||!v.filter||!v.telescope||!s.dir?.startsWith(base)||!/^OSC-[\w-]+$/.test(s.dir.slice(base.length)))continue;
         const items=[];
         for(const g of s.gates||[]){
            if(!/^HOO_(Natural|Dramatic|Deep)$/.test(g.name)||g.failures!==0)continue;
            const report=read(s.dir+"/"+g.name+".json"),noise=report?.metrics?.noise?.bgNoise;
            if(report?.failures?.length===0&&Number.isFinite(noise)&&noise>=0)
               items.push({name:g.name.slice(4),noise});
         }
         if(items.length)jobs.push({id:find.name,folder,v,items,dir:s.dir});
      }while(find.next());
   }finally{find.end();}
   return jobs.sort((a,b)=>a.id<b.id?1:-1);
}

function gigaPreferences(){
   const jobs=gigaPreferenceJobs();
   if(!jobs.length){message("Serve un lavoro HOO completato con camera, filtro e telescopio noti e almeno una variante standard che abbia superato i controlli.");return;}
   const d=new Dialog;d.windowTitle="GIGA · Preferenze HOO";
   const body=d.sizer=new VerticalSizer;body.spacing=8;body.margin=14;
   const label=t=>{const x=new Label(d);x.text=t;return x;};
   const combo=names=>{const c=new ComboBox(d);names.forEach(n=>c.addItem(n));return c;};
   const row=(name,x)=>{const s=new HorizontalSizer;s.spacing=8;const l=label(name);l.setMinWidth(165);s.add(l);s.add(x,100);body.add(s);};
   const select=combo(jobs.map(j=>new Date(Number(j.id.split("-")[1])).toISOString().slice(0,16).replace("T"," ")+" UTC · "+String(j.v.object||j.v.view).slice(0,38)+" · "+j.dir.split("/").pop()));
   row("Elaborazione",select);
   const setup=label(""),state=label("");body.add(setup);body.add(state);
   const style=combo([]);row("Variante preferita",style);
   const axes={};
   for(const [k,name] of Object.entries({oxygen:"Segnale OIII",color:"Saturazione",light:"Luminosità",contrast:"Contrasto locale"})){
      const c=combo(["Riduci","Mantieni","Aumenta"]);axes[k]=c;row(name,c);
   }
   const technique=combo(["Strategia adattiva","Solo correzione su tutte le varianti"]);
   row("BlurXTerminator",technique);
   const note=new Edit(d);note.setMinWidth(370);row("Nota privata",note);
   const active=new CheckBox(d);active.text="Usa questo voto nei prossimi lavori compatibili";body.add(active);
   body.add(label("Solo varianti HOO standard con controlli superati. Un voto per lavoro.\nLe regolazioni partono dalla ricetta originale. La nota resta locale."));
   const current=()=>jobs[select.currentItem];
   const reload=()=>{
      const j=current(),v=read(j.folder+"/preference.json");
      setup.text=[j.v.camera,j.v.telescope,j.v.filter].map(t=>String(t).slice(0,36)).join(" · ");
      state.text=v?(v.active?"Voto attivo":"Voto sospeso")+" · "+new Date(v.updated).toISOString().slice(0,10):"Nessun voto salvato";
      style.clear();style.addItem("Scegli una variante");
      j.items.forEach(x=>style.addItem(x.name+" · rumore "+x.noise.toFixed(4)));
      style.currentItem=1+j.items.findIndex(x=>x.name===v?.style);
      for(const k of Object.keys(axes))axes[k].currentItem=1+([-1,0,1].includes(v?.[k])?v[k]:0);
      technique.currentItem=v?.correctOnly===true?1:0;
      note.text=v?.note||"";active.checked=v?.active!==false;
   };
   select.currentItem=0;select.onItemSelected=reload;reload();
   const bar=new HorizontalSizer;bar.spacing=8;
   const add=(name,fn)=>{const b=new PushButton(d);b.text=name;b.onClick=safe(fn);bar.add(b);};
   add("Confronta",()=>{
      const f=current().dir+"/Compare.html";
      if(!File.exists(f))throw Error("Confronto non disponibile");
      ExternalProcess.startDetached("explorer.exe",[f.split("/").join(String.fromCharCode(92))]);
   });
   bar.addStretch();add("Annulla",()=>d.cancel());
   add("Salva voto",()=>{
      const j=current(),choice=j.items[style.currentItem-1];
      if(!choice)throw Error("Seleziona la variante preferita.");
      if(note.text.length>500)throw Error("Nota troppo lunga. Massimo 500 caratteri.");
      const v={version:1,style:choice.name,updated:Date.now(),active:active.checked,correctOnly:technique.currentItem===1,note:note.text.trim()};
      for(const k of Object.keys(axes))v[k]=axes[k].currentItem-1;
      File.writeTextFile(j.folder+"/preference.json",JSON.stringify(v,null,2));
      if(read(j.folder+"/preference.json")?.updated!==v.updated)throw Error("Verifica del salvataggio fallita.");
      d.ok();
   });
   body.add(bar);d.adjustToContents();d.execute();
}
