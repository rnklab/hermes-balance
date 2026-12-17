"""Render README media locally from the watch simulator. No account or network."""
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'docs' / 'media'
FPS = 12
# These are viewing times, not measurements of the service.
SCENES = [
    ('idle', 23, 'Elo no pulso', 'Toque no robô para ver um aceno. Segure para falar.'),
    ('rec', 30, 'Faça a pergunta', '“Quanto tempo a luz do Sol leva até a Terra?”'),
    ('send', 19, 'Envie pelo Zepp', 'O celular leva a gravação até o seu servidor.'),
    ('wait', 23, 'O Elo pensa', 'O Hermes recebe a pergunta transcrita.'),
    ('create', 23, 'A voz ganha forma', 'O servidor prepara o som e os movimentos da boca.'),
    ('play', 35, 'Ouça no pulso', '“Cerca de oito minutos e vinte segundos.”'),
    ('chat', 36, 'Releia a conversa', 'Toque em Texto para ver a pergunta e a resposta.'),
]
SKIN = """
body{margin:0;padding:0;display:block;min-height:0;background:#081b25;color:#eefdfb;
     font-family:'Segoe UI',system-ui,sans-serif;overflow:hidden}
nav{display:none}
main{margin:0;position:absolute;display:block;max-width:none;width:100%;padding:0}
#case{position:absolute;width:376px;top:24px;left:30px;box-shadow:0 0 0 1px #627987,0 5px 12px #04141d}
#case::before{content:'';position:absolute;inset:-10px;border-radius:50%;border:1px solid #25434f}
#copy{position:absolute;inset:0 32px 0 449px}
#brand{display:flex;align-items:center;gap:12px;position:absolute;top:57px;color:#9de9db;
       font-size:15px;letter-spacing:2.5px;font-weight:700}
#unit{display:flex;align-items:center;gap:3px}#unit i{width:4px;border-radius:2px;background:#8aebdc;height:12px}
#unit i:nth-child(2){height:23px}#unit i:nth-child(3){height:17px;background:#ffb45f}
#title{position:absolute;top:126px;font-size:38px;letter-spacing:-1.4px;font-weight:650;line-height:1.15}
#desc{position:absolute;top:189px;color:#c5dddf;font-size:24px;line-height:1.34;letter-spacing:-.28px}
#steps{display:flex;position:absolute;top:323px;gap:5px;width:100%}
#steps i{height:4px;border-radius:3px;flex:1}
#meta{position:absolute;top:343px;display:flex;font-size:16px;line-height:1.3;color:#b0cbd3;width:100%;justify-content:space-between}
#counter{font-weight:600;font-variant-numeric:tabular-nums;color:#ffc076}
"""
COPY = """
<section id="copy">
 <div id="brand"><span id="unit"><i></i><i></i><i></i><i></i></span>RNK LAB</div>
 <div id="title"></div><div id="desc"></div><div id="steps"></div>
 <div id="meta"><div>Simulação · Amazfit Balance</div><div id="counter"></div></div>
</section>
"""
# A frozen clock gives both mouths the same cue, independent of capture speed.
CLOCK = """
let stamp=420000
Date.now=()=>stamp
window.setInterval=()=>0
window.setTimeout=()=>0
"""
FRAME = """({key,ms,index,count,title,desc,start})=>{
 stamp=420000+ms
 if(start){
   demo(key,true)
   if(key==='idle')hello=stamp-50
   document.getElementById('title').textContent=title
   document.getElementById('desc').textContent=desc
   document.getElementById('counter').textContent='0'+(index+1)+'  /  0'+count
   document.getElementById('steps').innerHTML=Array.from({length:count},(_,i)=>
      '<i style="background:'+(i<index?'#87e6d7':i===index?'#ffb667':'#30505b')+'"></i>').join('')
 }
 paint()
 if(wave)wave.e.src=sprites['ring/beat_'+(Math.round(ms*0.012)%7)+'.png']
}"""
DUET = """
#copy,main{display:none}
.view{position:absolute;top:54px;width:392px;height:235px;overflow:hidden;border-radius:28px;
      background:#07131c;border:1px solid #29454f}
.view>div{position:absolute;top:-61px;left:-69px}
.view img{position:absolute}
.tag{position:absolute;top:7px;width:392px;text-align:center;font-weight:600;font-size:27px;color:#9cebdd}
#baseline{position:absolute;top:300px;left:0;width:100%;text-align:center;font-size:21px;color:#c5dddf}
"""
PAIR = """i=>{
 const box=document.createElement('div')
 box.innerHTML='<div class="tag">Fonemas</div><div class="view"><div></div></div>'
 const x=i===0?20:428
 for(const el of box.children)el.style.left=x+'px'
 box.firstChild.textContent=i===0?'Fonemas':'Volume'
 document.body.appendChild(box)
 if(i===1)document.body.insertAdjacentHTML('beforeend','<div id="baseline">Mesma frase · Mesma intensidade · Simulação</div>')
}"""
POSE = """t=>{
 stamp=420000+t
 if(t===0)demo('phoneme',true)
 paint()
 document.querySelectorAll('.view>div').forEach((slot,i)=>{
  const lip=mouthAt(t,i?'volume':'phoneme',sampleCues)
  const elems=['chest','head','eyes','lip','beacon'].map(k=>parts[k].obj.e.cloneNode())
  elems[3].src=sprites['lip'+lip+'.png']
  slot.style.transformOrigin='0 0'
  slot.style.transform='scale(1.105)'
  slot.replaceChildren(...elems)
 })
}"""


def encode(folder, name):
    subprocess.run([
        'ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS),
        '-i', str(folder / '%04d.png'), '-filter_complex',
        '[0:v]split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
        '-loop', '0', '-map_metadata', '-1', str(OUTPUT / name)
    ], check=True)


def render(browser):
    doc = (ROOT / 'demo.html').read_text(encoding='utf8')
    (OUTPUT.parent / 'elo-0.11.0.html').write_text(doc, encoding='utf8', newline='\n')
    doc = doc.replace('</style>', SKIN + '</style>').replace('<script>', COPY + '<script>' + CLOCK)
    page = browser.new_page(viewport={'width': 840, 'height': 424}, offline=True)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.set_content(doc)
    page.evaluate('resize()')
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        frame = 0
        for index, (key, frames, title, desc) in enumerate(SCENES):
            for step in range(frames):
                page.evaluate(FRAME, dict(key=key, ms=round(frame*1000/FPS), index=index,
                                          count=len(SCENES), title=title, desc=desc, start=step == 0))
                page.screenshot(path=folder / f'{frame:04d}.png')
                frame += 1
        encode(folder, 'elo.gif')
    # Keep simulator screenshots at the watch resolution.
    page.set_viewport_size({'width': 520, 'height': 520})
    page.add_style_tag(content='#copy{display:none}#case{width:500px;top:10px;left:10px}')
    page.evaluate('resize()')
    for state, name in [('choose','audio'), ('settings','ajustes'), ('chat','texto')]:
        page.evaluate('key=>{demo(key);paint()}',state)
        page.screenshot(path=OUTPUT / (name+'.png'))
    page.evaluate("demo('idle')")
    page.set_viewport_size({'width': 840, 'height': 344})
    page.add_style_tag(content=DUET)
    for index in [0, 1]:
        page.evaluate(PAIR, index)
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        for frame in range(39):
            page.evaluate(POSE, round(frame*1000/FPS))
            page.screenshot(path=folder / f'{frame:04d}.png')
        encode(folder, 'boca.gif')
    if errors:
        raise RuntimeError(errors[0])
    page.close()


if __name__ == '__main__':
    OUTPUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(['node', 'tests/preview.mjs'], cwd=ROOT, check=True)
    with sync_playwright() as pw:
        chromium = pw.chromium.launch()
        render(chromium)
        chromium.close()
