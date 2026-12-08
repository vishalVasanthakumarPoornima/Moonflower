import assert from 'node:assert/strict'
import {test} from 'node:test'
import {normalize, sample} from '../electron/ambient/model.mjs'

test('Ambient lighting is off by default and accepts only bounded display and renderer settings', () => {
  assert.equal(normalize().enabled, false)
  const result = normalize({display: '-401', palette: 'fixed', color: 'url(https://example.com)', intensity: 8,
    sensitivity: -5, thickness: 0, fps: 600, speed: Infinity, batterySaver: false})
  assert.deepEqual(result, {enabled: false, lyrics: false, effect: 'drift', display: '-401', palette: 'fixed', color: '#b09aff',
    intensity: 1, sensitivity: .25, thickness: .1, fps: 30, speed: .6, batterySaver: false})
})

test('Overlay samples carry no paths, artwork URLs or uncontrolled values', () => {
  assert.deepEqual(sample({playing: true, colors: ['file:///music/cover.jpg', '#abcabc'], bass: 10,
    mid: -3, high: NaN, beat: .25, file: 'anything'}), {
    bass: 1, mid: 0, high: 0, beat: .25, playing: true, colors: null, reduced: false, lighting: true, lyric: '',
  })
})

test('Floating lyrics can remain enabled independently of lighting and are bounded', () => {
  const options = normalize({lyrics:true, enabled:false, effect:'tide'})
  assert.equal(options.lyrics,true)
  assert.equal(options.enabled,false)
  assert.equal(options.effect,'tide')
  assert.equal(sample({lyric:'x'.repeat(500),lighting:false}).lyric.length,240)
  assert.equal(sample({lighting:false}).lighting,false)
})
