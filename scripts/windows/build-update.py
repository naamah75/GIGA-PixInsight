"""Package the staged GIGA Control Center. Signing is a separate PixInsight CodeSign step."""
from argparse import ArgumentParser
from datetime import datetime, timezone
from hashlib import sha1, sha256
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import re

root = Path(__file__).resolve().parents[2]
stage = root / 'dist/GIGA'
folder = stage / 'src/scripts/GIGAControlCenter'
updates = root / 'updates'
cli = ArgumentParser()
cli.add_argument('--version', required=True)
cli.add_argument('--signed', action='store_true')
cli.add_argument('--date', default=datetime.now(timezone.utc).strftime('%Y%m%d'))
args = cli.parse_args()
if not re.fullmatch(r'\d+\.\d+\.\d+', args.version):
    cli.error('Use a numeric major.minor.patch version')
if datetime.strptime(args.date, '%Y%m%d').strftime('%Y%m%d') != args.date:
    cli.error('Use a YYYYMMDD release date')
required = ['GIGAControlCenter.js','GIGA.svg','GIGA.png','GigaInstall.jsh','GIGA Monitor.exe',
            'runtime/agents/osc/control.mjs','runtime/agents/osc/autonomous.mjs',
            'runtime/pjsr/pixinsight-mcp-watcher.js','runtime/node_modules/typescript/typescript.cjs',
            'LICENSE','LICENSE-connector.txt','LICENSE-skills.txt']
if args.signed:
    required.append('GIGAControlCenter.xsgn')
for name in required:
    if not (folder / name).is_file():
        cli.error('Missing staged file ' + name)
if b'#feature-id GIGAControlCenter : NAAMAH Systems > GIGA Control Center' not in (folder / required[0]).read_bytes():
    cli.error('Missing script identifier')
updates.mkdir(exist_ok=True)
package = updates / f'GIGAControlCenter-{args.version}.zip'
if package.exists():
    cli.error('This version already exists. Increment the version.')
members = []
for f in sorted(folder.rglob('*')):
    if f.is_symlink() or not f.resolve().is_relative_to(folder.resolve()):
        cli.error('Unsafe path '+str(f))
    if not f.is_file():
        continue
    if f.relative_to(folder).as_posix() not in required and f.suffix not in {'.cjs','.mjs','.json','.txt','.jsh'}:
        cli.error('Unexpected file '+str(f))
    data = f.read_bytes()
    if any(secret in data.lower() for secret in (b'-----begin private key', b'ghp_', b'gho_', b'c:\\users\\',b'c:/users/', 'C:\\Users\\'.encode('utf-16le').lower())):
        cli.error('Check for local data in '+str(f))
    members.append((f.relative_to(stage).as_posix(), data))
with ZipFile(package, 'x') as archive:
    for name, data in members:
        entry=ZipInfo(name,date_time=(2020,1,1,0,0,0))
        entry.external_attr=0o644 << 16
        archive.writestr(entry,data,compress_type=ZIP_DEFLATED,compresslevel=9)
raw=package.read_bytes()
xri=ET.Element('xri',version='1.0')
platform=ET.SubElement(xri,'platform',os='windows',arch='x64',version='1.9.6:1.9.6')
item=ET.SubElement(platform,'package',fileName=package.name,sha1=sha1(raw).hexdigest(),
                   type='script',releaseDate=args.date)
ET.SubElement(item,'title').text='GIGA Control Center '+args.version
ET.SubElement(item,'description').text=('' if args.signed else 'Unsigned preview. ') + 'Script > NAAMAH Systems > GIGA Control Center. OSC HOO and SHO processing. Requires Node.js 24 and RC Astro plugins.'
ET.indent(xri,space='  ')
ET.ElementTree(xri).write(updates/'updates.xri',encoding='utf-8',xml_declaration=True)
print(package.name,len(members),'files',sha256(raw).hexdigest())
