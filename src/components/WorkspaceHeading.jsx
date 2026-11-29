import React from 'react'
import {NavLink} from 'react-router-dom'
export default function WorkspaceHeading({eyebrow,title,description,children}){return <header className="workspace-heading"><div><p className="workspace-kicker">{eyebrow}</p><h1>{title}</h1>{description&&<p className="workspace-description">{description}</p>}</div><div className="workspace-heading-tools">{children}</div></header>}
export function CollectionSwitch(){return <nav className="collection-switch" aria-label="Collection views">{[['/library','Songs'],['/albums','Albums'],['/artists','Artists']].map(([to,label])=><NavLink key={to} to={to} className={({isActive})=>isActive?'active':''}>{label}</NavLink>)}</nav>}
