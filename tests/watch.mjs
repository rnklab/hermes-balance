import fs from 'node:fs'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const read=f=>fs.readFileSync('zepp-app/'+f,'utf8')
const app=JSON.parse(read('app.example.json'))
assert.equal(app.app.appId,0)
assert.ok(app.permissions.includes('device:os.mic'))
assert.ok(app.targets.balance.module['app-side'])
const src=f=>read(f).replace(/^import .*$/mg,'').replaceAll('export ','')
const {choreography}=runInNewContext(src('page/scene.js')+';({choreography})')
const rig=choreography()
rig.pose(100,'speak',.5)
for(let tm=140;tm<=380;tm+=40)assert(rig.pose(tm,'listen',0).r<.28)
rig.pose(400,'speak',.5)
for(let tm=440;tm<=680;tm+=40)assert(rig.pose(tm,'listen',0).r<.28)
for(let tm=720;tm<=1950;tm+=40)rig.pose(tm,'listen',0)
assert(rig.pose(1980,'listen',0).r>.5)
const log=[],widgets=new Set(),prefs=new Map(),globals={},timers=new Map()
let now=100000,n=1,hz,page,side,player,mic,volume=0,playCount=0,permit=2,failFile=false
let quiet=false,holdTurn=false,readyHold=null, slowReady=false,failLive='',directCount=0,network=true,probing=false,awaitResult=false,topRid=null,delay=null
let frozenProbe=false,bytes=[],delayed=null,holdWrist=false
const file=Buffer.from(Array.from({length:12166},(_,i)=>(i*31+7)%256))
const testTrack=String.fromCharCode(256,256+7*8+3,256+2*8+7,256+8*8+4,256+3*8+6).repeat(9)
const mocksend=(f,params)=>({on:(kind,cb)=>{
 const done=()=>{globals.receive(params.rid,f);cb({data:{readyState:'transferred'}})}
 if(failFile)delay=done
 else done()
}})
const env={
 console,Date:{now:()=>now},setTimeout:(fn,d)=>{const id=n++;timers.set(id,{fn,at:now+d});return id},
 clearTimeout:i=>timers.delete(i),setInterval:(fn,ms)=>{hz={fn,ms};return 1},clearInterval:()=>{hz=null},
 LocalStorage:class{getItem(k,d){return prefs.get(k)??d}setItem(k,v){prefs.set(k,v)}},
 widget:{IMG:1,BUTTON:2,TEXT:3,IMG_ANIM:4,FILL_RECT:5,SCROLL_LIST:6,CIRCLE:7},prop:{TEXT:1,MORE:2},align:{},text_style:{WRAP:1},event:{CLICK_DOWN:1,CLICK_UP:2,MOVE_OUT:3},anim_status:{START:1},
 createWidget(type,p){const w={...p,type,events:{},addEventListener:(k,cb)=>w.events[k]=cb,setProperty:(k,v)=>{if(type===2&&k===2&&'text' in v)return; if(k===1)w.text=v;else Object.assign(w,v)}};widgets.add(w);return w},
 getTextLayout:t=>({width:t.length*13}),deleteWidget:w=>assert(widgets.delete(w)),
 getApp:()=>({_options:{globalData:globals}}),Page:p=>page=p,BasePage:p=>p,
 queryPermission:()=>[permit],requestPermission:()=>1,setPageBrightTime(){},resetPageBrightTime(){},
 id:{PLAYER:1,RECORDER:2},codec:{OPUS:3},create(k){
  const handlers={}
  if(k===2){
   assert(!mic)
   mic={event:{START:1},addEventListener:(k,v)=>handlers[k]=v,setFormat:(k,p)=>assert.equal(k,3),
     start(){assert(!volume);assert(!this.on);this.on=true;this.t=now;this.calls++;handlers[1](true)},stop(){this.on=false},calls:0}
   return mic
  }
  assert(!player)
  player={event:{PREPARE:1,PLAY:2,COMPLETE:3,PAUSE:4},addEventListener:(k,v)=>handlers[k]=v,source:{FILE:1},
   setSource:(k,p)=>assert.match(p.file,/elo[01]\.mp3$/),prepare:()=>handlers[1](true),
   start(){assert(!mic.on);volume=1;playCount++;handlers[2](true)},stop(){volume=0},release(){},complete(){handlers[3]()}}
  return player
 },
 O_RDONLY:0,openSync:()=>1,closeSync(){},rmSync(){},statSync:()=>({size:mic.on?(frozenProbe?24:probing?Math.min(file.length,Math.floor((now-mic.t)*2)):0):file.length}),
 readSync({buffer,options}){new Uint8Array(buffer).set(file.subarray(options.position,options.position+buffer.byteLength));return buffer.byteLength},
 BaseSideService:o=>o,AppSideService:o=>side=o,ENDPOINT:'http://mock',PAIR:'test',SERVER_KEY:'mock-server',
 async fetch({url,body,headers}){
  if(url.startsWith('http://127.0.0.1:18474')){
   assert.equal(headers.Authorization,'Bearer test')
   const act=url.split('/')[3]
   log.push('stream '+act)
   if(!network)throw Error('offline')
   if(act==='ready'&&slowReady)await new Promise(ok=>readyHold=ok)
   if(act==='ready')return {status:200,body:{ok:true,ticket:'proof'}}
   if(act==='startphone'){assert.equal(JSON.parse(body).ticket,'proof');directCount=0;quiet=false}
   if(failLive&&act==='poll')return {status:200,body:{ok:false,error:failLive}}
   if(holdTurn&&act==='stop')return {status:200,body:{ok:true,turn:2,heard:'Somando três?',answer:'Cinquenta e cinco.'}}
   if(quiet&&act==='poll')return {status:200,body:{ok:true,turn:1,state:'listen',level:0,revision:500,heard:'Dois mais três?',answer:'Cinco.'}}
   directCount++
   return {status:200,body:{ok:true,state:directCount<2?'link':directCount<4?'listen':'speaking',
    level:6,revision:directCount,turn:1,heard:'Dois mais três?',answer:directCount>3?'Cinco.':''}}
  }
  assert.equal(headers.Authorization,'Bearer mock-server')
  const path=url.slice(11);log.push(path)
  if(!network)throw Error('offline')
  const d=body&&JSON.parse(body)
  if(path==='/wrist'){
   if(d.offset===0)bytes=[]
   if(holdWrist&&d.data)await new Promise(ok=>delayed=ok)
   const part=Buffer.from(d.data,'base64')
   assert.equal(d.offset,bytes.length)
   bytes.push(...part)
   if(d.final){assert(file.equals(Buffer.from(bytes)));topRid=d.rid}
   return {status:200,body:{ok:true,state:'waiting',offset:bytes.length,speech:bytes.length>0,pause:bytes.length>=2060}}
  }
  if(path==='/ask'){assert(file.equals(Buffer.from(d.audio,'base64')));topRid=d.rid}
  if(path==='/probe')return {status:200,body:{ok:true,pause:!frozenProbe,speech:!frozenProbe}}
  if(path.startsWith('/result/')&&!awaitResult)return {status:200,body:JSON.stringify({ok:true,state:'done',heard:'Quanto é dois mais um?',answer:'Três.',duration:1800,track:testTrack,audio:true})}
  return {status:200,body:{ok:true,state:'waiting'}}
 }
}
runInNewContext(src('shared/wire.js')+src('app-side/index.js'),env)
side.sendFile=mocksend
side.download=(url,p)=>{assert.equal(p.headers.Authorization,'Bearer mock-server');const d={};queueMicrotask(()=>d.onSuccess({filePath:p.filePath,statusCode:200}));return d}
runInNewContext(['shared/wire.js','motion.js','page/scene.js','page/conversation.js','page/history.js','page/index.js'].map(src).join('\n'),{...env})
page.request=req=>new Promise((resolve,reject)=>side.onRequest(req,(err,r)=>err?reject(err):resolve(r)))
const flush=()=>new Promise(resolve=>setImmediate(resolve))
const find=fn=>[...widgets].find(fn),label=()=>find(w=>w.type===3&&w.y===35).text
const onSheet=title=>[...widgets].some(w=>w.type===3&&w.text===title&&w.y>=90)
const click=text=>{const b=find(w=>w.type===2&&(w.text===text||w.normal_src===text));assert.ok(b,'missing '+text);b.click_func()}
const face=k=>find(w=>w.type===3&&w.w===228).events[k]()
const tap=()=>{face(1);face(2)}
const rows=()=>[...widgets].find(w=>w.type===6).data_array.map(x=>x.title||x.body).join(' ')
const pressVisible=text=>{const k=[...widgets].reverse().find(w=>w.type===2&&w.text===text);assert(k);k.click_func()}
const mouth=()=>find(w=>/^lip[0-9]+.png/.test(w.src)).src
const subtitle=()=>find(w=>w.type===3&&w.y===325).text
async function step(ms){
 const end=now+ms
 await flush()
 while(now<end){
  now=Math.min(now+(hz?.ms||100),end)
  if(hz)hz.fn()
  for(const [i,item] of timers)if(item.at<=now){timers.delete(i);item.fn();await flush()}
 }
}
page.build();assert.equal(hz.ms,42);assert(!mic);assert(!log.length)
click('gear.png');click('16');click('Voltar');assert.equal(hz.ms,63)
click('gear.png');click('24');click('Voltar');await step(300)
click('Pedido');await step(1200);click('Enviar');await step(1700)
assert.equal(playCount,1);assert.equal(label(),'Falando')
assert.equal(subtitle(),'Três.')
click('chat.png');assert(rows().includes('Três.'));assert(rows().includes('Quanto é dois mais um?'));click('Voltar')
await step(1900);player.complete();assert(!mic.on);assert(!volume)
const at=log.length
tap();await step(750);assert.equal(log.length,at);assert(!mic.on)
click('Ao vivo');await step(300);click('POCO');await step(1000);assert.equal(playCount,1);assert.equal(label(),'Ao vivo · falando')
assert(log.slice(at).every(s=>s.startsWith('stream ')));assert.equal(mic.calls,1)
quiet=true
for(let f=0;f<28;f++){
 await step(42)
 if(f>4){assert.equal(mouth(),'lip0.png');assert.equal(label(),'Ao vivo · ouvindo')}
}
holdTurn=true;click('Encerrar');await step(280);assert.equal(log.at(-1),'stream stop')
click('chat.png');await step(300);assert(rows().includes('Cinquenta e cinco.'));click('Voltar');await step(300)
holdTurn=false
click('Ao vivo');await step(300);click('POCO');await step(1500);assert.equal(playCount,1)
assert.equal(subtitle(),'Cinco.')
click('Texto');await step(300);assert(!mic.on);assert(rows().includes('Cinco.'));assert(rows().includes('Ao vivo'));assert(rows().includes('Três.'));assert.equal(log.at(-1),'stream poll')
click('Voltar');await step(400);assert.equal(log.at(-1),'stream poll');click('Encerrar');await step(350);network=false;click('Ao vivo');await step(300);click('POCO');await step(900);assert(onSheet('Abra Elo Live no POCO'));assert.equal(mic.calls,1)
await step(18000);assert(onSheet('Abra Elo Live no POCO'))
assert(onSheet('Toque em Preparar o POCO.'));click('Voltar');await step(300)
network=true;failLive='Sem áudio no Balance'
click('Ao vivo');await step(300);click('POCO');await step(8900);assert(onSheet(failLive));assert.equal(log.at(-1),'stream stop')
assert(onSheet('outra vez em Ao vivo.'));click('Tentar de novo');await step(300);assert(onSheet('Onde falar e ouvir?'));click('Voltar');await step(300)
failLive='';assert(!mic.on);assert(!prefs.get('elo.session.v1'))
failFile=true;click('Pedido');await step(800);click('Enviar');await step(1800);assert(delay)
click('Cancelar');delay();await step(300);assert.equal(playCount,1);assert.equal(globals.receive(topRid,'late.mp3'),false)
failFile=false;permit=1;click('Pedido');assert.equal(label(),'Permita o microfone');await step(300)
permit=2;network=false;click('Pedido');await step(650);click('Enviar');await step(600);assert.equal(label(),'Confira o Tailscale')
network=true;await step(250);click('Ao vivo');await step(300);click('POCO');await step(700);page.onDestroy();await step(1500);assert(!mic.on);assert(!volume);assert(!globals.receive);assert(!hz)
assert.equal(log.at(-1),'stream stop')
assert.equal(prefs.get('elo.session.v1'),'active')
widgets.clear();page.build();await step(5000)
assert(onSheet('Escuta interrompida'));click('Voltar');await step(300);assert(!prefs.get('elo.session.v1'))
click('Ao vivo');await step(300);click('POCO');await step(50);page.onDestroy();widgets.clear();page.build();await step(6000)
assert(onSheet('Conexão interrompida'));click('Voltar');await step(300);assert(!prefs.get('elo.session.v1'));assert(!mic.on)
assert.equal(prefs.size,2);
mic=null;player=null
const previous=log.length
click('Ao vivo');await step(300);assert(onSheet('Onde falar e ouvir?'))
assert(find(w=>w.text==='Balance'&&w.y===148));assert(find(w=>w.text==='POCO'&&w.y===252))
tap();await step(300);click('Ao vivo');await step(300);assert(onSheet('Onde falar e ouvir?'))
click('Voltar');await step(450)
assert(!mic?.on);assert.equal(log.length,previous)
slowReady=true
click('Ao vivo');await step(300);click('POCO');await step(500);assert(readyHold)
click('Encerrar');await step(350);readyHold();await step(1500);assert(!log.slice(previous).includes('stream startphone'))
assert(!mic?.on);slowReady=false;const wristStart=log.length
click('Ao vivo');await step(300);click('Balance');await step(2000);assert(mic.on);assert(find(w=>w.y===344&&w.text===''));assert(find(w=>w.type===4))
click('Enviar');await step(1900);assert.equal(label(),'Falando');assert(!mic.on);assert.equal(playCount,2)
assert(!log.slice(wristStart).some(x=>x.startsWith('stream')||x==='/ask'))
await step(2000);player.complete();await step(750);assert(mic.on)
click('Encerrar');await step(400);assert(!mic.on);assert.equal(log.at(-1),'/end')
probing=true;click('Ao vivo');await step(300);click('Balance');await step(3300)
assert.equal(label(),'Falando');assert.equal(playCount,3);assert(!mic.on)
click('Encerrar');await step(500);assert(!volume);assert(!mic.on)
holdWrist=true;click('Ao vivo');await step(300);click('Balance');await step(740);assert(delayed)
click('Encerrar');await step(400);delayed();await step(1500);assert(!mic.on);assert(!volume);assert.equal(playCount,3);assert.equal(log.at(-1),'/end')
holdWrist=false;probing=false
click('Ao vivo');await step(300);click('Balance');await step(8000);assert.equal(playCount,4);assert(!mic.on)
click('chat.png');await step(850);assert(!mic.on);assert.notEqual(log.at(-1),'/end')
await step(1300);player.complete();await step(850);assert(mic.on);assert(find(w=>w.text==='Balance · ouvindo'))
pressVisible('Encerrar');await step(500);assert(!mic.on);assert.equal(log.at(-1),'/end')
const oldCalls=mic.calls
face(1);await step(170);face(2);await step(700);assert.equal(mic.calls,oldCalls)
face(1);await step(360);assert(mic.on);assert.equal(label(),'Solte para enviar');face(3);await step(350);assert(!mic.on);assert.equal(playCount,4)
face(1);await step(1150);face(2);await step(1900);assert.equal(playCount,5);assert(!mic.on)
click('Parar');await step(320)
probing=true;click('Auto');await step(450);assert.equal(label(),'Auto · ouvindo');assert.equal(mouth(),'lip0.png')
await step(1800);assert.equal(playCount,6);assert(log.includes('/probe'));assert(!mic.on)
click('Parar');await step(520);probing=false;click('Auto');await step(3700);assert(mic.on)
assert.equal(label(),'Toque em Enviar');click('Cancelar');await step(300)
frozenProbe=true;click('Auto');await step(4400);assert(mic.on)
assert.equal(label(),'Toque em Enviar');click('Cancelar');await step(300);frozenProbe=false
awaitResult=true;click('Pedido');await step(800);click('Enviar');await step(2600);assert.equal(mouth(),'lip0.png')
assert([...widgets].filter(w=>w.type===7).length===16);click('Cancelar');await step(300);assert(!find(w=>w.type===7))
page.onDestroy();assert([...prefs.values()].every(v=>!v.includes('Três')))
console.log('OK captions, closed lips after speech, final live transcript, scroll, gear, POCO, wrist cycles, hold, Auto, cancellation and cleanup. Plays',playCount)
