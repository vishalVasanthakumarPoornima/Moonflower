// One request/timer per integration. Retry delays cap at five minutes;
// a successful request or an explicit stop resets the backoff.
function createIntegrationRetry(attempt, { initial = 2000, maximum = 300000 } = {}) {
  let timer, pending, requested = false
  let generation = 0
  let delay = initial

  function run() {
    clearTimeout(timer)
    timer = undefined
    if (pending) {
      requested = true
      return pending
    }
    const current = generation
    pending = Promise.resolve().then(attempt).then(retry => {
      if (current !== generation || requested) return
      if (!retry) { delay = initial; return }
      timer = setTimeout(run, delay)
      timer.unref?.()
      delay = Math.min(maximum, delay * 2)
    }).finally(() => {
      pending = undefined
      if (requested) {
        requested = false
        return run()
      }
    })
    return pending
  }

  function stop() {
    generation++
    requested = false
    clearTimeout(timer)
    timer = undefined
    delay = initial
  }

  return { run, stop, start: () => { if (!timer && !pending) return run() } }
}

module.exports = { createIntegrationRetry }
