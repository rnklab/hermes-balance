"""Exercise the private listener with two synthetic turns. Prints timing and assertions only."""
import asyncio,base64,sys,time,uuid,logging
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'server'))
from aiohttp.test_utils import TestServer,TestClient
from service import Gateway
from zepp_opus import split_packets,packet_samples
from wrist import WristInput
from types import SimpleNamespace
from aiohttp import web

async def run():
    clips=Path(sys.argv[1])
    gw=Gateway({'127.0.0.1'},'a'*64)
    identifier=lambda:uuid.uuid4().hex
    sid=identifier()
    async with TestClient(TestServer(gw.app(),host='127.0.0.1'),headers={'Authorization':'Bearer '+'a'*64}) as api:
        async def send(url,data):
            async with api.post(url,json=data) as res:
                assert res.status==200,(url,res.status)
                return await res.json()
        async def get(rid):
            async with api.get('/result/'+rid) as res:
                assert res.status==200
                return await res.json()
        clip=(clips/'fala2.opus').read_bytes()
        w=WristInput()
        mic=SimpleNamespace(queue=bytearray())
        for offset in range(0,len(clip),1370):
            part=clip[offset:offset+1370]
            d=dict(data=base64.b64encode(part).decode(),offset=offset)
            await w.add(d)
            w.pump(mic)
            n=len(mic.queue)
            await w.add(d)
            w.pump(mic)
            assert n==len(mic.queue)
        assert n>0
        await w.add(dict(offset=len(clip),final=True))
        assert w.pump(mic)
        try:await w.add(dict(offset=100000,data='YQ=='))
        except web.HTTPConflict:pass
        else:assert False
        await send('/end',dict(sid=sid))
        assert not (await send('/wrist',dict(rid=identifier(),sid=sid,offset=0)))['ok']
        print('OK partial packets, replay, no duplicate audio, stale start refused',flush=True)

asyncio.run(run())
