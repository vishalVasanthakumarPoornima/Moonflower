// Replays the actual registered callbacks; explicitly NOT a physical HID test.
module.exports = async ({ main, mediaKeys }) => {
  const registered = Object.values(mediaKeys.status().registrations).length === 3 && Object.values(mediaKeys.status().registrations).every(Boolean)
  // Even without macOS permission, exercise the application's actual callback
  // path. The evidence must explicitly distinguish this from native delivery.
  const replay = key => registered ? mediaKeys.replay(key) : mediaKeys.replayUnregisteredForTest(key)
  const js = code => main.webContents.executeJavaScript(`import('/src/store/player.js').then(async ({usePlayerStore:store}) => { ${code} })`, true)
  const wait = async (code, label) => {
    for (let i = 0; i < 200; i++) { if (await js(code)) return; await new Promise(r => setTimeout(r, 25)) }
    throw Error(`Media key replay: ${label}`)
  }
  const results = []
  for (const mode of ['off', 'crossfade']) {
    await js(`const rows = await window.electron.getTracks({limit:100}); const tracks = (Array.isArray(rows)?rows:rows.items).filter(t => /Tone [AB]\.wav$/.test(t.file_path)); store.getState().setVolume(0); store.getState().setCrossfadeOptions({mode:${JSON.stringify(mode)},beforeEnd:3,fadeIn:0.2,fadeOut:0.4,gapless:false}); store.getState().playQueue([tracks[0],tracks[1],tracks[0]],0,{type:'library-folder'});`)
    const playing = `const s=store.getState(); const el=(s.activeAudioElement==='primary'?s.audioRef:s.cfAudioRef).current; return !el.paused && el.currentTime>0.05 && el.dataset.lokalTrackId===s.currentTrack.id`
    await wait(playing, 'initial playback')
    replay('MediaPlayPause')
    await wait('return !store.getState().isPlaying', 'pause')
    replay('MediaPlayPause')
    await wait(playing, 'resume')
    await js('for(const pos of [1,4,7,9]) store.getState().setProgressWithAudioUpdate(pos)')
    replay('MediaNextTrack')
    await wait('return store.getState().queueIndex===1 && store.getState().progress<2', 'next clears seek timeline')
    await wait(playing, 'next plays')
    replay('MediaPreviousTrack')
    await wait('return store.getState().queueIndex===0', 'previous selects predecessor')
    await wait(playing, 'previous plays')
    await js(`const s=store.getState(); if([s.audioRef.current,s.cfAudioRef.current].filter(e=>!e.paused&&e.getAttribute('src')).length!==1) throw Error('Overlapping decks')`)
    results.push({ mode, pauseResume: true, rapidSeekNextPrevious: true, singleDeck: true, nativeRegistrationPassed: registered, input: 'application callback replay, not physical HID' })
  }
  await js('store.getState().setIsPlaying(false)')
  return results
}
