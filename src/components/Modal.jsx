import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'

/**
 * @param onEntered  called once the opening animation has finished, so heavy
 *                   content (long lists with artwork) can mount after it
 *                   instead of stuttering it.
 */
let openModalCount=0,rootWasInert=false
const activeModals=[]
export default function Modal({ open, onClose, title, children, width = 'max-w-md', onEntered }) {
  const dialogRef=useRef(null),closeRef=useRef(onClose);closeRef.current=onClose
  useEffect(()=>{
    if(!open)return
    const previous=document.activeElement,root=document.getElementById('root')
    if(openModalCount++===0){rootWasInert=!!root?.inert;if(root)root.inert=true}
    const entry={ref:dialogRef};activeModals.push(entry)
    dialogRef.current?.removeAttribute?.('aria-hidden')
    dialogRef.current?.setAttribute?.('role','dialog')
    dialogRef.current?.setAttribute?.('aria-modal','true')
    const focusables=()=>[...(dialogRef.current?.querySelectorAll('button,input,textarea,select,a[href],[tabindex="0"]')||[])].filter(n=>!n.disabled&&n.getClientRects().length)
    ;(focusables()[0]||dialogRef.current)?.focus()
    const handler=e=>{
      // AnimatePresence can retain a closing dialog in the DOM. Only an open
      // modal owns input, and its ref may attach after the opening effect.
      if(activeModals.at(-1)!==entry)return
      const dialog=dialogRef.current;if(!dialog)return
      if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeRef.current?.()}
      if(e.key==='Tab'){const items=focusables(),first=items[0]||dialog,last=items.at(-1)||dialog;if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){e.preventDefault();first?.focus()}}
    }
    document.addEventListener('keydown',handler,true)
    return()=>{const node=dialogRef.current;node?.setAttribute?.('aria-hidden','true');node?.removeAttribute?.('aria-modal');node?.removeAttribute?.('role');activeModals.splice(activeModals.indexOf(entry),1);document.removeEventListener('keydown',handler,true);if(--openModalCount===0&&root)root.inert=rootWasInert;if(previous?.isConnected&&!previous.closest('[inert]'))previous.focus()}
  },[open])

  // Rendered at the end of <body>, so no page wrapper (a transform, a
  // filter) can move or clip it: it always covers the screen.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4"
        >
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onAnimationComplete={(target) => { if (target?.opacity === 1) onEntered?.() }}
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            className={`relative z-10 flex max-h-[calc(100vh-1.5rem)] w-full flex-col ${width} bg-elevated border border-border rounded-2xl shadow-2xl overflow-hidden sm:max-h-[calc(100vh-2rem)]`}
            onClick={(e) => e.stopPropagation()}
          >
            {title && (
              <div className="flex items-center justify-between px-5 pt-4 pb-0 sm:px-6 sm:pt-5">
                <h2 className="font-display text-sm uppercase tracking-widest text-white">{title}</h2>
                {onClose && (
                  <button aria-label="Close dialog" onClick={onClose} className="w-7 h-7 flex items-center justify-center rounded-lg text-muted hover:text-white hover:bg-card transition-colors">
                    <X size={14} />
                  </button>
                )}
              </div>
            )}
            <div className="min-h-0 overflow-y-auto p-5 sm:p-6">
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
