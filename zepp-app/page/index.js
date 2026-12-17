import { BasePage } from '@zeppos/zml/base-page'
import { LocalStorage } from '@zos/storage'
import { createWidget, deleteWidget, widget, prop, event, align, anim_status, text_style } from '@zos/ui'
import { create, id } from '@zos/media'
import { pose, mouthAt } from '../motion'
import { conversation } from './conversation'
import { history, wrapWords } from './history'
import { choreography } from './scene'

let stageLift=0,lastDraw=0,scene,autoButton,subtitle,captionData=null,captionKey=-1,lastTranscript=null
let holdTimer=null,finger=false,holding=false
function clearFinger(){
 if(holdTimer!==null)clearTimeout(holdTimer)
 holdTimer=null;finger=holding=false
}
function pressFace(){
 if(dead||panel||sheet||finger||stage||Date.now()-lastTouch<240)return
 finger=true
 holdTimer=setTimeout(()=>{
  holdTimer=null
  if(!finger||dead||panel||sheet||stage)return
  holding=true;lastTouch=Date.now();dialog.act('hold')
 },250)
}
function liftFace(cancel=false){
 if(!finger||dead)return
 const wasHolding=holding
 clearFinger()
 if(wasHolding){lastTouch=Date.now();dialog.releaseHold(cancel)}
 else if(!cancel&&!stage&&!panel&&!sheet)act('character')
}
function words(rid,source,heard,answer,said,late){
 chat.remember(rid,source,heard,answer,said)
 if(late||!stage)return
 if(!lastTranscript||lastTranscript.id!==rid)lastTranscript={id:rid,heard:'',answer:'',spoke:false}
 if(heard)lastTranscript.heard=heard
 if(said||answer)lastTranscript.answer=said||answer
}
function showCaption(now){
 const speaking=stage==='voice'||stage==='play'&&spoken>=0
 if(speaking&&lastTranscript)lastTranscript.spoke=true
 const value=lastTranscript&&(speaking||stage==='direct'&&lastTranscript.spoke?lastTranscript.answer:
   stage==='wait'||stage==='file'||stage==='send'||stage==='thinking'||stage==='create'||stage==='direct'?lastTranscript.heard:'')||''
 if(!value){
  if(captionKey!==-1){subtitle.setProperty(prop.TEXT,'');captionKey=-1}
  captionData=null
  return
 }
 if(!captionData||captionData.value!==value){
  const rows=wrapWords(value,20,320)
  captionData={value,rows,at:now};captionKey=-1
 }
 const rows=captionData.rows
 let i=0
 if(stage==='voice'||stage==='direct')i=Math.max(0,rows.length-2)
 else if(speaking&&cues){
  const pages=Math.ceil(rows.length/2)
  i=2*Math.min(pages-1,Math.floor(pages*Math.max(0,now-spoken)/Math.max(1,cues.duration)))
 }else i=2*(Math.floor((now-captionData.at)/2200)%Math.max(1,Math.ceil(rows.length/2)))
 if(i!==captionKey){
  subtitle.setProperty(prop.TEXT,rows.slice(i,i+2).join('\n'))
  captionKey=i
 }
}
function micTitle(){
 if(!stage)return status||'Conversa'
 if(kind==='live')return stage==='link'?'POCO · conectando':stage==='voice'?'Falando · mic do POCO ativo':stage==='direct'?'POCO · ouvindo':'Pensando · mic do POCO ativo'
 if(stage==='rec')return 'Balance · ouvindo'
 return status
}
function refreshChat(){
 if(panel&&panel.chat)chat.state(!!stage&&(kind==='live'||kind==='wrist'),micTitle())
}
const rates=[12,16,20,24], round=Math.round
let requestButton,flowButton,dialog,chat,stage='',kind='',status='',cues=null
let fps=3,mode='phoneme',timer=null,phase='',began=-1,spoken=-1,player=null,wave=null
let lastSample="",sampleValid=false,sampleCount=0
let label,hint,parts={},dead=false,errorUntil=0,playWait=-1
// Keep only a progress flag on disk, so an interruption is visible on re-entry.
const liveKey='elo.session.v1'
function mark(value){
 try{if(store)store.setItem(liveKey,value)}catch(_){}
}
// Every button receives its permanent caption when created. Some Balance builds
// keep the original bitmap after a BUTTON prop.MORE text change.
let captions='',sheet=null,settleUntil=0
function dismissSheet(){
 const old=sheet
 if(!old)return
 sheet=null
 for(let i=old.items.length-1;i>=0;i--)deleteWidget(old.items[i])
 lastTouch=Date.now()
}
function showSheet(note=''){
 dismissSheet()
 const m={items:[],fault:!!note}
 sheet=m
 function add(type,p){const w=createWidget(type,p);m.items.push(w);return w}
 function line(y,text,size,color=0xe8f8f6){
  add(widget.TEXT,{x:36,y,w:408,h:size+13,text,text_size:size,color,align_h:align.CENTER_H,align_v:align.CENTER_V})
 }
 function key(y,w,title,bg,ink,origin){
  add(widget.BUTTON,{x:240-w/2,y,w,h:60,radius:30,text:title,text_size:24,
   normal_color:bg,press_color:0x1c736e,color:ink,click_func:()=>{
    if(dead||sheet!==m||Date.now()-lastTouch<240)return
    dismissSheet()
    if(note){
     status='';errorUntil=0;phase='';update('','','')
     if(origin==='again')dialog.act('live')
    }else dialog.act(origin)
   }})
 }
 add(widget.FILL_RECT,{x:0,y:0,w:480,h:480,color:0x091b24})
 add(widget.IMG,{x:207,y:22,w:66,h:66,src:'icon.png',auto_scale:true})
 if(!note){
  line(94,'Onde falar e ouvir?',27)
  key(148,300,'Balance',0x8ff1e1,0x102627,'request')
  line(209,'Microfone e som do relógio',18,0xadd8d4)
  key(252,300,'POCO',0x94ead2,0x0b2c32,'live')
  line(313,'Conversa pelo celular',18,0xadd8d4)
 }else{
  line(96,'Ao vivo',24,0x94ead2)
  line(144,note,23)
  let a='Confira o Elo Live no celular',b='e tente de novo.'
  if(/Abra Elo Live|POCO sem resposta|POCO indisponível/.test(note)){a='Abra Elo Live no celular.';b='Toque em Preparar o POCO.'}
  else if(/Zepp/.test(note)){a='Abra o Zepp no POCO.';b='Confira a conexão do relógio.'}
  else if(/interrompida|Balance|pulso|gravação|áudio|pergunta/.test(note)){a='Confira o relógio e tente';b='outra vez em Ao vivo.'}
  else if(/Tailscale|VPS/.test(note)){a='Confira a conexão do';b='Tailscale no celular.'}
  else if(/GPT|assinatura/.test(note)){a='Confira a conexão de voz';b='e tente novamente.'}
  line(195,a,20,0xd0ece0);line(222,b,20,0xd0ece0)
  key(272,292,'Tentar de novo',0x8ff1e1,0x102627,'again')
 }
 key(367,184,'Voltar',0x163a3f,0xffffff,'character')
}
function fault(note){
 if(dead||sheet||panel)return
 status=note
 errorUntil=Number.MAX_VALUE
 showSheet(note)
}
function actions(left,right){
 if(captions===left+'|'+right)return
 if(requestButton)deleteWidget(requestButton)
 if(flowButton)deleteWidget(flowButton)
 captions=left+'|'+right
 requestButton=option(104,131,left,()=>act('request'))
 flowButton=option(245,131,right,()=>act('live'))
}
function update(next,channel,note){
 if(dead||(next&&stage===next&&status===note))return
 stage=next;kind=channel
 began=stage?Date.now():-1
 status=note
 errorUntil=stage||!note?0:Date.now()+4200
 if(!stage||stage==='choose'||stage==='permission'||stage==='rec'||stage==='link'){
  lastTranscript=null;captionData=null
 }
 if(!stage){clearFinger();lastLevel=0;lastBeat=0;directText='';lipEnergy=0}
 if(stage&&autoButton){deleteWidget(autoButton);autoButton=null}
 if(!stage&&!autoButton&&!panel)makeAuto()
 if(stage==='choose'){showSheet();return}
 refreshChat()
 if(!panel)refreshButtons()
 hint.setProperty(prop.TEXT,stage==='link'?'Elo Live':!stage?'Segure para falar':'')
 paint()
}
function refreshButtons(){
 if(!stage&&!autoButton)makeAuto()
 const left=kind==='wrist'?(stage==='rec'?'Enviar':stage==='play'?'Pular':'Texto'):!stage?'Pedido':kind==='live'?'Texto':stage==='rec'?'Enviar':stage==='play'?'Parar':'Cancelar'
 const right=kind==='wrist'?'Encerrar':!stage?'Ao vivo':kind==='live'?'Encerrar':stage==='rec'?'Cancelar':'Texto'
 actions(left,right)
}
function image(name,src,w,h,x,y){
 const obj=createWidget(widget.IMG,{src,w,h,x:x-w/2,y:y-h/2,center_x:w/2,center_y:h/2})
 parts[name]={obj,w,h,src}
 if(name!=='sky')faceEvents(obj)
}
function faceEvents(obj){
 obj.addEventListener(event.CLICK_DOWN,pressFace)
 obj.addEventListener(event.CLICK_UP,()=>liftFace())
 obj.addEventListener(event.MOVE_OUT,()=>liftFace(true))
}
function place(name,cx,cy,rotation,src){
 const p=parts[name],x=round(cx-p.w/2),y=round(cy-p.h/2),angle=(round(rotation)+360)%360
 const diff=src&&src!==p.src
 if(p.x===x&&p.y===y&&angle===p.angle&&!diff)return
 const data={x,y,w:p.w,h:p.h,center_x:p.w/2,center_y:p.h/2,angle}
 if(diff){data.src=src;p.src=src}
 p.x=x;p.y=y;p.angle=angle
 p.obj.setProperty(prop.MORE,data)
}
function waveOff(){
 if(wave){deleteWidget(wave);wave=null}
}
function message(title){
 if(phase===title&&!(stage==='rec'&&!wave))return
 phase=title
 label.setProperty(prop.TEXT,title)
 waveOff()
 if(stage==='rec'){
   wave=createWidget(widget.IMG_ANIM,{x:190,y:350,anim_path:'ring',anim_prefix:'beat',anim_ext:'png',anim_size:7,anim_fps:12,
    repeat_count:0,anim_repeat:true,anim_status:anim_status.START})
 }
}
// Reuse one player and the same event listeners. Release the speaker each turn.
let audioPhase='idle',done=null
function stop(){
 if(spoken>=0)settleUntil=Date.now()+680
 audioPhase='idle'
 done=null
 spoken=playWait=-1
 if(player){
  try{player.stop()}catch(_){}
  try{player.release()}catch(_){}
 }
}
function ended(ok){
 if(done&&!dead)done(ok)
}
function setupPlayer(){
 const p=create(id.PLAYER)
 if(!p)return false
 p.addEventListener(p.event.PREPARE,ok=>{
  if(dead||audioPhase!=='prepare')return
  if(!ok)return ended(false)
  audioPhase='start'
  try{p.start()}catch(_){ended(false)}
 })
 p.addEventListener(p.event.PLAY,ok=>{
  if(dead||audioPhase!=='start')return
  if(!ok)return ended(false)
  audioPhase='playing'
  spoken=Date.now();sampleCount=0;sampleValid=!panel
 })
 p.addEventListener(p.event.COMPLETE,()=>{
  if(dead||audioPhase!=='playing')return
  if(Date.now()-spoken<cues.duration-620)return
  if(sampleValid&&sampleCount>0){
   const hz=(sampleCount*1000/(Date.now()-spoken)).toFixed(1).replace('.',',')
   lastSample='Fala a '+rates[fps]+' fps · '+hz+' ciclos/s'
  }
  ended(true)
 })
 p.addEventListener(p.event.PAUSE,()=>{if(!dead&&audioPhase==='playing')ended(false)})
 player=p
 return true
}
function play(file,callback){
 done=callback
 try{
  if(!player&&!setupPlayer())return ended(false)
  playWait=Date.now()
  audioPhase='prepare'
  player.setSource(player.source.FILE,{file})
  player.prepare()
 }catch(_){ended(false)}
}
// Quantize the whole idle pose once. Small rotations of the 240 px head
// used to move edges by ~2 px at a time even when the face barely moved.
let previousY=205,wasIdle=null,transitionAt=0,deltaY=0
function anchorY(now,idle,target){
 if(wasIdle!==idle){
  deltaY=wasIdle===null?0:previousY-target
  transitionAt=now
  wasIdle=idle
 }
 const u=Math.min(1,Math.max(0,(now-transitionAt)/(idle?380:160)))
 previousY=target+deltaY*(1-u*u*(3-2*u))
 return round(previousY)
}
function rest(now){
 const time=now/1000
 const y=anchorY(now,true,205+(glide?9*Math.sin(2.06*time):0))
 const at=time%4.2
 const dist=Math.min(Math.abs(at-.76),Math.abs(at-3.58))
 const blink=dist<.043?2:dist<.082?1:0
 place('chest',240,y+92,0)
 place('head',240,y,0)
 place('beacon',240,y-88,0)
 place('eyes',240,y+2,0,'eyes'+blink+'.png')
 place('lip',240,y+24,0,'lip0.png')
 place('left',180,y+84,0)
 place('right',300,y+84,0)
}
let lastLevel=0,lastBeat=0,directText='',hello=-1,lipEnergy=0,lipAtTime=0
function stream(r){
 lastLevel=r.state==='speaking'?r.level||0:0
 lastBeat=Date.now()-Math.min(300,r.age||0)
 directText=r.answer||''
}
function liveMouth(now){
 const age=now-lastBeat
 if(age>245||lastLevel<1){lipEnergy=0;return 0}
 const elapsed=Math.min(110,Math.max(12,now-lipAtTime));lipAtTime=now
 const target=Math.min(1,lastLevel/6)*Math.max(0,1-Math.max(0,age-90)/155)
 lipEnergy+=(target-lipEnergy)*(1-Math.exp(-elapsed/58))
 if(lipEnergy<.10)return 0
 const slot=Math.floor(now/112)
 const chars=directText.slice(-7).toLowerCase().replace(/[^a-záéêíóúãõ]/g,'')
 const c=chars.charAt(slot%Math.max(1,chars.length))
 if(mode!=='volume'){
  if(/[pbm]/.test(c))return lipEnergy<.55?11:7
  if(/[fv]/.test(c))return 4
  if(/[ouóõú]/.test(c))return lipEnergy>.54?1:13
  if(/[eiêéí]/.test(c))return lipEnergy>.56?17:8
 }
 return lipEnergy<.27?18:lipEnergy<.48?9:lipEnergy<.70?8:slot%2?15:2
}
function actionState(){
 if(stage==='voice'||spoken>=0)return 'speak'
 if(stage==='rec'||stage==='direct')return 'listen'
 if(stage==='gap')return 'settle'
 if(stage==='thinking')return 'wait'
 if(stage==='create')return 'create'
 if(stage==='wait')return /voz/.test(status)?'create':'wait'
 return 'send'
}
function paint(){
 if(dead||sheet)return
 const now=Date.now()
 if(spoken<0&&playWait>=0&&now-playWait>5000)return ended(false)
 if(spoken>=0&&now-spoken>cues.duration+1800)return ended(false)
 if(panel){if(panel.chat)chat.draw(now);return}
 showCaption(now)
 if(spoken>=0)sampleCount++
 const dt=Math.min(120,Math.max(0,now-lastDraw))
 lastDraw=now
 stageLift+=((stage?26:0)-stageLift)*(1-Math.exp(-dt/95))
 if(!stage&&now-hello>615&&now>=settleUntil){
  scene.hide();message(now<errorUntil?status:'Elo')
  rest(now)
  return
 }
 const action=stage?actionState():'settle'
 const p=!stage&&now>=settleUntil?pose((now-hello)/1000,now/1000):scene.pose(now,action,stage==='voice'?lipEnergy:.45)
 const tilt=p.angle,theta=tilt*Math.PI/180
 scene.effects(now,stage?action:'settle',stageLift)
 const base=205+p.y*.53-p.breath-stageLift
 const cy=anchorY(now,false,base),off=cy-base-stageLift
 message(stage?status:'Elo')
 place('chest',240,297+p.y*.53+off,-tilt*.35)
 place('head',240,cy,tilt)
 place('beacon',240+87*Math.sin(theta),cy-88*Math.cos(theta),tilt+1.8*Math.sin(now*.003))
 const blink=p.blink<.33?2:p.blink<.82?1:0
 place('eyes',240+p.x*.52,cy+2+p.dy*.52,tilt,'eyes'+blink+'.png')
 const lip=stage==='voice'?liveMouth(now):spoken>=0?mouthAt(now-spoken,mode,cues):0
 place('lip',240-24*Math.sin(theta),cy+24*Math.cos(theta),tilt,'lip'+lip+'.png')
 const inward=p.inward||0
 place('left',180-36*p.l+31*inward,289-69*p.l+p.y*.53+off,90*p.l-34*inward)
 place('right',300+36*p.r-31*inward,289-69*p.r+p.y*.53+off,-90*p.r+34*inward)
}
let lastTouch=-1
function makeAuto(){
 autoButton=createWidget(widget.BUTTON,{x:379,y:192,w:78,h:56,text:'Auto',text_size:19,radius:28,
  color:0xb5f3ee,normal_color:0x17343f,press_color:0x235269,
  click_func:()=>{if(!stage&&!finger)act('auto')}})
}
function act(origin){
 const now=Date.now()
 if(dead||sheet||panel||now-lastTouch<240)return
 if(finger&&origin!=='hold')return
 lastTouch=now
 if(origin==='character'&&!stage){hello=now;return}
 if(origin==='request'&&(kind==='live'||kind==='wrist'&&stage!=='rec'&&stage!=='play'))return openChat()
 if(origin==='live'&&stage&&kind==='pedido'&&stage!=='rec'&&stage!=='permission')return openChat()
 dialog.act(origin)
}
function openChat(){
 if(dead||sheet||panel)return
 clearFinger()
 if(kind!=='live'&&kind!=='wrist'&&(stage==='rec'||stage==='permission'))dialog.finish('Escuta encerrada')
 panel={chat:true}
 waveOff();scene.hide();sampleValid=false
 function back(){
  if(!panel||!panel.chat)return
  chat.hide();panel=null;lastTouch=Date.now();refreshButtons()
  phase='';paint()
 }
 chat.open(back,()=>{if(panel&&panel.chat){back();dialog.finish('Ao vivo encerrado')}},
  !!stage&&(kind==='live'||kind==='wrist'),micTitle())
}
function setRate(){
 if(timer!==null)clearInterval(timer)
 timer=setInterval(paint,round(1000/rates[fps]))
}
// Preferences stay on the watch. Widgets below exist only while the menu is open.
const prefsKey='elo.motion.v1'
let store=null,panel=null,glide=true,saved=''
const rateX=[76,160,244,328]
function prefs(){return rates[fps]+'|'+mode+'|'+(glide?'1':'0')}
function loadPrefs(){
 fps=rates.indexOf(24);mode='phoneme';glide=true
 try{
  if(!store)store=new LocalStorage()
  const v=String(store.getItem(prefsKey,'')).split('|')
  const i=rates.indexOf(Number(v[0]))
  if(i>=0)fps=i
  if(v[1]==='volume')mode='volume'
  if(v[2]==='0')glide=false
 }catch(_){store=null}
 saved=prefs()
}
function savePrefs(){
 const value=prefs()
 if(value===saved)return true
 try{
  if(!store)store=new LocalStorage()
  store.setItem(prefsKey,value)
  if(store.getItem(prefsKey)!==value)return false
  saved=value
  return true
 }catch(_){return false}
}
function showSelection(){
 if(!panel)return
 const m=panel
 m.rate.setProperty(prop.TEXT,rates[fps]+' fps')
 m.mouth.setProperty(prop.TEXT,'Boca · '+(mode==='phoneme'?'Fonemas':'Volume'))
 m.rest.setProperty(prop.TEXT,'Repouso · '+(glide?'Flutuar':'Só piscar'))
 // The Balance can keep a BUTTON's initial fill after prop.MORE updates.
 // These markers are separate from its cached background.
 for(const mark of m.marks)deleteWidget(mark)
 m.marks=[]
 function markAt(cx,y){
  m.marks.push(createWidget(widget.FILL_RECT,{x:cx-17,y,w:34,h:5,radius:2,color:0x98ece1}))
 }
 markAt(rateX[fps]+38,153)
 markAt(mode==='phoneme'?158:322,248)
 markAt(glide?158:322,341)
}
function closePanel(){
 if(!panel)return
 const m=panel
 panel=null
 if(!savePrefs()){status='Ajuste só nesta sessão';errorUntil=Date.now()+2600}
 for(const w of m.marks)deleteWidget(w)
 for(let i=m.items.length-1;i>=0;i--)deleteWidget(m.items[i])
 lastTouch=Date.now()
 phase=''
 setRate();paint()
}
function openPanel(){
 if(dead||sheet||panel)return
 clearFinger();scene.hide()
 if(stage)dialog.finish('Conversa encerrada')
 const m={items:[],marks:[]}
 panel=m
 waveOff()
 sampleValid=false
 function add(kind,o){
  const w=createWidget(kind,o)
  m.items.push(w)
  return w
 }
 function heading(y,size,color,text=''){
  return add(widget.TEXT,{x:60,y,w:360,h:size+9,color,text,text_size:size,
   align_h:align.CENTER_H,align_v:align.CENTER_V})
 }
 function key(x,y,w,h,text,fn,done=false){
  return add(widget.BUTTON,{x,y,w,h,text,text_size:done?23:22,radius:round(h/2),
   normal_color:done?0xffcd88:0x103234,press_color:0x218577,color:done?0x102a2c:0xffffff,
   click_func:()=>{if(panel===m&&!dead)fn()}})
 }
 add(widget.FILL_RECT,{x:0,y:0,w:480,h:480,color:0x091b24})
 heading(20,23,0xf3fffc,'Ajustes')
 m.rate=heading(51,28,0x98ece1)
 rates.forEach((n,i)=>key(rateX[i],94,76,56,String(n),()=>{
  if(fps!==i){fps=i;setRate();showSelection()}
 }))
 m.mouth=heading(166,18,0xb4ccd2)
 m.rest=heading(260,18,0xb4ccd2)
 ;['Fonemas','Volume'].forEach((s,i)=>key(83+164*i,195,150,50,s,()=>{
  mode=i?'volume':'phoneme';showSelection()
 }))
 ;['Flutuar','Só piscar'].forEach((s,i)=>key(83+164*i,288,150,50,s,()=>{
  glide=!i;showSelection()
 }))
 heading(350,17,0xb4ccd2,lastSample||'Elo · 0.11.0')
 key(150,386,180,58,'Voltar',closePanel,true)
 showSelection()
}
function option(x,w,text,cb){
 return createWidget(widget.BUTTON,{x,y:382,w,h:56,text,text_size:21,radius:28,color:x<240?0x092525:0xffffff,normal_color:x<240?0x93eddf:0x204355,press_color:x<240?0x70c5bd:0x2b6479,click_func:cb})
}
Page(BasePage({
 state:{},
 build(){
  dead=false;hello=-1000;panel=null;wasIdle=null;loadPrefs();phase='';parts={};lastTouch=-1;errorUntil=0;stage=kind=status='';player=null;cues=null;audioPhase='idle';playWait=began=spoken=-1
  settleUntil=0;lastDraw=0;stageLift=0;scene=choreography();chat=history();clearFinger();captionData=lastTranscript=null;captionKey=-1;lipEnergy=0
  dialog=conversation(this,{update,mark,fault,play,stop,stream,blocked:()=>!!panel&&!panel.chat,text:words,cues:r=>{cues=r}})
  image('sky','sky.png',356,356,240,226)
  image('chest','chest.png',100,98,240,297)
  image('head','head.png',240,182,240,205)
  image('eyes','eyes0.png',136,70,240,207)
  image('lip','lip0.png',44,28,240,229)
  image('beacon','beacon.png',74,56,240,117)
  image('left','left.png',54,66,180,289)
  image('right','right.png',54,66,300,289)
  // A stationary touch area prevents a drifting eye or arm from losing the hold.
  faceEvents(createWidget(widget.TEXT,{x:126,y:106,w:228,h:213,text:' ',text_size:12,color:0x091b24}))
  label=createWidget(widget.TEXT,{text:'',text_size:21,x:94,y:35,w:292,h:32,color:0xe7f2f4,align_h:align.CENTER_H,align_v:align.CENTER_V})
  createWidget(widget.BUTTON,{x:339,y:74,w:64,h:64,normal_src:'gear.png',press_src:'gear.png',text:'',click_func:openPanel})
  createWidget(widget.BUTTON,{x:77,y:74,w:64,h:64,normal_src:'chat.png',press_src:'chat.png',text:'',click_func:openChat})
  subtitle=createWidget(widget.TEXT,{text:'',text_size:20,x:70,y:325,w:340,h:54,text_style:text_style.WRAP,line_space:0,color:0xfffcf4,align_h:align.CENTER_H,align_v:align.CENTER_V})
  makeAuto()
  hint=createWidget(widget.TEXT,{text:'Segure para falar',text_size:18,x:96,y:344,w:288,h:29,color:0xb4ccd2,align_h:align.CENTER_H,align_v:align.CENTER_V})
  requestButton=flowButton=sheet=null;captions=''
  actions('Pedido','Ao vivo')
  try{
   const last=store&&store.getItem(liveKey,'')
   if(last){mark('');fault(last==='link'?'Conexão interrompida':'Escuta interrompida')}
  }catch(_){}
  setRate();paint()
 },
 onDestroy(){
  dead=true;clearFinger();autoButton=null
  if(timer!==null)clearInterval(timer)
  timer=null;dialog.dispose()
  if(panel&&!panel.chat)savePrefs()
  sheet=null;panel=null;parts={};wave=null;chat=null;cues=null;dialog=null
 }
}))
