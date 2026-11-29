import {create} from 'zustand'
const read=()=>{try{return JSON.parse(localStorage.getItem('moonflower-open-transfers')||'[]').slice(0,20).map(t=>t.state==='working'?{...t,state:'interrupted'}:t)}catch{return []}}
const save=items=>{try{localStorage.setItem('moonflower-open-transfers',JSON.stringify(items))}catch{}}
export const useOpenTransfers=create((set,get)=>({items:read(),start:title=>{const id=crypto.randomUUID();const items=[{id,title,state:'working'},...get().items].slice(0,20);save(items);set({items});return id},finish:(id,error)=>{const items=get().items.map(t=>t.id===id?{...t,state:error?'failed':'complete'}:t);save(items);set({items})}}))
