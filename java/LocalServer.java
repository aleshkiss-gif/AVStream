package ru.aleshkiss.avstream;

import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;

final class LocalServer {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static boolean restarting;
    enum State { STOPPED, UNKNOWN, BUSY, READY }
    static boolean alive() {
        Process p = StreamService.server;
        return p != null && p.isAlive();
    }
    static Intent intent(Context c) {
        return new Intent().setClassName(c,c.getPackageName()+".StreamService");
    }
    /** The loopback server must belong to this app. Never send titles or URLs off-device. */
    static State probe() {
        return probe(null,0);
    }
    static final class Sample {
        long filled,capacity,first=-1,get=-1,full=-1,max;
        int peers,seeds,heads,gets,ranges,errors;
        double speed;
        String mode;
        boolean found;
        void capture(JSONObject t, JSONObject s){
            speed=t.optDouble("download_speed",0);
            peers=t.optInt("active_peers"); seeds=t.optInt("connected_seeders");
            filled=t.optLong("preloaded_bytes"); capacity=s.optLong("capacity");
            mode=s.optString("mode"); first=s.optLong("first_ms",-1);
            get=s.optLong("get_ms",-1); full=s.optLong("full_ms",-1);
            max=s.optLong("max_ms"); heads=s.optInt("heads"); gets=s.optInt("gets");
            ranges=s.optInt("ranges"); errors=s.optInt("errors"); found=true;
        }
    }
    static void sample(long run, Consumer<Sample> cb){
        new Thread(() -> {
            Sample data=new Sample();
            probe(data,run);
            MAIN.post(() -> cb.accept(data));
        },"AVStream-stats").start();
    }
    private static State probe(Sample dataOut,long run) {
        if (!alive()) return State.STOPPED;
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection)new URL("http://127.0.0.1:8090/torrents").openConnection(Proxy.NO_PROXY);
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(1200);
            conn.setReadTimeout(1800);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type","application/json");
            conn.setDoOutput(true);
            try (OutputStream out = conn.getOutputStream()) {
                out.write("{\"action\":\"list\"}".getBytes(StandardCharsets.UTF_8));
            }
            if (conn.getResponseCode()!=200) return State.UNKNOWN;
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            try (InputStream input = conn.getInputStream()) {
                byte[] buf = new byte[4096];
                for(int n; (n=input.read(buf))!=-1;) {
                    if (data.size()+n>2097152) return State.UNKNOWN;
                    data.write(buf,0,n);
                }
            }
            JSONArray items = new JSONArray(data.toString("UTF-8"));
            boolean busy=false;
            for (int i=0;i<items.length();i++) {
                JSONObject t=items.getJSONObject(i);
                int state = t.getInt("stat");
                if (state!=4 && state!=5) busy=true;
                JSONObject s=t.optJSONObject("startup");
                if(dataOut!=null && run>0 && s!=null && s.optLong("id")==run)dataOut.capture(t,s);
            }
            return busy?State.BUSY:State.READY;
        } catch(Exception e) { return State.UNKNOWN; }
        finally { if(conn!=null) conn.disconnect(); }
    }
    static void inspect(Consumer<State> cb) {
        new Thread(() -> {
            State state = probe();
            MAIN.post(() -> cb.accept(state));
        },"AVStream-probe").start();
    }
    static void restart(Context context, Consumer<String> callback) {
        if (restarting) return;
        Context c = context.getApplicationContext();
        Process old = StreamService.server;
        restarting = true;
        try { c.stopService(intent(c)); }
        catch (RuntimeException e) {
            restarting = false;
            callback.accept("Не удалось остановить сервер");
            return;
        }
        // Keep the restart independent of the settings screen's lifecycle.
        MAIN.postDelayed(new Runnable() {
            int steps = 0;
            public void run() {
                if (old!=null && old.isAlive() && steps++<40) { MAIN.postDelayed(this,100); return; }
                try { c.startForegroundService(intent(c)); }
                catch (RuntimeException e) {
                    restarting = false;
                    callback.accept("Откройте AVStream заново для запуска сервера");
                    return;
                }
                checkStart(6,callback);
            }
        },250);
    }
    private static void checkStart(int tries, Consumer<String> cb) {
        MAIN.postDelayed(() -> inspect(s -> {
            if ((s==State.UNKNOWN || s==State.STOPPED) && tries>1) { checkStart(tries-1,cb); return; }
            restarting = false;
            cb.accept(s==State.READY || s==State.BUSY ? "Сервер перезапущен" : "Нет ответа от сервера");
        }),550);
    }
}
