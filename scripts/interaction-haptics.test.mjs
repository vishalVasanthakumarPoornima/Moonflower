import {test} from 'node:test'
import assert from 'node:assert/strict'
import {installInteractionHaptics} from '../src/interactionHaptics.mjs'
test('interaction bridge ignores synthetic and disabled controls, cleans up listeners',async()=>{
 let listener,calls=0,removed=false
 const doc={addEventListener:(name,fn)=>{listener=fn},removeEventListener:(name,fn)=>{removed=fn===listener}}
 const cleanup=installInteractionHaptics(doc,{hapticsSelection:()=>{calls++;return Promise.resolve()}})
 const event=(trusted,disabled=false)=>({isTrusted:trusted,target:{closest:()=>({disabled,getAttribute:()=>null})}})
 listener(event(false));listener(event(true,true));assert.equal(calls,0)
 listener(event(true));assert.equal(calls,1);cleanup();assert(removed)
 assert.doesNotThrow(()=>installInteractionHaptics(doc,null)())
})
