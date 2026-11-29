import EclipseEntry from './EclipseEntry'
import React from 'react'
import {useEffect} from 'react'
import {useNavigate,NavLink} from 'react-router-dom'
import {Home,Library,Disc3,ListMusic,Download,Settings,Search} from 'lucide-react'
export default function OrbitNav(){const navigate=useNavigate();useEffect(()=>{const open=()=>navigate('/open-music');window.addEventListener('moonflower:open-music',open);return()=>window.removeEventListener('moonflower:open-music',open)},[navigate]);return <nav className="orbit-nav" aria-label="Moonflower workspaces"><img className="orbit-mark" src="moonflower.png" alt=""/>{[['/','Tonight',Home],['/library','Library',Library],['/albums','Records',Disc3],['/artists','Artists',ListMusic],['/open-music','Open Music',Download],['/search','Search',Search],['/settings','Settings',Settings]].map(([to,label,Icon])=><NavLink key={to} onClick={()=>window.electron?.hapticsSelection?.()} data-tour={to==='/library'?'library':undefined} to={to} end={to==='/'} className={({isActive})=>isActive?'selected':''}><Icon size={16}/><span>{label}</span></NavLink>)}<EclipseEntry/></nav>}
