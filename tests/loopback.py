"""Real WebRTC and WebSocket transport in both directions, with a local audio echo peer."""
import asyncio
import time
from unittest.mock import patch
import numpy as np
from aiohttp import WSMsgType
from aiohttp.test_utils import TestClient,TestServer
from aiortc import RTCPeerConnection, RTCConfiguration, RTCSessionDescription
from service import Gateway

async def main():
    pc=RTCPeerConnection(RTCConfiguration(iceServers=[]))
    loop=asyncio.get_running_loop()
    async def answer(offer):
        @pc.on("track")
        def track(t):
            if t.kind=='audio':pc.addTrack(t)
        @pc.on("datachannel")
        def opened(c):pass
        await pc.setRemoteDescription(RTCSessionDescription(sdp=offer,type="offer"))
        await pc.setLocalDescription(await pc.createAnswer())
        return pc.localDescription.sdp
    def exchange(offer,reader):
        assert not reader
        return asyncio.run_coroutine_threadsafe(answer(offer),loop).result(timeout=6)
    try:
        with patch('juniper.exchange',exchange):
            async with TestClient(TestServer(Gateway({'127.0.0.1'},'a'*64).app()),headers={'Authorization':'Bearer '+'a'*64}) as http:
                async with http.ws_connect('/stream',headers={'X-Elo-Audio':'pcm-v1'}) as ws:
                    ready=await asyncio.wait_for(ws.receive_json(),8)
                    assert ready['event']=='ready'
                    t=time.monotonic()
                    async def play():
                        for n in range(60):
                            f=np.rint(10500*np.sin(2*np.pi*520*(np.arange(320)+320*n)/16000)).astype('<i2')
                            await ws.send_bytes(f.tobytes())
                            await asyncio.sleep(max(0,t+(n+1)*.02-time.monotonic()))
                    sender=asyncio.create_task(play())
                    captured=[]
                    first=None
                    for i in range(25):
                        r=await asyncio.wait_for(ws.receive(),3)
                        assert r.type==WSMsgType.BINARY
                        p=np.frombuffer(r.data,dtype='<i2')
                        if max(p)>500 and first is None:first=time.monotonic()-t
                        captured.extend(p)
                    freq=np.fft.rfftfreq(len(captured),1/24000)[np.argmax(abs(np.fft.rfft(captured)))]
                    assert 510<freq<530 and first is not None and not sender.done()
                    print('PASS: audio returned before upload finished, Hz',freq,'first frame s',round(first,3))
                    await sender
    finally:await pc.close()
asyncio.run(main())
