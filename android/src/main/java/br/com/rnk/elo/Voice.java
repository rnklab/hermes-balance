package br.com.rnk.elo;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.*;
import android.os.*;
import java.util.*;
import org.json.*;

public final class Voice extends Service {
    static volatile String note="Desligada";
    private static final String CH="elo-fala";
    private Control control;
    private final Handler main=new Handler(Looper.getMainLooper());
    private Link active;
    private boolean alive;
    private String sid="",ended="",problem="";
    private long lastPing,started;
    private boolean testing;
    private String issued="",issuedFor="";
    private long expires;
    // A frozen app can receive a burst of old localhost requests on thaw. Never
    // start a live capture from a pending request without a new watch round trip.
    private void invalidate(){issued=issuedFor="";expires=0;}
    static void trace(String s){android.util.Log.i("EloLive",s);}
    private void report(String s){
        trace(s);
        getSharedPreferences("live",MODE_PRIVATE).edit().putString("last",s).apply();
    }
    private final LinkedHashSet<String> cancelled=new LinkedHashSet<>();
    private Notification notification(String title){
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,Home.class),PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,Voice.class).setAction("off"),PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this,CH).setContentTitle("Elo Live").setContentText(title)
            .setSmallIcon(R.drawable.mark).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open)
            .addAction(new Notification.Action.Builder(null,"Desligar",stop).build()).build();
    }
    private String standby(){return "POCO pronto · microfone desligado";}
    private void update(String text){
        note=text;
        if(alive)getSystemService(NotificationManager.class).notify(51,notification(text));
    }
    @Override public void onCreate(){
        super.onCreate();
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CH,"Conversa",NotificationManager.IMPORTANCE_LOW));
    }
    @Override public synchronized int onStartCommand(Intent i,int flags,int id){
        if(i==null||"off".equals(i.getAction())){stopSelf();return START_NOT_STICKY;}
        if(active!=null&&i.getBooleanExtra("test",false))return START_NOT_STICKY;
        if(active!=null)end("Encerrada no POCO");
        invalidate();note=standby();alive=true;
        startForeground(51,notification(note),ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE|ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        if(control==null){
            control=new Control(this);new Thread(control,"EloLocal").start();
            trace("Preparada");
        }
        if(i.getBooleanExtra("test",false))startLink("",true);
        return START_NOT_STICKY;
    }
    private void startLink(String id,boolean synthetic){
        testing=synthetic;
        sid=id;started=lastPing=SystemClock.elapsedRealtime();
        active=new Link(this,synthetic);
        report((synthetic?"Teste":"Ao vivo")+" · POCO");
        update(synthetic?"Testando sem microfone":"Conectando · POCO");
        main.removeCallbacks(tick);main.post(tick);
        new Thread(active,"EloLive").start();
    }
    private final Runnable tick=new Runnable(){
        public void run(){
            synchronized(Voice.this){
                if(!alive)return;
                long now=SystemClock.elapsedRealtime();
                if(active==null)return;
                if(!testing&&now-lastPing>6500)end("Relógio sem contato");
                else if(now-started>(testing?45000:180000))end(testing?"Teste sem resposta":"Tempo encerrado");
                if(active==null)return;
            }
            main.postDelayed(this,400);
        }
    };
    private void revoke(String id){
        cancelled.add(id);
        if(cancelled.size()>64)cancelled.remove(cancelled.iterator().next());
    }
    synchronized JSONObject command(String cmd,String id,String ticket)throws JSONException{
        long now=SystemClock.elapsedRealtime();
        JSONObject r=new JSONObject();
        if(cmd.equals("stop")){
            if(id.equals(issuedFor))invalidate();
            revoke(id);
            if(active!=null&&sid.equals(id)){
                try{if(!testing)r=active.snapshot();}
                finally{end("Encerrada");}
            }
            return r.put("ok",true);
        }
        if(cmd.equals("status"))return r.put("ok",alive).put("phone",true).put("busy",active!=null);
        if(cmd.equals("ready")){
            if(!alive||cancelled.contains(id))return r.put("ok",false).put("error","Conversa encerrada");
            if(active!=null)return r.put("ok",false).put("error","Elo já em uso");
            issuedFor=id;
            issued=UUID.randomUUID().toString();expires=now+3200;
            trace("Controle pronto");
            return r.put("ok",true).put("ticket",issued);
        }
        if(cmd.equals("startphone")||cmd.equals("check")){
            if(!alive||active!=null||cancelled.contains(id)||!issuedFor.equals(id)||now>=expires||issued.isEmpty()||!issued.equals(ticket))
                return r.put("ok",false).put("error","Toque expirou");
            invalidate();
            startLink(id,cmd.equals("check"));
        }
        if(active!=null&&!sid.equals(id))return r.put("ok",false).put("error","Elo já em uso");
        if(active==null||!sid.equals(id))return r.put("ok",false).put("error",id.equals(ended)?problem:"Abra Elo Live");
        lastPing=now;
        return active.snapshot().put("ok",true).put("phone",true);
    }
    synchronized void connected(Link source){
        if(active==source)update("Microfone ativo · POCO");
    }
    synchronized void failed(Link source,String reason){
        if(active==source)end(reason);
    }
    synchronized void failedControl(){
        if(!alive)return;
        report("Falha no controle local");stopSelf();
    }
    private void end(String why){
        if(active!=null){
            ended=sid;problem=why;revoke(sid);
            report((testing?"Teste":"Ao vivo")+" · POCO · "+why);
            main.removeCallbacks(tick);
            Link old=active;active=null;
            old.stop();
        }
        update(standby());
    }
    @Override public synchronized void onDestroy(){
        alive=false;invalidate();main.removeCallbacks(tick);
        if(control!=null)control.close();
        end("Desligada");note="Desligada";
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i){return null;}
}
