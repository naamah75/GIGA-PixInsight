#engine v8
#feature-id GIGAControlCenter : NAAMAH Systems > GIGA Control Center
#feature-icon GIGA.svg
#feature-info GIGA · OSC dual-band processing in a dedicated PixInsight instance.
#include <pjsr/StdButton.jsh>
#include <pjsr/StdIcon.jsh>
#include "GigaInstall.jsh"
#include "Inventory.jsh"
#include "Intake.jsh"
#include "GigaGaia.jsh"

(function(){
"use strict";
const home=File.homeDirectory+"/.pixinsight-mcp/control";
const text=p=>File.readLines(p).join("\n").trim();
function read(p){try{return JSON.parse(text(p));}catch(e){return null;}}
const valid=id=>/^job-\d{13}-\d{1,9}$/.test(id);
function current(){
   const busy=read(home+"/active.json");
   if(busy&&valid(busy.id))return busy.id;
   const last=read(home+"/last.json");
   return last&&valid(last.id)?last.id:"";
}
function metadata(w,prop,keyword){
   if(!w)return "";
   try{const x=w.mainView.propertyValue(prop);if(x!=null && String(x).length)return String(x);}catch(e){}
   const k=w.keywords.find(k=>k.name===keyword);
   return k?String(k.value).replace(/^'|'$/g,"").trim():"";
}
function snapshot(view,path){
   const im=view.image;
   if(im.numberOfChannels!==3 || !im.isColor)throw Error("Serve una vista RGB.");
   if(File.exists(path))throw Error("Copia già esistente");
   const w=new ImageWindow(im.width,im.height,3,im.bitsPerSample,im.isReal,true,"GigaSnapshot");
   try{
      w.mainView.beginProcess();
      try{w.mainView.image.apply(im);}finally{w.mainView.endProcess();}
      w.keywords=view.window.keywords;
      if(view.window.hasAstrometricSolution)w.copyAstrometricSolution(view.window);
      if(!w.saveAs(path,false,false,false,false))throw Error("Salvataggio copia fallito");
   }finally{w.forceClose();}
}
function message(s){new MessageBox(String(s),"GIGA Control Center",StdIcon_Information,StdButton_Ok).execute();}
function safe(fn){return ()=>{try{fn();}catch(e){message(e.message||e);}};}
const sources=ImageWindow.windows.filter(w=>w.mainView.image.numberOfChannels===3 && w.mainView.image.isColor);
const names=sources.map(w=>w.mainView.id);
const node="C:/Program Files/nodejs/node.exe";
const worker=GIGA_PROJECT+"/agents/osc/control.mjs";
const running=s=>s && (["running","paused"].includes(s.state) ||
   (s.state==="queued" && Date.now()-s.updated<60000));
#include "Explorer.jsh"
#include "Preferences.jsh"
class Center extends Dialog {
   constructor(){
      super();
      this.windowTitle="GIGA Control Center  ·  OSC";
      const label=(s,rich=false)=>{const a=new Label(this);a.useRichText=rich;a.text=s;return a;};
      const button=(s,fn)=>{const b=new PushButton(this);b.text=s;b.onClick=safe(fn);return b;};
      const check=(s,value)=>{const b=new CheckBox(this);b.text=s;b.checked=value;return b;};
      const combo=items=>{const c=new ComboBox(this);for(const item of items)c.addItem(item);c.currentItem=0;return c;};
      const row=(...widgets)=>{const r=new HorizontalSizer;r.spacing=8;for(const w of widgets)if(w)r.add(w);else r.addStretch();return r;};
      const group=(title,...items)=>{const g=new GroupBox(this);g.title=title;g.sizer=new VerticalSizer;g.sizer.spacing=7;g.sizer.margin=10;for(const w of items)g.sizer.add(w);return g;};
      const field=(title,control)=>{const l=label(title);l.setMinWidth(this.font.width("Master SII / OIII    "));const r=row(l);r.add(control,100);return r;};
      const primary=combo(names.length?names:["Apri un master RGB lineare"]);
      const second=combo(["Nessuno · solo HOO"].concat(names));
      if(names.length)primary.currentItem=Math.max(0,names.indexOf(ImageWindow.activeWindow.mainView.id));
      const info=label(""), instrument=label("");
      const targetEdit=new Edit(this), filterEdit=new Edit(this), scopeEdit=new Edit(this);
      const corrections=new Map();
      let database=null;
      function curves(){
         if(database===null)try{database=gigaCurves(text("C:/Program Files/PixInsight/library/filters.xspd"));}catch(e){database=[];}
         return database;
      }
      function intake(){
         const a=sources[primary.currentItem],b=sources[second.currentItem-1],masters=[];
         if(a){
            const old=corrections.get(a)||{};
            const selected={...old,object:targetEdit.text,filter:filterEdit.text,telescope:scopeEdit.text};
            if(old.filter!==selected.filter)delete selected.filter_curve;
            masters.push(gigaReadMaster(a,"HaO",selected,curves()));
         }
         if(b)masters.push(gigaReadMaster(b,"SO",corrections.get(b)||{},curves()));
         return {createdAt:new Date().toISOString(),masters};
      }
      const intakeButton=button("Target Intake",()=>{
         const pending=[];
         for(const m of intake().masters){
            const w=m.channel==="HaO"?sources[primary.currentItem]:sources[second.currentItem-1];
            const result=gigaTargetDialog(m,curves(),corrections.get(w)||{});
            if(!result)return;
            pending.push({m,w,result});
         }
         for(const {m,w,result} of pending){
            corrections.set(w,result);
            if(m.channel==="HaO"){
               targetEdit.text=result.object||w.mainView.id;
               filterEdit.text=result.filter;scopeEdit.text=result.telescope;
            }
         }
         const t=intake();
         if(!File.directoryExists(home+"/intake"))File.createDirectory(home+"/intake",true);
         File.writeTextFile(home+"/intake/target-info.json",JSON.stringify(t,null,2));
         instrument.text="Intake salvato · campi da verificare "+t.masters.reduce((n,m)=>n+m.missing.length,0);
      });
      intakeButton.enabled=names.length>0;
      const explorer=button("Process Explorer",()=>gigaExplorer(this,{intake,monitor:showMonitor}));
      targetEdit.toolTip="Nome dell'oggetto per la classificazione GIGA";
      filterEdit.toolTip=scopeEdit.toolTip="Note del lavoro. Nessuna modifica alle keyword originali.";
      const registration=check("Confermo che i due master sono già registrati",false);
      const mode=combo(["Locale · controlli numerici","Assistita · critica visiva con Codex","Autonoma · GIGA Autonomous Processing"]);
      const attempts=combo(["1 prova","2 prove","3 prove"]),budget=combo(["60.000 token","120.000 token","180.000 token","300.000 token"]);
      attempts.currentItem=1;budget.currentItem=2;
      const manual=check("Approva ogni prova",false);
      manual.toolTip="Riapri il Control Center per approvare le proposte entro 10 minuti. In assenza di risposta vengono rifiutate.";
      budget.toolTip="Soglia di arresto per lavoro. Il costo in token dell’ultimo turno si conosce solo alla fine.";
      const adaptive=check("Strategia adattiva · preflight completo e ordine per canale",true);
      adaptive.toolTip="Disattiva per la ricetta classica. Il piano locale sceglie in base a rumore, fondo, scala e processi verificati.";
      const memory=check("Usa preferenze HOO compatibili",true);
      memory.toolTip="Solo strategia adattiva con un singolo master. Nessun voto viene creato automaticamente.";
      const preferences=button("Preferenze HOO",()=>gigaPreferences());
      const keep=check("Apri il monitor separato durante il lavoro",true);
      function showMonitor(id){
         if(!valid(id)||!File.exists(GIGA_MONITOR))throw Error("Monitor Windows non disponibile.");
         const ok=ExternalProcess.startDetached(GIGA_MONITOR,["--job",id]);
         if(ok===false||ok===0)throw Error("Avvio monitor non riuscito.");
      }
      const monitor=button("Monitor",()=>showMonitor(current()));
      const choices=["Natural","Dramatic","Deep"].map(n=>check(n,true));
      const workflow=label("");
      const analyze=(reset=false)=>{
         const w=sources[primary.currentItem];if(!w)throw Error("Apri prima un master RGB.");
         const im=w.mainView.image;
         const target=metadata(w,"Observation:Object:Name","OBJECT")||w.mainView.id;
         const camera=metadata(w,"Instrument:Camera:Name","INSTRUME");
         const filter=metadata(w,"Instrument:Filter:Name","FILTER");
         const scope=metadata(w,"Instrument:Telescope:Name","TELESCOP");
         if(reset){
            const old=corrections.get(w)||{};
            targetEdit.text=old.object||target;
            filterEdit.text=old.filter??gigaClean(filter);
            scopeEdit.text=old.telescope??scope;
         }
         info.text=im.width+" × "+im.height+"   ·   RGB "+im.bitsPerSample+" bit   ·   "+(camera||"Camera n.d.");
         instrument.text="Controlla i dati importati. Le correzioni valgono solo per il lavoro.";
         return targetEdit.text.trim()||target;
      };
      const update=()=>{
         registration.enabled=second.currentItem>0;
         registration.checked=false;
         workflow.text=registration.enabled?"HOO + SHO Classic":"HOO";
      };
      const syncMemory=()=>{memory.enabled=adaptive.checked&&second.currentItem===0;};
      adaptive.onCheck=syncMemory;
      const syncMode=()=>{
         const ai=mode.currentItem===2;
         attempts.enabled=budget.enabled=manual.enabled=ai;
         adaptive.enabled=!ai;
         if(ai)adaptive.checked=true;
         syncMemory();
      };
      mode.onItemSelected=syncMode;syncMode();
      primary.onItemSelected=()=>{update();analyze(true);};
      second.onItemSelected=()=>{update();syncMemory();};update();syncMemory();if(names.length)analyze(true);
      const stage=label(""), activity=label(""),cost=label(""),audit=label("");
      const path=()=>home+"/"+current();
      const report=()=>read(path()+"/status.json");
      const approve=button("Valuta prova",()=>{
         const folder=path(),s=report();
         if(!s||!Number.isInteger(s.pending))return;
         const yes=new MessageBox(s.stage+"\n\nAutorizzare questa proposta?","GIGA Autonomous Processing",StdIcon_Question,StdButton_Yes,StdButton_No).execute()===StdButton_Yes;
         if(folder===path()&&report()?.pending===s.pending)File.writeTextFile(folder+(yes?"/approve-":"/reject-")+s.pending,"1");
      });
      const pause=button("Pausa",()=>{
         if(!running(report()))return;
         const f=path()+"/pause";if(File.exists(f))File.remove(f);else File.writeTextFile(f,"pause");refresh();
      });
      const stop=button("Annulla lavoro",()=>{
         if(!running(report()))return;
         if(new MessageBox("Annullare il lavoro dopo l’operazione corrente? Le copie già create resteranno sul disco.","GIGA",StdIcon_Question,StdButton_Yes,StdButton_No).execute()===StdButton_Yes)
            File.writeTextFile(path()+"/cancel","cancel");
         refresh();
      });
      const results=()=>{
         const s=report(),base=path()+"/results/";
         return s&&s.dir&&s.dir.startsWith(base)&&/^OSC-[A-Za-z0-9_-]+$/.test(s.dir.slice(base.length))?s.dir:"";
      };
      const open=button("Cartella",()=>ExternalProcess.startDetached("explorer.exe",[(results()||path()).split("/").join(String.fromCharCode(92))]));
      const compare=button("Confronta",()=>{
         const dir=results();if(dir&&File.exists(dir+"/Compare.html"))
            ExternalProcess.startDetached("explorer.exe",[(dir+"/Compare.html").split("/").join(String.fromCharCode(92))]);
      });
      const start=button("Elabora",()=>{
         if(File.exists(home+"/active.json")||running(report()))throw Error("Lavoro già attivo");
         if(!File.exists(node)||!File.exists(worker))throw Error("Controlla i percorsi di Node.js e GIGA.");
         const variants=choices.filter(b=>b.checked).map(b=>b.text);
         if(!variants.length)throw Error("Scegli almeno una variante HOO.");
         const target=analyze(), a=sources[primary.currentItem], b=sources[second.currentItem-1];
         if(b&&(a===b||!registration.checked||a.mainView.image.width!==b.mainView.image.width||a.mainView.image.height!==b.mainView.image.height))
            throw Error("Per SHO seleziona un secondo master SII distinto, registrato e di pari dimensioni.");
         const id="job-"+Date.now()+"-"+Math.floor(Math.random()*1e8), dir=home+"/"+id;
         File.createDirectory(dir,true);
         snapshot(a.mainView,dir+"/HaO.xisf");
         if(b)snapshot(b.mainView,dir+"/SO.xisf");
         const targetData=intake();
         const sourceGaia=gigaSourceGaia(targetData);
         const request={source:CoreApplication.instance,target,variants,adaptive:adaptive.checked,usePreferences:memory.checked&&adaptive.checked&&!b,sourceGaia,mode:mode.currentItem?"assisted":"local",sho:!!b,registered:!!b&&registration.checked,
            intake:targetData,equipment:{camera:corrections.get(a)?.camera||metadata(a,"Instrument:Camera:Name","INSTRUME"),filter:filterEdit.text.trim(),telescope:scopeEdit.text.trim()}};
         if(mode.currentItem===2)Object.assign(request,{mode:"autonomous",attempts:attempts.currentItem+1,budget:[60000,120000,180000,300000][budget.currentItem],manual:manual.checked});
         File.writeTextFile(dir+"/request.json",JSON.stringify(request));
         File.writeTextFile(dir+"/status.json",JSON.stringify({state:"queued",stage:"Invio a GIGA",updated:Date.now()}));
         File.writeTextFile(home+"/last.json",JSON.stringify({id}));
         try{
            const ok=ExternalProcess.startDetached(node,[worker,id]);
            if(ok===false||ok===0)throw Error("Impossibile avviare Node.js");
         }catch(e){File.writeTextFile(dir+"/status.json",JSON.stringify({state:"error",stage:String(e)}));throw e;}
         console.writeln("GIGA · copie inviate. Riapri GIGA Control Center per lo stato. "+dir);
         if(keep.checked)try{showMonitor(id);}catch(e){console.warningln(String(e));}
         this.ok();
      });
      const refresh=()=>{
         const folder=path(),s=report(),active=!!running(s),held=File.exists(folder+"/pause"),cancelled=File.exists(folder+"/cancel");
         const a=active?read(folder+"/bridge/activity.json"):null;
         const stale=s&&(active||s.state==="queued")&&Date.now()-s.updated>30000;
         stage.text=s?((s.instance?"PI "+s.instance+"  ·  ":"")+(stale?"Stato non aggiornato":cancelled&&active?"Annullamento richiesto":s.state==="paused"?"In pausa":s.stage)).slice(0,78):"Nessuna elaborazione avviata";
         stage.toolTip=s?s.stage:"";
         activity.text=a?[a.process&&a.process.indexOf("__")!==0?a.process:a.tool,a.step||"",a.status==="running"?"in corso":a.status+" · "+a.ms+" ms"].filter(Boolean).join("   ·   "):"";
         const u=s&&s.usage;
         const live=active&&s.traceVersion?read(folder+"/bridge/live.json"):null;
         const pending=active&&s.judges&&s.judges.find(j=>j.status==="running");
         if(live)activity.text=[live.name,live.target,live.status==="running"&&!stale?"in corso":live.status+" · "+(live.ms||0)+" ms"].join("   ·   ");
         if(pending&&!stale)activity.text="Codex · "+pending.target+" · conteggio token in attesa";
         cost.text=u&&u.calls?u.total+" token   ·   Input "+u.input+"   ·   Cache "+u.cache+"   ·   Output "+u.output+"   ·   stima $"+u.usd.toFixed(4):pending?"Codex in attesa del primo conteggio":"Nessun consumo Codex registrato per questo lavoro";
         audit.text=s&&s.gates?s.gates.map(g=>g.name.replace("HOO_","")+" "+(g.failures?"verificare":"✓")+(g.score!=null?" "+g.score+"/10":"")).join("   ·   "):"";
         const auto=results()&&read(results()+"/autonomous.json");
         if(auto&&auto.selected){
            audit.text=Object.values(auto.selected).map(c=>c.id.replace("HOO_","")+" "+(c.passed===true?"✓":c.passed===false?"verificare":"…")).join("   ·   ");
         }
         audit.toolTip=audit.text; audit.text=audit.text.slice(0,82);
         pause.enabled=stop.enabled=active&&!cancelled;
         approve.enabled=!!(active&&s.pending&&!held&&!cancelled);
         pause.text=held?"Riprendi":"Pausa";
         open.enabled=!!current();
         monitor.enabled=open.enabled&&File.exists(GIGA_MONITOR);
         compare.enabled=!!(results()&&File.exists(results()+"/Compare.html"));
         start.enabled=!!names.length&&!active&&!File.exists(home+"/active.json");
      };
      const inspect=button("Analizza",()=>{
         analyze();const im=sources[primary.currentItem].mainView.image;
         message(info.text+"\n"+instrument.text+"\nMediane RGB  "+[0,1,2].map(c=>im.median(im.bounds,c,c).toFixed(6)).join("   /   ")+"\nVerifica che il master sia lineare e dual-band.");
      });
      inspect.enabled=names.length>0;
      const close=button("Chiudi",()=>this.cancel());
      this.sizer=new VerticalSizer;this.sizer.margin=14;this.sizer.spacing=10;
      const logo=new ToolButton(this),side=this.logicalPixelsToPhysical(40);
      const icons=File.extractDrive( #__FILE__ )+File.extractDirectory( #__FILE__ )+"/";
      logo.setScaledFixedSize(46,46);
      logo.iconWidth=logo.iconHeight=side;
      try{logo.icon=Bitmap.fromSVGFile(icons+"GIGA.svg",side,side);}
      catch(e){logo.icon=new Bitmap(icons+"GIGA.png").scaledTo(side,side);}
      logo.toolTip="GIGA Control Center · NAAMAH Systems";
      logo.onClick=()=>message("GIGA Control Center  ·  NAAMAH Systems\nElaborazione OSC in un’istanza separata di PixInsight.");
      this.gigaLogo=logo;
      this.sizer.add(row(logo,label("<b>GIGA</b>   ·   CONTROL CENTER",true),null,label("PixInsight "+CoreApplication.instance+"   /   OSC")));
      this.sizer.add(group("Sorgenti lineari",field("Master Ha / OIII",primary),info,field("Oggetto",targetEdit),
         field("Filtro Ha / OIII",filterEdit),field("Telescopio",scopeEdit),instrument,field("Master SII / OIII",second),registration));
      this.sizer.add(group("Elaborazione su copie",row(...choices,null,workflow),field("Modalità",mode),
         row(label("Per variante"),attempts,budget,manual),label("Assistita e Autonoma inviano anteprime a Codex. Budget per lavoro."),adaptive,row(memory,null,preferences),keep));
      this.sizer.add(group("Ultimo lavoro",stage,activity,cost,audit,row(pause,stop,approve,null,open,compare)));
      this.sizer.add(label("Elabora chiude il pannello dopo la copia. Riaprilo per controllare il lavoro."));
      this.sizer.add(row(inspect,intakeButton,explorer,monitor,null,close,start));
      refresh();this.adjustToContents();this.setFixedSize();
      this.poll=new Timer;this.poll.interval=1;this.poll.periodic=true;this.poll.onTimeout=refresh;
   }
}
const panel=new Center;
panel.poll.start();
try{panel.execute();}finally{panel.poll.stop();}
})();
