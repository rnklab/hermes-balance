// Smoke-test the self-contained demo using a tiny DOM adapter.
import fs from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
import './preview.mjs'

const html=fs.readFileSync('demo.html','utf8')
assert.ok(html.includes(fs.readFileSync('LICENSE','utf8').trim()))
assert.ok(html.includes("default-src 'none'"))
const source=html.match(/<script>([\s\S]+)<\/script>/)[1]
const steps=[...html.matchAll(/<button data-step="(\w+)"/g)].map(m=>m[1])
assert.equal(steps.length,12)
const missing=[]
const pngs=Object.fromEntries([...html.matchAll(/"([^"]+\.png)":"data:image\/png;base64,([A-Za-z0-9+/=]+)"/g)].map(([,name,encoded])=>[name,Buffer.from(encoded,'base64')]))
function checkFrames(prefix,count,width,height){
 for(let i=0;i<count;i++){
  const name=prefix+i+'.png', data=pngs[name]
  assert.ok(data,name)
  assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],[width,height],name)
 }
}
checkFrames('eyes',3,136,70)
checkFrames('lip',20,44,28)
checkFrames('ring/beat_',7,100,32)
for(const [name,w,h] of [
 ['beacon',74,56],['head',240,182],['chest',100,98],['left',54,66],['right',54,66],
 ['chat',64,64],['gear',64,64],['sky',356,356],['icon',248,248]
]){
 const data=pngs[name+'.png']
 assert.ok(data,name)
 assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],[w,h],name)
}
assert.equal(Object.keys(pngs).length,39)
const element=()=>({
  style:{},parentNode:{clientWidth:380},
  append(){},remove(){},addEventListener(){},replaceChildren(){},setAttribute(){},
  set src(value){if(!value?.startsWith('data:image/png;base64,'))missing.push('sprite')},
  getContext(){return {measureText:t=>({width:t.length*11})}}
})
const nav=element(),scene=element()
const controls=steps.map(step=>({...element(),dataset:{step}}))
const noop=()=>{}
const env={
  document:{createElement:element,querySelector:s=>s==='nav'?nav:scene,querySelectorAll:()=>controls},
  ResizeObserver:class {observe(){}},
  setInterval:noop,clearInterval:noop,setTimeout:noop,clearTimeout:noop,
}
runInNewContext(source,env,{timeout:3000})
for(const button of controls) nav.onclick({target:button})
const read=expr=>runInNewContext(expr,env)
assert.equal(read('mode'), 'volume')
assert.equal(read('panel!==null && !panel.chat'), true)
assert.equal(read("demo('choose'); stage"), 'choose')
assert.equal(read("dialog.act('request'); kind+' '+stage"), 'wrist rec')
assert.equal(read("dialog.act('request'); kind+' '+stage"), 'wrist send')
assert.equal(read("demo('choose');dialog.act('live');kind+' '+stage"), 'live direct')
assert.equal(read("demo('phoneme');stage+' '+mode"), 'play phoneme')
const sample=read('cues.track')
assert.equal(read("demo('volume');stage+' '+mode"), 'play volume')
assert.equal(read('cues.track'),sample)
assert.equal(read('sampleTrack.length*40'),read('sampleCues.duration'))
assert.ok(read("Array.from(sampleTrack,(_,i)=>mouthAt(40*i,'phoneme',sampleCues)!==mouthAt(40*i,'volume',sampleCues)).filter(Boolean).length") > 20)
assert.equal(read("demo('story');kind+' '+stage"),'pedido rec')
assert.deepEqual(missing,[])
console.log('OK demo initialized and all twelve controls ran with simulated DOM')
