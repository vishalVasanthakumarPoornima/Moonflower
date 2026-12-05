#!/usr/bin/env python3
"""Fetch pinned upstream artifacts; retain original notices and reproducible source inputs."""
import base64, concurrent.futures, hashlib, io, json, re, shutil, subprocess, sys, tarfile, tomllib, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
VERSION=json.loads((ROOT/'package.json').read_text())['version']
DOC=ROOT/'docs/third-party-licenses'; OUT=ROOT/'release-moonflower/corresponding-source'; OUT.mkdir(parents=True,exist_ok=True)
def write_source_archive(manifest):
 for name in ['SOURCE_AND_RELINK.md','native-notices.txt','provenance.json','MIT-canonical.txt']:
  shutil.copy2(DOC/name,OUT/name)
 (OUT/'declarations').mkdir(exist_ok=True)
 for p in DOC.glob('*.metadata.json'):shutil.copy2(p,OUT/'declarations'/p.name)
 source_name=f'Moonflower-{VERSION}-corresponding-source'
 source_asset=OUT.parent/f'{source_name}.tar.gz'
 with tarfile.open(source_asset,'w:gz',compresslevel=6) as tar:
  files=[OUT/r['file'] for r in manifest['files']]+[OUT/n for n in ['manifest.json','chromium-DEPS','SOURCE_AND_RELINK.md','native-notices.txt','provenance.json','MIT-canonical.txt']]+list((OUT/'declarations').iterdir())
  for p in files:tar.add(p,arcname=f'{source_name}/{p.relative_to(OUT)}',recursive=False)
 print('Corresponding-source release asset:',source_asset.stat().st_size,'bytes',flush=True)

if sys.argv[1:] == ['--archive-only']:
 subprocess.run(['node', str(ROOT/'scripts/verify-release-compliance.cjs')], check=True)
 write_source_archive(json.loads((OUT/'manifest.json').read_text()))
 sys.exit(0)
if sys.argv[1:]:
 sys.exit('Usage: prepare-release-compliance.py [--archive-only]')
def fetch(url):
 return urllib.request.urlopen(url,timeout=120).read()
def save(name,url):
 p=OUT/name
 if p.exists(): data=p.read_bytes()
 else: data=fetch(url);p.write_bytes(data)
 extra={}
 if name.startswith('wasm-audio-decoders-') or name.endswith('-source.tar.gz'):
  sidecar=OUT/(name+'.input.json')
  if sidecar.exists(): extra=json.loads(sidecar.read_text())
  else:
   omitted=[];buffer=io.BytesIO()
   with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as src,tarfile.open(fileobj=buffer,mode='w:gz') as dest:
    for member in src.getmembers():
     if '/test/data/' in member.name or '/test/expected/' in member.name or re.search(r'\.(wav|mp3|flac|ogg|opus|aac|m4a|pcm)(\.gz)?$',member.name,re.I):
      omitted.append(member.name);continue
     dest.addfile(member,src.extractfile(member) if member.isfile() else None)
   extra={'originalArchiveSha256':hashlib.sha256(data).hexdigest(),'originalBytes':len(data),'omittedNonSourceAudioFixtures':omitted}
   data=buffer.getvalue();p.write_bytes(data);sidecar.write_text(json.dumps(extra,indent=2)+'\n')
 return {'file':name,'url':url,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),**extra}
def archive_notices(record):
 p=OUT/record['file']; result=[]
 if not tarfile.is_tarfile(p):return result
 with tarfile.open(p) as tar:
  for m in tar.getmembers():
   parts=Path(m.name).parts
   if not m.isfile() or m.size>300000 or len(parts)>5:continue
   if re.match(r'^(licen[cs]e|copying|copyright|notice|authors|patents)([.\-_]|$)',parts[-1],re.I):
    result.append((m.name,tar.extractfile(m).read().decode('utf8',errors='replace')))
 return result
# Preserve complete fetched package archives, including embedded copyright headers.
missing=[json.loads(p.read_text()) for p in sorted(DOC.glob('*.metadata.json'))]
if not missing: missing=json.loads((ROOT/'build/third-party/missing-notices.json').read_text())
provenance=json.loads((DOC/'provenance.json').read_text())
spdx_commit=json.loads(fetch('https://api.github.com/repos/spdx/license-list-data/commits?path=text/MIT.txt&per_page=1'))[0]['sha']
spdx_url=f'https://raw.githubusercontent.com/spdx/license-list-data/{spdx_commit}/text/MIT.txt'
mit=fetch(spdx_url).decode(); permission=mit[mit.index('Permission is hereby'):]
(DOC/'MIT-canonical.txt').write_text(mit)
records=[];submodules={};wasm_commits=set()
for p in missing:
 name,version=p['name'],p['version'];meta_url='https://registry.npmjs.org/'+name+'/'+version;meta=json.loads(fetch(meta_url))
 assert meta['license']=='MIT'
 filename=name.replace('/','__')+'-'+version
 rec=save(filename+'.tgz',meta['dist']['tarball']);data=(OUT/rec['file']).read_bytes()
 algorithm,digest=meta['dist']['integrity'].split('-',1)
 assert base64.b64encode(hashlib.new(algorithm,data).digest()).decode()==digest
 (DOC/(filename+'.metadata.json')).write_text(json.dumps({k:meta[k] for k in ['name','version','author','license','repository','gitHead','dist']},indent=2)+'\n')
 copyrights=set()
 with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as tar:
  for m in tar.getmembers():
   if m.isfile() and m.size<5000000:
    content=tar.extractfile(m).read().decode('utf8',errors='replace')
    for line in content.splitlines():
     if re.search(r'copyright\s*(?:\(c\))?\s*(?:20\d\d|19\d\d)',line,re.I) and len(line)<300:
      copyrights.add(line.strip())
 note=f"{name} {version}\nUpstream package declaration: {meta_url}\nRepository commit: {meta.get('gitHead')}\nAuthor field (verbatim JSON): {json.dumps(meta['author'])}\nLicense field (verbatim JSON): {json.dumps(meta['license'])}\n\n"
 note+='Original copyright lines reproduced from the verified npm archive:\n'+('\n'.join(sorted(copyrights)) if copyrights else '[No copyright line supplied in this package; no year or ownership statement has been invented.]')+'\n\n'
 note+='MIT permission and disclaimer, canonical text from '+spdx_url+'\n(The template copyright placeholder is omitted; supplied upstream attributions appear above.)\n\n'+permission
 (DOC/(filename+'.txt')).write_text(note)
 replacement={'name':name,'version':version,'file':filename+'.txt','url':meta_url,'registryCommit':meta.get('gitHead'),'method':'verbatim upstream license and author declarations plus shipped copyright lines and canonical MIT permission text','canonicalLicenseURL':spdx_url,'metadataFile':filename+'.metadata.json','archiveSha256':rec['sha256'],'upstreamCopyrightLines':sorted(copyrights)}
 provenance=[replacement if r['name']==name and r['version']==version else r for r in provenance]
 records.append(rec)
 repo=meta['repository']['url'].removeprefix('git+').removesuffix('.git').replace('https://github.com/','');commit=meta.get('gitHead')
 if repo=='eshaz/wasm-audio-decoders':wasm_commits.add(commit)
(DOC/'provenance.json').write_text(json.dumps(provenance,indent=2)+'\n')
print('Prepared eight declaration-backed MIT notices without invented copyright fields',flush=True)
# Complete libvips source inputs and patches, with the exact upstream build recipe.
info=json.loads((DOC/'native-source-availability.json').read_text())
jobs=[('sharp-libvips-build-'+info['upstreamCommit']+'.tar.gz','https://codeload.github.com/lovell/sharp-libvips/tar.gz/'+info['upstreamCommit'])]
for i,row in enumerate(info['inputs']):
 basename=row['url'].split('/')[-1]
 if not re.search(r'\.(tar\.(gz|xz|bz2)|patch)$',basename):basename='source.tar.gz'
 jobs.append((f'libvips-{i:02d}-'+basename,row['url']))
for commit in sorted(wasm_commits):
 jobs.append(('wasm-audio-decoders-'+commit+'.tar.gz','https://codeload.github.com/eshaz/wasm-audio-decoders/tar.gz/'+commit))
 tree=json.loads(fetch(f'https://api.github.com/repos/eshaz/wasm-audio-decoders/git/trees/{commit}?recursive=1'))
 modules=fetch(f'https://raw.githubusercontent.com/eshaz/wasm-audio-decoders/{commit}/.gitmodules').decode()
 for block in modules.split('[submodule ')[1:]:
  path=re.search(r'path = (.+)',block)[1].strip();url=re.search(r'url = (.+)',block)[1].strip().removesuffix('.git')
  entry=next(x for x in tree['tree'] if x['path']==path)
  submodules[(url,entry['sha'])]=path
for (repo,commit),module in submodules.items():
 jobs.append((module.replace('/','-')+'-'+commit+'.tar.gz',repo.replace('https://github.com/','https://codeload.github.com/')+'/tar.gz/'+commit))
# Electron/FFmpeg: retain exact runtime source, patches, DEPS, build configs and codec tree.
electron=json.loads((ROOT/'node_modules/electron/package.json').read_text())['version']
er=save('electron-'+electron+'.tar.gz',f'https://codeload.github.com/electron/electron/tar.gz/refs/tags/v{electron}');records.append(er)
with tarfile.open(OUT/er['file']) as tar:
 deps=tar.extractfile(f'electron-{electron}/DEPS').read().decode()
chromium=re.search(r"'chromium_version':\s*'([^']+)'",deps)[1]
cd=base64.b64decode(fetch(f'https://chromium.googlesource.com/chromium/src/+/{chromium}/DEPS?format=TEXT'))
(OUT/'chromium-DEPS').write_bytes(cd)
ffmpeg=re.search(rb"'ffmpeg_revision':\s*'([^']+)'",cd)[1].decode()
jobs.append(('chromium-ffmpeg-'+ffmpeg+'.tar.gz',f'https://chromium.googlesource.com/chromium/third_party/ffmpeg/+archive/{ffmpeg}.tar.gz'))
jobs.append(('chromium-build-'+chromium+'.tar.gz',f'https://chromium.googlesource.com/chromium/src/+archive/{chromium}/build.tar.gz'))
# Snapshot GN build support controlled by Chromium's pinned build revision.
build_revision=re.search(rb"'src/build':.*?'\s*\+\s*'@'\s*\+\s*'([^']+)'",cd,re.S)
if build_revision:
 rev=build_revision[1].decode();jobs.append(('chromium-build-'+rev+'.tar.gz',f'https://chromium.googlesource.com/chromium/src/build/+archive/{rev}.tar.gz'))
# Preserve full preferred source/build files of shipped LGPL/MPL JavaScript libraries.
production=[]
for relative,entry in json.loads((ROOT/'package-lock.json').read_text())['packages'].items():
 if not relative or entry.get('dev'):continue
 package=ROOT/relative/'package.json'
 if package.exists():
  m=json.loads(package.read_text());production.append({'name':m['name'],'version':m['version'],'license':m.get('license',entry.get('license',''))})
for item in production:
 if not re.search(r'LGPL|MPL',item['license']) or item['name'].startswith('@img/'):continue
 meta=json.loads(fetch('https://registry.npmjs.org/'+item['name']+'/'+item['version']))
 name=item['name'].replace('/','__')+'-'+item['version']
 jobs.append((name+'.tgz',meta['dist']['tarball']))
 repo=meta.get('repository');repo=repo if isinstance(repo,str) else repo.get('url','')
 repo=repo.removeprefix('git+').removesuffix('.git')
 if not meta.get('gitHead') or not repo.startswith('https://github.com/'):raise RuntimeError('Unpinned copyleft source: '+name)
 jobs.append((name+'-source.tar.gz',repo.replace('https://github.com/','https://codeload.github.com/')+'/tar.gz/'+meta['gitHead']))
# librsvg statically incorporates Rust crates; mirror the complete lockfile superset.
rsvg_input=next(job for job in jobs if job[0].startswith('libvips-') and 'librsvg-' in job[0])
save(*rsvg_input)
with tarfile.open(OUT/rsvg_input[0]) as tar:
 cargo_lock=tomllib.loads(tar.extractfile('librsvg-'+info['versions']['VERSION_RSVG']+'/Cargo.lock').read().decode())
rust_crates=[p for p in cargo_lock['package'] if p.get('source','').startswith('registry+')]
if any(p.get('source','').startswith('git+') for p in cargo_lock['package']):raise RuntimeError('Unmirrored Git Rust dependency')
crate_checksums={}
for crate in rust_crates:
 name,version=crate['name'],crate['version'];filename=f'rust-{name}-{version}.crate'
 jobs.append((filename,f'https://static.crates.io/crates/{name}/{name}-{version}.crate'))
 crate_checksums[filename]=crate['checksum']
errors=[]
def perform(job):
 try:
  r=save(*job)
  if job[0] in crate_checksums and r['sha256']!=crate_checksums[job[0]]:raise RuntimeError('Cargo checksum mismatch')
  print('Fetched',r['file'],r['bytes'],flush=True);return r
 except Exception as e:return {'file':job[0],'url':job[1],'error':str(e)}
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
 for r in pool.map(perform,jobs):
  if 'error'in r:errors.append(r)
  else:records.append(r)
notice='Native and corresponding-source notices\nOriginal source notices follow grouped by verified upstream archive. Some cover build tools/source files rather than linked code; their inclusion does not relicense Moonflower.\n'
for record in records:
 for filename,content in archive_notices(record):notice+='\n===== '+record['file']+' :: '+filename+' =====\n'+content+'\n'
(DOC/'native-notices.txt').write_text(notice)
manifest={'electron':electron,'chromium':chromium,'ffmpegRevision':ffmpeg,'libvipsBuildCommit':info['upstreamCommit'],'rustCrates':[{'name':c['name'],'version':c['version'],'checksum':c['checksum']} for c in rust_crates],'wasmSubmodules':[{'repository':r,'commit':c,'path':p} for (r,c),p in submodules.items()],'files':records,'errors':errors}
(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
(DOC/'corresponding-source-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
print('Source archive count:',len(records),'errors:',errors,flush=True)
if errors:raise SystemExit(1)

write_source_archive(manifest)
