import { test } from 'node:test'
import assert from 'node:assert/strict'
import { typingIsProtected, activeTrackList } from '../src/trackTyping.js'
const node = (top,bottom,hidden=false) => ({hasAttribute:()=>false,closest:()=>hidden?{}:null,getClientRects:()=>[{}],getBoundingClientRect:()=>({top,bottom,left:0,right:500})})
test('typing protects editors, active text fields, dialogs, modifiers and composition',()=>{
 const doc={activeElement:null,querySelector:()=>null}
 for(const property of ['defaultPrevented','isComposing','metaKey','ctrlKey','altKey']) assert.ok(typingIsProtected({[property]:true},doc))
 assert.ok(typingIsProtected({target:{isContentEditable:true}},doc))
 assert.ok(typingIsProtected({}, {...doc,activeElement:{closest:()=>({})}}))
 assert.ok(typingIsProtected({}, {...doc,querySelector:()=>({})}))
 assert.ok(!typingIsProtected({target:{}},doc))
})
test('normal page typing chooses visible collection without focus; hidden/offscreen lists cannot steal it',()=>{
 const offscreen=node(900,1500),hidden=node(0,800,true),small=node(0,100),main=node(150,800)
 const doc={activeElement:null,querySelectorAll:()=>[offscreen,hidden,small,main]}
 const viewport={innerHeight:800,innerWidth:1000,getComputedStyle:()=>({visibility:'visible'})}
 assert.equal(activeTrackList({target:{}},doc,viewport),main)
 assert.equal(activeTrackList({target:{closest:()=>small}},doc,viewport),small)
 assert.equal(activeTrackList({target:{}},{...doc,activeElement:{closest:()=>small}},viewport),small)
 assert.equal(activeTrackList({}, {...doc,querySelectorAll:()=>[offscreen,hidden]},viewport),null)
})
test('primary playlist wins over a larger recommendations list until another list receives focus',()=>{
 const main=node(0,100),recommendations=node(100,800)
 main.hasAttribute=()=>true
 const doc={activeElement:null,querySelectorAll:()=>[main,recommendations]}
 const viewport={innerHeight:800,innerWidth:1000,getComputedStyle:()=>({visibility:'visible'})}
 assert.equal(activeTrackList({},doc,viewport),main)
 assert.equal(activeTrackList({}, {...doc,activeElement:{closest:()=>recommendations}},viewport),recommendations)
})
