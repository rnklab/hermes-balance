package br.com.rnk.elo;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import org.json.JSONObject;

final class Control implements Runnable, Closeable {
    private final Voice voice;
    private ServerSocket server;
    private volatile boolean closed;
    Control(Voice voice){this.voice=voice;}
    public void close(){
        closed=true;
        try{if(server!=null)server.close();}catch(IOException ignored){}
    }
    public void run(){
        try(ServerSocket listener=new ServerSocket()){
            server=listener;
            listener.setReuseAddress(true);
            listener.bind(new InetSocketAddress("127.0.0.1",18474),4);
            while(!closed){
                try(Socket socket=listener.accept()){
                    socket.setSoTimeout(850);
                    serve(socket);
                }catch(Exception ignored){}
            }
        }catch(Exception e){if(!closed)voice.failedControl();}
    }
    private String line(InputStream in)throws IOException{
        StringBuilder s=new StringBuilder();
        while(s.length()<1400){
            int ch=in.read();
            if(ch<0)throw new EOFException();
            if(ch=='\n')return s.toString();
            if(ch!='\r')s.append((char)ch);
        }
        throw new IOException();
    }
    private void serve(Socket socket)throws Exception{
        InputStream in=new BufferedInputStream(socket.getInputStream());
        String first=line(in);
        if(!first.matches("POST /(ready|startphone|check|poll|stop|status)/[a-z0-9-]{8,56} HTTP/1\\.[01]"))return;
        String key="",s;int len=0;
        for(int i=0;;i++){
            if(i>=40)return;
            s=line(in);
            if(s.isEmpty())break;
            String lower=s.toLowerCase(Locale.ROOT);
            if(lower.startsWith("origin:")||lower.startsWith("transfer-encoding:"))return;
            if(lower.startsWith("content-length:"))len=Integer.parseInt(s.substring(s.indexOf(':')+1).trim());
            if(lower.startsWith("authorization:")){
                String value=s.substring(s.indexOf(':')+1).trim();
                if(value.startsWith("Bearer "))key=value.substring(7);
            }
        }
        if(!MessageDigest.isEqual(key.getBytes(StandardCharsets.UTF_8),BuildConfig.PAIR.getBytes(StandardCharsets.UTF_8)))return;
        if(len<0||len>128)return;
        byte[] payload=new byte[len];
        new DataInputStream(in).readFully(payload);
        String ticket=len==0?"":new JSONObject(new String(payload,StandardCharsets.UTF_8)).optString("ticket","");
        String[] p=first.split(" ")[1].split("/");
        byte[] body=voice.command(p[1],p[2],ticket).toString().getBytes(StandardCharsets.UTF_8);
        OutputStream out=socket.getOutputStream();
        out.write(("HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nConnection: close\r\nCache-Control: no-store\r\nContent-Length: "+body.length+"\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
        out.write(body);out.flush();
    }
}
