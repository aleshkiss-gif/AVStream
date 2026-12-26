package ru.aleshkiss.avstream;

import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;

public final class StartupLog extends WebChromeClient {
    @Override public boolean onConsoleMessage(ConsoleMessage message) {
        String s = message.message();
        if (s != null && s.matches("AVStart (metadata|peer|buffer|handoff) [0-9]{1,10} [0-9]{1,14}"))
            Log.i("AVStream", s);
        return true;
    }
}
