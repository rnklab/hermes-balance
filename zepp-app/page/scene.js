import { createWidget,deleteWidget,widget,prop } from '@zos/ui'

// Joint targets use seconds, independent of packet arrivals and of the selected FPS.
export function choreography(){
 let last=0,roll=0,left=0,right=0,x=0,dy=0,dx=0,lift=0,nodAt=-1,quietAt=-1,previous=''
 let sparks=[],orb=[],frame=-1,theme=''
 const a=[0xeffffc,0x9bf4d7,0x44d8ba,0x2fa495,0x116c67,0x0a3b3a]
 const b=[0xfff4c0,0xffdf99,0xffa84c,0xe96e28,0x964220,0x4f301e]
 function clear(arr){while(arr.length)deleteWidget(arr.pop())}
 function hide(){clear(sparks);clear(orb);theme='';frame=-1}
 function dot(arr,i,cx,cy,radius,color){
  const p={center_x:Math.round(cx),center_y:Math.round(cy),radius,color}
  if(arr[i])arr[i].setProperty(prop.MORE,p)
  else arr.push(createWidget(widget.CIRCLE,p))
 }
 function effects(now,action,stageLift){
  const preparing=action==='create',busy=preparing||action==='wait'||action==='send'
  if(!busy){if(sparks.length)hide();return}
  const step=Math.floor(now/76)
  if(step===frame&&action===theme)return
  frame=step;theme=action
  const colors=preparing?b:a
  // Two small comets with a fading tail. Nothing is painted across the face.
  for(let j=0;j<2;j++)for(let k=0;k<6;k++){
   const angle=step*(action==='send'?.155:.092)+j*Math.PI-k*.064
   dot(sparks,6*j+k,240+229*Math.cos(angle),240+229*Math.sin(angle),[4,3,3,2,2,1][k],colors[k])
  }
  if(action==='send'){clear(orb);return}
  const p=Math.sin(now*.00235)
  const u=240+51*p,v=296-stageLift-12*(1-p*p)+3*Math.sin(now*.0047)
  const glow=Math.round(1.6*Math.sin(now*.004))
  dot(orb,0,u,v,15+glow,colors[4])
  dot(orb,1,u,v,11+glow,colors[2])
  dot(orb,2,u-1,v-1,6+glow,colors[0])
  dot(orb,3,u-4,v-5,2,0xffffff)
 }
 function pose(now,action,power){
  const t=now*.001,delta=last?Math.min(120,Math.max(0,now-last)):42
  last=now
  // A gap between words should close the lips without lifting the listening hand.
  if(action==='speak'){quietAt=nodAt=-1}
  else if(previous==='speak')quietAt=now
  if(quietAt>=0){
   if(action==='listen'&&now-quietAt<265)action='pause'
   else{nodAt=now;quietAt=-1}
  }
  previous=action
  const breath=Math.sin(t*2.06),pulse=Math.sin(t*2.35)
  let angle=0,l=.03,r=.03,gx=0,gy=0,inward=0,bob=0
  if(action==='listen'){
   angle=5+1.3*Math.sin(1.46*t)
   l=.08+.025*breath;r=.63+.035*breath;gx=2;gy=-1
  }else if(action==='speak'||action==='pause'){
   angle=2.9*Math.sin(1.83*t)+.9*Math.sin(3.1*t)
   l=.14+.09*Math.sin(t*2.3)+.036*power
   r=.15+.09*Math.sin(t*2.3+2)+.04*power
   bob=-1.5*power
  }else if(action==='wait'||action==='create'){
   angle=4*pulse;gx=pulse*5;gy=4;inward=1
   l=.18-.11*pulse;r=.18+.11*pulse
   if(action==='create'){l+=.08;r+=.08;bob=-3}
  }else if(action==='send'){
   angle=-3+.8*breath;l=.29+.065*breath;r=.28-.065*breath;gy=-4
  }
  if(nodAt>=0&&now-nodAt<640&&action!=='speak'){
   const ease=Math.sin(Math.PI*(now-nodAt)/640)
   bob+=6*ease;angle-=2*ease;l*=1-ease;r*=1-ease
  }
  const k=1-Math.exp(-delta/155)
  roll+=(angle-roll)*k;left+=(l-left)*k;right+=(r-right)*k
  x+=(gx-x)*k;dy+=(gy-dy)*k;dx+=(inward-dx)*k;lift+=(bob-lift)*k
  const dist=Math.min(Math.abs(t%4.2-.76),Math.abs(t%4.2-3.58))
  return {angle:roll,y:lift+5*breath,x,dy,blink:dist<.043?0:dist<.082?.5:1,
   l:left,r:right,inward:dx,breath}
 }
 function reset(){last=0;previous='';roll=left=right=x=dy=dx=lift=0;quietAt=nodAt=-1;hide()}
 return {pose,effects,hide,reset}
}
