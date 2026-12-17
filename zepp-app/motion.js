// Shared rig. Playback starts only after a new file arrives.
// t = seconds since tap or -1. Speech is timed from the current clip, never the wall clock.
const points=[[0,0,0,0,0],[.072,9,2,.12,.17],[.26,-24,-6,1,1],[.46,4,4,.46,.32],[.62,-4,8,.14,.22],[.98,-3,11,.18,.26],[1.48,1,7,.12,.19],[1.86,2,9,.21,.09],[2.16,7,-8,.58,.12],[2.48,1,-10,.56,.18],[2.86,-3,-5,.41,.12],[3,-4,0,.21,.33],[3.20,-11,-4,.32,1],[3.41,-3,1,.23,.58],[3.61,0,-4,.1,.93],[3.91,6,2,.2,.3],[4.17,-2,-2,.14,.26],[4.38,0,-3,.45,.54],[4.68,-7,3,.63,.52],[4.88,-1,5,.28,.22],[5.18,5,1,.17,.12],[5.5,0,0,0,0]]
function smooth(t){t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
function interp(t,keys){
 let i=1
 while(i<keys.length-1&&t>keys[i][0])i++
 let a=keys[i-1],b=keys[i],f=smooth((t-a[0])/(b[0]-a[0]))
 return a.slice(1).map((v,k)=>v+(b[k+1]-v)*f)
}
function lid(t,at){return 1-smooth(Math.abs(t-at)/.111)}
export function pose(t,time){
 let [hop,roll,l,r]=interp(t,points)
 const idle=t<0, look=interp(t,[[0,0,0],[.44,0,0],[.73,4,0],[1.53,1,2],[1.95,0,0],[2.1,-8,-10],[2.55,-8,-10],[2.72,5,-9],[2.96,0,0]])
 const blink=idle?Math.max(lid(time%4.2,.76),lid(time%4.2,3.58)):Math.max(lid(t,.08),lid(t,1.61),lid(t,2.96),lid(t,4.26))
 const slow=Math.sin(time*2.06)
 return {y:hop+6*slow,angle:roll+1.8*Math.sin(time*1.73),l:l+.047*Math.sin(time*2.7),r:r+.049*Math.sin(time*2.7+.4),blink:1-blink,
  x:look[0],dy:look[1],breath:slow,listen:smooth((t-.43)/.26)*(1-smooth((t-1.72)/.38)),thinking:smooth((t-1.93)/.22)*(1-smooth((t-2.78)/.22)),hello:smooth((t-.1)/.09)*(1-smooth((t-.39)/.21))}
}
// [half width, jaw aperture, teeth, smile]. Shape 7 is a small opening for K,
// never a closed-lip P. Hardware chooses the nearest rendered sprite.
const lips=[
 [17,0,0,9],[10,14,0,1],[21,17,0,1],[22,9,1,1],[17,0,1,3],
 [13,6,.05,2],[23,15,.38,1],[16,3,.14,3],[21,11,.48,2],[18,7,.2,3],
 [18,10,.7,2],[18,0,0,1],[20,5,.3,3],[12,9,0,1],[14,14,0,2],
 [20,13,.24,2],[17,2,0,6],[22,7,.6,2],[14,4,0,4],[15,11,.16,1]
]
function blendLip(a,b,f){
 return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f,a[3]+(b[3]-a[3])*f]
}
// Each real recording carries a 40 ms timeline. The upper 5 bits select the
// lip shape, the lower 3 its energy. Blend on the watch between adjacent keys.
function lipAt(ms,method,cues){
 if(ms<0||ms>=cues.duration||!cues.track)return lips[0]
 const t=ms/40, i=Math.floor(t), a=cues.track.charCodeAt(i)-256 || 0
 const b=cues.track.charCodeAt(i+1)-256 || 0
 const power=((a&7)*(1-t+i)+(b&7)*(t-i))/7
 if(method==='volume')return lips[power<.1?0:power<.6?3:2]
 const v=blendLip(lips[a>>3]||lips[0],lips[b>>3]||lips[0],smooth(t-i))
 v[1]*=.68+.47*power
 return v
}
export function mouthAt(ms,method,cues){
 const v=lipAt(ms,method,cues)
 let best=0,dist=1e6
 for(let i=0;i<lips.length;i++){
  const p=lips[i],dx=p[0]-v[0],dy=p[1]-v[1],dt=p[2]-v[2],ds=p[3]-v[3]
  const d=dx*dx+dy*dy*2.4+dt*dt*21+ds*ds*.46
  if(d<dist){best=i;dist=d}
 }
 return best
}
