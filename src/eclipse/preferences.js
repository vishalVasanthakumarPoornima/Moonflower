export const eclipseDefaults={enabled:true,preset:'orbit',scene:'nebula',style:'editorial',placement:'center',rotation:true,sensitivity:1,motion:1,lighting:.65,quality:'balanced',fps:30,reducedMotion:false,batterySaver:true,display:'current',desktop:false,cinematic:false,autoHide:true}
export const eclipsePreferencesChanged='moonflower:eclipse-preferences'
export function readEclipse(){
 try{
  const saved=JSON.parse(localStorage.getItem('moonflower-eclipse')||'{}')
  const motionPreference=['system','reduced','full'].includes(saved.motionPreference)?saved.motionPreference:saved.reducedMotion?'reduced':'system'
  return {...eclipseDefaults,...saved,motionPreference}
 }catch{return {...eclipseDefaults,motionPreference:'system'}}
}
export function saveEclipse(value){
 localStorage.setItem('moonflower-eclipse',JSON.stringify(value))
 window.dispatchEvent(new Event(eclipsePreferencesChanged))
}
