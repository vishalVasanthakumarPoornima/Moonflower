const path=require('node:path'),fs=require('node:fs')
const NAME='Moonflower',APP_ID='app.moonflower.player',SCHEME='moonflower'
function configureIdentity(app){
 app.setName(NAME)
 process.env.MOONFLOWER_FREE_ONLY='1'
 // The embedded server listens on the LAN for paired phones. Its general
 // library/settings API must never become anonymous in the desktop app.
 process.env.API_KEY=process.env.MOONFLOWER_API_KEY?.trim() || require('node:crypto').randomBytes(32).toString('hex')
 process.env.PORT ||= '19423'
 if(process.env.LOKAL_ISOLATED==='1' && (!app.isPackaged || process.env.MOONFLOWER_PACKAGE_SANDBOX==='1'))return
 const root=path.join(app.getPath('appData'),NAME)
 // Never inherit a legacy Lokal database or service secret through shell state.
 process.env.LOKAL_DATA_DIR=path.join(root,'data')
 process.env.PORT='19423'
 process.env.REMOTE_TOKEN=process.env.MOONFLOWER_REMOTE_TOKEN || ''
 const locations={userData:root,sessionData:path.join(root,'session'),cache:path.join(root,'cache'),temp:path.join(root,'tmp'),logs:path.join(root,'logs'),crashDumps:path.join(root,'crashes'),downloads:path.join(root,'downloads'),music:path.join(root,'music')}
 for(const [key,dir]of Object.entries(locations)){fs.mkdirSync(dir,{recursive:true,mode:0o700});app.setPath(key,dir)}
 app.setAppLogsPath(locations.logs)
 app.setAboutPanelOptions({applicationName:NAME,copyright:'Based on Lokal. Copyright © 2026 sipbuu. MIT license.',iconPath:path.join(app.isPackaged?process.resourcesPath:path.join(__dirname,'..'),'public/moonflower.png')})
}
module.exports={NAME,APP_ID,SCHEME,configureIdentity}
