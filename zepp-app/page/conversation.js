import { create, id, codec } from '@zos/media'
import { statSync, openSync, readSync, closeSync, rmSync, O_RDONLY } from '@zos/fs'
import { queryPermission, requestPermission } from '@zos/app'
import { setPageBrightTime, resetPageBrightTime } from '@zos/display'
import { STEP, LIMIT, encode } from '../shared/wire'

const MIC='device:os.mic', INPUT='elo-entrada.opus'
const uid=()=>Date.now().toString(36)+'-'+Math.floor(Math.random()*2147483647).toString(36)
const erase=path=>{if(path)try{rmSync({path:path.replace(/^data:\/\//,'')})}catch(_){}}
function read(offset,length){
 const fd=openSync({path:INPUT,flag:O_RDONLY})
 try{
  const buffer=new ArrayBuffer(length)
  if(readSync({fd,buffer,options:{position:offset}})!==length)throw Error('Leitura')
  return encode(buffer)
 }finally{closeSync(fd)}
}
export function conversation(page,view){
 let alive=true,mode='',stage='',rid='',sid='',seq=0,rec=null,playing=null
 let held=false,auto=false,probeAt=0,probeFails=0,probeProgress=0
 let offset=0,inflight=false,turns=0,speech=false,stopAt=0
 let timer=null,captured=0,deadline=0,path='',started=0,closed=false
 const rpc=(method,params,timeout=13000)=>page.request({method,params},{timeout})
 const current=g=>alive&&g===seq
 function schedule(fn,ms){
  if(timer!==null)clearTimeout(timer)
  const g=seq
  timer=setTimeout(()=>{timer=null;if(current(g))fn()},ms)
 }
 function show(next,text){
  if(!alive)return
  if(stage===next&&next==='wait'){view.update(stage,mode,text);return}
  stage=next
  if(stage)try{setPageBrightTime({brightTime:60000})}catch(_){}
  view.update(stage,mode,text)
 }
 function release(){
  if(timer!==null)clearTimeout(timer)
  timer=null
  if(stage==='rec')try{rec.stop()}catch(_){}
  if(playing){playing=false;view.stop()}
  erase(INPUT);erase(path);path=''
 }
 function finish(note='',fault=false){
  held=auto=false
  if((mode==='live'||mode==='wrist')&&alive)view.mark('')
  seq++
  release()
  if(sid&&!closed){
   closed=true
   const closing=sid,phone=mode==='live'
   try{rpc(phone?'stream':'end',{sid,action:'stop'},4500).then(r=>{
    if(alive&&phone&&r&&r.turn&&(r.heard||r.answer))view.text(closing+'-'+r.turn,'live',r.heard,r.answer,'',true)
   }).catch(()=>{})}catch(_){}
  }
  mode='';rid='';sid=''
  try{resetPageBrightTime()}catch(_){}
  show('',note)
  if(fault&&alive)view.fault(note)
 }
 function afterSpeech(ok){
  if(!alive||!playing)return
  if(!ok)return finish('Áudio · veja o texto')
  if(mode!=='wrist'||view.blocked()||turns>=12||Date.now()-started>180000)return finish(mode==='wrist'?'Ao vivo encerrado':'')
  release();++seq
  show('gap','Próxima pergunta')
  schedule(begin,420)
 }
 function receive(key,file){
  if(!alive||stage!=='file'||key!==rid||!file)return false
  path=file
  playing=true
  show('play','Falando')
  schedule(()=>finish('Áudio · veja o texto'),31500)
  view.play(file,afterSpeech)
  return true
 }
 function result(r){
  if(!r)return finish('Confira o Zepp')
  if(r.heard||r.answer)view.text(rid,mode==='wrist'?'live':mode,r.heard,r.answer,r.said)
  if(!r.ok)return finish(r.error||'Falha na conexão',mode==='wrist')
  if(r.state==='waiting'||r.state==='voicing'||r.state==='transcribing'){
   if(mode==='wrist'){
    show('wait',r.state==='voicing'?'Preparando voz':'Pensando')
    schedule(poll,235)
    return
   }
   show('wait',r.state==='voicing'?'Pedido · voz':r.state==='transcribing'?'Pedido · transcrevendo':'Pedido · pensando')
   schedule(poll,r.state==='voicing'?370:800)
   return
  }
  if(r.state!=='done'||!r.audio||!r.track||!r.duration)return finish(r.error||'Veja o texto')
  view.cues(r)
  show('file','Recebendo voz')
  schedule(()=>finish('Bluetooth · veja texto'),36500)
  const g=seq
  rpc('audio',{rid},35000).then(x=>{
   if(current(g)&&stage==='file'&&!x.ok)finish(x.error||'MP3 · veja o texto')
  }).catch(()=>{if(current(g)&&stage==='file')finish('MP3 · veja o texto')})
 }
 let retries=0
 async function poll(){
  if(Date.now()>deadline)return finish('Tempo esgotado')
  const g=seq
  try{
   const r=await rpc('result',{rid})
   if(current(g)){retries=0;result(r)}
  }catch(_){
   if(!current(g))return
   if(++retries>2)return finish('Confira o Zepp')
   schedule(poll,1500)
  }
 }
 async function upload(){
  const g=seq
  let finalSent=false
  try{
   const size=statSync({path:INPUT}).size
   if(!size||size>LIMIT)return finish('Confira o microfone')
   const total=Math.ceil(size/STEP)
   deadline=Date.now()+105000
   for(let part=0;part<total;part++){
    if(!current(g))return
    const data=read(part*STEP,Math.min(STEP,size-part*STEP))
    finalSent=part===total-1
    const r=await rpc('clip',{rid,sid,total,part,mode,data},18000)
    if(!current(g))return
    if(!r.ok||finalSent){result(r);return}
    if(r.state!=='chunk'||r.part!==part)throw Error('Parte')
   }
  }catch(_){
   if(!current(g))return
   // If the last receipt is missing, query the same ID. Do not submit twice.
   if(finalSent){show('wait','Consultando');schedule(poll,600)}
   else finish('Gravação · veja Zepp')
  }finally{if(current(g))erase(INPUT)}
 }
 // Send each byte once. Some firmwares flush the whole file only on stop.
 async function feed(){
  if(inflight||mode!=='wrist'||(stage!=='rec'&&stage!=='send'))return
  const g=seq
  let final=false
  inflight=true
  try{
   const stopped=stage==='send'
   if(stopped&&Date.now()-stopAt<320){schedule(feed,330);return}
   let size=0
   try{size=statSync({path:INPUT}).size||0}catch(_){}
   if(size>LIMIT||stopped&&size<offset)return finish('Confira a gravação',true)
   if(stopped&&!size)return finish('Sem áudio no pulso',true)
   const count=Math.min(STEP,Math.max(0,size-offset))
   const t=Date.now()-captured
   if(!stopped&&!count&&t>140){
    if(t>=(offset?15500:6000))return send()
    schedule(feed,320);return
   }
   final=stopped&&offset+count===size
   let data=''
   if(count){
    try{data=read(offset,count)}catch(_){
     if(stopped)return finish('Erro na gravação',true)
     if(t>=6500)return send()
     schedule(feed,400);return
    }
   }
   const r=await rpc('wrist',{rid,sid,offset,data,final},7000)
   if(!current(g))return
   if(!r||!r.ok)return finish(r&&r.error||'Confira o Zepp',true)
   if(!final&&r.state!=='done'&&(r.heard||r.answer))view.text(rid,'live',r.heard,r.answer)
   if(final||r.state==='done'){
    erase(INPUT);deadline=Date.now()+45000
    result(r);return
   }
   if(r.offset!==offset+count)return finish('Trecho interrompido',true)
   offset=r.offset;speech=speech||r.speech
   if(stage==='send'){schedule(feed,25);return}
   const elapsed=Date.now()-captured
   if(elapsed>=(speech?15500:offset?8500:6000)||r.pause&&offset===size&&elapsed>=1100)return send()
   schedule(feed,offset<size?15:320)
  }catch(_){
   if(!current(g))return
   if(final){deadline=Date.now()+45000;show('wait','Conferindo resposta');schedule(poll,350)}
   else finish('Confira o Zepp',true)
  }finally{if(current(g))inflight=false}
 }
 // Read-only analysis uses the same growing Opus stream as the Balance option.
 async function detectPause(){
  if(!auto||stage!=='rec')return
  const g=seq,elapsed=Date.now()-captured
  if(elapsed>=18000)return send()
  let size=0
  try{size=statSync({path:INPUT}).size||0}catch(_){}
  if(size>probeAt&&size<=LIMIT){
   try{
    const n=Math.min(STEP,size-probeAt)
    const r=await rpc('probe',{sid,rid,offset:probeAt,data:read(probeAt,n)},2800)
    if(!current(g)||stage!=='rec')return
    if(!r||!r.ok)throw Error('Probe')
    probeAt+=n;probeFails=0;probeProgress=Date.now()
    if(probeAt===size&&r.pause&&elapsed>950)return send()
   }catch(_){
    if(!current(g)||stage!=='rec')return
    if(++probeFails>=2)auto=false
   }
  }
  if(!current(g)||stage!=='rec')return
  if(!auto||Date.now()-probeProgress>=3100){
   auto=false
   show('rec','Toque em Enviar')
   return schedule(send,Math.max(1,18000-(Date.now()-captured)))
  }
  schedule(detectPause,Math.max(1,Math.min(probeAt<size?45:360,18000-(Date.now()-captured))))
 }
 function releaseHold(cancel=false){
  if(!held)return
  held=false
  if(cancel||stage!=='rec'||Date.now()-captured<450)return finish('Sem envio')
  send()
 }
 function send(){
  if(stage!=='rec')return
  if(Date.now()-captured<450)return
  held=auto=false
  show('send','Enviando')
  try{rec.stop()}catch(_){return finish('Falha no microfone')}
  if(mode==='wrist'){stopAt=Date.now();schedule(feed,340)}
  else schedule(upload,330)
 }
 function record(){
  if(view.blocked())return finish()
  try{
   erase(INPUT)
   if(!rec){
    rec=create(id.RECORDER)
    if(rec.addEventListener)rec.addEventListener(rec.event.START,ok=>{
     if(alive&&stage==='rec'&&ok===false)finish('Microfone ocupado')
    })
   }
   rec.setFormat(codec.OPUS,{target_file:'data://'+INPUT})
   captured=Date.now()
   show('rec',mode==='wrist'?'No pulso · ouvindo':held?'Solte para enviar':auto?'Auto · ouvindo':'Pedido · ouvindo')
   rec.start()
   if(stage==='rec'&&mode==='wrist'){
    view.mark('active')
    offset=0;inflight=false;speech=false;turns++
    feed()
   }else if(stage==='rec'){
    if(auto){probeAt=probeFails=0;probeProgress=captured;schedule(detectPause,700)}
    else schedule(send,18000)
   }
  }catch(_){finish('Microfone indisponível')}
 }
 function begin(){
  rid=uid();retries=0
  const g=++seq
  let handled=false
  const allowed=()=>queryPermission({permissions:[MIC]})[0]===2
  function answer(){
   if(handled||!current(g))return
   handled=true
   try{
    if(allowed())record()
    else finish('Permita o microfone')
   }catch(_){finish('Permita o microfone')}
  }
  show('permission','Microfone')
  schedule(()=>finish('Permita o microfone'),25000)
  try{
   if(allowed())return answer()
   const r=requestPermission({permissions:[MIC],callback:answer})
   if(r===1||r===2)answer()
  }catch(_){finish('Permita o microfone')}
 }
 let liveTurn=0,spokeTurn=0,revision=-1,brightAt=0,missed=0
 async function connectLive(first){
  const g=seq
  if(!current(g)||mode!=='live')return
  if(Date.now()-started>=180000)return finish('Ao vivo encerrado')
  try{
   let ticket=''
   if(first){
    const check=await rpc('stream',{sid,action:'ready'},2600)
    if(!current(g))return
    if(!check||!check.ok)return finish(check&&check.error||'POCO sem resposta',true)
    if(!check.ticket)return finish('Atualize o Elo Live',true)
    ticket=check.ticket
    if(Date.now()-started>2600)return finish('POCO sem resposta',true)
    view.update('link','live','Abrindo a conversa')
   }
   const r=await rpc('stream',{sid,action:first?'startphone':'poll',ticket},3000)
   if(!current(g))return
   if(!r||!r.ok)return finish(r&&r.error||'Abra Elo Live',true)
   if(r.state!=='link'&&r.state!=='speaking'&&r.state!=='listen')return finish('Atualize o Elo Live',true)
   missed=0
   if(r.turn&&(r.revision!==revision||r.turn!==liveTurn)){
    revision=r.revision;liveTurn=r.turn
    view.text(sid+'-'+r.turn,'live',r.heard,r.answer)
   }
   if(Date.now()-brightAt>26000){
    brightAt=Date.now()
    try{setPageBrightTime({brightTime:45000})}catch(_){}
   }
   view.stream(r)
   if(r.turn&&r.state==='speaking')spokeTurn=r.turn
   const waiting=r.turn&&r.turn!==spokeTurn&&r.heard
   const next=r.state==='link'?'link':r.state==='speaking'?'voice':waiting?(r.answer?'create':'thinking'):'direct'
   if(stage==='link'&&next!=='link')view.mark('active')
   stage=next
   view.update(stage,'live',next==='link'?(r.phase||'Ao vivo · conectando'):next==='voice'?'Ao vivo · falando':next==='thinking'?'Pensando':next==='create'?'Preparando voz':'Ao vivo · ouvindo')
   schedule(()=>connectLive(false),next==='link'?260:110)
  }catch(_){
   if(!current(g))return
   if(first)return finish('POCO sem resposta',true)
   if(++missed>=2)return finish('Zepp sem resposta',true)
   schedule(()=>connectLive(false),150)
  }
 }
 function act(origin){
  if(!alive||view.blocked())return
  if(stage==='choose'){
   if(origin==='character')return finish()
   started=Date.now();sid=uid();closed=false;turns=0
   view.mark('link')
   if(origin==='request'){mode='wrist';begin();return}
   mode='live'
   ++seq;revision=-1;liveTurn=0;spokeTurn=0;missed=0;brightAt=started
   show('link','Conferindo o POCO')
   connectLive(true)
  }else if(!stage){
   if(origin==='character')return
   if(origin==='live'){mode='choose';show('choose','Onde falar e ouvir?');return}
   held=origin==='hold';auto=origin==='auto'
   mode='pedido';started=Date.now();sid=uid();closed=false;begin()
  }else if(mode==='wrist'){
   if(origin==='live')finish('Ao vivo encerrado')
   else if(stage==='rec')send()
   else if(stage==='play')afterSpeech(true)
   else if(origin==='request')finish('Conversa encerrada')
  }else if(mode==='live'){
   if(origin==='live')finish('Ao vivo encerrado')
  }else if(origin==='live')finish('Cancelado')
  else if(stage==='rec')send()
  else finish('Cancelado')
 }
 try{getApp()._options.globalData.receive=receive}catch(_){}
 erase(INPUT)
 return {act,finish,releaseHold,receive,dispose(){
  alive=false
  finish()
  try{
   const global=getApp()._options.globalData
   if(global.receive===receive)global.receive=null
  }catch(_){}
 }}
}
