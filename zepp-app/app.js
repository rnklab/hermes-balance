import { BaseApp } from '@zeppos/zml/base-app'
import { rmSync } from '@zos/fs'
App(BaseApp({
  globalData:{},
  onCreate(){},
  onReceivedFile(file) {
    if(!file || !file.on) return
    file.on('change',ev=>{
      if(ev.data && ev.data.readyState==='transferred' && file.params && file.params.kind==='elo'){
        const fn=this.globalData.receive
        if(fn && fn(file.params.rid,file.filePath)) return
        try { rmSync({path:file.filePath.replace(/^data:\/\//,'')}) } catch(e) {}
      }
    })
  },
  onDestroy(){}
}))
