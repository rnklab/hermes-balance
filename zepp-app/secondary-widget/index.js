import { createWidget,widget,align } from '@zos/ui'
import { launchApp } from '@zos/router'
import { getPackageInfo } from '@zos/app'
SecondaryWidget({
 build(){
  const enter=()=>{const info=getPackageInfo();launchApp({appId:info.appId||(info.app&&info.app.appId),url:'page/index',native:false})}
  createWidget(widget.BUTTON,{x:116,y:54,w:248,h:248,normal_src:'icon.png',press_src:'icon.png',text:'',click_func:enter})
  createWidget(widget.BUTTON,{x:137,y:323,w:206,h:62,text:'Abrir Elo',radius:31,text_size:25,normal_color:0x204355,press_color:0x27807b,color:0xffffff,click_func:enter})
 }
})
