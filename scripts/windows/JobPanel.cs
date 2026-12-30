using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Text.RegularExpressions;
using System.Linq;
using System.Collections.Generic;

partial class Giga {
    class Gate {
        public string name{get;set;} public int failures{get;set;} public int warnings{get;set;}
        public double? score{get;set;} public string[] flaws{get;set;}
    }
    class Job {
        public string state{get;set;} public string stage{get;set;} public int instance{get;set;}
        public long updated{get;set;} public Gate[] gates{get;set;} public string run{get;set;}
        public string[] decisions{get;set;} public int traceVersion{get;set;}
        public Stats usage{get;set;} public Step[] judges{get;set;}
    }
    class Stats {
        public long calls{get;set;} public long total{get;set;} public decimal usd{get;set;}
        public long input{get;set;} public long cache{get;set;} public long output{get;set;}
        public string Parts(){return String.Format(it,"Input {0:N0}    ·    Cache {1:N0}    ·    Output {2:N0}",input,cache,output);}
    }
    class Step {
        public long at{get;set;} public string name{get;set;} public string status{get;set;}
        public string target{get;set;} public string detail{get;set;} public long ms{get;set;}
        public Stats usage{get;set;}
        public string Tokens(){return usage!=null?usage.total.ToString("N0",it):name!=null||status=="cached"?"0":status=="running"?"in attesa":"n.d.";}
    }
    class Request { public string mode{get;set;} public string target{get;set;} public int budget{get;set;} }
    class Pointer { public string id{get;set;} }
    static int OpenLatest(){
        foreach(var file in new[]{"active.json","last.json"}){
            string id;
            try{
                var p=Path.Combine(Path.GetDirectoryName(root),"control",file);
                id=new JavaScriptSerializer().Deserialize<Pointer>(File.ReadAllText(p)).id;
            }catch(Exception){continue;}
            if(id!=null&&OpenJob(id)==0)return 0;
        }
        MessageBox.Show("Avvia un lavoro dal GIGA Control Center in PixInsight.","GIGA Monitor");
        return 6;
    }
    static int OpenJob(string id){
        if(!Regex.IsMatch(id,@"\Ajob-[0-9]{13}-[0-9]{1,9}\z"))return 5;
        string folder=Path.Combine(Path.GetDirectoryName(root),"control",id);
        if(!File.Exists(Path.Combine(folder,"request.json")))return 6;
        Application.EnableVisualStyles();
        Application.Run(new JobPanel(folder));return 0;
    }
    class JobPanel:Form {
        string folder;
        Label phase,tool,usage,parts,detail;
        TextBox journal;
        ListView list;
        CheckBox follow;
        readonly List<Step> history=new List<Step>();
        int next=1;
        readonly System.Windows.Forms.Timer tick=new System.Windows.Forms.Timer{Interval=500};
        readonly JavaScriptSerializer json=new JavaScriptSerializer();
        Label Row(int top,int height,int size,Color color,string text){
            var l=new Label{Top=top,Left=18,Width=ClientSize.Width-36,Height=height,Text=text,ForeColor=color,
                Font=new Font("Segoe UI",size),AutoEllipsis=true,UseMnemonic=false,
                Anchor=AnchorStyles.Left|AnchorStyles.Right|AnchorStyles.Top};
            Controls.Add(l);return l;
        }
        T LoadFile<T>(string name) where T:class {
            try{
                using(var f=new FileStream(Path.Combine(folder,name),FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
                using(var r=new StreamReader(f))return json.Deserialize<T>(r.ReadToEnd());
            }catch(Exception){return null;}
        }
        public JobPanel(string dir){
            folder=dir;Text="GIGA   |   Monitor OSC";Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            ClientSize=new Size(980,650);BackColor=ink;MinimumSize=new Size(805,540);
            StartPosition=FormStartPosition.CenterScreen;
            var req=LoadFile<Request>("request.json");
            Row(12,24,10,teal,"GIGA    /    "+(req!=null&&req.mode=="autonomous"?"AUTONOMA   ·   CODEX   ·   soglia "+(req.budget>0?req.budget:180000).ToString("N0",it):req!=null&&req.mode=="assisted"?"ASSISTITA   ·   CODEX":"LOCALE")+"     /     "+(req==null?"OSC":req.target));
            phase=Row(38,32,14,Color.White,"In attesa del lavoro");
            tool=Row(72,26,10,teal,"");
            usage=Row(103,28,12,Color.White,"");
            parts=Row(135,24,10,Color.LightSteelBlue,"");
            var tabs=new TabControl{Left=17,Top=168,Width=946,Height=353,Anchor=AnchorStyles.Top|AnchorStyles.Left|AnchorStyles.Right|AnchorStyles.Bottom,Font=new Font("Segoe UI",10)};
            Controls.Add(tabs);
            var events=new TabPage("Cronologia");var checks=new TabPage("Decisioni e controlli");
            tabs.TabPages.Add(events);tabs.TabPages.Add(checks);
            list=new ListView{Dock=DockStyle.Fill,View=View.Details,FullRowSelect=true,HideSelection=false,MultiSelect=false,
                ShowItemToolTips=true,BackColor=Color.FromArgb(30,43,64),ForeColor=Color.White,BorderStyle=BorderStyle.None};
            foreach(var col in new[]{"Ora","Processo / script","Vista / origine","Esito","Durata","Token","Dettaglio"})list.Columns.Add(col);
            int[] widths={80,171,180,102,87,82,220};
            for(int i=0;i<widths.Length;i++)list.Columns[i].Width=widths[i];
            events.Controls.Add(list);
            journal=new TextBox{Dock=DockStyle.Fill,Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Vertical,
                BackColor=list.BackColor,ForeColor=Color.White,BorderStyle=BorderStyle.None};
            checks.Controls.Add(journal);
            detail=Row(531,46,10,Color.LightSteelBlue,"Seleziona un passaggio per leggere i dettagli.");
            detail.Anchor=AnchorStyles.Bottom|AnchorStyles.Left|AnchorStyles.Right;
            list.SelectedIndexChanged+=(s,e)=>{if(list.SelectedItems.Count>0)detail.Text=list.SelectedItems[0].ToolTipText;};
            var pin=new CheckBox{Top=580,Left=18,Width=210,Text="Sempre in primo piano",ForeColor=teal,Font=new Font("Segoe UI",10),Anchor=AnchorStyles.Bottom|AnchorStyles.Left};
            pin.CheckedChanged+=(s,e)=>TopMost=pin.Checked;Controls.Add(pin);
            follow=new CheckBox{Top=580,Left=245,Width=210,Checked=true,Text="Segui gli ultimi eventi",ForeColor=teal,Font=pin.Font,Anchor=pin.Anchor};
            Controls.Add(follow);
            Row(615,24,9,Color.LightSteelBlue,"Token Codex al termine della chiamata. Stima API di riferimento, non un addebito Plus. Chiudere il monitor lascia continuare il lavoro.").Anchor=detail.Anchor;
            tick.Tick+=(s,e)=>Render();
            Shown+=(s,e)=>{tick.Start();Render();};
            FormClosed+=(s,e)=>tick.Dispose();
        }
        IEnumerable<Step> ReadTrace(Job j){
            if(j.traceVersion==0)return Legacy(j);
            while(File.Exists(Path.Combine(folder,@"bridge\trace-"+next+".json"))){
                var chunk=LoadFile<Step[]>(@"bridge\trace-"+next+".json");
                if(chunk==null||chunk.Length==0)break;
                if(chunk[0].status=="running")return history.Concat(chunk);
                history.AddRange(chunk);next++;
            }
            return history;
        }
        IEnumerable<Step> Legacy(Job j){
            var rows=new List<Step>();
            if(!Regex.IsMatch(j.run??"",@"^run_[a-zA-Z0-9_-]+$"))return rows;
            try{
                foreach(var line in File.ReadLines(Path.Combine(runs,j.run,"critiques","usage.jsonl"))){
                    var e=Parse(line);if(e==null||e.usage==null)continue;
                    var u=e.usage;
                    rows.Add(new Step{at=e.ts,target="Critica "+(rows.Count+1),status="recorded",
                        usage=new Stats{input=u.input_tokens,cache=u.cache_read_input_tokens,output=u.output_tokens,
                        total=u.input_tokens+u.cache_read_input_tokens+u.output_tokens}});
                }
            }catch(IOException){}catch(UnauthorizedAccessException){}
            return rows;
        }
        void Render(){
            var j=LoadFile<Job>("status.json");if(j==null)return;
            bool busy=j.state=="running"||j.state=="queued"||j.state=="paused";
            long now=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            bool stale=busy && now-j.updated>30000;
            phase.Text=(j.instance>0?"PI "+j.instance+"    /    ":"")+
                (stale?"Stato non aggiornato":j.state=="paused"?"In pausa":j.stage);
            var rows=ReadTrace(j).Concat(j.judges??new Step[0]).OrderBy(x=>x.at).ToArray();
            var active=rows.LastOrDefault(x=>x.status=="running");
            tool.Text=j.traceVersion==0?"Sessione precedente  ·  Nessuno storico dettagliato dei processi PI":
                busy&&!stale&&active!=null?(active.name??"Codex")+"   ·   "+active.target+"   "+(active.name==null?"conteggio in attesa":active.detail):
                rows.Length+" eventi registrati";
            bool added=list.Items.Count<rows.Length;
            list.BeginUpdate();
            for(int i=0;i<rows.Length;i++){
                var r=rows[i];bool pending=r.status=="running";
                var state=pending?(busy&&!stale?"in corso":"non confermato"):r.status=="success"?"OK":r.status=="cached"?"cache locale":r.status=="recorded"?"registrato":"errore";
                string info=r.usage!=null?r.usage.Parts():r.detail??"";
                string duration=r.status=="recorded"||r.status=="cached"||pending&&(!busy||stale)?"—":(pending?Math.Max(0,now-r.at):r.ms).ToString("N0",it)+" ms";
                string[] cells={Time(r.at),r.name??"Codex",r.target??"",state,duration,r.Tokens(),info};
                if(i==list.Items.Count)list.Items.Add(new ListViewItem(cells));
                var item=list.Items[i];
                for(int k=0;k<cells.Length;k++)if(item.SubItems[k].Text!=cells[k])item.SubItems[k].Text=cells[k];
                item.ToolTipText=cells[1]+"   ·   "+cells[2]+"   ·   "+info;
                if(item.Selected)detail.Text=item.ToolTipText;
                item.ForeColor=r.status=="error"?Color.Salmon:pending?Color.Gold:r.name==null?teal:r.name=="PJSR"?Color.LightSteelBlue:Color.White;
            }
            while(list.Items.Count>rows.Length)list.Items.RemoveAt(list.Items.Count-1);
            list.EndUpdate();
            if(added&&follow.Checked&&rows.Length>0)list.EnsureVisible(rows.Length-1);
            var log=new List<string>(j.decisions??new string[0]);
            foreach(var g in j.gates??new Gate[0]){
                log.Add(g.name+"    ·    "+g.failures+" errori    ·    "+g.warnings+" avvisi");
                if(g.score.HasValue)log.Add("Critico Codex    "+g.score.Value.ToString("0.0",it)+"/10");
                foreach(var flaw in g.flaws??new string[0])log.Add("• "+flaw);
            }
            var body=log.Count>0?String.Join("\r\n",log):"In attesa delle prime misure.";
            if(body!=journal.Text){
                journal.Text=body;
                if(follow.Checked){journal.SelectionStart=journal.Text.Length;journal.ScrollToCaret();}
            }
            var u=j.usage??new Stats();
            usage.Text=u.total.ToString("N0",it)+" token registrati   ·   "+u.calls+(u.calls==1?" chiamata":" chiamate")+" con conteggio   ·   "+u.usd.ToString("N4",it)+" USD stimati";
            parts.Text=u.Parts()+(rows.Any(x=>x.name==null&&x.status!="cached"&&x.usage==null)?"   ·   Conteggio parziale":"");
            if(!busy)tick.Stop();
        }
    }
}
