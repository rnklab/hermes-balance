// Elo, an original vector puppet for a round 480 px display.
// All parts are drawn from geometry. No reference bitmaps or web fonts are loaded.
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const sharp = require('sharp')
const out = join(__dirname, '../../zepp-app/assets/balance')
mkdirSync(join(out,'ring'), { recursive: true })

const attr = color => color.startsWith('@') ? `url(#${color.slice(1)})` : color
const path = (d,c,s='none',w=1,alpha=1) => `<path d="${d}" fill="${attr(c)}" stroke="${attr(s)}" stroke-width="${w}" opacity="${alpha}" stroke-linecap="round" stroke-linejoin="round"/>`
const oval = (x,y,a,b,c,alpha=1) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${attr(c)}" opacity="${alpha}"/>`
const dot = (x,y,r,c,a) => oval(x,y,r,r,c,a)
const g = (t,art) => `<g transform="${t}">${art}</g>`
const move = (x,y,art) => g(`translate(${x} ${y})`,art)
const flip = (w,art) => g(`translate(${w} 0) scale(-1 1)`,art)
const two = (w,art) => art+flip(w,art)
const line = (d,c,w,a=1) => path(d,'none',c,w,a)
const stops = colors => colors.map((v,i)=>{
 const [color,offset,opacity=1]=v.split(':')
 return `<stop offset="${offset||i/(colors.length-1)}" stop-color="#${color}" stop-opacity="${opacity}"/>`
}).join('')
const radial = (id,x,y,r,...colors) => `<radialGradient id="${id}" cx="${x}" cy="${y}" r="${r}">${stops(colors)}</radialGradient>`
const linear = (id,...colors) => `<linearGradient id="${id}" x2="0" y2="1">${stops(colors)}</linearGradient>`

const defs=[
 linear('porcelain','ffffff','edf2ef:.21','c6d3d7:.68','879aa5:.9','637680'),
 radial('shell',.37,.12,.96,'ffffff','eef3f3:.48','bfccd0:.77','8699a3:.94','71818b'),
 linear('metal','778b96','273741:.26','526772:.84','18262e'),
 linear('jet','384956','0f181f:.48','243541'),
 radial('glass',.52,1.16,1.12,'153132','08151e:.63','0b1420'),
 linear('rim','52636c','b0c4cc:.26','ffffff:.77','b4c5ca'),
 linear('emitter','ffe29b','ff9940:.45','f46625'),
 linear('eye','e5ffff','8bfbec'),
 radial('halo',.5,.5,.5,'39feda:0:.8','27e3d5:.46:.31','27e3d5:1:0'),
 radial('ember',.5,.5,.5,'ffbe64:0:1','ff8525:.42:.52','ff8525:1:0'),
 radial('pool',.50,.5,.5,'1d676b:0:.88','11464f:.61:.48','0f4851:1:0'),
 radial('deep',.48,.35,.72,'113843','091e28','071019'),
 linear('button','17313c','0d212a')
].join('')
const svg=(w,h,art)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w*3}" height="${h*3}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${art}</svg>`
async function png(name,w,h,art){
 const data=await sharp(Buffer.from(svg(w,h,art))).resize(w,h).png({compressionLevel:9}).toBuffer()
 writeFileSync(join(out,name+'.png'),data)
}
const capsule=(x,y,w,h,r,c,stroke='none',sw=1,a=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${attr(c)}" stroke="${attr(stroke)}" stroke-width="${sw}" opacity="${a}"/>`
const mint='#a7fff0'
const speaker=capsule(6,69,36,59,16,'@metal','#08141d',2)
 +capsule(7,75,22,45,11,'@porcelain')+capsule(5,82,8,30,4,'#21343d')
 +line('M8.5 89 V105','#81dfd8',2)+line('M16 78 V115','#fff',2,.85)
const visor='M120 46 C151 46 174 48 185 54 C200 62 202 79 202 95 C202 113 198 127 184 134 C170 141 144 142 120 142 C96 142 70 141 56 134 C42 127 38 113 38 95 C38 79 40 62 55 54 C66 48 89 46 120 46Z'
const shell='M120 21 C152 21 178 23 193 32 Q217 45 217 86 L217 105 C217 147 197 164 157 166 Q120 169 83 166 C43 164 23 147 23 105 L23 86 Q23 45 47 32 C62 23 88 21 120 21Z'
const head=two(240,speaker)
 +path(shell,'@shell','#253b47',2)
 +line('M27 78 Q28 30 81 27 Q126 22 168 28','#fff',3.4,.93)
 +line('M31 129 Q40 157 82 159 Q122 162 158 159 Q198 156 208 129','#657d8b',1.4,.8)
 +path(visor,'#0b151f','@rim',9)
 +path(visor,'@glass','#03111a',4)
 +line('M42 90 Q43 60 63 55 C90 47 157 48 179 55 Q195 61 197 80','#65818b',2,.78)
 +line('M57 130 Q66 138 120 138 Q175 138 184 130','#20404b',1.8)
 +path('M44 95 Q42 62 62 57 Q81 51 116 52 L87 89 Q67 86 44 95Z','#e2f8ff','none',0,.047)
 +two(240,oval(80,88,35,35,'@halo',.18))
 +capsule(104,31,32,5,2.5,'#a4b4bb')+capsule(106,32,28,2,1,'#71858f')
 +two(240,dot(85,34,1.7,'#8095a0'))
 +two(240,line('M63 150 h9 M77 151 h3','#758991',1.6))
// The small off-centre amber receiver is a separate part of the rig.
const beacon=move(11,0,
 line('M33 48 L46 25','#243740',10)+line('M32 46 L45 24','#8899a2',4)
 +g('rotate(26 46 23)',capsule(39,11,14,23,6,'@jet','#15252e',1.3)
  +capsule(39,10,14,17,6,'@emitter')+line('M42 17 V21','#fff1b6',2.2))
 +dot(46,19,15,'@ember',.44)
 +path('M17 51 L19 45 Q21 41 30 41 Q40 41 42 45 L44 53Z','@metal')
 +line('M19 51 L42 53','#dfe7e8',2.3))
function eyes(level){
 return [28,108].map(x=>{
  const h=[30,14,3.4][level]
  const glow=oval(0,0,21,25,'@halo',level===2?.18:.65)
  const pupil=level===2?line('M-8 2 Q0 6 8 2',mint,4):
    capsule(-8.6,-h/2,17.2,h,8.6,'@eye')
  return move(x,29,glow+pupil)
 }).join('')
}
// Mouth shapes on the display follow the 20 audio cues of the watch.
const shapes=[[11,0,5],[6,13,0],[15,14,2],[15,7,1],[12,3,1],[8,5,1],[16,13,2],[12,4,2],[14,10,1],[12,7,1],[14,9,1],[10,0,0],[15,5,2],[6,8,0],[9,12,2],[14,12,2],[13,3,4],[15,7,1],[10,4,3],[11,10,1]]
function lip(i){
 const [w,h,s]=shapes[i]
 const d=h?`M-${w} 0 Q0 ${-h*.33+s} ${w} 0 C${w*.85} ${1.25*h} -${w*.85} ${1.25*h} -${w} 0Z`:`M-${w} 0 Q0 ${s*2} ${w} 0`
 return move(22,10,oval(0,2,22,12,'@halo',.22)+line(d,'#71f5ec',h?4.4:5.7,.24)+line(d,mint,h?3.2:4.6))
}

const chest=capsule(21,9,58,42,15,'@jet')
 +capsule(26,37,48,53,21,'@metal')
 +path('M9 41 Q8 22 31 22 H69 Q92 22 91 41 Q88 85 64 86 H36 Q12 85 9 41Z','@shell','#263d48',2)
 +line('M16 45 Q19 78 38 81 H62 Q80 78 84 45','#ecf0ed',2,.7)
 +capsule(24,40,52,28,14,'@rim')+capsule(25,41,50,25,12,'@glass')
 +[4,9,15,9,4].map((h,i)=>line(`M${36+i*7} ${54-h/2} v${h}`,i===2?'#ff9f4d':mint,3.2)).join('')
 +line('M45 76 h10','#8598a2',2)
const left=g('rotate(19 27 33)',
 capsule(10,9,36,51,17,'@jet','#0d222c',2)
 +capsule(9,12,34,42,16,'@shell','#495d68',1)
 +line('M13 29 Q13 15 26 15','#fff',2.5)
 +line('M14 41 Q24 49 39 42','#839aa4',1.4)
 +capsule(15,27,4,10,2,'#607581')+capsule(15,27,4,6,2,'#ff9b4a'))
const right=flip(54,left)
const sky=dot(178,178,177,'@pool')+oval(178,310,45,5,'#54868e',.19)+oval(178,310,31,2,'#638892',.27)
const button=dot(32,32,31,'#364b56')+dot(32,32,29.75,'@button')
const white='#def4f6'
const chat=button+path('M16 28 Q16 19 25 19 H39 Q48 19 48 28 V34 Q48 43 39 43 H30 L21 49 L22 42 Q16 40 16 34Z','none',white,3)
 +[25,32,39].map(x=>dot(x,31,1.9,white)).join('')
const gear=button+Array.from({length:8},(_,i)=>g(`rotate(${45*i} 32 32)`,line('M32 17 V20',white,5))).join('')
 +dot(32,32,13.7,white)+dot(32,32,10.5,'#142934')+dot(32,32,5,white)
const wave=i=>Array.from({length:9},(_,j)=>{
 const a=2+(10-Math.abs(4-j)*1.75)*(.5+.5*Math.cos((i-j)*2*Math.PI/7))
 return line(`M${10+10*j} ${16-a} v${2*a}`,j===4?'#ff9942':'#8cf8e7',5.6)
}).join('')
const face=head+move(52,58,eyes(0))+move(98,101,lip(0))+move(83,-25,beacon)
const puppet=move(70,134,chest)+face+move(33,142,left)+move(153,142,right)
const preview=dot(162,162,162,'@deep')+g('translate(162 160) scale(1.17) translate(-120 -103)',puppet)
const icon=dot(124,124,124,'@deep')+g('translate(124 124) scale(.96) translate(-120 -84)',face)
async function main(){
 const files=[
  ['sky',356,356,sky],['chest',100,98,chest],['head',240,182,head],['beacon',74,56,beacon],
  ['left',54,66,left],['right',54,66,right],['gear',64,64,gear],['chat',64,64,chat],
  ['icon',248,248,icon],['preview_pt-BR',324,324,preview],['preview_en-US',324,324,preview],
  ...[0,1,2].map(i=>['eyes'+i,136,70,eyes(i)]),
  ...shapes.map((_,i)=>['lip'+i,44,28,lip(i)]),
  ...Array.from({length:7},(_,i)=>['ring/beat_'+i,100,32,wave(i)])
 ]
 for(const row of files)await png(...row)
 console.log(`Elo • ${files.length} PNGs`)
}
main().catch(e=>{console.error(e);process.exitCode=1})
