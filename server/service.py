"""Elo Balance side service. No disk recordings, webhooks, tools or public listener."""
import asyncio
import base64
import binascii
import ipaddress
import hmac
from pathlib import Path
import json
import logging
import os
import re
import subprocess
import time
from aiohttp import web
from audio import decode, render, NoSpeech
import pedido
from juniper import Call
from stream import add_stream
from wrist import WristInput

IDENT=re.compile(r'[a-z0-9-]{8,56}')
CIDR=ipaddress.ip_network('100.64.0.0/10')
def ident(x):
    if not isinstance(x,str) or not IDENT.fullmatch(x): raise web.HTTPBadRequest()
    return x

def response(data):
    return web.json_response(data,dumps=lambda o:json.dumps(o,ensure_ascii=False,separators=(',',':')),
                              headers={'Cache-Control':'no-store'})

class Gateway:
    def __init__(self,allowed,key):
        if not re.fullmatch(r'[0-9a-f]{64}', key):
            raise ValueError('Chave inválida')
        self.auth = ('Bearer ' + key).encode('ascii')
        self.allowed=allowed
        self.jobs={}
        self.closed={}
        self.calls={}
        self.reaper=None
        self.probe=None
        self.semaphore=asyncio.Semaphore(1)

    @web.middleware
    async def guard(self,request,handler):
        if request.remote not in self.allowed or request.headers.get('Origin') or request.headers.get('Sec-Fetch-Site'):
            raise web.HTTPForbidden()
        supplied = request.headers.get('Authorization', '').encode('utf-8', errors='replace')
        if not hmac.compare_digest(supplied, self.auth):
            raise web.HTTPForbidden()
        if request.method=='POST' and request.content_type!='application/json':
            raise web.HTTPUnsupportedMediaType()
        return await handler(request)

    def app(self):
        app=web.Application(middlewares=[self.guard],client_max_size=215000)
        app.add_routes([web.get('/health',self.health),web.post('/probe',self.inspect),web.post('/wrist',self.wrist),web.post('/ask',self.ask),web.post('/end',self.end),
                        web.get('/result/{rid}',self.result),web.get('/audio/{rid}',self.audio)])
        add_stream(app)
        app.on_startup.append(self.start)
        app.on_cleanup.append(self.stop)
        return app

    async def start(self,app):
        self.reaper=asyncio.create_task(self.cleanup())

    async def stop(self,app):
        self.reaper.cancel()
        await asyncio.gather(self.reaper,return_exceptions=True)
        for sid in set(self.calls)|{j['sid'] for j in self.jobs.values()}:
            await self.shutdown(sid)

    async def cleanup(self):
        while True:
            await asyncio.sleep(5)
            now=time.monotonic()
            if self.probe and now-self.probe['at']>23:self.probe=None
            for rid,j in list(self.jobs.items()):
                if now-j['at']>155 and j['task'].done():self.jobs.pop(rid,None)
            for sid,call in list(self.calls.items()):
                if not call.running and now-call.touch>48: await self.shutdown(sid)
            self.closed={k:t for k,t in self.closed.items() if now-t<135}

    async def health(self,req):
        return response({'ok':True,'version':11})

    async def shutdown(self,sid):
        self.closed[sid]=time.monotonic()
        if self.probe and self.probe['sid']==sid:self.probe=None
        for rid,j in list(self.jobs.items()):
            if j['sid']==sid:
                self.jobs.pop(rid,None)
                if not j['task'].done(): j['task'].cancel()
        call=self.calls.pop(sid,None)
        if call:await call.close()

    async def end(self,req):
        data=await self.json(req)
        await self.shutdown(ident(data.get('sid')))
        return response({'ok':True})

    async def json(self,req):
        try:
            data=await req.json()
            if not isinstance(data,dict): raise ValueError()
            return data
        except (ValueError,UnicodeError):raise web.HTTPBadRequest()

    async def inspect(self,req):
        d=await self.json(req)
        rid=ident(d.get('rid'))
        sid=ident(d.get('sid'))
        if sid in self.closed or rid in self.jobs:return response({'ok':False})
        if d.get('offset')==0:self.probe={'sid':sid,'rid':rid,'input':WristInput(),'at':time.monotonic()}
        p=self.probe
        if not p or p['sid']!=sid or p['rid']!=rid:return response({'ok':False})
        p['at']=time.monotonic()
        result=await p['input'].add(dict(d,final=False))
        return response({'ok':True,'speech':result['speech'],'pause':result['pause']})

    async def wrist(self,req):
        d=await self.json(req)
        rid,sid=ident(d.get('rid')),ident(d.get('sid'))
        if sid in self.closed:return response({'ok':False,'error':'Sessão encerrada'})
        j=self.jobs.get(rid)
        if not j:
            if d.get('offset')!=0:raise web.HTTPConflict()
            if len(self.jobs)>=18 or any(not x['task'].done() for x in self.jobs.values()):
                return response({'ok':False,'error':'Elo ocupado'})
            for key in list(self.calls):
                if key!=sid:await self.shutdown(key)
            if sid in self.closed:return response({'ok':False,'error':'Sessão encerrada'})
            stream=WristInput()
            j=dict(sid=sid,mode='wrist',at=time.monotonic(),data={'ok':True,'state':'waiting'},stream=stream)
            self.jobs[rid]=j
            j['task']=asyncio.create_task(self.work(j,stream))
        if j['sid']!=sid or j['mode']!='wrist':raise web.HTTPConflict()
        if j['task'].done() or 'stream' not in j:return response(j['data'])
        ack=await j['stream'].add(d)
        return response(dict(j['data'],**ack))

    async def ask(self,req):
        d=await self.json(req)
        rid=ident(d.get('rid'))
        sid=ident(d.get('sid'))
        mode=d.get('mode')
        if self.probe and self.probe['rid']==rid:self.probe=None
        if mode not in ('live','pedido'): raise web.HTTPBadRequest()
        if sid in self.closed:return response({'ok':False,'error':'Sessão encerrada'})
        if rid in self.jobs:
            job=self.jobs[rid]
            if job['sid']!=sid or job['mode']!=mode:raise web.HTTPConflict()
            return response(job['data'])
        if any(not j['task'].done() for j in self.jobs.values()) or len(self.jobs)>=18:
            return response({'ok':False,'error':'Elo ocupado'})
        if mode=='live' and self.calls and sid not in self.calls:
            for key in list(self.calls):await self.shutdown(key)
        try:
            audio=base64.b64decode(d['audio'],validate=True)
            if not 8<len(audio)<=150000:raise ValueError()
        except (ValueError,binascii.Error,KeyError,TypeError):raise web.HTTPBadRequest()
        j=dict(sid=sid,mode=mode,at=time.monotonic(),data={'ok':True,'state':'waiting'})
        self.jobs[rid]=j
        j['task']=asyncio.create_task(self.work(j,audio))
        return response(j['data'])

    def get(self,request):
        j=self.jobs.get(ident(request.match_info['rid']))
        if not j:raise web.HTTPNotFound()
        return j

    async def result(self,req):
        return response(self.get(req)['data'])

    async def audio(self,req):
        data=self.get(req).get('mp3')
        if not data: raise web.HTTPNotFound()
        return web.Response(body=data,content_type='audio/mpeg',headers={'Cache-Control':'no-store'})

    async def work(self,j,raw):
        data=j['data']
        def report(heard,answer):
            if heard:data['heard']=heard[:700]
            if answer:data.update(answer=answer[:850],state='voicing')
        def fail(msg):
            data.update(ok=False,state='done',audio=False,error=msg)
        sid=j['sid']
        reader=j['mode']=='pedido'
        call=None
        keep=False
        step='opus'
        try:
            async with self.semaphore,asyncio.timeout(90):
                source=raw if j['mode']=='wrist' else await asyncio.to_thread(decode,raw)
                if reader:
                    step='whisper'
                    data['state']='transcribing'
                    heard=await asyncio.to_thread(pedido.transcribe,source)
                    data['state']='waiting'
                    report(heard,None)
                    step='prompt'
                    source=await asyncio.to_thread(pedido.answer,heard)
                    report(heard,source)
                    if len(source.encode())>500:return fail('Resposta no balão')
                step='abrir'
                call=None if reader else self.calls.get(sid)
                if not call:
                    call=Call(reader)
                    await call.open()
                    if not reader:self.calls[sid]=call
                step='voz'
                heard,said,pcm,words=await call.turn(source,report)
                if reader and not said.strip():words=[(source,0,max(1,len(pcm)//48))]
                if not reader:report(heard,said)
                elif said.strip() and said.strip()!=source:data['said']=said[:360]
                if not data.get('heard'):return fail('Repita a pergunta')
                step='mp3'
                j['mp3'],anim=await asyncio.to_thread(render,pcm,words)
                data.update(state='done',audio=True,**anim)
                keep=not reader
        except NoSpeech:
            fail('Não ouvi · tente de novo' if not data.get('answer') else 'Voz · veja o texto')
        except PermissionError:
            fail('Verifique a assinatura')
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            # No exceptions with payloads, raw messages, URLs or credentials go to logs.
            print(j['mode'],step,type(exc).__name__,flush=True)
            fail('Voz · veja o texto' if data.get('answer') else
                 {'opus':'Áudio inválido','whisper':'Falha ao transcrever','prompt':'Hermes indisponível',
                  'abrir':'GPT Live indisponível','voz':'Sem resposta de voz'}.get(step,'Falha na resposta'))
        finally:
            if j.pop('stream',None) is not None:
                raw=None
            print(j['mode'],'elapsed_ms',round((time.monotonic()-j.get('at',time.monotonic()))*1000),
                  'audio' if data.get('audio') else 'no_audio',flush=True)
            if call and not keep:
                if self.calls.get(sid) is call:self.calls.pop(sid,None)
                await call.close()

def addresses():
    info=json.loads(subprocess.check_output(['tailscale','status','--json'],timeout=8))
    host=next(ip for ip in info['Self']['TailscaleIPs'] if ipaddress.ip_address(ip) in CIDR)
    phone=os.environ['ELO_PHONE']
    if not any(str(p.get('OS','')).lower()=='android' and phone in p['TailscaleIPs'] for p in info['Peer'].values()):
        raise ValueError('POCO')
    if ipaddress.ip_address(phone) not in CIDR:raise ValueError('IP')
    return host,phone

if __name__=='__main__':
    logging.disable(logging.CRITICAL)
    host,phone=addresses()
    key = Path(os.environ['ELO_KEY_FILE']).read_text(encoding='ascii').strip()
    web.run_app(Gateway({phone,'127.0.0.1'},key).app(),host=[host,'127.0.0.1'],port=18473,
                print=None,access_log=None,shutdown_timeout=5)
