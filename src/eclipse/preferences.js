export const eclipseDefaults={enabled:true,preset:'orbit',scene:'nebula',style:'editorial',placement:'center',rotation:true,sensitivity:1,motion:1,lighting:.65,quality:'balanced',fps:30,reducedMotion:false,batterySaver:true,display:'current',desktop:false}
export function readEclipse(){try{return {...eclipseDefaults,...JSON.parse(localStorage.getItem('moonflower-eclipse')||'{}')}}catch{return {...eclipseDefaults}}}
export function saveEclipse(value){localStorage.setItem('moonflower-eclipse',JSON.stringify(value))}
