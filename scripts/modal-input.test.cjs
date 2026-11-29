const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
// Exercise the component's effect with controllable ref attachment/animation
// timing. Rendering/visual layout is covered by the actual packaged journey.
function harness(){
 const file=fs.readFileSync(path.join(__dirname,'../src/components/Modal.jsx'),'utf8')
 const prefix=file.slice(0,file.indexOf('  return createPortal(')).replace(/^import .*$/gm,'').replace('export default function Modal','function Modal')
 const listeners=[],root={inert:false};let refs,cleanup
 const document={activeElement:null,getElementById:()=>root,querySelectorAll:()=>[{exiting:true}],addEventListener:(_,fn)=>listeners.push(fn),removeEventListener:(_,fn)=>listeners.splice(listeners.indexOf(fn),1)}
 const module={exports:{}}
 vm.runInNewContext(prefix+'return null\n}\nmodule.exports=Modal',{module,document,useRef:()=>refs.shift(),useEffect:fn=>{cleanup=fn()}})
 return {
  root,
  open(onClose){const ref={current:null};refs=[ref,{current:onClose}];module.exports({open:true,onClose});return {attach(){const attributes={role:'dialog','aria-modal':'true'};ref.current={attributes,setAttribute:(key,value)=>{attributes[key]=value},removeAttribute:key=>{delete attributes[key]},querySelectorAll:()=>[],focus(){},contains:()=>true};return ref.current},close:cleanup}},
  escape(){const event={key:'Escape',preventDefault(){},stopImmediatePropagation(){this.stopped=true}};for(const fn of [...listeners]){fn(event);if(event.stopped)break}}
 }
}
test('Escape uses the attached ref even when it was absent at effect setup and an exiting dialog remains in DOM',()=>{
 const h=harness();let closed=0;const modal=h.open(()=>closed++)
 const node=modal.attach();h.escape();assert.equal(closed,1);modal.close();assert.equal(h.root.inert,false);assert.equal(node.attributes['aria-hidden'],'true');assert.equal(node.attributes['aria-modal'],undefined);assert.equal(node.attributes.role,undefined)
})
test('Only the top open modal handles Escape and background inert state survives nested closure',()=>{
 const h=harness();let parent=0,child=0
 const a=h.open(()=>parent++);a.attach();const b=h.open(()=>child++);b.attach()
 h.escape();assert.equal(child,1);assert.equal(parent,0);b.close();assert.equal(h.root.inert,true)
 h.escape();assert.equal(parent,1);a.close();assert.equal(h.root.inert,false)
})
