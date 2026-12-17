"""Audio exists only in memory. No shell, arbitrary filenames or network protocols."""
import subprocess
import unicodedata
import numpy as np
from zepp_opus import split_packets, to_ogg, packet_samples

class NoSpeech(Exception):
    pass

def convert(data, src, dst):
    return subprocess.run(['ffmpeg','-nostdin','-v','error','-protocol_whitelist','pipe',
                           *src,'-i','pipe:0','-ac','1',*dst,'pipe:1'],
                          input=data,capture_output=True,timeout=6,check=True).stdout

def energy(pcm, hz, step):
    x=np.frombuffer(pcm,dtype='<i2').astype('f')
    hop=hz*step//1000
    x=np.pad(x,(0,-len(x)%hop))
    return np.sqrt(np.mean(x.reshape(-1,hop)**2,axis=1))

def bounds(pcm,hz,margin):
    e=energy(pcm,hz,20)
    if not len(e) or max(e)<90:
        raise NoSpeech
    active=np.flatnonzero(e>max(65,min(320,np.percentile(e,96)*.105)))
    if len(active)<6:
        raise NoSpeech
    return max(0,int(active[0])-margin)*hz//50*2, min(len(pcm),(int(active[-1])+margin+1)*hz//50*2)

def decode(data):
    if not 8<len(data)<=150000:
        raise ValueError('length')
    if not data.startswith(b'OggS'):
        packets=split_packets(data)
        if not packets or sum(packet_samples(p) for p in packets)>20*48000:
            raise ValueError('Opus')
        data=to_ogg(packets)
    pcm=convert(data,['-f','ogg'],['-t','20','-ar','48000','-f','s16le'])
    begin,end=bounds(pcm,48000,8)
    return pcm[begin:end]

def shapes(text):
    letters=unicodedata.normalize('NFD',text.lower())
    result=[]
    for c in letters:
        if c in 'pbm': result.append(11)
        elif c in 'fv': result.append(4)
        elif c in 'kgcq': result.append(7)
        elif c in 'sxzjt': result.append(3)
        elif c in 'ou': result.append(1 if c=='o' else 13)
        elif c in 'ei': result.append(8 if c=='e' else 17)
        elif c=='a': result.append(2)
        elif c.isalpha(): result.append(9)
    return result or [12]

def timeline(pcm,words):
    # Map actual GPT-Live transcript intervals to energy peaks in the trimmed audio.
    # Interpolate approximate Portuguese visemes WITHIN each interval (e.g. Ren-ker).
    e=energy(pcm,24000,40)
    peak=max(110,float(np.percentile(e,92)))
    powers=np.minimum(7,np.rint(7*np.sqrt(e/peak))).astype(int)
    powers[e<max(53,peak*.045)]=0
    keys=[(text,a,b) for text,a,b in words if text.strip() and b>a]
    start=keys[0][1] if keys else 0
    span=max(1,(keys[-1][2]-start) if keys else 0)
    active=np.flatnonzero(powers)
    if not len(active): raise NoSpeech
    first=active[0]; width=active[-1]-first+1
    track=[12]*len(e)
    for text,a,b in keys:
        left=max(0,int(first+width*(a-start)/span))
        right=min(len(track),max(left+1,int(first+width*(b-start)/span)))
        group=shapes(text)
        for i in range(left,right):
            track[i]=group[min(len(group)-1,int((i-left+.5)*len(group)/(right-left)))]
    return ''.join(chr(256+(v*8+int(p) if p else 0)) for v,p in zip(track,powers))

def render(pcm,words):
    start,end=bounds(pcm,24000,4)
    pcm=pcm[start:end]
    if len(pcm)>24*48000: raise ValueError('too long')
    mp3=convert(pcm,['-f','s16le','-ar','24000','-ac','1'],
                ['-ar','24000','-codec:a','libmp3lame','-b:a','40k','-write_xing','0','-f','mp3'])
    return mp3,dict(duration=round(len(pcm)/48),track=timeline(pcm,words))


def pause_status(data):
    # A growing file can end in the middle of a recorder packet.
    packets=split_packets(data)
    if not packets or sum(packet_samples(p) for p in packets)>19*48000:
        return None
    pcm=convert(to_ogg(packets),['-f','ogg'],['-t','19','-ar','16000','-f','s16le'])
    levels=energy(pcm,16000,40)
    if len(levels)<15:return None
    threshold=max(95,min(550,np.percentile(levels,94)*.13),np.percentile(levels,12)*2.3)
    strong=np.flatnonzero(levels>threshold)
    count,edges=np.histogram(strong,bins=np.arange(0,len(levels)+6,5))
    # Several active windows, then at least 880 ms of quiet. Ignore single clicks.
    voice=np.flatnonzero(count>=2)
    if len(voice)<2 or len(strong)<7:return None
    return bool(len(levels)-strong[-1]>22)
