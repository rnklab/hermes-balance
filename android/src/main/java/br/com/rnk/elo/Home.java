package br.com.rnk.elo;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.Gravity;
import android.widget.*;
import java.util.*;

public final class Home extends Activity {
    final Handler main=new Handler(Looper.getMainLooper());
    TextView status, report;
    boolean check=false;
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private LinearLayout root;
    private TextView label(String s,int size,int color,boolean bold,int top){
        TextView t=new TextView(this);
        t.setText(s);t.setTextSize(size);t.setTextColor(color);
        if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setGravity(Gravity.CENTER);t.setLineSpacing(dp(2),1);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);
        p.topMargin=dp(top);
        root.addView(t,p);
        return t;
    }
    private void button(String s,boolean primary,Runnable task){
        TextView b=label(s,17,primary?0xff171127:0xffe2ddff,true,13);
        b.setPadding(dp(8),dp(17),dp(8),dp(17));
        GradientDrawable bg=new GradientDrawable();bg.setCornerRadius(dp(28));bg.setColor(primary?0xffc2b2ff:0xff24203d);
        b.setBackground(bg);b.setOnClickListener(v->task.run());
    }
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        ScrollView scroll=new ScrollView(this);scroll.setBackgroundColor(0xff091b24);scroll.setFillViewport(true);
        root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);root.setPadding(dp(28),dp(66),dp(28),dp(60));
        scroll.addView(root);setContentView(scroll);
        ImageView logo=new ImageView(this);logo.setImageResource(R.drawable.mark);root.addView(logo,dp(78),dp(78));
        label("Elo Live",34,0xfffff5e4,true,13);
        status=label("Desligada",19,0xff8debdc,true,14);
        label("No relógio, escolha Ao vivo e depois POCO para falar e ouvir pelo celular. O microfone fica desligado até esse toque.",16,0xffe1f2eb,false,19);
        button("Preparar o POCO",true,()->prepare(false));
        button("Desligar",false,()->{stopService(new Intent(this,Voice.class)); Voice.note="Desligada";});
        report=label("",15,0xffb8efdc,false,13);
        try (java.io.InputStream sample=getAssets().open("pergunta.pcm")) {
            button("Testar sem microfone",false,()->prepare(true));
        } catch (java.io.IOException missing) { /* Optional diagnostic audio is private. */ }
        label("O teste envia uma frase pronta ao Elo via Tailscale e recebe a resposta em silêncio. Cada conversa dura até 3 minutos. Use Desligar para sair. Para usar o som do relógio, escolha Balance no pulso. Esse modo usa o Zepp e dispensa este auxiliar.",14,0xff9ac3b8,false,18);
    }
    final Runnable refresh=new Runnable(){
        public void run(){
            status.setText(Voice.note);
            report.setText(getSharedPreferences("live",MODE_PRIVATE).getString("last",""));
            main.postDelayed(this,1200);
        }
    };
    @Override protected void onResume(){super.onResume();main.post(refresh);}
    @Override protected void onPause(){main.removeCallbacks(refresh);super.onPause();}
    boolean granted(String k){return checkSelfPermission(k)==PackageManager.PERMISSION_GRANTED;}
    void prepare(boolean diagnostic){
        check=diagnostic;
        ArrayList<String> need=new ArrayList<>();
        if(!granted(android.Manifest.permission.RECORD_AUDIO))need.add(android.Manifest.permission.RECORD_AUDIO);
        if(Build.VERSION.SDK_INT>=33&&!granted(android.Manifest.permission.POST_NOTIFICATIONS))need.add(android.Manifest.permission.POST_NOTIFICATIONS);
        if(need.isEmpty())enable();
        else requestPermissions(need.toArray(new String[0]),4);
    }
    @Override public void onRequestPermissionsResult(int code,String[] keys,int[] results){
        super.onRequestPermissionsResult(code,keys,results);
        if(code==4)enable();
    }
    void enable(){
        if(!granted(android.Manifest.permission.RECORD_AUDIO)){
            Voice.note="Permissão pendente";return;
        }
        startForegroundService(new Intent(this,Voice.class).putExtra("test",check));
    }
}
