export function comparison(reports,decisions=[],preference=null,autonomy=null) {
  const ids=Object.keys(reports);
  const items=ids.map(id=>'<option>'+id+'</option>').join('');
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return `<!doctype html><meta charset="utf-8"><title>GIGA · OSC</title>
<style>body{background:#0b0e13;color:#eee;font:16px system-ui;margin:2%}select,input{font:inherit;margin:1em}main{position:relative}img{width:100%;display:block}#top{position:absolute;inset:0}a{color:#8ce}summary{cursor:pointer;padding:.6em}</style>
<h2>GIGA · OSC</h2>
${preference?'<p>'+escape(preference.summary)+'</p>':''}
${autonomy?'<p>GIGA Autonomous Processing · '+autonomy.spent+' token</p>'+Object.entries(autonomy.selected).map(([id,s])=>'<p>'+escape(id)+' → <a href="'+escape(s.id)+'.xisf">'+escape(s.id)+'</a> · '+(s.passed?'controlli superati':'da rivedere')+'</p>').join('')+'<details><summary>Decisioni e prove</summary>'+autonomy.events.map(e=>'<p>'+escape(e.message)+'</p>').join('')+'</details>':'<p>Per salvare un voto apri GIGA Control Center → Preferenze HOO e seleziona il lavoro.</p>'}
${decisions.length?'<details><summary>Strategia adattiva · scelte e misure</summary>'+decisions.map(d=>'<p><b>'+escape(d.key)+'</b> · '+escape(d.tools.join(' → '))+'</p><ul>'+d.reasons.map(r=>'<li>'+escape(r)+'</li>').join('')+'</ul>').join('')+'</details>':''}
Sinistra<select id="a">${items}</select>Destra<select id="b">${items}</select>
<label>Separazione<input id="split" type="range" value="50"></label>
<main><img id="base" alt="Destra"><img id="top" alt="Sinistra"></main>
${ids.map(id=>{
  const g=reports[id], c=g.report?.critic;
  return '<details><summary>'+id+' · '+g.failures.length+' controlli falliti · '+(c?c.score+'/10':'senza giudizio AI')+'</summary><a href="'+id+'.xisf">XISF</a> · <a href="'+id+'.json">JSON</a><ul>'+
    [...g.failures,...(c?.flaws||[]),...g.warnings].map(v=>'<li>'+escape(v)+'</li>').join('')+'</ul></details>';
}).join('')}
<script>
const el=id=>document.getElementById(id);
el('b').selectedIndex=Math.min(1,el('b').length-1);
function update(){el('top').src=el('a').value+'.png';el('base').src=el('b').value+'.png'}
function slide(){el('top').style.clipPath='inset(0 '+(100-el('split').value)+'% 0 0)'}
el('a').onchange=el('b').onchange=update;el('split').oninput=slide;update();slide();
</script>`;
}
