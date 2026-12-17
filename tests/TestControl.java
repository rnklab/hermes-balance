package br.com.rnk.elo;

import java.net.*;
import java.net.http.*;
import java.net.http.HttpResponse.BodyHandlers;
import java.time.Duration;
import java.io.*;
import org.json.JSONObject;

final class BuildConfig { static final String PAIR="local-test"; }
final class Voice {
    boolean failed;
    int accepted;
    void failedControl(){failed=true;}
    JSONObject command(String cmd,String sid,String ticket)throws Exception{
        if(cmd.equals("startphone")&&!"proof".equals(ticket))throw new AssertionError();
        accepted++;
        return new JSONObject().put("ok",true).put("text","Olá").put("action",cmd);
    }
}
public final class TestControl {
    static String send(String key,String cmd)throws Exception{
        HttpClient client=HttpClient.newHttpClient();
        HttpRequest r=HttpRequest.newBuilder(URI.create("http://127.0.0.1:18474/"+cmd+"/test-1234567"))
            .header("Authorization","Bearer "+key).header("Content-Type","application/json")
            .timeout(Duration.ofSeconds(2)).POST(HttpRequest.BodyPublishers.ofString(cmd.equals("startphone")?"{\"ticket\":\"proof\"}":"{}")).build();
        return client.send(r,BodyHandlers.ofString()).body();
    }
    public static void main(String[] args)throws Exception{
        Voice v=new Voice();
        Control c=new Control(v);
        Thread t=new Thread(c);
        try{
            t.start(); Thread.sleep(280);
            if(v.failed)throw new Exception("port busy");
            try{send("wrong","startphone");throw new AssertionError();}catch(IOException ok){}
            try{send(BuildConfig.PAIR,"start");throw new AssertionError();}catch(IOException ok){}
            for(String cmd:new String[]{"status","ready","startphone","poll","stop"}){
                JSONObject o=new JSONObject(send(BuildConfig.PAIR,cmd));
                if(!"Olá".equals(o.getString("text"))||!cmd.equals(o.getString("action")))throw new AssertionError();
            }
            if(v.accepted!=5)throw new AssertionError();
        }finally{
            c.close();t.join(2000);
        }
        if(t.isAlive())throw new AssertionError();
        System.out.println("OK local POST, key rejection, UTF-8, session start, poll, stop, socket cleanup");
    }
}
