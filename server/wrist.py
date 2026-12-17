"""A growing Zepp recording, once per turn. Keep only a short tail for network jitter."""
import asyncio
import base64
import time
import av
import struct
import numpy as np
from aiohttp import web
from audio import decode, energy, NoSpeech
from zepp_opus import packet_samples

class PacketDecoder:
    """One decoder per utterance. Partial packets stay in the source buffer."""
    def __init__(self):
        self.offset=0
        self.samples=0
        self.codec=None
        self.convert=None
        self.pcm=bytearray()
        self.broken=False

    def read(self,raw):
        if self.broken:raise ValueError('opus')
        try:
            while len(raw)-self.offset>=8:
                n=struct.unpack_from('>I',raw,self.offset)[0]
                if not 1<=n<=1275:raise ValueError('packet')
                end=self.offset+8+n
                if end>len(raw):break
                pkt=raw[self.offset+8:end]
                duration=packet_samples(pkt)
                self.samples+=duration
                if not 0<duration<=5760 or self.samples>20*48000:raise ValueError('length')
                if self.codec is None:
                    self.codec=av.CodecContext.create('opus','r')
                    channels=2 if pkt[0]&4 else 1
                    self.codec.extradata=struct.pack('<8sBBHIhB',b'OpusHead',1,channels,0,16000,0,0)
                    self.convert=av.AudioResampler(format='s16',layout='mono',rate=48000)
                for frame in self.codec.decode(av.Packet(pkt)):
                    for mono in self.convert.resample(frame):
                        self.pcm.extend(mono.to_ndarray().tobytes())
                self.offset=end
        except (av.error.FFmpegError,ValueError,IndexError) as exc:
            self.broken=True
            raise ValueError('opus') from exc
        return bytes(self.pcm)

def unpack(raw,final,decoder):
    if raw.startswith(b'OggS'):
        return (decode(raw),True,False) if final else (b'',False,False)
    pcm=decoder.read(raw)
    if not pcm:
        if final:raise ValueError('opus')
        return b'',False,False
    levels=energy(pcm,48000,40)
    if not len(levels):return b'',False,False
    floor=max(95,min(550,np.percentile(levels,94)*.13),min(620,np.percentile(levels,12)*2.2))
    strong=np.flatnonzero(levels>floor)
    speech=len(strong)>=6
    pause=bool(speech and len(levels)-strong[-1]>17)
    if final and speech:
        pcm=pcm[:(strong[-1]+5)*3840]
    return pcm,speech,pause

class WristInput:
    def __init__(self):
        self.lock=asyncio.Lock()
        self.decoder=PacketDecoder()
        self.raw=b''
        self.voice=self.done=self.pause=False
        self.pcm=b''
        self.sent=0
        self.updated=time.monotonic()

    async def add(self,d):
        try:part=base64.b64decode(d.get('data',''),validate=True)
        except (TypeError,ValueError):raise web.HTTPBadRequest()
        pos=d.get('offset')
        final=d.get('final') is True
        if type(pos)!=int or pos<0 or len(part)>6144 or pos+len(part)>150000:raise web.HTTPBadRequest()
        async with self.lock:
            if pos>len(self.raw) or (pos<len(self.raw) and self.raw[pos:pos+len(part)]!=part):
                raise web.HTTPConflict()
            if pos==len(self.raw) and not self.done and (part or final):
                raw=self.raw+part
                try:
                    pcm,speech,pause=await asyncio.to_thread(unpack,raw,final,self.decoder)
                except NoSpeech:
                    pcm,speech,pause=b'',False,False
                except (ValueError,IndexError):raise web.HTTPBadRequest()
                self.raw,self.pcm=raw,pcm
                self.voice=self.voice or speech
                self.pause,self.done=pause,final
                self.updated=time.monotonic()
            return dict(offset=len(self.raw),speech=self.voice,pause=self.pause,final=self.done)

    def pump(self,mic):
        if time.monotonic()-self.updated>23:raise TimeoutError
        if self.done and not self.voice:raise NoSpeech
        # Begin with enough audio to span a typical Bluetooth round trip.
        if self.voice and (self.done or self.sent or len(self.pcm)>=86400):
            if len(self.pcm)>self.sent:
                mic.queue.extend(self.pcm[self.sent:])
                self.sent=len(self.pcm)
        return self.done
