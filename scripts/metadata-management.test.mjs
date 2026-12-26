import test from 'node:test'
import assert from 'node:assert/strict'
import {checkMetadata,planChanges,templates} from '../src/metadata.mjs'
import {columnOrdering} from '../src/librarySorting.mjs'
import {sortPlaylistTracks} from '../src/playlistSorting.js'
import {resizeTemplate,trackColumnLayout,trackColumnDefaults} from '../src/trackColumns.js'
const rows=Array.from({length:5000},(_,i)=>({
  id:i,file:'/music/'+Math.floor(i/10)+'/'+i+'.flac',library:{title:'Library '+i},hash:{audio_hash:String(i>>1)},art:true,issues:[],
  tags:{title:'Title '+i,artist:'Artist',album:'Album',album_artist:'Artist',track_num:String(i%10+1),disc_num:'1'}
}))
test('read-only check, duplicate audio and disc-aware track numbers, explicit repair',()=>{
  const items=structuredClone(rows)
  items[0].tags.title=''
  items[0].tags.album=' Album '
  items[1].tags.track_num='1'
  items[2].tags.disc_num='2'
  items[2].tags.track_num='1'
  const checked=checkMetadata(items)
  assert.equal(checked[0].suggestions.title,'Library 0')
  assert.equal(checked[0].suggestions.album,'Album')
  assert.ok(checked[0].issues.some(s=>s.includes('Repeated track')))
  assert.ok(!checked[2].issues.some(s=>s.includes('Repeated track')))
  assert.equal(checked[13].issues.length,1)
  assert.match(checked[13].issues[0],/duplicate audio/)
  const changes=planChanges(checked,{sequence:'',individual:{0:{album:'Album'}}})
  assert.equal(changes.filter(r=>r.changed).length,1)
  assert.deepEqual(changes[0].edits,{album:'Album'})
  assert.equal(items[0].tags.title,'')
})
test('bulk changes keep individual values unless selected, template is opt-in',()=>{
  const defaults=planChanges(rows,{sequence:'',shared:{genres:'Soul'}})
  assert.deepEqual(defaults[5].edits,{genres:'Soul'})
  assert.equal(defaults[5].stem,undefined)
  const list=planChanges([...rows].reverse(),{sequence:'3',pattern:templates[3]})
  assert.equal(list[0].nextName,'03 - Artist - Title 4999.flac')
  assert.equal(list.at(-1).edits.track_num,'5002')
})
test('column mapping, both directions, responsive widths and 5000-row sorting',()=>{
  const tracks=rows.map((r,i)=>({...r.tags,bitrate:i+1}))
  for (const column of ['title','artist','album','bitrate']) {
    let value
    const order=columnOrdering(column+' ASC',v=>{value=v})
    assert.equal(order.sort.column,column)
    order.onSortChange({column,direction:'desc'})
    assert.equal(value,column+' DESC')
    const sorted=sortPlaylistTracks(tracks,{column,direction:'desc'})
    assert.equal(sorted[0],['title','bitrate'].includes(column)?tracks.at(-1):tracks[0])
  }
  for(const width of [22,35,48,64,90]){
    const layout=trackColumnLayout(width,trackColumnDefaults(true,true))
    const grid=resizeTemplate(layout,{title:4,album:2,artist:0})
    assert.equal(grid.template.split(' ').length,layout.template.split(' ').length)
    assert.ok(!/NaN|undefined/.test(grid.template))
  }
})
