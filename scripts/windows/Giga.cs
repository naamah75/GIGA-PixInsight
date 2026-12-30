using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Text.RegularExpressions;
using System.Threading;
using System.Linq;

partial class Giga : Form {
    static readonly string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), @".pixinsight-mcp\bridge");
    static readonly string watch = @"__WATCHER__";
    static readonly string pi = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"PixInsight\bin\PixInsight.exe");
    static string At(string name) { return Path.Combine(root,name); }
    static string WatcherNumber() {
        try { return File.ReadAllText(At("watcher-instance.txt")).Trim(); } catch(IOException) { return ""; }
    }
    static bool Exists(string name) { return File.Exists(At(name)); }
    static bool Queued() { return Directory.GetFiles(At("commands"),"*.json").Length!=0; }
    static void Signal(string name) { using(File.Open(At(name),FileMode.CreateNew,FileAccess.Write)){} }
    static async Task<bool> Probe(string dir,int ticks) {
        string id=Guid.NewGuid().ToString();
        string cmd=Path.Combine(dir,"commands",id+".json"), result=Path.Combine(dir,"results",id+".json");
        try {
            File.WriteAllText(cmd+".tmp","{\"id\":\""+id+"\",\"timestamp\":\""+DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")+"\",\"tool\":\"list_open_images\",\"process\":\"__internal__\",\"parameters\":{}}");
            File.Move(cmd+".tmp",cmd);
            for(int i=0;i<ticks;i++){
                await Task.Delay(250);
                try {
                    if(File.Exists(result) && Regex.IsMatch(File.ReadAllText(result),"\"status\"\\s*:\\s*\"success\"")) return true;
                } catch(IOException){}
            }
            return false;
        } finally {
            foreach(string f in new[]{cmd+".tmp",cmd,result}) try{File.Delete(f);}catch(IOException){}
        }
    }

    static Color ink=Color.FromArgb(21,30,46), teal=Color.FromArgb(83,222,193);
    Label status,detail;
    Button start,pause,stop;
    bool working;
    Process child;
    readonly System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer{Interval=5000};
    Label Line(string text,int y,int size,Color color,int h){
        var l=new Label{Text=text,Left=24,Top=y,Width=460,Height=h,ForeColor=color,Font=new Font("Segoe UI",size,FontStyle.Regular)};
        Controls.Add(l);return l;
    }
    Button ActionButton(string text,int x,Color bg,Color fg){
        var b=new Button{Text=text,Top=177,Left=x,Width=144,Height=44,FlatStyle=FlatStyle.Flat,BackColor=bg,ForeColor=fg,Cursor=Cursors.Hand};
        b.FlatAppearance.BorderSize=0;Controls.Add(b);return b;
    }
    Giga(){
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Text="GIGA  |  PixInsight MCP";Font=new Font("Segoe UI",10);BackColor=ink;
        ClientSize=new Size(508,274);FormBorderStyle=FormBorderStyle.FixedSingle;
        StartPosition=FormStartPosition.CenterScreen;MaximizeBox=false;
        Line("GIGA     /     PIXINSIGHT  +  CODEX",20,10,teal,25);
        status=Line("Controllo in corso",51,19,Color.White,42);
        detail=Line("",99,10,Color.LightSteelBlue,74);
        start=ActionButton("Avvia",24,teal,ink);
        pause=ActionButton("Pausa",182,Color.FromArgb(48,67,92),Color.White);
        stop=ActionButton("Ferma",340,Color.FromArgb(83,52,68),Color.White);
        Line("Ferma libera PixInsight e lascia aperte le immagini.",237,9,Color.LightSteelBlue,28);
        start.Click+=async (s,e)=>await UpdateState("start");
        pause.Click+=async (s,e)=>await UpdateState("pause");
        stop.Click+=async (s,e)=>await UpdateState("stop");
        AttachMonitor();
        Shown+=async (s,e)=>await UpdateState(Environment.GetCommandLineArgs().Contains("--monitor")?"check":"start");
        timer.Tick+=async (s,e)=>await UpdateState("check");
        FormClosing+=(s,e)=>{if(working && child!=null && !child.HasExited && WatcherNumber()==""){
            e.Cancel=true;WindowState=FormWindowState.Minimized;
        }};
    }
    void ShowState(string headline,string body,bool go,bool wait,bool end){
        status.Text=headline;detail.Text=body;
        start.Enabled=go;pause.Enabled=wait;stop.Enabled=end;
        pause.Text=Exists("pause")?"Riprendi":"Pausa";
        start.Text=child!=null && !child.HasExited?"Verifica":"Avvia";
    }
    async Task UpdateState(string action){
        if(working)return;
        working=true;timer.Stop();
        try {
            Directory.CreateDirectory(At("commands"));Directory.CreateDirectory(At("results"));
            if(action!="check") ShowState("Verifica del watcher","Controllo il collegamento con PixInsight…",false,false,false);
            if(action=="stop" && !Exists("shutdown")){
                Signal("shutdown");
                for(int i=0;i<32 && Exists("shutdown");i++)await Task.Delay(250);
                if(!Exists("shutdown")){
                    if(Exists("pause"))File.Delete(At("pause"));
                    child=null;
                    ShowState("Watcher fermato","Puoi usare PixInsight normalmente. Avvia apre una nuova istanza dedicata.",true,false,false);
                    return;
                }
            }
            if(Exists("shutdown")){
                ShowState("Arresto in attesa","Attendi la fine del processo in corso prima di riavviare.",true,false,false);
                return;
            }
            if(action=="pause"){
                if(Exists("pause"))File.Delete(At("pause"));else Signal("pause");
            }
            string owner=WatcherNumber();
            string label=owner==""?"PixInsight":"PixInsight ("+owner+")";
            if(Exists("pause")){
                ShowState("Pausa richiesta",label+" • I comandi in coda verranno eseguiti alla ripresa.",false,true,true);
                return;
            }
            if(action=="check" && Process.GetProcessesByName("PixInsight").Length>0 && owner!="" && stop.Enabled && pause.Text=="Pausa" && status.Text=="Watcher connesso"){
                timer.Start();return;
            }
            if(await Probe(root,action=="check"?8:16)){
                ShowState("Watcher connesso",label+" risponde. Puoi usare Codex. Chiudendo questo pannello il watcher resta attivo.",false,true,true);
                timer.Start();return;
            }
            if(WatcherNumber()!="" && Process.GetProcessesByName("PixInsight").Length>0){
                ShowState("Watcher occupato",label+" non risponde al momento. Nessuna seconda istanza avviata.",false,false,true);
                timer.Start();return;
            }
            if(action!="start"){
                child=null;
                ShowState("Watcher non raggiungibile","Premi Avvia per aprire un’istanza dedicata.",true,false,false);return;
            }
            if(Exists("shutdown") || Exists("pause"))throw new Exception("Stato cambiato. Riprova.");
            if(Queued())throw new Exception("Ci sono comandi in coda. Controllali prima di avviare il watcher.");
            if(!File.Exists(watch)||!File.Exists(pi))throw new Exception("PixInsight o watcher assente. Verifica la cartella di installazione.");
            if(child==null || child.HasExited)
                child=Process.Start(new ProcessStartInfo(pi,"-n \"-r="+watch.Replace('\\','/')+"\" --no-startup-check-updates"){UseShellExecute=false});
            ShowState("Avvio di PixInsight","Se PixInsight mostra un avviso sulla cartella temporanea, premi OK nella nuova finestra.",false,false,false);
            for(int i=0;i<120 && !child.HasExited;i++){
                await Task.Delay(1000);
                if(WatcherNumber()!="" && await Probe(root,12)){
                    ShowState("Watcher connesso","PixInsight ("+WatcherNumber()+") risponde. Puoi usare Codex. Chiudendo questo pannello il watcher resta attivo.",false,true,true);
                    timer.Start();return;
                }
            }
            ShowState("Avvio da verificare","Controlla la finestra di PixInsight e gli eventuali avvisi, poi riprova.",true,false,false);
        }catch(Exception ex){ShowState("Controllo necessario",ex.Message,true,false,false);}
        finally{working=false;}
    }
    [STAThread] static int Main(string[] args){
        if(args.Length==2 && args[0]=="--job")return OpenJob(args[1]);
        if(args.Length==1 && args[0]=="--test")return SelfTest().GetAwaiter().GetResult();
        if(args.Length==0 && String.Equals(Path.GetFileNameWithoutExtension(Application.ExecutablePath),"GIGA Monitor",StringComparison.OrdinalIgnoreCase)){
            return OpenLatest();
        }
        bool first;
        using(var mutex=new Mutex(true,@"Local\GigaPixInsightWatcherPanel",out first)){
            if(!first){
                foreach(var p in Process.GetProcessesByName(Process.GetCurrentProcess().ProcessName))
                    if(p.MainWindowHandle!=IntPtr.Zero){ShowWindow(p.MainWindowHandle,9);SetForegroundWindow(p.MainWindowHandle);}
                return 0;
            }
            Application.EnableVisualStyles();Application.Run(new Giga());return 0;
        }
    }
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int cmd);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    static async Task<int> SelfTest(){
        string d=Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString());
        string c=Directory.CreateDirectory(Path.Combine(d,"commands")).FullName;
        string r=Directory.CreateDirectory(Path.Combine(d,"results")).FullName;
        var probe=Probe(d,4);
        var file=Directory.GetFiles(c,"*.json").Single();
        if(!File.ReadAllText(file).Contains("list_open_images"))return 1;
        File.WriteAllText(Path.Combine(r,Path.GetFileName(file)),"{\"status\":\"success\"}");
        if(!await probe || await Probe(d,1))return 2;
        Directory.Delete(c);Directory.Delete(r);Directory.Delete(d);
        return File.Exists(watch) && File.Exists(pi)?MonitorTest():3;
    }
}
