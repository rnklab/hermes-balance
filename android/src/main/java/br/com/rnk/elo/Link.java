package br.com.rnk.elo;
import android.annotation.SuppressLint;
import android.media.*;
import android.media.audiofx.AcousticEchoCanceler;
import android.os.SystemClock;
import java.io.IOException;
import java.util.concurrent.*;
import okhttp3.*;
import okio.ByteString;
import org.json.*;

final class Link extends WebSocketListener implements Runnable {
    private static final OkHttpClient CLIENT=new OkHttpClient.Builder()
        .connectTimeout(6,TimeUnit.SECONDS).readTimeout(0,TimeUnit.SECONDS)
        .pingInterval(6,TimeUnit.SECONDS).retryOnConnectionFailure(false).followRedirects(false).build();
    private static final Object AUDIO_LOCK=new Object();
    private final Voice service;
    private final boolean synthetic;
    private volatile String phase="Iniciando";
    private volatile long firstAudio,firstText;
    private void phase(String s){phase=s;Voice.trace(s);}
    private volatile boolean stopped,ready,recording;
    private final ArrayBlockingQueue<byte[]> playback=new ArrayBlockingQueue<>(21);
    private volatile WebSocket socket;
    private final CountDownLatch opened=new CountDownLatch(1);
    private String heard="",answer="";
    private int turn=0,revision=0;
    private volatile long soundAt=0;
    private volatile int level;
    private volatile String reason="Sessão encerrada";
    Link(Voice owner,boolean test){service=owner;synthetic=test;}
    synchronized JSONObject snapshot()throws JSONException{
        long age=SystemClock.elapsedRealtime()-soundAt;
        boolean speaking=soundAt!=0&&age<150;
        JSONObject o=new JSONObject().put("state",!recording?"link":speaking?"speaking":"listen")
            .put("phase",phase).put("age",speaking?age:0).put("level",speaking?level:0).put("turn",turn).put("revision",revision);
        if(turn>0)o.put("heard",heard).put("answer",answer);
        return o;
    }
    void stop(){
        stopped=true;
        opened.countDown();
        WebSocket s=socket;
        if(s!=null)s.cancel();
        playback.clear();
    }
    void failure(String text){
        if(stopped)return;
        Voice.trace("Fim · "+text);reason=text;
        stop();
    }
    @Override public void onFailure(WebSocket ws,Throwable t,Response r){if(!stopped)Voice.trace(t.getClass().getSimpleName()+" http="+(r==null?0:r.code()));failure(r!=null&&r.code()==409?"Sessão ocupada":"Confira o Tailscale");}
    @Override public void onClosing(WebSocket ws,int code,String why){failure("Conversa encerrada");}
    @Override public void onMessage(WebSocket ws,ByteString bytes){
        if(stopped||bytes.size()>8192)return;
        byte[] pcm=bytes.toByteArray();
        if(synthetic){
            if(firstAudio==0&&peak(pcm)>250)firstAudio=SystemClock.elapsedRealtime();
            return;
        }
        if(!playback.offer(pcm))failure("Áudio atrasado");
    }
    @Override public synchronized void onMessage(WebSocket ws,String raw){
        if(stopped)return;
        try{
            JSONObject e=new JSONObject(raw);String key=e.getString("event");
            if("ready".equals(key)){phase("Voz conectada");ready=true;opened.countDown();return;}
            if("error".equals(key)){failure("Confira GPT Live");return;}
            if(!key.equals("heard")&&!key.equals("answer"))return;
            int n=e.getInt("turn");
            if(n!=turn){turn=n;heard="";answer="";}
            if(key.equals("heard"))heard+=e.getString("delta");else answer+=e.getString("delta");
            if(heard.length()>500)heard=heard.substring(0,500);
            if(answer.length()>760)answer=answer.substring(0,760);
            if(firstText==0&&!answer.trim().isEmpty())firstText=SystemClock.elapsedRealtime();
            revision++;
        }catch(JSONException e){failure("Evento de voz inválido");}
    }
    static boolean rightDevice(AudioDeviceInfo d,boolean output){
        if(d==null)return false;
        int t=d.getType();
        return t==(output?AudioDeviceInfo.TYPE_BUILTIN_SPEAKER:AudioDeviceInfo.TYPE_BUILTIN_MIC);
    }
    static boolean selected(AudioManager am,AudioDeviceInfo d){
        AudioDeviceInfo current=am.getCommunicationDevice();
        return current!=null&&current.getId()==d.getId();
    }
    private static int peak(byte[] data){
        int p=0;
        for(int i=0;i+1<data.length;i+=2)p=Math.max(p,Math.abs((int)(short)((data[i]&255)|(data[i+1]<<8))));
        return p;
    }
    // No AudioRecord is constructed in this path. Never play the answer during a check.
    private void check(AudioManager am,AudioDeviceInfo route)throws InterruptedException{
        try(java.io.InputStream clip=service.getAssets().open("pergunta.pcm")){
            phase("Frase de teste");
            long at=SystemClock.elapsedRealtime(),end=0;
            byte[] frame=new byte[640];
            while(!stopped){
                if(!selected(am,route)){reason="Saída desconectada";return;}
                java.util.Arrays.fill(frame,(byte)0);
                if(end==0)for(int pos=0;pos<frame.length;){
                    int n=clip.read(frame,pos,frame.length-pos);
                    if(n<0){end=SystemClock.elapsedRealtime();break;}
                    pos+=n;
                }
                if(end!=0&&firstText!=0&&firstAudio!=0){
                    reason="Voz e texto recebidos · "+Math.max(0,firstAudio-end)+" ms";
                    return;
                }
                if(end!=0&&SystemClock.elapsedRealtime()-end>11000){reason="Sem retorno de voz";return;}
                if(socket.queueSize()>19200||!socket.send(ByteString.of(frame))){reason="Rede lenta";return;}
                at+=20;
                Thread.sleep(Math.max(1,at-SystemClock.elapsedRealtime()));
            }
        }catch(IOException e){reason="Frase indisponível";}
    }
    private void play(AudioTrack speaker,AudioManager am,AudioDeviceInfo route){
        try{
            byte[] quiet=new byte[960];
            while(!stopped){
                byte[] data=playback.poll();
                if(data==null)data=quiet;
                if(!selected(am,route)||!rightDevice(speaker.getRoutedDevice(),true)){
                    failure("Saída desconectada");return;
                }
                int peak=peak(data);
                if(peak>190){
                    long now=SystemClock.elapsedRealtime();
                    int envelope=Math.min(7,1+peak/860);
                    level=now-soundAt>100?envelope:Math.max(envelope,level-1);
                    soundAt=now;
                }
                int pos=0;
                while(pos<data.length&&!stopped){
                    int n=speaker.write(data,pos,data.length-pos,AudioTrack.WRITE_BLOCKING);
                    if(n<=0){failure("Erro no som");return;}
                    pos+=n;
                }
            }
        }catch(RuntimeException e){failure("Erro no som");}
    }
    @Override public void run(){
        try{synchronized(AUDIO_LOCK){connect();}}
        catch(RuntimeException e){Voice.trace(e.getClass().getSimpleName());reason="Falha de áudio";}
        service.failed(this,reason);
    }
    @SuppressLint("MissingPermission")
    private void connect(){
        AudioManager am=service.getSystemService(AudioManager.class);
        AudioRecord recorder=null;AudioTrack speaker=null;Thread output=null;
        AcousticEchoCanceler echo=null;
        AudioFocusRequest focus=null;
        boolean configured=false;
        int oldMode=am.getMode();
        try{
            if(stopped)return;
            if(oldMode!=AudioManager.MODE_NORMAL){reason="Áudio em uso";return;}
            AudioDeviceInfo chosen=null;
            phase("Som do POCO");
            for(AudioDeviceInfo d:am.getAvailableCommunicationDevices())if(d.getType()==AudioDeviceInfo.TYPE_BUILTIN_SPEAKER){chosen=d;break;}
            if(chosen==null){reason="Confira o som do POCO";return;}
            final AudioDeviceInfo route=chosen;
            AudioAttributes attrs=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
            focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setAudioAttributes(attrs).setOnAudioFocusChangeListener(n->{if(n<0)failure("Áudio em uso");}).build();
            if(am.requestAudioFocus(focus)!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED){reason="Áudio em uso";return;}
            configured=true;am.setMode(AudioManager.MODE_IN_COMMUNICATION);
            if(!am.setCommunicationDevice(route)){reason="Som do POCO ocupado";return;}
            phase("Conectando à VPS");
            Request req=new Request.Builder().url(BuildConfig.ORIGIN.replace("http://","ws://")+"/stream")
                .header("Authorization","Bearer "+BuildConfig.SERVER_KEY)
                .header("X-Elo-Audio","pcm-v1").build();
            socket=CLIENT.newWebSocket(req,this);
            long until=SystemClock.elapsedRealtime()+5200;
            while(!stopped&&!selected(am,route)&&SystemClock.elapsedRealtime()<until)Thread.sleep(45);
            if(stopped)return;
            if(!selected(am,route)){reason="Sem rota de áudio";return;}
            if(!opened.await(23,TimeUnit.SECONDS)){reason="GPT Live demorou";return;}
            if(stopped||!ready)return;
            if(!selected(am,route)){reason="Saída desconectada";return;}
            phase("Conferindo saída");
            int outMin=AudioTrack.getMinBufferSize(24000,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_16BIT);
            int inMin=AudioRecord.getMinBufferSize(16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT);
            speaker=new AudioTrack.Builder().setAudioAttributes(attrs)
                .setAudioFormat(new AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(24000).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setBufferSizeInBytes(Math.max(3840,outMin)).setTransferMode(AudioTrack.MODE_STREAM).build();
            speaker.setPreferredDevice(route);
            speaker.play();
            byte[] warmup=new byte[Math.max(3840,outMin)];
            if(speaker.write(warmup,0,warmup.length)<=0){reason="Erro no som";return;}
            long warmLimit=SystemClock.elapsedRealtime()+1800;
            while(!stopped&&!rightDevice(speaker.getRoutedDevice(),true)){
                if(SystemClock.elapsedRealtime()>warmLimit||speaker.write(warmup,0,960)<=0){reason="Confira a saída";return;}
            }
            if(stopped)return;
            final AudioTrack track=speaker;
            output=new Thread(()->play(track,am,route),"EloSpeaker");output.start();
            if(synthetic){check(am,route);return;}
            phase("Microfone");
            if(stopped||!selected(am,route))return;
            recorder=new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION,16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,Math.max(3840,inMin*2));
            if(recorder.getState()!=AudioRecord.STATE_INITIALIZED){reason="Microfone indisponível";return;}
            if(AcousticEchoCanceler.isAvailable()){
                echo=AcousticEchoCanceler.create(recorder.getAudioSessionId());
                if(echo!=null)echo.setEnabled(true);
            }
            if(stopped)return;
            recorder.startRecording();
            if(recorder.getRecordingState()!=AudioRecord.RECORDSTATE_RECORDING){reason="Confira o microfone";return;}
            byte[] frame=new byte[640];
            long routeWait=SystemClock.elapsedRealtime()+1800;
            while(!stopped&&(!rightDevice(recorder.getRoutedDevice(),false)||!rightDevice(speaker.getRoutedDevice(),true))){
                if(SystemClock.elapsedRealtime()>routeWait){reason="Confira a rota de voz";return;}
                if(recorder.read(frame,0,frame.length)<0){reason="Microfone ocupado";return;}
            }
            if(stopped)return;
            recording=true;phase("Ouvindo");service.connected(this);
            while(!stopped){
                int pos=0;
                while(pos<frame.length&&!stopped){
                    int len=recorder.read(frame,pos,frame.length-pos,AudioRecord.READ_BLOCKING);
                    if(len<=0){reason="Falha no microfone";return;}
                    pos+=len;
                }
                if(stopped)break;
                if(!selected(am,route)||!rightDevice(recorder.getRoutedDevice(),false)){reason="Microfone desconectado";return;}
                if(socket.queueSize()>19200||!socket.send(ByteString.of(frame))){reason="Rede lenta";return;}
            }
        }catch(InterruptedException e){Thread.currentThread().interrupt();}
        catch(RuntimeException e){Voice.trace(phase+" "+e.getClass().getSimpleName());
            reason="Confira o áudio";}
        finally{
            stop();
            if(output!=null){output.interrupt();try{output.join(280);}catch(InterruptedException ignored){Thread.currentThread().interrupt();}}
            if(recorder!=null){try{recorder.stop();}catch(RuntimeException ignored){}recorder.release();}
            if(echo!=null)echo.release();
            if(speaker!=null){try{speaker.pause();speaker.flush();}catch(RuntimeException ignored){}speaker.release();}
            if(configured)am.clearCommunicationDevice();
            if(configured)am.setMode(oldMode);
            if(focus!=null)am.abandonAudioFocusRequest(focus);
        }
    }
}
