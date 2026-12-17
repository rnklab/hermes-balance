"""In-process voice relay tests. No network provider, device, login or microphone."""
import unittest
from pathlib import Path
import asyncio
import json
import numpy as np
from unittest.mock import patch
from aiohttp.test_utils import TestServer,TestClient
from aiohttp import WSMsgType, WSServerHandshakeError
from stream import Stream
from service import Gateway

async def fake_open(self):
    async def frame():
        while not self.mic.queue:await asyncio.sleep(.001)
        assert len(self.mic.queue)==1920
        samples=np.frombuffer(self.mic.queue,dtype='<i2')
        assert int(samples[2])==1234 and int(samples[-1])==1234
        for key,value in [('input','meu número'),('output','é vinte'),('input','e mais dois?')]:
            self.event(json.dumps({'type':key+'_transcript.added','item':{'text':value}}))
        self.send(bytes(960))
    self.task=asyncio.create_task(frame())

class Streaming(unittest.IsolatedAsyncioTestCase):
    async def test_key(self):
        with self.assertRaises(ValueError):
            Gateway({'127.0.0.1'}, '')
        app = Gateway({'127.0.0.1'}, 'a'*64).app()
        async with TestClient(TestServer(app)) as http:
            for path in ('/health','/audio/sample-123','/result/sample-123'):
                async with http.get(path) as response:
                    self.assertEqual(response.status, 403)
            async with http.post('/ask', json={}) as response:
                self.assertEqual(response.status, 403)
            headers = {'Authorization':'Bearer '+'a'*64}
            async with http.get('/health', headers=headers) as response:
                self.assertEqual(response.status, 200)

    async def test_stream(self):
        headers={'X-Elo-Audio':'pcm-v1'}
        with patch.object(Stream,'open',fake_open):
            g=Gateway({'127.0.0.1'},'a'*64)
            async with TestClient(TestServer(g.app()),headers={'Authorization':'Bearer '+'a'*64}) as http:
                for h in ({},{**headers,'Origin':'https://example.org'},{**headers,'Authorization':'Bearer wrong'}):
                    with self.assertRaises(WSServerHandshakeError) as err:await http.ws_connect('/stream',headers=h)
                    self.assertEqual(err.exception.status,403)
                async with http.ws_connect('/stream',headers=headers) as ws:
                    self.assertEqual(await ws.receive_json(),{'event':'ready'})
                    with self.assertRaises(WSServerHandshakeError) as err:await http.ws_connect('/stream',headers=headers)
                    self.assertEqual(err.exception.status,409)
                    await ws.send_bytes(np.full(320,1234,dtype='<i2').tobytes())
                    observed=[await asyncio.wait_for(ws.receive_json(),1) for _ in range(3)]
                    self.assertEqual([d['turn'] for d in observed],[1,1,2])
                    self.assertEqual([d['event'] for d in observed],['heard','answer','heard'])
                    self.assertEqual(len(await ws.receive_bytes()),960)
                self.assertFalse(g.jobs)

    async def test_limit_and_stop(self):
        call=Stream()
        try:
            with self.assertRaises(ValueError):call.push_pcm(bytes(639))
            for i in range(51):call.push_pcm(bytes(640))
            with self.assertRaises(ConnectionError):call.push_pcm(bytes(640))
            await call.close()
            self.assertTrue(call.closed)
        finally:await call.close()

if __name__=='__main__':unittest.main()
