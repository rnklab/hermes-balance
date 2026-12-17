"""Low-latency voice path. No audio files, MP3 encoder, STT pass or history on disk."""
import asyncio
import json
import time
import av
import numpy as np
from aiohttp import web, WSMsgType
from aiortc.mediastreams import MediaStreamError
from juniper import Call

class Stream(Call):
    def __init__(self):
        super().__init__(reader=False)
        self.tx=asyncio.Queue(maxsize=35)
        self.last_input=self.last_activity=time.monotonic()
        self.last_sound=0
        self.turn_id=1
        self.answered=False
        self.broken=False
        self.last_value=0
        self.last_loud_input=0
        self.wait_first=False
        self.sent_first=False

    def send(self,data):
        try:self.tx.put_nowait(data)
        except asyncio.QueueFull:self.broken=True

    def event(self,raw):
        try: e=json.loads(raw)
        except (ValueError, TypeError):return
        if not self.running:return
        key=e.get('type')
        item=e.get('item') or {}
        if key in ('input_transcript.added','output_transcript.added'):
            side='heard' if key.startswith('input_') else 'answer'
            text=item.get('text')
            if not isinstance(text,str) or not text:return
            self.last_activity=time.monotonic()
            if side=='heard' and self.answered:
                self.turn_id+=1
                self.answered=False
                self.sent_first=False
            if side=='heard' and not self.sent_first:self.wait_first=True
            if side=='answer':self.answered=True
            self.send({'event':side,'turn':self.turn_id,'delta':text[:450]})
        elif key=='error':
            self.broken=True
        elif key=='delegation.created' and item.get('target')=='client' and item.get('id'):
            self.append('Diga em voz alta que a pesquisa e as ações externas ainda não estão disponíveis no relógio.',item['id'])

    def push_pcm(self,frame):
        # 20 ms of 16 kHz mono signed little-endian PCM per frame.
        if len(frame)!=640:raise ValueError('frame')
        self.last_input=time.monotonic()
        x=np.frombuffer(frame,dtype='<i2').astype('f')
        if not self.answered and np.max(np.abs(x))>620:self.last_loud_input=self.last_input
        previous=np.empty_like(x)
        previous[0]=self.last_value
        previous[1:]=x[:-1]
        self.last_value=x[-1]
        resampled=np.stack(((2*previous+x)/3,(previous+2*x)/3,x),axis=1)
        # A broken connection must not replay a backlog after reconnecting.
        if len(self.mic.queue)>96000:raise ConnectionError('delay')
        self.mic.queue.extend(resampled.astype('<i2').tobytes())

    async def listen(self,track):
        converter=av.AudioResampler(format='s16',layout='mono',rate=24000)
        try:
            while not self.closed:
                for f in converter.resample(await track.recv()):
                    if not self.running:continue
                    block=f.to_ndarray()
                    now=time.monotonic()
                    if self.wait_first and (block.max()>300 or block.min() < -300):
                        self.sent_first=True
                        self.wait_first=False
                        if self.last_loud_input and 0<now-self.last_loud_input<20:
                            print('stream approx_voice_gap_ms',round((now-self.last_loud_input)*1000),flush=True)
                    if block.max()>95 or block.min() < -95:
                        self.last_sound=now
                    # Stop forwarding near-silence after the tail of a word.
                    if now-self.last_sound<.24:
                        self.send(block.tobytes())
        except (asyncio.CancelledError,MediaStreamError):
            pass
        finally:
            self.broken=True

    async def write(self,ws):
        while True:
            data=await self.tx.get()
            if isinstance(data,bytes):await ws.send_bytes(data)
            else:await ws.send_json(data)

    async def run(self,ws):
        # Cancel a connection attempt if the phone has already hung up.
        opening=asyncio.create_task(self.open())
        try:
            async with asyncio.timeout(23):
                while not opening.done():
                    try:msg=await ws.receive(timeout=.06)
                    except asyncio.TimeoutError:continue
                    if msg.type!=WSMsgType.BINARY:return
                await opening
        finally:
            if not opening.done():
                opening.cancel()
                await asyncio.gather(opening,return_exceptions=True)
        self.last_input=self.last_activity=start=time.monotonic()
        self.running=True
        await ws.send_json({'event':'ready'})
        writer=asyncio.create_task(self.write(ws))
        try:
            while not self.broken and not writer.done() and self.pc.connectionState not in ('closed','failed'):
                now=time.monotonic()
                if now-start>180 or now-self.last_activity>40 or now-self.last_input>4:break
                try:msg=await ws.receive(timeout=1.0)
                except asyncio.TimeoutError:continue
                if msg.type==WSMsgType.BINARY:self.push_pcm(msg.data)
                else:break
        finally:
            self.running=False
            writer.cancel()
            await asyncio.gather(writer,return_exceptions=True)

def add_stream(app):
    lock=asyncio.Lock()

    async def connect(req):
        if req.headers.get('X-Elo-Audio')!='pcm-v1':raise web.HTTPForbidden()
        if lock.locked():raise web.HTTPConflict()
        async with lock:
            ws=web.WebSocketResponse(max_msg_size=1024,compress=False,heartbeat=10)
            await ws.prepare(req)
            call=Stream()
            try:
                await call.run(ws)
            except (ConnectionError,asyncio.CancelledError):pass
            except Exception as exc:
                print('stream',type(exc).__name__,flush=True)
                if not ws.closed:await ws.send_json({'event':'error','stage':'voice'})
            finally:
                await call.close()
                await ws.close()
            return ws
    app.router.add_get('/stream',connect)
