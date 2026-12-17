import { BaseSideService } from '@zeppos/zml/base-side'
import { assemble, validId } from '../shared/wire'
import { ENDPOINT,PAIR,SERVER_KEY } from './route'

const incoming=assemble()
let cleanTimer=null
async function api(path,data){
 const params={url:ENDPOINT+path,method:data?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+SERVER_KEY}}
 if(data)params.body=JSON.stringify(data)
 const r=await fetch(params)
 if(r.status===403)return {ok:false,error:'POCO sem acesso'}
 if(r.status===404)return {ok:false,error:'Pedido expirou'}
 if(r.status!==200)throw Error('VPS')
 return typeof r.body==='string'?JSON.parse(r.body):r.body
}
function transfer(service,rid){
 return new Promise((resolve,reject)=>{
  // Alternating slots prevent the previous, just-released file from being reused.
  const dest='data://download/elo'+(rid.charCodeAt(rid.length-1)%2)+'.mp3'
  const dl=service.download(ENDPOINT+'/audio/'+rid,{filePath:dest,timeout:20000,headers:{Authorization:'Bearer '+SERVER_KEY}})
  dl.onFail=()=>reject(Error('Download'))
  dl.onSuccess=e=>{
   try{
    if(e.statusCode!==200)return reject(Error('Expirado'))
    const f=service.sendFile(e.filePath||e.tempFilePath||dest,{rid,kind:'elo'})
    f.on('change',ev=>{
     const st=ev.data.readyState
     if(st==='transferred')resolve({ok:true})
     if(st==='error'||st==='canceled')reject(Error('Bluetooth'))
    })
   }catch(_){reject(Error('Arquivo'))}
  }
 })
}
async function dispatch(service,req){
 const p=req.params||{}
 if(req.method==='stream'&&validId(p.sid)&&['ready','startphone','poll','stop','status'].includes(p.action)){
  try{
   const r=await fetch({url:'http://127.0.0.1:18474/'+p.action+'/'+p.sid,method:'POST',headers:{Authorization:'Bearer '+PAIR,'Content-Type':'application/json'},body:JSON.stringify(p.action==='startphone'?{ticket:p.ticket}:{})})
   if(r.status!==200)throw Error('Live')
   return typeof r.body==='string'?JSON.parse(r.body):r.body
  }catch(_){return {ok:false,error:'Abra Elo Live no POCO'}}
 }
 if(req.method==='wrist'&&validId(p.sid)&&validId(p.rid)&&Number.isInteger(p.offset)&&p.offset>=0&&p.offset<=150000&&typeof p.data==='string'&&p.data.length<=8192){
  return api('/wrist',{rid:p.rid,sid:p.sid,offset:p.offset,data:p.data,final:p.final===true})
 }
 if(req.method==='probe'&&validId(p.sid)&&validId(p.rid)&&Number.isInteger(p.offset)&&p.offset>=0&&p.offset<=150000&&typeof p.data==='string'&&p.data.length<=8192)
  return api('/probe',{rid:p.rid,sid:p.sid,offset:p.offset,data:p.data})
 if(req.method==='health')return api('/health')
 if(req.method==='end'&&validId(p.sid))return api('/end',{sid:p.sid})
 if(!validId(p.rid))throw Error('ID')
 if(req.method==='clip'){
  const data=incoming.put(p,Date.now())
  if(cleanTimer)clearTimeout(cleanTimer)
  if(data)return api('/ask',data)
  cleanTimer=setTimeout(()=>incoming.clear(),45000)
  return {ok:true,state:'chunk',part:p.part}
 }
 if(req.method==='result')return api('/result/'+p.rid)
 if(req.method==='audio')return transfer(service,p.rid)
 throw Error('Método')
}
AppSideService(BaseSideService({
 onInit(){},onRun(){},
 onDestroy(){incoming.clear();if(cleanTimer)clearTimeout(cleanTimer)},
 onRequest(req,res){
  dispatch(this,req).then(r=>res(null,r)).catch(()=>res(null,{ok:false,
   error:req.method==='audio'?'MP3 · veja o texto':'Confira o Tailscale'}))
 }
}))
