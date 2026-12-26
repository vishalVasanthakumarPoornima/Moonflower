import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {normalizeLibrarySort,sortLibraryTracks,DEFAULT_FOLDER_SORT,LIBRARY_SORT_OPTIONS} from '../src/librarySorting.mjs'
const require=createRequire(import.meta.url),{safeSort}=require('../electron/trackErrors')
const tracks=[
 {id:'b',title:'Beta',artist:'Lyra',album:'Orbit',track_num:2,duration:120,added_at:3,play_count:1,file_path:'/a/02-beta.wav'},
 {id:'a',title:'Alpha',artist:'Lyra',album:'Orbit',track_num:1,duration:60,added_at:2,play_count:2,file_path:'/z/01-alpha.wav'},
 {id:'c',title:'Coda',artist:'Vega',album:'Stars',track_num:null,duration:300,added_at:1,play_count:0,file_path:'C:\\music\\03-coda.wav'}]
test('library sort enums reject corrupt preferences and query injection',()=>{
 assert.equal(normalizeLibrarySort('title DESC'),'title DESC')
 assert.equal(normalizeLibrarySort('title ASC; DROP TABLE tracks'),'added_at DESC')
 assert.equal(normalizeLibrarySort(null,DEFAULT_FOLDER_SORT),'album ASC')
 assert.equal(safeSort('filename DESC; DELETE FROM tracks'),'added_at DESC')
})
test('folder default keeps album tracks numbered, with unknown track numbers last',()=>{
 const input=[tracks[0],{...tracks[0],id:'unknown',track_num:0},tracks[1]]
 assert.deepEqual(sortLibraryTracks(input).map(t=>t.id),['a','b','unknown'])
 assert.deepEqual(sortLibraryTracks(input,'track_num DESC').map(t=>t.id),['b','a','unknown'])
 assert.equal(input[0].id,'b','never mutate the source list or a manual playlist')
})
tracks.forEach((t,i)=>t.bitrate=[320,128,960][i])
const expected={bitrate:{ASC:['a','b','c'],DESC:['c','b','a']},added_at:{ASC:['c','a','b'],DESC:['b','a','c']},title:{ASC:['a','b','c'],DESC:['c','b','a']},artist:{ASC:['a','b','c'],DESC:['c','a','b']},album:{ASC:['a','b','c'],DESC:['c','a','b']},duration:{ASC:['a','b','c'],DESC:['c','b','a']},filename:{ASC:['a','b','c'],DESC:['c','b','a']},track_num:{ASC:['a','b','c'],DESC:['b','a','c']},play_count:{ASC:['c','b','a'],DESC:['a','b','c']}}
test('every visible sort supports ascending and descending including basename',()=>{
 for(const {field}of LIBRARY_SORT_OPTIONS)for(const direction of ['ASC','DESC']) {
  const sorted=sortLibraryTracks(tracks,`${field} ${direction}`)
  assert.deepEqual(sorted.map(track=>track.id),expected[field][direction]);assert.ok(safeSort(`${field} ${direction}`).includes(direction))
 }
 assert.deepEqual(sortLibraryTracks(tracks,'filename ASC').map(t=>t.id),['a','b','c'])
 assert.deepEqual(sortLibraryTracks(tracks,'duration DESC').map(t=>t.id),['c','b','a'])
})
test('SQLite sorting uses filenames and preserves settings through connection restart and rescan',async t=>{
 const {DatabaseSync}=await import('node:sqlite'),dir=mkdtempSync(join(tmpdir(),'moonflower-sort-')),file=join(dir,'settings.db')
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 let db=new DatabaseSync(file)
 db.exec('CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT); CREATE TABLE tracks(id TEXT,title TEXT,artist TEXT,album TEXT,album_artist TEXT,track_num INTEGER,duration REAL,added_at INTEGER,play_count INTEGER,file_path TEXT,bitrate INTEGER,disc_num INTEGER)')
 const scan=()=>{db.exec('DELETE FROM tracks');const insert=db.prepare('INSERT INTO tracks VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');for(const track of tracks)insert.run(track.id,track.title,track.artist,track.album,'',track.track_num,track.duration,track.added_at,track.play_count,track.file_path,track.bitrate,track.disc_num||1)}
 scan();db.prepare('INSERT INTO settings VALUES(?,?)').run('library_sort','filename DESC');db.close()
 db=new DatabaseSync(file)
 const saved=db.prepare('SELECT value FROM settings WHERE key=?').get('library_sort').value
 assert.equal(saved,'filename DESC');scan()
 assert.deepEqual(db.prepare(`SELECT id FROM tracks ORDER BY ${safeSort(saved)}`).all().map(t=>t.id),['c','b','a'])
 for(const {field}of LIBRARY_SORT_OPTIONS)for(const direction of ['ASC','DESC'])assert.deepEqual(db.prepare(`SELECT id FROM tracks ORDER BY ${safeSort(`${field} ${direction}`)}`).all().map(track=>track.id),expected[field][direction])
 assert.deepEqual(db.prepare(`SELECT id FROM tracks ORDER BY ${safeSort('album ASC')}`).all().map(t=>t.id),['a','b','c']);db.close()
})
