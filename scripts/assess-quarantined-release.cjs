// Assess a disposable browser-like copy. Never remove quarantine or approve it.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.resolve(root,'../sandbox/quarantine-review-')),app=path.join(dir,'Moonflower.app')
fs.cpSync(path.join(root,'release-moonflower/mac-arm64/Moonflower.app'),app,{recursive:true,verbatimSymlinks:true})
const quarantine=`0083;${Math.floor(Date.now()/1000).toString(16)};MoonflowerAcceptance;${require('node:crypto').randomUUID()}`
const mark=spawnSync('/usr/bin/xattr',['-w','com.apple.quarantine',quarantine,app],{encoding:'utf8'});if(mark.status!==0)throw Error(mark.stderr)
const signature=spawnSync('/usr/bin/codesign',['--verify','--deep','--strict',app],{encoding:'utf8'})
const result=spawnSync('/usr/sbin/spctl',['--assess','--type','execute','--verbose=4',app],{encoding:'utf8',timeout:30000})
const receipt={quarantineApplied:true,signatureValid:signature.status===0,assessmentStatus:result.status,assessment:result.stderr.replaceAll(app,'Moonflower.app').trim(),error:result.error?.message||null,securitySettingsChanged:false,quarantineRemoved:false,guiOpenAnywayExecuted:false,installed:false}
fs.writeFileSync(path.join(root,'docs/development/public-evidence/quarantine.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt,null,2))

// The receipt retains the assessment; the disposable copied bundle is expendable.
fs.rmSync(dir,{recursive:true,force:true})
