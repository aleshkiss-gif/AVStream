package ru.aleshkiss.avstream;

import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import java.util.Locale;

public final class StartupLog extends WebChromeClient {
    // All timing events arrive on the UI thread. Keep only the latest anonymous sample.
    static long run, peer=-1, metadata=-1, select=-1, buffer=-1, handoff=-1, target;
    private static StartupLog owner;
    static String seconds(long ms) {
        return ms<0 ? "—" : String.format(Locale.US,"%.2f с",ms/1000.0);
    }
    static String mib(long bytes) {
        return String.format(Locale.US,"%.1f МиБ",bytes/1048576.0);
    }
    @Override public boolean onConsoleMessage(ConsoleMessage message) {
        String s=message.message();
        if(s==null || !s.matches("AVStart (begin|metadata|peer|select|buffer|handoff) [0-9]{1,10} [0-9]{1,14}"))return true;
        String[] parts=s.split(" ");
        if(parts[1].equals("begin")) {
            owner=this; run=target=0; peer=metadata=select=buffer=handoff=-1;
        }
        if(owner!=this)return true;
        long ms=Long.parseLong(parts[2]), extra=Long.parseLong(parts[3]);
        switch(parts[1]){
            case "metadata": metadata=ms; break;
            case "peer": peer=ms; break;
            case "select": select=ms; run=extra; break;
            case "buffer": buffer=ms; target=extra; break;
            case "handoff": handoff=ms; break;
        }
        Log.i("AVStream",s);
        return true;
    }
}
