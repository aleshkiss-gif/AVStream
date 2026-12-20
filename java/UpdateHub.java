package ru.aleshkiss.avstream;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.widget.TextView;
import java.lang.ref.WeakReference;
import java.util.ArrayList;

/** Only release metadata is fetched in the background. All state transitions on main. */
public final class UpdateHub {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ArrayList<Runnable> waiting = new ArrayList<>();
    private static WeakReference<Activity> home = new WeakReference<>(null);
    private static Runnable scheduled;
    private static final long DAY = 24 * 60 * 60 * 1000L;
    static boolean checking, failed;
    private static void schedule(Context context, long delay) {
        if (scheduled!=null) MAIN.removeCallbacks(scheduled);
        scheduled=null;
        if(!auto(context))return;
        Context app=context.getApplicationContext();
        scheduled=() -> background(app);
        MAIN.postDelayed(scheduled, Math.max(1000L,delay));
    }
    static ReleaseClient.Release available;

    static String version(Context c) {
        try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName; }
        catch (Exception e) { return ""; }
    }
    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("releases", Context.MODE_PRIVATE);
    }
    static boolean auto(Context c) { return prefs(c).getBoolean("auto",true); }
    static void setAuto(Context c, boolean value) {
        prefs(c).edit().putBoolean("auto",value).apply();
        if (value) background(c); else schedule(c,0);
    }
    static String newer(Context c) {
        String v = prefs(c).getString("newer","");
        if (!v.isEmpty()) try {
            if (ReleaseClient.compareVersions(v,version(c)) > 0) return v;
        } catch (Exception ignored) {}
        return "";
    }
    static long success(Context c) {
        return version(c).equals(prefs(c).getString("checkedVersion","")) ? prefs(c).getLong("success",0) : 0;
    }
    static boolean current(Context c) {
        return success(c)>=prefs(c).getLong("attempt",0) && success(c)<=System.currentTimeMillis();
    }
    public static void home(Activity screen) {
        home = new WeakReference<>(screen);
        render();
        background(screen);
    }
    private static void render() {
        Activity a = home.get();
        if (a == null || a.isDestroyed() || a.isFinishing()) return;
        TextView badge = a.findViewById(12);
        String v = newer(a);
        if (badge != null) badge.setText(v.isEmpty() ? "" : "Доступна версия " + v + "   ·   Настройки → Обновления");
    }
    public static void background(Context c) {
        if (checking || !auto(c)) return;
        long age = System.currentTimeMillis() - prefs(c).getLong("attempt",0);
        if (age >= 0 && age < DAY && version(c).equals(prefs(c).getString("attemptVersion",""))) {
            schedule(c,DAY-age);
            return;
        }
        check(c,null);
    }
    static void check(Context context, Runnable done) {
        if (done != null) waiting.add(done);
        if (checking) return;
        checking = true;
        final Context app = context.getApplicationContext();
        prefs(app).edit().putLong("attempt",System.currentTimeMillis()).putString("attemptVersion",version(app)).apply();
        schedule(app,DAY);
        new Thread(() -> {
            try {
                ReleaseClient.Release release = ReleaseClient.check(app);
                MAIN.post(() -> {
                    available = release;
                    prefs(app).edit().putString("newer",release==null ? "" : release.version)
                      .putLong("success",System.currentTimeMillis()).putString("checkedVersion",version(app)).apply();
                    finish(false);
                });
            } catch (Exception error) { MAIN.post(() -> finish(true)); }
        },"AVStream-releases").start();
    }
    private static void finish(boolean error) {
        failed = error;
        checking = false;
        render();
        ArrayList<Runnable> callbacks = new ArrayList<>(waiting);
        waiting.clear();
        for (Runnable done : callbacks) done.run();
    }
}
