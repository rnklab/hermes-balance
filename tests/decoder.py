"""Offline pipeline comparison. This test never contacts a model or personal service."""
from pathlib import Path
from time import perf_counter
import sys, base64, asyncio
from types import SimpleNamespace
import numpy as np
import av
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'server'))
from audio import convert
from zepp_opus import split_packets,to_ogg
from wrist import PacketDecoder,WristInput
from aiohttp.test_utils import TestClient,TestServer
from service import Gateway

async def main():
    folder=Path(sys.argv[1])
    async with TestClient(TestServer(Gateway({'127.0.0.1'},'a'*64).app(),host='127.0.0.1'),headers={'Authorization':'Bearer '+'a'*64}) as http:
        for n in (1,2,3):
            raw=(folder/('fala%d.opus'%n)).read_bytes()
            expected=convert(to_ogg(split_packets(raw)),['-f','ogg'],['-t','20','-ar','48000','-f','s16le'])
            begin=perf_counter()
            w=WristInput()
            mic=SimpleNamespace(queue=bytearray())
            chunks=0
            for p in range(0,len(raw),972):
                d={'offset':p,'data':base64.b64encode(raw[p:p+972]).decode()}
                await w.add(d)
                w.pump(mic)
                chunks+=1
            elapsed=round(1000*(perf_counter()-begin),2)
            a=np.frombuffer(expected,'<i2').astype('f')
            b=np.frombuffer(w.pcm,'<i2').astype('f')
            assert a.shape==b.shape and np.max(np.abs(a-b))<=2
            assert len(mic.queue)==len(expected)
            begin=perf_counter()
            for p in range(972,len(raw)+972,972):
                prefix=raw[:p]
                convert(to_ogg(split_packets(prefix)),['-f','ogg'],['-t','20','-ar','48000','-f','s16le'])
            old=round(1000*(perf_counter()-begin),2)
            for p in range(0,len(raw),972):
                d={'rid':'recording-%d'%n,'sid':'utterance-%d'%n,'offset':p,'data':base64.b64encode(raw[p:p+972]).decode()}
                async with http.post('/probe',json=d) as res:
                    assert res.status==200
                    ack=await res.json()
                    assert ack['ok']
            assert ack['speech'] and ack['pause'],ack
            print('clip',n,'chunks',chunks,'old_ms',old,'new_ms',elapsed,'max_diff',np.max(np.abs(a-b)),'pause_ok',flush=True)
    for bad in [b'\xff'*10, bytes(20)]:
        try:PacketDecoder().read(bad)
        except ValueError:pass
        else:raise AssertionError('invalid packet')
asyncio.run(main())
