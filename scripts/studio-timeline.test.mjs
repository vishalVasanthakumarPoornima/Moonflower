import {test} from 'node:test'
import assert from 'node:assert/strict'
import {prepareStudioTimeline, studioFrame, wordFill} from '../src/lyrics/studioTimeline.mjs'

test('Studio reuses the supplied line and word boundaries across forward and backward seeks', () => {
  const words = [{ word: 'Two', time: 2, end: 2.5, space: true }, { word: 'moons', time: 2.5, end: 3 }]
  const timeline = prepareStudioTimeline({type: 'synced', lines: [
    {text: 'After sunrise', time: 6},
    {text: 'Two moons', time: 2, end: 3, words},
    {text: '', gap: true, time: 3.5},
    {text: 'By starlight', time: 4},
  ]})
  assert.equal(studioFrame(timeline, 0.5).kind, 'gap')
  assert.equal(studioFrame(timeline, 2.25).kind, 'word')
  assert.equal(wordFill(words[0], 2.25), .5)
  assert.equal(wordFill(words[1], 2.25), 0)
  assert.equal(studioFrame(timeline, 3).kind, 'gap')
  assert.equal(studioFrame(timeline, 3.8).kind, 'gap')
  assert.equal(studioFrame(timeline, 4.9).line.text, 'By starlight')
  assert.equal(studioFrame(timeline, 6).line.text, 'After sunrise')
  assert.equal(studioFrame(timeline, 2.2).line.text, 'Two moons')
})

test('Studio displays untimed lyrics and malformed word timing without fabricated cues', () => {
  const input = [{text: 'Unspoken', timing: 4}, null, {text: 'Waiting', time: 7}]
  assert.equal(studioFrame(prepareStudioTimeline({type: 'plain', lines: input}), 8).kind, 'plain')
  assert.equal(studioFrame(prepareStudioTimeline({instrumental: true}), 0).kind, 'instrumental')
  assert.equal(studioFrame(prepareStudioTimeline(null), 0).kind, 'unavailable')
  const invalid = [{text: 'One line', time: 0, words: [{word: 'One', time: 0}]}]
  assert.equal(studioFrame(prepareStudioTimeline({type: 'synced', lines: invalid}), 0.01).kind, 'line')
})
