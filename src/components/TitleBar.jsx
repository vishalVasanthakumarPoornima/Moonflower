import { useTranslation } from '../i18n'
import React from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Minus, Settings, Square, X } from 'lucide-react'
import { api } from '../api'
import { moonflowerRepository } from '../moonflowerLinks'
import HeaderSearch from './HeaderSearch'
import { DownloadManagerPanel, DownloadsButton } from './DownloadManager'

/**
 * The window header: on the left the app name (the draggable part in the
 * desktop app) with Settings and Downloads right after it, close to the
 * sidebar and search (Settings nearer the edge: the downloads panel opens
 * inwards, to the right, so Settings stays in reach); the Home button and
 * search in the middle; GitHub and the window controls on the right. In the browser it's
 * the same bar without the window controls.
 */
export default function TitleBar() {
  const { t } = useTranslation()
  const desktop = api.isElectron
  const nav = useNavigate()
  const onSettings = useLocation().pathname === '/settings'
  return (
    <div
      className={`${desktop ? 'titlebar' : ''} ${window.electron?.platform==='darwin'?'moon-mac-title':''} moon-window-header relative z-40 h-[42px] grid items-center gap-3 px-3 border-b border-border flex-shrink-0`}
      style={{ gridTemplateColumns: 'minmax(max-content, 1fr) minmax(0, 520px) minmax(0, 1fr)', backgroundColor: 'rgb(var(--surface-rgb) / 0.85)', backdropFilter: 'blur(12px)' }}
    >
      <div className="flex min-w-0 items-center gap-1">
        {/* A narrow window keeps the buttons, not the name. */}
        <span className="mr-2 hidden min-w-0 truncate font-display text-xs text-muted tracking-widest uppercase sm:inline">{t("Listening studio")}</span>
        <button
          type="button"
          data-tour="settings"
          onClick={() => nav('/settings')}
          title={t("Settings")}
          aria-label={t("Settings")}
          aria-current={onSettings ? 'page' : undefined}
          className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full transition-colors ${onSettings ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-elevated hover:text-text'}`}
        >
          <Settings size={15} />
        </button>
        <DownloadsButton />
        <DownloadManagerPanel />
      </div>

      <HeaderSearch />

      <div className="flex items-center gap-1 justify-end">
        <button
          type="button"
          onClick={() => api.openExternal(moonflowerRepository)}
          title="Moonflower on GitHub"
          aria-label="Moonflower on GitHub"
          className="w-7 h-7 flex-shrink-0 rounded flex items-center justify-center text-muted hover:text-text hover:bg-elevated transition-colors"
        >
          <svg width="16" height="16" fill="currentColor" aria-hidden="true" viewBox="0 0 16 16"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>
        </button>
        {desktop && window.electron?.platform!=='darwin' && (
          <>
            <button
              onClick={() => window.electron?.minimize()}
              className="w-7 h-7 rounded flex items-center justify-center text-muted hover:text-text hover:bg-elevated transition-colors"
            >
              <Minus size={12} />
            </button>
            <button
              onClick={() => window.electron?.maximize()}
              className="w-7 h-7 rounded flex items-center justify-center text-muted hover:text-text hover:bg-elevated transition-colors"
            >
              <Square size={11} />
            </button>
            <button
              onClick={() => window.electron?.close()}
              className="w-7 h-7 rounded flex items-center justify-center text-muted hover:bg-red/30 hover:text-red transition-colors"
            >
              <X size={12} />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
