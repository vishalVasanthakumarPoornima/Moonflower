'use strict'

function registerShutdown(app, start, report) {
  let phase = 'ready'
  app.on('before-quit', event => {
    if (phase === 'finished') return
    if (phase === 'draining') { event.preventDefault(); return }
    phase = 'draining'
    const pending = []
    for (const cleanup of start()) {
      try {
        const work = cleanup()
        if (work?.then) pending.push(Promise.resolve(work).catch(report))
      } catch (error) { report(error) }
    }
    if (!pending.length) { phase = 'finished'; return }
    event.preventDefault()
    Promise.allSettled(pending).then(() => setImmediate(() => {
      phase = 'finished'
      app.quit()
    }))
  })
}

module.exports = {registerShutdown}
