import React, { useRef, useState } from 'react'

const clamp = (value, max) => Math.max(0, Math.min(max, value))
const time = value => `${Math.floor(value / 60)}:${Math.floor(value % 60).toString().padStart(2, '0')}`

// Keep the painted rail thin; the full 28px height accepts pointer input.
export default function PlaybackSeek({ progress, duration, onSeek, disabled = false, label = 'Position', light = false, children }) {
  const drag = useRef(null)
  const [preview, setPreview] = useState(null)
  const length = Number.isFinite(duration) && duration > 0 ? duration : 0
  const enabled = !disabled && length > 0
  const position = clamp(preview ?? (Number.isFinite(progress) ? progress : 0), length)
  const seek = value => {
    const next = clamp(value, length)
    setPreview(next)
    onSeek(next)
  }
  const move = event => {
    const state = drag.current
    if (!state || state.id !== event.pointerId) return
    // Re-anchor when Shift changes, preventing a jump between coarse/fine modes.
    if (state.fine !== event.shiftKey) {
      state.x = event.clientX; state.start = state.value; state.fine = event.shiftKey; state.relative = true
    }
    const value = state.fine || state.relative
      ? state.start + (event.clientX - state.x) * length / state.width / (state.fine ? 10 : 1)
      : (event.clientX - state.left) * length / state.width
    state.value = clamp(value, length)
    seek(state.value)
  }
  const end = event => {
    if (drag.current?.id !== event.pointerId) return
    drag.current = null
    setPreview(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  return (
    <div role="slider" aria-label={label} aria-disabled={!enabled} aria-orientation="horizontal"
      aria-valuemin={0} aria-valuemax={length} aria-valuenow={position}
      aria-valuetext={`${time(position)} / ${time(length)}`} tabIndex={enabled ? 0 : -1}
      title="Click or drag to seek. Shift-drag for fine control. Arrow keys: 1 second; Shift: 0.1 second."
      className="group/seek relative flex h-7 min-w-0 flex-1 items-center rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      style={{ touchAction: 'none', cursor: enabled ? 'pointer' : 'default' }}
      onPointerDown={event => {
        if (!enabled || event.button !== 0 || drag.current) return
        event.preventDefault()
        event.currentTarget.focus()
        const rect = event.currentTarget.getBoundingClientRect()
        if (!rect.width) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { id: event.pointerId, left: rect.left, width: rect.width, x: event.clientX, start: position, value: position, fine: event.shiftKey }
        move(event)
      }}
      onPointerMove={move} onPointerUp={event => { if (drag.current?.id === event.pointerId) move(event); end(event) }}
      onPointerCancel={end} onLostPointerCapture={end}
      onKeyDown={event => {
        if (!enabled || event.metaKey || event.ctrlKey || event.altKey) return
        const step = event.shiftKey ? 0.1 : 1
        const targets = { ArrowLeft: position - step, ArrowDown: position - step, ArrowRight: position + step, ArrowUp: position + step, PageDown: position - 10, PageUp: position + 10, Home: 0, End: length }
        if (!(event.key in targets)) return
        event.preventDefault(); event.stopPropagation()
        onSeek(clamp(targets[event.key], length))
      }}>
      <div className={`pointer-events-none relative w-full rounded-full ${light ? 'h-3.5' : 'h-1'} ${light ? 'bg-white/20' : 'bg-elevated'}`}>
        <div className={`absolute inset-y-0 left-0 rounded-full ${light ? 'bg-white/90' : 'bg-accent'}`} style={{ width: `${length ? position / length * 100 : 0}%` }}>
          <div className="absolute right-0 top-1/2 h-3 w-3 translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow opacity-0 group-hover/seek:opacity-100 group-focus-visible/seek:opacity-100 transition-opacity" />
        </div>
        {children}
      </div>
    </div>
  )
}
