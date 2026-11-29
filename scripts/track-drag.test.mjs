import {test} from 'node:test'
import assert from 'node:assert/strict'
import {beginTrackDrag,trackDrag,endTrackDrag,copyTrackDrop,reorderOccurrences,edgeScrollSpeed} from '../src/trackDrag.js'
const transfer=()=>({types:[],setData(type){this.types.push(type)}})
test('single and multi copy preserves display order and intentional duplicates, claims event before await',async()=>{
 const dt=transfer(), calls=[]
 const tracks=[{id:'b'},{id:'a'},{id:'b'}]
 beginTrackDrag(dt,tracks,{})
 const add=async(pl,id)=>{calls.push([pl,id]);await Promise.resolve()}
 const first=copyTrackDrop(dt,{id:'target'},add)
 assert.equal(await copyTrackDrop(dt,{id:'target'},add),false)
 assert.equal(await first,true)
 assert.deepEqual(calls,[['target','b'],['target','a'],['target','b']])
 assert.deepEqual(tracks.map(t=>t.id),['b','a','b'])
 beginTrackDrag(dt,[{id:'a'}],{})
 await copyTrackDrop(dt,{id:'target'},add)
 assert.equal(calls.length,4)
 endTrackDrag()
})
test('invalid targets, foreign files and canceled drags never write',async()=>{
 const dt=transfer();beginTrackDrag(dt,[{id:'a'}],{})
 const add=()=>{throw Error('unexpected write')}
 for(const pl of [null,{id:'liked'},{id:'smart',smart_rules:'{}'},{id:'readonly',read_only:true}]) assert.equal(await copyTrackDrop(dt,pl,add),false)
 assert.equal(trackDrag({types:['Files']}),null)
 endTrackDrag();assert.equal(await copyTrackDrop(dt,{id:'valid'},add),false)
})
test('reorder uses occurrences, supports before/after, multi selection and self drops',()=>{
 const rows=[{id:'a',playlist_track_id:1},{id:'b',playlist_track_id:2},{id:'a',playlist_track_id:3},{id:'c',playlist_track_id:4}]
 const ids=r=>r.map(t=>t.playlist_track_id)
 assert.deepEqual(ids(reorderOccurrences(rows,[1],4)),[2,3,4,1])
 assert.deepEqual(ids(reorderOccurrences(rows,[3],0)),[3,1,2,4])
 assert.deepEqual(ids(reorderOccurrences(rows,[1,3],4)),[2,4,1,3])
 assert.deepEqual(ids(reorderOccurrences(rows,[1,2],1)),[1,2,3,4])
 assert.deepEqual(ids(rows),[1,2,3,4])
})
test('edge scrolling is bounded and stops outside viewport',()=>{
 assert.ok(edgeScrollSpeed(5,0,500)<0);assert.ok(edgeScrollSpeed(495,0,500)>0)
 assert.equal(edgeScrollSpeed(250,0,500),0);assert.equal(edgeScrollSpeed(600,0,500),0)
})
