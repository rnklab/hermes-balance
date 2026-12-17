"""A dedicated, subscription-only GPT-Live call via Hermes, never a paid fallback."""
import asyncio
import json
import os
import time
from fractions import Fraction
from unittest.mock import patch
import av
from aiortc import AudioStreamTrack, RTCPeerConnection, RTCConfiguration, RTCSessionDescription
from aiortc.mediastreams import MediaStreamError

PERSONA="""Você é Elo, um assistente de voz no Amazfit Balance. Seu avatar é um pequeno robô com rosto digital e um sinal laranja.
Ao perguntarem seu nome, apresente-se como Elo. Você conversa em português
brasileiro, de forma simpática e breve. Responda em uma frase de até dezoito palavras.
Nesta sessão, só conhece estes dados e a conversa em andamento. Não invente detalhes.
Você não pode pesquisar, consultar arquivos ou executar ações aqui. Se receber tal
pedido, explique essa limitação em voz alta, em vez de ficar em silêncio. Não delegue."""
READER="""Você é a voz do Elo em português brasileiro. Quando chegar uma mensagem
para dizer, leia de forma natural apenas a frase recebida, exatamente como está,
sem introdução ou explicações. Não use ferramentas, não delegue nem invente respostas."""
_lock=asyncio.Lock()

def exchange(sdp,reader):
    if not os.environ.get('HERMES_HOME','').endswith('/profiles/elo'):
        raise PermissionError('profile')
    from speech.voice import live
    voice={'gpt_live':{'voice':'juniper','auth':'subscription','instructions':READER if reader else PERSONA}}
    auth=live._chatgpt_sign_in
    with patch.object(live,'voice_section',lambda:voice),patch.object(live,'_chatgpt_sign_in',lambda read_only:auth(True)):
        c=live._resolve_credentials(voice['gpt_live'],read_only=True)
        if c.preference!='subscription' or len(c.candidates)!=1 or c.candidates[0].kind!='subscription':
            raise PermissionError('subscription')
        a=live.create_webrtc_session(sdp,history=None)
        if a.get('auth_fallback') or a.get('protocol')!='frameless_bidi':
            raise PermissionError('protocol')
        return a['transport']['sdp']

class Mic(AudioStreamTrack):
    def __init__(self):
        super().__init__()
        self.queue=bytearray()
        self.index=0
        self.start=None

    async def recv(self):
        if self.readyState!='live': raise MediaStreamError
        now=time.monotonic()
        if self.start is None: self.start=now
        when=self.start+self.index/48000
        if now-when>.1:
            self.start+=now-when
        else: await asyncio.sleep(max(0,when-now))
        frame=av.AudioFrame(format='s16',layout='mono',samples=960)
        frame.planes[0].update(bytes(self.queue[:1920]).ljust(1920,b'\0'))
        del self.queue[:1920]
        frame.sample_rate=48000
        frame.time_base=Fraction(1,48000)
        frame.pts=self.index
        self.index+=960
        return frame

class Call:
    def __init__(self,reader=False):
        self.pc=RTCPeerConnection(RTCConfiguration(iceServers=[]))
        self.mic=Mic()
        self.pc.addTrack(self.mic)
        self.reader=reader
        self.channel=self.pc.createDataChannel('oai-events')
        self.ready=asyncio.Event()
        self.running=False
        self.closed=False
        self.task=None
        self.channel.on('open',self.ready.set)
        self.channel.on('message',self.event)
        self.pc.on('track',self.track)
        self.touch=time.monotonic()

    async def open(self):
        await self.pc.setLocalDescription(await self.pc.createOffer())
        async with _lock:
            sdp=await asyncio.to_thread(exchange,self.pc.localDescription.sdp,self.reader)
        if self.closed: raise ConnectionError
        await self.pc.setRemoteDescription(RTCSessionDescription(sdp=sdp,type='answer'))
        await asyncio.wait_for(self.ready.wait(),13)
        await asyncio.sleep(.42)

    def event(self,raw):
        try: e=json.loads(raw)
        except (TypeError,ValueError): return
        if not self.running:return
        key=e.get('type')
        item=e.get('item') or {}
        text=item.get('text') or ''
        if key=='input_transcript.added':
            self.heard+=text
            if self.heard.strip(): self.report(self.heard.strip(),None)
        elif key=='output_transcript.added':
            self.words.append((text,e.get('start_ms') or 0,e.get('end_ms') or 0))
            self.said+=text
            self.lastword=time.monotonic()
            if not self.reader and self.said.strip():self.report(self.heard.strip(),self.said.strip())
        elif key=='turn.done': self.done=time.monotonic()
        elif key=='error': self.problem=True
        elif key=='delegation.created' and item.get('target')=='client' and item.get('id'):
            self.append('Diga em português que a pesquisa e as ações externas ainda não estão disponíveis no relógio.',item['id'])

    def append(self,text,delegate=None):
        frame={'type':'session.context.append','channel':'speakable','content':[{'text':text,'type':'input_text'}]}
        if delegate: frame.update(type='delegation.context.append',delegation_item_id=delegate)
        self.channel.send(json.dumps(frame,ensure_ascii=False))

    def track(self,stream):
        if stream.kind=='audio': self.task=asyncio.create_task(self.listen(stream))

    async def listen(self,stream):
        converter=av.AudioResampler(format='s16',layout='mono',rate=24000)
        try:
            while not self.closed:
                for f in converter.resample(await stream.recv()):
                    if not self.running: continue
                    block=f.to_ndarray()
                    if int(block.max())>155 or int(block.min())< -155:
                        self.lastsound=time.monotonic()
                    if len(self.out)<48000*52:
                        self.out.extend(block.tobytes())
        except (MediaStreamError,asyncio.CancelledError):
            pass

    async def turn(self,source,report):
        if self.closed or self.running or self.channel.readyState!='open': raise ConnectionError
        self.heard=self.said=''
        self.words=[]
        self.out=bytearray()
        self.lastword=self.lastsound=self.done=0
        self.problem=False
        self.report=report
        self.running=True
        start=self.touch=time.monotonic()
        try:
            progressive=hasattr(source,'pump')
            if self.reader:
                if len(source.encode())>500: raise ValueError('too long')
                self.append(source)
            elif not progressive:
                self.mic.queue.extend(source)
            while True:
                await asyncio.sleep(.08)
                now=time.monotonic()
                if self.closed or self.problem or self.pc.connectionState in ('failed','closed'):
                    raise ConnectionError
                if progressive and not source.pump(self.mic):
                    start=now
                    continue
                if self.mic.queue: continue
                silent=now-max(self.lastword,self.lastsound)
                if progressive and self.said.strip() and self.lastsound and (
                        (self.done and silent>.42 and now-self.done>.28) or silent>1.55):break
                if (self.said.strip() or self.reader) and self.lastsound and (
                        (self.done and silent>.88 and now-self.done>.55) or silent>2.7):break
                if now-start>32 or (not self.lastsound and now-start>(7 if self.reader else (source.sent if progressive else len(source))/96000+8)):
                    raise TimeoutError
            return self.heard.strip(),self.said.strip(),bytes(self.out),self.words
        finally:
            self.mic.queue.clear()
            self.running=False
            self.touch=time.monotonic()

    async def close(self):
        if self.closed:return
        self.closed=True
        self.mic.queue.clear()
        self.mic.stop()
        if self.task:self.task.cancel()
        await self.pc.close()
