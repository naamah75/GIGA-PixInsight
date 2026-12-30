// Copy the worker's dependency graph only. No machine-specific configuration.
import fs from 'node:fs';
import path from 'node:path';
import {isBuiltin} from 'node:module';
import ts from 'typescript';
const dest=process.argv[2];
if(!dest)throw Error('Missing staging path');
const root=path.resolve('.');
const seen=new Set();
function put(file,rel=file) {
  const dst=path.join(dest,'runtime',rel);
  fs.mkdirSync(path.dirname(dst),{recursive:true});
  fs.copyFileSync(file,dst);
}
function visit(file){
  if(seen.has(file))return;
  if(!file.startsWith('agents/')&&!file.startsWith('scripts/'))throw Error(file);
  seen.add(file);
  put(file);
  const imports=ts.preProcessFile(fs.readFileSync(file,'utf8'),true,true).importedFiles;
  for(const {fileName:n} of imports){
    if(isBuiltin(n)||n==='typescript')continue;
    if(!n.startsWith('.')||!n.endsWith('.mjs'))throw Error('Unknown dependency '+n+' in '+file);
    visit(path.relative(root,path.resolve(path.dirname(file),n)).replaceAll('\\','/'));
  }
}
visit('agents/osc/control.mjs');
for(const f of ['pjsr/GIGA/Inventory.jsh','pjsr/pixinsight-mcp-watcher.js','agents/processing-profiles.json',
  'agents/target-taxonomy.json','agents/schemas/scoring-weights.json','agents/schemas/processing-brief.json'])put(f);
const lib='node_modules/typescript/';
for(const f of ['LICENSE.txt','ThirdPartyNoticeText.txt'])put(lib+f);
put(lib+'lib/typescript.js',lib+'typescript.cjs');
fs.writeFileSync(path.join(dest,'runtime',lib,'package.json'),JSON.stringify({name:'typescript',version:ts.version,main:'typescript.cjs'}));
fs.copyFileSync('LICENSE',path.join(dest,'LICENSE'));
fs.writeFileSync(path.join(dest,'GigaInstall.jsh'),[
  'const GIGA_HOME = File.extractDrive( #__FILE__ ) + File.extractDirectory( #__FILE__ );',
  'const GIGA_PROJECT = GIGA_HOME + "/runtime";',
  'const GIGA_MONITOR = GIGA_HOME + "/GIGA Monitor.exe";',''].join('\r\n'));
console.log(seen.size,'worker modules');
