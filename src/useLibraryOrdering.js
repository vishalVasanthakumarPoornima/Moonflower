import { useEffect, useRef, useState } from 'react'
import { api, peekSettings } from './api'
import { readViewState } from './statePersistence.mjs'
import { normalizeLibrarySort, DEFAULT_LIBRARY_SORT, DEFAULT_FOLDER_SORT } from './librarySorting.mjs'
const persist=async values=>{const result=await api.saveSettings(values);if(result?.error)throw Error(result.error)}
export function useLibraryOrdering() {
  const [sorts,setSorts] = useState(() => ({library:normalizeLibrarySort(peekSettings()?.library_sort),folder:normalizeLibrarySort(peekSettings()?.library_folder_sort,DEFAULT_FOLDER_SORT)}))
  const [ready,setReady] = useState(false),[error,setError] = useState('')
  const writes = useRef(Promise.resolve())
  useEffect(() => {
    let live=true
    api.getSettings().then(async settings => {
      const library=normalizeLibrarySort(settings.library_sort || readViewState('library:sort'),DEFAULT_LIBRARY_SORT)
      const folder=normalizeLibrarySort(settings.library_folder_sort,DEFAULT_FOLDER_SORT)
      if (!live) return
      setSorts({library,folder})
      // Migrate once to normal application settings, independent of the optional
      // "remember views" switch. Subsequent scans never touch these keys.
      if (!settings.library_sort || !settings.library_folder_sort) await persist({library_sort:library,library_folder_sort:folder})
    }).catch(() => {if(live)setError('Could not load library ordering. Try reopening the library.')}).finally(()=>{if(live)setReady(true)})
    return()=>{live=false}
  },[])
  const change = (context,value) => {
    if(!ready)return
    const next=normalizeLibrarySort(value,context==='folder'?DEFAULT_FOLDER_SORT:DEFAULT_LIBRARY_SORT)
    setSorts(previous=>({...previous,[context]:next}));setError('')
    writes.current=writes.current.catch(()=>{}).then(()=>persist({[context==='folder'?'library_folder_sort':'library_sort']:next})).catch(()=>setError('Could not save library ordering. Select it again to retry.'))
  }
  return {sorts,ready,error,change}
}
