using System;
using System.IO;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using System.Globalization;
using System.Threading.Tasks;

partial class Giga {
    static readonly string runs=Path.Combine(Path.GetDirectoryName(root),"runs");
    static readonly CultureInfo it=CultureInfo.GetCultureInfo("it-IT");
    class Usage { public long input_tokens{get;set;} public long output_tokens{get;set;} public long cache_read_input_tokens{get;set;} }
    class Entry {
        public string provider{get;set;} public string state{get;set;} public string tool{get;set;}
        public string step{get;set;} public string process{get;set;} public string status{get;set;} public long ms{get;set;}
        public long ts{get;set;} public long at{get;set;} public Usage usage{get;set;}
    }
    class Totals {
        public long input,output,cache,latest;
        public int count,critics;
        public string last="Nessun evento agente registrato";
        public void Add(Entry e,bool critic) {
            if(e==null)return;
            if(e.ts>=latest){
                latest=e.ts;
                last=(e.ts>0?Time(e.ts)+"   ":"")+(critic?"Critico visivo":e.tool??"Agente Codex")+"   ·   "+Phase(e.state);
            }
            if(e.usage==null)return;
            count++;if(critic)critics++;
            input+=e.usage.input_tokens;output+=e.usage.output_tokens;cache+=e.usage.cache_read_input_tokens;
        }
        public string Tokens(){return count==0?"Token non disponibili":
            (input+cache+output).ToString("N0",it)+" token   ·   "+count+" chiamate   ·   "+critics+" critiche";}
        public decimal Cost(){return (input*2.50m+cache*.25m+output*15m)/1000000m;}
    }
    static string Time(long t){return DateTimeOffset.FromUnixTimeMilliseconds(t).ToLocalTime().ToString("HH:mm:ss");}
    static string Phase(string state){
        switch(state){
            case "start":return "avviato";
            case "tool":return "richiesto";
            case "returned":return "risposta ricevuta";
            case "failed":case "error":return "errore o interruzione";
            default:return "registrato";
        }
    }
    static Entry Parse(string s){
        try{return new JavaScriptSerializer().Deserialize<Entry>(s);}catch(Exception){return null;}
    }
    static Totals ReadRun(string dir){
        var t=new Totals();
        string agents=Path.Combine(dir,"agents");
        if(Directory.Exists(agents)){
            foreach(string f in Directory.GetFiles(agents,"*.events.jsonl"))
                foreach(string line in File.ReadLines(f))t.Add(Parse(line),false);
            foreach(string f in Directory.GetFiles(agents,"*.json")){
                if(f.EndsWith("-brief.json")||File.Exists(Path.ChangeExtension(f,"events.jsonl")))continue;
                var e=Parse(File.ReadAllText(f));
                if(e!=null && e.provider=="codex")t.Add(e,false);
            }
        }
        string critiques=Path.Combine(dir,"critiques","usage.jsonl");
        if(File.Exists(critiques))foreach(string line in File.ReadLines(critiques)){
            var e=Parse(line);if(e!=null && e.provider=="codex")t.Add(e,true);
        }
        return t;
    }
    static string Purpose(string tool){
        switch(tool){
            case "BlurXTerminator":return "Correzione ottica o recupero del dettaglio";
            case "NoiseXTerminator":return "Riduzione del rumore";
            case "StarXTerminator":return "Separazione delle stelle";
            case "PixelMath":return "Calcolo sui canali dell’immagine";
            case "Convolution":return "Filtraggio spaziale";
            case "StarAlignment":return "Allineamento delle immagini";
            case "list_open_images":return "Controllo delle viste aperte";
            case "run_script":return "Esecuzione di uno script PixInsight";
            default:return "Operazione del bridge PixInsight";
        }
    }
    readonly System.Windows.Forms.Timer pulse=new System.Windows.Forms.Timer{Interval=1000};
    ComboBox session;
    Label live,goal,agent,summary,parts,price;
    bool refresh;
    int cycle;
    void AttachMonitor(){
        ClientSize=new Size(508,656);
        Line("PIXINSIGHT     /     ULTIMO COMANDO MCP",276,9,teal,23);
        live=Line("Nessuna operazione rilevata",300,11,Color.White,26);
        goal=Line("",327,10,Color.LightSteelBlue,25);
        Line("GIGA     /     CONSUMI CODEX PER SESSIONE",361,9,teal,23);
        session=new ComboBox{Left=26,Top=387,Width=454,DropDownStyle=ComboBoxStyle.DropDownList};
        Controls.Add(session);
        agent=Line("",424,9,Color.LightSteelBlue,24);
        summary=Line("",451,12,Color.White,30);
        parts=Line("",484,10,Color.LightSteelBlue,27);
        price=Line("",517,11,teal,28);
        Line("Simulazione GPT-5.4 standard in USD per milione di token\nInput 2,50   /   Cache 0,25   /   Output 15,00",552,9,Color.LightSteelBlue,44);
        Line("Solo chiamate GIGA registrate. Chat e addebiti Plus esclusi.\nI token si aggiornano a fine chiamata.",600,9,Color.LightSteelBlue,48);
        pulse.Tick+=async(s,e)=>await RefreshPanel();
        session.SelectedIndexChanged+=async(s,e)=>await RefreshPanel();
        Shown+=async(s,e)=>{pulse.Start();await RefreshPanel();};
        FormClosed+=(s,e)=>pulse.Stop();
    }
    async Task RefreshPanel(){
        if(refresh)return;
        refresh=true;
        try{
            if(Exists("activity.json")){
                var e=Parse(File.ReadAllText(At("activity.json")));
                if(e!=null){
                    string name=String.IsNullOrEmpty(e.process)||e.process.StartsWith("__")?e.tool:e.process;
                    string result=e.status=="running"?(WatcherNumber()==""?"interrotto":"in corso"):
                        (e.status=="success"?"OK":"errore")+" · "+e.ms+" ms";
                    live.Text=Time(e.at)+"   "+name+"   ·   "+result;
                    goal.Text=e.step==null?Purpose(name):e.step+"   ·   "+Purpose(name);
                }
            }
            if(cycle++%5==0 && !session.DroppedDown && Directory.Exists(runs)){
                var dirs=new DirectoryInfo(runs).GetDirectories("run_*").OrderByDescending(d=>d.CreationTimeUtc).Select(d=>d.Name).ToArray();
                if(!dirs.SequenceEqual(session.Items.Cast<string>())){
                    string old=session.SelectedItem as string;
                    session.Items.Clear();session.Items.AddRange(dirs);
                    if(dirs.Length>0){
                        int idx=0;
                        if(old==null && DateTime.UtcNow-Directory.GetCreationTimeUtc(Path.Combine(runs,dirs[0]))>TimeSpan.FromHours(2)){
                            idx=Math.Max(0,Array.FindIndex(dirs,d=>File.Exists(Path.Combine(runs,d,"critiques","usage.jsonl")) || Directory.Exists(Path.Combine(runs,d,"agents"))));
                        }
                        session.SelectedIndex=idx;
                    }
                }
            }
            var key=session.SelectedItem as string;
            if(key==null){summary.Text="Nessuna sessione GIGA";return;}
            var totals=await Task.Run(()=>ReadRun(Path.Combine(runs,key)));
            if(IsDisposed || key!=session.SelectedItem as string)return;
            agent.Text=totals.last;summary.Text=totals.Tokens();
            parts.Text=totals.count==0?"":String.Format(it,"Input {0:N0}    /    Cache {1:N0}    /    Output {2:N0}",totals.input,totals.cache,totals.output);
            price.Text=totals.count==0?"Stima API non disponibile":"Equivalente API     "+totals.Cost().ToString("N4",it)+" USD";
        }catch(Exception){summary.Text="Dati temporaneamente non disponibili";parts.Text=price.Text="";}
        finally{refresh=false;}
    }
    static int MonitorTest(){
        var t=new Totals();
        t.Add(Parse("{\"usage\":{\"input_tokens\":100,\"cache_read_input_tokens\":600,\"cached_input_tokens\":600,\"output_tokens\":10,\"reasoning_output_tokens\":5}}"),false);
        if(t.input+t.cache+t.output!=710 || t.Cost()!=.00055m)return 4;

        return 0;
    }
}
