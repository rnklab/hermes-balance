"""One isolated text request to the model configured in Elo's Hermes profile."""
from pathlib import Path
import os
import threading
from urllib.parse import urlparse
import numpy as np
from audio import NoSpeech
from juniper import PERSONA

_model=None
_cpu=threading.Lock()

def transcribe(pcm):
    global _model
    with _cpu:
        if _model is None:
            from faster_whisper import WhisperModel
            path=Path(__file__).resolve().parent/'whisper-small'
            _model=WhisperModel(str(path),device='cpu',compute_type='int8',cpu_threads=3,local_files_only=True)
        samples=np.frombuffer(pcm,dtype='<i2').astype('f')/32768.
        samples=samples[:len(samples)//3*3].reshape(-1,3).mean(axis=1)
        segments,_=_model.transcribe(samples,language='pt',beam_size=1,temperature=0,
                                    condition_on_previous_text=False,chunk_length=int(len(samples)/16000)+2,vad_filter=True,
                                    vad_parameters={'min_silence_duration_ms':480})
        text=' '.join(s.text.strip() for s in segments if s.no_speech_prob<.74 and s.avg_logprob> -1.25).strip()
        if not text: raise NoSpeech
        return text[:700]

def answer(text):
    if not os.environ.get('HERMES_HOME','').endswith('/profiles/elo'): raise PermissionError
    from hermes_cli.config import load_config_readonly
    from speech.voice.live import _chatgpt_sign_in
    from agent.auxiliary_client import CodexAuxiliaryClient,_codex_cloudflare_headers
    from openai import OpenAI
    config=load_config_readonly()['model']
    if config.get('provider')!='openai-codex':raise PermissionError
    model=config['default']
    sign=_chatgpt_sign_in(True)
    if not sign or sign.kind!='subscription':raise PermissionError
    url=urlparse(sign.base_url)
    if url.scheme!='https' or url.hostname!='chatgpt.com':raise PermissionError
    headers=_codex_cloudflare_headers(sign.bearer,base_url=sign.base_url)
    with OpenAI(api_key=sign.bearer,base_url=sign.base_url,default_headers=headers,timeout=31,max_retries=0) as base:
        client=CodexAuxiliaryClient(base,model)
        reply=client.chat.completions.create(model=model,messages=[
            {'role':'system','content':PERSONA+' Responda em texto simples para leitura em voz alta. Sem listas nem formatação.'},
            {'role':'user','content':text}])
        result=' '.join(reply.choices[0].message.content.split())
        if not result:raise ValueError('empty answer')
        return result[:850]
