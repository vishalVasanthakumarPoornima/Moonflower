import React from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { LIBRARY_SORT_OPTIONS } from '../librarySorting.mjs'
export default function LibrarySortControl({value,onChange,disabled=false,folder=false}) {
  const [field,direction]=value.split(' ')
  return <div className="library-sort-control">
    <label><span>{folder?'Folder tracks':'Sort by'}</span><select aria-label={folder?'Sort folder tracks':'Sort library'} value={field} disabled={disabled}
      onChange={event=>{const option=LIBRARY_SORT_OPTIONS.find(item=>item.field===event.target.value);onChange(`${option.field} ${option.defaultDirection}`)}}>
      {LIBRARY_SORT_OPTIONS.map(option=><option key={option.field} value={option.field}>{option.label}</option>)}
    </select></label>
    <button type="button" disabled={disabled} aria-label={direction==='ASC'?'Sort descending':'Sort ascending'} title={direction==='ASC'?'Ascending — click to reverse':'Descending — click to reverse'}
      onClick={()=>onChange(`${field} ${direction==='ASC'?'DESC':'ASC'}`)}>{direction==='ASC'?<ArrowUp size={16}/>:<ArrowDown size={16}/>}</button>
  </div>
}
