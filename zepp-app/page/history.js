import { createWidget,deleteWidget,widget,prop,align,getTextLayout } from '@zos/ui'

// Use native font metrics. Only compute layout on a text change, never per animation frame.
export function wrapWords(text,size,width){
 const rows=[]
 const fits=s=>{
  try{const w=getTextLayout(s,{text_size:size,text_width:1400,wrapped:0}).width;if(w>0)return w<=width}catch(_){}
  return s.length*size*.57<=width
 }
 let line=''
 for(const word of String(text||'').replace(/\s+/g,' ').trim().split(' ')){
  if(!word)continue
  const next=line?line+' '+word:word
  if(fits(next)){line=next;continue}
  if(line)rows.push(line)
  if(fits(word)){line=word;continue}
  line=''
  for(const ch of word){
   if(line&&!fits(line+ch)){rows.push(line);line=''}
   line+=ch
  }
 }
 if(line)rows.push(line)
 return rows
}

export function history(){
 let turns=[]
 // Page teardown can happen during a system overlay. No transcript goes to disk.
 try{
  const app=getApp()._options.globalData
  if(!app.eloTurns)app.eloTurns=[]
  turns=app.eloTurns
 }catch(_){}
 let items=[],list=null,title=null,exit=null,back=null,onBack,onEnd
 let active=false,dirty=false,refreshed=0
 function remember(rid,mode,heard,answer,said){
  if(!heard&&!answer&&!said)return
  let row=turns.find(r=>r.rid===rid)
  if(!row){
   row={rid,mode,heard:'',answer:'',said:''};turns.push(row)
   if(turns.length>12)turns.shift()
  }
  if(heard)row.heard=heard
  if(answer)row.answer=answer
  if(said)row.said=said
  row.lines=null;dirty=true
 }
 function rows(){
  const data=[]
  for(let i=turns.length-1;i>=0;i--){
   const r=turns[i]
   if(!r.lines){
    r.lines=[]
    const channel=r.mode==='live'?'Ao vivo':'Pedido'
    for(const key of ['heard','answer','said']){
     if(!r[key]||key==='said'&&(r.answer===r.said||r.answer.length<65))continue
     r.lines.push({title:(key==='heard'?'Você':key==='said'?'Voz':'Elo')+'  ·  '+channel,body:''})
     for(const text of wrapWords(r[key],22,336))r.lines.push({title:'',body:text})
    }
   }
   for(const line of r.lines)data.push(line)
  }
  if(!data.length)data.push({title:'Conversa',body:''},{title:'',body:active?'Aguardando a primeira fala':'Ainda não há mensagens.'})
  return data
 }
 function add(kind,p){
  const w=createWidget(kind,p);items.push(w);return w
 }
 function draw(now){
  if(!list||!dirty||now-refreshed<220)return
  const data=rows()
  list.setProperty(prop.MORE,{data_array:data,data_count:data.length,on_page:1})
  dirty=false;refreshed=now
 }
 function footer(){
  if(back)deleteWidget(back)
  if(exit)deleteWidget(exit)
  function key(x,w,text,color,bg,cb){
   return createWidget(widget.BUTTON,{x,y:379,w,h:56,radius:28,text,text_size:21,color,
    normal_color:bg,press_color:0x218577,click_func:cb})
  }
  back=key(active?98:152,active?132:176,'Voltar',0x102a2c,0xffcd88,onBack)
  exit=active?key(239,143,'Encerrar',0xffd4e2,0x49273e,onEnd):null
 }
 function state(live,text){
  if(!title)return
  if(active!==live){active=live;footer()}
  title.setProperty(prop.TEXT,text||'Conversa')
 }
 function open(close,stop,live,text){
  onBack=close;onEnd=stop;active=live
  add(widget.FILL_RECT,{x:0,y:0,w:480,h:480,color:0x091b24})
  add(widget.IMG,{x:215,y:13,w:50,h:50,src:'icon.png',auto_scale:true})
  title=add(widget.TEXT,{x:70,y:64,w:340,h:32,text_size:21,color:0x98eee5,text:text||'Conversa',align_h:align.CENTER_H,align_v:align.CENTER_V})
  const data=rows()
  const config={type_id:1,item_height:30,item_bg_color:0x091b24,item_bg_radius:0,
   text_view_count:2,text_view:[
    {x:6,y:0,w:340,h:30,text_size:18,color:0x99dfed,key:'title'},
    {x:6,y:0,w:340,h:30,text_size:22,color:0xf0faf8,key:'body'}
   ]}
  list=add(widget.SCROLL_LIST,{x:64,y:104,w:352,h:258,item_space:0,item_config:[config],item_config_count:1,
   data_array:data,data_count:data.length,snap_to_center:false})
  dirty=false;refreshed=Date.now()
  footer()
 }
 function hide(){
  if(exit)deleteWidget(exit)
  if(back)deleteWidget(back)
  for(let i=items.length-1;i>=0;i--)deleteWidget(items[i])
  items=[];title=list=exit=back=null;active=false
 }
 return {remember,open,hide,draw,state}
}
